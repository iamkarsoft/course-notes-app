import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Text, Separator, toast } from "@glaze/core/components";
import { Loader2Icon, PlusIcon, RefreshCwIcon } from "lucide-react";
import type { Course, Chapter, Lesson } from "../lib/courses-api";
import { queryKeys, useReorderCourses } from "../lib/use-courses";
import { cleanImportError, importLessonsFromCourseUrl } from "../lib/course-lesson-import";
import { siteSessionApi } from "../lib/site-session-api";
import { useDragReorder } from "../lib/use-drag-reorder";
import { CourseCard } from "./course-card";

interface CoursesSectionProps {
  courses: Course[];
  chapters: Chapter[];
  lessons: Lesson[];
  topicId: string;
  selectedLessonId?: string;
  onSelectLesson: (id: string) => void;
  onAddCourse: () => void;
}

export function CoursesSection({
  courses,
  chapters,
  lessons,
  topicId,
  selectedLessonId,
  onSelectLesson,
  onAddCourse,
}: CoursesSectionProps) {
  const qc = useQueryClient();
  const reorderCourses = useReorderCourses(topicId);
  const dragReorder = useDragReorder(
    courses.map((c) => c.id),
    (orderedIds) => void reorderCourses.mutateAsync(orderedIds),
  );
  const [importingIds, setImportingIds] = React.useState<Set<string>>(() => new Set());

  // Courses with a link but no chapters or lessons, e.g. ones whose page couldn't be read on import.
  const emptyCourses = courses.filter(
    (course) =>
      course.url &&
      !chapters.some((c) => c.courseId === course.id) &&
      !lessons.some((l) => l.courseId === course.id),
  );

  function setImporting(id: string, on: boolean) {
    setImportingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Reads the course's page again and adds its lessons. Throws on failure. */
  async function importLessons(course: Course): Promise<number> {
    setImporting(course.id, true);
    try {
      return await importLessonsFromCourseUrl(topicId, course);
    } finally {
      setImporting(course.id, false);
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    }
  }

  /** Opens the course's site to sign in, then retries the import once the window is closed. */
  function signInAndRetry(course: Course) {
    void siteSessionApi
      .signIn(course.url)
      .then(() => handleImportOne(course))
      .catch((err: unknown) => toast.error(cleanImportError(err, "Couldn't open the site")));
  }

  async function handleImportOne(course: Course) {
    try {
      const added = await importLessons(course);
      toast.success(`Added ${added} lesson${added === 1 ? "" : "s"} to ${course.name}`);
    } catch (err) {
      toast.error(cleanImportError(err, `Couldn't read ${course.name}'s page`), {
        description: "If the lessons are only shown to members, sign in and it'll try again.",
        action: { label: "Sign In", onClick: () => signInAndRetry(course) },
      });
    }
  }

  async function handleImportAllEmpty() {
    const targets = emptyCourses.filter((c) => !importingIds.has(c.id));
    let succeeded = 0;
    for (const course of targets) {
      try {
        await importLessons(course);
        succeeded += 1;
      } catch {
        // Counted below; the course stays empty so it can be retried.
      }
    }
    if (succeeded === targets.length) {
      toast.success(`Imported lessons for ${succeeded} course${succeeded === 1 ? "" : "s"}`);
    } else {
      toast.error(
        `Imported lessons for ${succeeded} of ${targets.length} courses. The rest still have no lessons.`,
      );
    }
  }

  const bulkRunning = emptyCourses.some((c) => importingIds.has(c.id));

  return (
    <div className="mb-4">
      <div className="flex items-center gap-1 mb-2 group">
        <Text variant="large-strong" as="h3" className="flex-1 min-w-0">
          Courses
        </Text>
        {emptyCourses.length > 1 && (
          <Button
            variant="transparent"
            size="small"
            disabled={bulkRunning}
            onClick={() => void handleImportAllEmpty()}
          >
            {bulkRunning ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <RefreshCwIcon className="size-3.5" />
            )}
            {bulkRunning
              ? "Importing Lessons…"
              : `Import Lessons for ${emptyCourses.length} Empty Courses`}
          </Button>
        )}
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Add course"
            onClick={onAddCourse}
          >
            <PlusIcon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {courses.map((course) => (
          <CourseCard
            key={course.id}
            course={course}
            chapters={chapters.filter((c) => c.courseId === course.id)}
            lessons={lessons}
            topicId={topicId}
            selectedLessonId={selectedLessonId}
            onSelectLesson={onSelectLesson}
            dragHandleProps={dragReorder.getHandleProps(course.id)}
            dropZoneProps={dragReorder.getDropZoneProps(course.id)}
            isDragging={dragReorder.isDragging(course.id)}
            isOver={dragReorder.isOver(course.id)}
            importingLessons={importingIds.has(course.id)}
            onImportLessons={() => void handleImportOne(course)}
            onSignIn={() => signInAndRetry(course)}
            defaultCollapsed={courses.length > 1}
          />
        ))}
      </div>

      <Separator className="mt-4" />
    </div>
  );
}
