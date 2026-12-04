/**
 * Sync / import / export IPC handlers
 *
 * Thin boundary layer over the sync service. All channels are namespaced
 * `sync:*`. The renderer picks file paths via the native dialog (already
 * exposed in preload) and passes them here. After any DB-mutating operation we
 * broadcast `sync:dataChanged` so other windows (the main window) refresh.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as sync from "../services/sync.js";

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("Expected an object argument");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value.trim();
}

function notifyDataChanged(): void {
  ipcMain.broadcast("sync:dataChanged", {});
}

export function registerSyncHandlers(): void {
  // Broadcasts to other windows the same way a manual sync does, so the automatic
  // timer's edits (running silently in the background) still show up live.
  sync.setAutoSyncCompleteListener(notifyDataChanged);

  ipcMain.handle("sync:getStatus", async () => sync.getSyncStatus());

  ipcMain.handle("sync:link", async (_event, arg: unknown) => {
    const filePath = requireString(asRecord(arg).filePath, "filePath");
    const status = await sync.linkSyncFile(filePath);
    notifyDataChanged();
    return status;
  });

  ipcMain.handle("sync:unlink", async () => sync.unlinkSyncFile());

  ipcMain.handle("sync:now", async () => {
    const status = await sync.syncNow();
    notifyDataChanged();
    return status;
  });

  ipcMain.handle("sync:setAutoSyncInterval", async (_event, arg: unknown) => {
    const minutes = asRecord(arg).minutes;
    if (typeof minutes !== "number") {
      throw new Error('Missing or invalid "minutes"');
    }
    return sync.setAutoSyncInterval(minutes);
  });

  ipcMain.handle("sync:export", async (_event, arg: unknown) => {
    await sync.exportToFile(requireString(asRecord(arg).filePath, "filePath"));
  });

  ipcMain.handle("sync:import", async (_event, arg: unknown) => {
    await sync.importFromFile(requireString(asRecord(arg).filePath, "filePath"));
    notifyDataChanged();
  });

  logger.info("handlers", "✓ Sync handlers registered");
}
