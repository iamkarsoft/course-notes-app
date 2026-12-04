import React from "react";
import { PlanLessonButton } from "./plan-calendar-button";
import { Checkbox, Badge, Text, Button } from "@glaze/core/components";
import { FileTextIcon, LinkIcon, Trash2Icon, GripVerticalIcon } from "lucide-react";
import { cn } from "@glaze/core/utils";
import type { Lesson } from "../lib/courses-api";
import { useSetLessonCompleted } from "../lib/use-courses";
import { DeleteLessonDialog } from "./delete-lesson-dialog";
import type { PlanContext } from "../lib/calendar-plan-api";

interface LessonRowProps {
  lesson: Lesson;
  index: number;
  topicId: string;
  selected: boolean;
  onSelect: () => void;
  /** Drag-to-reorder wiring for this lesson among its siblings, from the parent list. */
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  /** The course (or topic) this lesson belongs to, added to calendar events planned from it. */
  planContext?: PlanContext;
}

export function LessonRow({
  lesson,
  index,
  topicId,
  selected,
  onSelect,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  planContext,
}: LessonRowProps) {
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const setCompleted = useSetLessonCompleted(topicId);

  function handleCompletedChange(checked: boolean | "indeterminate") {
    void setCompleted.mutateAsync({ id: lesson.id, completed: checked === true });
  }

  function handleRowClick(e: React.MouseEvent) {
    // Don't navigate if clicking checkbox or delete button
    const target = e.target as HTMLElement;
    if (
      target.closest("[data-radix-checkbox-root]") ||
      target.closest("button[aria-label='Delete lesson']") ||
      target.closest("button[aria-label='Drag to reorder lesson']")
    ) {
      return;
    }
    onSelect();
  }

  return (
    <>
      <div
        {...dropZoneProps}
        role="button"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          "flex items-center gap-2 px-2 py-2 rounded-control cursor-pointer group transition-colors",
          selected ? "bg-control-active" : "hover:bg-control-subtle",
          isDragging && "opacity-50",
          isOver && "bg-control-subtle",
        )}
      >
        {/* Completion checkbox */}
        <div onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={lesson.completed}
            onCheckedChange={handleCompletedChange}
            aria-label={`Mark "${lesson.name}" as ${lesson.completed ? "incomplete" : "complete"}`}
          />
        </div>

        {/* Index number */}
        <Text variant="small" color="tertiary" className="tabular-nums w-5 shrink-0 text-right">
          {index}.
        </Text>

        {/* Type icon */}
        {lesson.type === "markdown" ? (
          <FileTextIcon className="size-4 shrink-0 text-tertiary mt-0.5" />
        ) : (
          <LinkIcon className="size-4 shrink-0 text-tertiary mt-0.5" />
        )}

        {/* Name + notes */}
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <Text
            variant="regular"
            truncate
            className={cn(lesson.completed && "line-through text-tertiary")}
          >
            {lesson.name}
          </Text>
          {lesson.notes && (
            <Text variant="small" color="secondary" className="line-clamp-2 min-w-0">
              {lesson.notes}
            </Text>
          )}
        </div>

        {/* Tags */}
        {lesson.tags.length > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            {lesson.tags.slice(0, 2).map((tag) => (
              <Badge key={tag} color="secondary" size="small">
                {tag}
              </Badge>
            ))}
            {lesson.tags.length > 2 && (
              <Badge color="secondary" size="small">
                +{lesson.tags.length - 2}
              </Badge>
            )}
          </div>
        )}

        {/* Actions (hover) */}
        <div
          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {dragHandleProps && (
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Drag to reorder lesson"
              className="cursor-grab"
              {...dragHandleProps}
            >
              <GripVerticalIcon className="size-3.5 text-tertiary" />
            </Button>
          )}
          <PlanLessonButton lesson={lesson} context={planContext} />
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Delete lesson"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2Icon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      {deleteOpen && (
        <DeleteLessonDialog
          lesson={lesson}
          topicId={topicId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
    </>
  );
}
