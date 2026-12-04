/**
 * Calendar-based learning plan generation
 *
 * Reads the user's upcoming macOS Calendar events, finds free time slots,
 * and asks the AI to map a learning path's (or course's) steps/lessons onto
 * those slots as a dated study schedule. Also creates the chosen sessions
 * as real calendar events via the Glaze `calendar` API.
 */

import {
  generateObject,
  generateText,
  NoObjectGeneratedError,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import { z } from "zod";

import { calendar, logger } from "@glaze/core/backend";

import { extractJsonText, repairJsonReply } from "./ai-json-repair.js";
import { getAIModel } from "./ai-provider.js";

const GENERATE_TIMEOUT_MS = 90000;

/** How far ahead to look at the calendar for free slots. */
const PLAN_HORIZON_DAYS = 14;
/** Max events to pull from the calendar (keeps the prompt bounded). */
const MAX_CALENDAR_EVENTS = 60;
/** Max study sessions the AI may propose. */
const MAX_SESSIONS = 20;

export interface CalendarEventWindow {
  title: string;
  /** RFC 3339 start. */
  start: string;
  /** RFC 3339 exclusive end. */
  end: string;
  /** Whether this is a busy block (a real event) or a free slot. */
  busy: boolean;
}

export interface StudySessionInput {
  name: string;
  /** Optional resource URL. */
  url: string;
  /** Optional freeform notes. */
  notes: string;
}

export interface ProposedSession {
  /** Stable index assigned by the AI (used as the key in the review list). */
  index: number;
  /** The step/lesson name this session covers. */
  title: string;
  /** ISO date (YYYY-MM-DD) the session is scheduled on. */
  date: string;
  /** Local start time, e.g. "14:00". */
  startTime: string;
  /** Session length in minutes. */
  durationMinutes: number;
  /** Short note on why this slot was chosen / what to focus on. */
  focus: string;
}

export interface CalendarPlanResult {
  /** The busy/free windows the AI was given (for transparency in the UI). */
  windows: CalendarEventWindow[];
  sessions: ProposedSession[];
}

const sessionSchema = z.object({
  index: z.number().describe("Stable 1-based index for this session"),
  title: z.string().describe("The step/lesson name this session covers"),
  date: z.string().describe("ISO date YYYY-MM-DD within the horizon"),
  startTime: z.string().describe('Local 24h start time "HH:MM"'),
  durationMinutes: z.number().int().min(15).max(480).describe("Session length in minutes"),
  focus: z.string().describe("One-line focus for this session"),
  block: z
    .number()
    .int()
    .optional()
    .describe("Study-day block number this session covers, when the items are grouped into blocks"),
});

const planSchema = z.object({
  sessions: z
    .array(sessionSchema)
    .describe(`Ordered study sessions fitting into the free slots; at most ${MAX_SESSIONS}`),
});

export type CalendarPlan = z.infer<typeof planSchema>;

export const PLAN_KINDS = ["path", "course", "section", "chapter", "lesson", "step"] as const;

const PLAN_KIND_LABEL: Record<(typeof PLAN_KINDS)[number], string> = {
  path: "learning path",
  course: "course",
  section: "section",
  chapter: "chapter",
  lesson: "lesson",
  step: "step",
};

/** Anything schedulable, serialized into a flat list of study items. */
export interface PlanSource {
  kind: (typeof PLAN_KINDS)[number];
  name: string;
  description: string;
  items: StudySessionInput[];
}

type PlannedSession = CalendarPlan["sessions"][number];

function firstString(raw: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Maps one loosely-shaped session onto the plan's shape. Null when it has no usable name or time. */
function readLooseSession(raw: unknown): PlannedSession | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const title = firstString(record, ["title", "name", "step", "item", "lesson"]);
  const start = firstString(record, ["startTime", "start_time", "start", "time"]);
  // `start` can be a bare time or a full date-time, in which case it also carries the date.
  const date = /\d{4}-\d{2}-\d{2}/.exec(firstString(record, ["date", "day"]) || start)?.[0];
  const time = /(\d{1,2}):(\d{2})/.exec(start);
  if (!title || !date || !time) return null;
  const rawDuration =
    record.durationMinutes ?? record.duration_minutes ?? record.duration ?? record.minutes;
  const duration = typeof rawDuration === "string" ? Number.parseInt(rawDuration, 10) : rawDuration;
  return {
    index: 0,
    title,
    date,
    startTime: `${time[1].padStart(2, "0")}:${time[2]}`,
    durationMinutes:
      typeof duration === "number" && Number.isFinite(duration)
        ? Math.min(Math.max(Math.round(duration), 15), 480)
        : 60,
    focus: firstString(record, ["focus", "notes", "description"]),
    block: typeof record.block === "number" ? record.block : undefined,
  };
}

/** Finds the session list in a reply. Models sometimes send it as a JSON string inside the JSON. */
function findSessionList(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      return findSessionList(JSON.parse(value));
    } catch {
      return undefined;
    }
  }
  if (typeof value !== "object" || value === null) return undefined;
  for (const entry of Object.values(value)) {
    const list = findSessionList(entry);
    if (list) return list;
  }
  return undefined;
}

