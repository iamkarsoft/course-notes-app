import React from "react";
import {
  AlertDialog,
  Badge,
  Button,
  Callout,
  Checkbox,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldSet,
  Input,
  Label,
  List,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  Textarea,
  toast,
} from "@glaze/core/components";
import {
  ExternalLinkIcon,
  FileTextIcon,
  Loader2Icon,
  PlayIcon,
  PlayCircleIcon,
  Trash2Icon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import {
  ENTITY_LABEL,
  MAX_PROMPT_CHARS,
  formatDuration,
  scrimbaApi,
  MODE_LABELS,
  PRIVACY_LABELS,
  TEACHER_LABELS,
  formatScrimbaUsage,
  optionLabel,
  type ExplainerStatus,
  type VideoEntityType,
  type VideoExplainer,
} from "../lib/scrimba-api";
import {
  useAllVideos,
  useCreateVideo,
  useDeleteVideo,
  useScrimbaStatus,
  useTranscript,
  useVideoDraft,
  useVideos,
} from "../lib/use-scrimba";

export const STATUS_BADGE: Record<
  ExplainerStatus,
  { color: "yellow" | "green" | "red"; label: string }
> = {
  generating: { color: "yellow", label: "Generating" },
  ready: { color: "green", label: "Ready" },
  failed: { color: "red", label: "Failed" },
};

const DEFAULT_TEACHERS = ["eli5", "standard", "per", "tom", "lol", "professor", "tldr"];
const DEFAULT_MODES = ["landscape", "portrait", "square"];
const DEFAULT_PRIVACY = ["private", "unlisted", "public"];

export function describeVideo(video: VideoExplainer): string {
  if (video.status === "failed") return video.errorMessage ?? "Generation failed.";
  const parts = [
    optionLabel(TEACHER_LABELS, video.teacher),
    optionLabel(MODE_LABELS, video.mode),
    optionLabel(PRIVACY_LABELS, video.privacy),
  ];
  if (video.status === "ready" && video.durationMs) parts.push(formatDuration(video.durationMs));
  if (video.status === "generating") parts.push("usually takes a few minutes");
  else parts.push(new Date(video.createdAt).toLocaleDateString());
  return parts.filter(Boolean).join(" · ");
}

interface VideoLinksProps {
  entityType: VideoEntityType;
  entityId: string;
  /** `center` for centered heroes (paths); `start` for left-aligned content (blog posts). */
  align?: "center" | "start";
}

/**
 * Inline links to an item's Scrimba videos (ready ones open on Scrimba; in-progress ones show a
 * spinner). Renders nothing when the item has no ready or generating videos.
 */
export function VideoLinks({ entityType, entityId, align = "center" }: VideoLinksProps) {
  const { data: allVideos } = useAllVideos();
  const [playing, setPlaying] = React.useState<VideoExplainer | null>(null);
  const videos = (allVideos ?? []).filter(
    (v) => v.entityType === entityType && v.entityId === entityId && v.status !== "failed",
  );
  if (videos.length === 0) return null;

  return (
    <div
      className={
        align === "center"
          ? "flex items-center gap-1 flex-wrap justify-center max-w-full"
          : "flex items-center gap-1 flex-wrap justify-start max-w-full -ml-2 mb-3"
      }
    >
      {videos.map((video) =>
        video.status === "generating" ? (
          <Button
            key={video.id}
            variant="transparent"
            size="small"
            className="text-secondary"
            disabled
          >
            <Loader2Icon className="size-3.5 shrink-0 animate-spin" />
            Video explainer generating…
          </Button>
        ) : (
          <Button
            key={video.id}
            variant="transparent"
            size="small"
            className="text-accent max-w-full"
            title="Play video explainer"
            onClick={() => setPlaying(video)}
          >
            <PlayCircleIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              Watch: {video.title}
              {video.durationMs ? ` (${formatDuration(video.durationMs)})` : ""}
            </span>
          </Button>
        ),
      )}
      <VideoPlayerDialog video={playing} onClose={() => setPlaying(null)} />
    </div>
  );
}

const PLAYER_FRAME: Record<string, { size: "large" | "xl" | "2xl"; className: string }> = {
  landscape: { size: "2xl", className: "w-full aspect-video" },
  portrait: { size: "large", className: "h-[72vh] aspect-[9/16] mx-auto" },
  square: { size: "xl", className: "h-[68vh] aspect-square mx-auto" },
};

interface VideoPlayerDialogProps {
  /** Video to play; null keeps the player closed. */
  video: VideoExplainer | null;
  onClose: () => void;
}

/**
 * Plays a Scrimba explainer in-app via Scrimba's embed iframe (docs.scrimba.com/explain/embedding).
 * Private explainers only play for viewers they're shared with, so those get a hint to open on
 * scrimba.com instead.
 */
export function VideoPlayerDialog({ video, onClose }: VideoPlayerDialogProps) {
  const frame = PLAYER_FRAME[video?.mode ?? "landscape"] ?? PLAYER_FRAME.landscape;
  const { data: status } = useScrimbaStatus();
  const signedIn = status?.session?.connected ?? false;
  return (
    <Dialog
      open={video !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {video && (
        <DialogContent size={frame.size}>
          <DialogHeader>
            <DialogTitle variant="large-strong">{video.title}</DialogTitle>
            <DialogDescription>{describeVideo(video)}</DialogDescription>
          </DialogHeader>
          <DialogBody maxHeight="80vh">
            <div className="flex flex-col gap-3">
              {video.privacy === "private" && (
                <Callout
                  color="orange"
                  actions={
                    signedIn ? (
                      <Button
                        size="small"
                        variant="filled"
                        onClick={() => {
                          void scrimbaApi.playSignedIn(video.id).catch((error: unknown) => {
                            toast.error(
                              error instanceof Error ? error.message : "Couldn't open the video",
                            );
                          });
                        }}
                      >
                        Play Signed In
                      </Button>
                    ) : undefined
                  }
                >
                  This video is private, so Scrimba may only play it on scrimba.com while you're
                  signed in. Unlisted videos play here for anyone.
                </Callout>
              )}
              <div className={`${frame.className} rounded-card overflow-hidden bg-well`}>
                <iframe
                  src={video.url}
                  title={video.title}
                  className="size-full border-0"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                />
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="filled"
              onClick={() => void window.glazeAPI.shell.openExternal(video.url)}
            >
              Open on Scrimba
            </Button>
            <DialogClose asChild>
              <Button variant="accent">Done</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

interface GenerateVideoButtonProps {
  entityType: VideoEntityType;
  entityId: string;
  /**
   * `toolbar` = glass icon button for detail toolbars; `row` = small hover action in tree rows;
   * `compact` = small transparent button for toolbars that use those throughout.
   */
  variant?: "toolbar" | "row" | "compact";
  disabled?: boolean;
}

/**
 * Icon button that opens the Scrimba video explainer dialog for one topic/chapter/lesson/path.
 * Spins while a video for this item is generating.
 */
export function GenerateVideoButton({
  entityType,
  entityId,
  variant = "toolbar",
  disabled = false,
}: GenerateVideoButtonProps) {
  const [open, setOpen] = React.useState(false);
  const { data: allVideos } = useAllVideos();
  const generating =
    allVideos?.some(
      (v) => v.entityType === entityType && v.entityId === entityId && v.status === "generating",
    ) ?? false;
  const label = generating
    ? `Video generating for this ${ENTITY_LABEL[entityType]}`
    : `Generate video explainer for this ${ENTITY_LABEL[entityType]}`;
  const Icon = generating ? Loader2Icon : VideoIcon;
  return (
    <>
      {variant === "toolbar" ? (
        <Button
          variant="glass"
          size="large"
          iconOnly
          aria-label={label}
          title={generating ? "Video generating…" : "Generate video"}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          <Icon className={generating ? "size-4.5 animate-spin" : "size-4.5"} />
        </Button>
      ) : (
        <Button
          variant="transparent"
          size="small"
          iconOnly
          aria-label={label}
          title={generating ? "Video generating…" : "Generate video"}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          <Icon
            className={`${variant === "compact" ? "size-4" : "size-3.5 text-tertiary"}${
              generating ? " animate-spin" : ""
            }`}
          />
        </Button>
      )}
      {open && (
        <VideoExplainerDialog
          entityType={entityType}
          entityId={entityId}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </>
  );
}

interface VideoExplainerDialogProps {
  entityType: VideoEntityType;
  entityId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function VideoExplainerDialog({
  entityType,
  entityId,
  open,
  onOpenChange,
}: VideoExplainerDialogProps) {
  const status = useScrimbaStatus();
  const draft = useVideoDraft(entityType, entityId);
  const videos = useVideos(entityType, entityId);
  const createVideo = useCreateVideo();

  // null = untouched, so the script follows the freshly built draft until the user edits it.
  const [prompt, setPrompt] = React.useState<string | null>(null);
  const [teacher, setTeacher] = React.useState("eli5");
  const [mode, setMode] = React.useState("landscape");
  // Unlisted by default: Scrimba's embed player only plays unlisted/public videos for viewers
  // who aren't signed in, which includes the in-app player.
  const [privacy, setPrivacy] = React.useState("unlisted");
  const [language, setLanguage] = React.useState("");
  const [attachNotes, setAttachNotes] = React.useState(true);
  const [removeWatermark, setRemoveWatermark] = React.useState(false);
  const [transcriptId, setTranscriptId] = React.useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<VideoExplainer | null>(null);
  const [playing, setPlaying] = React.useState<VideoExplainer | null>(null);
  // One key per intended video so a retried request never creates a duplicate.
  const idempotencyKey = React.useRef(crypto.randomUUID());

  const hasKey = status.data?.hasKey ?? false;
  const account = status.data?.account ?? null;
  const isPro = account?.tierName.toLowerCase() === "pro";
  const promptValue = prompt ?? draft.data?.prompt ?? "";
  const notesChars = draft.data?.notesChars ?? 0;
  const kind = ENTITY_LABEL[entityType];
  const transcriptVideo = videos.data?.find((v) => v.id === transcriptId) ?? null;

  async function handleGenerate() {
    try {
      await createVideo.mutateAsync({
        entityType,
        entityId,
        prompt: promptValue.trim(),
        teacher,
        mode,
        privacy,
        language: language.trim() || null,
        attachNotes: attachNotes && notesChars > 0,
        watermark: isPro && removeWatermark ? false : null,
        idempotencyKey: idempotencyKey.current,
      });
      idempotencyKey.current = crypto.randomUUID();
      toast.success("Generating video — you'll get a notification when it's ready");
    } catch {
      // useCreateVideo surfaces the error as a toast.
    }
  }

  function openVideo(video: VideoExplainer) {
    void window.glazeAPI.shell.openExternal(video.url);
  }

  const canGenerate =
    hasKey && !draft.isLoading && promptValue.trim().length > 0 && !createVideo.isPending;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle variant="large-strong">
              Video Explainer{draft.data ? ` — ${draft.data.entityName}` : ""}
            </DialogTitle>
            <DialogDescription>
              Scrimba turns this {kind}'s content into a narrated video explaining what you'll
              learn.
            </DialogDescription>
          </DialogHeader>
          <DialogBody maxHeight="64vh">
            <div className="flex flex-col gap-4">
              {status.isLoading ? (
                <div className="h-9 rounded-card bg-well animate-pulse" />
              ) : !hasKey ? (
                <Callout
                  color="orange"
                  actions={
                    <Button
                      size="small"
                      variant="filled"
                      onClick={() => void window.glazeAPI.glaze.ipc.invoke("window:openSettings")}
                    >
                      Open Settings
                    </Button>
                  }
                >
                  Add your Scrimba API key in Settings → AI Agent Keys to generate videos.
                </Callout>
              ) : status.data?.accountError ? (
                <Callout color="red">{status.data.accountError}</Callout>
              ) : account ? (
                <Text variant="small" color="secondary">
                  {account.accountName} · {formatScrimbaUsage(account)}
                </Text>
              ) : null}

              <FieldSet>
                <Field
                  label="Script"
                  description={`Built from this ${kind}'s outline — edit it to focus the video.`}
                  orientation="vertical"
                >
                  {draft.isLoading ? (
                    <div className="h-[184px] rounded-control bg-well animate-pulse" />
                  ) : (
                    <Textarea
                      value={promptValue}
                      onChange={(e) => setPrompt(e.target.value)}
                      rows={8}
                      maxLength={MAX_PROMPT_CHARS}
                      disabled={!hasKey}
                    />
                  )}
                </Field>
                <Text variant="small" color="tertiary" className="tabular-nums -mt-2 text-right">
                  {promptValue.length.toLocaleString()} / {MAX_PROMPT_CHARS.toLocaleString()}
                </Text>

                <Field label="Teacher" description="Voice and style of the narration.">
                  <Select value={teacher} onValueChange={setTeacher} disabled={!hasKey}>
                    <SelectTrigger variant="filled">
                      <SelectValue placeholder="Teacher" />
                    </SelectTrigger>
                    <SelectContent>
                      {(account?.teachers ?? DEFAULT_TEACHERS).map((t) => (
                        <SelectItem key={t} value={t}>
                          {optionLabel(TEACHER_LABELS, t)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field label="Format">
                  <RadioGroup value={mode} onValueChange={setMode} orientation="horizontal">
                    {(account?.modes ?? DEFAULT_MODES).map((m) => (
                      <Label key={m}>
                        <RadioGroupItem value={m} disabled={!hasKey} />
                        {optionLabel(MODE_LABELS, m)}
                      </Label>
                    ))}
                  </RadioGroup>
                </Field>

                <Field
                  label="Privacy"
                  description="Unlisted and public videos play here in the app. Private ones only play on scrimba.com while signed in."
                >
                  <RadioGroup value={privacy} onValueChange={setPrivacy} orientation="horizontal">
                    {(account?.privacy ?? DEFAULT_PRIVACY).map((p) => (
                      <Label key={p}>
                        <RadioGroupItem value={p} disabled={!hasKey} />
                        {optionLabel(PRIVACY_LABELS, p)}
                      </Label>
                    ))}
                  </RadioGroup>
                </Field>

                <Field label="Language" description="Leave blank to match the script.">
                  <Input
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    placeholder="e.g. en, es, pt-BR"
                    className="w-40"
                    disabled={!hasKey}
                  />
                </Field>

                <div className="flex flex-col gap-2">
                  <Label>
                    <Checkbox
                      checked={attachNotes && notesChars > 0}
                      onCheckedChange={(checked) => setAttachNotes(checked === true)}
                      disabled={!hasKey || notesChars === 0}
                    />
                    {notesChars > 0
                      ? `Attach ${entityType === "explainChat" ? "the full chat" : "my notes"} (${notesChars.toLocaleString()} characters) so the video can draw on ${entityType === "explainChat" ? "it" : "them"}`
                      : `No notes in this ${kind} to attach`}
                  </Label>
                  {isPro && (
                    <Label>
                      <Checkbox
                        checked={removeWatermark}
                        onCheckedChange={(checked) => setRemoveWatermark(checked === true)}
                      />
                      Remove Scrimba watermark
                    </Label>
                  )}
                </div>
              </FieldSet>

              <div className="flex flex-col gap-2">
                <Text variant="strong">Videos for this {kind}</Text>
                {videos.isLoading ? (
                  <div className="h-12 rounded-card bg-well animate-pulse" />
                ) : !videos.data?.length ? (
                  <Text variant="small" color="secondary">
                    No videos yet.
                  </Text>
                ) : (
                  <List.Root items={videos.data} getItemKey={(v) => v.id}>
                    {videos.data.map((video) => (
                      <List.Item key={video.id} item={video}>
                        <List.ItemIcon>
                          <VideoIcon className="size-4.5 text-secondary" />
                        </List.ItemIcon>
                        <List.ItemContent>
                          <List.ItemTitle>{video.title}</List.ItemTitle>
                          <List.ItemDescription>{describeVideo(video)}</List.ItemDescription>
                        </List.ItemContent>
                        <List.ItemAccessory>
                          <div className="flex items-center gap-1">
                            <Badge color={STATUS_BADGE[video.status].color}>
                              {STATUS_BADGE[video.status].label}
                            </Badge>
                            <Button
                              variant="transparent"
                              size="small"
                              iconOnly
                              aria-label="Play video"
                              title="Play"
                              disabled={video.status !== "ready"}
                              onClick={() => setPlaying(video)}
                            >
                              <PlayIcon className="size-3.5 text-secondary" />
                            </Button>
                            <Button
                              variant="transparent"
                              size="small"
                              iconOnly
                              aria-label="Open video on Scrimba"
                              title="Open on Scrimba"
                              onClick={() => openVideo(video)}
                            >
                              <ExternalLinkIcon className="size-3.5 text-secondary" />
                            </Button>
                            <Button
                              variant="transparent"
                              size="small"
                              iconOnly
                              aria-label="Show transcript"
                              title="Transcript"
                              disabled={video.status !== "ready"}
                              onClick={() => setTranscriptId(video.id)}
                            >
                              <FileTextIcon className="size-3.5 text-secondary" />
                            </Button>
                            <Button
                              variant="transparent"
                              size="small"
                              iconOnly
                              aria-label="Delete video"
                              title="Delete"
                              onClick={() => setPendingDelete(video)}
                            >
                              <Trash2Icon className="size-3.5 text-secondary" />
                            </Button>
                          </div>
                        </List.ItemAccessory>
                      </List.Item>
                    ))}
                  </List.Root>
                )}
              </div>

              {transcriptId && (
                <TranscriptPanel
                  videoId={transcriptId}
                  title={transcriptVideo?.title ?? null}
                  onClose={() => setTranscriptId(null)}
                />
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="filled">Close</Button>
            </DialogClose>
            <Button variant="accent" onClick={handleGenerate} disabled={!canGenerate}>
              {createVideo.isPending ? "Starting…" : "Generate Video"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteVideoDialog
        video={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onDeleted={(id) => {
          if (transcriptId === id) setTranscriptId(null);
        }}
      />
      <VideoPlayerDialog video={playing} onClose={() => setPlaying(null)} />
    </>
  );
}

interface TranscriptPanelProps {
  videoId: string;
  title: string | null;
  onClose?: () => void;
}

/** Narration of a ready video (cached after the first load). */
export function TranscriptPanel({ videoId, title, onClose }: TranscriptPanelProps) {
  const transcript = useTranscript(videoId);
  return (
    <div className="flex flex-col gap-2 rounded-card bg-well p-3">
      <div className="flex items-center gap-2">
        <Text variant="strong" truncate className="flex-1 min-w-0">
          Transcript{title ? ` — ${title}` : ""}
        </Text>
        {onClose && (
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Close transcript"
            onClick={onClose}
          >
            <XIcon className="size-3.5 text-secondary" />
          </Button>
        )}
      </div>
      {transcript.isLoading ? (
        <Text variant="small" color="secondary">
          Loading transcript…
        </Text>
      ) : transcript.error ? (
        <Text variant="small" color="red">
          {transcript.error instanceof Error
            ? transcript.error.message
            : "Failed to load transcript"}
        </Text>
      ) : (
        <div className="flex flex-col gap-2">
          {(transcript.data ?? []).map((entry) => (
            <div key={entry.index} className="flex flex-col gap-0.5">
              {entry.title && <Text variant="small-strong">{entry.title}</Text>}
              <Text variant="small" color="secondary">
                {entry.text}
              </Text>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface DeleteVideoDialogProps {
  /** Video to confirm deleting; null keeps the dialog closed. */
  video: VideoExplainer | null;
  onClose: () => void;
  onDeleted?: (id: string) => void;
}

export function DeleteVideoDialog({ video, onClose, onDeleted }: DeleteVideoDialogProps) {
  const deleteVideo = useDeleteVideo();

  async function handleConfirm() {
    if (!video) return;
    await deleteVideo.mutateAsync(video.id);
    onDeleted?.(video.id);
    onClose();
  }

  return (
    <AlertDialog
      open={video !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`Delete "${video?.title ?? "video"}"?`}
      description="The video is deleted from Scrimba too. It still counts toward this month's limit."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
