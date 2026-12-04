import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useUpdatePath } from "../lib/use-paths";
import type { LearningPath } from "../lib/paths-api";
import { TopicsField } from "./topics-picker";

interface EditPathDialogProps {
  path: LearningPath;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditPathDialog({ path, open, onOpenChange }: EditPathDialogProps) {
  const [name, setName] = React.useState(path.name);
  const [description, setDescription] = React.useState(path.description);
  const [sourceUrl, setSourceUrl] = React.useState(path.sourceUrl ?? "");
  const [topicIds, setTopicIds] = React.useState<string[]>(path.topicIds);
  const updatePath = useUpdatePath();

  async function handleConfirm() {
    await updatePath.mutateAsync({
      id: path.id,
      name: name.trim(),
      description: description.trim(),
      sourceUrl: sourceUrl.trim() || null,
      topicIds,
    });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Learning Path"
      description="Update this roadmap's name and description."
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || updatePath.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Description" orientation="vertical">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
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
