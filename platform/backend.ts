/**
 * Stands in for `@glaze/core/backend` so the Glaze app's main-process code runs
 * unchanged on Electron. Glaze's backend API is modelled on Electron's, so most
 * of this re-exports Electron; the differences are smoothed over here:
 *  - `ipcMain.handle` replies with an envelope, so the renderer sees the
 *    handler's own error message instead of Electron's "Error invoking remote method…".
 *  - `ipcMain.broadcast` sends to every window (Glaze's "notification" channel).
 *  - `BrowserWindow` accepts Glaze's `windowKey` and remembers the window's frame.
 *  - `app.on("activate")` passes only `hasVisibleWindows`, as Glaze does.
 *  - `calendar` talks to EventKit through a small bundled Swift helper.
 */
import * as electron from "electron";
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const {
  app: eApp,
  BrowserWindow: EBrowserWindow,
  ipcMain: eIpcMain,
  Menu: EMenu,
  screen,
  session,
  shell,
  Notification,
  dialog,
  nativeTheme,
} = electron;

export { screen, session, shell, Notification, dialog, nativeTheme };

/** Keychain-backed encryption; tests (CN_PLAIN_SECRETS=1) use a stand-in that never touches the keychain. */
export const safeStorage: Pick<electron.SafeStorage, "isEncryptionAvailable" | "encryptString" | "decryptString"> =
  process.env.CN_PLAIN_SECRETS === "1"
    ? {
        isEncryptionAvailable: () => true,
        encryptString: (text: string) => Buffer.from(`plain:${text}`),
        decryptString: (data: Buffer) => data.toString().replace(/^plain:/, ""),
      }
    : electron.safeStorage;

// ── logger ────────────────────────────────────────────────────────────
type Level = "debug" | "info" | "warn" | "error";
const quiet = process.env.CN_QUIET === "1";
function log(level: Level, scope: string, message: string, data?: unknown) {
  if (quiet && level !== "error") return;
  if (level === "debug" && !process.env.CN_DEBUG) return;
  const line = `[${level}] ${scope}: ${message}`;
  const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (data === undefined) fn(line);
  else fn(line, data instanceof Error ? data.message : data);
}
export const logger = {
  debug: (scope: string, message: string, data?: unknown) => log("debug", scope, message, data),
  info: (scope: string, message: string, data?: unknown) => log("info", scope, message, data),
  warn: (scope: string, message: string, data?: unknown) => log("warn", scope, message, data),
  error: (scope: string, message: string, data?: unknown) => log("error", scope, message, data),
};

// ── app ───────────────────────────────────────────────────────────────
type AppEvent = "window-all-closed" | "before-quit" | "will-quit" | "activate" | "open-url" | "browser-window-focus";
const appOverrides = {
  on(event: AppEvent, listener: (...args: any[]) => void) {
    if (event === "activate") eApp.on("activate", (_e, hasVisibleWindows) => listener(hasVisibleWindows));
    else eApp.on(event as any, listener);
    return app;
  },
};
/** Electron's `app`, with Glaze's `activate` signature. Other members are Electron's own, bound to it. */
export const app = new Proxy(eApp, {
  get(target, key) {
    if (key in appOverrides) return (appOverrides as any)[key];
    const value = (target as any)[key];
    return typeof value === "function" ? value.bind(target) : value;
  },
}) as Omit<typeof eApp, "on"> & typeof appOverrides;

// ── ipcMain ───────────────────────────────────────────────────────────
export type IpcMainInvokeEvent = electron.IpcMainInvokeEvent;
export type Reply = { ok: true; value: unknown } | { ok: false; error: string };
const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: any[]) => unknown>();

export const ipcMain = {
  handle(channel: string, fn: (event: IpcMainInvokeEvent, ...args: any[]) => unknown) {
    handlers.set(channel, fn);
    eIpcMain.removeHandler(channel);
    eIpcMain.handle(channel, async (event, ...args): Promise<Reply> => {
      try {
        return { ok: true, value: await fn(event, ...args) };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    });
  },
  removeHandler(channel: string) {
    handlers.delete(channel);
    eIpcMain.removeHandler(channel);
  },
  /** Sends `params` to every open window on Glaze's notification channel. */
  broadcast(channel: string, params: unknown) {
    for (const win of EBrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send("glaze:notification", channel, params);
    }
  },
  on: eIpcMain.on.bind(eIpcMain),
  /** Calls a registered handler directly (tests and the app menu use this). */
  invoke(channel: string, ...args: unknown[]) {
    const fn = handlers.get(channel);
    if (!fn) throw new Error(`No handler for ${channel}`);
    return fn({} as IpcMainInvokeEvent, ...args);
  },
};

// ── BrowserWindow ─────────────────────────────────────────────────────
type Frame = { x: number; y: number; width: number; height: number };
const framesFile = () => path.join(eApp.getPath("userData"), "window-frames.json");
function readFrames(): Record<string, Frame> {
  try {
    return JSON.parse(fs.readFileSync(framesFile(), "utf8"));
  } catch {
    return {};
  }
}
function onScreen(f: Frame) {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return f.x < a.x + a.width - 40 && f.x + f.width > a.x + 40 && f.y >= a.y - 10 && f.y < a.y + a.height - 40;
  });
}

