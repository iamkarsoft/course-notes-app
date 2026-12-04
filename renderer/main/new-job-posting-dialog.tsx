import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogClose,
  FieldSet,
  Field,
  Input,
  Textarea,
  RadioGroup,
  RadioGroupItem,
  Label,
  Checkbox,
  Callout,
  Text,
  Button,
  toast,
} from "@glaze/core/components";
import { CheckIcon } from "lucide-react";
import { jobBoardApi, type JobSkill } from "../lib/job-board-api";
import { useCreateJobPosting } from "../lib/use-job-board";
import { aiSettingsApi } from "../lib/ai-settings-api";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface NewJobPostingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface EditableSkill extends JobSkill {
  key: string;
  included: boolean;
}

interface EditablePreview {
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: EditableSkill[];
  niceToHave: EditableSkill[];
  howToApply: string;
  postingText: string;
}

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `job-skill-${keyCounter}`;
}

function toEditableSkill(skill: JobSkill): EditableSkill {
  return { ...skill, key: nextKey(), included: true };
}

export function NewJobPostingDialog({ open, onOpenChange }: NewJobPostingDialogProps) {
  const [step, setStep] = React.useState<"input" | "preview">("input");
  const [source, setSource] = React.useState<"text" | "url">("url");
  const [value, setValue] = React.useState("");
  const [hasApiKey, setHasApiKey] = React.useState<boolean | null>(null);
  const [preview, setPreview] = React.useState<EditablePreview | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const task = useBackgroundTask();
  const [extractError, setExtractError] = React.useState<string | null>(null);
  const [linkOnlyTitle, setLinkOnlyTitle] = React.useState("");
  const [linkOnlyCompany, setLinkOnlyCompany] = React.useState("");
  const navigate = useNavigate();
  const createJobPosting = useCreateJobPosting();

  React.useEffect(() => {
    if (!open) return;
    aiSettingsApi
      .getStatus()
      .then((status) => setHasApiKey(status.defaultProvider !== null))
      .catch(() => setHasApiKey(false));
  }, [open]);

  function reset() {
    setStep("input");
    setSource("url");
    setValue("");
    setPreview(null);
    setExtractError(null);
    setLinkOnlyTitle("");
    setLinkOnlyCompany("");
  }

  // Closing while reading the posting or saving only minimizes (the host keeps it running).
  function handleOpenChange(next: boolean) {
    if (!next && !extracting && !createJobPosting.isPending) reset();
    onOpenChange(next);
  }

  /** Ends the dialog after a successful save, even though its work was being tracked. */
  function finish() {
    reset();
    task.close();
    onOpenChange(false);
  }

  function handleExtract() {
    return task.track(runExtract);
  }

  async function runExtract() {
    setExtracting(true);
    setExtractError(null);
    try {
      const extracted = await jobBoardApi.preview(source, value.trim());
      setPreview({
        title: extracted.title,
        company: extracted.company,
        sourceUrl: extracted.sourceUrl,
        mustHave: extracted.mustHave.map(toEditableSkill),
        niceToHave: extracted.niceToHave.map(toEditableSkill),
        howToApply: extracted.howToApply,
        postingText: extracted.postingText,
      });
      setStep("preview");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to extract job requirements";
      setExtractError(message);
      toast.error(message);
    } finally {
      setExtracting(false);
    }
  }

  function handleSaveLinkOnly() {
    return task.track(runSaveLinkOnly);
  }

  async function runSaveLinkOnly() {
    try {
      const created = await createJobPosting.mutateAsync({
        title: linkOnlyTitle.trim() || "Job Posting",
        company: linkOnlyCompany.trim(),
        sourceUrl: value.trim(),
        mustHave: [],
        niceToHave: [],
        includedGapSkills: [],
        howToApply: "",
      });
      finish();
      void navigate({ to: "/job/$jobId", params: { jobId: created.id } });
      toast.success("Saved with the link — retry extraction from the job page anytime.");
    } catch {
      // useCreateJobPosting already surfaces a toast on error.
    }
  }

  function toggleSkill(scope: "mustHave" | "niceToHave", key: string, included: boolean) {
    setPreview((prev) => {
      if (!prev) return prev;
      return { ...prev, [scope]: prev[scope].map((s) => (s.key === key ? { ...s, included } : s)) };
    });
  }

  function handleCreate() {
    return task.track(runCreate);
  }

  async function runCreate() {
    if (!preview) return;
    try {
      const includedGapSkills = [...preview.mustHave, ...preview.niceToHave]
        .filter((s) => !s.matched && s.included)
        .map((s) => s.name);

      const created = await createJobPosting.mutateAsync({
        title: preview.title.trim() || "Job Posting",
        company: preview.company.trim(),
        sourceUrl: preview.sourceUrl,
        mustHave: preview.mustHave,
        niceToHave: preview.niceToHave,
        includedGapSkills,
        howToApply: preview.howToApply.trim(),
        postingText: preview.postingText,
      });

      finish();
      void navigate({ to: "/job/$jobId", params: { jobId: created.id } });
      toast.success(
        created.pathId
          ? "Added to Job Board and created a learning path for the gaps"
          : "Added to Job Board",
      );
    } catch {
      // useCreateJobPosting already surfaces a toast on error.
    }
  }

  if (step === "preview" && preview) {
    const matchedCount =
      preview.mustHave.filter((s) => s.matched).length +
      preview.niceToHave.filter((s) => s.matched).length;
    const totalCount = preview.mustHave.length + preview.niceToHave.length;

    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent size="large">
          <DialogHeader>
            <DialogTitle variant="large-strong">Review Requirements</DialogTitle>
            <DialogDescription>
              {matchedCount} of {totalCount} requirements already match topics you've studied.
              Uncheck anything you don't want in the generated learning path, then save.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <BackgroundHint busy={extracting || createJobPosting.isPending} />
            <FieldSet>
              <Field label="Job title" orientation="vertical">
                <Input
                  value={preview.title}
                  onChange={(e) =>
                    setPreview((prev) => (prev ? { ...prev, title: e.target.value } : prev))
                  }
                />
              </Field>
              <Field label="Company" orientation="vertical">
                <Input
                  value={preview.company}
                  onChange={(e) =>
                    setPreview((prev) => (prev ? { ...prev, company: e.target.value } : prev))
                  }
                />
              </Field>
            </FieldSet>

            <div className="flex flex-col gap-3 mt-3">
              <SkillSection
                title="Must-have"
                skills={preview.mustHave}
                onToggle={(key, included) => toggleSkill("mustHave", key, included)}
              />
              <SkillSection
                title="Good-to-have"
                skills={preview.niceToHave}
                onToggle={(key, included) => toggleSkill("niceToHave", key, included)}
              />
              <FieldSet>
                <Field
                  label="How to apply"
                  description="Extracted from the posting — edit if needed."
                  orientation="vertical"
                >
                  <Textarea
                    value={preview.howToApply}
                    onChange={(e) =>
                      setPreview((prev) => (prev ? { ...prev, howToApply: e.target.value } : prev))
                    }
                    placeholder="Application link, email, or steps…"
                    rows={3}
                  />
                </Field>
              </FieldSet>
            </div>
          </DialogBody>
          <DialogFooter className="justify-between">
            <Button
              variant="filled"
              onClick={() => setStep("input")}
              disabled={createJobPosting.isPending}
            >
              Back
            </Button>
            <div className="flex flex-row gap-2">
              <DialogClose asChild>
                <Button variant="filled" disabled={createJobPosting.isPending}>
                  Cancel
                </Button>
              </DialogClose>
              <Button variant="accent" onClick={handleCreate} disabled={createJobPosting.isPending}>
                {createJobPosting.isPending ? "Saving…" : "Save"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="large">
        <DialogHeader>
          <DialogTitle variant="large-strong">Add Job Posting</DialogTitle>
          <DialogDescription>
            {extracting
              ? "Extracting requirements — this can take a little while…"
              : "Paste a job posting URL or its text — AI will pull out the must-have and nice-to-have skills and tick off any you've already learned."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <BackgroundHint busy={extracting || createJobPosting.isPending} />
          {hasApiKey === false && (
            <Callout color="orange" className="mb-3">
              Add an AI agent key in Settings before importing.
            </Callout>
          )}
          <FieldSet>
            <Field label="Source" orientation="vertical">
              <RadioGroup
                value={source}
                onValueChange={(v) => {
                  setSource(v as "text" | "url");
                  setExtractError(null);
                }}
                orientation="horizontal"
                disabled={extracting}
              >
                <Label>
                  <RadioGroupItem value="url" />
                  Job link
                </Label>
                <Label>
                  <RadioGroupItem value="text" />
                  Paste text
                </Label>
              </RadioGroup>
            </Field>
            <Field label={source === "url" ? "URL" : "Job description"} orientation="vertical">
              {source === "url" ? (
                <Input
                  type="url"
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setExtractError(null);
                  }}
                  placeholder="https://…"
                  autoFocus
                  disabled={extracting}
                />
              ) : (
                <Textarea
                  disabled={extracting}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="Paste the job description…"
                  rows={10}
                  autoFocus
                />
              )}
            </Field>
          </FieldSet>

          {extractError && source === "url" && (
            <Callout color="orange" className="mt-3">
              <div className="flex flex-col gap-2 text-left">
                <Text variant="small">{extractError}</Text>
                <Text variant="small-strong">
                  Or save the link now and retry extraction later from the job page:
                </Text>
                <FieldSet>
                  <Field label="Job title" orientation="vertical">
                    <Input
                      value={linkOnlyTitle}
                      onChange={(e) => setLinkOnlyTitle(e.target.value)}
                      placeholder="e.g. Frontend Engineer"
                      autoFocus
                    />
                  </Field>
                  <Field label="Company" orientation="vertical">
                    <Input
                      value={linkOnlyCompany}
                      onChange={(e) => setLinkOnlyCompany(e.target.value)}
                      placeholder="Optional"
                    />
                  </Field>
                </FieldSet>
              </div>
            </Callout>
          )}
        </DialogBody>
        <DialogFooter className={extractError && source === "url" ? "justify-between" : undefined}>
          {extractError && source === "url" ? (
            <>
              <DialogClose asChild>
                <Button variant="filled" disabled={createJobPosting.isPending}>
                  Cancel
                </Button>
              </DialogClose>
              <div className="flex flex-row gap-2">
                <Button variant="filled" onClick={handleExtract} disabled={extracting}>
                  {extracting ? "Retrying…" : "Try Again"}
                </Button>
                <Button
                  variant="accent"
                  onClick={handleSaveLinkOnly}
                  disabled={!linkOnlyTitle.trim() || createJobPosting.isPending}
                >
                  {createJobPosting.isPending ? "Saving…" : "Save Link Only"}
                </Button>
              </div>
            </>
          ) : (
            <>
              <DialogClose asChild>
                <Button variant="filled" disabled={extracting}>
                  Cancel
                </Button>
              </DialogClose>
              <Button
                variant="accent"
                onClick={handleExtract}
                disabled={!value.trim() || hasApiKey === false || extracting}
              >
                {extracting ? "Extracting…" : "Extract"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SkillSection({
  title,
  skills,
  onToggle,
}: {
  title: string;
  skills: EditableSkill[];
  onToggle: (key: string, included: boolean) => void;
}) {
  if (skills.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <Text variant="strong">{title}</Text>
      <div className="flex flex-col gap-1">
        {skills.map((skill) =>
          skill.matched ? (
            <div key={skill.key} className="flex items-center gap-2 min-w-0 py-0.5">
              <div className="flex items-center justify-center size-4 rounded-full bg-support-green shrink-0">
                <CheckIcon className="size-2.5 text-white" />
              </div>
              <Text className="truncate min-w-0">{skill.name}</Text>
              {skill.matchedTopicName && (
                <Text variant="small" color="tertiary" className="truncate min-w-0">
                  — already covered by {skill.matchedTopicName}
                </Text>
              )}
            </div>
          ) : (
            <Label key={skill.key} className="flex items-center gap-2 min-w-0">
              <Checkbox
                checked={skill.included}
                onCheckedChange={(checked) => onToggle(skill.key, checked === true)}
              />
              <Text className="truncate min-w-0">{skill.name}</Text>
            </Label>
          ),
        )}
      </div>
    </div>
  );
}
