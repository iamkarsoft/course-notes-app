import React from "react";
import {
  CollapsibleRoot,
  CollapsibleTrigger,
  CollapsibleContent,
  CollapsibleChevron,
  Button,
  Text,
  Badge,
} from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import {
  PlusIcon,
  PencilIcon,
  Trash2Icon,
  CheckIcon,
  FileTextIcon,
  LinkIcon,
  GripVerticalIcon,
  MapIcon,
} from "lucide-react";
import type { Chapter, Lesson } from "../lib/courses-api";
import { useSetLessonCompleted, useReorderLessons } from "../lib/use-courses";
import { useDragReorder } from "../lib/use-drag-reorder";
import { DeleteLessonDialog } from "./delete-lesson-dialog";
import { EditChapterDialog } from "./edit-chapter-dialog";
import { DeleteChapterDialog } from "./delete-chapter-dialog";
import { ImportRoadmapDialog } from "./import-roadmap-dialog";
import type { PlanContext } from "../lib/calendar-plan-api";
import { InBackground } from "../lib/background-dialogs";
import { GenerateVideoButton } from "./video-explainer-dialog";
import { PlanCalendarButton, PlanLessonButton, lessonStudyItem } from "./plan-calendar-button";

interface ChapterSectionProps {
  chapter: Chapter;
  lessons: Lesson[];
  topicId: string;
  isFirst: boolean;
  isLast: boolean;
  selectedLessonId?: string;
  onSelectLesson: (id: string) => void;
  onAddLesson: () => void;
  /** Drag-to-reorder wiring for this chapter among its siblings, from the parent list. */
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  /** The course (or topic) this chapter belongs to, added to calendar events planned from it. */
  planContext?: PlanContext;
}

