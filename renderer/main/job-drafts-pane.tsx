import React from "react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ScrollArea,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  Button,
  Text,
  SegmentedControl,
  SegmentedControlItem,
  TabsRoot,
  Tabs,
  TabsTrigger,
  Textarea,
  Callout,
  toast,
} from "@glaze/core/components";
import { ChevronLeftIcon, SparklesIcon, DownloadIcon, AlignLeftIcon } from "lucide-react";

import type { JobPosting } from "../lib/job-board-api";
import { jobBoardApi } from "../lib/job-board-api";
import { useGenerateDrafts } from "../lib/use-job-application";
import { useJobPosting, useSaveJobDrafts } from "../lib/use-job-board";
import { aiImportApi } from "../lib/ai-import-api";
import { cvStoreApi } from "../lib/cv-store-api";
import { renderMarkdown } from "../lib/markdown";
import { WithTracker } from "./job-page";

type DraftTab = "cv" | "coverLetter";
type DraftMode = "preview" | "edit";

interface JobDraftsPaneProps {
  job: JobPosting;
  initialTab: DraftTab;
  onBack: () => void;
}

export function JobDraftsPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  // From the location, like the page choice in home-view: `useSearch` still has the previous page's
  // search on the first render, and the starting tab is only read then.
  const { tab } = useLocation().search as { tab?: DraftTab };
  const router = useRouter();
  if (!job) return null;
  return (
    <JobDraftsPane job={job} initialTab={tab ?? "cv"} onBack={() => router.history.back()} />
  );
}

