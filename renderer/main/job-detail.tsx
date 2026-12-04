import React from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  ScrollArea,
  Text,
  Separator,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  SegmentedControl,
  SegmentedControlItem,
  Callout,
  Badge,
  toast,
} from "@glaze/core/components";
import {
  MoreHorizontalIcon,
  CheckIcon,
  RouteIcon,
  ExternalLinkIcon,
  ChevronLeftIcon,
  FileTextIcon,
  PinIcon,
  PinOffIcon,
  SparklesIcon,
  PlusIcon,
  RefreshCwIcon,
  XIcon,
  ChevronDownIcon,
  DownloadIcon,
  EyeIcon,
} from "lucide-react";
import {
  useJobPosting,
  useSetJobPostingStatus,
  useArchiveJobPosting,
  useSetJobPostingPinned,
  useAssessJobReadiness,
  useAddImprovementToPath,
  useAddAllImprovementsToPath,
  useDismissImprovement,
  useRetryJobExtraction,
  useSaveJobPostingCopy,
  useFormatJobPostingCopy,
  useToggleJobSkill,
} from "../lib/use-job-board";
import type {
  JobSkill,
  JobImprovement,
  JobPosting,
  JobApplicationStatus,
} from "../lib/job-board-api";
import { renderMarkdown } from "../lib/markdown";
import { DeleteJobPostingDialog } from "./delete-job-posting-dialog";
import { JobDraftsPane } from "./job-drafts-pane";
import { JobRecommendationDialog } from "./job-recommendation-dialog";
import { InBackground } from "../lib/background-dialogs";
import { PathStepPreviewDialog } from "./path-step-preview-dialog";
import { GenerateVideoButton, VideoLinks } from "./video-explainer-dialog";

interface JobDetailProps {
  jobId?: string;
}

