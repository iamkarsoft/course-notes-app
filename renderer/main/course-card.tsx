import React from "react";
import {
  Checkbox,
  Badge,
  Text,
  Button,
  toast,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  CollapsibleChevron,
} from "@glaze/core/components";
import {
  CheckCircle2Icon,
  ExternalLinkIcon,
  PencilIcon,
  Trash2Icon,
  PlusIcon,
  GripVerticalIcon,
  Loader2Icon,
  DownloadIcon,
} from "lucide-react";
import { cn } from "@glaze/core/utils";
import type { Course, Chapter, Lesson } from "../lib/courses-api";
import { useSetCourseCompleted, useReorderChapters, useReorderLessons } from "../lib/use-courses";
import { useDragReorder } from "../lib/use-drag-reorder";
import { useCourseCollapsed } from "../lib/use-collapsed-courses";
import { InBackground } from "../lib/background-dialogs";
import { ReimportCourseDialog } from "./reimport-course-dialog";
import { EditCourseDialog } from "./edit-course-dialog";
import { DeleteCourseDialog } from "./delete-course-dialog";
import { ChapterSection } from "./chapter-section";
import { LessonRow } from "./lesson-row";
import { AddChapterDialog } from "./add-chapter-dialog";
import { AddLessonDialog } from "./add-lesson-dialog";
import { CalendarPlanDialog } from "./calendar-plan-dialog";
import { ImportPlanDialog } from "./import-plan-dialog";
import { ImportRoadmapDialog } from "./import-roadmap-dialog";

interface CourseCardProps {
  course: Course;
  /** This course's own chapters (already filtered to chapter.courseId === course.id). */
  chapters: Chapter[];
  /** All of the topic's lessons — filtered internally to those owned by this course. */
  lessons: Lesson[];
  topicId: string;
  selectedLessonId?: string;
  onSelectLesson: (id: string) => void;
  /** Drag-to-reorder wiring for this card among its sibling courses, from the parent list. */
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  /** Whether this course's lessons are being read from its page right now. */
  importingLessons?: boolean;
  /** Reads the course's page and adds its lessons; offered while the course has none. */
  onImportLessons?: () => void;
  /** Opens the course's site to sign in, then imports its lessons. */
  onSignIn?: () => void;
  /** Whether the content starts hidden until the user toggles it (e.g. when the topic has several courses). */
  defaultCollapsed?: boolean;
}

