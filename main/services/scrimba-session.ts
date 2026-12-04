/**
 * Scrimba sign-in session
 *
 * Scrimba's API and public profile never expose private videos made on scrimba.com, so the user can
 * sign in to Scrimba in a real browser window. The session lives in its own persistent partition;
 * this app never sees the password or email code, and stores only a "connected" flag and the user
 * id. Reads load the user's own explainers page in a transparent window (same approach as
 * `fetchUrlText`) and pull the list out of what the page renders, which is undocumented, so results
 * are validated and a failed read just leaves the list as it was.
 */

import * as fs from "fs";
import * as path from "path";

import { app, BrowserWindow, ipcMain, logger, screen, session } from "@glaze/core/backend";

import { REALISTIC_USER_AGENT } from "./ai-import.js";

const PARTITION = "persist:scrimba";
const SIGN_IN_POLL_MS = 2_000;
const SCAN_LOAD_TIMEOUT_MS = 15_000;
const SCAN_INTERVAL_MS = 1_000;
const SCAN_MAX_CHECKS = 20;
/** A signed-out page is known quickly; a signed-in list needs time to arrive over its socket. */
const SCAN_SIGNED_OUT_CHECKS = 8;
const SCAN_STABLE_CHECKS = 3;

export interface ScrimbaSessionStatus {
  connected: boolean;
  userId: string | null;
  /** The saved sign-in stopped working and the user needs to sign in again. */
  expired: boolean;
}

export interface ScannedExplainer {
  id: string;
  title: string;
  privacy: string | null;
  durationMs: number | null;
  createdAt: number | null;
}

interface PageRead {
  signedIn: boolean;
  userId: string | null;
  items: ScannedExplainer[];
  diagnostics: Record<string, unknown>;
}

function statusPath(): string {
  return path.join(app.getPath("userData"), "scrimba-session.json");
}

export async function getSessionStatus(): Promise<ScrimbaSessionStatus> {
  try {
    const raw = JSON.parse(
      await fs.promises.readFile(statusPath(), "utf-8"),
    ) as Partial<ScrimbaSessionStatus>;
    return {
      connected: raw.connected === true,
      userId: typeof raw.userId === "string" ? raw.userId : null,
      expired: raw.expired === true,
    };
  } catch {
    return { connected: false, userId: null, expired: false };
  }
}

async function saveSessionStatus(status: ScrimbaSessionStatus): Promise<void> {
  await fs.promises.writeFile(statusPath(), JSON.stringify(status), {
    encoding: "utf-8",
    mode: 0o600,
  });
  ipcMain.broadcast("scrimba:statusChanged", {});
}

const IS_SCRIMBA_PAGE = `/(^|\\.)scrimba\\.com$/.test(location.hostname)`;

/**
 * Scrimba's Google and GitHub buttons render an <op-popup-proxy>, which calls window.open half a
 * second later and shows "Error opening popup" when it gets nothing back, as it does in this web
 * view. As soon as that element appears, this window goes to the provider's sign-in route itself,
 * which the server redirects straight to Google or GitHub. It only touches the DOM and location, so
 * it works whichever script world it runs in; the element's `url` isn't visible from an isolated
 * world, so the clicked button also identifies the provider.
 */
export const AUTH_REDIRECT_SCRIPT = `(() => {
  if (!${IS_SCRIMBA_PAGE} || window.__courseNotesAuthRedirect) return;
  window.__courseNotesAuthRedirect = true;
  let clicked = null;
  let redirecting = false;
  document.addEventListener("click", (event) => {
    clicked = null;
    for (const el of event.composedPath()) {
      const html = el.outerHTML;
      if (!html) break;
      const google = /google/i.test(html);
      const github = /github/i.test(html);
      if (google && github) break;
      if (google || github) {
        clicked = google ? "google" : "github";
        break;
      }
    }
  }, true);
  new MutationObserver(() => {
    if (redirecting) return;
    const proxy = document.querySelector("op-popup-proxy");
    if (!proxy) return;
    const url = typeof proxy.url === "string" ? proxy.url : "";
    const target = /^\\/auth\\/(google|github)$/.test(url) ? url : clicked ? "/auth/" + clicked : null;
    if (!target) return;
    redirecting = true;
    location.href = target;
  }).observe(document.documentElement, { childList: true, subtree: true });
})()`;

/**
 * Runs in the page's main world. Returns plain data only; never reads cookies or session tokens.
 * Cards must show `ownerName`, since the page can also include other people's explainers.
 * `checkPath` is a Scrimba page to re-request, to spot a sign-in that happened without a reload.
 * Pages outside Scrimba, like the Google and GitHub sign-in pages, are never read.
 */
