import React from "react";
import { Dialog, Field, FieldGroup, Input } from "@glaze/core/components";
import type { TemplateVariable } from "../lib/template-variables-api";
import { useCreateTemplateVariable, useUpdateTemplateVariable } from "../lib/use-template-variables";

interface TemplateVariableDialogProps {
  variable: TemplateVariable | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TemplateVariableDialog({ variable, open, onOpenChange }: TemplateVariableDialogProps) {
  const [name, setName] = React.useState(variable?.name ?? "");
  const [value, setValue] = React.useState(variable?.value ?? "");
  const createVariable = useCreateTemplateVariable();
  const updateVariable = useUpdateTemplateVariable();

  React.useEffect(() => {
    if (open) {
      setName(variable?.name ?? "");
      setValue(variable?.value ?? "");
    }
  }, [open, variable]);

  const saving = createVariable.isPending || updateVariable.isPending;

  async function handleConfirm() {
    if (variable) {
      await updateVariable.mutateAsync({ id: variable.id, name: name.trim(), value });
    } else {
      await createVariable.mutateAsync({ name: name.trim(), value });
    }
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={variable ? "Edit Variable" : "New Variable"}
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={name.trim().length === 0 || saving}
      onConfirm={handleConfirm}
    >
      <FieldGroup>
        <Field
          label="Name"
          orientation="vertical"
          description="Referenced in a template as {{name}}. Letters, numbers, no spaces."
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. authorName"
            autoFocus
          />
        </Field>
        <Field
          label="Value"
          orientation="vertical"
          description="Optional — leave blank for generic variables like {{todayDate}}, {{title}}, or {{tags}}; the AI fills those in automatically when the template is inserted."
        >
          <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. Jane Doe" />
        </Field>
      </FieldGroup>
    </Dialog>
  );
}
