/**
 * Sync / import / export service
 *
 * Provides three related capabilities on top of the courses database:
 *   - Manual backup: write the whole database to a JSON file the user picks.
 *   - Manual import: merge a JSON backup file into the current database.
 *   - Two-way sync: link a shared JSON file (e.g. in iCloud Drive / Dropbox);
 *     the app merges it in and writes the merged result back, so two Macs
 *     pointed at the same file converge.
 *
 * Merge rules (mapped from the "videos/collections" spec onto this app's
 * entities — topics, chapters, lessons, courses, blog posts):
 *   - Last-edit-wins per item: every entity carries `updatedAt`; the side with
 *     the newer `updatedAt` wins.
 *   - Deletion tombstones travel in the file, so a delete on one Mac removes the
 *     item on the other instead of it resurrecting from the union.
 *   - Referential cleanup: children of a removed topic are dropped; a lesson
 *     whose chapter no longer survives is re-parented to "loose" (chapterId null)
 *     so the note itself is never lost.
 */

import * as fs from "fs";
import * as path from "path";

import { app, logger } from "@glaze/core/backend";

import * as db from "./courses-db.js";
import type {
  BlogPost,
  Chapter,
  Course,
  Lesson,
  SyncSnapshot,
  Tombstone,
  TombstoneEntity,
  Topic,
} from "./courses-db.js";
import type { LearningPath, PathSection, PathStep } from "./paths-db.js";
import type { JobPosting } from "./job-board-db.js";

export interface SyncStatus {
  /** Whether a shared sync file is currently linked. */
  linked: boolean;
  /** Absolute path of the linked file, or null when unlinked. */
  filePath: string | null;
  /** Epoch ms of the last successful sync, or null. */
  lastSyncedAt: number | null;
  /** Whether local data has been edited since `lastSyncedAt` and hasn't been pushed to the sync file yet. */
  hasPendingChanges: boolean;
  /** Size in bytes of the linked file on disk, or null when unlinked/unavailable. */
  fileSizeBytes: number | null;
  /** Minutes between automatic syncs, or 0 when automatic sync is off. */
  autoSyncIntervalMinutes: number;
  /** Epoch ms the last time the automatic-sync timer itself fired (as opposed to a manual "Sync now"), or null if it never has. */
  lastAutoSyncAt: number | null;
}

async function statFileSize(filePath: string): Promise<number | null> {
  try {
    return (await fs.promises.stat(filePath)).size;
  } catch {
    return null;
  }
}

interface SyncSettings {
  syncFilePath?: string;
  lastSyncedAt?: number;
  autoSyncIntervalMinutes?: number;
  lastAutoSyncAt?: number;
}

function settingsPath(): string {
  return path.join(app.getPath("userData"), "sync-settings.json");
}

async function readSettings(): Promise<SyncSettings> {
  try {
    const raw = await fs.promises.readFile(settingsPath(), "utf-8");
    return JSON.parse(raw) as SyncSettings;
  } catch {
    return {};
  }
}

async function writeSettings(settings: SyncSettings): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(settingsPath(), JSON.stringify(settings, null, 2), "utf-8");
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const settings = await readSettings();
  const linked = Boolean(settings.syncFilePath);
  const lastSyncedAt = settings.lastSyncedAt ?? null;
  return {
    linked,
    filePath: settings.syncFilePath ?? null,
    lastSyncedAt,
    hasPendingChanges: linked && hasChangesSince(lastSyncedAt),
    fileSizeBytes: settings.syncFilePath ? await statFileSize(settings.syncFilePath) : null,
    autoSyncIntervalMinutes: settings.autoSyncIntervalMinutes ?? 0,
    lastAutoSyncAt: settings.lastAutoSyncAt ?? null,
  };
}

// ── Automatic sync scheduler ─────────────────────────────────────────────

let autoSyncTimer: ReturnType<typeof setInterval> | null = null;
let autoSyncCompleteListener: (() => void) | null = null;

/** Registers a callback fired after each successful automatic sync (the handler layer uses this to broadcast `sync:dataChanged`). */
export function setAutoSyncCompleteListener(listener: () => void): void {
  autoSyncCompleteListener = listener;
}

function clearAutoSyncTimer(): void {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }
}

