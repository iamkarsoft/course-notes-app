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
import {
  XIcon,
  NotebookPenIcon,
  SparklesIcon,
  ChevronLeftIcon,
  ChevronsLeftIcon,
  AlignLeftIcon,
  Wand2Icon,
  PanelRightIcon,
  Maximize2Icon,
} from "lucide-react";
import type { PathStep } from "../lib/paths-api";
import { useUpdateStep } from "../lib/use-paths";
import { renderMarkdown, buildBrowserDocument } from "../lib/markdown";
import { coursesApi } from "../lib/courses-api";
import { aiImportApi } from "../lib/ai-import-api";
import { toast } from "@glaze/core/components";
import { useAutoSave, SaveStatus } from "../lib/use-auto-save";
import { useAutoFormatMarkdown } from "../lib/use-auto-format-markdown";

interface StepNotesPaneProps {
  step: PathStep;
  pathId: string;
  onClose: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export function StepNotesPane({
  step,
  pathId,
  onClose,
  expanded,
  onToggleExpanded,
}: StepNotesPaneProps) {
  const [mode, setMode] = React.useState<"preview" | "edit">("edit");
  const [draftNotes, setDraftNotes] = React.useState(step.notes ?? "");
  const [openingBrowser, setOpeningBrowser] = React.useState(false);
  const [aiBusy, setAiBusy] = React.useState(false);
  const [formatting, setFormatting] = React.useState(false);
  const [autoFormat, setAutoFormat] = useAutoFormatMarkdown();
  const updateStep = useUpdateStep(pathId);

  // Seed the draft once per step — when the step first loads for this step.id.
  // We intentionally do NOT resync on every step.notes change: an autosave
  // invalidates the path query and refetches, which would overwrite an in-flight
  // edit (text the user typed during the save) and jump the textarea cursor to
  // the end. The autosave hook manages its own baseline resync via savedValue.
  const initializedForStepIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (initializedForStepIdRef.current !== step.id) {
      initializedForStepIdRef.current = step.id;
      setDraftNotes(step.notes ?? "");
    }
  }, [step.id, step.notes]);

  const renderedHtml = React.useMemo(() => {
    if (!step.notes) return "";
    return renderMarkdown(step.notes);
  }, [step.notes]);

  async function handleSaveNotes(value: string) {
    let notesToSave = value;
    if (autoFormat && value.trim()) {
      try {
        notesToSave = await aiImportApi.formatContent(value);
        setDraftNotes(notesToSave);
      } catch (err) {
        console.error("[aiImport:formatContent] auto-format on save failed", err);
      }
    }
    await updateStep.mutateAsync({
      id: step.id,
      name: step.name,
      url: step.url,
      notes: notesToSave,
    });
  }

  const autoSave = useAutoSave({
    value: draftNotes,
    savedValue: step.notes ?? "",
    save: handleSaveNotes,
    enabled: mode === "edit",
  });

  async function handleOpenInBrowser() {
    setOpeningBrowser(true);
    try {
      const doc = buildBrowserDocument(`${step.name} — Notes`, renderedHtml);
      await coursesApi.openInBrowser(doc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open in browser";
      console.error("[paths:openInBrowser] error", err);
      toast.error(msg);
    } finally {
      setOpeningBrowser(false);
    }
  }

  async function handleAiNotes() {
    setAiBusy(true);
    try {
      const result = await aiImportApi.rephraseStepNotes(
        step.name,
        step.url && step.url.trim() !== "" ? step.url : null,
        draftNotes,
      );
      setDraftNotes(result);
      setMode("edit");
      toast.success(
        draftNotes.trim() === ""
          ? "Generated notes with AI — saved automatically"
          : "Rephrased notes with AI — saved automatically",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to generate notes";
      console.error("[aiImport:rephraseStepNotes] error", err);
      toast.error(msg);
    } finally {
      setAiBusy(false);
    }
  }

  async function handleFormat() {
    const content = draftNotes;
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

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const ta = e.currentTarget;
    const { selectionStart, selectionEnd, value } = ta;
    const indent = "  ";
    const next = value.slice(0, selectionStart) + indent + value.slice(selectionEnd);
    setDraftNotes(next);
    requestAnimationFrame(() => {
      const pos = selectionStart + indent.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  const dirty = autoSave.dirty;

  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <Button
              variant="glass"
              size="large"
              iconOnly
              aria-label={expanded ? "Back to path" : "Collapse path list"}
              onClick={onToggleExpanded}
            >
              {expanded ? (
                <ChevronLeftIcon className="size-4.5" />
              ) : (
                <ChevronsLeftIcon className="size-4.5" />
              )}
            </Button>
            <ToolbarTitle>
              <div className="flex items-center gap-2">
                <NotebookPenIcon className="size-4 text-tertiary" />
                <span>Notes</span>
                <Text variant="small" color="tertiary" className="font-normal">
                  · {step.name}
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
            {mode === "preview" && step.notes && (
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
          <>
            <div className="mb-2 flex justify-end gap-2">
              <Button
                variant="glass"
                size="medium"
                onClick={onToggleExpanded}
                aria-label={expanded ? "Show notes in side panel" : "Show notes full width"}
              >
                {expanded ? (
                  <PanelRightIcon className="size-4" />
                ) : (
                  <Maximize2Icon className="size-4" />
                )}
                {expanded ? "Side Panel" : "Full Width"}
              </Button>
              <Button
                variant="glass"
                size="medium"
                onClick={handleAiNotes}
                disabled={aiBusy}
                aria-label={
                  draftNotes.trim() === "" ? "Generate notes with AI" : "Rephrase notes with AI"
                }
              >
                <SparklesIcon className="size-4" />
                {aiBusy
                  ? draftNotes.trim() === ""
                    ? "Generating…"
                    : "Rephrasing…"
                  : draftNotes.trim() === ""
                    ? "Generate with AI"
                    : "Rephrase with AI"}
              </Button>
            </div>
            <Textarea
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Notes for this step — markdown supported. Focus points, resources, reminders…"
              className="min-h-[420px] max-h-none"
              autoFocus
            />
          </>
        ) : step.notes ? (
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
