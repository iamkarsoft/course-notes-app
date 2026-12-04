import React from "react";
import { useTopics } from "./use-courses";
import { usePaths } from "./use-paths";

/**
 * Tracks the last topics and learning paths the user opened, most-recent-first,
 * in `localStorage`. These are navigation entries (not DB entities), so a
 * UI-only preference store is the right fit — no backend/schema changes.
 * Entries are capped and deduped; opening an item again bumps it to the top.
 */

const STORAGE_KEY = "course-notes.recent-items.v1";
const MAX_ITEMS = 6;

export type RecentKind = "topic" | "path";

export interface RecentEntry {
  kind: RecentKind;
  id: string;
  /** Epoch ms when the item was last opened. */
  at: number;
}

function readStored(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is RecentEntry =>
          e &&
          (e.kind === "topic" || e.kind === "path") &&
          typeof e.id === "string" &&
          typeof e.at === "number",
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function writeStored(items: RecentEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage may be unavailable (private mode, quota) — order stays in-memory only.
  }
}

/** Record (or bump) an item in the recent list. Safe to call from effect/effect. */
export function recordRecentItem(entry: RecentEntry): void {
  const next = [entry, ...readStored().filter((e) => !(e.kind === entry.kind && e.id === entry.id))].slice(
    0,
    MAX_ITEMS,
  );
  writeStored(next);
}

/**
 * Returns the recent entries, filtered to items that still exist as active
 * (non-archived) topics or paths. Resolves the display name + subtitle for each.
 */
export interface RecentItem extends RecentEntry {
  name: string;
  subtitle: string;
}

export function useRecentItems(limit = 3): RecentItem[] {
  const [stored, setStored] = React.useState<RecentEntry[]>(() => readStored());
  const { data: topics } = useTopics();
  const { data: paths } = usePaths();

  // Re-read storage when the window regains focus, in case another view recorded.
  React.useEffect(() => {
    const onFocus = () => setStored(readStored());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return React.useMemo(() => {
    const items: RecentItem[] = [];
    for (const e of stored) {
      if (e.kind === "topic") {
        const t = topics?.find((x) => x.id === e.id);
        if (!t || t.archivedAt) continue;
        items.push({ ...e, name: t.name, subtitle: topicSubtitle(t) });
      } else {
        const p = paths?.find((x) => x.id === e.id);
        if (!p || p.archivedAt) continue;
        items.push({ ...e, name: p.name, subtitle: pathSubtitle(p) });
      }
      if (items.length >= limit) break;
    }
    return items;
  }, [stored, topics, paths, limit]);
}

function topicSubtitle(t: { lessonCount: number; courseCount: number; chapterCount: number; blogPostCount: number }): string {
  const parts: string[] = [];
  if (t.courseCount > 0) parts.push(`${t.courseCount} ${t.courseCount === 1 ? "course" : "courses"}`);
  if (t.chapterCount > 0) parts.push(`${t.chapterCount} ${t.chapterCount === 1 ? "chapter" : "chapters"}`);
  if (t.lessonCount > 0) parts.push(`${t.lessonCount} ${t.lessonCount === 1 ? "lesson" : "lessons"}`);
  return parts.length > 0 ? parts.join(" · ") : "No lessons yet";
}

function pathSubtitle(p: { stepCount: number; completedStepCount: number; sectionCount: number }): string {
  if (p.stepCount === 0) return "No steps yet";
  return `${p.completedStepCount}/${p.stepCount} steps`;
}
