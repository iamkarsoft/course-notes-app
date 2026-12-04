import React from "react";
import { X } from "lucide-react";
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
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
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
  Separator,
  Button,
  toast,
} from "@glaze/core/components";
import { coursesApi, type TopicWithCounts } from "../lib/courses-api";
import { queryKeys, useTopics } from "../lib/use-courses";
import { aiImportApi, type ExtractedPlan, type ExtractedLesson } from "../lib/ai-import-api";
import { aiSettingsApi } from "../lib/ai-settings-api";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

const MAX_IMAGES = 6;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

interface PickedImage {
  name: string;
  dataUrl: string;
}

function readFileAsDataUrl(file: File): Promise<PickedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, dataUrl: reader.result as string });
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function dataUrlToImagePayload(dataUrl: string): { data: string; mimeType: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error("Invalid image data");
  return { mimeType: match[1], data: match[2] };
}

interface ImportPlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When set, the dialog adds chapters/lessons to this existing topic instead of creating a new one. */
  targetTopic?: { id: string; name: string } | null;
  /** When set, the dialog imports chapters/lessons under this specific course (within targetTopic's topic),
   *  preserving the extracted chapter structure, instead of creating a new topic or grouping under one chapter. */
  targetCourse?: { id: string; name: string; topicId: string } | null;
}

interface EditableLesson extends ExtractedLesson {
  key: string;
  included: boolean;
}

interface EditableChapter {
  key: string;
  name: string;
  lessons: EditableLesson[];
}

interface EditablePlan {
  topicName: string;
  topicDescription: string;
  chapters: EditableChapter[];
  looseLessons: EditableLesson[];
}

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `plan-${keyCounter}`;
}

function toEditableLesson(lesson: ExtractedLesson): EditableLesson {
  return { ...lesson, key: nextKey(), included: true };
}

function toEditablePlan(plan: ExtractedPlan): EditablePlan {
  return {
    topicName: plan.topicName,
    topicDescription: plan.topicDescription,
    chapters: plan.chapters.map((chapter) => ({
      key: nextKey(),
      name: chapter.name,
      lessons: chapter.lessons.map(toEditableLesson),
    })),
    looseLessons: plan.looseLessons.map(toEditableLesson),
  };
}

