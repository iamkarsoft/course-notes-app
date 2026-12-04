import React from "react";
import { Dialog } from "@glaze/core/components";
import { useUpdateStep } from "../lib/use-paths";
import type { PathStep } from "../lib/paths-api";
import { StepFormFields, type StepFormState } from "./step-form-fields";

interface EditStepDialogProps {
  step: PathStep;
  pathId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditStepDialog({ step, pathId, open, onOpenChange }: EditStepDialogProps) {
  const [form, setForm] = React.useState<StepFormState>({ name: step.name, url: step.url, notes: step.notes });
  const updateStep = useUpdateStep(pathId);

  async function handleConfirm() {
    await updateStep.mutateAsync({
      id: step.id,
      name: form.name.trim(),
      url: form.url.trim(),
      notes: form.notes,
    });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Step"
      description="Update this roadmap step."
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!form.name.trim() || updateStep.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <StepFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
