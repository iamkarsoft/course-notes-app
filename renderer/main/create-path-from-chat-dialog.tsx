import React from "react";
import { Dialog, FieldSet, Field, Input, Textarea, Text, toast } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { pathsApi } from "../lib/paths-api";
import { useCreatePath } from "../lib/use-paths";
import type { GeneratedPath } from "../lib/explain-chat-api";

interface CreatePathFromChatDialogProps {
  draft: GeneratedPath;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreatePathFromChatDialog({ draft, open, onOpenChange }: CreatePathFromChatDialogProps) {
  const [name, setName] = React.useState(draft.name);
  const [description, setDescription] = React.useState(draft.description);
  const [creating, setCreating] = React.useState(false);

  const createPath = useCreatePath();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (open) {
      setName(draft.name);
      setDescription(draft.description);
    }
  }, [open, draft]);

  const canConfirm = name.trim().length > 0 && draft.sections.length > 0 && !creating;

  async function handleConfirm() {
    if (!canConfirm) return;
    setCreating(true);
    try {
      const path = await createPath.mutateAsync({ name: name.trim(), description: description.trim() });
      // Build sections and their steps sequentially so each step lands in the right section.
      for (const section of draft.sections) {
        const createdSection = await pathsApi.createSection({ pathId: path.id, name: section.name });
        for (const step of section.steps) {
          await pathsApi.createStep({
            pathId: path.id,
            sectionId: createdSection.id,
            name: step.name,
            url: "",
            notes: step.notes,
          });
        }
      }
      onOpenChange(false);
      void navigate({ to: "/path/$pathId", params: { pathId: path.id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create learning roadmap");
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Create Learning Roadmap"
      description="Generated from your chat — review and edit before saving."
      confirmLabel={creating ? "Creating…" : "Create"}
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Roadmap name" autoFocus />
        </Field>
        <Field label="Description" orientation="vertical">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this roadmap covers…"
            rows={2}
          />
        </Field>
      </FieldSet>
      <div className="mt-2">
        <Text variant="small" color="secondary">
          {draft.sections.length} section{draft.sections.length === 1 ? "" : "s"} ·{" "}
          {draft.sections.reduce((n, s) => n + s.steps.length, 0)} step
          {draft.sections.reduce((n, s) => n + s.steps.length, 0) === 1 ? "" : "s"}
        </Text>
      </div>
      <div className="mt-2 flex flex-col gap-3">
        {draft.sections.map((section, si) => (
          <div key={si} className="rounded-card bg-well px-3.5 py-3">
            <Text variant="small" color="primary" className="font-medium">
              {section.name}
            </Text>
            <ol className="mt-1.5 flex flex-col gap-1 pl-4">
              {section.steps.map((step, ti) => (
                <li key={ti} className="list-decimal">
                  <Text variant="small" color="primary">
                    {step.name}
                  </Text>
                  {step.notes ? (
                    <Text variant="small" color="tertiary" className="block">
                      {step.notes}
                    </Text>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
