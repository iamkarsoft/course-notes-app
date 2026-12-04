import React from "react";
import { Dialog } from "@glaze/core/components";
import { useCreateStep } from "../lib/use-paths";
import { StepFormFields, type StepFormState } from "./step-form-fields";

interface AddStepDialogProps {
  pathId: string;
  /** Section to add the step to, or null for a loose step on the path. */
  sectionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_STATE: StepFormState = { name: "", url: "", notes: "" };

export function AddStepDialog({ pathId, sectionId, open, onOpenChange }: AddStepDialogProps) {
  const [form, setForm] = React.useState<StepFormState>(DEFAULT_STATE);
  const createStep = useCreateStep(pathId);

  function reset() {
    setForm(DEFAULT_STATE);
  }

  async function handleConfirm() {
    await createStep.mutateAsync({
      pathId,
      sectionId,
      name: form.name.trim(),
      url: form.url.trim(),
      notes: form.notes,
    });
    reset();
    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Add Step"
      description="Add something to learn to this roadmap."
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!form.name.trim() || createStep.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <StepFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
