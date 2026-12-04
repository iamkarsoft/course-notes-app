import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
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
  CollapsibleRoot,
  CollapsibleTrigger,
  CollapsibleContent,
  CollapsibleChevron,
  Callout,
  Text,
  Button,
  toast,
} from "@glaze/core/components";
import { pathsApi, type LearningPathWithCounts } from "../lib/paths-api";
import { pathKeys, usePaths } from "../lib/use-paths";
import { coursesApi } from "../lib/courses-api";
import { queryKeys } from "../lib/use-courses";
import {
  aiImportApi,
  type ExtractedRoadmap,
  type ExtractedRoadmapStep,
} from "../lib/ai-import-api";
import { aiSettingsApi } from "../lib/ai-settings-api";
import { siteSessionApi } from "../lib/site-session-api";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";
import { cleanImportError } from "../lib/course-lesson-import";
import { TopicsField } from "./topics-picker";

interface ImportRoadmapDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When set, the dialog imports the roadmap as chapters and link lessons under this specific
   *  course (within its topic) instead of creating a new Learning Path entity. */
  targetCourse?: { id: string; name: string; topicId: string } | null;
  /** When set, the dialog imports the roadmap's steps as sub-tasks under this specific path
   *  step instead of creating a new Learning Path entity. Sections are flattened (a step's
   *  sub-tasks have no nested sections). */
  targetStep?: { id: string; name: string; pathId: string; sectionId: string | null } | null;
  /** When set, the roadmap is created as its own new Learning Path (preserving sections/steps),
   *  then "symlinked" here as a single step in this section — same pattern as `targetStep`. */
  targetSection?: { id: string; name: string; pathId: string } | null;
  /** When set, the dialog imports every roadmap step (sections flattened, since chapters can't
   *  nest) as link lessons directly under this chapter instead of creating a new Learning Path. */
  targetChapter?: { id: string; name: string; topicId: string; courseId: string | null } | null;
}

interface EditableStep extends ExtractedRoadmapStep {
  key: string;
  included: boolean;
}

interface EditableSection {
  key: string;
  name: string;
  steps: EditableStep[];
}

interface EditableRoadmap {
  pathName: string;
  pathDescription: string;
  sections: EditableSection[];
  looseSteps: EditableStep[];
}

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `roadmap-${keyCounter}`;
}

function toEditableStep(step: ExtractedRoadmapStep): EditableStep {
  return { ...step, key: nextKey(), included: true };
}

function toEditableRoadmap(roadmap: ExtractedRoadmap): EditableRoadmap {
  return {
    pathName: roadmap.pathName,
    pathDescription: roadmap.pathDescription,
    sections: roadmap.sections.map((section) => ({
      key: nextKey(),
      name: section.name,
      steps: section.steps.map(toEditableStep),
    })),
    looseSteps: roadmap.looseSteps.map(toEditableStep),
  };
}