function JobDraftsPane({ job, initialTab, onBack }: JobDraftsPaneProps) {
  const [activeTab, setActiveTab] = React.useState<DraftTab>(initialTab);
  const [mode, setActiveMode] = React.useState<DraftMode>("preview");
  const [draftCv, setDraftCv] = React.useState(job.draftCv);
  const [draftCoverLetter, setDraftCoverLetter] = React.useState(job.draftCoverLetter);
  const [hasCv, setHasCv] = React.useState<boolean | null>(null);
  const [formatting, setFormatting] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const contentRef = React.useRef<HTMLDivElement>(null);

  const saveDrafts = useSaveJobDrafts();
  const generate = useGenerateDrafts();
  const generating = generate.isPending;
  const navigate = useNavigate();
  // A letter worked out step by step is rewritten there, not regenerated from here.
  const guidedLetter = Boolean(job.application?.letter?.written);

  // Check whether the user has a CV on file (once, on mount).
  React.useEffect(() => {
    cvStoreApi
      .get()
      .then((cv) => setHasCv(cv.trim().length > 0))
      .catch(() => setHasCv(false));
  }, []);

  // Seed local draft state when the job data changes (e.g. after save/refetch).
  const initializedForJobIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (job && initializedForJobIdRef.current !== job.id) {
      initializedForJobIdRef.current = job.id;
      setDraftCv(job.draftCv);
      setDraftCoverLetter(job.draftCoverLetter);
    }
  }, [job]);

  const currentContent = activeTab === "cv" ? draftCv : draftCoverLetter;
  const hasDraft = draftCv.trim() !== "" || draftCoverLetter.trim() !== "";

  const renderedHtml = React.useMemo(() => {
    if (!currentContent.trim()) return "";
    // Letters put the name, address and sign-off on lines of their own.
    return renderMarkdown(currentContent, { breaks: true });
  }, [currentContent]);

  // Render the preview HTML into the ref (same pattern as blog-post-pane).
  React.useEffect(() => {
    const root = contentRef.current;
    if (!root || mode !== "preview") return;
    root.innerHTML = renderedHtml;
  }, [renderedHtml, mode]);

  // Reset to preview mode when switching tabs.
  React.useEffect(() => {
    setActiveMode("preview");
  }, [activeTab]);

  function handleGenerate() {
    generate.mutate(job, {
      onSuccess: (saved) => {
        setDraftCv(saved.draftCv);
        if (!guidedLetter) setDraftCoverLetter(saved.draftCoverLetter);
        toast.success("Drafts generated and saved");
      },
    });
  }

  async function handleFormat() {
    const content = activeTab === "cv" ? draftCv : draftCoverLetter;
    if (!content.trim()) return;
    setFormatting(true);
    try {
      const formatted = await aiImportApi.formatContent(content);
      if (activeTab === "cv") {
        setDraftCv(formatted);
      } else {
        setDraftCoverLetter(formatted);
      }
      toast.success("Formatted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to format");
    } finally {
      setFormatting(false);
    }
  }

  async function handleSave() {
    try {
      const saved = await saveDrafts.mutateAsync({
        id: job.id,
        draftCv: draftCv,
        draftCoverLetter: draftCoverLetter,
      });
      setDraftCv(saved.draftCv);
      setDraftCoverLetter(saved.draftCoverLetter);
      toast.success("Drafts saved");
    } catch {
      // useSaveJobDrafts already surfaces a toast on error.
    }
  }

  async function handleExport() {
    const content = activeTab === "cv" ? draftCv : draftCoverLetter;
    if (!content.trim()) {
      toast.error("Nothing to export — generate a draft first.");
      return;
    }
    setExporting(true);
    try {
      const defaultName =
        activeTab === "cv"
          ? `${slugify(job.title)}-cv.md`
          : `${slugify(job.title)}-cover-letter.md`;
      const result = await window.glazeAPI.dialog.showSaveDialog({
        title: activeTab === "cv" ? "Export CV" : "Export Cover Letter",
        defaultPath: defaultName,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (result.canceled || !result.filePath) return;
      await jobBoardApi.exportDraft(result.filePath, content);
      toast.success("Exported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to export");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <Button
                variant="glass"
                size="large"
                iconOnly
                aria-label="Back"
                onClick={onBack}
              >
                <ChevronLeftIcon className="size-4.5" />
              </Button>
              <ToolbarTitle>Drafts · {job.title}</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <SegmentedControl
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as DraftTab)}
                variant="glass"
                aria-label="Draft tab"
              >
                <SegmentedControlItem value="cv">CV</SegmentedControlItem>
                <SegmentedControlItem value="coverLetter">Cover Letter</SegmentedControlItem>
              </SegmentedControl>
              {hasDraft && (
                <TabsRoot value={mode} onValueChange={(v) => setActiveMode(v as DraftMode)}>
                  <Tabs variant="glass" size="small">
                    <TabsTrigger value="preview">Preview</TabsTrigger>
                    <TabsTrigger value="edit">Edit</TabsTrigger>
                  </Tabs>
                </TabsRoot>
              )}
              {activeTab === "coverLetter" && job.application && (
                <Button
                  variant={guidedLetter ? "accent" : "glass"}
                  size="large"
                  onClick={() =>
                    void navigate({ to: "/job/$jobId/apply/letter", params: { jobId: job.id } })
                  }
                >
                  Step by step
                </Button>
              )}
              {!(activeTab === "coverLetter" && guidedLetter) && (
                <Button
                  variant="accent"
                  size="large"
                  onClick={handleGenerate}
                  disabled={generating || hasCv === false}
                  aria-label="Generate CV and cover letter with AI"
                >
                  <SparklesIcon className="size-4.5" />
                  {generating ? "Generating…" : hasDraft ? "Regenerate" : "Generate"}
                </Button>
              )}
              {hasDraft && mode === "edit" && (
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
              )}
              {hasDraft && (
                <Button
                  variant="glass"
                  size="large"
                  onClick={handleSave}
                  disabled={saveDrafts.isPending}
                  aria-label="Save drafts"
                >
                  {saveDrafts.isPending ? "Saving…" : "Save"}
                </Button>
              )}
              {hasDraft && (
                <Button
                  variant="glass"
                  size="large"
                  onClick={handleExport}
                  disabled={exporting}
                  aria-label="Export current draft to file"
                >
                  <DownloadIcon className="size-4.5" />
                  {exporting ? "Exporting…" : "Export"}
                </Button>
              )}
            </ToolbarActions>
          </Toolbar>
        }
      >
        <WithTracker job={job} here={activeTab === "cv" ? "resume" : "cover_letter"}>
          {hasCv === false && (
            <Callout color="orange" className="mb-4">
              Add your CV in Settings → "My CV" before generating drafts.
            </Callout>
          )}

          {!hasDraft ? (
            <div className="flex flex-col items-center text-center gap-3 py-16">
              <Text variant="large-strong" as="h2">
                No drafts yet
              </Text>
              <Text color="secondary" className="max-w-md">
                Click <Text variant="strong">Generate</Text> to draft an improved CV and a tailored
                cover letter for this job using your stored CV and the posting's requirements.
              </Text>
            </div>
          ) : mode === "preview" ? (
            <div ref={contentRef} className="prose-content draft-content select-text" />
          ) : (
            <Textarea
              value={currentContent}
              onChange={(e) =>
                activeTab === "cv"
                  ? setDraftCv(e.target.value)
                  : setDraftCoverLetter(e.target.value)
              }
              placeholder={
                activeTab === "cv"
                  ? "The improved CV will appear here…"
                  : "The cover letter will appear here…"
              }
              className="min-h-[480px] max-h-none"
              autoFocus
            />
          )}
        </WithTracker>
      </ScrollArea>
    </div>
  );
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "draft"
  );
}
