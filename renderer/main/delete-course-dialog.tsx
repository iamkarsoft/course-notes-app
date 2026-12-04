import { AlertDialog } from "@glaze/core/components";
import { useDeleteCourse } from "../lib/use-courses";
import type { Course } from "../lib/courses-api";

interface DeleteCourseDialogProps {
  course: Course;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteCourseDialog({ course, topicId, open, onOpenChange }: DeleteCourseDialogProps) {
  const deleteCourse = useDeleteCourse(topicId);

  async function handleConfirm() {
    await deleteCourse.mutateAsync(course.id);
    onOpenChange(false);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${course.name}"?`}
      description="This will permanently remove the course from this topic. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