/** (Re)starts the timer from whatever is currently in settings; a no-op interval means "off". */
async function scheduleAutoSync(): Promise<void> {
  clearAutoSyncTimer();
  const settings = await readSettings();
  if (!settings.syncFilePath || !settings.autoSyncIntervalMinutes) return;
  autoSyncTimer = setInterval(() => {
    syncNow()
      .then(async () => {
        const current = await readSettings();
        await writeSettings({ ...current, lastAutoSyncAt: Date.now() });
        autoSyncCompleteListener?.();
      })
      .catch((error) => logger.error("sync", "Automatic sync failed", { message: String(error) }));
  }, settings.autoSyncIntervalMinutes * 60_000);
}

/** Starts the automatic-sync timer at app launch if one is configured. Call once, after the app is ready. */
export async function initAutoSync(): Promise<void> {
  await scheduleAutoSync();
}

/** Stops the automatic-sync timer. Call on app quit to avoid a leaked interval. */
export function stopAutoSync(): void {
  clearAutoSyncTimer();
}

/** Sets (or turns off, with `0`) how often to automatically run `syncNow()`. */
export async function setAutoSyncInterval(minutes: number): Promise<SyncStatus> {
  if (!Number.isInteger(minutes) || minutes < 0) {
    throw new Error("Invalid auto-sync interval.");
  }
  const settings = await readSettings();
  await writeSettings({ ...settings, autoSyncIntervalMinutes: minutes });
  await scheduleAutoSync();
  return getSyncStatus();
}

/** True if any entity was edited or deleted after `lastSyncedAt` (i.e. not yet reflected in the sync file). */
function hasChangesSince(lastSyncedAt: number | null): boolean {
  if (lastSyncedAt === null) return false;
  const snapshot = db.exportSnapshot();
  const editedAfter = (items: { updatedAt: number }[]) => items.some((item) => item.updatedAt > lastSyncedAt);
  return (
    editedAfter(snapshot.topics) ||
    editedAfter(snapshot.chapters) ||
    editedAfter(snapshot.lessons) ||
    editedAfter(snapshot.courses) ||
    editedAfter(snapshot.blogPosts) ||
    editedAfter(snapshot.learningPaths) ||
    editedAfter(snapshot.pathSections) ||
    editedAfter(snapshot.pathSteps) ||
    editedAfter(snapshot.jobPostings) ||
    snapshot.tombstones.some((ts) => ts.deletedAt > lastSyncedAt)
  );
}

// ── Snapshot file I/O ─────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Parses and shallow-validates a snapshot read from disk. Missing arrays default to empty. */
function parseSnapshot(raw: string, filePath: string): SyncSnapshot {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`"${path.basename(filePath)}" is not a valid backup file (invalid JSON).`);
  }
  if (!isRecord(data)) {
    throw new Error(`"${path.basename(filePath)}" is not a valid backup file.`);
  }

  const arr = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  return {
    version: typeof data.version === "number" ? data.version : db.SYNC_SNAPSHOT_VERSION,
    exportedAt: typeof data.exportedAt === "number" ? data.exportedAt : 0,
    topics: arr<Topic>(data.topics),
    chapters: arr<Chapter>(data.chapters),
    lessons: arr<Lesson>(data.lessons),
    courses: arr<Course>(data.courses),
    blogPosts: arr<BlogPost>(data.blogPosts),
    // Missing in backups written before learning paths / job board joined the sync snapshot.
    learningPaths: arr<LearningPath>(data.learningPaths),
    pathSections: arr<PathSection>(data.pathSections),
    pathSteps: arr<PathStep>(data.pathSteps),
    jobPostings: arr<JobPosting>(data.jobPostings),
    tombstones: arr<Tombstone>(data.tombstones),
  };
}

async function readSnapshotFile(filePath: string): Promise<SyncSnapshot | null> {
  try {
    const raw = await fs.promises.readFile(filePath, "utf-8");
    return parseSnapshot(raw, filePath);
  } catch (error) {
    // Missing file is a normal case (first-ever sync); rethrow real parse errors.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    if (error instanceof Error && error.message.includes("backup file")) throw error;
    throw error;
  }
}

