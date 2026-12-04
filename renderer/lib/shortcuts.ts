import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

// In-app keyboard shortcuts: typed IPC client, keyboard-event helpers, and a hook
// that keeps the main window in sync with shortcuts recorded in Settings.

export type ShortcutId = "search" | "importRoadmap";
export type Shortcuts = Record<ShortcutId, string>;

export const DEFAULT_SHORTCUTS: Shortcuts = {
  search: "Cmd+K",
  importRoadmap: "Cmd+Shift+I",
};

export const SHORTCUT_LABELS: { id: ShortcutId; label: string; description: string }[] = [
  { id: "search", label: "Search", description: "Open Home and focus the global search." },
  { id: "importRoadmap", label: "Import Learning Path", description: "Open the Import Roadmap dialog." },
];

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const shortcutsApi = {
  get(): Promise<Shortcuts> {
    return invoke<Shortcuts>("shortcuts:get");
  },

  /** Empty string disables the shortcut; `null` restores the default. */
  set(id: ShortcutId, shortcut: string | null): Promise<Shortcuts> {
    return invoke<Shortcuts>("shortcuts:set", { id, shortcut });
  },
};

const MODIFIER_KEYS = new Set(["Meta", "Control", "Alt", "Shift", "CapsLock", "Fn"]);

/** Serializes a keydown as e.g. "Cmd+Shift+I". Returns null for bare modifier presses. */
export function eventToShortcut(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  let key: string;
  if (event.code.startsWith("Key")) key = event.code.slice(3);
  else if (event.code.startsWith("Digit")) key = event.code.slice(5);
  else if (event.key === " ") key = "Space";
  else key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Cmd");
  parts.push(key);
  return parts.join("+");
}

const SYMBOLS: Record<string, string> = {
  Ctrl: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Cmd: "⌘",
  Enter: "↩",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Backspace: "⌫",
  Tab: "⇥",
};

/** "Cmd+Shift+I" → "⇧⌘I" */
export function formatShortcut(shortcut: string): string {
  return shortcut
    .split("+")
    .map((part) => SYMBOLS[part] ?? part)
    .join("");
}

export function useShortcuts(): Shortcuts {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["shortcuts"], queryFn: () => shortcutsApi.get() });

  React.useEffect(() => {
    const unsubscribe = window.glazeAPI.glaze.ipc.onNotification("shortcuts:changed", (next) => {
      queryClient.setQueryData(["shortcuts"], next as Shortcuts);
    });
    return unsubscribe;
  }, [queryClient]);

  return data ?? DEFAULT_SHORTCUTS;
}

// Cmd+K navigates to Home, which may not be mounted yet — so the request is kept
// pending until the Home search field consumes it.
const SEARCH_EVENT = "course-notes:focus-search";
let searchPending = false;

export function requestGlobalSearch(): void {
  searchPending = true;
  window.dispatchEvent(new Event(SEARCH_EVENT));
}

export function useGlobalSearchRequest(onRequest: () => void): void {
  const callbackRef = React.useRef(onRequest);
  callbackRef.current = onRequest;

  React.useEffect(() => {
    const consume = () => {
      if (!searchPending) return;
      searchPending = false;
      callbackRef.current();
    };
    consume();
    window.addEventListener(SEARCH_EVENT, consume);
    return () => window.removeEventListener(SEARCH_EVENT, consume);
  }, []);
}
