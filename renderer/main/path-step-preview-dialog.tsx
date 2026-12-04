import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Text,
  toast,
} from "@glaze/core/components";
import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import { usePath } from "../lib/use-paths";
import { renderMarkdown } from "../lib/markdown";
import { revealAndScrollTo } from "../lib/use-collapsed-courses";

/** Gives the path page time to render before scrolling to the step on it. */
const OPEN_IN_PATH_DELAY_MS = 200;

interface PathStepPreviewDialogProps {
  pathId: string;
  /** The step is found by name, the same way the job page matches suggestions to steps. */
  stepName: string;
  /** The readiness check's advice, shown when the step's own notes don't include it. */
  advice: string;
  onClose: () => void;
}

/** Shows a job suggestion's step as it is on the learning path, with a way to open it there. */
export function PathStepPreviewDialog({
  pathId,
  stepName,
  advice,
  onClose,
}: PathStepPreviewDialogProps) {
  const navigate = useNavigate();
  const { data: tree, isLoading } = usePath(pathId);
  // Last match wins, like the job page's own lookup.
  const step = tree?.steps.filter((s) => s.name === stepName).pop();
  const section = tree?.sections.find((s) => s.id === step?.sectionId);
  const subTasks = step ? (tree?.steps.filter((s) => s.parentStepId === step.id) ?? []) : [];
  const notes = step?.notes.trim() ?? "";
  const notesHtml = React.useMemo(() => (notes ? renderMarkdown(notes) : ""), [notes]);

  async function openExternal(url: string) {
    try {
      await window.glazeAPI.shell.openExternal(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open link");
    }
  }

  // Links in the notes open in the browser instead of navigating the app.
  function handleNotesClick(e: React.MouseEvent<HTMLDivElement>) {
    const anchor = (e.target as HTMLElement).closest("a");
    if (!anchor) return;
    e.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href)) void openExternal(href);
  }

  async function handleOpenInPath() {
    const stepId = step?.id;
    onClose();
    await navigate({ to: "/path/$pathId", params: { pathId } });
    if (stepId) {
      window.setTimeout(() => revealAndScrollTo(`step-${stepId}`), OPEN_IN_PATH_DELAY_MS);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="large">
        <DialogHeader>
          <DialogTitle variant="large-strong">{stepName}</DialogTitle>
          <DialogDescription>
            {tree
              ? `In ${tree.path.name}${section ? ` › ${section.name}` : ""}`
              : "On this job's learning path"}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {isLoading ? (
            <div className="h-16 rounded-control bg-well animate-pulse" />
          ) : !step ? (
            <Text color="secondary">This step is no longer on the path.</Text>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Badge color={step.completed ? "green" : "secondary"} size="small">
                  {step.completed ? "Done" : "Not done yet"}
                </Badge>
                {step.url && (
                  <Button
                    variant="transparent"
                    size="small"
                    className="min-w-0 text-secondary"
                    onClick={() => void openExternal(step.url)}
                  >
                    <ExternalLinkIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{step.url}</span>
                  </Button>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <Text variant="small-strong">Notes</Text>
                {notes ? (
                  <div
                    className="prose-content select-text"
                    onClick={handleNotesClick}
                    dangerouslySetInnerHTML={{ __html: notesHtml }}
                  />
                ) : (
                  <Text variant="small" color="tertiary">
                    No notes on this step yet.
                  </Text>
                )}
              </div>

              {!notes.includes(advice.trim()) && (
                <div className="flex flex-col gap-1">
                  <Text variant="small-strong">Suggested by the readiness check</Text>
                  <Text variant="small" color="secondary">
                    {advice}
                  </Text>
                </div>
              )}

              {subTasks.length > 0 && (
                <div className="flex flex-col gap-1">
                  <Text variant="small-strong">
                    Sub-tasks ({subTasks.filter((s) => s.completed).length}/{subTasks.length} done)
                  </Text>
                  {subTasks.map((sub) => (
                    <div key={sub.id} className="flex items-center gap-2">
                      <div
                        aria-hidden
                        className={
                          sub.completed
                            ? "flex items-center justify-center size-4 rounded-full bg-support-green shrink-0"
                            : "size-4 rounded-full border border-separator shrink-0"
                        }
                      >
                        {sub.completed && <CheckIcon className="size-2.5 text-white" />}
                      </div>
                      <Text variant="small" color={sub.completed ? "tertiary" : "primary"}>
                        {sub.name}
                      </Text>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="filled">Close</Button>
          </DialogClose>
          <Button variant="accent" onClick={() => void handleOpenInPath()}>
            Open in Path
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
