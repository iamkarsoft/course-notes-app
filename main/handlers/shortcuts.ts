/**
 * In-app keyboard shortcut IPC handlers
 *
 * Channels are namespaced `shortcuts:*`. Changes are broadcast as
 * `shortcuts:changed` so the main window picks up shortcuts recorded in Settings.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as shortcuts from "../services/shortcuts.js";

export function registerShortcutsHandlers(): void {
  ipcMain.handle("shortcuts:get", async () => shortcuts.getShortcuts());

  ipcMain.handle("shortcuts:set", async (_event, arg: unknown) => {
    if (typeof arg !== "object" || arg === null) {
      throw new Error("Expected an object argument");
    }
    const raw = arg as Record<string, unknown>;
    if (!shortcuts.isShortcutId(raw.id)) {
      throw new Error('Missing or invalid "id"');
    }
    const shortcut = typeof raw.shortcut === "string" ? raw.shortcut : null;
    const result = await shortcuts.setShortcut(raw.id, shortcut);
    ipcMain.broadcast("shortcuts:changed", result);
    return result;
  });

  logger.info("handlers", "✓ Shortcuts handlers registered");
}
