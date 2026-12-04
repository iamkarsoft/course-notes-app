import React from "react";
import {
  Sidebar,
  SidebarList,
  SidebarListItem,
  SidebarFooter,
  Toolbar,
  ToolbarRow,
  ToolbarActions,
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Text,
  toast,
} from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import {
  PlusIcon,
  BookOpenIcon,
  RouteIcon,
  RefreshCwIcon,
  SettingsIcon,
  HomeIcon,
  BriefcaseIcon,
  SparklesIcon,
  NewspaperIcon,
  ArchiveIcon,
  GripVerticalIcon,
  VideoIcon,
  Loader2Icon,
  GithubIcon,
} from "lucide-react";
import { useAllVideos } from "../lib/use-scrimba";
import { useNavigate, useLocation } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTopics, useAllBlogPosts, useArchivedTopics } from "../lib/use-courses";
import { usePaths, useArchivedPaths } from "../lib/use-paths";
import { useJobPostings, useArchivedJobPostings } from "../lib/use-job-board";
import type { LearningPathWithCounts } from "../lib/paths-api";
import type { TopicWithCounts } from "../lib/courses-api";
import type { JobPosting } from "../lib/job-board-api";
import { syncApi } from "../lib/sync-api";
import { githubBackupApi } from "../lib/github-backup-api";
import { NewTopicDialog } from "./new-topic-dialog";
import { NewPathDialog } from "./new-path-dialog";
import { useImportDialog } from "../lib/import-dialog-context";
import { useRoadmapImport } from "../lib/roadmap-import-context";
import { useJobBoard } from "../lib/job-board-context";
import { useSidebarOrder, type SidebarItemId } from "../lib/use-sidebar-order";
import { useDragReorder } from "../lib/use-drag-reorder";

