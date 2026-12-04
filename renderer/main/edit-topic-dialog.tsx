import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useUpdateTopic } from "../lib/use-courses";
import type { Topic } from "../lib/courses-api";

interface EditTopicDialogProps {
  topic: Topic;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditTopicDialog({ topic, open, onOpenChange }: EditTopicDialogProps) {
  const [name, setName] = React.useState(topic.name);
  const [description, setDescription] = React.useState(topic.description);
  const [source, setSource] = React.useState(topic.source);
  const updateTopic = useUpdateTopic();

  async function handleConfirm() {
    await updateTopic.mutateAsync({
      id: topic.id,
      name: name.trim(),
      description: description.trim(),
      source: source.trim(),
    });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Topic"
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || updateTopic.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Topic name"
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
