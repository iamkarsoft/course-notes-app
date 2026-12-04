import React from "react";
import { Dialog } from "@glaze/core/components";
import { useUpdateLesson } from "../lib/use-courses";
import type { Lesson } from "../lib/courses-api";
import { LessonFormFields, type LessonFormState } from "./lesson-form-fields";

interface EditLessonDialogProps {
  lesson: Lesson;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditLessonDialog({ lesson, topicId, open, onOpenChange }: EditLessonDialogProps) {
  const [form, setForm] = React.useState<LessonFormState>({
    name: lesson.name,
    type: lesson.type,
    content: lesson.content,
    notes: lesson.notes,
    tags: [...lesson.tags],
    chapterId: lesson.chapterId,
  });
  const updateLesson = useUpdateLesson(topicId);

  async function handleConfirm() {
    await updateLesson.mutateAsync({
      id: lesson.id,
      name: form.name.trim(),
      type: form.type,
      content: form.content,
      notes: form.notes,
      tags: form.tags,
    });
    onOpenChange(false);
  }

  const canConfirm =
    form.name.trim().length > 0 &&
    (form.type === "markdown" || form.content.trim().length > 0) &&
    !updateLesson.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Lesson"
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <LessonFormFields
        state={form}
        onChange={setForm}
        chapters={[]}
        showChapterSelect={false}
      />
    </Dialog>
  );
}
