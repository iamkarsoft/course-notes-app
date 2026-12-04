import React from "react";
import {
  ScrollArea,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  Button,
  Text,
  Badge,
  TabsRoot,
  Tabs,
  TabsTrigger,
  Textarea,
} from "@glaze/core/components";
import {
  XIcon,
  PencilIcon,
  ExternalLinkIcon,
  GlobeIcon,
  NotebookPenIcon,
  AlignLeftIcon,
  Wand2Icon,
} from "lucide-react";
import { useLesson, useUpdateLesson } from "../lib/use-courses";
import { renderMarkdown, buildBrowserDocument } from "../lib/markdown";
import { coursesApi } from "../lib/courses-api";
import { aiImportApi } from "../lib/ai-import-api";
import { toast } from "@glaze/core/components";
import { EditLessonDialog } from "./edit-lesson-dialog";
import { useAutoSave, SaveStatus } from "../lib/use-auto-save";
import { GenerateVideoButton } from "./video-explainer-dialog";
import { useAutoFormatMarkdown } from "../lib/use-auto-format-markdown";

interface LessonPaneProps {
  lessonId: string;
  topicId: string;
  onClose: () => void;
  onOpenNotes?: () => void;
  notesOpen?: boolean;
}

export function LessonPane({
  lessonId,
  topicId,
  onClose,
  onOpenNotes,
  notesOpen,
}: LessonPaneProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [openingBrowser, setOpeningBrowser] = React.useState(false);
  const [formatting, setFormatting] = React.useState(false);
  const [autoFormat, setAutoFormat] = useAutoFormatMarkdown();
  const [mode, setMode] = React.useState<"preview" | "edit">("preview");
  const [draftContent, setDraftContent] = React.useState("");
  const { data: lesson, isLoading } = useLesson(lessonId);
  const updateLesson = useUpdateLesson(topicId);

  React.useEffect(() => {
    setMode("preview");
  }, [lessonId]);

  // Seed the draft once per lesson — when the lesson first loads for this
  // lessonId. Covers the case where the user switches to Edit before the lesson
  // has arrived, so draftContent would otherwise stay "" and the autosave would
  // wipe the real content. We do NOT resync on every lesson.content change: an
  // autosave invalidates the query and refetches, which would overwrite an
  // in-flight edit and jump the textarea cursor to the end.
  const initializedForLessonIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (lesson && initializedForLessonIdRef.current !== lessonId) {
      initializedForLessonIdRef.current = lessonId;
      setDraftContent(lesson.content);
    }
  }, [lessonId, lesson]);

  const renderedHtml = React.useMemo(() => {
    if (!lesson || lesson.type !== "markdown") return "";
    return renderMarkdown(lesson.content);
  }, [lesson]);

  function handleModeChange(next: string) {
    if (next === "edit" && lesson) {
      setDraftContent(lesson.content);
    }
    setMode(next as "preview" | "edit");
  }

  async function handleSaveContent(value: string) {
    if (!lesson) return;
    let contentToSave = value;
    if (autoFormat && value.trim()) {
      try {
        contentToSave = await aiImportApi.formatContent(value);
        setDraftContent(contentToSave);
      } catch (err) {
        console.error("[aiImport:formatContent] auto-format on save failed", err);
      }
    }
    await updateLesson.mutateAsync({
      id: lesson.id,
      name: lesson.name,
      type: lesson.type,
      content: contentToSave,
      notes: lesson.notes,
      tags: lesson.tags,
    });
  }

  const autoSave = useAutoSave({
    value: draftContent,
    savedValue: lesson?.content ?? "",
    save: handleSaveContent,
    enabled: mode === "edit" && lesson?.type === "markdown",
  });

  async function handleOpenInBrowser() {
    if (!lesson) return;
    setOpeningBrowser(true);
    try {
      const doc = buildBrowserDocument(lesson.name, renderedHtml);
      await coursesApi.openInBrowser(doc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open in browser";
      console.error("[courses:openInBrowser] error", err);
      toast.error(msg);
    } finally {
      setOpeningBrowser(false);
    }
  }

  async function handleOpenLink() {
    if (!lesson) return;
    try {
      await window.glazeAPI.shell.openExternal(lesson.content);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open link";
      console.error("[courses:openExternal] error", err);
      toast.error(msg);
    }
  }

  async function handleFormat() {
    if (!lesson) return;
    const content = draftContent || lesson.content;
    if (!content.trim()) return;
    setFormatting(true);
    try {
      const formatted = await aiImportApi.formatContent(content);
      setDraftContent(formatted);
      toast.success("Formatted — saved automatically");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to format content";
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
        <div className="flex flex-col gap-3 px-4 py-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-4 rounded-control bg-well animate-pulse"
              style={{ width: `${70 + i * 5}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>{lesson.name}</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              {lesson.type === "markdown" && (
                <TabsRoot value={mode} onValueChange={handleModeChange}>
                  <Tabs variant="glass" size="small">
                    <TabsTrigger value="preview">Preview</TabsTrigger>
                    <TabsTrigger value="edit">Edit</TabsTrigger>
                  </Tabs>
                </TabsRoot>
              )}
              {lesson.type === "markdown" && mode === "preview" && (
                <>
                  <Button
                    variant="glass"
                    size="large"
                    onClick={handleOpenInBrowser}
                    disabled={openingBrowser}
                    aria-label="Open in browser"
                  >
                    <GlobeIcon className="size-4.5" />
                    Open in Browser
                  </Button>
                  {onOpenNotes && (
                    <Button
                      variant={notesOpen ? "accent" : "glass"}
                      size="large"
                      iconOnly
                      aria-label="Edit lesson notes"
                      onClick={onOpenNotes}
                    >
                      <NotebookPenIcon className="size-4.5" />
                    </Button>
                  )}
                  <Button
                    variant="glass"
                    size="large"
                    iconOnly
                    aria-label="Edit lesson details"
                    onClick={() => setEditOpen(true)}
                  >
                    <PencilIcon className="size-4.5" />
                  </Button>
                </>
              )}
              {lesson.type === "markdown" && mode === "edit" && (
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
                  <SaveStatus dirty={autoSave.dirty} saving={autoSave.saving} />
                </>
              )}
              {lesson.type === "link" && (
                <>
                  {onOpenNotes && (
                    <Button
                      variant={notesOpen ? "accent" : "glass"}
                      size="large"
                      iconOnly
                      aria-label="Edit lesson notes"
                      onClick={onOpenNotes}
                    >
                      <NotebookPenIcon className="size-4.5" />
                    </Button>
                  )}
                  <Button
                    variant="glass"
                    size="large"
                    iconOnly
                    aria-label="Edit lesson"
                    onClick={() => setEditOpen(true)}
                  >
                    <PencilIcon className="size-4.5" />
                  </Button>
                </>
              )}
              {mode === "preview" && (
                <GenerateVideoButton entityType="lesson" entityId={lesson.id} />
              )}
              <Button
                variant="glass"
                size="large"
                iconOnly
                aria-label="Close lesson"
                onClick={onClose}
              >
                <XIcon className="size-4.5" />
              </Button>
            </ToolbarActions>
          </Toolbar>
        }
      >
        <div className="px-5 py-4">
          {/* Tags */}
          {lesson.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-4">
              {lesson.tags.map((tag) => (
                <Badge key={tag} color="blue" size="small">
                  {tag}
                </Badge>
              ))}
            </div>
          )}

          {/* Link lesson */}
          {lesson.type === "link" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 p-4 rounded-card bg-well">
                <Text variant="small" color="secondary">
                  URL
                </Text>
                <Text variant="small-mono" color="secondary" className="break-all">
                  {lesson.content}
                </Text>
              </div>
              <Button variant="accent" size="large" onClick={handleOpenLink}>
                <ExternalLinkIcon className="size-4.5" />
                Open Link
              </Button>
            </div>
          )}

          {/* Markdown lesson */}
          {lesson.type === "markdown" && mode === "preview" && (
            <div className="prose-content" dangerouslySetInnerHTML={{ __html: renderedHtml }} />
          )}
          {lesson.type === "markdown" && mode === "edit" && (
            <Textarea
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder="Write markdown here…"
              className="min-h-[360px] max-h-none"
              autoFocus
            />
          )}
        </div>
      </ScrollArea>

      {editOpen && (
        <EditLessonDialog
          lesson={lesson}
          topicId={topicId}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
    </>
  );
}
