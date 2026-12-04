import React from "react";
import { Button } from "@glaze/core/components";
import { CalendarPlusIcon } from "lucide-react";

import {
  PLAN_KIND_LABEL,
  type PlanContext,
  type PlanSource,
  type StudySessionInput,
} from "../lib/calendar-plan-api";
import type { Lesson } from "../lib/courses-api";
import type { PathStep } from "../lib/paths-api";
import { CalendarPlanDialog } from "./calendar-plan-dialog";
import { InBackground } from "../lib/background-dialogs";

export function lessonStudyItem(lesson: Lesson): StudySessionInput {
  return {
    name: lesson.name,
    url: lesson.type === "link" ? lesson.content : "",
    notes: lesson.notes,
  };
}

export function stepStudyItem(step: PathStep): StudySessionInput {
  return { name: step.name, url: step.url, notes: step.notes };
}

/** Small row action that opens the Plan from Calendar dialog for one chapter, lesson, section, or step. */
export function PlanCalendarButton({ source }: { source: PlanSource }) {
  const [open, setOpen] = React.useState(false);
  return (
    // Rows select or toggle on click and Enter/Space, and dialog events bubble to them through React.
    <div
      className="contents"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Button
        variant="transparent"
        size="small"
        iconOnly
        aria-label={`Plan this ${PLAN_KIND_LABEL[source.kind]} on your calendar`}
        title="Plan on calendar"
        onClick={() => setOpen(true)}
      >
        <CalendarPlusIcon className="size-3.5 text-tertiary" />
      </Button>
      <InBackground
        id={`calendar-${source.kind}-${source.name}-${source.items.length}`}
        title={`Plan ${source.name}`}
        open={open}
        onOpenChange={setOpen}
      >
        <CalendarPlanDialog source={source} open={false} onOpenChange={() => undefined} />
      </InBackground>
    </div>
  );
}

/** Plans one lesson. It's included even when completed, since re-studying it is a fair thing to schedule. */
export function PlanLessonButton({ lesson, context }: { lesson: Lesson; context?: PlanContext }) {
  return (
    <PlanCalendarButton
      source={{
        kind: "lesson",
        name: lesson.name,
        description: "",
        items: [lessonStudyItem(lesson)],
        context,
      }}
    />
  );
}