async function writeSnapshotFile(filePath: string, snapshot: SyncSnapshot): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  // Write beside the file, then swap it in, so a crash never leaves a half-written sync file.
  const tmp = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.tmp`);
  await fs.promises.writeFile(tmp, JSON.stringify(snapshot, null, 2), "utf-8");
  await fs.promises.rename(tmp, filePath);
}

// ── Merge engine ──────────────────────────────────────────────────────────

/** Keeps, per id, whichever version has the newer `updatedAt` (last-edit-wins). */
function mergeById<T extends { id: string; updatedAt: number }>(local: T[], remote: T[]): Map<string, T> {
  const merged = new Map<string, T>();
  for (const item of local) merged.set(item.id, item);
  for (const item of remote) {
    const existing = merged.get(item.id);
    if (!existing || item.updatedAt > existing.updatedAt) merged.set(item.id, item);
  }
  return merged;
}

/** Keeps, per (entityType,id), the tombstone with the latest `deletedAt`. */
function mergeTombstones(local: Tombstone[], remote: Tombstone[]): Map<string, Tombstone> {
  const merged = new Map<string, Tombstone>();
  for (const ts of [...local, ...remote]) {
    const key = `${ts.entityType}:${ts.id}`;
    const existing = merged.get(key);
    if (!existing || ts.deletedAt > existing.deletedAt) merged.set(key, ts);
  }
  return merged;
}

/**
 * Merges two snapshots into one convergent snapshot.
 *
 * For each entity: pick the newest version, then apply tombstones — a deletion
 * suppresses the item unless the item was edited *after* the deletion (in which
 * case the edit wins and the tombstone is dropped as stale). Finally prune rows
 * that would be orphaned.
 */
export function mergeSnapshots(local: SyncSnapshot, remote: SyncSnapshot): SyncSnapshot {
  const tombstones = mergeTombstones(local.tombstones, remote.tombstones);

  const topics = mergeById(local.topics, remote.topics);
  const chapters = mergeById(local.chapters, remote.chapters);
  const lessons = mergeById(local.lessons, remote.lessons);
  const courses = mergeById(local.courses, remote.courses);
  const blogPosts = mergeById(local.blogPosts, remote.blogPosts);
  const learningPaths = mergeById(local.learningPaths, remote.learningPaths);
  const pathSections = mergeById(local.pathSections, remote.pathSections);
  const pathSteps = mergeById(local.pathSteps, remote.pathSteps);
  const jobPostings = mergeById(local.jobPostings, remote.jobPostings);
  // The Glaze app shares this file but doesn't know about applications, so a newer edit from it
  // arrives without the field. Keep the one we have instead of losing the plan and answers.
  for (const other of [...local.jobPostings, ...remote.jobPostings]) {
    const winner = jobPostings.get(other.id);
    if (winner && winner.application === undefined && other.application) {
      jobPostings.set(other.id, { ...winner, application: other.application });
    }
  }

  // Apply tombstones. A tombstone stays "live" unless a surviving edit supersedes it.
  const liveTombstones: Tombstone[] = [];
  const applyTombstones = <T extends { id: string; updatedAt: number }>(
    entityType: TombstoneEntity,
    map: Map<string, T>,
  ): void => {
    for (const ts of tombstones.values()) {
      if (ts.entityType !== entityType) continue;
      const item = map.get(ts.id);
      if (item && item.updatedAt > ts.deletedAt) {
        // Item was re-created / edited after deletion → keep the item, drop the tombstone.
        continue;
      }
      if (item) map.delete(ts.id);
      liveTombstones.push(ts);
    }
  };

  applyTombstones("topic", topics);
  applyTombstones("chapter", chapters);
  applyTombstones("lesson", lessons);
  applyTombstones("course", courses);
  applyTombstones("blogPost", blogPosts);
  applyTombstones("learningPath", learningPaths);
  applyTombstones("pathSection", pathSections);
  applyTombstones("pathStep", pathSteps);
  applyTombstones("jobPosting", jobPostings);

  // Referential cleanup so importSnapshot's inserts never hit a missing parent.
  const topicIds = new Set(topics.keys());
  const chapterIds = new Set([...chapters.values()].filter((c) => topicIds.has(c.topicId)).map((c) => c.id));

  const keptChapters = [...chapters.values()].filter((c) => topicIds.has(c.topicId));
  const keptCourses = [...courses.values()].filter((c) => topicIds.has(c.topicId));
  const keptBlogPosts = [...blogPosts.values()].filter((b) => topicIds.has(b.topicId));
  const keptLessons = [...lessons.values()]
    .filter((l) => topicIds.has(l.topicId))
    .map((l) => (l.chapterId && !chapterIds.has(l.chapterId) ? { ...l, chapterId: null } : l));

  const pathIds = new Set(learningPaths.keys());
  const keptPathSections = [...pathSections.values()].filter((s) => pathIds.has(s.pathId));
  const sectionIds = new Set(keptPathSections.map((s) => s.id));

  const survivingSteps = [...pathSteps.values()].filter((st) => pathIds.has(st.pathId));
  const stepIds = new Set(survivingSteps.map((st) => st.id));
  const keptPathSteps = survivingSteps.map((st) => {
    const reSectioned = st.sectionId && !sectionIds.has(st.sectionId) ? { ...st, sectionId: null } : st;
    return reSectioned.parentStepId && !stepIds.has(reSectioned.parentStepId)
      ? { ...reSectioned, parentStepId: null }
      : reSectioned;
  });

  // A job posting isn't owned by its path (unlike sections/steps) — if the path is gone, keep the
  // posting but drop the dangling reference instead of deleting it.
  const keptJobPostings = [...jobPostings.values()].map((j) =>
    j.pathId && !pathIds.has(j.pathId) ? { ...j, pathId: null } : j,
  );

  return {
    version: db.SYNC_SNAPSHOT_VERSION,
    exportedAt: Date.now(),
    topics: [...topics.values()],
    chapters: keptChapters,
    lessons: keptLessons,
    courses: keptCourses,
    blogPosts: keptBlogPosts,
    // A path isn't owned by its tagged topics — drop tags whose topic is gone, keep the path.
    learningPaths: [...learningPaths.values()].map((p) => {
      const tags = p.topicIds ?? [];
      const surviving = tags.filter((id) => topicIds.has(id));
      return surviving.length === tags.length && p.topicIds ? p : { ...p, topicIds: surviving };
    }),
    pathSections: keptPathSections,
    pathSteps: keptPathSteps,
    jobPostings: keptJobPostings,
    tombstones: liveTombstones,
  };
}

// ── Operations ──────────────────────────────────────────────────────────────

/** Merges the file at `filePath` into the DB, writes the merged result back, and returns it. */
function mergeWithFile(remote: SyncSnapshot | null): SyncSnapshot {
  const local = db.exportSnapshot();
  const merged = remote ? mergeSnapshots(local, remote) : local;
  if (remote) db.importSnapshot(merged);
  return merged;
}

/** Links a shared file and performs an initial two-way sync (creating the file if new). */
export async function linkSyncFile(filePath: string): Promise<SyncStatus> {
  const trimmed = filePath.trim();
  if (!trimmed) throw new Error("No file path provided.");

  const remote = await readSnapshotFile(trimmed);
  const merged = mergeWithFile(remote);
  await writeSnapshotFile(trimmed, merged);

  const settings = await readSettings();
  await writeSettings({ ...settings, syncFilePath: trimmed, lastSyncedAt: Date.now() });
  await scheduleAutoSync();
  logger.info("sync", "Linked sync file", { filePath: trimmed, hadRemote: Boolean(remote) });
  return getSyncStatus();
}

export async function unlinkSyncFile(): Promise<SyncStatus> {
  await writeSettings({});
  await scheduleAutoSync();
  logger.info("sync", "Unlinked sync file");
  return getSyncStatus();
}

/** Runs a two-way sync against the currently linked file. */
export async function syncNow(): Promise<SyncStatus> {
  const settings = await readSettings();
  if (!settings.syncFilePath) throw new Error("No sync file is linked.");

  const remote = await readSnapshotFile(settings.syncFilePath);
  const merged = mergeWithFile(remote);
  await writeSnapshotFile(settings.syncFilePath, merged);

  await writeSettings({ ...settings, lastSyncedAt: Date.now() });
  logger.info("sync", "Synced with file", { filePath: settings.syncFilePath });
  return getSyncStatus();
}

/** Writes a full one-off backup to `filePath` without linking it (manual export). */
export async function exportToFile(filePath: string): Promise<void> {
  const trimmed = filePath.trim();
  if (!trimmed) throw new Error("No file path provided.");
  await writeSnapshotFile(trimmed, db.exportSnapshot());
  logger.info("sync", "Exported backup", { filePath: trimmed });
}

/** Merges a backup file into the current database without linking it (manual import). */
export async function importFromFile(filePath: string): Promise<void> {
  const trimmed = filePath.trim();
  if (!trimmed) throw new Error("No file path provided.");
  const remote = await readSnapshotFile(trimmed);
  if (!remote) throw new Error(`File not found: ${trimmed}`);
  const merged = mergeSnapshots(db.exportSnapshot(), remote);
  db.importSnapshot(merged);
  logger.info("sync", "Imported backup", { filePath: trimmed });
}
