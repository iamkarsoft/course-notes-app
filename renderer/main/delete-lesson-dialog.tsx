import { AlertDialog } from "@glaze/core/components";
import { useDeleteLesson } from "../lib/use-courses";
import type { Lesson } from "../lib/courses-api";

interface DeleteLessonDialogProps {
  lesson: Lesson;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteLessonDialog({ lesson, topicId, open, onOpenChange }: DeleteLessonDialogProps) {
  const deleteLesson = useDeleteLesson(topicId);

  async function handleConfirm() {
    await deleteLesson.mutateAsync(lesson.id);
    onOpenChange(false);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${lesson.name}"?`}
      description="This lesson will be permanently deleted. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
