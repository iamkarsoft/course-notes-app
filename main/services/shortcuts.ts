/**
 * In-app keyboard shortcuts service
 *
 * Persists the user's recorded shortcuts (e.g. "Cmd+K") for in-app actions in
 * a JSON file under userData so both the main and Settings windows share them.
 */

import * as fs from "fs";
import * as path from "path";

import { app, logger } from "@glaze/core/backend";

export const SHORTCUT_IDS = ["search", "importRoadmap"] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];
export type Shortcuts = Record<ShortcutId, string>;

export const DEFAULT_SHORTCUTS: Shortcuts = {
  search: "Cmd+K",
  importRoadmap: "Cmd+Shift+I",
};

function settingsPath(): string {
  return path.join(app.getPath("userData"), "shortcuts-settings.json");
}

async function readSettings(): Promise<Partial<Shortcuts>> {
  try {
    const raw = await fs.promises.readFile(settingsPath(), "utf-8");
    return JSON.parse(raw) as Partial<Shortcuts>;
  } catch {
    return {};
  }
}

export function isShortcutId(value: unknown): value is ShortcutId {
  return typeof value === "string" && (SHORTCUT_IDS as readonly string[]).includes(value);
}

export async function getShortcuts(): Promise<Shortcuts> {
  const stored = await readSettings();
  const result = { ...DEFAULT_SHORTCUTS };
  for (const id of SHORTCUT_IDS) {
    if (typeof stored[id] === "string") result[id] = stored[id];
  }
  return result;
}

/** Sets one shortcut; an empty string disables it, `null` restores the default. */
export async function setShortcut(id: ShortcutId, shortcut: string | null): Promise<Shortcuts> {
  const stored = await readSettings();
  if (shortcut === null) {
    delete stored[id];
  } else {
    stored[id] = shortcut;
  }
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(settingsPath(), JSON.stringify(stored, null, 2), "utf-8");
  logger.info("shortcuts", "Set shortcut", { id, shortcut });
  return getShortcuts();
}
