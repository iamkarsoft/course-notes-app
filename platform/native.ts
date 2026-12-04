/**
 * The native side of `window.glazeAPI`: what the Glaze host app answers for the
 * renderer (dialogs, menus, theme, links). Channels keep Glaze's names so the
 * Glaze UI library and the app's renderer work unchanged.
 */
import { BrowserWindow, Menu as EMenu, dialog, nativeImage, nativeTheme, shell, systemPreferences } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import * as fs from "node:fs";
import * as path from "node:path";

import { app, ipcMain } from "./backend.js";

type ThemeSource = "system" | "light" | "dark";
const themeFile = () => path.join(app.getPath("userData"), "theme.json");

function themeInfo() {
  const accent = systemPreferences.getAccentColor?.() ?? "";
  return {
    shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
    themeSource: nativeTheme.themeSource,
    accentColor: accent ? `#${accent.slice(0, 6)}` : null,
  };
}

/** Puts back the theme chosen in Settings (Glaze's host remembers it the same way). */
export function restoreTheme() {
  try {
    const { source } = JSON.parse(fs.readFileSync(themeFile(), "utf8")) as { source?: ThemeSource };
    if (source === "light" || source === "dark" || source === "system") nativeTheme.themeSource = source;
  } catch {
    /* system theme */
  }
}

const icons = new Map<string, Electron.NativeImage | null>();
function sfSymbol(name: string) {
  if (!icons.has(name)) {
    const image = nativeImage.createFromNamedImage(name);
    if (image.isEmpty()) icons.set(name, null);
    else {
      const size = image.getSize();
      const small = image.resize({ height: 16, width: Math.max(1, Math.round((16 * size.width) / size.height)), quality: "best" });
      small.setTemplateImage(true);
      icons.set(name, small);
    }
  }
  return icons.get(name) ?? undefined;
}

interface GlazeMenuItem {
  type?: "normal" | "separator" | "submenu" | "checkbox" | "radio";
  label?: string;
  sublabel?: string;
  icon?: string;
  accelerator?: string;
  enabled?: boolean;
  visible?: boolean;
  checked?: boolean;
  submenu?: GlazeMenuItem[];
  commandId?: number;
}

/** Shows a Glaze menu template as a native menu; resolves with the chosen item's commandId. */
function popup(win: BrowserWindow, options: { items: GlazeMenuItem[]; x?: number; y?: number }) {
  return new Promise<{ commandId?: number }>((resolve) => {
    let chosen: number | undefined;
    // Tests can't click a native menu, so they name the item to choose instead.
    const pick = (globalThis as { cnPick?: string | null }).cnPick;
    const convert = (items: GlazeMenuItem[]): MenuItemConstructorOptions[] =>
      items
        .filter((item) => item.visible !== false)
        .map((item) => {
          if (item.type === "separator") return { type: "separator" };
          const icon = item.icon && !item.icon.includes("/") ? sfSymbol(item.icon) : undefined;
          return {
            type: item.submenu ? "submenu" : item.type === "checkbox" || item.type === "radio" ? "checkbox" : "normal",
            label: item.label ?? "",
            sublabel: item.sublabel,
            enabled: item.enabled ?? true,
            checked: item.checked ?? false,
            accelerator: item.accelerator,
            registerAccelerator: false,
            ...(icon ? { icon } : {}),
            ...(item.submenu ? { submenu: convert(item.submenu) } : {}),
            click: () => {
              chosen = item.commandId;
            },
          };
        });
    if (pick) {
      (globalThis as { cnPick?: string | null }).cnPick = null;
      const find = (items: GlazeMenuItem[]): GlazeMenuItem | undefined => {
        for (const item of items) {
          if (item.label === pick && item.enabled !== false) return item;
          const inner = item.submenu && find(item.submenu);
          if (inner) return inner;
        }
      };
      return resolve({ commandId: find(options.items)?.commandId });
    }
    const menu = EMenu.buildFromTemplate(convert(options.items));
    menu.popup({
      window: win,
      x: options.x === undefined ? undefined : Math.round(options.x),
      y: options.y === undefined ? undefined : Math.round(options.y),
      // The click handler runs before the menu reports it closed.
      callback: () => setImmediate(() => resolve({ commandId: chosen })),
    });
  });
}

const winOf = (event: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender)!;

