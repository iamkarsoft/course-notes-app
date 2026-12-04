import React from "react";

/**
 * Persists the user's custom sidebar item order to `localStorage`. Sidebar items are navigation
 * entries (not DB entities), so a UI-only preference store is the right fit — no backend/schema
 * changes. Falls back to the canonical order on first load or if storage is unavailable.
 */

const STORAGE_KEY = "course-notes.sidebar-order.v1";

export const SIDEBAR_ITEM_IDS = [
  "home",
  "topics",
  "paths",
  "jobs",
  "blog-posts",
  "videos",
  "explain",
  "archived",
] as const;

export type SidebarItemId = (typeof SIDEBAR_ITEM_IDS)[number];

function readStored(): SidebarItemId[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    // Keep only known ids, preserve order, append any missing canonical ids at the end.
    const known = parsed.filter((id): id is SidebarItemId =>
      (SIDEBAR_ITEM_IDS as readonly string[]).includes(id as string),
    );
    const missing = SIDEBAR_ITEM_IDS.filter((id) => !known.includes(id));
    return [...known, ...missing];
  } catch {
    return null;
  }
}

export function useSidebarOrder(): [SidebarItemId[], (next: SidebarItemId[]) => void] {
  const [order, setOrder] = React.useState<SidebarItemId[]>(
    () => readStored() ?? ([...SIDEBAR_ITEM_IDS] as SidebarItemId[]),
  );

  const update = React.useCallback((next: SidebarItemId[]) => {
    setOrder(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable (private mode, quota) — order stays in-memory only.
    }
  }, []);

  return [order, update];
}
