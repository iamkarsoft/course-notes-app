// Holds a reference to the main window so other backend modules (IPC handlers,
// secondary windows) can reach it without importing main/index.ts and creating
// a circular import.

import type { BrowserWindow } from "@glaze/core/backend";

let mainWindow: BrowserWindow | null = null;

export function setMainWindow(window: BrowserWindow | null): void {
  mainWindow = window;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
