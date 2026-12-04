import React from "react";

/**
 * The "Auto-format markdown on save" preference, remembered in `localStorage` and shared by every
 * editor (lesson, lesson notes, step notes, blog post) and the Settings window. It's a UI
 * preference, so it doesn't sync — mirrors `use-daily-study-minutes.ts`.
 */

const STORAGE_KEY = "course-notes.auto-format-markdown.v1";
/** Same-window change notice; the `storage` event covers other windows (e.g. Settings). */
const CHANGE_EVENT = "course-notes:auto-format-changed";

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function useAutoFormatMarkdown(): [
  boolean,
  (next: boolean | ((prev: boolean) => boolean)) => void,
] {
  const [enabled, setEnabled] = React.useState(readStored);

  React.useEffect(() => {
    const sync = () => setEnabled(readStored());
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) sync();
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = React.useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(readStored()) : next;
    setEnabled(value);
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Storage may be unavailable — the choice stays in memory only.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return [enabled, update];
}
