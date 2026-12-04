import {
  Button,
  ScrollArea,
  Text,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@glaze/core/components";
import {
  ChevronLeftIcon,
  FlameIcon,
  GraduationCapIcon,
  BookOpenIcon,
  MilestoneIcon,
  RouteIcon,
} from "lucide-react";
import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useActivityStreak, useDayActivity } from "../lib/use-courses";
import type { DayActivityKind } from "../lib/courses-api";
import { useRecentItems } from "../lib/use-recent-items";
import { HubListRow } from "./hub-list-row";

/** Intensity buckets for the contribution squares, GitHub-style. */
const LEVEL_CLASSES = [
  "bg-well",
  "bg-support-green-20",
  "bg-support-green-40",
  "bg-support-green-60",
  "bg-support-green",
];

function levelClass(count: number): string {
  if (count <= 0) return LEVEL_CLASSES[0];
  if (count === 1) return LEVEL_CLASSES[1];
  if (count === 2) return LEVEL_CLASSES[2];
  if (count <= 4) return LEVEL_CLASSES[3];
  return LEVEL_CLASSES[4];
}

const WEEKDAY_LABELS: Record<number, string> = { 1: "Mon", 3: "Wed", 5: "Fri" };
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const KIND_ICON: Record<DayActivityKind, React.ReactNode> = {
  lesson: <BookOpenIcon className="size-4 text-tertiary" />,
  course: <GraduationCapIcon className="size-4 text-tertiary" />,
  "path-step": <MilestoneIcon className="size-4 text-tertiary" />,
};

const KIND_LABEL: Record<DayActivityKind, string> = {
  lesson: "Lesson",
  course: "Course",
  "path-step": "Path step",
};

