import React from "react";
import {
  ScrollArea,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  Button,
  Text,
  TabsRoot,
  Tabs,
  TabsTrigger,
  Textarea,
} from "@glaze/core/components";
import { XIcon, NotebookPenIcon, AlignLeftIcon, Wand2Icon } from "lucide-react";
import { useLesson, useUpdateLesson } from "../lib/use-courses";
import { renderMarkdown, buildBrowserDocument } from "../lib/markdown";
import { coursesApi } from "../lib/courses-api";
import { aiImportApi } from "../lib/ai-import-api";
import { toast } from "@glaze/core/components";
import { useAutoSave, SaveStatus } from "../lib/use-auto-save";
import { useAutoFormatMarkdown } from "../lib/use-auto-format-markdown";

interface LessonNotesPaneProps {
  lessonId: string;
  topicId: string;
  onClose: () => void;
}

export function LessonNotesPane({ lessonId, topicId, onClose }: LessonNotesPaneProps) {
  const [mode, setMode] = React.useState<"preview" | "edit">("edit");
  const [draftNotes, setDraftNotes] = React.useState("");
  const [openingBrowser, setOpeningBrowser] = React.useState(false);
  const [formatting, setFormatting] = React.useState(false);
  const [autoFormat, setAutoFormat] = useAutoFormatMarkdown();
  const { data: lesson, isLoading } = useLesson(lessonId);
  const updateLesson = useUpdateLesson(topicId);

  // Seed the draft once per lesson — when the lesson first loads for this
  // lessonId. We intentionally do NOT resync on every lesson.notes change: an
  // autosave invalidates the query and refetches, which would overwrite an
  // in-flight edit (text the user typed during the save) and jump the textarea
  // cursor to the end. The autosave hook manages its own baseline resync.
  const initializedForLessonIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (lesson && initializedForLessonIdRef.current !== lessonId) {
      initializedForLessonIdRef.current = lessonId;
      setDraftNotes(lesson.notes ?? "");
    }
  }, [lessonId, lesson]);

  const renderedHtml = React.useMemo(() => {
    if (!lesson || !lesson.notes) return "";
    return renderMarkdown(lesson.notes);
  }, [lesson]);

  async function handleSaveNotes(value: string) {
    if (!lesson) return;
    let notesToSave = value;
    if (autoFormat && value.trim()) {
      try {
        notesToSave = await aiImportApi.formatContent(value);
        setDraftNotes(notesToSave);
      } catch (err) {
        console.error("[aiImport:formatContent] auto-format on save failed", err);
      }
    }
    await updateLesson.mutateAsync({
      id: lesson.id,
      name: lesson.name,
      type: lesson.type,
      content: lesson.content,
      notes: notesToSave,
      tags: lesson.tags,
    });
  }

  const autoSave = useAutoSave({
    value: draftNotes,
    savedValue: lesson?.notes ?? "",
    save: handleSaveNotes,
    enabled: mode === "edit",
  });

  async function handleOpenInBrowser() {
    if (!lesson) return;
    setOpeningBrowser(true);
    try {
      const doc = buildBrowserDocument(`${lesson.name} — Notes`, renderedHtml);
      await coursesApi.openInBrowser(doc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open in browser";
      console.error("[courses:openInBrowser] error", err);
      toast.error(msg);
    } finally {
      setOpeningBrowser(false);
    }
  }

  async function handleFormat() {
    if (!lesson) return;
    const content = draftNotes || lesson.notes || "";
    if (!content.trim()) return;
    setFormatting(true);
    try {
      const formatted = await aiImportApi.formatContent(content);
      setDraftNotes(formatted);
      toast.success("Formatted — saved automatically");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to format notes";
      console.error("[aiImport:formatContent] error", err);
      toast.error(msg);
    } finally {
      setFormatting(false);
    }
  }

  if (isLoading || !lesson) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-13 shrink-0 flex items-center px-4">
          <div className="flex-1 h-5 w-40 rounded-control bg-well animate-pulse" />
        </div>
      </div>
    );
  }

  const dirty = autoSave.dirty;

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <ToolbarTitle>
              <div className="flex items-center gap-2">
                <NotebookPenIcon className="size-4 text-tertiary" />
                <span>Notes</span>
                <Text variant="small" color="tertiary" className="font-normal">
                  · {lesson.name}
                </Text>
              </div>
            </ToolbarTitle>
          </ToolbarContent>
          <ToolbarActions>
            <TabsRoot value={mode} onValueChange={(v) => setMode(v as "preview" | "edit")}>
              <Tabs variant="glass" size="small">
                <TabsTrigger value="edit">Write</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
              </Tabs>
            </TabsRoot>
            {mode === "preview" && lesson.notes && (
              <Button
                variant="glass"
                size="large"
                onClick={handleOpenInBrowser}
                disabled={openingBrowser}
                aria-label="Open notes in browser"
              >
                Open in Browser
              </Button>
            )}
            {mode === "edit" && (
              <>
                <Button
                  variant="glass"
                  size="large"
                  onClick={handleFormat}
                  disabled={formatting}
                  aria-label="Format markdown"
                >
                  <AlignLeftIcon className="size-4.5" />
                  {formatting ? "Formatting…" : "Format"}
                </Button>
                <Button
                  variant={autoFormat ? "accent" : "glass"}
                  size="large"
                  iconOnly
                  onClick={() => setAutoFormat((v) => !v)}
                  aria-label="Auto-format markdown"
                  aria-pressed={autoFormat}
                  title={autoFormat ? "Auto-format on save: ON" : "Auto-format on save: OFF"}
                >
                  <Wand2Icon className="size-4.5" />
                </Button>
                <SaveStatus dirty={dirty} saving={autoSave.saving} />
              </>
            )}
            <Button
              variant="glass"
              size="large"
              iconOnly
              aria-label="Close notes"
              onClick={onClose}
            >
              <XIcon className="size-4.5" />
            </Button>
          </ToolbarActions>
        </Toolbar>
      }
    >
      <div className="px-5 py-4">
        {mode === "edit" ? (
          <Textarea
            value={draftNotes}
            onChange={(e) => setDraftNotes(e.target.value)}
            placeholder="Notes for this lesson — markdown supported. Focus points, resources, reminders…"
            className="min-h-[420px] max-h-none"
            autoFocus
          />
        ) : lesson.notes ? (
          <div className="prose-content" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        ) : (
          <Text variant="regular" color="tertiary">
            No notes yet. Switch to Write to add some.
          </Text>
        )}
      </div>
    </ScrollArea>
  );
}