export function ChapterSection({
  chapter,
  lessons,
  topicId,
  isFirst,
  isLast,
  selectedLessonId,
  onSelectLesson,
  onAddLesson,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  planContext,
}: ChapterSectionProps) {
  const [open, setOpen] = React.useState(true);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [importRoadmapOpen, setImportRoadmapOpen] = React.useState(false);
  const reorderLessons = useReorderLessons(topicId);
  const lessonDrag = useDragReorder(
    lessons.map((l) => l.id),
    (orderedIds) => void reorderLessons.mutateAsync(orderedIds),
  );

  const completed = lessons.filter((l) => l.completed).length;
  const total = lessons.length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isComplete = total > 0 && completed === total;

  return (
    <div
      id={`chapter-${chapter.id}`}
      {...dropZoneProps}
      className={cn("relative", isDragging && "opacity-50", isOver && "bg-control-subtle")}
    >
      <CollapsibleRoot open={open} onOpenChange={setOpen}>
        <div className="relative flex items-center gap-3 py-1.5 pl-10 group">
          {/* Trunk line + node — absolutely positioned to span the row's full padding box */}
          <div className="absolute inset-y-0 left-0 w-7">
            {!isFirst && (
              <div
                className="absolute left-1/2 -translate-x-1/2 top-0 w-px bg-separator"
                style={{ height: "calc(50% - 14px)" }}
              />
            )}
            {!isLast && (
              <div
                className="absolute left-1/2 -translate-x-1/2 bottom-0 w-px bg-separator"
                style={{ height: "calc(50% - 14px)" }}
              />
            )}
            <div
              role="button"
              tabIndex={-1}
              onClick={() => setOpen((o) => !o)}
              className={cn(
                "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer",
                isComplete
                  ? "bg-support-green"
                  : "bg-well border border-separator hover:bg-control-subtle",
              )}
            >
              {isComplete ? (
                <CheckIcon className="size-4 text-white" />
              ) : (
                <CollapsibleChevron open={open} className="size-4 text-secondary" />
              )}
            </div>
          </div>

          <CollapsibleTrigger className="flex-1 flex items-center gap-2 min-w-0">
            <Text
              variant="large-strong"
              color="accent"
              as="h3"
              truncate
              className="flex-1 min-w-0 text-left"
            >
              {chapter.name}
            </Text>
            {total > 0 && (
              <Badge color={isComplete ? "green" : "secondary"} size="small">
                {pct}%
              </Badge>
            )}
          </CollapsibleTrigger>

          {total > 0 && (
            <Text variant="small" color="secondary" className="tabular-nums shrink-0">
              {completed}/{total}
            </Text>
          )}

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            {dragHandleProps && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Drag to reorder chapter"
                className="cursor-grab"
                {...dragHandleProps}
              >
                <GripVerticalIcon className="size-3.5 text-tertiary" />
              </Button>
            )}
            <PlanCalendarButton
              source={{
                kind: "chapter",
                name: chapter.name,
                description: chapter.notes,
                items: lessons.filter((l) => !l.completed).map(lessonStudyItem),
                context: planContext,
              }}
            />
            <GenerateVideoButton entityType="chapter" entityId={chapter.id} variant="row" />
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Import roadmap into chapter"
              onClick={() => setImportRoadmapOpen(true)}
            >
              <MapIcon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Edit chapter"
              onClick={() => setEditOpen(true)}
            >
              <PencilIcon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Delete chapter"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2Icon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Add lesson to chapter"
              onClick={onAddLesson}
            >
              <PlusIcon className="size-3.5 text-tertiary" />
            </Button>
          </div>
        </div>

        <CollapsibleContent>
          <div className="flex flex-col pl-7 pb-1">
            {chapter.notes && (
              <Text variant="small" color="secondary" className="line-clamp-2 min-w-0 mb-1">
                {chapter.notes}
              </Text>
            )}
            {lessons.length === 0 ? (
              <button
                className="flex items-center gap-2 px-2 py-2 rounded-control text-tertiary hover:bg-control-subtle transition-colors text-left w-full"
                onClick={onAddLesson}
              >
                <PlusIcon className="size-4 shrink-0" />
                <Text variant="small" color="tertiary">
                  Add first lesson
                </Text>
              </button>
            ) : (
              lessons.map((lesson, idx) => (
                <ChapterLessonRow
                  key={lesson.id}
                  lesson={lesson}
                  isFirst={idx === 0}
                  isLast={idx === lessons.length - 1}
                  topicId={topicId}
                  selected={lesson.id === selectedLessonId}
                  onSelect={() => onSelectLesson(lesson.id)}
                  dragHandleProps={lessonDrag.getHandleProps(lesson.id)}
                  dropZoneProps={lessonDrag.getDropZoneProps(lesson.id)}
                  isDragging={lessonDrag.isDragging(lesson.id)}
                  isOver={lessonDrag.isOver(lesson.id)}
                  planContext={planContext}
                />
              ))
            )}
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>

      {editOpen && (
        <EditChapterDialog
          chapter={chapter}
          topicId={topicId}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
      {deleteOpen && (
        <DeleteChapterDialog
          chapter={chapter}
          topicId={topicId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
      <InBackground
        id={`import-roadmap-chapter-${chapter.id}`}
        title={`Roadmap into ${chapter.name}`}
        open={importRoadmapOpen}
        onOpenChange={setImportRoadmapOpen}
      >
        <ImportRoadmapDialog
          open={false}
          onOpenChange={() => undefined}
          targetChapter={{
            id: chapter.id,
            name: chapter.name,
            topicId,
            courseId: chapter.courseId,
          }}
        />
      </InBackground>
    </div>
  );
}

interface ChapterLessonRowProps {
  lesson: Lesson;
  isFirst: boolean;
  isLast: boolean;
  topicId: string;
  selected: boolean;
  onSelect: () => void;
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  planContext?: PlanContext;
}

function ChapterLessonRow({
  lesson,
  isFirst,
  isLast,
  topicId,
  selected,
  onSelect,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  planContext,
}: ChapterLessonRowProps) {
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const setCompleted = useSetLessonCompleted(topicId);

  function handleToggleCompleted(e: React.MouseEvent) {
    e.stopPropagation();
    void setCompleted.mutateAsync({ id: lesson.id, completed: !lesson.completed });
  }

  return (
    <>
      <div
        {...dropZoneProps}
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          "relative flex items-center gap-2.5 py-1.5 pr-2 pl-8 rounded-control cursor-pointer group transition-colors",
          selected ? "bg-control-active" : "hover:bg-control-subtle",
          isDragging && "opacity-50",
          isOver && "bg-control-subtle",
        )}
      >
        <div className="absolute inset-y-0 left-0 w-5">
          {!isFirst && (
            <div
              className="absolute left-1/2 -translate-x-1/2 top-0 w-px bg-separator"
              style={{ height: "calc(50% - 10px)" }}
            />
          )}
          {!isLast && (
            <div
              className="absolute left-1/2 -translate-x-1/2 bottom-0 w-px bg-separator"
              style={{ height: "calc(50% - 10px)" }}
            />
          )}
          <button
            type="button"
            onClick={handleToggleCompleted}
            aria-label={`Mark "${lesson.name}" as ${lesson.completed ? "incomplete" : "complete"}`}
            className={cn(
              "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center",
              lesson.completed ? "bg-support-green" : "bg-well border border-separator",
            )}
          >
            {lesson.completed && <CheckIcon className="size-3 text-white" />}
          </button>
        </div>

        {lesson.type === "markdown" ? (
          <FileTextIcon className="size-4 shrink-0 text-tertiary mt-0.5" />
        ) : (
          <LinkIcon className="size-4 shrink-0 text-tertiary mt-0.5" />
        )}

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <Text
            variant="regular"
            color={lesson.completed ? "tertiary" : "accent"}
            truncate
            className={cn(lesson.completed && "line-through")}
          >
            {lesson.name}
          </Text>
          {lesson.notes && (
            <Text variant="small" color="secondary" className="line-clamp-2 min-w-0">
              {lesson.notes}
            </Text>
          )}
        </div>

        {lesson.tags.length > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            {lesson.tags.slice(0, 2).map((tag) => (
              <Badge key={tag} color="secondary" size="small">
                {tag}
              </Badge>
            ))}
          </div>
        )}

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
