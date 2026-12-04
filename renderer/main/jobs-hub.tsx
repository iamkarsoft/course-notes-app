import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  Button,
  Badge,
  Checkbox,
  Text,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from "@glaze/core/components";
import {
  PlusIcon,
  BriefcaseIcon,
  ChevronDownIcon,
  MoreHorizontalIcon,
  PinIcon,
  PinOffIcon,
  SparklesIcon,
  ArchiveIcon,
  ListChecksIcon,
} from "lucide-react";
import {
  useJobPostings,
  useArchiveJobPosting,
  useArchiveJobPostings,
  useSetJobPostingPinned,
  useAssessJobReadiness,
  useAssessAllJobReadiness,
} from "../lib/use-job-board";
import type { JobPosting } from "../lib/job-board-api";
import { HubListRow } from "./hub-list-row";
import { formatJobSubtitle } from "./topics-sidebar";
import { useJobBoard } from "../lib/job-board-context";

type StatusFilter = "all" | "applied" | "not_applied";
type DateFilter = "all" | "7d" | "30d" | "90d";

const DATE_RANGES: Record<Exclude<DateFilter, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function PinButton({
  pinned,
  pending,
  onClick,
}: {
  pinned: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="transparent"
      size="small"
      iconOnly
      disabled={pending}
      aria-label={pinned ? "Unpin" : "Pin"}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {pinned ? (
        <PinOffIcon className="size-3.5 text-secondary" />
      ) : (
        <PinIcon className="size-3.5 text-tertiary" />
      )}
    </Button>
  );
}