const readPageScript = (ownerName: string | null, checkPath: string | null) => `(async () => {
  if (!${IS_SCRIMBA_PAGE}) {
    return { signedIn: false, userId: null, items: [], diagnostics: { host: location.hostname } };
  }
  try {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  } catch (e) {}

  // The page's own script records who it was served to: "S..." for a guest, "u..." for a user.
  const POV = /o\\.pov = '([^']*)'/;
  let pov = (document.documentElement.outerHTML.match(POV) || [])[1] || null;
  const CHECK_PATH = ${JSON.stringify(checkPath)};
  if (CHECK_PATH && !(pov && /^u/.test(pov))) {
    try {
      const res = await fetch(CHECK_PATH, { credentials: "include" });
      pov = ((await res.text()).match(POV) || [])[1] || pov;
    } catch (e) {}
  }
  const userId = pov && /^u/.test(pov) ? pov : null;

  const items = new Map();
  const LABELS = ["PRIVATE", "UNLISTED", "PUBLIC"];
  const UNIT_MS = { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6, year: 31536e6 };
  const OWNER = ${JSON.stringify(ownerName)};
  // Cards are <app-tile data-id="guide0..."> and render as they scroll into view.
  const carriers = Array.from(document.querySelectorAll('[data-id^="guide0"]'));
  const tiles = carriers.filter((el) => el.tagName === "APP-TILE");
  if (OWNER && tiles.length) tiles[tiles.length - 1].scrollIntoView({ block: "end" });
  for (const el of carriers) {
    const id = el.getAttribute("data-id");
    if (!/^guide0[a-z0-9]+$/.test(id) || items.has(id)) continue;
    const a = el.closest("app-tile") || el;
    const lines = (a.innerText || a.textContent || "").split("\\n").map((s) => s.trim()).filter(Boolean);
    if (OWNER && !lines.some((l) => l.includes(OWNER))) continue;
    const privacy = LABELS.find((label) => lines.some((l) => l.toUpperCase() === label)) || null;
    const heading = a.querySelector("h1,h2,h3,h4,[class*=title]");
    const title = (heading && heading.textContent.trim()) || lines.find((l) => !LABELS.includes(l.toUpperCase())) || "";
    const duration = lines.map((l) => l.match(/^(\\d+):(\\d{2})$/)).find(Boolean);
    const age = lines.map((l) => l.match(/(\\d+) (minute|hour|day|week|month|year)s? ago/)).find(Boolean);
    items.set(id, {
      id,
      title,
      privacy: privacy ? privacy.toLowerCase() : null,
      durationMs: duration ? (Number(duration[1]) * 60 + Number(duration[2])) * 1000 : null,
      createdAt: age ? Date.now() - Number(age[1]) * UNIT_MS[age[2]] : null,
    });
  }

  return {
    signedIn: Boolean(userId),
    userId,
    items: Array.from(items.values()),
    diagnostics: {
      path: location.pathname,
      povKind: pov ? pov.charAt(0) : null,
      carriers: carriers.length,
      idsInPage: new Set(document.documentElement.outerHTML.match(/guide0[a-z0-9]+/g) || []).size,
      textLength: (document.body && document.body.innerText || "").length,
    },
  };
})()`;

function validateItems(value: unknown): ScannedExplainer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): ScannedExplainer[] => {
    if (typeof raw !== "object" || raw === null) return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== "string" || !/^guide0[a-z0-9]+$/.test(item.id)) return [];
    return [
      {
        id: item.id,
        title: typeof item.title === "string" ? item.title.slice(0, 200) : "",
        privacy:
          typeof item.privacy === "string" &&
          ["private", "unlisted", "public"].includes(item.privacy)
            ? item.privacy
            : null,
        durationMs: typeof item.durationMs === "number" ? item.durationMs : null,
        createdAt: typeof item.createdAt === "number" ? item.createdAt : null,
      },
    ];
  });
}

async function readPage(
  win: BrowserWindow,
  ownerName: string | null,
  checkPath: string | null,
): Promise<PageRead | null> {
  try {
    const raw = await win.webContents.executeJavaScript<Record<string, unknown>>(
      readPageScript(ownerName, checkPath),
    );
    return {
      signedIn: raw.signedIn === true,
      userId: typeof raw.userId === "string" ? raw.userId : null,
      items: validateItems(raw.items),
      diagnostics:
        typeof raw.diagnostics === "object" && raw.diagnostics !== null
          ? (raw.diagnostics as Record<string, unknown>)
          : {},
    };
  } catch {
    return null;
  }
}

let signInWindow: BrowserWindow | null = null;