/** Reads sessions out of a raw AI reply. Null when the reply has no readable list of sessions. */
function parseSessionsText(text: string | undefined): PlannedSession[] | null {
  if (!text) return null;
  const list = findSessionList(extractJsonText(text));
  if (!list) return null;
  const sessions = list
    .map(readLooseSession)
    .filter((session): session is PlannedSession => session !== null);
  return list.length > 0 && sessions.length === 0 ? null : sessions;
}

/**
 * Structured request first. A reply that doesn't match the schema is read leniently; failing that,
 * makes one plain-text request with the exact shape spelled out and reads that the same way.
 */
async function requestSessions(
  model: LanguageModel,
  messages: ModelMessage[],
): Promise<PlannedSession[]> {
  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: planSchema,
      maxOutputTokens: 4096,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      messages,
    });
    return object.sessions;
  } catch (error) {
    if (!NoObjectGeneratedError.isInstance(error)) throw error;
    logger.warn("calendar-plan", "Plan reply didn't match the schema", {
      finishReason: error.finishReason,
      cause: error.cause instanceof Error ? error.cause.message.slice(0, 500) : undefined,
      textLength: error.text?.length,
    });
    const salvaged = parseSessionsText(error.text);
    if (salvaged) return salvaged;
  }

  const { text } = await generateText({
    model,
    maxOutputTokens: 4096,
    abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
    messages: [
      ...messages,
      {
        role: "user",
        content:
          'Respond with ONLY a JSON object (no markdown fences, no commentary) in exactly this shape:\n{"sessions": [{"index": number, "title": string, "date": "YYYY-MM-DD", "startTime": "HH:MM", "durationMinutes": number, "focus": string}]}',
      },
    ],
  });
  const sessions = parseSessionsText(text);
  if (!sessions) {
    logger.error("calendar-plan", "Plan JSON fallback unreadable", { textLength: text.length });
    throw new Error("The AI returned a plan that couldn't be read. Try again.");
  }
  return sessions;
}

/** Ensures we have full calendar access, requesting it if needed. */
async function ensureCalendarAccess(): Promise<void> {
  const status = await calendar.status();
  if (status === "full-access") return;
  if (status === "denied" || status === "restricted") {
    throw new Error(
      "Calendar access is denied. Grant Course Notes access in System Settings → Privacy & Security → Calendars.",
    );
  }
  // not-determined / write-only / unknown → request full access
  const next = await calendar.requestAccess("full");
  if (next !== "full-access") {
    throw new Error(
      "Calendar access is required to build a plan from your calendar. Grant access in System Settings → Privacy & Security → Calendars.",
    );
  }
}

/** Pulls upcoming events (next PLAN_HORIZON_DAYS days) as busy windows. */
async function fetchBusyWindows(): Promise<CalendarEventWindow[]> {
  await ensureCalendarAccess();
  const start = new Date();
  const end = new Date(start.getTime() + PLAN_HORIZON_DAYS * 24 * 60 * 60 * 1000);
  const { events } = await calendar.getEvents({
    start: start.toISOString(),
    end: end.toISOString(),
    limit: MAX_CALENDAR_EVENTS,
  });
  return events.map((e) => {
    const startDate = e.start.kind === "date" ? e.start.date : e.start.dateTime;
    const endDate = e.end.kind === "date" ? e.end.date : e.end.dateTime;
    return {
      title: e.title,
      start: startDate,
      end: endDate,
      busy: true,
    };
  });
}

/** Builds a plain-text outline of the study items for the prompt. */
function itemsToOutline(items: StudySessionInput[]): string {
  return items
    .map((item, i) => {
      const parts = [`${i + 1}. ${item.name}`];
      if (item.url) parts.push(`   link: ${item.url}`);
      if (item.notes) parts.push(`   notes: ${item.notes}`);
      return parts.join("\n");
    })
    .join("\n");
}

interface StudyBlock {
  /** 1-based block number, in study order. */
  number: number;
  /** The items studied that day, with their 1-based position in the source list. */
  items: Array<{ position: number; name: string }>;
  minutes: number;
}

