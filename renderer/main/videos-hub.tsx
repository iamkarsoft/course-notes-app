import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertDialog,
  Badge,
  Button,
  Callout,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  EmptyStateDescription,
  EmptyStateTitle,
  Field,
  FieldSet,
  Input,
  ScrollArea,
  SegmentedControl,
  SegmentedControlItem,
  Status,
  Text,
  toast,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarSearchButton,
  ToolbarTitle,
} from "@glaze/core/components";
import {
  ChevronDownIcon,
  LinkIcon,
  ListChecksIcon,
  Loader2Icon,
  RefreshCwIcon,
  VideoIcon,
} from "lucide-react";
import {
  ENTITY_LABEL,
  scrimbaApi,
  TEACHER_LABELS,
  formatDuration,
  optionLabel,
  type ExplainerStatus,
  type VideoListItem,
} from "../lib/scrimba-api";
import {
  useAddVideoByLink,
  useAllVideos,
  useDeleteVideos,
  useRefreshVideos,
  useScrimbaStatus,
  useSyncVideos,
} from "../lib/use-scrimba";
import { findSnippetInFields } from "../lib/search-snippet";
import { HubListRow } from "./hub-list-row";
import {
  DeleteVideoDialog,
  TranscriptPanel,
  VideoPlayerDialog,
  describeVideo,
} from "./video-explainer-dialog";

type StatusFilter = "all" | ExplainerStatus;

interface VideoRow {
  video: VideoListItem;
  /** Transcript excerpt shown instead of the subtitle when only the transcript matched. */
  snippet: string | null;
}

/** Where a video was generated: in this app, or elsewhere on the Scrimba account. */
function videoTag(video: VideoListItem): { label: string; color: "secondary" | "purple" } {
  return video.entityType === "external"
    ? { label: "External", color: "purple" }
    : { label: "In App", color: "secondary" };
}

/** Videos found by reading Scrimba's pages can only be deleted there, and would just reappear here. */
function canDelete(video: VideoListItem): boolean {
  return video.discoveredVia !== "profile" && video.discoveredVia !== "session";
}

function VideoTag({ video }: { video: VideoListItem }) {
  const tag = videoTag(video);
  return <Badge color={tag.color}>{tag.label}</Badge>;
}

