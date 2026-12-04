import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Text,
  toast,
} from "@glaze/core/components";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";
import { cleanImportError } from "../lib/course-lesson-import";
import { jobBoardApi } from "../lib/job-board-api";
import { renderMarkdown } from "../lib/markdown";
import { jobBoardKeys, useJobPosting } from "../lib/use-job-board";

interface JobRecommendationDialogProps {
  jobId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The full reasoning behind a job's readiness verdict. Written by AI on first open, then saved. */
export function JobRecommendationDialog({
  jobId,
  open,
  onOpenChange,
}: JobRecommendationDialogProps) {
  const qc = useQueryClient();
  const task = useBackgroundTask();
  const { data: job } = useJobPosting(jobId);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const startedRef = React.useRef(false);
  const details = job?.recommendedDetails ?? "";

  async function generate() {
    setRunning(true);
    setError(null);
    try {
      const updated = await task.track(() => jobBoardApi.explainRecommendation(jobId));
      qc.setQueryData(jobBoardKeys.job(jobId), updated);
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
    } catch (err) {
      setError(cleanImportError(err, "Couldn't write the explanation. Try again."));
    } finally {
      setRunning(false);
    }
  }

  // Writes the explanation once per launch, and only when the job doesn't have one saved.
  React.useEffect(() => {
    if (!job || startedRef.current) return;
    startedRef.current = true;
    if (!job.recommendedDetails) void generate();
  }, [job]);

  // The text draws on a web page, so HTML is shown as text and images become plain links.
  const html = React.useMemo(
    () => renderMarkdown(details.replace(/!\[/g, "[").replace(/</g, "&lt;")),
    [details],
  );

  // Links open in the browser instead of navigating the app.
  function handleContentClick(e: React.MouseEvent<HTMLDivElement>) {
    const anchor = (e.target as HTMLElement).closest("a");
    if (!anchor) return;
    e.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (!/^https?:\/\//i.test(href)) return;
    window.glazeAPI.shell
      .openExternal(href)
      .catch((err: unknown) =>
        toast.error(err instanceof Error ? err.message : "Failed to open link"),
      );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle variant="large-strong">
            {job?.recommended === false ? "Why You're Not Quite Ready" : "Why You Should Apply"}
          </DialogTitle>
          <DialogDescription>
            {job ? `${job.title}${job.company ? ` at ${job.company}` : ""}` : "Loading…"}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-3">
            <BackgroundHint busy={running} />
            {running ? (
              <div className="flex items-center gap-2 py-6">
                <Loader2Icon className="size-4 text-secondary animate-spin" />
                <Text variant="small" color="secondary">
                  Comparing your CV with the job and writing the reasons…
                </Text>
              </div>
            ) : (
              <>
                {error && <Text color="red">{error}</Text>}
                {details ? (
                  <div
                    className="prose-content select-text"
                    onClick={handleContentClick}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                ) : null}
              </>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="filled" disabled={running || !job} onClick={() => void generate()}>
            <RefreshCwIcon className="size-4" />
            {details ? "Rewrite" : "Try Again"}
          </Button>
          <Button variant="accent" onClick={() => onOpenChange(false)}>
            {running ? "Minimize" : "Done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
