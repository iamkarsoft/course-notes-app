import React from "react";
import { Button, FieldSet, AlertDialog } from "@glaze/core/components";
import { PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import type { MetaTemplate } from "../lib/meta-templates-api";
import { useMetaTemplates, useDeleteMetaTemplate } from "../lib/use-meta-templates";
import { MetaTemplateDialog } from "./meta-template-dialog";

export function MetaTemplatesSection() {
  const { data: templates = [] } = useMetaTemplates();
  const deleteTemplate = useDeleteMetaTemplate();
  const [editing, setEditing] = React.useState<MetaTemplate | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<MetaTemplate | null>(null);

  function handleAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function handleEdit(template: MetaTemplate) {
    setEditing(template);
    setDialogOpen(true);
  }

  return (
    <FieldSet
      title="Blog Post Templates"
      description="Reusable metadata snippets (e.g. an author bio or signature) you can insert into a post before publishing. Available via Insert Template while editing a post."
    >
      <div className="flex flex-col gap-2">
        {templates.map((template) => (
          <div key={template.id} className="flex items-center justify-between bg-well rounded-card px-3 py-2">
            <span className="text-regular truncate">{template.name}</span>
            <div className="flex gap-1 shrink-0">
              <Button
                variant="glass"
                size="small"
                iconOnly
                aria-label={`Edit ${template.name}`}
                onClick={() => handleEdit(template)}
              >
                <PencilIcon className="size-4" />
              </Button>
              <Button
                variant="glass"
                size="small"
                iconOnly
                aria-label={`Delete ${template.name}`}
                onClick={() => setDeleting(template)}
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          </div>
        ))}

        <Button variant="muted" size="small" onClick={handleAdd} className="self-start">
          <PlusIcon className="size-4" />
          Add Template
        </Button>
      </div>

      <MetaTemplateDialog template={editing} open={dialogOpen} onOpenChange={setDialogOpen} />

      {deleting && (
        <AlertDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={`Delete "${deleting.name}"?`}
          description="This template will be permanently deleted. This action cannot be undone."
          confirmLabel="Delete"
          confirmVariant="destructive"
          onConfirm={async () => {
            await deleteTemplate.mutateAsync({ id: deleting.id });
            setDeleting(null);
          }}
        />
      )}
    </FieldSet>
  );
}
