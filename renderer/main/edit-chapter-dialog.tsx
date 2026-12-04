import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useUpdateChapter } from "../lib/use-courses";
import type { Chapter } from "../lib/courses-api";

interface EditChapterDialogProps {
  chapter: Chapter;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditChapterDialog({ chapter, topicId, open, onOpenChange }: EditChapterDialogProps) {
  const [name, setName] = React.useState(chapter.name);
  const [notes, setNotes] = React.useState(chapter.notes);
  const updateChapter = useUpdateChapter(topicId);

  async function handleConfirm() {
    await updateChapter.mutateAsync({ id: chapter.id, name: name.trim(), notes });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Chapter"
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || updateChapter.isPending}
      onConfirm={handleConfirm}
      size="small"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chapter name"
            autoFocus
          />
        </Field>
        <Field label="Notes" orientation="vertical">
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes — shown under the chapter in the list…"
            rows={3}
          />
        </Field>
      </FieldSet>
    </Dialog>
  );
}