/**
 * Groups the items into study days: as many lessons of `lessonMinutes` as fit in `dailyMinutes`
 * (at least one per day, even when a single lesson runs longer than the daily time).
 */
export function buildStudyBlocks(
  items: StudySessionInput[],
  dailyMinutes: number,
  lessonMinutes: number,
): StudyBlock[] {
  const perDay = Math.max(1, Math.floor(dailyMinutes / lessonMinutes));
  const blocks: StudyBlock[] = [];
  for (let i = 0; i < items.length; i += perDay) {
    const chunk = items
      .slice(i, i + perDay)
      .map((item, j) => ({ position: i + j + 1, name: item.name }));
    blocks.push({ number: blocks.length + 1, items: chunk, minutes: chunk.length * lessonMinutes });
  }
  return blocks;
}

/**
 * Fits the AI's sessions to the computed blocks: each block's lessons are shared in order across
 * that block's sessions, and every session lasts exactly its lessons' total time. Sessions without
 * a usable block number take the next block in order.
 */
export function applyStudyBlocks(
  sessions: PlannedSession[],
  blocks: StudyBlock[],
  lessonMinutes: number,
): PlannedSession[] {
  const byBlock = new Map<number, PlannedSession[]>();
  let next = 1;
  for (const session of sessions) {
    const valid =
      typeof session.block === "number" && session.block >= 1 && session.block <= blocks.length;
    const number = valid ? session.block! : next;
    next = Math.max(next, number + 1);
    if (number > blocks.length) continue;
    byBlock.set(number, [...(byBlock.get(number) ?? []), session]);
  }

  const result: PlannedSession[] = [];
  for (const block of blocks) {
    const group = (byBlock.get(block.number) ?? []).sort((a, b) =>
      `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`),
    );
    const size = Math.ceil(block.items.length / Math.max(group.length, 1));
    group.forEach((session, i) => {
      const lessons = block.items.slice(i * size, (i + 1) * size);
      if (lessons.length === 0) return;
      const list = lessons.map((l) => l.name).join(" · ");
      result.push({
        ...session,
        block: block.number,
        title:
          lessons.length === 1
            ? lessons[0].name
            : `${lessons[0].name} + ${lessons.length - 1} more`,
        durationMinutes: lessons.length * lessonMinutes,
        focus: session.focus ? `${list}\n${session.focus}` : list,
      });
    });
  }
  return result;
}

/**
 * Generates a dated study schedule fitting the path/course items into free calendar slots. With
 * `lessonMinutes` set (and more than one item), the items are first grouped into study days by
 * how many lessons fit in `dailyMinutes`, and the AI only places those days on the calendar.
 */
