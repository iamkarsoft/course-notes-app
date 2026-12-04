import React from "react";
import { Button, FieldSet, AlertDialog } from "@glaze/core/components";
import { PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import type { TemplateVariable } from "../lib/template-variables-api";
import { useTemplateVariables, useDeleteTemplateVariable } from "../lib/use-template-variables";
import { TemplateVariableDialog } from "./template-variable-dialog";

export function TemplateVariablesSection() {
  const { data: variables = [] } = useTemplateVariables();
  const deleteVariable = useDeleteTemplateVariable();
  const [editing, setEditing] = React.useState<TemplateVariable | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<TemplateVariable | null>(null);

  function handleAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function handleEdit(variable: TemplateVariable) {
    setEditing(variable);
    setDialogOpen(true);
  }

  return (
    <FieldSet
      title="Template Variables"
      description="Named values (e.g. your name or site URL) you can reference in a Blog Post Template as {{name}}. Insert Template fills them in automatically, and Rephrase with AI knows about them too."
    >
      <div className="flex flex-col gap-2">
        {variables.map((variable) => (
          <div key={variable.id} className="flex items-center justify-between bg-well rounded-card px-3 py-2">
            <span className="text-regular truncate">
              {"{{" + variable.name + "}}"} <span className="text-muted">— {variable.value}</span>
            </span>
            <div className="flex gap-1 shrink-0">
              <Button
                variant="glass"
                size="small"
                iconOnly
                aria-label={`Edit ${variable.name}`}
                onClick={() => handleEdit(variable)}
              >
                <PencilIcon className="size-4" />
              </Button>
              <Button
                variant="glass"
                size="small"
                iconOnly
                aria-label={`Delete ${variable.name}`}
                onClick={() => setDeleting(variable)}
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          </div>
        ))}

        <Button variant="muted" size="small" onClick={handleAdd} className="self-start">
          <PlusIcon className="size-4" />
          Add Variable
        </Button>
      </div>

      <TemplateVariableDialog variable={editing} open={dialogOpen} onOpenChange={setDialogOpen} />

      {deleting && (
        <AlertDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={`Delete "${deleting.name}"?`}
          description="This variable will be permanently deleted. This action cannot be undone."
          confirmLabel="Delete"
          confirmVariant="destructive"
          onConfirm={async () => {
            await deleteVariable.mutateAsync({ id: deleting.id });
            setDeleting(null);
          }}
        />
      )}
    </FieldSet>
  );
}
