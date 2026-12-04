import React from "react";
import { Dialog } from "@glaze/core/components";
import { useUpdateCourse } from "../lib/use-courses";
import type { Course } from "../lib/courses-api";
import { CourseFormFields, type CourseFormState } from "./course-form-fields";

interface EditCourseDialogProps {
  course: Course;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCourseDialog({ course, topicId, open, onOpenChange }: EditCourseDialogProps) {
  const [form, setForm] = React.useState<CourseFormState>({
    name: course.name,
    url: course.url,
    provider: course.provider,
    notes: course.notes,
  });
  const updateCourse = useUpdateCourse(topicId);

  async function handleConfirm() {
    await updateCourse.mutateAsync({
      id: course.id,
      name: form.name.trim(),
      url: form.url.trim(),
      provider: form.provider.trim(),
      notes: form.notes,
    });
    onOpenChange(false);
  }

  const canConfirm = form.name.trim().length > 0 && !updateCourse.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Course"
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <CourseFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
