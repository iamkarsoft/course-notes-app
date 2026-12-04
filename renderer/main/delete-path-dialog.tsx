import { AlertDialog } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useDeletePath } from "../lib/use-paths";
import type { LearningPath } from "../lib/paths-api";

interface DeletePathDialogProps {
  path: LearningPath;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeletePathDialog({ path, open, onOpenChange }: DeletePathDialogProps) {
  const deletePath = useDeletePath();
  const navigate = useNavigate();

  async function handleConfirm() {
    await deletePath.mutateAsync(path.id);
    onOpenChange(false);
    void navigate({ to: "/" });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${path.name}"?`}
      description="This will permanently remove the learning path and all of its sections and steps. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