export async function generateCalendarPlan(
  source: PlanSource,
  dailyMinutes: number,
  lessonMinutes = 0,
): Promise<CalendarPlanResult> {
  if (source.items.length === 0) {
    throw new Error(
      `Nothing to schedule. This ${PLAN_KIND_LABEL[source.kind]} is empty, or everything in it is already completed.`,
    );
  }

  const windows = await fetchBusyWindows();
  const horizonStart = new Date();
  const horizonEnd = new Date(horizonStart.getTime() + PLAN_HORIZON_DAYS * 24 * 60 * 60 * 1000);

  logger.info("calendar-plan", "Generating calendar plan", {
    kind: source.kind,
    name: source.name,
    itemCount: source.items.length,
    busyWindows: windows.length,
    dailyMinutes,
    lessonMinutes,
  });

  const blocks =
    lessonMinutes > 0 && source.items.length > 1
      ? buildStudyBlocks(source.items, dailyMinutes, lessonMinutes)
      : null;

  const pacingRules = blocks
    ? `- The study items are already grouped into numbered study days (blocks). Each block lists its lessons and exactly how many minutes they take (${lessonMinutes} minutes per lesson).
- Schedule each block on its own day, in block order, as ONE session lasting exactly the block's minutes. Only when a block is longer than 180 minutes, split it into two sessions on the same day (e.g. morning/evening) whose lengths add up to the block's minutes.
- Set "block" on every session to its block number, and title the session after the block's first lesson.
- Use free days in order and skip days that are already busy. If the horizon runs out, leave the remaining blocks unscheduled.`
    : `- The learner wants to study about ${dailyMinutes} minutes on each day they study. On a day you schedule study time, the session(s) for that day should together total close to ${dailyMinutes} minutes (never more than ${dailyMinutes + 30}): use a single session when ${dailyMinutes} <= 90 minutes, otherwise split that day's total across two sessions (e.g. morning/evening) so no single session exceeds about 3 hours.
- Prefer one study day's worth of sessions per free day; at most two sessions on a free day. Skip days that are already busy. Shorten an individual session below the daily target only for a clearly short remaining item.
- Spread sessions across the horizon; don't cram everything into the first day.
- Order sessions to follow the order of the study items when possible.
- Schedule only the sessions these items realistically need. Don't repeat or pad items to fill the horizon; a single short item usually needs just one session.`;

  const itemsBlock = blocks
    ? blocks
        .map(
          (b) =>
            `Block ${b.number} (${b.minutes} minutes): ${b.items.map((i) => `${i.position}. ${i.name}`).join("; ")}`,
        )
        .join("\n")
    : itemsToOutline(source.items);

  const busyBlock = windows.length
    ? windows
        .map(
          (w) =>
            `- ${new Date(w.start).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} → ${new Date(w.end).toLocaleString(undefined, { timeStyle: "short" })}: ${w.title}`,
        )
        .join("\n")
    : "(no upcoming events — the whole horizon is free)";

  const model = await getAIModel();

  try {
    const messages: ModelMessage[] = [
      {
        role: "system",
        content: `You are a study planner. Given a learner's upcoming calendar (busy blocks) and a list of things they want to learn, produce a realistic dated study schedule that fits the learning into the free time between their commitments.

Today is ${horizonStart.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}, and the current local time is ${toLocalDateTimeString(horizonStart).slice(11, 16)}.
The planning horizon runs through ${horizonEnd.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} (${PLAN_HORIZON_DAYS} days).

Rules:
- Only schedule sessions in FREE slots — never overlap a busy block.
- Every session must start after the current local time. Earlier today has already passed.
${pacingRules}
- Each session's "focus" should be a one-line note on what to concentrate on, drawn from the item's notes/url when available.
- Return at most ${MAX_SESSIONS} sessions. It's fine to leave items unscheduled if there isn't enough free time — don't invent extra free time.
- Dates must be ISO YYYY-MM-DD and within the horizon. Times are local 24h "HH:MM".`,
      },
      {
        role: "user",
        content: `Build a study schedule for "${source.name}".
${source.description ? `Description: ${source.description}\n` : ""}

Upcoming calendar (busy blocks):
${busyBlock}

${blocks ? "Study days to schedule" : "Study items to schedule"}:
${itemsBlock.slice(0, 12000)}`,
      },
    ];

    // Numbered here because the review list tracks each session by its index.
    const planned = await requestSessions(model, messages);
    const sessions = (blocks ? applyStudyBlocks(planned, blocks, lessonMinutes) : planned)
      .filter(
        (session) => new Date(`${session.date}T${session.startTime}:00`).getTime() > Date.now(),
      )
      .slice(0, MAX_SESSIONS)
      .map(({ block: _block, ...session }, position) => ({ ...session, index: position + 1 }));
    logger.info("calendar-plan", "Plan generated", { sessions: sessions.length });

    return { windows, sessions };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("calendar-plan", "Plan generation failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

export interface CreateSessionInput {
  title: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  focus: string;
}

/** Formats a Date as a local (no UTC offset) ISO 8601 date-time, as `calendar.createEvent` requires when `timeZone: null`. */
function toLocalDateTimeString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Creates real calendar events for the confirmed sessions. */
export async function createCalendarSessions(
  sessions: CreateSessionInput[],
): Promise<{ created: number }> {
  if (sessions.length === 0) return { created: 0 };
  await ensureCalendarAccess();

  let created = 0;
  for (const session of sessions) {
    // Combine ISO date + local time into a local Date.
    const start = new Date(`${session.date}T${session.startTime}:00`);
    if (Number.isNaN(start.getTime())) {
      logger.warn("calendar-plan", "Skipping invalid session time", session);
      continue;
    }
    const end = new Date(start.getTime() + session.durationMinutes * 60 * 1000);
    try {
      await calendar.createEvent({
        title: session.title,
        start: { kind: "date-time", dateTime: toLocalDateTimeString(start), timeZone: null },
        end: { kind: "date-time", dateTime: toLocalDateTimeString(end), timeZone: null },
        notes: session.focus,
      });
      created += 1;
    } catch (error) {
      logger.error("calendar-plan", "Failed to create event", {
        title: session.title,
        message: error instanceof Error ? error.message : String(error),
      });
      // Continue creating the rest; surface a count at the end.
    }
  }
  logger.info("calendar-plan", "Events created", { created, requested: sessions.length });
  return { created };
}