export function registerNativeHandlers() {
  ipcMain.handle("glaze:ping", () => true);

  ipcMain.handle("dialog:showOpenDialog", async (event, options = {}) => {
    const fixed = process.env.CN_OPEN_FILE;
    if (fixed) return { canceled: false, filePaths: [fixed] };
    return dialog.showOpenDialog(winOf(event), options);
  });
  ipcMain.handle("dialog:showSaveDialog", async (event, options = {}) => {
    const dir = process.env.CN_EXPORT_DIR;
    if (dir) return { canceled: false, filePath: path.join(dir, path.basename(options.defaultPath || "export")) };
    return dialog.showSaveDialog(winOf(event), options);
  });
  ipcMain.handle("dialog:showMessageBox", (event, options) => dialog.showMessageBox(winOf(event), options));
  ipcMain.handle("dialog:showErrorBox", (_event, title: string, content: string) => dialog.showErrorBox(title, content));
  ipcMain.handle("dialog:showDatePicker", () => ({ canceled: true }));

  ipcMain.handle("shell:beep", () => shell.beep());
  ipcMain.handle("shell:openExternalWithResult", async (_event, url: string) => {
    if (typeof url !== "string" || !/^(https?|mailto):/i.test(url)) return false;
    if (process.env.CN_NO_OPEN === "1") {
      (globalThis as { cnOpened?: string[] }).cnOpened = [...((globalThis as { cnOpened?: string[] }).cnOpened ?? []), url];
      return true;
    }
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle("nativeTheme:getInfo", () => themeInfo());
  ipcMain.handle("nativeTheme:getShouldUseDarkColors", () => nativeTheme.shouldUseDarkColors);
  ipcMain.handle("nativeTheme:getThemeSource", () => nativeTheme.themeSource);
  ipcMain.handle("nativeTheme:setThemeSource", (_event, source: ThemeSource) => {
    if (source !== "system" && source !== "light" && source !== "dark") return false;
    nativeTheme.themeSource = source;
    fs.mkdirSync(path.dirname(themeFile()), { recursive: true });
    fs.writeFileSync(themeFile(), JSON.stringify({ source }));
    return true;
  });
  const sendTheme = () => ipcMain.broadcast("nativeTheme:updated", themeInfo());
  nativeTheme.on("updated", sendTheme);
  systemPreferences.on?.("accent-color-changed" as any, sendTheme);

  ipcMain.handle("Menu:popup", (event, options) => popup(winOf(event), options));
  ipcMain.handle("Menu:setApplicationMenu", () => undefined);

  ipcMain.handle("systemPreferences:getPreferredScrollerStyle", () => "overlay");
  ipcMain.handle("systemPreferences:subscribeLocalNotification", () => 0);
  ipcMain.handle("systemPreferences:unsubscribeLocalNotification", () => undefined);
  ipcMain.handle("systemPreferences:getMediaAccessStatus", () => "not-determined");
  ipcMain.handle("systemPreferences:getAuthorizationStatus", () => "not-determined");

  // The Glaze UI library asks for SF Symbol images this way (sidebar and button icons).
  ipcMain.handle("nativeImage:createFromNamedImage", (_event, { imageName }: { imageName: string }) => {
    const image = nativeImage.createFromNamedImage(imageName);
    return serialize(image);
  });
  for (const op of ["createEmpty", "createFromPath", "createThumbnailFromPath", "createFromBitmap", "createFromBuffer", "createFromDataURL"]) {
    ipcMain.handle(`nativeImage:${op}`, (_event, arg: { path?: string; dataURL?: string } = {}) => {
      if (op === "createFromPath" && arg.path) return serialize(nativeImage.createFromPath(arg.path));
      if (op === "createFromDataURL" && arg.dataURL) return serialize(nativeImage.createFromDataURL(arg.dataURL));
      return serialize(nativeImage.createEmpty());
    });
  }
}

/** The shape the Glaze UI library's NativeImage reads back: PNG representations by scale. */
function serialize(image: Electron.NativeImage) {
  if (image.isEmpty()) return { isEmpty: true, representations: [], isTemplate: false };
  const size = image.getSize();
  return {
    isEmpty: false,
    representations: [{ scaleFactor: 1, size, dataURL: image.toDataURL() }],
    isTemplate: image.isTemplateImage(),
  };
}
