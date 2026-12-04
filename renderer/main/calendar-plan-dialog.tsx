import React from "react";
import {
  Dialog,
  FieldSet,
  Field,
  Text,
  Checkbox,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  toast,
} from "@glaze/core/components";
import { CalendarIcon, SparklesIcon, ClockIcon } from "lucide-react";
import {
  calendarPlanApi,
  type PlanKind,
  type PlanSource,
  type ProposedSession,
  type CreateSessionInput,
} from "../lib/calendar-plan-api";
import {
  useDailyStudyMinutes,
  formatDailyStudyMinutes,
  DAILY_STUDY_MINUTES_OPTIONS,
  useAverageLessonMinutes,
  formatLessonMinutes,
  LESSON_MINUTES_OPTIONS,
  type LessonMinutes,
} from "../lib/use-daily-study-minutes";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface CalendarPlanDialogProps {
  source: PlanSource;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Phase = "generating" | "review" | "creating" | "done";

const PLAN_SUBJECT: Record<PlanKind, string> = {
  path: "this path's steps",
  course: "this course's lessons",
  section: "this section's steps",
  chapter: "this chapter's lessons",
  lesson: "this lesson",
  step: "this step",
};

function formatSessionDate(date: string, startTime: string): string {
  // date is ISO YYYY-MM-DD; startTime is local "HH:MM".
  const d = new Date(`${date}T${startTime}:00`);
  if (Number.isNaN(d.getTime())) return `${date} ${startTime}`;
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Event title with the course (or topic/path) it belongs to, unless the title already names it. */
function titleWithContext(title: string, source: PlanSource): string {
  const name = source.context?.name.trim();
  if (!name || title.toLowerCase().includes(name.toLowerCase())) return title;
  return `${title} — ${name}`;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Maps raw IPC/backend errors to a short, user-facing message. */
function friendlyError(raw: string): string {
  // Strip the "Error invoking remote method '…': PersonalDataError: …" wrapper.
  const stripped = raw.replace(
    /^Error invoking remote method '[^']*':\s*(PersonalDataError:\s*)?/i,
    "",
  );
  if (/CAPABILITY_NOT_DECLARED|must be declared in glaze\.capabilities/i.test(stripped)) {
    return "Calendar access isn't set up for this app yet. Rebuild the app and try again; if it still happens, check that calendar access is enabled.";
  }
  if (/PERMISSION_DENIED|denied|restricted/i.test(stripped)) {
    return "Calendar access is denied. Grant Course Notes access in System Settings → Privacy & Security → Calendars, then try again.";
  }
  if (/PERMISSION_LEVEL_NOT_DECLARED|USAGE_DESCRIPTION_NOT_DECLARED/i.test(stripped)) {
    return "Calendar access isn't configured for this app yet. Rebuild the app and try again.";
  }
  // Fall back to the cleaned-up message, or a generic one if it's still empty/technical.
  const fallback = stripped.trim() || "Failed to build a plan from your calendar.";
  return fallback;
}

export function CalendarPlanDialog({ source, open, onOpenChange }: CalendarPlanDialogProps) {
  const [phase, setPhase] = React.useState<Phase>("generating");
  const [sessions, setSessions] = React.useState<ProposedSession[]>([]);
  const [included, setIncluded] = React.useState<Set<number>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const [createdCount, setCreatedCount] = React.useState(0);
  const [dailyMinutes, setDailyMinutes] = useDailyStudyMinutes();
  const task = useBackgroundTask();
  const [storedLessonMinutes, setLessonMinutes] = useAverageLessonMinutes();
  // Lesson length only matters when there's more than one item to share out across days.
  const asksLessonLength = source.items.length > 1;
  const lessonMinutes = asksLessonLength ? storedLessonMinutes : 0;
  const lessonsPerDay =
    lessonMinutes > 0 ? Math.max(1, Math.floor(dailyMinutes / lessonMinutes)) : 0;
  const studyDays = lessonsPerDay > 0 ? Math.ceil(source.items.length / lessonsPerDay) : 0;
  // Compared by content: callers build `source` inline, and a parent re-render mustn't start a new AI plan.
  const sourceKey = JSON.stringify(source);

  // Kick off generation whenever the dialog opens, and regenerate whenever the
  // learner changes their daily study time preference.
  // Runs when the dialog is launched and whenever the study time inputs change — not on every
  // open, since a minimized plan is brought back as it was.
  React.useEffect(() => {
    let cancelled = false;
    setPhase("generating");
    setSessions([]);
    setIncluded(new Set());
    setError(null);
    setCreatedCount(0);
    (async () => {
      try {
        const result = await task.track(() =>
          calendarPlanApi.generate(source, dailyMinutes, lessonMinutes),
        );
        if (cancelled) return;
        setSessions(result.sessions);
        setIncluded(new Set(result.sessions.map((s) => s.index)));
        setPhase("review");
      } catch (err) {
        if (cancelled) return;
        const raw =
          err instanceof Error ? err.message : "Failed to build a plan from your calendar";
        setError(friendlyError(raw));
        toast.error(friendlyError(raw));
        setPhase("review"); // show empty state with the error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceKey, dailyMinutes, lessonMinutes]);

  function toggleSession(index: number) {
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function handleConfirm() {
    const chosen = sessions.filter((s) => included.has(s.index));
    if (chosen.length === 0) {
      toast.error("Select at least one session to add to your calendar");
      return;
    }
    setPhase("creating");
    try {
      const inputs: CreateSessionInput[] = chosen.map((s) => ({
        title: titleWithContext(s.title, source),
        date: s.date,
        startTime: s.startTime,
        durationMinutes: s.durationMinutes,
        focus: source.context
          ? `${source.context.label}: ${source.context.name}\n${s.focus}`.trim()
          : s.focus,
      }));
      const { created } = await task.track(() => calendarPlanApi.createEvents(inputs));
      setCreatedCount(created);
      setPhase("done");
      if (created < chosen.length) {
        toast.message(`Added ${created} of ${chosen.length} events to your calendar`);
      } else {
        toast.success(`Added ${created} event${created === 1 ? "" : "s"} to your calendar`);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Failed to add events to your calendar";
      toast.error(friendlyError(raw));
      setPhase("review");
    }
  }

  const canConfirm = phase === "review" && included.size > 0;
  const confirmLabel =
    phase === "creating"
      ? "Adding…"
      : phase === "done"
        ? "Done"
        : `Add ${included.size > 0 ? `${included.size} to Calendar` : "to Calendar"}`;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Plan from Calendar"
      description={`AI reads your upcoming calendar and fits ${PLAN_SUBJECT[source.kind]} into your free time as dated study sessions.`}
      confirmLabel={confirmLabel}
      confirmVariant="accent"
      confirmDisabled={!canConfirm && phase !== "done"}
      onConfirm={phase === "done" ? () => onOpenChange(false) : handleConfirm}
      size="large"
    >
      <FieldSet>
        <BackgroundHint busy={phase === "generating" || phase === "creating"} />
        {(phase === "generating" || phase === "review") && (
          <Field label="Study time per day" orientation="vertical">
            <Select
              value={String(dailyMinutes)}
              onValueChange={(value) =>
                setDailyMinutes(Number(value) as (typeof DAILY_STUDY_MINUTES_OPTIONS)[number])
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAILY_STUDY_MINUTES_OPTIONS.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {formatDailyStudyMinutes(minutes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {(phase === "generating" || phase === "review") && asksLessonLength && (
          <Field
            label="Average lesson length"
            orientation="vertical"
            description={
              lessonsPerDay > 0
                ? `${lessonsPerDay} lesson${lessonsPerDay === 1 ? "" : "s"} a day (${formatDuration(lessonsPerDay * lessonMinutes)}), so ${source.items.length} lessons take about ${studyDays} study day${studyDays === 1 ? "" : "s"}.`
                : "Pick a length to fit a set number of lessons into each day's study time."
            }
          >
            <Select
              value={String(storedLessonMinutes)}
              onValueChange={(value) => setLessonMinutes(Number(value) as LessonMinutes)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LESSON_MINUTES_OPTIONS.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {formatLessonMinutes(minutes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        {phase === "generating" && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <SparklesIcon className="size-6 text-secondary animate-pulse" />
            <Text variant="small" color="secondary">
              Reading your calendar and finding free time…
            </Text>
          </div>
        )}

        {phase === "review" && (
          <>
            {error && (
              <EmptyState placement="inline">
                <EmptyStateTitle>Couldn't build a plan</EmptyStateTitle>
                <EmptyStateDescription>{error}</EmptyStateDescription>
              </EmptyState>
            )}
            {!error && sessions.length === 0 && (
              <EmptyState placement="inline">
                <EmptyStateTitle>No sessions proposed</EmptyStateTitle>
                <EmptyStateDescription>
                  The AI couldn't find free time in the next two weeks. Try clearing some calendar
                  slots and try again.
                </EmptyStateDescription>
              </EmptyState>
            )}
            {!error && sessions.length > 0 && (
              <div className="flex flex-col gap-1">
                <Text variant="small" color="secondary" className="mb-1">
                  Review the proposed sessions and uncheck any you don't want added to your
                  calendar.
                </Text>
                {sessions.map((session) => {
                  const isIncluded = included.has(session.index);
                  return (
                    <label
                      key={session.index}
                      className="flex items-start gap-2.5 rounded-control px-2 py-1.5 hover:bg-control-subtle cursor-pointer"
                    >
                      <div className="pt-0.5">
                        <Checkbox
                          checked={isIncluded}
                          onCheckedChange={() => toggleSession(session.index)}
                          aria-label={`Include ${session.title} on ${formatSessionDate(session.date, session.startTime)}`}
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <Text variant="small-strong" truncate>
                          {titleWithContext(session.title, source)}
                        </Text>
                        <div className="flex items-center gap-2 text-tertiary">
                          <CalendarIcon className="size-3 shrink-0" />
                          <Text variant="small" color="tertiary">
                            {formatSessionDate(session.date, session.startTime)}
                          </Text>
                          <ClockIcon className="size-3 shrink-0" />
                          <Text variant="small" color="tertiary">
                            {formatDuration(session.durationMinutes)}
                          </Text>
                        </div>
                        {session.focus && (
                          <Text variant="small" color="secondary" className="line-clamp-2">
                            {session.focus}
                          </Text>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </>
        )}

        {phase === "creating" && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <CalendarIcon className="size-6 text-secondary animate-pulse" />
            <Text variant="small" color="secondary">
              Adding {included.size} session{included.size === 1 ? "" : "s"} to your calendar…
            </Text>
          </div>
        )}

        {phase === "done" && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <CalendarIcon className="size-6 text-support-green" />
            <Text variant="small-strong">
              Added {createdCount} event{createdCount === 1 ? "" : "s"} to your calendar
            </Text>
            <Text variant="small" color="secondary">
              Open the Calendar app to see your new study schedule.
            </Text>
          </div>
        )}
      </FieldSet>
    </Dialog>
  );
}
