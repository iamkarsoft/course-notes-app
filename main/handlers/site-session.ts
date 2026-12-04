/**
 * Course-site sign-in IPC handlers — thin boundary over `services/site-session.ts`.
 * Channels namespaced `siteSession:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import { clearSiteSessions, openSiteSignInWindow } from "../services/site-session.js";

export function registerSiteSessionHandlers(): void {
  // Resolves when the user closes the window, so the caller can retry what needed signing in.
  ipcMain.handle("siteSession:signIn", async (_event, url: unknown) => {
    if (typeof url !== "string" || !url.trim()) throw new Error("A link is required");
    try {
      await openSiteSignInWindow(url.trim());
    } catch (error) {
      logger.error("handlers", "siteSession:signIn failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("siteSession:signOutAll", async () => clearSiteSessions());
}