export function JobDetail({ jobId }: JobDetailProps) {
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [showDrafts, setShowDrafts] = React.useState(false);
  const [reasonsOpen, setReasonsOpen] = React.useState(false);
  const { data: jobData, isLoading } = useJobPosting(jobId ?? "");
  const setStatus = useSetJobPostingStatus();
  const archiveJob = useArchiveJobPosting();
  const setPinned = useSetJobPostingPinned();
  const assessReadiness = useAssessJobReadiness();
  const addImprovement = useAddImprovementToPath();
  const addAllImprovements = useAddAllImprovementsToPath();
  const dismissImprovement = useDismissImprovement();
  const retryExtraction = useRetryJobExtraction();
  const savePostingCopy = useSaveJobPostingCopy();
  const formatPostingCopy = useFormatJobPostingCopy();
  const toggleSkill = useToggleJobSkill();
  const navigate = useNavigate();
  const router = useRouter();

  if (isLoading || !jobData) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-13 shrink-0" />
        <div className="flex flex-col gap-3 px-5 py-4">
          <div className="h-7 w-48 rounded-control bg-well animate-pulse" />
          <div className="h-4 w-72 rounded-control bg-well animate-pulse" />
        </div>
      </div>
    );
  }
  const job: JobPosting = jobData;

  const totalCount = job.mustHave.length + job.niceToHave.length;
  const matchedCount =
    job.mustHave.filter((s) => s.matched).length + job.niceToHave.filter((s) => s.matched).length;
  const needsExtraction = Boolean(job.sourceUrl) && totalCount === 0;
  const assessingThisJob = assessReadiness.isPending && assessReadiness.variables === job.id;
  const retryingThisJob = retryExtraction.isPending && retryExtraction.variables === job.id;
  const addingAllThisJob = addAllImprovements.isPending && addAllImprovements.variables === job.id;

  async function handleOpenSourceUrl() {
    if (!job.sourceUrl) return;
    try {
      await window.glazeAPI.shell.openExternal(job.sourceUrl);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open link");
    }
  }

  function handleArchiveJob() {
    archiveJob.mutate(job.id, {
      onSuccess: () => void navigate({ to: "/jobs" }),
    });
  }

  return (
    <div className="h-full flex">
      <div className="flex-1 min-w-0 h-full flex flex-col">
        {showDrafts ? (
          <JobDraftsPane job={job} onBack={() => setShowDrafts(false)} />
        ) : (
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
                    onClick={() => router.history.back()}
                  >
                    <ChevronLeftIcon className="size-4.5" />
                  </Button>
                  <ToolbarTitle>{job.title}</ToolbarTitle>
                </ToolbarContent>
                <ToolbarActions>
                  {needsExtraction && (
                    <Button
                      variant="glass"
                      size="large"
                      disabled={retryingThisJob}
                      aria-label="Retry extraction"
                      onClick={() => retryExtraction.mutate(job.id)}
                    >
                      <RefreshCwIcon className="size-4.5" />
                      {retryingThisJob ? "Extracting…" : "Retry Extraction"}
                    </Button>
                  )}
                  <SegmentedControl
                    value={job.status}
                    onValueChange={(v) =>
                      setStatus.mutate({ id: job.id, status: v as JobApplicationStatus })
                    }
                    variant="glass"
                    aria-label="Application status"
                  >
                    <SegmentedControlItem value="not_applied">Not Applied</SegmentedControlItem>
                    <SegmentedControlItem value="applied">Applied</SegmentedControlItem>
                  </SegmentedControl>
                  {job.pathId && (
                    <Button
                      variant="glass"
                      size="large"
                      aria-label="View learning path"
                      onClick={() =>
                        void navigate({ to: "/path/$pathId", params: { pathId: job.pathId! } })
                      }
                    >
                      <RouteIcon className="size-4.5" />
                      View Learning Path
                    </Button>
                  )}
                  <Button
                    variant="glass"
                    size="large"
                    disabled={setPinned.isPending}
                    aria-label={job.pinned ? "Unpin" : "Pin"}
                    onClick={() => setPinned.mutate({ id: job.id, pinned: !job.pinned })}
                  >
                    {job.pinned ? (
                      <PinOffIcon className="size-4.5" />
                    ) : (
                      <PinIcon className="size-4.5" />
                    )}
                    {job.pinned ? "Unpin" : "Pin"}
                  </Button>
                  <Button
                    variant="glass"
                    size="large"
                    aria-label="Draft CV and cover letter"
                    onClick={() => setShowDrafts(true)}
                  >
                    <FileTextIcon className="size-4.5" />
                    Draft CV & Cover Letter
                  </Button>
                  <Button
                    variant="glass"
                    size="large"
                    disabled={assessingThisJob}
                    aria-label="Check readiness to apply"
                    onClick={() => assessReadiness.mutate(job.id)}
                  >
                    <SparklesIcon className="size-4.5" />
                    {assessingThisJob
                      ? "Checking…"
                      : job.recommended === null
                        ? "Check Readiness"
                        : "Recheck Readiness"}
                  </Button>
                  <GenerateVideoButton entityType="job" entityId={job.id} />
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label="Job posting options"
                      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 p-0 w-9 h-9 rounded-pill"
                    >
                      <MoreHorizontalIcon className="size-4.5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem icon="archivebox" onSelect={handleArchiveJob}>
                        Archive
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon="trash"
                        color="red"
                        onSelect={() => setDeleteOpen(true)}
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </ToolbarActions>
              </Toolbar>
            }
          >
            <div className="px-5 py-4 flex flex-col gap-1">
              <div className="flex flex-col items-center text-center gap-3 pt-4 pb-7">
                <Text as="h1" variant="heading1" align="center">
                  {job.title}
                </Text>
                {job.company && <Text color="secondary">{job.company}</Text>}

                {job.sourceUrl && (
                  <Button
                    variant="transparent"
                    size="small"
                    className="text-secondary max-w-full"
                    onClick={handleOpenSourceUrl}
                  >
                    <ExternalLinkIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{job.sourceUrl}</span>
                  </Button>
                )}

                <VideoLinks entityType="job" entityId={job.id} />

                {totalCount > 0 && (
                  <div className="flex flex-col items-center gap-0.5">
                    <Text
                      variant="small-strong"
                      color={matchedCount === totalCount ? "green" : "yellow"}
                      className="tabular-nums"
                    >
                      {matchedCount}/{totalCount} requirements already covered
                    </Text>
                    <Text variant="small" color="secondary" className="tabular-nums">
                      {Math.round((matchedCount / totalCount) * 100)}%
                    </Text>
                  </div>
                )}

                {job.recommended !== null && (
                  <Callout
                    color={job.recommended ? "purple" : "orange"}
                    className="justify-start text-left max-w-lg"
                  >
                    <div className="flex flex-col gap-0.5">
                      <Text variant="small-strong">
                        {job.recommended ? "Recommended to Apply" : "Not Quite Ready Yet"}
                      </Text>
                      {job.recommendedReason && (
                        <Text variant="small" color="secondary">
                          {job.recommendedReason}
                        </Text>
                      )}
                      <Button
                        variant="glass"
                        size="small"
                        className="self-start mt-1.5"
                        onClick={() => setReasonsOpen(true)}
                      >
                        <FileTextIcon className="size-3.5" />
                        {job.recommended ? "See All Reasons" : "See Why"}
                      </Button>
                    </div>
                    {job.recommendedImprovements.some((i) => !i.addedToPath) && (
                      <Callout.Actions>
                        <Button
                          variant="glass"
                          size="small"
                          disabled={addingAllThisJob}
                          onClick={() => addAllImprovements.mutate(job.id)}
                        >
                          <RouteIcon className="size-3.5" />
                          {addingAllThisJob
                            ? "Adding…"
                            : job.pathId
                              ? "Add Gaps to Path"
                              : "Create Learning Path"}
                        </Button>
                      </Callout.Actions>
                    )}
                  </Callout>
                )}
              </div>

              <Separator className="mb-4" />

              <div className="flex flex-col gap-5">
                {needsExtraction && (
                  <div className="flex flex-col items-center text-center gap-3 py-10">
                    <Text variant="strong">No requirements extracted yet</Text>
                    <Text color="secondary" className="max-w-md">
                      This posting was saved with just the link. Retry extraction to pull out the
                      must-have and nice-to-have skills.
                    </Text>
                    <Button
                      variant="filled"
                      disabled={retryingThisJob}
                      onClick={() => retryExtraction.mutate(job.id)}
                    >
                      <RefreshCwIcon className="size-4" />
                      {retryingThisJob ? "Extracting…" : "Retry Extraction"}
                    </Button>
                  </div>
                )}
                <SkillGroup
                  title="Must-have"
                  skills={job.mustHave}
                  pendingSkillName={toggleSkill.isPending ? toggleSkill.variables?.skillName : null}
                  onToggle={(skillName, completed) =>
                    toggleSkill.mutate({ id: job.id, skillName, completed })
                  }
                />
                <SkillGroup
                  title="Good-to-have"
                  skills={job.niceToHave}
                  pendingSkillName={toggleSkill.isPending ? toggleSkill.variables?.skillName : null}
                  onToggle={(skillName, completed) =>
                    toggleSkill.mutate({ id: job.id, skillName, completed })
                  }
                />
                {job.recommendedImprovements.length > 0 && (
                  <ImprovementsSection
                    pathId={job.pathId}
                    improvements={job.recommendedImprovements}
                    mustHave={job.mustHave}
                    niceToHave={job.niceToHave}
                    pendingSkill={
                      addImprovement.isPending ? (addImprovement.variables?.skill ?? null) : null
                    }
                    pendingDismissSkill={
                      dismissImprovement.isPending
                        ? (dismissImprovement.variables?.skill ?? null)
                        : null
                    }
                    onAdd={(item) =>
                      addImprovement.mutate({ id: job.id, skill: item.skill, advice: item.advice })
                    }
                    onDismiss={(item) =>
                      dismissImprovement.mutate({ id: job.id, skill: item.skill })
                    }
                  />
                )}
                {job.howToApply && (
                  <div className="flex flex-col gap-1">
                    <Text variant="large-strong" as="h3">
                      How to Apply
                    </Text>
                    <Text color="secondary" className="whitespace-pre-wrap">
                      {job.howToApply}
                    </Text>
                  </div>
                )}
                <OriginalPostingSection
                  job={job}
                  saving={savePostingCopy.isPending && savePostingCopy.variables === job.id}
                  onSave={() => savePostingCopy.mutate(job.id)}
                  formatting={formatPostingCopy.isPending && formatPostingCopy.variables === job.id}
                  onFormat={() => formatPostingCopy.mutate(job.id)}
                />
              </div>
            </div>
          </ScrollArea>
        )}
      </div>

      <InBackground
        id={`job-reasons-${job.id}`}
        title={`Reasons · ${job.title}`}
        open={reasonsOpen}
        onOpenChange={setReasonsOpen}
      >
        <JobRecommendationDialog jobId={job.id} open={false} onOpenChange={() => undefined} />
      </InBackground>

      {deleteOpen && (
        <DeleteJobPostingDialog job={job} open={deleteOpen} onOpenChange={setDeleteOpen} />
      )}
    </div>
  );
}