function JobRow({
  job,
  pinPending,
  onTogglePin,
  assessPending,
  onAssess,
  onArchive,
  onClick,
  selecting,
  selected,
}: {
  job: JobPosting;
  pinPending: boolean;
  onTogglePin: () => void;
  assessPending: boolean;
  onAssess: () => void;
  onArchive: () => void;
  /** Navigates normally; toggles selection while `selecting`. */
  onClick: () => void;
  selecting: boolean;
  selected: boolean;
}) {
  const totalSkills = job.mustHave.length + job.niceToHave.length;
  const matchedSkills =
    job.mustHave.filter((s) => s.matched).length + job.niceToHave.filter((s) => s.matched).length;
  const matchPercent = totalSkills > 0 ? Math.round((matchedSkills / totalSkills) * 100) : null;
  const dateAdded = new Date(job.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  return (
    <HubListRow
      icon={
        selecting ? (
          // Visual only — the whole row toggles selection.
          <Checkbox
            checked={selected}
            tabIndex={-1}
            aria-label={`Select ${job.title}`}
            className="pointer-events-none"
          />
        ) : (
          <BriefcaseIcon className="size-4 text-tertiary" />
        )
      }
      title={job.title}
      subtitle={formatJobSubtitle(job)}
      className={selected ? "group bg-control-subtle" : "group"}
      accessory={
        <div className="flex items-center gap-4">
          <Text variant="small" color="tertiary" className="tabular-nums">
            {dateAdded}
          </Text>
          {matchPercent !== null && (
            <Text
              variant="small-strong"
              color={matchPercent === 100 ? "green" : "yellow"}
              className="tabular-nums w-10 text-right"
            >
              {matchPercent}%
            </Text>
          )}
          <Badge color={job.status === "applied" ? "green" : "secondary"} size="small">
            {job.status === "applied" ? "Applied" : "Not Applied"}
          </Badge>
          {job.recommended === true && (
            <Badge color="purple" size="small">
              Recommended to Apply
            </Badge>
          )}
          {!selecting && (
            <PinButton pinned={job.pinned} pending={pinPending} onClick={onTogglePin} />
          )}
          <span onClick={(e) => e.stopPropagation()} className={selecting ? "hidden" : undefined}>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Job posting options"
                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 text-primary border border-transparent hover:bg-control-subtle hover:text-primary focus-visible:bg-control-subtle dimmable h-7 px-2 gap-1.5 [&_svg:not([class*='size-'])]:size-4 p-0 h-7 w-7 rounded-pill opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <MoreHorizontalIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem icon="sparkles" disabled={assessPending} onSelect={onAssess}>
                  {job.recommended === null ? "Check Readiness" : "Recheck Readiness"}
                </DropdownMenuItem>
                <DropdownMenuItem icon="archivebox" onSelect={onArchive}>
                  Archive
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
      }
      onClick={onClick}
    />
  );
}

export function JobsHub() {
  const [searchValue, setSearchValue] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [dateFilter, setDateFilter] = React.useState<DateFilter>("all");
  const [recommendedOnly, setRecommendedOnly] = React.useState(false);
  const { setOpen: setJobBoardOpen } = useJobBoard();
  const navigate = useNavigate();
  const archiveJob = useArchiveJobPosting();
  const archiveJobs = useArchiveJobPostings();
  const [selecting, setSelecting] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());

  const { data: jobPostings, isLoading } = useJobPostings();
  const setPinned = useSetJobPostingPinned();
  const assessReadiness = useAssessJobReadiness();
  const assessAllReadiness = useAssessAllJobReadiness();

  const q = searchValue.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    if (!jobPostings) return [];
    const now = Date.now();
    return jobPostings.filter((j) => {
      if (q && !j.title.toLowerCase().includes(q) && !j.company.toLowerCase().includes(q))
        return false;
      if (statusFilter !== "all" && j.status !== statusFilter) return false;
      if (dateFilter !== "all" && now - j.createdAt > DATE_RANGES[dateFilter] * 24 * 60 * 60 * 1000)
        return false;
      if (recommendedOnly && j.recommended !== true) return false;
      return true;
    });
  }, [jobPostings, q, statusFilter, dateFilter, recommendedOnly]);

  const pinnedJobs = React.useMemo(() => filtered.filter((j) => j.pinned), [filtered]);
  const remainingJobs = React.useMemo(() => filtered.filter((j) => !j.pinned), [filtered]);

  const hasActiveFilter = statusFilter !== "all" || dateFilter !== "all" || recommendedOnly;

  // Only postings still visible under the current search/filters count as selected.
  const selectedVisible = filtered.filter((j) => selectedIds.has(j.id));
  const allVisibleSelected = filtered.length > 0 && selectedVisible.length === filtered.length;

  function exitSelection() {
    setSelecting(false);
    setSelectedIds(new Set());
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleRowClick(job: JobPosting) {
    if (selecting) toggleSelected(job.id);
    else void navigate({ to: "/job/$jobId", params: { jobId: job.id } });
  }

  async function handleArchiveSelected() {
    const ids = selectedVisible.map((j) => j.id);
    if (ids.length === 0) return;
    try {
      await archiveJobs.mutateAsync(ids);
      exitSelection();
    } catch {
      // useArchiveJobPostings surfaces the error.
    }
  }

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Job Board</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <ToolbarSearchButton value={searchValue} onChange={setSearchValue} size="large" />
              {selecting ? (
                <>
                  <Text variant="small" color="secondary" className="tabular-nums px-1">
                    {selectedVisible.length} selected
                  </Text>
                  <Button
                    variant="glass"
                    size="large"
                    disabled={filtered.length === 0}
                    onClick={() =>
                      setSelectedIds(
                        allVisibleSelected ? new Set() : new Set(filtered.map((j) => j.id)),
                      )
                    }
                  >
                    {allVisibleSelected ? "Deselect All" : "Select All"}
                  </Button>
                  <Button
                    variant="glass"
                    size="large"
                    disabled={selectedVisible.length === 0 || archiveJobs.isPending}
                    onClick={handleArchiveSelected}
                  >
                    <ArchiveIcon className="size-4.5" />
                    {archiveJobs.isPending
                      ? "Archiving…"
                      : selectedVisible.length > 0
                        ? `Archive ${selectedVisible.length}`
                        : "Archive"}
                  </Button>
                  <Button variant="accent" size="large" onClick={exitSelection}>
                    Done
                  </Button>
                </>
              ) : (
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Select job postings"
                  disabled={(jobPostings?.length ?? 0) === 0}
                  onClick={() => setSelecting(true)}
                >
                  <ListChecksIcon className="size-4.5" />
                  Select
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Filter job postings"
                  className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                >
                  Filter
                  <ChevronDownIcon className="size-3.5 text-secondary" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Application Status</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    checked={statusFilter === "all"}
                    onCheckedChange={(c) => c && setStatusFilter("all")}
                  >
                    All
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={statusFilter === "applied"}
                    onCheckedChange={(c) => c && setStatusFilter("applied")}
                  >
                    Applied
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={statusFilter === "not_applied"}
                    onCheckedChange={(c) => c && setStatusFilter("not_applied")}
                  >
                    Not Applied
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Date Added</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    checked={dateFilter === "all"}
                    onCheckedChange={(c) => c && setDateFilter("all")}
                  >
                    All Time
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={dateFilter === "7d"}
                    onCheckedChange={(c) => c && setDateFilter("7d")}
                  >
                    Last 7 Days
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={dateFilter === "30d"}
                    onCheckedChange={(c) => c && setDateFilter("30d")}
                  >
                    Last 30 Days
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={dateFilter === "90d"}
                    onCheckedChange={(c) => c && setDateFilter("90d")}
                  >
                    Last 90 Days
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Recommendation</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    checked={recommendedOnly}
                    onCheckedChange={setRecommendedOnly}
                  >
                    Recommended to apply
                  </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {!selecting && (
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Check readiness for all job postings"
                  onClick={() => assessAllReadiness.mutate()}
                  disabled={assessAllReadiness.isPending || (jobPostings?.length ?? 0) === 0}
                >
                  <SparklesIcon className="size-4.5" />
                  {assessAllReadiness.isPending ? "Checking…" : "Check Readiness"}
                </Button>
              )}
              {!selecting && (
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Add job posting"
                  onClick={() => setJobBoardOpen(true)}
                >
                  <PlusIcon className="size-4.5" />
                  Add
                </Button>
              )}
            </ToolbarActions>
          </Toolbar>
        }
      >
        <div className="px-5 py-4">
          {isLoading ? (
            <div className="flex flex-col gap-1.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 rounded-control bg-well animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState placement="inline">
              <EmptyStateTitle>
                {q || hasActiveFilter ? "No matching postings" : "No job postings yet"}
              </EmptyStateTitle>
              {!q && !hasActiveFilter && (
                <>
                  <EmptyStateDescription>
                    Add a job posting to track requirements and application status.
                  </EmptyStateDescription>
                  <EmptyStateActions>
                    <Button variant="filled" onClick={() => setJobBoardOpen(true)}>
                      Add Job Posting
                    </Button>
                  </EmptyStateActions>
                </>
              )}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {pinnedJobs.length > 0 && (
                <div className="mb-3">
                  <Text variant="small-strong" color="tertiary" className="px-3 mb-1">
                    Pinned
                  </Text>
                  <div className="flex flex-col gap-0.5">
                    {pinnedJobs.map((job) => (
                      <JobRow
                        key={job.id}
                        job={job}
                        pinPending={setPinned.isPending}
                        onTogglePin={() => setPinned.mutate({ id: job.id, pinned: false })}
                        assessPending={
                          assessReadiness.isPending && assessReadiness.variables === job.id
                        }
                        onAssess={() => assessReadiness.mutate(job.id)}
                        onArchive={() => archiveJob.mutate(job.id)}
                        onClick={() => handleRowClick(job)}
                        selecting={selecting}
                        selected={selectedIds.has(job.id)}
                      />
                    ))}
                  </div>
                  <div className="border-t border-separator my-3" />
                </div>
              )}
              {remainingJobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  pinPending={setPinned.isPending}
                  onTogglePin={() => setPinned.mutate({ id: job.id, pinned: true })}
                  assessPending={assessReadiness.isPending && assessReadiness.variables === job.id}
                  onAssess={() => assessReadiness.mutate(job.id)}
                  onArchive={() => archiveJob.mutate(job.id)}
                  onClick={() => handleRowClick(job)}
                  selecting={selecting}
                  selected={selectedIds.has(job.id)}
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
