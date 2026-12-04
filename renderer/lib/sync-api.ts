// Typed IPC client for the sync / import / export backend handlers.
//
// File selection uses the native dialog (already exposed in preload); the chosen
// path is then passed to the backend, which does all file I/O and merging.

export interface SyncStatus {
  linked: boolean;
  filePath: string | null;
  lastSyncedAt: number | null;
  hasPendingChanges: boolean;
  fileSizeBytes: number | null;
  /** Minutes between automatic syncs, or 0 when automatic sync is off. */
  autoSyncIntervalMinutes: number;
  /** Epoch ms the last time the automatic-sync timer itself fired (as opposed to a manual "Sync now"), or null if it never has. */
  lastAutoSyncAt: number | null;
}

/** Keep in sync with the options rendered in the Settings auto-sync `Select`. */
export const AUTO_SYNC_INTERVAL_OPTIONS = [0, 5, 15, 30, 60] as const;

const DEFAULT_BACKUP_FILENAME = "course-notes-backup.json";
const JSON_FILTER = [{ name: "Course Notes Backup", extensions: ["json"] }];

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const syncApi = {
  getStatus(): Promise<SyncStatus> {
    return invoke<SyncStatus>("sync:getStatus");
  },

  link(filePath: string): Promise<SyncStatus> {
    return invoke<SyncStatus>("sync:link", { filePath });
  },

  unlink(): Promise<SyncStatus> {
    return invoke<SyncStatus>("sync:unlink");
  },

  syncNow(): Promise<SyncStatus> {
    return invoke<SyncStatus>("sync:now");
  },

  /** Sets how often to automatically run a sync in the background; pass `0` to turn it off. */
  setAutoSyncInterval(minutes: number): Promise<SyncStatus> {
    return invoke<SyncStatus>("sync:setAutoSyncInterval", { minutes });
  },

  exportBackup(filePath: string): Promise<void> {
    return invoke<void>("sync:export", { filePath });
  },

  importBackup(filePath: string): Promise<void> {
    return invoke<void>("sync:import", { filePath });
  },

  /** Native "save" dialog for choosing/creating a JSON file. Returns null if cancelled. */
  async pickSavePath(title: string): Promise<string | null> {
    const result = await window.glazeAPI.dialog.showSaveDialog({
      title,
      defaultPath: DEFAULT_BACKUP_FILENAME,
      filters: JSON_FILTER,
    });
    return result.canceled || !result.filePath ? null : result.filePath;
  },

  /** Native "open" dialog for choosing an existing JSON file. Returns null if cancelled. */
  async pickOpenPath(title: string): Promise<string | null> {
    const result = await window.glazeAPI.dialog.showOpenDialog({
      title,
      filters: JSON_FILTER,
    });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  },
};