export function CourseCard({
  course,
  chapters,
  lessons,
  topicId,
  selectedLessonId,
  onSelectLesson,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  importingLessons = false,
  onImportLessons,
  onSignIn,
  defaultCollapsed = false,
}: CourseCardProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [addChapterOpen, setAddChapterOpen] = React.useState(false);
  const [addLessonOpen, setAddLessonOpen] = React.useState(false);
  const [addLessonChapterId, setAddLessonChapterId] = React.useState<string | null>(null);
  const [calendarPlanOpen, setCalendarPlanOpen] = React.useState(false);
  const [importPlanOpen, setImportPlanOpen] = React.useState(false);
  const [importRoadmapOpen, setImportRoadmapOpen] = React.useState(false);
  const [reimportOpen, setReimportOpen] = React.useState(false);
  const setCompleted = useSetCourseCompleted(topicId);
  const reorderChapters = useReorderChapters(topicId);
  const reorderLessons = useReorderLessons(topicId);

  const looseLessons = lessons.filter((l) => l.courseId === course.id && l.chapterId === null);
  const hasContent = chapters.length > 0 || looseLessons.length > 0;
  const [collapsed, toggleCollapsed] = useCourseCollapsed(
    course.id,
    defaultCollapsed,
    chapters.map((c) => `chapter-${c.id}`),
  );
  const courseLessons = lessons.filter((l) => l.courseId === course.id);
  const completedLessons = courseLessons.filter((l) => l.completed).length;

  const chapterDrag = useDragReorder(
    chapters.map((c) => c.id),
    (orderedIds) => void reorderChapters.mutateAsync(orderedIds),
  );
  const looseLessonDrag = useDragReorder(
    looseLessons.map((l) => l.id),
    (orderedIds) => void reorderLessons.mutateAsync(orderedIds),
  );

  function handleCompletedChange(checked: boolean | "indeterminate") {
    void setCompleted.mutateAsync({ id: course.id, completed: checked === true });
  }

  async function handleOpenLink() {
    if (!course.url) return;
    try {
      await window.glazeAPI.shell.openExternal(course.url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open link";
      console.error("[courses:openExternal] error", err);
      toast.error(msg);
    }
  }

  function openAddLesson(chapterId: string | null) {
    setAddLessonChapterId(chapterId);
    setAddLessonOpen(true);
  }

  return (
    <div
      id={`course-${course.id}`}
      {...dropZoneProps}
      className={cn(
        "bg-well rounded-card p-3 flex flex-col gap-2",
        course.completed && "opacity-60",
        isDragging && "opacity-50",
        isOver && "bg-control-subtle",
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="pt-0.5">
          <Checkbox
            checked={course.completed}
            onCheckedChange={handleCompletedChange}
            aria-label={`Mark "${course.name}" as ${course.completed ? "incomplete" : "complete"}`}
          />
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            {course.completed && (
              <CheckCircle2Icon className="size-3.5 text-support-green shrink-0" />
            )}
            <Text
              variant="large-strong"
              truncate
              className={cn(course.completed && "line-through text-tertiary")}
            >
              {course.name}
            </Text>
          </div>

          {course.provider && (
            <Badge color="secondary" size="small" className="self-start">
              {course.provider}
            </Badge>
          )}

          {course.notes && (
            <Text variant="small" color="secondary" className="line-clamp-2">
              {course.notes}
            </Text>
          )}

          {course.url && (
            <Text variant="small-mono" color="tertiary" truncate>
              {course.url}
            </Text>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {hasContent && (
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Show course content" : "Hide course content"}
              title={collapsed ? "Show course content" : "Hide course content"}
              onClick={toggleCollapsed}
            >
              <CollapsibleChevron open={!collapsed} className="size-3.5 text-tertiary" />
            </Button>
          )}
          {dragHandleProps && (
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Drag to reorder course"
              className="cursor-grab"
              {...dragHandleProps}
            >
              <GripVerticalIcon className="size-3.5 text-tertiary" />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Add chapter or lesson to course"
              className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 text-primary border border-transparent hover:bg-control-subtle hover:text-primary focus-visible:bg-control-subtle dimmable h-7 px-2 gap-1.5 [&_svg:not([class*='size-'])]:size-4 p-0 h-7 w-7 rounded-pill"
            >
              <PlusIcon className="size-3.5 text-tertiary" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem icon="doc.text" onSelect={() => openAddLesson(null)}>
                Add Lesson
              </DropdownMenuItem>
              <DropdownMenuItem icon="square.stack" onSelect={() => setAddChapterOpen(true)}>
                Add Chapter
              </DropdownMenuItem>
              <DropdownMenuItem icon="sparkles" onSelect={() => setImportPlanOpen(true)}>
                Import Plan
              </DropdownMenuItem>
              <DropdownMenuItem icon="map" onSelect={() => setImportRoadmapOpen(true)}>
                Import Roadmap
              </DropdownMenuItem>
              <DropdownMenuItem icon="calendar" onSelect={() => setCalendarPlanOpen(true)}>
                Plan from Calendar
              </DropdownMenuItem>
              {course.url && !hasContent && onSignIn && (
                <DropdownMenuItem icon="person.crop.circle" onSelect={onSignIn}>
                  Sign In to Site & Import Lessons
                </DropdownMenuItem>
              )}
              {course.url && hasContent && (
                <DropdownMenuItem icon="arrow.clockwise" onSelect={() => setReimportOpen(true)}>
                  Re-import from Link…
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Edit course"
            onClick={() => setEditOpen(true)}
          >
            <PencilIcon className="size-3.5 text-tertiary" />
          </Button>
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Delete course"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2Icon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      {course.url && (
        <div className="flex items-center gap-1.5">
          <Button variant="filled" size="small" onClick={handleOpenLink}>
            <ExternalLinkIcon className="size-3.5" />
            Open Link
          </Button>
          {!hasContent && onImportLessons && (
            <Button
              variant="filled"
              size="small"
              disabled={importingLessons}
              onClick={onImportLessons}
            >
              {importingLessons ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <DownloadIcon className="size-3.5" />
              )}
              {importingLessons ? "Importing Lessons…" : "Import Lessons"}
            </Button>
          )}
        </div>
      )}

      {hasContent && collapsed && (
        <button
          type="button"
          onClick={toggleCollapsed}
          className="self-start rounded-control focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Text variant="small" color="tertiary" className="tabular-nums hover:text-secondary">
            {chapters.length > 0
              ? `${chapters.length} chapter${chapters.length === 1 ? "" : "s"} · `
              : ""}
            {completedLessons}/{courseLessons.length} lessons done · Show
          </Text>
        </button>
      )}

      {hasContent && !collapsed && (
        <div className="flex flex-col mt-1 -mx-1">
          {chapters.map((chapter, idx) => (
            <ChapterSection
              key={chapter.id}
              chapter={chapter}
              lessons={lessons.filter((l) => l.chapterId === chapter.id)}
              topicId={topicId}
              isFirst={idx === 0}
              isLast={idx === chapters.length - 1 && looseLessons.length === 0}
              selectedLessonId={selectedLessonId}
              onSelectLesson={onSelectLesson}
              onAddLesson={() => openAddLesson(chapter.id)}
              dragHandleProps={chapterDrag.getHandleProps(chapter.id)}
              dropZoneProps={chapterDrag.getDropZoneProps(chapter.id)}
              isDragging={chapterDrag.isDragging(chapter.id)}
              isOver={chapterDrag.isOver(chapter.id)}
              planContext={{ label: "Course", name: course.name }}
            />
          ))}
          {looseLessons.length > 0 && (
            <div className="flex flex-col pl-3">
              {looseLessons.map((lesson, idx) => (
                <LessonRow
                  key={lesson.id}
                  lesson={lesson}
                  index={idx + 1}
                  topicId={topicId}
                  selected={lesson.id === selectedLessonId}
                  onSelect={() => onSelectLesson(lesson.id)}
                  dragHandleProps={looseLessonDrag.getHandleProps(lesson.id)}
                  dropZoneProps={looseLessonDrag.getDropZoneProps(lesson.id)}
                  isDragging={looseLessonDrag.isDragging(lesson.id)}
                  isOver={looseLessonDrag.isOver(lesson.id)}
                  planContext={{ label: "Course", name: course.name }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {editOpen && (
        <EditCourseDialog
          course={course}
          topicId={topicId}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
      {deleteOpen && (
        <DeleteCourseDialog
          course={course}
          topicId={topicId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
      {addChapterOpen && (
        <AddChapterDialog
          topicId={topicId}
          courseId={course.id}
          open={addChapterOpen}
          onOpenChange={setAddChapterOpen}
        />
      )}
      {addLessonOpen && (
        <AddLessonDialog
          topicId={topicId}
          chapters={chapters}
          defaultChapterId={addLessonChapterId}
          courseId={course.id}
          open={addLessonOpen}
          onOpenChange={setAddLessonOpen}
        />
      )}
      <InBackground
        id={`calendar-course-${course.id}`}
        title={`Plan ${course.name}`}
        open={calendarPlanOpen}
        onOpenChange={setCalendarPlanOpen}
      >
        <CalendarPlanDialog
          source={{
            kind: "course",
            name: course.name,
            description: course.notes,
            items: lessons
              .filter((l) => l.courseId === course.id && !l.completed)
              .map((l) => ({
                name: l.name,
                url: l.type === "link" ? l.content : "",
                notes: l.notes,
              })),
            context: { label: "Course", name: course.name },
          }}
          open={false}
          onOpenChange={() => undefined}
        />
      </InBackground>
      <InBackground
        id={`reimport-course-${course.id}`}
        title={`Re-import ${course.name}`}
        open={reimportOpen}
        onOpenChange={setReimportOpen}
      >
        <ReimportCourseDialog
          topicId={topicId}
          course={course}
          chapters={chapters}
          lessons={lessons}
          open={false}
          onOpenChange={() => undefined}
        />
      </InBackground>
      <InBackground
        id={`import-plan-course-${course.id}`}
        title={`Import into ${course.name}`}
        open={importPlanOpen}
        onOpenChange={setImportPlanOpen}
      >
        <ImportPlanDialog
          open={false}
          onOpenChange={() => undefined}
          targetCourse={{ id: course.id, name: course.name, topicId }}
        />
      </InBackground>
      <InBackground
        id={`import-roadmap-course-${course.id}`}
        title={`Roadmap into ${course.name}`}
        open={importRoadmapOpen}
        onOpenChange={setImportRoadmapOpen}
      >
        <ImportRoadmapDialog
          open={false}
          onOpenChange={() => undefined}
          targetCourse={{ id: course.id, name: course.name, topicId }}
        />
      </InBackground>
    </div>
  );
}