export function ImportPlanDialog({
  open,
  onOpenChange,
  targetTopic,
  targetCourse,
}: ImportPlanDialogProps) {
  const [step, setStep] = React.useState<"input" | "preview">("input");
  const [source, setSource] = React.useState<"text" | "url" | "images">("url");
  const [value, setValue] = React.useState("");
  const [images, setImages] = React.useState<PickedImage[]>([]);
  const [hasApiKey, setHasApiKey] = React.useState<boolean | null>(null);
  const [plan, setPlan] = React.useState<EditablePlan | null>(null);
  // When set, a topic with the extracted name already exists — surfaced as a warning
  // in the preview step so the user can rename or import into the existing one instead.
  const [duplicateTopic, setDuplicateTopic] = React.useState<TopicWithCounts | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const task = useBackgroundTask();
  // Destination for a global import: a brand-new topic, or an existing one.
  // When `targetTopic` is provided (per-topic entry) the destination is fixed.
  const [destination, setDestination] = React.useState<"new" | "existing">("new");
  const [existingTopicId, setExistingTopicId] = React.useState("");
  // Title of the chapter the import is grouped under when adding to an existing topic.
  const [sectionTitle, setSectionTitle] = React.useState("");
  const topicsQuery = useTopics();
  const topics = topicsQuery.data ?? [];
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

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
    setImages([]);
    setPlan(null);
    setDuplicateTopic(null);
    setDestination("new");
    setExistingTopicId("");
    setSectionTitle("");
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

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      toast.error(`You can attach up to ${MAX_IMAGES} screenshots.`);
      return;
    }
    const oversized = incoming.filter((f) => f.size > MAX_IMAGE_BYTES);
    const accepted = incoming.filter((f) => f.size <= MAX_IMAGE_BYTES).slice(0, room);
    if (oversized.length > 0) {
      toast.error(
        `Skipped ${oversized.length} screenshot${oversized.length > 1 ? "s" : ""} over 8MB.`,
      );
    }
    const read = await Promise.all(accepted.map(readFileAsDataUrl));
    setImages((prev) => [...prev, ...read]);
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  function handleExtract() {
    return task.track(runExtract);
  }

  async function runExtract() {
    setExtracting(true);
    try {
      const extracted =
        source === "images"
          ? await aiImportApi.extractFromImages(
              images.map((img) => dataUrlToImagePayload(img.dataUrl)),
            )
          : await aiImportApi.extract(source, value.trim());
      setPlan(toEditablePlan(extracted));
      // Default the chapter title (existing-topic import) to the extracted name.
      setSectionTitle(extracted.topicName);
      // Check whether a topic with the same name already exists (case-insensitive, trimmed)
      // so the preview step can warn the user before they create a duplicate.
      const match = topics.find(
        (t) => t.name.trim().toLowerCase() === extracted.topicName.trim().toLowerCase(),
      );
      setDuplicateTopic(match ?? null);
      setStep("preview");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to extract learning plan");
    } finally {
      setExtracting(false);
    }
  }

  function updateLesson(scope: "loose" | string, lessonKey: string, included: boolean) {
    setPlan((prev) => {
      if (!prev) return prev;
      if (scope === "loose") {
        return {
          ...prev,
          looseLessons: prev.looseLessons.map((l) =>
            l.key === lessonKey ? { ...l, included } : l,
          ),
        };
      }
      return {
        ...prev,
        chapters: prev.chapters.map((ch) =>
          ch.key === scope
            ? {
                ...ch,
                lessons: ch.lessons.map((l) => (l.key === lessonKey ? { ...l, included } : l)),
              }
            : ch,
        ),
      };
    });
  }

  function handleCreate() {
    return task.track(runCreate);
  }

  async function runCreate() {
    if (!plan) return;
    const intoCourse = Boolean(targetCourse);
    const intoExisting = !intoCourse && (Boolean(targetTopic) || destination === "existing");
    if (intoExisting && !targetTopic && !existingTopicId) {
      toast.error("Choose a topic to import into.");
      return;
    }
    setCreating(true);
    try {
      const newTopicName = plan.topicName.trim() || "Imported Course";
      // Reuse an existing topic with the same name rather than creating a duplicate.
      const sameNameTopic = topics.find(
        (t) => t.name.trim().toLowerCase() === newTopicName.toLowerCase(),
      );
      const topicId = intoCourse
        ? targetCourse!.topicId
        : intoExisting
          ? targetTopic
            ? targetTopic.id
            : existingTopicId
          : sameNameTopic
            ? sameNameTopic.id
            : (
                await coursesApi.createTopic({
                  name: newTopicName,
                  description: plan.topicDescription.trim(),
                })
              ).id;

      let addedCount = 0;

      if (intoCourse) {
        // Import under a specific course: preserve the extracted chapter structure,
        // creating each chapter (and its lessons) scoped to that course.
        for (const chapter of plan.chapters) {
          const included = chapter.lessons.filter((l) => l.included);
          if (included.length === 0) continue;
          const createdChapter = await coursesApi.createChapter({
            topicId,
            courseId: targetCourse!.id,
            name: chapter.name.trim() || "Chapter",
          });
          for (const lesson of included) {
            await coursesApi.createLesson({
              topicId,
              chapterId: createdChapter.id,
              courseId: targetCourse!.id,
              name: lesson.name.trim() || "Lesson",
              type: lesson.type,
              content: lesson.content,
              notes: "",
              tags: lesson.tags,
            });
            addedCount += 1;
          }
        }

        for (const lesson of plan.looseLessons.filter((l) => l.included)) {
          await coursesApi.createLesson({
            topicId,
            chapterId: null,
            courseId: targetCourse!.id,
            name: lesson.name.trim() || "Lesson",
            type: lesson.type,
            content: lesson.content,
            notes: "",
            tags: lesson.tags,
          });
          addedCount += 1;
        }
      } else if (intoExisting) {
        // Group the whole import under one new chapter named by the Title.
        const includedLessons = [
          ...plan.chapters.flatMap((ch) => ch.lessons.filter((l) => l.included)),
          ...plan.looseLessons.filter((l) => l.included),
        ];
        if (includedLessons.length > 0) {
          const chapter = await coursesApi.createChapter({
            topicId,
            name: sectionTitle.trim() || plan.topicName.trim() || "Imported Course",
          });
          for (const lesson of includedLessons) {
            await coursesApi.createLesson({
              topicId,
              chapterId: chapter.id,
              name: lesson.name.trim() || "Lesson",
              type: lesson.type,
              content: lesson.content,
              notes: "",
              tags: lesson.tags,
            });
            addedCount += 1;
          }
        }
      } else {
        // New topic: preserve the extracted chapter structure.
        for (const chapter of plan.chapters) {
          const included = chapter.lessons.filter((l) => l.included);
          if (included.length === 0) continue;
          const createdChapter = await coursesApi.createChapter({
            topicId,
            name: chapter.name.trim() || "Chapter",
          });
          for (const lesson of included) {
            await coursesApi.createLesson({
              topicId,
              chapterId: createdChapter.id,
              name: lesson.name.trim() || "Lesson",
              type: lesson.type,
              content: lesson.content,
              notes: "",
              tags: lesson.tags,
            });
            addedCount += 1;
          }
        }

        for (const lesson of plan.looseLessons.filter((l) => l.included)) {
          await coursesApi.createLesson({
            topicId,
            chapterId: null,
            name: lesson.name.trim() || "Lesson",
            type: lesson.type,
            content: lesson.content,
            notes: "",
            tags: lesson.tags,
          });
          addedCount += 1;
        }
      }

      await qc.invalidateQueries({ queryKey: queryKeys.topics() });
      if (intoCourse) {
        await qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
        finish();
        toast.success(
          `Added ${addedCount} lesson${addedCount === 1 ? "" : "s"} to ${targetCourse!.name}`,
        );
      } else if (intoExisting) {
        await qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
        const topicName =
          targetTopic?.name ?? topics.find((t) => t.id === topicId)?.name ?? "topic";
        finish();
        // Per-topic entry stays put; a global "existing topic" import jumps to that topic.
        if (!targetTopic) void navigate({ to: "/topic/$topicId", params: { topicId } });
        toast.success(`Added ${addedCount} lesson${addedCount === 1 ? "" : "s"} to ${topicName}`);
      } else {
        finish();
        void navigate({ to: "/topic/$topicId", params: { topicId } });
        toast.success("Learning plan imported");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to import learning plan");
    } finally {
      setCreating(false);
    }
  }

  if (step === "preview" && plan) {
    const totalIncluded =
      plan.looseLessons.filter((l) => l.included).length +
      plan.chapters.reduce((sum, ch) => sum + ch.lessons.filter((l) => l.included).length, 0);
    const intoCourse = Boolean(targetCourse);
    const intoExisting = !intoCourse && (Boolean(targetTopic) || destination === "existing");

    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent size="large">
          <DialogHeader>
            <DialogTitle variant="large-strong">Review Import</DialogTitle>
            <DialogDescription>
              {intoCourse
                ? `Uncheck anything you don't want to add, then add it to "${targetCourse!.name}".`
                : intoExisting
                  ? `Uncheck anything you don't want to add, then add it${targetTopic ? ` to "${targetTopic.name}"` : " to the selected topic"}.`
                  : "Uncheck anything you don't want to add, then create the topic."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <BackgroundHint busy={extracting || creating} />
            {intoCourse ? (
              <FieldSet>
                <Field
                  label="Course"
                  description={`Chapters and lessons are added under "${targetCourse!.name}", preserving the extracted structure.`}
                  orientation="vertical"
                >
                  <Input value={targetCourse!.name} disabled />
                </Field>
              </FieldSet>
            ) : targetTopic ? (
              <FieldSet>
                <Field
                  label="Title"
                  description={`Added as a chapter in "${targetTopic.name}".`}
                  orientation="vertical"
                >
                  <Input
                    value={sectionTitle}
                    onChange={(e) => setSectionTitle(e.target.value)}
                    placeholder={plan.topicName}
                  />
                </Field>
              </FieldSet>
            ) : (
              <FieldSet>
                <Field label="Add to" orientation="vertical">
                  <RadioGroup
                    value={destination}
                    onValueChange={(v) => setDestination(v as "new" | "existing")}
                    orientation="horizontal"
                  >
                    <Label>
                      <RadioGroupItem value="new" />
                      New topic
                    </Label>
                    <Label>
                      <RadioGroupItem value="existing" />
                      Existing topic
                    </Label>
                  </RadioGroup>
                </Field>
                {destination === "new" ? (
                  <>
                    {duplicateTopic && (
                      <Callout color="orange">
                        A topic named “{duplicateTopic.name}” already exists. Rename it below, or
                        add to the existing topic instead.
                      </Callout>
                    )}
                    <Field label="Topic Name" orientation="vertical">
                      <Input
                        value={plan.topicName}
                        onChange={(e) => setPlan({ ...plan, topicName: e.target.value })}
                      />
                    </Field>
                    <Field label="Description" orientation="vertical">
                      <Textarea
                        value={plan.topicDescription}
                        onChange={(e) => setPlan({ ...plan, topicDescription: e.target.value })}
                        rows={2}
                      />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field label="Topic" orientation="vertical">
                      <Select value={existingTopicId} onValueChange={setExistingTopicId}>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={topics.length ? "Choose a topic…" : "No topics yet"}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {topics.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      label="Title"
                      description="Added as a chapter under the selected topic."
                      orientation="vertical"
                    >
                      <Input
                        value={sectionTitle}
                        onChange={(e) => setSectionTitle(e.target.value)}
                        placeholder={plan.topicName}
                      />
                    </Field>
                  </>
                )}
              </FieldSet>
            )}

            <Separator className="my-3" />

            <div className="flex flex-col gap-3 max-h-[40vh] overflow-y-auto">
              {plan.chapters.map((chapter) => (
                <CollapsibleRoot key={chapter.key} defaultOpen>
                  <CollapsibleTrigger className="w-full justify-between">
                    <span className="flex items-center gap-2 min-w-0">
                      <CollapsibleChevron />
                      <Text variant="strong" className="truncate">
                        {chapter.name}
                      </Text>
                    </span>
                    <Text color="tertiary" variant="small">
                      {chapter.lessons.filter((l) => l.included).length}/{chapter.lessons.length}
                    </Text>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="pt-1 pl-5 flex flex-col gap-1.5">
                      {chapter.lessons.map((lesson) => (
                        <Label key={lesson.key} className="min-w-0">
                          <Checkbox
                            checked={lesson.included}
                            onCheckedChange={(checked) =>
                              updateLesson(chapter.key, lesson.key, checked === true)
                            }
                          />
                          <Text className="truncate min-w-0">{lesson.name}</Text>
                        </Label>
                      ))}
                    </div>
                  </CollapsibleContent>
                </CollapsibleRoot>
              ))}

              {plan.looseLessons.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {plan.chapters.length > 0 && <Text variant="strong">Other lessons</Text>}
                  {plan.looseLessons.map((lesson) => (
                    <Label key={lesson.key} className="min-w-0">
                      <Checkbox
                        checked={lesson.included}
                        onCheckedChange={(checked) =>
                          updateLesson("loose", lesson.key, checked === true)
                        }
                      />
                      <Text className="truncate min-w-0">{lesson.name}</Text>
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
                disabled={
                  totalIncluded === 0 ||
                  creating ||
                  (!intoCourse && intoExisting && !targetTopic && !existingTopicId)
                }
              >
                {intoCourse || intoExisting
                  ? creating
                    ? "Adding…"
                    : "Add"
                  : creating
                    ? "Creating…"
                    : "Create"}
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
          <DialogTitle variant="large-strong">
            {targetCourse
              ? `Import into "${targetCourse.name}"`
              : targetTopic
                ? `Import into "${targetTopic.name}"`
                : "Import Learning Plan"}
          </DialogTitle>
          <DialogDescription>
            {extracting
              ? "Extracting the learning plan — this can take a little while…"
              : targetCourse
                ? "Paste a course outline, a course page URL, or upload screenshots — AI will extract chapters and lessons to add to this course."
                : targetTopic
                  ? "Paste a course outline, a course page URL, or upload screenshots — AI will extract chapters and lessons to add to this topic."
                  : "Paste a course outline, a course page URL, or upload screenshots — AI will extract topics, chapters, and lessons."}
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
                onValueChange={(v) => setSource(v as "text" | "url" | "images")}
                orientation="horizontal"
                disabled={extracting}
              >
                <Label>
                  <RadioGroupItem value="text" />
                  Paste text
                </Label>
                <Label>
                  <RadioGroupItem value="url" />
                  Course URL
                </Label>
                <Label>
                  <RadioGroupItem value="images" />
                  Screenshots
                </Label>
              </RadioGroup>
            </Field>
            {source === "images" ? (
              <Field label="Screenshots" orientation="vertical">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    void handleFilesSelected(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-col gap-2">
                  <Button
                    variant="muted"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={extracting || images.length >= MAX_IMAGES}
                  >
                    Choose Screenshots
                  </Button>
                  {images.length > 0 && (
                    <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                      {images.map((img, i) => (
                        <div
                          key={`${img.name}-${i}`}
                          className="flex items-center gap-2 bg-well rounded-control px-2 py-1"
                        >
                          <img
                            src={img.dataUrl}
                            alt=""
                            className="size-8 rounded-sm object-cover shrink-0"
                          />
                          <Text className="truncate min-w-0 flex-1" variant="small">
                            {img.name}
                          </Text>
                          <Button
                            iconOnly
                            variant="transparent"
                            size="small"
                            onClick={() => removeImage(i)}
                            disabled={extracting}
                          >
                            <X />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                  <Text color="tertiary" variant="small">
                    Up to {MAX_IMAGES} screenshots, 8MB each.
                  </Text>
                </div>
              </Field>
            ) : (
              <Field label={source === "url" ? "URL" : "Course outline"} orientation="vertical">
                {source === "url" ? (
                  <Input
                    type="url"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="https://…"
                    autoFocus
                    disabled={extracting}
                  />
                ) : (
                  <Textarea
                    disabled={extracting}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Paste a syllabus, table of contents, or module list…"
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
              (source === "images" ? images.length === 0 : !value.trim()) ||
              hasApiKey === false ||
              extracting
            }
          >
            {extracting ? "Extracting…" : "Extract"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
