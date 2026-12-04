import React from "react";
import { Dialog } from "@glaze/core/components";
import { useCreateCourse } from "../lib/use-courses";
import { CourseFormFields, type CourseFormState } from "./course-form-fields";

interface AddCourseDialogProps {
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_STATE: CourseFormState = { name: "", url: "", provider: "", notes: "" };

export function AddCourseDialog({ topicId, open, onOpenChange }: AddCourseDialogProps) {
  const [form, setForm] = React.useState<CourseFormState>(DEFAULT_STATE);
  const createCourse = useCreateCourse();

  function reset() {
    setForm(DEFAULT_STATE);
  }

  async function handleConfirm() {
    await createCourse.mutateAsync({
      topicId,
      name: form.name.trim(),
      url: form.url.trim(),
      provider: form.provider.trim(),
      notes: form.notes,
    });
    reset();
    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  const canConfirm = form.name.trim().length > 0 && !createCourse.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Add Course"
      description="Track an external course or video link for this topic."
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <CourseFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
