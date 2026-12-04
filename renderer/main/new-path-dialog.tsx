import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useCreatePath } from "../lib/use-paths";
import { TopicsField } from "./topics-picker";

interface NewPathDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewPathDialog({ open, onOpenChange }: NewPathDialogProps) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [topicIds, setTopicIds] = React.useState<string[]>([]);
  const createPath = useCreatePath();
  const navigate = useNavigate();

  function reset() {
    setName("");
    setDescription("");
    setSourceUrl("");
    setTopicIds([]);
  }

  async function handleConfirm() {
    const path = await createPath.mutateAsync({
      name: name.trim(),
      description: description.trim(),
      sourceUrl: sourceUrl.trim() || null,
      topicIds,
    });
    reset();
    onOpenChange(false);
    void navigate({ to: "/path/$pathId", params: { pathId: path.id } });
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="New Learning Path"
      description="Create a roadmap — a checklist of things to learn."
      confirmLabel="Create"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || createPath.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Frontend Developer"
            autoFocus
          />
        </Field>
        <Field label="Description" orientation="vertical">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does this roadmap cover? (optional)"
            rows={3}
          />
        </Field>
        <Field label="URL" orientation="vertical" description="Optional">
          <Input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://example.com/roadmap"
          />
        </Field>
        <TopicsField value={topicIds} onChange={setTopicIds} />
      </FieldSet>
    </Dialog>
  );
}
