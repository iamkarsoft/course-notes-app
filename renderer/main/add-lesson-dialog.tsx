import React from "react";
import { Dialog } from "@glaze/core/components";
import { useCreateLesson } from "../lib/use-courses";
import type { Chapter } from "../lib/courses-api";
import { LessonFormFields, type LessonFormState } from "./lesson-form-fields";

interface AddLessonDialogProps {
  topicId: string;
  chapters: Chapter[];
  defaultChapterId: string | null;
  /** Set (with defaultChapterId null) to attach a loose lesson directly to a course. */
  courseId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_STATE: LessonFormState = {
  name: "",
  type: "markdown",
  content: "",
  notes: "",
  tags: [],
  chapterId: null,
};

export function AddLessonDialog({
  topicId,
  chapters,
  defaultChapterId,
  courseId = null,
  open,
  onOpenChange,
}: AddLessonDialogProps) {
  const [form, setForm] = React.useState<LessonFormState>({
    ...DEFAULT_STATE,
    chapterId: defaultChapterId,
  });
  const createLesson = useCreateLesson();

  function reset() {
    setForm({ ...DEFAULT_STATE, chapterId: defaultChapterId });
  }

  async function handleConfirm() {
    await createLesson.mutateAsync({
      topicId,
      chapterId: form.chapterId,
      courseId,
      name: form.name.trim(),
      type: form.type,
      content: form.content,
      notes: form.notes,
      tags: form.tags,
    });
    reset();
    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  const canConfirm =
    form.name.trim().length > 0 &&
    (form.type === "markdown" || form.content.trim().length > 0) &&
    !createLesson.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Add Lesson"
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <LessonFormFields
        state={form}
        onChange={setForm}
        chapters={chapters}
        showChapterSelect
      />
    </Dialog>
  );
}