export type BrowserWindowConstructorOptions = electron.BrowserWindowConstructorOptions & { windowKey?: string };

const windowColor = () => (nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#ffffff");

/** Glaze types `executeJavaScript` with the result type; Electron returns `Promise<any>`. */
export interface WebContents extends electron.WebContents {
  executeJavaScript<T = any>(code: string, userGesture?: boolean): Promise<T>;
}

/** Glaze windows are app windows: hidden title bar, translucent sidebar material. */
export class BrowserWindow extends EBrowserWindow {
  declare readonly webContents: WebContents;
  constructor(options: BrowserWindowConstructorOptions = {}) {
    const { windowKey, ...rest } = options;
    const saved = windowKey ? readFrames()[windowKey] : undefined;
    const appWindow = !!windowKey;
    super({
      ...(appWindow
        ? {
            titleBarStyle: "hiddenInset",
            trafficLightPosition: { x: 19, y: 19 },
            // The Glaze UI paints a see-through page; a solid window colour behind it keeps it
            // crisp whatever is behind the window (a translucent material looked murky grey).
            backgroundColor: windowColor(),
          }
        : {}),
      ...rest,
      ...(saved && onScreen(saved) ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height, center: false } : {}),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        ...rest.webPreferences,
      },
    });
    if (appWindow) {
      const recolor = () => !this.isDestroyed() && this.setBackgroundColor(windowColor());
      nativeTheme.on("updated", recolor);
      this.once("closed", () => nativeTheme.off("updated", recolor));
    }
    if (windowKey) {
      let timer: NodeJS.Timeout | undefined;
      const save = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (this.isDestroyed() || this.isMinimized() || this.isFullScreen()) return;
          const frames = readFrames();
          frames[windowKey] = this.getNormalBounds();
          try {
            fs.mkdirSync(path.dirname(framesFile()), { recursive: true });
            fs.writeFileSync(framesFile(), JSON.stringify(frames));
          } catch {
            /* the frame is only a nicety */
          }
        }, 400);
      };
      this.on("resize", save);
      this.on("move", save);
    }
    // Links clicked inside app windows open in the browser, never in the app.
    if (appWindow) {
      this.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/i.test(url)) void shell.openExternal(url);
        return { action: "deny" };
      });
      this.webContents.on("will-navigate", (event, url) => {
        if (!url.startsWith("file:")) {
          event.preventDefault();
          if (/^https?:/i.test(url)) void shell.openExternal(url);
        }
      });
    }
  }
}

// ── Menu ──────────────────────────────────────────────────────────────
/** Glaze menu items may carry an SF Symbol name as `icon`; Electron wants an image, so those are dropped. */
function stripIcons(items: any[]): electron.MenuItemConstructorOptions[] {
  return items.map((item) => {
    const { icon, submenu, ...rest } = item;
    return {
      ...rest,
      ...(typeof icon === "string" || icon == null ? {} : { icon }),
      ...(Array.isArray(submenu) ? { submenu: stripIcons(submenu) } : submenu ? { submenu } : {}),
    };
  });
}
export const Menu = {
  buildFromTemplate: (template: any[]) => EMenu.buildFromTemplate(stripIcons(template)),
  setApplicationMenu: (menu: electron.Menu | null) => EMenu.setApplicationMenu(menu),
};

export async function initDevToolsButtonState(): Promise<void> {}

// ── calendar (EventKit through the bundled Swift helper) ──────────────
export type CalendarAuthorizationStatus = "not-determined" | "restricted" | "denied" | "full-access" | "write-only" | "unknown";
type EventTime = { kind: "date"; date: string } | { kind: "date-time"; dateTime: string; timeZone: string | null };
export interface CalendarEvent {
  id: string;
  title: string;
  start: EventTime;
  end: EventTime;
  calendarTitle?: string;
}

function helperPath(): string {
  if (process.env.CN_CALENDAR_HELPER) return process.env.CN_CALENDAR_HELPER;
  const dir = eApp.isPackaged ? process.resourcesPath : path.join(eApp.getAppPath(), "out");
  return path.join(dir, "calendar-helper");
}
function runHelper<T>(args: string[], input?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = execFile(helperPath(), args, { timeout: 120_000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) return reject(new Error((stderr || error.message).trim() || "Calendar helper failed"));
      try {
        resolve(JSON.parse(stdout) as T);
      } catch {
        reject(new Error("Calendar helper gave an unreadable reply"));
      }
    });
    if (input !== undefined) child.stdin?.end(JSON.stringify(input));
    else child.stdin?.end();
  });
}

export const calendar = {
  status: () => runHelper<{ status: CalendarAuthorizationStatus }>(["status"]).then((r) => r.status),
  requestAccess: (_level: "full" | "write-only" = "full") =>
    runHelper<{ status: CalendarAuthorizationStatus }>(["request"]).then((r) => r.status),
  getEvents: (opts: { start: string; end: string; limit?: number }) =>
    runHelper<{ events: CalendarEvent[] }>(["events", opts.start, opts.end, String(opts.limit ?? 500)]),
  createEvent: (event: { title: string; start: EventTime; end: EventTime; notes?: string }) =>
    runHelper<{ id: string }>(["create"], event),
};
