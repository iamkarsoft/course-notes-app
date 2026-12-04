import { AlertDialog } from "@glaze/core/components";
import { useDeleteStep } from "../lib/use-paths";
import type { PathStep } from "../lib/paths-api";

interface DeleteStepDialogProps {
  step: PathStep;
  pathId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteStepDialog({ step, pathId, open, onOpenChange }: DeleteStepDialogProps) {
  const deleteStep = useDeleteStep(pathId);

  async function handleConfirm() {
    await deleteStep.mutateAsync(step.id);
    onOpenChange(false);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${step.name}"?`}
      description="This will permanently remove the step from this roadmap. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
