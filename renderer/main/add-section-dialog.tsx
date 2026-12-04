import React from "react";
import { Dialog, FieldSet, Field, Input } from "@glaze/core/components";
import { useCreateSection } from "../lib/use-paths";

interface AddSectionDialogProps {
  pathId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddSectionDialog({ pathId, open, onOpenChange }: AddSectionDialogProps) {
  const [name, setName] = React.useState("");
  const createSection = useCreateSection(pathId);

  function reset() {
    setName("");
  }

  async function handleConfirm() {
    await createSection.mutateAsync({ pathId, name: name.trim() });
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
      title="Add Section"
      description="Group related steps under a stage of this roadmap."
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || createSection.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fundamentals" autoFocus />
        </Field>
      </FieldSet>
    </Dialog>
  );
}