export function ImportRoadmapDialog({
  open,
  onOpenChange,
  targetCourse,
  targetStep,
  targetSection,
  targetChapter,
}: ImportRoadmapDialogProps) {
  const [step, setStep] = React.useState<"input" | "preview">("input");
  const [source, setSource] = React.useState<"text" | "url" | "pdf">("url");
  const [value, setValue] = React.useState("");
  const [signingIn, setSigningIn] = React.useState(false);

  // Opens the site so the user can sign in; imports then read its pages as the signed-in user.
  async function handleSignIn() {
    setSigningIn(true);
    try {
      await siteSessionApi.signIn(value.trim());
      toast.success("Done. Imports from this site now use your sign-in.");
    } catch (err) {
      toast.error(cleanImportError(err, "Couldn't open the site"));
    } finally {
      setSigningIn(false);
    }
  }
  const [pdfPath, setPdfPath] = React.useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = React.useState<boolean | null>(null);
  const [roadmap, setRoadmap] = React.useState<EditableRoadmap | null>(null);
  const [sourceUrl, setSourceUrl] = React.useState<string | null>(null);
  const [tagTopicIds, setTagTopicIds] = React.useState<string[]>([]);
  // When set, a learning path with the extracted name already exists — surfaced as a warning
  // in the preview step so the user can rename it before creating a duplicate.
  const [duplicatePath, setDuplicatePath] = React.useState<LearningPathWithCounts | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const { data: paths } = usePaths();
  const [creating, setCreating] = React.useState(false);
  const task = useBackgroundTask();
  const navigate = useNavigate();
  const qc = useQueryClient();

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
    setPdfPath(null);
    setRoadmap(null);
    setSourceUrl(null);
    setTagTopicIds([]);
    setDuplicatePath(null);
  }

  // Closing while extracting or creating only minimizes (the host keeps it running), so keep state.
  function handleOpenChange(next: boolean) {
    if (!next && !extracting && !creating) reset();
    onOpenChange(next);
  }

  /** Ends the dialog after a successful import, even though its work was being tracked. */
  function finish() {
    reset();
    task.close();
    onOpenChange(false);
  }

  async function handlePickPdf() {
    const result = await window.glazeAPI.dialog.showOpenDialog({
      title: "Choose a PDF roadmap",
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (result.canceled || result.filePaths.length === 0) return;
    setPdfPath(result.filePaths[0]);
  }

  function handleExtract() {
    return task.track(runExtract);
  }

  async function runExtract() {
    setExtracting(true);
    try {
      const extracted =
        source === "pdf"
          ? await aiImportApi.extractRoadmap("pdf", pdfPath ?? "")
          : await aiImportApi.extractRoadmap(source, value.trim());
      setSourceUrl(source === "url" ? value.trim() : null);
      setRoadmap(toEditableRoadmap(extracted));
      // Check whether a learning path with the extracted name already exists (case-insensitive).
      const trimmedName = extracted.pathName.trim().toLowerCase();
      setDuplicatePath(
        trimmedName && paths
          ? (paths.find((p) => p.name.trim().toLowerCase() === trimmedName) ?? null)
          : null,
      );
      setStep("preview");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to extract roadmap");
    } finally {
      setExtracting(false);
    }
  }

  function toggleStep(scope: "loose" | string, stepKey: string, included: boolean) {
    setRoadmap((prev) => {
      if (!prev) return prev;
      if (scope === "loose") {
        return {
          ...prev,
          looseSteps: prev.looseSteps.map((s) => (s.key === stepKey ? { ...s, included } : s)),
        };
      }
      return {
        ...prev,
        sections: prev.sections.map((sec) =>
          sec.key === scope
            ? { ...sec, steps: sec.steps.map((s) => (s.key === stepKey ? { ...s, included } : s)) }
            : sec,
        ),
      };
    });
  }

  function handleCreate() {
    return task.track(runCreate);
  }

  async function runCreate() {
    if (!roadmap) return;
    setCreating(true);
    try {
      if (targetCourse) {
        // Import the roadmap as chapters (sections) and link lessons (steps) under the course.
        const topicId = targetCourse.topicId;
        let addedCount = 0;

        for (const section of roadmap.sections) {
          const included = section.steps.filter((s) => s.included);
          if (included.length === 0) continue;
          const createdChapter = await coursesApi.createChapter({
            topicId,
            courseId: targetCourse.id,
            name: section.name.trim() || "Chapter",
          });
          for (const s of included) {
            await coursesApi.createLesson({
              topicId,
              chapterId: createdChapter.id,
              courseId: targetCourse.id,
              name: s.name.trim() || "Lesson",
              type: "link",
              content: s.url || "",
              notes: "",
              tags: [],
            });
            addedCount += 1;
          }
        }

        for (const s of roadmap.looseSteps.filter((s) => s.included)) {
          await coursesApi.createLesson({
            topicId,
            chapterId: null,
            courseId: targetCourse.id,
            name: s.name.trim() || "Lesson",
            type: "link",
            content: s.url || "",
            notes: "",
            tags: [],
          });
          addedCount += 1;
        }

        await qc.invalidateQueries({ queryKey: queryKeys.topics() });
        await qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
        finish();
        toast.success(
          `Added ${addedCount} lesson${addedCount === 1 ? "" : "s"} to ${targetCourse.name}`,
        );
        return;
      }

      if (targetStep) {
        // Instead of flattening the roadmap under the step, create a new Learning Path for it
        // (preserving its sections + steps) and "symlink" it here: a single sub-task under
        // the target step whose url is `path:<newPathId>`. PathStepRow detects that url and
        // navigates to the path in-app instead of opening a browser.
        const path = await pathsApi.create({
          name: roadmap.pathName.trim() || "Imported Roadmap",
          description: roadmap.pathDescription.trim(),
          sourceUrl,
        });

        let addedCount = 0;
        for (const section of roadmap.sections) {
          const included = section.steps.filter((s) => s.included);
          if (included.length === 0) continue;
          const createdSection = await pathsApi.createSection({
            pathId: path.id,
            name: section.name.trim() || "Section",
          });
          for (const s of included) {
            await pathsApi.createStep({
              pathId: path.id,
              sectionId: createdSection.id,
              name: s.name.trim() || "Step",
              url: s.url,
              notes: "",
            });
            addedCount += 1;
          }
        }
        for (const s of roadmap.looseSteps.filter((s) => s.included)) {
          await pathsApi.createStep({
            pathId: path.id,
            sectionId: null,
            name: s.name.trim() || "Step",
            url: s.url,
            notes: "",
          });
          addedCount += 1;
        }

        // Symlink: one sub-task under the target step linking to the new path.
        await pathsApi.createStep({
          pathId: targetStep.pathId,
          sectionId: targetStep.sectionId,
          parentStepId: targetStep.id,
          name: path.name,
          url: `path:${path.id}`,
          notes: roadmap.pathDescription.trim() || "Linked learning path",
        });

        await qc.invalidateQueries({ queryKey: pathKeys.path(targetStep.pathId) });
        await qc.invalidateQueries({ queryKey: pathKeys.paths() });
        finish();
        toast.success(
          `Created learning path "${path.name}" (${addedCount} step${addedCount === 1 ? "" : "s"}) and linked it under ${targetStep.name}`,
        );
        return;
      }

      if (targetSection) {
        // Same "symlink" approach as targetStep, but the linking step sits directly in the
        // section instead of nested under a specific step.
        const path = await pathsApi.create({
          name: roadmap.pathName.trim() || "Imported Roadmap",
          description: roadmap.pathDescription.trim(),
          sourceUrl,
        });

        let addedCount = 0;
        for (const section of roadmap.sections) {
          const included = section.steps.filter((s) => s.included);
          if (included.length === 0) continue;
          const createdSection = await pathsApi.createSection({
            pathId: path.id,
            name: section.name.trim() || "Section",
          });
          for (const s of included) {
            await pathsApi.createStep({
              pathId: path.id,
              sectionId: createdSection.id,
              name: s.name.trim() || "Step",
              url: s.url,
              notes: "",
            });
            addedCount += 1;
          }
        }
        for (const s of roadmap.looseSteps.filter((s) => s.included)) {
          await pathsApi.createStep({
            pathId: path.id,
            sectionId: null,
            name: s.name.trim() || "Step",
            url: s.url,
            notes: "",
          });
          addedCount += 1;
        }

        await pathsApi.createStep({
          pathId: targetSection.pathId,
          sectionId: targetSection.id,
          name: path.name,
          url: `path:${path.id}`,
          notes: roadmap.pathDescription.trim() || "Linked learning path",
        });

        await qc.invalidateQueries({ queryKey: pathKeys.path(targetSection.pathId) });
        await qc.invalidateQueries({ queryKey: pathKeys.paths() });
        finish();
        toast.success(
          `Created learning path "${path.name}" (${addedCount} step${addedCount === 1 ? "" : "s"}) and linked it under ${targetSection.name}`,
        );
        return;
      }

      if (targetChapter) {
        // Chapters can't nest, so the roadmap's own sections are flattened into lessons
        // directly under this chapter (same idea as targetCourse's loose-step handling).
        const topicId = targetChapter.topicId;
        const includedSteps = [
          ...roadmap.sections.flatMap((s) => s.steps),
          ...roadmap.looseSteps,
        ].filter((s) => s.included);

        let addedCount = 0;
        for (const s of includedSteps) {
          await coursesApi.createLesson({
            topicId,
            chapterId: targetChapter.id,
            courseId: targetChapter.courseId,
            name: s.name.trim() || "Lesson",
            type: "link",
            content: s.url || "",
            notes: "",
            tags: [],
          });
          addedCount += 1;
        }

        await qc.invalidateQueries({ queryKey: queryKeys.topics() });
        await qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
        finish();
        toast.success(
          `Added ${addedCount} lesson${addedCount === 1 ? "" : "s"} to ${targetChapter.name}`,
        );
        return;
      }

      const path = await pathsApi.create({
        name: roadmap.pathName.trim() || "Imported Roadmap",
        description: roadmap.pathDescription.trim(),
        sourceUrl,
        topicIds: tagTopicIds,
      });

      let addedCount = 0;

      for (const section of roadmap.sections) {
        const included = section.steps.filter((s) => s.included);
        if (included.length === 0) continue;
        const createdSection = await pathsApi.createSection({
          pathId: path.id,
          name: section.name.trim() || "Section",
        });
        for (const s of included) {
          await pathsApi.createStep({
            pathId: path.id,
            sectionId: createdSection.id,
            name: s.name.trim() || "Step",
            url: s.url,
            notes: "",
          });
          addedCount += 1;
        }
      }

      for (const s of roadmap.looseSteps.filter((s) => s.included)) {
        await pathsApi.createStep({
          pathId: path.id,
          sectionId: null,
          name: s.name.trim() || "Step",
          url: s.url,
          notes: "",
        });
        addedCount += 1;
      }

      await qc.invalidateQueries({ queryKey: pathKeys.paths() });
      finish();
      void navigate({ to: "/path/$pathId", params: { pathId: path.id } });
      toast.success(`Imported roadmap with ${addedCount} step${addedCount === 1 ? "" : "s"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to import roadmap");
    } finally {
      setCreating(false);
    }
  }

  if (step === "preview" && roadmap) {
    const totalIncluded =
      roadmap.looseSteps.filter((s) => s.included).length +
      roadmap.sections.reduce((sum, sec) => sum + sec.steps.filter((s) => s.included).length, 0);

    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent size="large">
          <DialogHeader>
            <DialogTitle variant="large-strong">Review Roadmap</DialogTitle>
            <DialogDescription>
              {targetCourse
                ? `Uncheck anything you don't want, then add it to "${targetCourse.name}". Sections become chapters and steps become link lessons.`
                : targetStep
                  ? `Uncheck anything you don't want. A new learning path is created with these sections and steps, then linked under "${targetStep.name}" as a single sub-task.`
                  : targetSection
                    ? `Uncheck anything you don't want. A new learning path is created with these sections and steps, then linked under "${targetSection.name}" as a step.`
                    : targetChapter
                      ? `Uncheck anything you don't want, then add it to "${targetChapter.name}". Steps become link lessons (sections are flattened).`
                      : "Uncheck anything you don't want, then create the learning path."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <BackgroundHint busy={extracting || creating} />
            {targetCourse ? (
              <FieldSet>
                <Field
                  label="Course"
                  description="The roadmap is imported as chapters and link lessons under this course."
                  orientation="vertical"
                >
                  <Input value={targetCourse.name} disabled />
                </Field>
              </FieldSet>
            ) : targetChapter ? (
              <FieldSet>
                <Field
                  label="Chapter"
                  description="The roadmap's steps are imported as link lessons directly under this chapter."
                  orientation="vertical"
                >
                  <Input value={targetChapter.name} disabled />
                </Field>
              </FieldSet>
            ) : targetStep || targetSection ? (
              <FieldSet>
                <Field
                  label={targetStep ? "Step" : "Section"}
                  description={
                    targetStep
                      ? "A new learning path is created and linked under this step as a single sub-task."
                      : "A new learning path is created and linked under this section as a step."
                  }
                  orientation="vertical"
                >
                  <Input value={(targetStep ?? targetSection)!.name} disabled />
                </Field>
                <Field label="Path name" orientation="vertical">
                  <Input
                    value={roadmap.pathName}
                    onChange={(e) =>
                      setRoadmap((prev) => (prev ? { ...prev, pathName: e.target.value } : prev))
                    }
                  />
                </Field>
                <Field label="Path description" orientation="vertical">
                  <Textarea
                    value={roadmap.pathDescription}
                    onChange={(e) =>
                      setRoadmap((prev) =>
                        prev ? { ...prev, pathDescription: e.target.value } : prev,
                      )
                    }
                    rows={2}
                  />
                </Field>
              </FieldSet>
            ) : (
              <FieldSet>
                {duplicatePath && (
                  <Callout color="orange">
                    A learning path named “{duplicatePath.name}” already exists. Rename it below to
                    avoid creating a duplicate.
                  </Callout>
                )}
                <Field label="Name" orientation="vertical">
                  <Input
                    value={roadmap.pathName}
                    onChange={(e) =>
                      setRoadmap((prev) => (prev ? { ...prev, pathName: e.target.value } : prev))
                    }
                  />
                </Field>
                <Field label="Description" orientation="vertical">
                  <Textarea
                    value={roadmap.pathDescription}
                    onChange={(e) =>
                      setRoadmap((prev) =>
                        prev ? { ...prev, pathDescription: e.target.value } : prev,
                      )
                    }
                    rows={2}
                  />
                </Field>
                <TopicsField value={tagTopicIds} onChange={setTagTopicIds} />
              </FieldSet>
            )}

            <div className="flex flex-col gap-2 mt-3">
              {roadmap.sections.map((section) => (
                <CollapsibleRoot key={section.key} defaultOpen>
                  <CollapsibleTrigger className="flex items-center gap-2 w-full py-1">
                    <CollapsibleChevron className="size-4 text-secondary" />
                    <Text variant="strong" className="flex-1 min-w-0 text-left" truncate>
                      {section.name}
                    </Text>
                    <Text variant="small" color="tertiary" className="tabular-nums shrink-0">
                      {section.steps.filter((s) => s.included).length}/{section.steps.length}
                    </Text>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="flex flex-col gap-1 pl-6 py-1">
                      {section.steps.map((s) => (
                        <Label key={s.key} className="flex items-center gap-2 min-w-0">
                          <Checkbox
                            checked={s.included}
                            onCheckedChange={(checked) =>
                              toggleStep(section.key, s.key, checked === true)
                            }
                          />
                          <Text className="truncate min-w-0">{s.name}</Text>
                        </Label>
                      ))}
                    </div>
                  </CollapsibleContent>
                </CollapsibleRoot>
              ))}

              {roadmap.looseSteps.length > 0 && (
                <div className="flex flex-col gap-1 py-1">
                  {roadmap.sections.length > 0 && (
                    <Text variant="strong" className="py-1">
                      Other steps
                    </Text>
                  )}
                  {roadmap.looseSteps.map((s) => (
                    <Label key={s.key} className="flex items-center gap-2 min-w-0 pl-6">
                      <Checkbox
                        checked={s.included}
                        onCheckedChange={(checked) => toggleStep("loose", s.key, checked === true)}
                      />
                      <Text className="truncate min-w-0">{s.name}</Text>
                    </Label>
                  ))}
                </div>
              )}
            </div>
          </DialogBody>
          <DialogFooter className="justify-between">
            <Button variant="filled" onClick={() => setStep("input")} disabled={creating}>
              Back
            </Button>
            <div className="flex flex-row gap-2">
              <DialogClose asChild>
                <Button variant="filled" disabled={creating}>
                  Cancel
                </Button>
              </DialogClose>
              <Button
                variant="accent"
                onClick={handleCreate}
                disabled={totalIncluded === 0 || creating}
              >
                {creating
                  ? targetCourse || targetStep || targetSection || targetChapter
                    ? "Adding…"
                    : "Creating…"
                  : targetCourse || targetStep || targetSection || targetChapter
                    ? "Add"
                    : "Create"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const pdfName = pdfPath ? pdfPath.split("/").pop() : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="large">
        <DialogHeader>
          <DialogTitle variant="large-strong">
            {targetCourse
              ? `Import Roadmap into "${targetCourse.name}"`
              : targetChapter
                ? `Import Roadmap into "${targetChapter.name}"`
                : targetStep
                  ? `Import Roadmap under "${targetStep.name}"`
                  : targetSection
                    ? `Import Roadmap under "${targetSection.name}"`
                    : "Import Roadmap"}
          </DialogTitle>
          <DialogDescription>
            {extracting
              ? "Extracting the roadmap — this can take a little while…"
              : targetCourse
                ? "Paste a roadmap outline, a roadmap page URL, or import a PDF — AI will extract sections and steps to add as chapters and lessons to this course."
                : targetChapter
                  ? "Paste a roadmap outline, a roadmap page URL, or import a PDF — AI will extract steps to add as link lessons to this chapter."
                  : targetStep
                    ? "Paste a roadmap outline, a roadmap page URL, or import a PDF — AI will extract sections and steps into a new learning path linked under this step."
                    : targetSection
                      ? "Paste a roadmap outline, a roadmap page URL, or import a PDF — AI will extract sections and steps into a new learning path linked under this section."
                      : "Paste a roadmap outline, a roadmap page URL, or import a PDF — AI will extract sections and steps."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <BackgroundHint busy={extracting || creating} />
          {hasApiKey === false && (
            <Callout color="orange" className="mb-3">
              Add an AI agent key in Settings before importing.
            </Callout>
          )}
          <FieldSet>
            <Field label="Source" orientation="vertical">
              <RadioGroup
                value={source}
                onValueChange={(v) => setSource(v as "text" | "url" | "pdf")}
                orientation="horizontal"
                disabled={extracting}
              >
                <Label>
                  <RadioGroupItem value="text" />
                  Paste text
                </Label>
                <Label>
                  <RadioGroupItem value="url" />
                  Roadmap URL
                </Label>
                <Label>
                  <RadioGroupItem value="pdf" />
                  PDF
                </Label>
              </RadioGroup>
            </Field>
            {source === "pdf" ? (
              <Field label="PDF file" orientation="vertical">
                <div className="flex flex-col gap-2">
                  <Button variant="muted" onClick={handlePickPdf} disabled={extracting}>
                    {pdfPath ? "Choose a different PDF" : "Choose PDF"}
                  </Button>
                  {pdfName && (
                    <div className="flex items-center gap-2 bg-well rounded-control px-2 py-1.5">
                      <Text className="truncate min-w-0 flex-1" variant="small">
                        {pdfName}
                      </Text>
                    </div>
                  )}
                  <Text color="tertiary" variant="small">
                    The PDF's text is extracted and sent to AI. Works best with text-based PDFs.
                  </Text>
                </div>
              </Field>
            ) : (
              <Field label={source === "url" ? "URL" : "Roadmap outline"} orientation="vertical">
                {source === "url" ? (
                  <div className="flex flex-col gap-2">
                    <Input
                      type="url"
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      placeholder="https://…"
                      autoFocus
                      disabled={extracting}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <Text variant="small" color="tertiary">
                        Lessons only shown to members? Sign in to the site first.
                      </Text>
                      <Button
                        variant="filled"
                        size="small"
                        disabled={
                          !/^https?:\/\/\S+\.\S+/i.test(value.trim()) || signingIn || extracting
                        }
                        onClick={() => void handleSignIn()}
                      >
                        {signingIn ? "Waiting for Sign-in Window…" : "Sign In to Site"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Textarea
                    disabled={extracting}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Paste a roadmap, list of topics, or stages of things to learn…"
                    rows={10}
                    autoFocus
                  />
                )}
              </Field>
            )}
          </FieldSet>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="filled" disabled={extracting}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            variant="accent"
            onClick={handleExtract}
            disabled={
              (source === "pdf" ? !pdfPath : !value.trim()) || hasApiKey === false || extracting
            }
          >
            {extracting ? "Extracting…" : "Extract"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
