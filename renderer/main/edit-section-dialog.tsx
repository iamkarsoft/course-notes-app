import React from "react";
import { Dialog, FieldSet, Field, Input } from "@glaze/core/components";
import { useUpdateSection } from "../lib/use-paths";
import type { PathSection } from "../lib/paths-api";

interface EditSectionDialogProps {
  section: PathSection;
  pathId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditSectionDialog({ section, pathId, open, onOpenChange }: EditSectionDialogProps) {
  const [name, setName] = React.useState(section.name);
  const updateSection = useUpdateSection(pathId);

  async function handleConfirm() {
    await updateSection.mutateAsync({ id: section.id, name: name.trim() });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Section"
      description="Rename this section."
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || updateSection.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
      </FieldSet>
    </Dialog>
  );
}
