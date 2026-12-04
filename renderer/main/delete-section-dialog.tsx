import { AlertDialog } from "@glaze/core/components";
import { useDeleteSection } from "../lib/use-paths";
import type { PathSection } from "../lib/paths-api";

interface DeleteSectionDialogProps {
  section: PathSection;
  pathId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteSectionDialog({ section, pathId, open, onOpenChange }: DeleteSectionDialogProps) {
  const deleteSection = useDeleteSection(pathId);

  async function handleConfirm() {
    await deleteSection.mutateAsync(section.id);
    onOpenChange(false);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${section.name}"?`}
      description="This will permanently remove the section and all of its steps. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
