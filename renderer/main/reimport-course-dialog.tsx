import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  FieldSet,
  Field,
  RadioGroup,
  RadioGroupItem,
  Label,
  Text,
  toast,
} from "@glaze/core/components";
import type { Chapter, Course, Lesson } from "../lib/courses-api";
import { aiImportApi } from "../lib/ai-import-api";
import { queryKeys } from "../lib/use-courses";
import {
  cleanImportError,
  mergePlanIntoCourse,
  replaceCourseContent,
} from "../lib/course-lesson-import";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface ReimportCourseDialogProps {
  topicId: string;
  course: Course;
  /** This course's chapters. */
  chapters: Chapter[];
  /** The topic's lessons (filtered to this course internally). */
  lessons: Lesson[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Mode = "merge" | "replace";

/** Reads the course's link again and either adds the lessons that are missing or rebuilds the course. */
export function ReimportCourseDialog({
  topicId,
  course,
  chapters,
  lessons,
  open,
  onOpenChange,
}: ReimportCourseDialogProps) {
  const qc = useQueryClient();
  const task = useBackgroundTask();
  const [mode, setMode] = React.useState<Mode>("merge");
  const [running, setRunning] = React.useState(false);
  const courseLessons = lessons.filter((l) => l.courseId === course.id);
  const completed = courseLessons.filter((l) => l.completed).length;

  async function handleConfirm() {
    setRunning(true);
    try {
      const added = await task.track(async () => {
        // Read the page first, so nothing is removed if it can't be read.
        const plan = await aiImportApi.extract("url", course.url);
        const existing = { chapters, lessons };
        return mode === "merge"
          ? mergePlanIntoCourse(topicId, course.id, plan, existing)
          : replaceCourseContent(topicId, course.id, plan, existing);
      });
      toast.success(
        mode === "merge"
          ? added > 0
            ? `Added ${added} new lesson${added === 1 ? "" : "s"} to ${course.name}`
            : `${course.name} is already up to date`
          : `Re-imported ${course.name} with ${added} lesson${added === 1 ? "" : "s"}`,
      );
      task.close();
    } catch (err) {
      toast.error(cleanImportError(err, `Couldn't read ${course.name}'s page`));
      throw err;
    } finally {
      setRunning(false);
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Re-import from Link"
      description={`Reads ${course.url} again and updates "${course.name}".`}
      confirmLabel={running ? "Re-importing…" : "Re-import"}
      confirmVariant={mode === "replace" ? "destructive" : "accent"}
      confirmDisabled={running}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldSet>
        <BackgroundHint busy={running} />
        <Field label="What to do" orientation="vertical">
          <RadioGroup
            value={mode}
            onValueChange={(v) => setMode(v as Mode)}
            disabled={running}
          >
            <Label>
              <RadioGroupItem value="merge" />
              Add only lessons that are missing (keeps your progress and notes)
            </Label>
            <Label>
              <RadioGroupItem value="replace" />
              Replace all chapters and lessons with a fresh import
            </Label>
          </RadioGroup>
        </Field>
        {mode === "replace" && courseLessons.length > 0 && (
          <Text variant="small" color="red">
            This deletes the course&apos;s {courseLessons.length} current lesson
            {courseLessons.length === 1 ? "" : "s"}
            {completed > 0 ? `, including ${completed} you've completed,` : ""} along with their
            notes. They're only removed once the page has been read successfully.
          </Text>
        )}
      </FieldSet>
    </Dialog>
  );
}
