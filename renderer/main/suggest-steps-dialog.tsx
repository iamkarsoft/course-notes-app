import React from "react";
import { Dialog, FieldSet, Field, Textarea } from "@glaze/core/components";
import { useSuggestSteps } from "../lib/use-paths";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface SuggestStepsDialogProps {
  pathId: string;
  topic: string;
  sectionId: string | null;
  parentStepId?: string | null;
  existingStepNames: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Optional-guidance prompt before asking AI to suggest sub-tasks — leave it blank to just generate directly. */
export function SuggestStepsDialog({
  pathId,
  topic,
  sectionId,
  parentStepId,
  existingStepNames,
  open,
  onOpenChange,
}: SuggestStepsDialogProps) {
  const [guidance, setGuidance] = React.useState("");
  const suggestSteps = useSuggestSteps(pathId);
  const task = useBackgroundTask();

  function reset() {
    setGuidance("");
  }

  async function handleConfirm() {
    await task.track(() =>
      suggestSteps.mutateAsync({
        topic,
        sectionId,
        parentStepId,
        existingStepNames,
        guidance: guidance.trim() || undefined,
      }),
    );
    reset();
    task.close();
    onOpenChange(false);
  }

  // Closing while suggesting only minimizes (the host keeps it running), so keep the guidance.
  function handleOpenChange(next: boolean) {
    if (!next && !suggestSteps.isPending) reset();
    onOpenChange(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Suggest Sub-tasks with AI"
      description={`AI will suggest a few concrete sub-tasks for "${topic}". Add guidance to steer it, or leave this blank to let it decide.`}
      confirmLabel={suggestSteps.isPending ? "Suggesting…" : "Suggest"}
      confirmVariant="accent"
      confirmDisabled={suggestSteps.isPending}
      onConfirm={handleConfirm}
      size="medium"
    >
      <FieldSet>
        <BackgroundHint busy={suggestSteps.isPending} />
        <Field label="Guidance" description="Optional" orientation="vertical">
          <Textarea
            value={guidance}
            onChange={(e) => setGuidance(e.target.value)}
            placeholder="e.g. Focus on hands-on projects, keep it beginner-friendly, include a testing step…"
            rows={3}
            autoFocus
          />
        </Field>
      </FieldSet>
    </Dialog>
  );
}
