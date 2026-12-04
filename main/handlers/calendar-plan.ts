/**
 * Calendar plan IPC handlers
 *
 * Thin boundary layer for the "Plan from Calendar" feature: reads the
 * user's calendar + generates a dated study schedule via AI, and creates
 * confirmed sessions as calendar events. Channels namespaced `calendarPlan:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import {
  generateCalendarPlan,
  createCalendarSessions,
  PLAN_KINDS,
  type PlanSource,
  type CalendarPlanResult,
  type CreateSessionInput,
  type StudySessionInput,
} from "../services/calendar-plan.js";

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("Expected an object argument");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value.trim();
}

function optionalString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toStudyItem(raw: unknown): StudySessionInput {
  const rec = asRecord(raw);
  return {
    name: requireString(rec.name, "items[].name"),
    url: optionalString(rec.url),
    notes: optionalString(rec.notes),
  };
}

function toPlanSource(value: unknown): PlanSource {
  const raw = asRecord(value);
  const kind = PLAN_KINDS.find((k) => k === raw.kind);
  if (!kind) throw new Error('Missing or invalid "kind"');
  const items = Array.isArray(raw.items) ? raw.items.map(toStudyItem) : [];
  return {
    kind,
    name: requireString(raw.name, "name"),
    description: optionalString(raw.description),
    items,
  };
}

const DEFAULT_DAILY_MINUTES = 60;

function toDailyMinutes(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : DEFAULT_DAILY_MINUTES;
}

/** Average lesson length in minutes; 0 means not given, so the AI judges item lengths itself. */
function toLessonMinutes(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 480
    ? Math.round(value)
    : 0;
}

function toCreateSession(raw: unknown): CreateSessionInput {
  const rec = asRecord(raw);
  return {
    title: requireString(rec.title, "sessions[].title"),
    date: requireString(rec.date, "sessions[].date"),
    startTime: requireString(rec.startTime, "sessions[].startTime"),
    durationMinutes:
      typeof rec.durationMinutes === "number" && Number.isFinite(rec.durationMinutes)
        ? Math.round(rec.durationMinutes)
        : 60,
    focus: optionalString(rec.focus),
  };
}

export function registerCalendarPlanHandlers(): void {
  ipcMain.handle(
    "calendarPlan:generate",
    async (_event, arg: unknown): Promise<CalendarPlanResult> => {
      const rec = asRecord(arg);
      const source = toPlanSource(rec.source);
      const dailyMinutes = toDailyMinutes(rec.dailyMinutes);
      const lessonMinutes = toLessonMinutes(rec.lessonMinutes);
      try {
        return await generateCalendarPlan(source, dailyMinutes, lessonMinutes);
      } catch (error) {
        logger.error("handlers", "calendarPlan:generate failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  ipcMain.handle(
    "calendarPlan:createEvents",
    async (_event, arg: unknown): Promise<{ created: number }> => {
      if (!Array.isArray(arg)) {
        throw new Error("Expected an array of sessions");
      }
      const sessions = arg.map(toCreateSession);
      try {
        return await createCalendarSessions(sessions);
      } catch (error) {
        logger.error("handlers", "calendarPlan:createEvents failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  logger.info("handlers", "✓ Calendar plan handlers registered");
}
