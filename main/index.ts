// Main process entry point. Same startup as the Glaze app (handlers, sync timer,
// duplicate-topic merge, auto-archive, main window), plus what Glaze's host did
// for it: the menu bar, first-run import from Glaze, and syncing on open and quit.

import { dialog } from "electron";

import { app, BrowserWindow, Menu, ipcMain, logger } from "@glaze/core/backend";

import { registerHandlers } from "./handlers/index.js";
import { getPreloadPath, getWindowUrl } from "./windows/window-paths.js";
import { openSettingsWindow } from "./windows/settings-window.js";
import { setMainWindow } from "./windows/window-registry.js";
import * as sync from "./services/sync.js";
import { archiveJobPathsOnce, autoArchiveCompletedPathsOnce } from "./services/paths-db.js";
import { mergeDuplicateTopics } from "./services/courses-db.js";
import { registerNativeHandlers, restoreTheme } from "../platform/native.js";
import { countData, findGlazeDir, hasLocalData, importGlazeData } from "../platform/glaze-import.js";

const DISPLAY_NAME = "Course Notes";

registerNativeHandlers();
registerHandlers();

let mainWindow: BrowserWindow | null = null;

async function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    return;
  }
  mainWindow = new BrowserWindow({
    windowKey: "main",
    width: 1000,
    height: 700,
    minWidth: 390,
    minHeight: 456,
    title: DISPLAY_NAME,
    show: false,
    webPreferences: { preload: getPreloadPath() },
  });
  setMainWindow(mainWindow);
  mainWindow.on("closed", () => {
    mainWindow = null;
    setMainWindow(null);
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  await mainWindow.loadURL(await getWindowUrl("main-window.html"));
}

// ── Sync and Glaze import from the menu bar ───────────────────────────
function notifyDataChanged() {
  ipcMain.broadcast("sync:dataChanged", {});
}

async function syncFromMenu() {
  const status = await sync.getSyncStatus();
  if (!status.linked) {
    await openSettingsWindow();
    return;
  }
  try {
    await sync.syncNow();
    notifyDataChanged();
  } catch (error) {
    dialog.showErrorBox("Sync failed", error instanceof Error ? error.message : String(error));
  }
}

function describe(counts: NonNullable<ReturnType<typeof countData>>) {
  const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
  return `${n(counts.topics, "topic")}, ${n(counts.lessons, "lesson")}, ${n(counts.paths, "learning path")} and ${n(counts.jobs, "job posting")}`;
}

const SECRETS_NOTE =
  "API keys and the GitHub sign-in can't be carried over (Glaze keeps them locked to itself), so add those again in Settings.";

/** Asks first, then copies Glaze's data in and restarts so the database reopens on it. */
async function importFromGlazeMenu() {
  const dir = findGlazeDir();
  const counts = dir ? countData(dir) : null;
  if (!dir || !counts) {
    await dialog.showMessageBox({ type: "info", message: "No Glaze Course Notes data was found on this Mac." });
    return;
  }
  const pick = (globalThis as { cnConfirm?: number }).cnConfirm;
  const { response } =
    pick !== undefined
      ? { response: pick }
      : await dialog.showMessageBox({
          type: "question",
          buttons: ["Replace with Glaze Data", "Cancel"],
          defaultId: 0,
          cancelId: 1,
          message: "Replace this app's notes with the Glaze app's?",
          detail: `Glaze has ${describe(counts)}. What's here now is kept in a "Before Glaze import" folder in the app's data folder. ${SECRETS_NOTE}`,
        });
  if (response !== 0) return;
  // Both apps can sync with the same file; send local edits there first so none are lost.
  try {
    const status = await sync.getSyncStatus();
    if (status.linked && status.hasPendingChanges) await sync.syncNow();
  } catch (error) {
    logger.warn("glaze-import", "Sync before import failed", error);
  }
  importGlazeData(dir);
  relaunch();
}

function relaunch() {
  quitting = true;
  sync.stopAutoSync();
  if (process.env.CN_NO_RELAUNCH === "1") {
    (globalThis as { cnRelaunched?: boolean }).cnRelaunched = true;
    return;
  }
  app.relaunch();
  app.exit(0);
}

/** On the very first launch, offers to bring the Glaze app's data across. Runs before the database opens. */
async function offerGlazeImportOnFirstRun() {
  if (hasLocalData()) return;
  const dir = findGlazeDir();
  const counts = dir ? countData(dir) : null;
  if (!dir || !counts) return;
  const auto = process.env.CN_FIRST_RUN_IMPORT;
  const { response } =
    auto !== undefined
      ? { response: auto === "1" ? 0 : 1 }
      : await dialog.showMessageBox({
          type: "question",
          buttons: ["Import", "Start Empty"],
          defaultId: 0,
          cancelId: 1,
          message: "Bring in your notes from the Glaze Course Notes app?",
          detail: `It has ${describe(counts)}. ${SECRETS_NOTE} You can also do this later from File → Import from Glaze.`,
        });
  if (response === 0) importGlazeData(dir);
}

// ── Menu bar ──────────────────────────────────────────────────────────
function setupApplicationMenu() {
  const run = (fn: () => unknown) => () => {
    Promise.resolve(fn()).catch((error) => dialog.showErrorBox(DISPLAY_NAME, error instanceof Error ? error.message : String(error)));
  };
  const menu = Menu.buildFromTemplate([
    {
      label: DISPLAY_NAME,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Settings…", accelerator: "Command+,", click: run(openSettingsWindow) },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "Sync Now", accelerator: "Command+Shift+S", click: run(syncFromMenu) },
        { type: "separator" },
        { label: "Import from Glaze…", click: run(importFromGlazeMenu) },
        { type: "separator" },
        { role: "close" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ]);
  Menu.setApplicationMenu(menu);
}

// Lets the end-to-end test drive menu items it can't click.
(globalThis as { cnMenu?: Record<string, () => Promise<unknown>> }).cnMenu = {
  importFromGlaze: importFromGlazeMenu,
  syncNow: syncFromMenu,
};

// ── Lifecycle ─────────────────────────────────────────────────────────
app.on("window-all-closed", () => {
  // macOS apps stay open with no windows.
});

app.on("activate", (hasVisibleWindows: boolean) => {
  if (!hasVisibleWindows) void createMainWindow();
});

/** Quitting sends unsynced edits to the sync file first (for at most 10 seconds). */
let quitting = false;
app.on("before-quit", (event: Electron.Event) => {
  if (quitting) return;
  quitting = true;
  sync.stopAutoSync();
  event.preventDefault();
  const finish = () => app.quit();
  const timeout = new Promise((resolve) => setTimeout(resolve, 10_000));
  Promise.race([
    sync.getSyncStatus().then((status) => (status.linked && status.hasPendingChanges ? sync.syncNow() : undefined)),
    timeout,
  ])
    .catch((error) => logger.error("main", "Sync on quit failed", { message: String(error) }))
    .finally(finish);
});

app.whenReady().then(async () => {
  restoreTheme();
  setupApplicationMenu();

  try {
    await offerGlazeImportOnFirstRun();
  } catch (error) {
    dialog.showErrorBox("Import from Glaze failed", error instanceof Error ? error.message : String(error));
  }

  try {
    mergeDuplicateTopics();
  } catch (error) {
    logger.error("main", "Duplicate topic merge failed", { message: String(error) });
  }
  try {
    autoArchiveCompletedPathsOnce();
    archiveJobPathsOnce();
  } catch (error) {
    logger.error("main", "Auto-archive sweep failed", { message: String(error) });
  }

  // Catch up with edits made on other Macs before showing anything.
  try {
    const status = await sync.getSyncStatus();
    if (status.linked) await sync.syncNow();
  } catch (error) {
    logger.error("main", "Sync on open failed", { message: String(error) });
  }
  void sync.initAutoSync();

  await createMainWindow().catch((error) => logger.error("main", "Failed to create main window", error));
});
