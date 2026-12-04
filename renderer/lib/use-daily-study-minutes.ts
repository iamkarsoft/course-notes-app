import React from "react";

/**
 * Persists the user's preferred daily study time for "Plan from Calendar" to
 * `localStorage`. It's a UI preference (not app data), so it doesn't need a
 * backend/schema change — mirrors the `use-sidebar-order.ts` pattern.
 */

const STORAGE_KEY = "course-notes.calendar-plan-daily-minutes.v1";

export const DAILY_STUDY_MINUTES_OPTIONS = [30, 60, 120, 180, 360, 480] as const;

export type DailyStudyMinutes = (typeof DAILY_STUDY_MINUTES_OPTIONS)[number];

const DEFAULT_MINUTES: DailyStudyMinutes = 60;

export function formatDailyStudyMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

function readStored(): DailyStudyMinutes | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return (DAILY_STUDY_MINUTES_OPTIONS as readonly number[]).includes(parsed)
      ? (parsed as DailyStudyMinutes)
      : null;
  } catch {
    return null;
  }
}

export function useDailyStudyMinutes(): [DailyStudyMinutes, (next: DailyStudyMinutes) => void] {
  const [minutes, setMinutes] = React.useState<DailyStudyMinutes>(
    () => readStored() ?? DEFAULT_MINUTES,
  );

  const update = React.useCallback((next: DailyStudyMinutes) => {
    setMinutes(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Storage may be unavailable (private mode, quota) — preference stays in-memory only.
    }
  }, []);

  return [minutes, update];
}

const LESSON_STORAGE_KEY = "course-notes.calendar-plan-lesson-minutes.v1";

/** Average lesson length choices; 0 means "Not sure", leaving item lengths to the AI. */
export const LESSON_MINUTES_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120] as const;

export type LessonMinutes = (typeof LESSON_MINUTES_OPTIONS)[number];

export function formatLessonMinutes(minutes: number): string {
  if (minutes === 0) return "Not sure";
  return minutes < 60 ? `${minutes} minutes` : formatDailyStudyMinutes(minutes);
}

/** The learner's average lesson length for "Plan from Calendar", remembered in `localStorage`. */
export function useAverageLessonMinutes(): [LessonMinutes, (next: LessonMinutes) => void] {
  const [minutes, setMinutes] = React.useState<LessonMinutes>(() => {
    try {
      const parsed = Number(localStorage.getItem(LESSON_STORAGE_KEY));
      return (LESSON_MINUTES_OPTIONS as readonly number[]).includes(parsed)
        ? (parsed as LessonMinutes)
        : 0;
    } catch {
      return 0;
    }
  });

  const update = React.useCallback((next: LessonMinutes) => {
    setMinutes(next);
    try {
      localStorage.setItem(LESSON_STORAGE_KEY, String(next));
    } catch {
      // Storage may be unavailable — preference stays in-memory only.
    }
  }, []);

  return [minutes, update];
}
