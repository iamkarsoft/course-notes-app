import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useCreateTopic } from "../lib/use-courses";

interface NewTopicDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewTopicDialog({ open, onOpenChange }: NewTopicDialogProps) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [source, setSource] = React.useState("");
  const createTopic = useCreateTopic();
  const navigate = useNavigate();

  function reset() {
    setName("");
    setDescription("");
    setSource("");
  }

  async function handleConfirm() {
    const topic = await createTopic.mutateAsync({
      name: name.trim(),
      description: description.trim(),
      source: source.trim(),
    });
    reset();
    onOpenChange(false);
    // Open the newly created topic right away so the user lands inside it.
    void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } });
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="New Topic"
      description="Add a new learning topic to your collection."
      confirmLabel="Create"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || createTopic.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. React Fundamentals"
            autoFocus
          />
        </Field>
        <Field label="Description" orientation="vertical">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What will you learn? (optional)"
            rows={3}
          />
        </Field>
        <Field label="Source" orientation="vertical" description="Optional — where this comes from, e.g. netninja.com">
          <Input
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="e.g. netninja.com"
          />
        </Field>
      </FieldSet>
    </Dialog>
  );
}
