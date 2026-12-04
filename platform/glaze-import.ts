/**
 * Import from Glaze: copies the Glaze Course Notes app's data into this app.
 * The database file is the same SQLite schema in both, so it is copied whole
 * (with VACUUM INTO, which gives a consistent copy even while Glaze is open).
 * Settings files come along too, but not secrets: Glaze encrypts API keys and
 * its GitHub sign-in with its own keychain entry, which this app cannot read.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { app } from "./backend.js";

const DB = "course-notes.db";
/** Plain settings files, copied as they are. */
const SETTINGS = [
  "sync-settings.json",
  "blog-publish-settings.json",
  "cv-store.json",
  "meta-templates.json",
  "template-variables.json",
  "video-explainers.json",
  "shortcuts-settings.json",
];

/** The Glaze app's data folder: an app.glaze.macos.*-local folder holding course-notes.db. */
export function findGlazeDir(): string | null {
  if (process.env.CN_GLAZE_DIR) return fs.existsSync(path.join(process.env.CN_GLAZE_DIR, DB)) ? process.env.CN_GLAZE_DIR : null;
  const support = path.join(os.homedir(), "Library", "Application Support");
  let names: string[] = [];
  try {
    names = fs.readdirSync(support).filter((n) => /^app\.glaze\.macos\..+-local$/.test(n));
  } catch {
    return null;
  }
  const found = names
    .map((n) => path.join(support, n))
    .filter((dir) => fs.existsSync(path.join(dir, DB)))
    .map((dir) => ({ dir, mtime: fs.statSync(path.join(dir, DB)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return found[0]?.dir ?? null;
}

export interface GlazeCounts {
  topics: number;
  lessons: number;
  paths: number;
  jobs: number;
}

/** What a data folder holds, for the confirmation message. */
export function countData(dir: string): GlazeCounts | null {
  const file = path.join(dir, DB);
  if (!fs.existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const n = (table: string) => {
      try {
        return Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
      } catch {
        return 0;
      }
    };
    return { topics: n("topics"), lessons: n("lessons"), paths: n("learning_paths"), jobs: n("job_postings") };
  } finally {
    db.close();
  }
}

export const hasLocalData = () => fs.existsSync(path.join(app.getPath("userData"), DB));

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

/**
 * Replaces this app's data with the Glaze app's. Whatever was here first is
 * moved into a "Before Glaze import …" folder, so nothing is lost. The database
 * must not be open (the caller relaunches the app afterwards).
 */
export function importGlazeData(glazeDir: string, dataDir = app.getPath("userData")): { keptIn: string | null } {
  const source = path.join(glazeDir, DB);
  if (!fs.existsSync(source)) throw new Error("The Glaze Course Notes data couldn't be found.");
  fs.mkdirSync(dataDir, { recursive: true });

  // Copy into a temporary file first, so a failed copy leaves the current data alone.
  const incoming = path.join(dataDir, `.${DB}.incoming`);
  fs.rmSync(incoming, { force: true });
  const src = new DatabaseSync(source, { readOnly: true });
  try {
    src.exec(`VACUUM INTO '${incoming.replaceAll("'", "''")}'`);
  } finally {
    src.close();
  }

  let keptIn: string | null = null;
  const existing = [DB, `${DB}-wal`, `${DB}-shm`, ...SETTINGS, "ai-secrets.json", "github-backup-settings.json"].filter((f) =>
    fs.existsSync(path.join(dataDir, f)),
  );
  if (existing.includes(DB)) {
    keptIn = path.join(dataDir, `Before Glaze import ${stamp()}`);
    fs.mkdirSync(keptIn, { recursive: true });
    for (const f of existing) {
      if (f === "ai-secrets.json") fs.copyFileSync(path.join(dataDir, f), path.join(keptIn, f));
      else fs.renameSync(path.join(dataDir, f), path.join(keptIn, f));
    }
  }
  fs.renameSync(incoming, path.join(dataDir, DB));

  for (const f of SETTINGS) {
    const from = path.join(glazeDir, f);
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(dataDir, f));
  }

  // GitHub backup: keep the chosen account and repository, not the Glaze sign-in.
  const gh = readJson(path.join(glazeDir, "github-backup-settings.json"));
  if (gh) {
    delete gh.viewerLogin;
    writeJson(path.join(dataDir, "github-backup-settings.json"), gh);
  }

  // AI: keep the chosen provider and models. The keys stay with Glaze (encrypted with its keychain entry).
  const ai = readJson(path.join(glazeDir, "ai-secrets.json"));
  if (ai) {
    const mine = readJson(path.join(dataDir, "ai-secrets.json")) ?? {};
    if (typeof ai.defaultProvider === "string") mine.defaultProvider = ai.defaultProvider;
    if (ai.modelIds && typeof ai.modelIds === "object") mine.modelIds = ai.modelIds;
    writeJson(path.join(dataDir, "ai-secrets.json"), mine, 0o600);
  }
  return { keptIn };
}

function readJson(file: string): Record<string, any> | null {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
function writeJson(file: string, value: unknown, mode = 0o644) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode });
}
