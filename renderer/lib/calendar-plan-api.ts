// Typed IPC client for the calendar plan backend handlers.

export interface CalendarEventWindow {
  title: string;
  start: string;
  end: string;
  busy: boolean;
}

export interface StudySessionInput {
  name: string;
  url: string;
  notes: string;
}

export interface ProposedSession {
  index: number;
  title: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  focus: string;
}

export interface CalendarPlanResult {
  windows: CalendarEventWindow[];
  sessions: ProposedSession[];
}

export type PlanKind = "path" | "course" | "section" | "chapter" | "lesson" | "step";

export const PLAN_KIND_LABEL: Record<PlanKind, string> = {
  path: "learning path",
  course: "course",
  section: "section",
  chapter: "chapter",
  lesson: "lesson",
  step: "step",
};

/** Where the planned items come from, e.g. { label: "Course", name: "Learn Vue 3" }. */
export interface PlanContext {
  label: string;
  name: string;
}

export interface PlanSource {
  kind: PlanKind;
  name: string;
  description: string;
  items: StudySessionInput[];
  /** Added to each event's title and notes so same-named chapters/lessons in different courses can be told apart. */
  context?: PlanContext;
}

export interface CreateSessionInput {
  title: string;
  date: string;
  startTime: string;
  durationMinutes: number;
  focus: string;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const calendarPlanApi = {
  /**
   * Generates a dated study schedule from the user's calendar via AI.
   * `dailyMinutes` is the learner's target total study time per day the
   * plan is built around (e.g. 30, 60, 120, 180, 360, 480). `lessonMinutes` is the average
   * lesson length; when set, each study day holds as many lessons as fit in `dailyMinutes`.
   */
  generate(
    source: PlanSource,
    dailyMinutes: number,
    lessonMinutes = 0,
  ): Promise<CalendarPlanResult> {
    return invoke<CalendarPlanResult>("calendarPlan:generate", {
      source,
      dailyMinutes,
      lessonMinutes,
    });
  },

  /** Creates real calendar events for the confirmed sessions. */
  createEvents(sessions: CreateSessionInput[]): Promise<{ created: number }> {
    return invoke<{ created: number }>("calendarPlan:createEvents", sessions);
  },
};