/** Human-friendly "today / yesterday / <Weekday, Mon D>" for a YYYY-MM-DD date. */
function prettyDate(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

/** "h:mm AM/PM" for a millisecond timestamp. */
function prettyTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function StreakWelcome() {
  const { data } = useActivityStreak();
  const days = data?.days ?? [];
  const currentStreak = data?.currentStreak ?? 0;
  const yearTotal = data?.yearTotal ?? 0;
  const yearLessons = data?.yearLessonsCompleted ?? 0;
  const recentItems = useRecentItems(3);
  const navigate = useNavigate();

  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);

  if (selectedDate) {
    return <DayActivityPanel date={selectedDate} onBack={() => setSelectedDate(null)} />;
  }

  const weeks: { date: string; count: number }[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  // Most recent day with any activity — shown under "Start your streak" when the streak is 0.
  const lastActiveDay = [...days].reverse().find((d) => d.count > 0) ?? null;

  // Last day the streak was alive before it reset — the most recent active day
  // that falls *before* the current streak's contiguous block. When the streak
  // is already broken, that's simply the most recent active day.
  let lastStreakDay: { date: string; count: number } | null = null;
  if (currentStreak > 0) {
    const streakStart = days.length - currentStreak;
    for (let i = streakStart - 1; i >= 0; i--) {
      if (days[i].count > 0) {
        lastStreakDay = days[i];
        break;
      }
    }
  } else {
    lastStreakDay = lastActiveDay;
  }

  let lastMonth = -1;
  const monthLabels = weeks.map((week) => {
    const month = new Date(week[0].date).getMonth();
    if (month === lastMonth) return null;
    lastMonth = month;
    return MONTH_LABELS[month];
  });

  return (
    <div className="flex flex-col items-center gap-6 max-w-lg">
      <div className="flex flex-col items-center gap-2">
        <FlameIcon
          className={currentStreak > 0 ? "text-support-orange" : "text-tertiary"}
          size={32}
        />
        <Text as="h1" variant="heading1" align="center">
          {currentStreak > 0 ? `${currentStreak} day streak` : "Start your streak"}
        </Text>
        {yearTotal > 0 && (
          <Text color="tertiary" variant="small" align="center">
            {yearTotal} active {yearTotal === 1 ? "day" : "days"} this year
          </Text>
        )}
        {yearLessons > 0 && (
          <Text color="tertiary" variant="small" align="center">
            {yearLessons} {yearLessons === 1 ? "lesson" : "lessons"} completed this year
          </Text>
        )}
        {lastStreakDay && (
          <Text color="tertiary" variant="small" align="center">
            Last streak day: {prettyDate(lastStreakDay.date)}
          </Text>
        )}
        <Text color="secondary" align="center">
          Choose a topic from the sidebar to view its lessons and chapters.
        </Text>
      </div>
      {weeks.length > 0 && (
        <div className="bg-well rounded-card p-4 flex flex-col gap-3 w-full">
          <div>
            <Text variant="strong">Activity</Text>
            <Text color="secondary" variant="small">
              Lessons and courses completed each day, most recent on the right. Click a day to see
              what you finished.
            </Text>
          </div>
          <div className="flex gap-[3px]">
            <div className="flex flex-col gap-[3px] shrink-0">
              <div className="h-[14px]" />
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <div key={d} className="h-2.5 flex items-center">
                  <Text variant="small" color="tertiary" className="leading-none">
                    {WEEKDAY_LABELS[d] ?? ""}
                  </Text>
                </div>
              ))}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-[3px]">
                <div className="h-[14px] flex items-end">
                  {monthLabels[wi] && (
                    <Text variant="small" color="tertiary" className="leading-none">
                      {monthLabels[wi]}
                    </Text>
                  )}
                </div>
                {week.map((day) => (
                  <Tooltip key={day.date}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`${day.date}: ${day.count} completed`}
                        onClick={() => setSelectedDate(day.date)}
                        className={`size-2.5 rounded-[2px] ${levelClass(day.count)} transition-opacity hover:opacity-80 ${
                          day.count > 0 ? "cursor-pointer" : "cursor-default"
                        }`}
                      />
                    </TooltipTrigger>
                    <TooltipContent>{`${day.date}: ${day.count} completed`}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Text variant="small" color="tertiary">
              Less
            </Text>
            {LEVEL_CLASSES.map((cls, i) => (
              <div key={i} className={`size-2.5 rounded-[2px] ${cls}`} />
            ))}
            <Text variant="small" color="tertiary">
              More
            </Text>
          </div>
        </div>
      )}
      {recentItems.length > 0 && (
        <div className="bg-well rounded-card p-2 w-full flex flex-col gap-1">
          <div className="px-1 pt-0.5 pb-1">
            <Text variant="strong">Recent</Text>
            <Text color="secondary" variant="small">
              Jump back into what you were last viewing.
            </Text>
          </div>
          {recentItems.map((item) => (
            <HubListRow
              key={`${item.kind}-${item.id}`}
              icon={
                item.kind === "path" ? (
                  <RouteIcon className="size-4 text-tertiary" />
                ) : (
                  <BookOpenIcon className="size-4 text-tertiary" />
                )
              }
              title={item.name}
              subtitle={`${item.kind === "path" ? "Learning Path" : "Topic"} · ${item.subtitle}`}
              onClick={() =>
                void navigate(
                  item.kind === "path"
                    ? { to: "/path/$pathId", params: { pathId: item.id } }
                    : { to: "/topic/$topicId", params: { topicId: item.id } },
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function DayActivityPanel({ date, onBack }: { date: string; onBack: () => void }) {
  const { data, isLoading, error } = useDayActivity(date);
  const items = data?.items ?? [];

  return (
    <div className="h-full w-full flex flex-col">
      <div className="drag-region fixed top-0 left-0 right-0 h-13 pointer-events-none" />
      <Toolbar>
        <ToolbarContent>
          <Button variant="glass" size="large" iconOnly aria-label="Back" onClick={onBack}>
            <ChevronLeftIcon className="size-4.5" />
          </Button>
          <ToolbarTitle>{prettyDate(date)}</ToolbarTitle>
        </ToolbarContent>
      </Toolbar>
      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-1 px-4 py-4 w-full">
          {isLoading && (
            <Text color="secondary" variant="small">
              Loading…
            </Text>
          )}
          {error && (
            <Text color="secondary" variant="small">
              Couldn’t load activity for this day.
            </Text>
          )}
          {!isLoading && !error && items.length === 0 && (
            <Text color="secondary" variant="small">
              Nothing completed this day.
            </Text>
          )}
          {items.map((item) => (
            <HubListRow
              key={`${item.kind}-${item.id}`}
              icon={KIND_ICON[item.kind]}
              title={item.name}
              subtitle={`${KIND_LABEL[item.kind]} · ${item.context}`}
              completed
              accessory={
                <Text variant="small" color="tertiary">
                  {prettyTime(item.completedAt)}
                </Text>
              }
              onClick={() => {}}
            />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
