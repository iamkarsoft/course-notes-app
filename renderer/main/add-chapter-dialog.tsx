import React from "react";
import { Dialog, Input, Textarea, FieldSet, Field } from "@glaze/core/components";
import { useCreateChapter } from "../lib/use-courses";

interface AddChapterDialogProps {
  topicId: string;
  /** Set to nest the new chapter under a course instead of the topic's top-level Chapters list. */
  courseId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddChapterDialog({ topicId, courseId = null, open, onOpenChange }: AddChapterDialogProps) {
  const [name, setName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const createChapter = useCreateChapter();

  function reset() {
    setName("");
    setNotes("");
  }

  async function handleConfirm() {
    await createChapter.mutateAsync({ topicId, name: name.trim(), courseId, notes });
    reset();
    onOpenChange(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Add Chapter"
      description="Chapters help you group related lessons together."
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!name.trim() || createChapter.isPending}
      onConfirm={handleConfirm}
      size="small"
    >
      <FieldSet>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Getting Started"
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