function kindLabel(video: VideoListItem): string {
  const label = ENTITY_LABEL[video.entityType];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function transcriptText(video: VideoListItem): string {
  return (video.transcript ?? []).map((e) => `${e.title} ${e.text}`).join(" ");
}

function formatSubtitle(video: VideoListItem): string {
  const source =
    video.entityType === "external"
      ? ""
      : `${kindLabel(video)}: ${video.entityName}${video.entityExists ? "" : " (deleted)"}`;
  if (video.status === "failed") {
    return [source, video.errorMessage ?? "Generation failed"].filter(Boolean).join(" · ");
  }
  const parts = [source, optionLabel(TEACHER_LABELS, video.teacher)];
  if (video.status === "ready" && video.durationMs) parts.push(formatDuration(video.durationMs));
  parts.push(
    video.status === "generating"
      ? `started ${new Date(video.createdAt).toLocaleTimeString(undefined, { timeStyle: "short" })}`
      : new Date(video.createdAt).toLocaleDateString(),
  );
  return parts.filter(Boolean).join(" · ");
}

function StatusAccessory({ status }: { status: ExplainerStatus }) {
  if (status === "generating") return <Status variant="loading">Generating</Status>;
  if (status === "failed") return <Status variant="error">Failed</Status>;
  return null;
}

/** All Scrimba video explainers across topics, chapters, lessons, and learning paths. */
export function VideosHub() {
  const [searchValue, setSearchValue] = React.useState("");
  const [filter, setFilter] = React.useState<StatusFilter>("all");
  const [selected, setSelected] = React.useState<VideoListItem | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<VideoListItem | null>(null);
  const [playing, setPlaying] = React.useState<VideoListItem | null>(null);
  const [selecting, setSelecting] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const deleteVideos = useDeleteVideos();
  const navigate = useNavigate();
  const { data: videos, isLoading } = useAllVideos();
  const sync = useSyncVideos();
  const refresh = useRefreshVideos();
  const refreshing = sync.isFetching || refresh.isPending;
  const { data: scrimbaStatus } = useScrimbaStatus();
  const showSignIn = Boolean(scrimbaStatus?.hasKey && !scrimbaStatus.session?.connected);

  function handleSignIn() {
    void scrimbaApi.signIn().catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Couldn't open the Scrimba sign-in");
    });
  }
  const addVideo = useAddVideoByLink();
  const [addOpen, setAddOpen] = React.useState(false);
  const [addLink, setAddLink] = React.useState("");
  const [addTitle, setAddTitle] = React.useState("");

  function handleAddOpenChange(open: boolean) {
    setAddOpen(open);
    if (!open) {
      setAddLink("");
      setAddTitle("");
    }
  }

  // Dialog's onConfirm closes on success and stays open on a rejected promise.
  async function handleAddConfirm() {
    const video = await addVideo.mutateAsync({ link: addLink.trim(), title: addTitle.trim() });
    toast.success(`Added "${video.title}"`);
  }

  const counts = React.useMemo(() => {
    const c = { all: 0, generating: 0, ready: 0, failed: 0 };
    for (const v of videos ?? []) {
      c.all += 1;
      c[v.status] += 1;
    }
    return c;
  }, [videos]);

  const q = searchValue.trim().toLowerCase();
  const filtered = React.useMemo<VideoRow[]>(() => {
    const list = (videos ?? []).filter((v) => filter === "all" || v.status === filter);
    if (!q) return list.map((video) => ({ video, snippet: null }));
    return list.flatMap((video): VideoRow[] => {
      const direct = [
        video.title,
        video.entityName,
        ENTITY_LABEL[video.entityType],
        optionLabel(TEACHER_LABELS, video.teacher),
        videoTag(video).label,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
      if (direct) return [{ video, snippet: null }];
      const snippet = findSnippetInFields(q, [["Transcript", transcriptText(video)]]);
      return snippet ? [{ video, snippet }] : [];
    });
  }, [videos, filter, q]);

  // Only videos still visible under the current search/filter count as selected.
  const selectedVisible = filtered
    .filter(({ video }) => selectedIds.has(video.id))
    .map((r) => r.video);
  const allVisibleSelected = filtered.length > 0 && selectedVisible.length === filtered.length;
  const deletableSelected = selectedVisible.filter(canDelete);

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

  function handleOpenSelected() {
    for (const video of selectedVisible) openOnScrimba(video);
  }

  async function handleCopySelectedLinks() {
    try {
      await navigator.clipboard.writeText(
        selectedVisible.map((v) => `${v.title}: ${v.url}`).join("\n"),
      );
      toast.success(
        `Copied ${selectedVisible.length} link${selectedVisible.length === 1 ? "" : "s"}`,
      );
    } catch {
      toast.error("Couldn't copy the links");
    }
  }

  async function handleDeleteSelected() {
    await deleteVideos.mutateAsync(deletableSelected.map((v) => v.id));
    if (selected && deletableSelected.some((v) => v.id === selected.id)) setSelected(null);
    exitSelection();
  }

  // Keep the detail dialog in sync with live status updates.
  const selectedLive = selected ? (videos?.find((v) => v.id === selected.id) ?? null) : null;

  function openOnScrimba(video: VideoListItem) {
    void window.glazeAPI.shell.openExternal(video.url);
  }

  function goToSource(video: VideoListItem) {
    if (!video.entityExists) return;
    if ((video.entityType === "path" || video.entityType === "section") && video.pathId) {
      void navigate({ to: "/path/$pathId", params: { pathId: video.pathId } });
    } else if (video.entityType === "job") {
      void navigate({ to: "/job/$jobId", params: { jobId: video.entityId } });
    } else if (video.entityType === "explainChat") {
      void navigate({ to: "/explain", search: { chat: video.entityId } });
    } else if (video.entityType === "blogPost" && video.topicId) {
      void navigate({
        to: "/topic/$topicId/blogpost/$postId",
        params: { topicId: video.topicId, postId: video.entityId },
      });
    } else if (video.entityType === "lesson" && video.topicId) {
      void navigate({
        to: "/topic/$topicId/lesson/$lessonId",
        params: { topicId: video.topicId, lessonId: video.entityId },
      });
    } else if (video.topicId) {
      void navigate({ to: "/topic/$topicId", params: { topicId: video.topicId } });
    }
  }

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Videos</ToolbarTitle>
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
                        allVisibleSelected
                          ? new Set()
                          : new Set(filtered.map(({ video }) => video.id)),
                      )
                    }
                  >
                    {allVisibleSelected ? "Deselect All" : "Select All"}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label="Actions for selected videos"
                      disabled={selectedVisible.length === 0 || deleteVideos.isPending}
                      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                    >
                      {deleteVideos.isPending ? "Deleting…" : "Actions"}
                      <ChevronDownIcon className="size-3.5 text-secondary" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem icon="safari" onSelect={handleOpenSelected}>
                        Open on Scrimba
                      </DropdownMenuItem>
                      <DropdownMenuItem icon="link" onSelect={() => void handleCopySelectedLinks()}>
                        Copy Links
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        icon="trash"
                        color="red"
                        disabled={deletableSelected.length === 0}
                        onSelect={() => setBulkDeleteOpen(true)}
                      >
                        {deletableSelected.length > 0
                          ? `Delete ${deletableSelected.length}`
                          : "Delete"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button variant="accent" size="large" onClick={exitSelection}>
                    Done
                  </Button>
                </>
              ) : (
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Select videos"
                  disabled={(videos?.length ?? 0) === 0}
                  onClick={() => setSelecting(true)}
                >
                  <ListChecksIcon className="size-4.5" />
                  Select
                </Button>
              )}
              <Button
                variant="glass"
                size="large"
                iconOnly
                aria-label="Add video by link"
                title="Add by link"
                onClick={() => setAddOpen(true)}
              >
                <LinkIcon className="size-4.5" />
              </Button>
              <Button
                variant="glass"
                size="large"
                iconOnly
                aria-label="Refresh videos from Scrimba"
                title="Refresh from Scrimba"
                disabled={refreshing}
                onClick={() => refresh.mutate()}
              >
                <RefreshCwIcon className={refreshing ? "size-4.5 animate-spin" : "size-4.5"} />
              </Button>
            </ToolbarActions>
          </Toolbar>
        }
      >
        <div className="px-5 py-4 flex flex-col gap-3">
          {showSignIn && (
            <Callout
              actions={
                <Button size="small" variant="filled" onClick={handleSignIn}>
                  Sign In
                </Button>
              }
            >
              {scrimbaStatus?.session?.expired
                ? "Your Scrimba sign-in expired. Sign in again to include private videos made on scrimba.com."
                : "Sign in to Scrimba to include private videos made on scrimba.com. Close the sign-in window once you're signed in."}
            </Callout>
          )}
          {sync.error && (
            <Callout color="orange">
              Couldn't refresh from Scrimba, so this list may be out of date.{" "}
              {sync.error instanceof Error ? sync.error.message : ""}
            </Callout>
          )}
          <SegmentedControl
            value={filter}
            onValueChange={(value: string) => value && setFilter(value as StatusFilter)}
            aria-label="Filter videos by status"
            className="self-start"
          >
            <SegmentedControlItem value="all">All {counts.all}</SegmentedControlItem>
            <SegmentedControlItem value="generating">
              Generating {counts.generating}
            </SegmentedControlItem>
            <SegmentedControlItem value="ready">Ready {counts.ready}</SegmentedControlItem>
            <SegmentedControlItem value="failed">Failed {counts.failed}</SegmentedControlItem>
          </SegmentedControl>

          {isLoading ? (
            <div className="flex flex-col gap-1.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 rounded-control bg-well animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState placement="inline">
              <EmptyStateTitle>
                {q || filter !== "all" ? "No matching videos" : "No videos yet"}
              </EmptyStateTitle>
              {!q && filter === "all" && (
                <EmptyStateDescription>
                  Use the video button on any topic, chapter, lesson, or learning path to create a
                  Scrimba video explainer.
                </EmptyStateDescription>
              )}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map(({ video, snippet }) => (
                <ContextMenu key={video.id}>
                  <ContextMenuTrigger asChild>
                    <div>
                      <HubListRow
                        icon={
                          selecting ? (
                            // Visual only — the whole row toggles selection.
                            <Checkbox
                              checked={selectedIds.has(video.id)}
                              tabIndex={-1}
                              aria-label={`Select ${video.title}`}
                              className="pointer-events-none"
                            />
                          ) : video.status === "generating" ? (
                            <Loader2Icon className="size-4 text-tertiary animate-spin" />
                          ) : (
                            <VideoIcon className="size-4 text-tertiary" />
                          )
                        }
                        title={video.title}
                        subtitle={snippet ?? formatSubtitle(video)}
                        accessory={
                          <div className="flex items-center gap-2">
                            <StatusAccessory status={video.status} />
                            <VideoTag video={video} />
                          </div>
                        }
                        className={
                          selecting && selectedIds.has(video.id) ? "bg-control-subtle" : undefined
                        }
                        onClick={() =>
                          selecting
                            ? toggleSelected(video.id)
                            : video.status === "ready"
                              ? setPlaying(video)
                              : setSelected(video)
                        }
                      />
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem
                      icon="play.circle"
                      disabled={video.status !== "ready"}
                      onSelect={() => setPlaying(video)}
                    >
                      Play
                    </ContextMenuItem>
                    <ContextMenuItem icon="safari" onSelect={() => openOnScrimba(video)}>
                      Open on Scrimba
                    </ContextMenuItem>
                    <ContextMenuItem icon="doc.text" onSelect={() => setSelected(video)}>
                      Details & Transcript
                    </ContextMenuItem>
                    {video.entityType !== "external" && (
                      <ContextMenuItem
                        icon="arrow.right.circle"
                        disabled={!video.entityExists}
                        onSelect={() => goToSource(video)}
                      >
                        {`Go to ${ENTITY_LABEL[video.entityType]}`}
                      </ContextMenuItem>
                    )}
                    {canDelete(video) && <ContextMenuSeparator />}
                    {canDelete(video) && (
                      <ContextMenuItem
                        icon="trash"
                        color="red"
                        onSelect={() => setPendingDelete(video)}
                      >
                        Delete Video
                      </ContextMenuItem>
                    )}
                  </ContextMenuContent>
                </ContextMenu>
              ))}
            </div>
          )}
        </div>
      </ScrollArea>

      {selectedLive && (
        <Dialog open onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent size="large">
            <DialogHeader>
              <DialogTitle variant="large-strong">{selectedLive.title}</DialogTitle>
              <DialogDescription>
                {selectedLive.entityType === "external"
                  ? "From your Scrimba account"
                  : `${kindLabel(selectedLive)}: ${selectedLive.entityName}${selectedLive.entityExists ? "" : " (deleted)"}`}
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <VideoTag video={selectedLive} />
                  {selectedLive.status === "ready" ? (
                    <Status variant="success">Ready</Status>
                  ) : (
                    <StatusAccessory status={selectedLive.status} />
                  )}
                  <Text variant="small" color="secondary">
                    {describeVideo(selectedLive)}
                  </Text>
                </div>
                {selectedLive.status === "ready" ? (
                  <TranscriptPanel videoId={selectedLive.id} title={null} />
                ) : selectedLive.status === "generating" ? (
                  <Text variant="small" color="secondary">
                    Scrimba is still generating this video. You'll get a notification when it's
                    ready.
                  </Text>
                ) : null}
              </div>
            </DialogBody>
            <DialogFooter className="justify-between">
              {canDelete(selectedLive) ? (
                <Button variant="filled" onClick={() => setPendingDelete(selectedLive)}>
                  Delete
                </Button>
              ) : (
                <span />
              )}
              <div className="flex flex-row gap-2">
                {selectedLive.entityType !== "external" && (
                  <Button
                    variant="filled"
                    disabled={!selectedLive.entityExists}
                    onClick={() => {
                      setSelected(null);
                      goToSource(selectedLive);
                    }}
                  >
                    Go to {ENTITY_LABEL[selectedLive.entityType]}
                  </Button>
                )}
                {selectedLive.status === "ready" ? (
                  <Button
                    variant="accent"
                    onClick={() => {
                      setSelected(null);
                      setPlaying(selectedLive);
                    }}
                  >
                    Play
                  </Button>
                ) : (
                  <Button variant="accent" onClick={() => openOnScrimba(selectedLive)}>
                    Open on Scrimba
                  </Button>
                )}
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <VideoPlayerDialog video={playing} onClose={() => setPlaying(null)} />

      <Dialog
        open={addOpen}
        onOpenChange={handleAddOpenChange}
        title="Add Video by Link"
        description="For videos that don't appear automatically, such as private ones made on scrimba.com."
        confirmLabel="Add Video"
        confirmDisabled={!addLink.trim()}
        onConfirm={handleAddConfirm}
      >
        <FieldSet>
          <Field label="Explainer link" orientation="vertical">
            <Input
              value={addLink}
              onChange={(e) => setAddLink(e.target.value)}
              placeholder="https://scrimba.com/explain/guide0…"
              autoFocus
            />
          </Field>
          <Field
            label="Title"
            description="Needed only if Scrimba won't share the video's details."
            orientation="vertical"
          >
            <Input
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              placeholder="Optional"
            />
          </Field>
        </FieldSet>
      </Dialog>

      <AlertDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${deletableSelected.length} video${deletableSelected.length === 1 ? "" : "s"}?`}
        description={`They're deleted from Scrimba too, and still count toward this month's limit.${
          selectedVisible.length > deletableSelected.length
            ? ` ${selectedVisible.length - deletableSelected.length} found on scrimba.com can only be deleted there and will be skipped.`
            : ""
        }`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={handleDeleteSelected}
      />

      <DeleteVideoDialog
        video={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={(id) => {
          if (selected?.id === id) setSelected(null);
        }}
      />
    </div>
  );
}