/** Opens (or focuses) the sign-in window. `onClosed` runs when it closes, signed in or not. */
export async function openSignInWindow(accountId: string, onClosed: () => void): Promise<void> {
  if (signInWindow && !signInWindow.isDestroyed()) {
    signInWindow.show();
    return;
  }

  const win = new BrowserWindow({
    windowKey: "scrimba-signin",
    width: 1000,
    height: 760,
    minWidth: 480,
    minHeight: 480,
    title: "Sign in to Scrimba",
    titleBarStyle: "default",
    center: true,
    show: false,
    webPreferences: { partition: PARTITION },
  });
  signInWindow = win;
  win.webContents.setUserAgent(REALISTIC_USER_AGENT);
  const explainersPath = `/${encodeURIComponent(accountId)}:explainers`;
  const installRedirect = () => {
    if (!win.isDestroyed())
      void win.webContents.executeJavaScript(AUTH_REDIRECT_SCRIPT).catch(() => undefined);
  };
  win.webContents.on("did-finish-load", installRedirect);
  win.once("ready-to-show", () => win.show());
  // Heavy SPAs can skip ready-to-show; never leave the user without a window.
  const showFallback = setTimeout(() => {
    if (!win.isDestroyed()) win.show();
  }, 1_500);

  let lastDiagnostics = "";
  const poll = setInterval(() => {
    if (win.isDestroyed()) return;
    installRedirect();
    void readPage(win, null, explainersPath).then(async (page) => {
      if (!page || win.isDestroyed()) return;
      const diagnostics = JSON.stringify({ signedIn: page.signedIn, ...page.diagnostics });
      if (diagnostics !== lastDiagnostics) {
        lastDiagnostics = diagnostics;
        logger.info("scrimba-session", "Sign-in window page", { diagnostics });
      }
      if (!page.signedIn) return;
      clearInterval(poll);
      await saveSessionStatus({ connected: true, userId: page.userId, expired: false });
      logger.info("scrimba-session", "Signed in");
      setTimeout(() => {
        if (!win.isDestroyed()) win.close();
      }, 1_200);
    });
  }, SIGN_IN_POLL_MS);

  win.on("closed", () => {
    clearInterval(poll);
    clearTimeout(showFallback);
    signInWindow = null;
    onClosed();
  });

  // Scrimba has no sign-in route; its Sign In button lives on the normal pages.
  await win.loadURL(`https://scrimba.com${explainersPath}`);
}

/**
 * Reads the user's explainers from their signed-in page. Null when the page couldn't be read or
 * isn't signed in; a saved sign-in that no longer works is flagged as expired.
 */
export async function scanSignedInExplainers(
  accountId: string,
  ownerName: string,
): Promise<ScannedExplainer[] | null> {
  const workArea = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    windowKey: "scrimba-scan",
    show: false,
    x: workArea.x,
    y: workArea.y,
    width: 1280,
    height: 900,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    hiddenInMissionControl: true,
    webPreferences: { partition: PARTITION, backgroundThrottling: false },
  });
  win.webContents.setUserAgent(REALISTIC_USER_AGENT);
  win.setOpacity(0);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.showInactive();

  try {
    const url = `https://scrimba.com/${encodeURIComponent(accountId)}:explainers`;
    await Promise.race([
      win.loadURL(url),
      new Promise((resolve) => setTimeout(resolve, SCAN_LOAD_TIMEOUT_MS)),
    ]);

    let last: PageRead | null = null;
    let stable = 0;
    for (let check = 0; check < SCAN_MAX_CHECKS; check += 1) {
      await new Promise((resolve) => setTimeout(resolve, SCAN_INTERVAL_MS));
      const page = await readPage(win, ownerName, null);
      if (!page) continue;
      stable = page.items.length > 0 && page.items.length === last?.items.length ? stable + 1 : 0;
      last = page;
      if (stable >= SCAN_STABLE_CHECKS) break;
      if (!page.signedIn && check + 1 >= SCAN_SIGNED_OUT_CHECKS) break;
    }
    logger.info("scrimba-session", "Scanned explainers page", {
      signedIn: last?.signedIn ?? null,
      items: last?.items.length ?? null,
      withTitle: last?.items.filter((item) => item.title).length ?? null,
      withPrivacy: last?.items.filter((item) => item.privacy).length ?? null,
      diagnostics: JSON.stringify(last?.diagnostics ?? {}),
    });
    if (!last) return null;

    const status = await getSessionStatus();
    if (!last.signedIn) {
      if (status.connected)
        await saveSessionStatus({ connected: false, userId: null, expired: true });
      return null;
    }
    if (!status.connected || status.userId !== last.userId) {
      await saveSessionStatus({ connected: true, userId: last.userId, expired: false });
    }
    return last.items;
  } catch (error) {
    logger.warn("scrimba-session", "Couldn't scan the explainers page", { error: String(error) });
    return null;
  } finally {
    win.destroy();
  }
}

/** Plays a video in a window that shares the signed-in session, so private videos can play. */
export async function openSignedInVideoWindow(url: string, title: string): Promise<void> {
  const win = new BrowserWindow({
    windowKey: "scrimba-video",
    width: 1100,
    height: 720,
    minWidth: 480,
    minHeight: 360,
    title,
    titleBarStyle: "default",
    center: true,
    webPreferences: { partition: PARTITION },
  });
  win.webContents.setUserAgent(REALISTIC_USER_AGENT);
  await win.loadURL(url);
}

/** Signs out by clearing the app's Scrimba session. */
export async function clearScrimbaSession(): Promise<void> {
  await session.fromPartition(PARTITION).clearStorageData();
  await saveSessionStatus({ connected: false, userId: null, expired: false });
}
