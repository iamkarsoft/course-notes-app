import React from "react";
import { Button, Dialog, Field, FieldGroup, Text, Textarea, toast } from "@glaze/core/components";

import { MAX_DRAFT_PROMPT_CHARS, type DraftPromptKind } from "../lib/cv-store-api";
import { useDraftPrompts, useSetDraftPrompt } from "../lib/use-draft-prompts";

const DIALOG_TITLE: Record<DraftPromptKind, string> = {
  cv: "CV Drafting Prompt",
  coverLetter: "Cover Letter Drafting Prompt",
};

/** "Custom" status plus the Edit button and editor dialog for one AI drafting prompt. */
export function DraftPromptControl({ kind }: { kind: DraftPromptKind }) {
  const { data: prompts } = useDraftPrompts();
  const setPrompt = useSetDraftPrompt();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");

  const saved = prompts?.[kind];
  const fallback = prompts?.defaults[kind];

  React.useEffect(() => {
    if (open) setText(saved ?? "");
  }, [open, saved]);

  async function handleConfirm() {
    try {
      await setPrompt.mutateAsync({ kind, prompt: text });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the prompt");
      throw error;
    }
  }

  return (
    <div className="flex items-center gap-2">
      {saved !== undefined && saved !== fallback ? (
        <Text variant="small" color="tertiary">
          Custom
        </Text>
      ) : null}
      <Button variant="muted" size="small" disabled={!prompts} onClick={() => setOpen(true)}>
        Edit…
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={DIALOG_TITLE[kind]}
        confirmLabel="Save"
        confirmVariant="accent"
        confirmDisabled={text.trim().length === 0 || setPrompt.isPending}
        onConfirm={handleConfirm}
        size="large"
      >
        <FieldGroup>
          <Field
            label="Instructions for the AI"
            orientation="vertical"
            description="The job details and your CV are added automatically. The AI is always told not to invent experience that isn't in your CV."
          >
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_DRAFT_PROMPT_CHARS}
              aria-label={DIALOG_TITLE[kind]}
              className="min-h-[240px] max-h-[50vh]"
            />
          </Field>
          <Field>
            <Button
              variant="muted"
              size="small"
              disabled={text === fallback}
              onClick={() => setText(fallback ?? "")}
            >
              Reset to Default
            </Button>
          </Field>
        </FieldGroup>
      </Dialog>
    </div>
  );
}
