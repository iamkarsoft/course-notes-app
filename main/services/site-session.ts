/**
 * Course-site sign-in
 *
 * Some course sites only show their lesson lists to signed-in members. The hidden window that reads
 * pages for imports (`fetchUrlText`) uses a persistent partition, and this opens a normal, visible
 * window on the same partition so the user can sign in to a site once; later imports from that
 * site then see the signed-in page. The app never reads the cookies itself.
 */

import { BrowserWindow, logger, session } from "@glaze/core/backend";

import { REALISTIC_USER_AGENT, SITE_PARTITION } from "./ai-import.js";
import { AUTH_REDIRECT_SCRIPT } from "./scrimba-session.js";

/**
 * Sign-in buttons for Google, GitHub, etc. often open a popup, which this window can't do, so the
 * site shows "Error opening popup". This makes `window.open` load the sign-in page in this same
 * window instead; the provider then redirects back to the site when it's done.
 */
const POPUP_TO_SAME_WINDOW_SCRIPT = `(() => {
  if (window.__courseNotesPopupShim) return;
  window.__courseNotesPopupShim = true;
  window.open = function (url) {
    if (url) location.href = new URL(String(url), location.href).href;
    return null;
  };
})()`;

const SIGN_IN_SHIM_INTERVAL_MS = 1000;

let signInWindow: BrowserWindow | null = null;
let closedWaiters: Array<() => void> = [];

/** Opens `url` in a visible window that shares the import session. Resolves once the user closes it. */
export async function openSiteSignInWindow(url: string): Promise<void> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Enter a full link starting with https://");
  }

  const closed = new Promise<void>((resolve) => closedWaiters.push(resolve));

  if (signInWindow && !signInWindow.isDestroyed()) {
    signInWindow.show();
    await signInWindow.loadURL(parsed.toString());
    return closed;
  }

  const win = new BrowserWindow({
    windowKey: "site-signin",
    width: 1100,
    height: 800,
    minWidth: 480,
    minHeight: 480,
    title: `Sign in to ${parsed.hostname.replace(/^www\./, "")}`,
    titleBarStyle: "default",
    center: true,
    show: false,
    webPreferences: { partition: SITE_PARTITION },
  });
  signInWindow = win;
  win.webContents.setUserAgent(REALISTIC_USER_AGENT);
  // Installed on every load and re-applied while open, since single-page sites swap content in place.
  const installShims = () => {
    if (win.isDestroyed()) return;
    void win.webContents.executeJavaScript(POPUP_TO_SAME_WINDOW_SCRIPT).catch(() => undefined);
    // Scrimba's own popup step, which doesn't go through a plain window.open URL.
    void win.webContents.executeJavaScript(AUTH_REDIRECT_SCRIPT).catch(() => undefined);
  };
  win.webContents.on("did-finish-load", installShims);
  const shimInterval = setInterval(installShims, SIGN_IN_SHIM_INTERVAL_MS);
  win.once("ready-to-show", () => win.show());
  // Heavy pages can skip ready-to-show; never leave the user without a window.
  const showFallback = setTimeout(() => {
    if (!win.isDestroyed()) win.show();
  }, 1_500);
  win.on("closed", () => {
    clearTimeout(showFallback);
    clearInterval(shimInterval);
    signInWindow = null;
    const waiters = closedWaiters;
    closedWaiters = [];
    for (const resolve of waiters) resolve();
    logger.info("site-session", "Sign-in window closed", { host: parsed.hostname });
  });

  logger.info("site-session", "Opening sign-in window", { host: parsed.hostname });
  await win.loadURL(parsed.toString());
  return closed;
}

/** Signs out of every course site by clearing the import session. */
export async function clearSiteSessions(): Promise<void> {
  await session.fromPartition(SITE_PARTITION).clearStorageData();
  logger.info("site-session", "Cleared course-site sign-ins");
}