/** The saved copy of the posting's text, so it can still be read after the listing is taken down. */
function OriginalPostingSection({
  job,
  saving,
  onSave,
  formatting,
  onFormat,
}: {
  job: JobPosting;
  saving: boolean;
  onSave: () => void;
  formatting: boolean;
  onFormat: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const renderedHtml = React.useMemo(
    () => (job.postingMarkdown ? renderMarkdown(job.postingMarkdown) : ""),
    [job.postingMarkdown],
  );
  if (!job.postingText && !job.sourceUrl) return null;

  // Links in the copy open in the browser instead of navigating the app.
  function handleContentClick(e: React.MouseEvent<HTMLDivElement>) {
    const anchor = (e.target as HTMLElement).closest("a");
    if (!anchor) return;
    e.preventDefault();
    const href = anchor.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href)) void window.glazeAPI.shell.openExternal(href);
  }

  const savedOn = job.postingSavedAt
    ? new Date(job.postingSavedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <Text variant="large-strong" as="h3">
          Original Posting
        </Text>
        {job.postingText ? (
          <Button
            variant="glass"
            size="small"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <ChevronDownIcon
              className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
            {expanded ? "Hide" : "Show"}
          </Button>
        ) : (
          <Button variant="glass" size="small" disabled={saving} onClick={onSave}>
            <DownloadIcon className="size-3.5" />
            {saving ? "Saving…" : "Save Copy from Link"}
          </Button>
        )}
      </div>
      <Text variant="small" color="tertiary">
        {job.postingText
          ? `Saved${savedOn ? ` ${savedOn}` : ""}. Readable here even if the listing is taken down.`
          : "No copy saved yet. Save one while the listing is still up so you can read it here later."}
      </Text>
      {job.postingText && expanded && (
        <div className="mt-2 rounded-control bg-well p-4">
          {job.postingMarkdown ? (
            <div
              className="prose-content select-text"
              onClick={handleContentClick}
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <Text variant="small" color="tertiary">
                  This copy is the whole page. Format it to keep just the job.
                </Text>
                <Button variant="glass" size="small" disabled={formatting} onClick={onFormat}>
                  <SparklesIcon className="size-3.5" />
                  {formatting ? "Formatting…" : "Format Copy"}
                </Button>
              </div>
              <Text variant="small" color="secondary" className="whitespace-pre-wrap select-text">
                {job.postingText}
              </Text>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The readiness check's suggestions, must-haves first, with where each one stands on the job's path. */
function ImprovementsSection({
  pathId,
  improvements,
  mustHave,
  niceToHave,
  pendingSkill,
  pendingDismissSkill,
  onAdd,
  onDismiss,
}: {
  pathId: string | null;
  improvements: JobImprovement[];
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  pendingSkill: string | null;
  pendingDismissSkill: string | null;
  onAdd: (item: JobImprovement) => void;
  onDismiss: (item: JobImprovement) => void;
}) {
  const [previewing, setPreviewing] = React.useState<JobImprovement | null>(null);
  const isIn = (skills: JobSkill[], name: string) =>
    skills.some((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());
  const rows = improvements
    .map((item) => ({
      item,
      priority: isIn(mustHave, item.skill) ? 0 : isIn(niceToHave, item.skill) ? 2 : 1,
    }))
    .sort((a, b) => a.priority - b.priority);
  const onPath = improvements.filter((i) => i.addedToPath).length;
  const done = improvements.filter((i) => i.stepCompleted).length;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <Text variant="large-strong" as="h3">
          Areas to Improve
        </Text>
        <Text variant="small" color="secondary" className="tabular-nums shrink-0">
          {onPath} of {improvements.length} on your path · {done} done
        </Text>
      </div>
      <Text variant="small" color="tertiary">
        The biggest gaps from your last readiness check, must-haves first. Add to Path makes a
        suggestion a step in this job&apos;s learning path, with the advice as its notes. Finish the
        step there and it shows as done here. Rechecking replaces this list.
      </Text>
      <div className="flex flex-col mt-2 rounded-card bg-well divide-y divide-separator">
        {rows.map(({ item, priority }) => (
          <div key={item.skill} className="flex items-start gap-3 px-3 py-2.5">
            <div
              aria-hidden
              className={
                item.stepCompleted
                  ? "flex items-center justify-center size-5 rounded-full bg-support-green shrink-0"
                  : "flex items-center justify-center size-5 rounded-full border border-separator shrink-0"
              }
            >
              {item.stepCompleted ? (
                <CheckIcon className="size-3 text-white" />
              ) : item.addedToPath ? (
                <RouteIcon className="size-3 text-secondary" />
              ) : null}
            </div>
            <div className="flex-1 flex flex-col gap-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Text variant="strong" color={item.stepCompleted ? "tertiary" : "primary"}>
                  {item.skill}
                </Text>
                {priority !== 1 && (
                  <Badge color={priority === 0 ? "blue" : "secondary"} size="small">
                    {priority === 0 ? "Must-have" : "Good-to-have"}
                  </Badge>
                )}
              </div>
              <Text variant="small" color={item.stepCompleted ? "tertiary" : "secondary"}>
                {item.advice}
              </Text>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {item.stepCompleted ? (
                <Badge color="green" size="small">
                  Done
                </Badge>
              ) : item.addedToPath ? (
                <Badge color="green" size="small">
                  Added to Path
                </Badge>
              ) : (
                <Button
                  variant="glass"
                  size="small"
                  disabled={pendingSkill === item.skill}
                  onClick={() => onAdd(item)}
                >
                  <PlusIcon className="size-3.5" />
                  {pendingSkill === item.skill ? "Adding…" : "Add to Path"}
                </Button>
              )}
              {item.addedToPath && pathId && (
                <Button
                  variant="glass"
                  size="small"
                  aria-label={`Preview "${item.skill}" on the path`}
                  onClick={() => setPreviewing(item)}
                >
                  <EyeIcon className="size-3.5" />
                  Preview
                </Button>
              )}
              <Button
                variant="glass"
                size="small"
                iconOnly
                aria-label={`Dismiss suggestion "${item.skill}"`}
                disabled={pendingDismissSkill === item.skill}
                onClick={() => onDismiss(item)}
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>
      {previewing && pathId && (
        <PathStepPreviewDialog
          pathId={pathId}
          stepName={previewing.skill}
          advice={previewing.advice}
          onClose={() => setPreviewing(null)}
        />
      )}
    </div>
  );
}

function SkillGroup({
  title,
  skills,
  pendingSkillName,
  onToggle,
}: {
  title: string;
  skills: JobSkill[];
  pendingSkillName?: string | null;
  onToggle: (skillName: string, completed: boolean) => void;
}) {
  if (skills.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <Text variant="large-strong" as="h3">
        {title}
      </Text>
      <div className="flex flex-col">
        {skills.map((skill) => {
          const linkable = Boolean(skill.linkedStepId);
          const checked = linkable ? Boolean(skill.linkedStepCompleted) : skill.matched;
          const pending = linkable && pendingSkillName === skill.name;
          const circle = (
            <div
              className={
                checked
                  ? "flex items-center justify-center size-5 rounded-full bg-support-green shrink-0"
                  : "size-5 rounded-full border border-separator bg-well shrink-0"
              }
            >
              {checked && <CheckIcon className="size-3 text-white" />}
            </div>
          );
          return (
            <div key={skill.name} className="flex items-center gap-2.5 py-1.5">
              {linkable ? (
                <button
                  type="button"
                  aria-label={`Mark "${skill.name}" as ${checked ? "incomplete" : "complete"}`}
                  disabled={pending}
                  onClick={() => onToggle(skill.name, !checked)}
                  className="shrink-0 disabled:opacity-50"
                >
                  {circle}
                </button>
              ) : (
                circle
              )}
              <Text color={checked ? "tertiary" : "primary"}>{skill.name}</Text>
              {skill.matchedTopicName && (
                <Text variant="small" color="tertiary">
                  — {skill.matchedTopicName}
                </Text>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
