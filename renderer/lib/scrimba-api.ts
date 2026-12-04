// Typed IPC client for Scrimba Explain video explainers (scrimba:* backend handlers).

export type VideoEntityType =
  | "topic"
  | "chapter"
  | "lesson"
  | "path"
  | "section"
  | "blogPost"
  | "job"
  | "explainChat";
/** `external` = found on the Scrimba account but not made from an item in this app. */
export type VideoRecordType = VideoEntityType | "external";
export type ExplainerStatus = "generating" | "ready" | "failed";

export const MAX_PROMPT_CHARS = 12_000;

export interface ScrimbaAccount {
  accountId: string;
  accountName: string;
  keyPrefix: string;
  tierName: string;
  explainersPerMonth: number;
  concurrentGenerations: number;
  used: number;
  remaining: number;
  resetsAt: string | null;
  teachers: string[];
  modes: string[];
  privacy: string[];
}

export interface ScrimbaSessionStatus {
  connected: boolean;
  userId: string | null;
  expired: boolean;
}

export interface ScrimbaStatus {
  hasKey: boolean;
  account: ScrimbaAccount | null;
  accountError: string | null;
  session?: ScrimbaSessionStatus;
}

export interface VideoExplainer {
  id: string;
  entityType: VideoRecordType;
  entityId: string;
  entityName: string;
  title: string;
  url: string;
  status: ExplainerStatus;
  errorMessage: string | null;
  mode: string;
  privacy: string;
  teacher: string;
  language: string | null;
  videoUrl: string | null;
  durationMs: number | null;
  createdAt: number;
  finishedAt: number | null;
  /** Cached narration once ready (searchable in the Videos hub). */
  transcript?: TranscriptEntry[] | null;
  /** How an `external` video was found. */
  discoveredVia?: "api" | "profile" | "session" | "link";
}

export interface VideoListItem extends VideoExplainer {
  topicId: string | null;
  pathId: string | null;
  entityExists: boolean;
}

export interface VideoFinishedEvent {
  id: string;
  title: string;
  entityName: string;
  url: string;
  status: ExplainerStatus;
  errorMessage: string | null;
}

export const ENTITY_LABEL: Record<VideoRecordType, string> = {
  external: "Scrimba",
  topic: "topic",
  chapter: "chapter",
  lesson: "lesson",
  path: "learning path",
  section: "section",
  blogPost: "blog post",
  job: "job posting",
  explainChat: "chat",
};

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export interface VideoDraft {
  entityName: string;
  prompt: string;
  notesChars: number;
}

export interface CreateVideoInput {
  entityType: VideoEntityType;
  entityId: string;
  prompt: string;
  teacher: string;
  mode: string;
  privacy: string;
  language: string | null;
  attachNotes: boolean;
  watermark: boolean | null;
  idempotencyKey: string;
}

export interface TranscriptEntry {
  index: number;
  slide: number;
  title: string;
  text: string;
}

export const TEACHER_LABELS: Record<string, string> = {
  eli5: "Explain like I'm 5",
  standard: "Standard",
  per: "Per",
  tom: "Tom",
  lol: "Funny",
  professor: "Professor",
  tldr: "TL;DR",
};

export const MODE_LABELS: Record<string, string> = {
  landscape: "Landscape",
  portrait: "Portrait",
  square: "Square",
};

export const PRIVACY_LABELS: Record<string, string> = {
  private: "Private",
  unlisted: "Unlisted",
  public: "Public",
};

export function optionLabel(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

/** "Pro plan · 88 of 100 videos left this month" */
export function formatScrimbaUsage(account: ScrimbaAccount): string {
  const plan = `${account.tierName.charAt(0).toUpperCase()}${account.tierName.slice(1)} plan`;
  const resets = account.resetsAt
    ? ` · resets ${new Date(account.resetsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
    : "";
  return `${plan} · ${account.remaining} of ${account.explainersPerMonth} videos left this month${resets}`;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const scrimbaApi = {
  getStatus(): Promise<ScrimbaStatus> {
    return invoke<ScrimbaStatus>("scrimba:getStatus");
  },

  setApiKey(apiKey: string): Promise<ScrimbaStatus> {
    return invoke<ScrimbaStatus>("scrimba:setApiKey", { apiKey });
  },

  clearApiKey(): Promise<void> {
    return invoke<void>("scrimba:clearApiKey");
  },

  getDraft(entityType: VideoEntityType, entityId: string): Promise<VideoDraft> {
    return invoke<VideoDraft>("scrimba:getDraft", { entityType, entityId });
  },

  listVideos(entityType: VideoEntityType, entityId: string): Promise<VideoExplainer[]> {
    return invoke<VideoExplainer[]>("scrimba:listVideos", { entityType, entityId });
  },

  listAllVideos(): Promise<VideoListItem[]> {
    return invoke<VideoListItem[]>("scrimba:listAllVideos");
  },

  addVideoByLink(input: { link: string; title: string }): Promise<VideoExplainer> {
    return invoke<VideoExplainer>("scrimba:addVideoByLink", input);
  },

  syncVideos(force = false): Promise<{ synced: boolean; remoteCount: number }> {
    return invoke<{ synced: boolean; remoteCount: number }>("scrimba:syncVideos", { force });
  },

  signIn(): Promise<void> {
    return invoke<void>("scrimba:signIn");
  },

  signOut(): Promise<void> {
    return invoke<void>("scrimba:signOut");
  },

  playSignedIn(id: string): Promise<void> {
    return invoke<void>("scrimba:playSignedIn", { id });
  },

  createVideo(input: CreateVideoInput): Promise<VideoExplainer> {
    return invoke<VideoExplainer>("scrimba:createVideo", input);
  },

  getTranscript(id: string): Promise<TranscriptEntry[]> {
    return invoke<TranscriptEntry[]>("scrimba:getTranscript", { id });
  },

  deleteVideo(id: string): Promise<void> {
    return invoke<void>("scrimba:deleteVideo", { id });
  },
};