/** Short relative time for the sidebar footer captions, e.g. "5m ago". */
function formatAgo(ms: number, now: number): string {
  const diff = Math.max(0, now - ms);
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function formatSyncedWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function TopicsSidebar() {
  const [newTopicOpen, setNewTopicOpen] = React.useState(false);
  const [newPathOpen, setNewPathOpen] = React.useState(false);
  const { setOpen: setImportOpen } = useImportDialog();
  const { setOpen: setRoadmapImportOpen } = useRoadmapImport();
  const { setOpen: setJobBoardOpen } = useJobBoard();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { data: topics } = useTopics();
  const { data: paths } = usePaths();
  const { data: jobPostings } = useJobPostings();
  const { data: blogPosts } = useAllBlogPosts();
  const { data: videos } = useAllVideos();
  const generatingVideos = videos?.filter((v) => v.status === "generating").length ?? 0;
  const { data: archivedTopics } = useArchivedTopics();
  const { data: archivedPaths } = useArchivedPaths();
  const { data: archivedJobPostings } = useArchivedJobPostings();

  const { data: syncStatus } = useQuery({
    queryKey: ["syncStatus"],
    queryFn: () => syncApi.getStatus(),
    refetchInterval: 15000,
  });

  const syncNowMutation = useMutation({
    mutationFn: () => syncApi.syncNow(),
    onSuccess: (status) => {
      queryClient.setQueryData(["syncStatus"], status);
      void queryClient.invalidateQueries();
      toast.success("Synced");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Sync failed");
    },
  });

  const { data: backupStatus } = useQuery({
    queryKey: ["githubBackupStatus"],
    queryFn: () => githubBackupApi.getStatus(),
    refetchInterval: 15000,
  });
  const backupReady = Boolean(backupStatus?.connected && backupStatus.owner && backupStatus.repo);

  // Re-renders every minute so the footer's "5m ago" captions stay current.
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const backUpMutation = useMutation({
    mutationFn: () => githubBackupApi.backUpNow(backupStatus!.owner!, backupStatus!.repo!),
    onSuccess: (status) => {
      queryClient.setQueryData(["githubBackupStatus"], status);
      toast.success("Backed up to GitHub");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/i, "")
          : "Backup failed",
      );
    },
  });

  // Backs up when a GitHub repo is set up; otherwise opens Settings to set one up.
  function handleBackUp() {
    if (backupReady) backUpMutation.mutate();
    else void window.glazeAPI.glaze.ipc.invoke("window:openSettings");
  }

  const pathname = location.pathname;
  const onHome = pathname === "/";
  const onTopics = pathname === "/topics" || pathname.startsWith("/topic/");
  const onPaths = pathname === "/paths" || pathname.startsWith("/path/");
  const onJobs = pathname === "/jobs" || pathname.startsWith("/job/");
  const onExplain = pathname === "/explain";
  const onBlogPosts = pathname === "/blog-posts";
  const onVideos = pathname === "/videos";
  const onArchived = pathname === "/archived";
  const archivedCountsLoaded =
    archivedTopics !== undefined &&
    archivedPaths !== undefined &&
    archivedJobPostings !== undefined;
  const archivedCount =
    (archivedTopics?.length ?? 0) +
    (archivedPaths?.length ?? 0) +
    (archivedJobPostings?.length ?? 0);

  const [sidebarOrder, setSidebarOrder] = useSidebarOrder();

  // Per-item render descriptor. Visibility matches the prior conditional-render rules so hidden
  // items (empty Job Board / Blog Posts / Archived) stay hidden — only their order is preserved.
  const items: Record<
    SidebarItemId,
    {
      title: string;
      icon: React.ReactNode;
      accessory?: React.ReactNode;
      selected: boolean;
      onClick: () => void;
      visible: boolean;
    }
  > = {
    home: {
      title: "Home",
      icon: <HomeIcon className="size-4 text-tertiary" />,
      selected: onHome,
      onClick: () => void navigate({ to: "/" }),
      visible: true,
    },
    topics: {
      title: "Topics",
      icon: <BookOpenIcon className="size-4 text-tertiary" />,
      accessory: topics && topics.length > 0 ? String(topics.length) : undefined,
      selected: onTopics,
      onClick: () => void navigate({ to: "/topics" }),
      visible: true,
    },
    paths: {
      title: "Learning Paths",
      icon: <RouteIcon className="size-4 text-tertiary" />,
      accessory: paths && paths.length > 0 ? String(paths.length) : undefined,
      selected: onPaths,
      onClick: () => void navigate({ to: "/paths" }),
      visible: true,
    },
    jobs: {
      title: "Job Board",
      icon: <BriefcaseIcon className="size-4 text-tertiary" />,
      accessory: jobPostings && jobPostings.length > 0 ? String(jobPostings.length) : undefined,
      selected: onJobs,
      onClick: () => void navigate({ to: "/jobs" }),
      visible: jobPostings === undefined || jobPostings.length > 0,
    },
    "blog-posts": {
      title: "Blog Posts",
      icon: <NewspaperIcon className="size-4 text-tertiary" />,
      accessory: blogPosts && blogPosts.length > 0 ? String(blogPosts.length) : undefined,
      selected: onBlogPosts,
      onClick: () => void navigate({ to: "/blog-posts" }),
      visible: blogPosts === undefined || blogPosts.length > 0,
    },
    videos: {
      title: "Videos",
      icon: <VideoIcon className="size-4 text-tertiary" />,
      // While anything is generating, show a spinner + how many are in progress instead of the total.
      accessory:
        generatingVideos > 0 ? (
          <span className="inline-flex items-center gap-1" title={`${generatingVideos} generating`}>
            <Loader2Icon className="size-3 animate-spin" />
            {generatingVideos}
          </span>
        ) : videos && videos.length > 0 ? (
          String(videos.length)
        ) : undefined,
      selected: onVideos,
      onClick: () => void navigate({ to: "/videos" }),
      visible: videos === undefined || videos.length > 0,
    },
    explain: {
      title: "Explain",
      icon: <SparklesIcon className="size-4 text-tertiary" />,
      selected: onExplain,
      onClick: () => void navigate({ to: "/explain" }),
      visible: true,
    },
    archived: {
      title: "Archived",
      icon: <ArchiveIcon className="size-4 text-tertiary" />,
      accessory: archivedCount > 0 ? String(archivedCount) : undefined,
      selected: onArchived,
      onClick: () => void navigate({ to: "/archived" }),
      visible: !archivedCountsLoaded || archivedCount > 0,
    },
  };

  const dragReorder = useDragReorder(sidebarOrder, (next) =>
    setSidebarOrder(next as SidebarItemId[]),
  );

  return (
    <>
      <Sidebar
        toolbar={
          <Toolbar>
            <ToolbarRow>
              <ToolbarActions>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Add"
                    className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 text-primary border border-transparent hover:bg-control-subtle hover:text-primary focus-visible:bg-control-subtle dimmable h-7 px-2 gap-1.5 [&_svg:not([class*='size-'])]:size-4 p-0 h-7 w-7 rounded-pill"
                  >
                    <PlusIcon className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem icon="plus" onSelect={() => setNewPathOpen(true)}>
                      New Learning Path
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="sparkles" onSelect={() => setRoadmapImportOpen(true)}>
                      Import Roadmap
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem icon="plus" onSelect={() => setNewTopicOpen(true)}>
                      New Topic
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="sparkles" onSelect={() => setImportOpen(true)}>
                      Import Learning Plan
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem icon="briefcase" onSelect={() => setJobBoardOpen(true)}>
                      Add Job Posting
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="transparent"
                  size="small"
                  iconOnly
                  aria-label="Settings"
                  onClick={() => void window.glazeAPI.glaze.ipc.invoke("window:openSettings")}
                >
                  <SettingsIcon className="size-4" />
                </Button>
              </ToolbarActions>
            </ToolbarRow>
          </Toolbar>
        }
        footer={
          syncStatus?.linked || backupReady ? (
            <SidebarFooter>
              <div className="flex gap-2">
                {syncStatus?.linked ? (
                  <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
                    <Button
                      variant="muted"
                      size="small"
                      className="w-full"
                      disabled={syncNowMutation.isPending}
                      onClick={() => syncNowMutation.mutate()}
                    >
                      <span className="relative inline-flex">
                        <RefreshCwIcon
                          className={cn("size-4", syncNowMutation.isPending && "animate-spin")}
                        />
                        {syncStatus.hasPendingChanges ? (
                          <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-support-red" />
                        ) : null}
                      </span>
                      Sync Now
                    </Button>
                    <Text
                      variant="small"
                      color="tertiary"
                      className="truncate max-w-full"
                      title={
                        syncStatus.lastSyncedAt
                          ? `Last synced ${formatSyncedWhen(syncStatus.lastSyncedAt)}`
                          : undefined
                      }
                    >
                      {syncStatus.lastSyncedAt
                        ? `Synced ${formatAgo(syncStatus.lastSyncedAt, now)}`
                        : "Not synced yet"}
                    </Text>
                  </div>
                ) : null}
                <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
                  <Button
                    variant="muted"
                    size="small"
                    className="w-full"
                    aria-label="Back up to GitHub"
                    disabled={backUpMutation.isPending}
                    onClick={handleBackUp}
                  >
                    {backUpMutation.isPending ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <GithubIcon className="size-4" />
                    )}
                    Back Up
                  </Button>
                  <Text
                    variant="small"
                    color="tertiary"
                    className="truncate max-w-full"
                    title={
                      backupReady && backupStatus?.lastBackupAt
                        ? `Last backed up ${formatSyncedWhen(backupStatus.lastBackupAt)}`
                        : undefined
                    }
                  >
                    {!backupReady
                      ? "Set up in Settings"
                      : backupStatus?.lastBackupAt
                        ? `Backed up ${formatAgo(backupStatus.lastBackupAt, now)}`
                        : "Not backed up yet"}
                  </Text>
                </div>
              </div>
            </SidebarFooter>
          ) : undefined
        }
      >
        <SidebarList>
          {sidebarOrder
            .filter((id) => items[id]?.visible)
            .map((id) => {
              const item = items[id];
              const isDragging = dragReorder.isDragging(id);
              const isOver = dragReorder.isOver(id);
              return (
                <SidebarListItem
                  key={id}
                  className={cn("group", isDragging && "opacity-40", isOver && "ring-1 ring-ring")}
                  selected={item.selected}
                  onClick={item.onClick}
                  icon={item.icon}
                  title={item.title}
                  accessory={
                    <div className="flex items-center gap-1">
                      {item.accessory != null && (
                        <span
                          className={cn(
                            "tabular-nums text-tertiary group-hover:opacity-0 transition-opacity",
                          )}
                        >
                          {item.accessory}
                        </span>
                      )}
                      {/* Drag handle rendered as a span (not a Button) so it isn't a nested
                          interactive element inside the SidebarListItem's root <button> —
                          nested buttons are invalid HTML and WebKit won't initiate an HTML5
                          drag from one. stopPropagation keeps a click on the grip from
                          navigating. */}
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Reorder ${item.title}`}
                        className={cn(
                          "inline-flex items-center justify-center h-7 w-7 -mr-1 rounded-md cursor-grab opacity-0 group-hover:opacity-100 transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                          isDragging && "cursor-grabbing",
                        )}
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        {...dragReorder.getHandleProps(id)}
                      >
                        <GripVerticalIcon className="size-3.5 text-tertiary" />
                      </span>
                    </div>
                  }
                  {...dragReorder.getDropZoneProps(id)}
                />
              );
            })}
        </SidebarList>
      </Sidebar>

      <NewTopicDialog open={newTopicOpen} onOpenChange={setNewTopicOpen} />
      <NewPathDialog open={newPathOpen} onOpenChange={setNewPathOpen} />
    </>
  );
}

function formatPathCounts(path: LearningPathWithCounts): string {
  const parts: string[] = [];
  if (path.sectionCount > 0)
    parts.push(`${path.sectionCount} ${path.sectionCount === 1 ? "section" : "sections"}`);
  parts.push(`${path.stepCount} ${path.stepCount === 1 ? "step" : "steps"}`);
  if (path.stepCount > 0) {
    parts.push(`${Math.round((path.completedStepCount / path.stepCount) * 100)}%`);
  }
  return parts.join(" · ");
}

export function formatPathSubtitle(path: LearningPathWithCounts): string {
  const counts = formatPathCounts(path);
  return path.sourceUrl ? `${path.sourceUrl} · ${counts}` : counts;
}

function formatCounts(
  courses: number,
  chapters: number,
  lessons: number,
  blogPosts: number,
): string {
  const parts: string[] = [];
  if (courses > 0) parts.push(`${courses} ${courses === 1 ? "course" : "courses"}`);
  if (chapters > 0) parts.push(`${chapters} ${chapters === 1 ? "chapter" : "chapters"}`);
  parts.push(`${lessons} ${lessons === 1 ? "lesson" : "lessons"}`);
  if (blogPosts > 0) parts.push(`${blogPosts} ${blogPosts === 1 ? "post" : "posts"}`);
  return parts.join(" · ");
}

export function formatTopicSubtitle(topic: TopicWithCounts): string {
  const counts = formatCounts(
    topic.courseCount,
    topic.chapterCount,
    topic.lessonCount,
    topic.blogPostCount,
  );
  return topic.source ? `${topic.source} · ${counts}` : counts;
}

export function formatJobSubtitle(job: JobPosting): string {
  const total = job.mustHave.length + job.niceToHave.length;
  const matched =
    job.mustHave.filter((s) => s.matched).length + job.niceToHave.filter((s) => s.matched).length;
  const match = `${matched}/${total} matched`;
  return job.company ? `${job.company} · ${match}` : match;
}
