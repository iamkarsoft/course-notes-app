import React from "react";

/**
 * Remembers which course cards the user collapsed or expanded, in `localStorage`. It's a UI
 * preference (not app data), so it doesn't sync — mirrors `use-daily-study-minutes.ts`.
 * Courses the user hasn't toggled follow the default passed in.
 */

const STORAGE_KEY = "course-notes.course-collapsed.v2";
/** Older format: a list of collapsed course ids. Read once so earlier choices carry over. */
const LEGACY_KEY = "course-notes.collapsed-courses.v1";

function readChoices(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, boolean>)
        : {};
    }
    const legacy: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    return Object.fromEntries(
      (Array.isArray(legacy) ? legacy : [])
        .filter((id): id is string => typeof id === "string")
        .map((id) => [id, true]),
    );
  } catch {
    return {};
  }
}

const REVEAL_EVENT = "course-notes:reveal-element";

/**
 * Asks any collapsed course or path section containing `elementId` to open, then scrolls to it
 * once it has rendered. Used by in-page search results.
 */
export function revealAndScrollTo(elementId: string): void {
  window.dispatchEvent(new CustomEvent(REVEAL_EVENT, { detail: elementId }));
  window.setTimeout(() => {
    document.getElementById(elementId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 80);
}

/**
 * Whether a course's (or path section's) content is collapsed, and a toggle that remembers the
 * choice. Until the user toggles it, it follows `defaultCollapsed`. It opens by itself when a
 * search result inside it is chosen — `containedElementIds` are the DOM ids rendered inside it.
 */
export function useCourseCollapsed(
  id: string,
  defaultCollapsed: boolean,
  containedElementIds: string[] = [],
): [boolean, () => void] {
  const [choice, setChoice] = React.useState<boolean | undefined>(() => readChoices()[id]);
  const collapsed = choice ?? defaultCollapsed;

  const remember = React.useCallback(
    (next: boolean) => {
      setChoice(next);
      try {
        const choices = readChoices();
        choices[id] = next;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
      } catch {
        // Storage may be unavailable — the state stays in memory only.
      }
    },
    [id],
  );

  const toggle = React.useCallback(() => remember(!collapsed), [collapsed, remember]);

  const containedKey = containedElementIds.join("|");
  React.useEffect(() => {
    if (!collapsed || !containedKey) return;
    const contained = new Set(containedKey.split("|"));
    const onReveal = (event: Event) => {
      const target = (event as CustomEvent<string>).detail;
      if (contained.has(target)) remember(false);
    };
    window.addEventListener(REVEAL_EVENT, onReveal);
    return () => window.removeEventListener(REVEAL_EVENT, onReveal);
  }, [collapsed, containedKey, remember]);

  return [collapsed, toggle];
}
