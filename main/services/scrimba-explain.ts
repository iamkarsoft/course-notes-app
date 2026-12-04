/**
 * Scrimba Explain service
 *
 * Generates narrated video explainers for a topic, chapter, lesson, or learning path via the
 * Scrimba Explain API (https://scrimba.com/api/v1, docs: https://docs.scrimba.com/explain/api).
 * The prompt ("script") is built from the entity's outline; the entity's lesson/step notes can
 * optionally be attached as markdown files. Generation is asynchronous on Scrimba's side, so
 * created explainers are recorded locally in `userData/video-explainers.json` (keyed by the
 * entity they were made for) and a background poller refreshes in-progress ones, broadcasting
 * `scrimba:videosChanged` and posting a system notification when a video finishes.
 */

import * as fs from "fs";
import * as path from "path";

import { app, ipcMain, logger, Notification, shell } from "@glaze/core/backend";

import { getScrimbaApiKey, hasScrimbaApiKey } from "./ai-settings.js";
import {
  getSessionStatus,
  scanSignedInExplainers,
  type ScannedExplainer,
} from "./scrimba-session.js";
import { getBlogPost, getDatabase, getLesson, getTopicTree, type TopicTree } from "./courses-db.js";
import { getPathTree, type PathStep } from "./paths-db.js";
import { getJobPosting, type JobSkill } from "./job-board-db.js";
import { getExplainConversation, type ExplainChatMessage } from "./explain-chat.js";

const API_BASE = "https://scrimba.com/api/v1";
/** Scrimba's prompt limit. */
export const MAX_PROMPT_CHARS = 12_000;
/** Scrimba's per-file limit for text attachments, and the max attachment count. */
const MAX_ATTACHMENT_CHARS = 30_000;
const MAX_ATTACHMENTS = 5;
const POLL_INTERVAL_MS = 15_000;
/** Safety cap on account listing (100 videos per page). */
const MAX_LIST_PAGES = 50;
/** Per-sync limit on transcript fetches, so backfilling stays well inside Scrimba's rate limits. */
const BACKFILL_PER_SYNC = 5;
/** The signed-in scan loads a whole page, so routine syncs run it at most this often. */
const SESSION_SCAN_INTERVAL_MS = 10 * 60_000;

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

export type VideoEntityType =
  | "topic"
  | "chapter"
  | "lesson"
  | "path"
  | "section"
  | "blogPost"
  | "job"
  | "explainChat";
export type ExplainerStatus = "generating" | "ready" | "failed";

/** `external` = found on the Scrimba account but not made from an item in this app. */
export type VideoRecordType = VideoEntityType | "external";

export const VIDEO_ENTITY_TYPES: VideoEntityType[] = [
  "topic",
  "chapter",
  "lesson",
  "path",
  "section",
  "blogPost",
  "job",
  "explainChat",
];
export const DEFAULT_TEACHERS = ["eli5", "standard", "per", "tom", "lol", "professor", "tldr"];
export const DEFAULT_MODES = ["landscape", "portrait", "square"];
export const DEFAULT_PRIVACY = ["private", "unlisted", "public"];

export interface ScrimbaAccount {
  /** Profile id, as in scrimba.com/<id>:explainers. */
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

/**
 * `api` = Scrimba's list, `profile` = the public profile page, `session` = the signed-in page,
 * `link` = pasted by the user.
 */
export type VideoDiscovery = "api" | "profile" | "session" | "link";

export interface VideoExplainer {
  /** Scrimba explainer id. */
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
  /** Narration, cached once the video is ready so the Videos hub can search it offline. */
  transcript?: TranscriptEntry[] | null;
  /** How an `external` video was found; decides when a sync may drop it. Unset means `api`. */
  discoveredVia?: VideoDiscovery;
}

/** A video plus where its source item lives now, for the all-videos hub. */
export interface VideoListItem extends VideoExplainer {
  /** Owning topic for topic/chapter/lesson/blog-post videos (null for paths or deleted items). */
  topicId: string | null;
  /** Owning learning path for path/section videos (null otherwise). */
  pathId: string | null;
  /** False when the item it was made for has since been deleted. */
  entityExists: boolean;
}

/** Broadcast as `scrimba:videoFinished` when a generating video becomes ready or fails. */
export interface VideoFinishedEvent {
  id: string;
  title: string;
  entityName: string;
  url: string;
  status: ExplainerStatus;
  errorMessage: string | null;
}

export interface VideoDraft {
  entityName: string;
  prompt: string;
  /** Size of the notes that would be attached; 0 when the entity has no notes. */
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
  /** `false` removes the watermark (Pro only); null leaves Scrimba's default. */
  watermark: boolean | null;
  idempotencyKey: string;
}

export interface TranscriptEntry {
  index: number;
  slide: number;
  title: string;
  text: string;
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

interface ApiError {
  error?: { code?: string; message?: string };
}

interface ApiExplainer {
  id: string;
  url: string;
  status: ExplainerStatus;
  error: { code?: string; message?: string } | null;
  title: string | null;
  mode: string;
  privacy: string;
  language: string | null;
  created_at: string;
  finished_at: string | null;
  video_url: string | null;
  duration_ms?: number;
}

interface ApiMe {
  account?: { id?: string; alias?: string; name?: string };
  key?: { prefix?: string };
  tier?: {
    name?: string;
    concurrent_generations?: number;
    explainers_per_month?: number;
  };
  explainers?: { used?: number; remaining?: number; resets_at?: string | null };
  teachers?: string[];
  modes?: string[];
  privacy?: string[];
}

class ScrimbaError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

function friendlyError(status: number, body: unknown, retryAfter: string | null): ScrimbaError {
  const err = (body as ApiError | null)?.error;
  const code = err?.code ?? null;
  const apiMessage = err?.message;
  let message: string;
  switch (code ?? String(status)) {
    case "unauthorized":
    case "401":
      message = "Scrimba rejected the API key. Check it in Settings → AI Agent Keys.";
      break;
    case "pro_required":
      message = "That option needs a Scrimba Pro plan.";
      break;
    case "quota_exceeded":
      message = "You've used all of this month's Scrimba videos.";
      break;
    case "too_many_running":
      message =
        "Scrimba is already generating as many videos as your plan allows. Wait for one to finish.";
      break;
    case "rate_limited":
      message = `Too many requests to Scrimba. Try again${retryAfter ? ` in ${retryAfter}s` : " shortly"}.`;
      break;
    case "too_large":
      message =
        "The request is too large for Scrimba. Shorten the script or turn off attached notes.";
      break;
    case "busy":
      message = "Scrimba is busy right now. Try again in a moment.";
      break;
    default:
      message = apiMessage ? `Scrimba: ${apiMessage}` : `Scrimba request failed (HTTP ${status}).`;
  }
  return new ScrimbaError(message, status, code);
}

async function scrimbaFetch<T>(
  apiPath: string,
  init: FetchInit = {},
  apiKeyOverride?: string,
): Promise<T> {
  const apiKey = apiKeyOverride ?? (await getScrimbaApiKey());
  if (!apiKey) {
    throw new Error("Add your Scrimba API key in Settings → AI Agent Keys first.");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${apiPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch (error) {
    logger.error("scrimba", `Network error calling ${apiPath}`, error);
    throw new Error("Couldn't reach Scrimba. Check your internet connection.");
  }

  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const error = friendlyError(res.status, body, res.headers.get("retry-after"));
    logger.warn("scrimba", `${init.method ?? "GET"} ${apiPath} failed`, {
      status: res.status,
      code: error.code,
    });
    throw error;
  }
  return body as T;
}

function mapAccount(me: ApiMe): ScrimbaAccount {
  return {
    accountId: me.account?.id ?? "",
    accountName: me.account?.name || me.account?.alias || "Scrimba account",
    keyPrefix: me.key?.prefix ?? "",
    tierName: me.tier?.name ?? "free",
    explainersPerMonth: me.tier?.explainers_per_month ?? 0,
    concurrentGenerations: me.tier?.concurrent_generations ?? 1,
    used: me.explainers?.used ?? 0,
    remaining: me.explainers?.remaining ?? 0,
    resetsAt: me.explainers?.resets_at ?? null,
    teachers: me.teachers?.length ? me.teachers : DEFAULT_TEACHERS,
    modes: me.modes?.length ? me.modes : DEFAULT_MODES,
    privacy: me.privacy?.length ? me.privacy : DEFAULT_PRIVACY,
  };
}

/** Fetches the account, plan, usage, and accepted option values. Pass `apiKey` to validate a new key. */
export async function getScrimbaAccount(apiKey?: string): Promise<ScrimbaAccount> {
  return mapAccount(await scrimbaFetch<ApiMe>("/me", {}, apiKey));
}

// ---------------------------------------------------------------------------
// Local store of created explainers
// ---------------------------------------------------------------------------

interface StoreFile {
  explainers: VideoExplainer[];
}

function storePath(): string {
  return path.join(app.getPath("userData"), "video-explainers.json");
}

async function readStore(): Promise<StoreFile> {
  try {
    const parsed = JSON.parse(
      await fs.promises.readFile(storePath(), "utf-8"),
    ) as Partial<StoreFile>;
    return { explainers: Array.isArray(parsed.explainers) ? parsed.explainers : [] };
  } catch {
    return { explainers: [] };
  }
}

// Serialize read-modify-write cycles so the poller and user actions never clobber each other.
let storeQueue: Promise<unknown> = Promise.resolve();

function updateStore<T>(fn: (store: StoreFile) => T | Promise<T>): Promise<T> {
  const run = storeQueue.then(async () => {
    const store = await readStore();
    const result = await fn(store);
    await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
    await fs.promises.writeFile(storePath(), JSON.stringify(store, null, 2), "utf-8");
    return result;
  });
  storeQueue = run.catch(() => undefined);
  return run;
}

function applyApiExplainer(record: VideoExplainer, api: ApiExplainer): VideoExplainer {
  return {
    ...record,
    title: api.title || record.title,
    url: api.url || record.url,
    status: api.status,
    errorMessage: api.error?.message ?? null,
    mode: api.mode ?? record.mode,
    privacy: api.privacy ?? record.privacy,
    language: api.language ?? record.language,
    videoUrl: api.video_url ?? null,
    durationMs: api.duration_ms ? api.duration_ms : record.durationMs,
    finishedAt: api.finished_at ? Date.parse(api.finished_at) : null,
  };
}

export async function listVideos(
  entityType: VideoEntityType,
  entityId: string,
): Promise<VideoExplainer[]> {
  const store = await readStore();
  return store.explainers
    .filter((e) => e.entityType === entityType && e.entityId === entityId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

function resolveEntity(record: VideoExplainer): {
  topicId: string | null;
  pathId: string | null;
  exists: boolean;
} {
  const resolved = resolveEntityBase(record);
  return { pathId: null, ...resolved };
}

function resolveEntityBase(record: VideoExplainer): {
  topicId: string | null;
  pathId?: string | null;
  exists: boolean;
} {
  const db = getDatabase();
  switch (record.entityType) {
    case "external":
      return { topicId: null, exists: false };
    case "topic": {
      const row = db.prepare("SELECT id FROM topics WHERE id = ?").get(record.entityId);
      return { topicId: row ? record.entityId : null, exists: Boolean(row) };
    }
    case "section": {
      const row = db
        .prepare("SELECT path_id FROM path_sections WHERE id = ?")
        .get(record.entityId) as { path_id: string } | undefined;
      return { topicId: null, pathId: row?.path_id ?? null, exists: Boolean(row) };
    }
    case "chapter":
    case "lesson":
    case "blogPost": {
      const table =
        record.entityType === "chapter"
          ? "chapters"
          : record.entityType === "lesson"
            ? "lessons"
            : "blog_posts";
      const row = db.prepare(`SELECT topic_id FROM ${table} WHERE id = ?`).get(record.entityId) as
        | { topic_id: string }
        | undefined;
      return { topicId: row?.topic_id ?? null, exists: Boolean(row) };
    }
    case "path": {
      const row = db.prepare("SELECT id FROM learning_paths WHERE id = ?").get(record.entityId);
      return { topicId: null, pathId: row ? record.entityId : null, exists: Boolean(row) };
    }
    case "job": {
      const row = db.prepare("SELECT id FROM job_postings WHERE id = ?").get(record.entityId);
      return { topicId: null, exists: Boolean(row) };
    }
    case "explainChat": {
      const row = db
        .prepare("SELECT id FROM explain_conversations WHERE id = ?")
        .get(record.entityId);
      return { topicId: null, exists: Boolean(row) };
    }
  }
}

/** Every recorded video, generating first, then newest first. */
export async function listAllVideos(): Promise<VideoListItem[]> {
  const store = await readStore();
  return store.explainers
    .map((record) => {
      const { topicId, pathId, exists } = resolveEntity(record);
      return { ...record, topicId, pathId, entityExists: exists };
    })
    .sort((a, b) => {
      const aGen = a.status === "generating" ? 0 : 1;
      const bGen = b.status === "generating" ? 0 : 1;
      return aGen - bGen || b.createdAt - a.createdAt;
    });
}

interface ApiExplainerList {
  explainers?: ApiExplainer[];
  next_cursor?: string | null;
}

function externalRecord(api: ApiExplainer, discoveredVia: VideoDiscovery): VideoExplainer {
  const base: VideoExplainer = {
    discoveredVia,
    id: api.id,
    entityType: "external",
    entityId: api.id,
    entityName: "Scrimba",
    title: "Untitled explainer",
    url: api.url,
    status: api.status,
    errorMessage: null,
    mode: api.mode,
    privacy: api.privacy,
    teacher: "", // Scrimba's API doesn't report which teacher a video used.
    language: api.language,
    videoUrl: null,
    durationMs: null,
    createdAt: Date.parse(api.created_at) || Date.now(),
    finishedAt: null,
  };
  return applyApiExplainer(base, api);
}

interface FoundExplainer extends ProfileExplainer {
  privacy: string;
  durationMs: number | null;
  via: VideoDiscovery;
}

let lastSessionScanAt = 0;

/** Runs the signed-in scan when connected and due. An empty result is treated as a failed read. */
async function scanSessionIfDue(
  accountId: string,
  accountName: string,
  options: { force?: boolean; afterSignIn?: boolean },
): Promise<ScannedExplainer[] | null> {
  if (!options.afterSignIn && !(await getSessionStatus()).connected) return null;
  const due = Date.now() - lastSessionScanAt >= SESSION_SCAN_INTERVAL_MS;
  if (!options.force && !options.afterSignIn && !due) return null;
  lastSessionScanAt = Date.now();
  const items = await scanSignedInExplainers(accountId, accountName);
  return items?.length ? items : null;
}

/** Applies the signed-in page's privacy and length to an external video. */
function mergeScanned(record: VideoExplainer, item: ScannedExplainer | undefined): VideoExplainer {
  if (!item || record.entityType !== "external") return record;
  const privacy = item.privacy ?? record.privacy;
  const durationMs = record.durationMs ?? item.durationMs;
  if (privacy === record.privacy && durationMs === record.durationMs) return record;
  return { ...record, privacy, durationMs };
}

interface ProfileExplainer {
  id: string;
  title: string;
  createdAt: number;
  mode: string;
  language: string | null;
}

/** Bytes after an id to search for its `_pub` title and `synopsis` keys. */
const PROFILE_HEADER_BYTES = 400;
/** Bytes after `synopsis` to search for the record's remaining fields. */
const PROFILE_TAIL_BYTES = 1000;

/**
 * Reads finished explainers out of the MessagePack data behind a Scrimba profile page. Lesson
 * embeds also carry `guide0…` ids but have no `_pub` title followed by `synopsis`, so they're skipped.
 */
function parseProfileExplainers(data: Buffer): ProfileExplainer[] {
  const text = data.toString("latin1");
  const results = new Map<string, ProfileExplainer>();
  for (const match of text.matchAll(/guide0[a-z0-9]+/g)) {
    const start = match.index + match[0].length;
    const head = text.slice(start, start + PROFILE_HEADER_BYTES);
    const pub = head.indexOf("_pub");
    const synopsis = head.indexOf("synopsis");
    if (pub < 0 || synopsis < pub) continue;

    // `_pub`, two field bytes, a MessagePack string header + title, then the `synopsis` key's header.
    const rawTitle = head.slice(pub + 6, synopsis - 1);
    const header = rawTitle.charCodeAt(0);
    const headerSize = header >= 0xa0 && header <= 0xbf ? 1 : header === 0xd9 ? 2 : 0;
    if (!headerSize) continue;
    const title = Buffer.from(rawTitle.slice(headerSize), "latin1").toString("utf8").trim();
    if (!title) continue;

    const tailStart = start + synopsis;
    const tail = text.slice(tailStart, tailStart + PROFILE_TAIL_BYTES);
    const next = tail.indexOf("guide0");
    const fields = next >= 0 ? tail.slice(0, next) : tail;
    if (!fields.includes("finalized")) continue;

    // The first uint32 (0xce) after the id is its creation time, in seconds.
    const stamp = head.indexOf("\xce");
    const seconds =
      stamp >= 0 && stamp < pub
        ? Buffer.from(head.slice(stamp + 1, stamp + 5), "latin1").readUInt32BE(0)
        : 0;
    results.set(match[0], {
      id: match[0],
      title,
      createdAt: seconds > 1_600_000_000 ? seconds * 1000 : Date.now(),
      mode: fields.match(/mode[\xa0-\xbf](landscape|portrait|square)/)?.[1] ?? "landscape",
      language: fields.match(/language[\xa0-\xbf]([A-Za-z-]+)/)?.[1] ?? null,
    });
  }
  return [...results.values()];
}

/**
 * Explainers on the account's public profile, which unlike `GET /explainers` includes ones made on
 * scrimba.com. This is the page's own undocumented data feed, so any failure just returns null and
 * the sync carries on with the API list. Private explainers never appear here.
 */
async function fetchProfileExplainers(accountId: string): Promise<ProfileExplainer[] | null> {
  try {
    const res = await fetch(
      `https://scrimba.com/op/pub/${encodeURIComponent(accountId)}/data?v=1`,
      { headers: { Accept: "*/*" } },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseProfileExplainers(Buffer.from(await res.arrayBuffer()));
  } catch (error) {
    logger.warn("scrimba", "Couldn't read the public profile", { error: String(error) });
    return null;
  }
}

function bookmarkRecord(
  fields: Pick<VideoExplainer, "id" | "title" | "mode" | "privacy" | "language" | "createdAt">,
  discoveredVia: VideoDiscovery,
): VideoExplainer {
  return {
    ...fields,
    discoveredVia,
    entityType: "external",
    entityId: fields.id,
    entityName: "Scrimba",
    url: `https://scrimba.com/explain/${fields.id}`,
    status: "ready",
    errorMessage: null,
    teacher: "",
    videoUrl: null,
    durationMs: null,
    finishedAt: null,
  };
}

/** The API's details for one explainer, or null when it won't share them (site-made or not ours). */
async function fetchExplainerIfShared(id: string): Promise<ApiExplainer | null> {
  try {
    return await scrimbaFetch<ApiExplainer>(`/explainers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ScrimbaError && (error.status === 404 || error.status === 403)) {
      return null;
    }
    throw error;
  }
}

/**
 * Adds an explainer from a pasted scrimba.com link, for videos no listing can surface (private
 * ones made on the site). Uses the API's details when available, otherwise saves it as a bookmark
 * with the given title. Link-added videos are never dropped by a sync.
 */
export async function addVideoByLink(link: string, title: string | null): Promise<VideoExplainer> {
  const id = link.match(/guide0[a-z0-9]+/)?.[0];
  if (!id) {
    throw new Error("That doesn't look like an explainer link. It should contain guide0…");
  }
  if ((await readStore()).explainers.some((e) => e.id === id)) {
    throw new Error("That video is already in your list.");
  }

  const api = await fetchExplainerIfShared(id);
  if (!api && !title) {
    throw new Error("Scrimba's API won't share this video's details. Add a title to save it.");
  }
  const record = api
    ? { ...externalRecord(api, "link"), title: title || api.title || "Untitled explainer" }
    : bookmarkRecord(
        {
          id,
          title: title ?? "",
          mode: "landscape",
          privacy: "private",
          language: null,
          createdAt: Date.now(),
        },
        "link",
      );

  await updateStore((store) => {
    store.explainers.push(record);
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
  ensureVideoPolling();
  void backfillVideoDetails().catch((error) => {
    logger.warn("scrimba", "Video backfill failed", { error: String(error) });
  });
  return record;
}

/**
 * Merges the account's explainers into the local store: `GET /explainers` for API-created ones,
 * plus the public profile for site-made ones the API list excludes. Private site-made videos are
 * in neither, so those need `addVideoByLink`. Videos made in this app keep their source item;
 * status stays with the poller so finished-video notifications still fire.
 */
export async function syncRemoteVideos(
  options: { force?: boolean; afterSignIn?: boolean } = {},
): Promise<{ synced: boolean; remoteCount: number }> {
  if (!(await hasScrimbaApiKey())) return { synced: false, remoteCount: 0 };

  const remote: ApiExplainer[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const query = new URLSearchParams({ limit: "100" });
    if (cursor) query.set("cursor", cursor);
    const data: ApiExplainerList = await scrimbaFetch<ApiExplainerList>(`/explainers?${query}`);
    remote.push(...(data.explainers ?? []));
    cursor = data.next_cursor ?? null;
    if (!cursor) break;
  }
  const complete = cursor === null;
  const remoteById = new Map(remote.map((api) => [api.id, api]));

  let accountId = "";
  let accountName = "";
  try {
    ({ accountId, accountName } = await getScrimbaAccount());
  } catch (error) {
    logger.warn("scrimba", "Couldn't load the account", { error: String(error) });
  }
  const profile = accountId ? await fetchProfileExplainers(accountId) : null;
  const scanned = accountId ? await scanSessionIfDue(accountId, accountName, options) : null;
  const profileIds = new Set((profile ?? []).map((p) => p.id));
  const scannedById = new Map((scanned ?? []).map((item) => [item.id, item]));

  // Everything the feeds found, with the signed-in page's details taking priority.
  const found = new Map<string, FoundExplainer>();
  for (const item of profile ?? []) {
    found.set(item.id, { ...item, privacy: "public", durationMs: null, via: "profile" });
  }
  for (const item of scanned ?? []) {
    const prior = found.get(item.id);
    found.set(item.id, {
      id: item.id,
      title: item.title || prior?.title || "Untitled explainer",
      createdAt: item.createdAt ?? prior?.createdAt ?? Date.now(),
      mode: prior?.mode ?? "landscape",
      language: prior?.language ?? null,
      privacy: item.privacy ?? prior?.privacy ?? "private",
      durationMs: item.durationMs,
      via: prior?.via ?? "session",
    });
  }

  // Details for newly found videos, when the API will share them.
  const storedIds = new Set((await readStore()).explainers.map((e) => e.id));
  const newFound = [...found.values()].filter((p) => !storedIds.has(p.id) && !remoteById.has(p.id));
  const shared = new Map<string, ApiExplainer>();
  for (const item of newFound) {
    try {
      const api = await fetchExplainerIfShared(item.id);
      if (api) shared.set(item.id, api);
    } catch (error) {
      logger.warn("scrimba", "Failed to fetch explainer details", {
        id: item.id,
        error: String(error),
      });
    }
  }

  let changed = false;
  await updateStore((store) => {
    store.explainers = store.explainers.flatMap((stored) => {
      const record = mergeScanned(stored, scannedById.get(stored.id));
      if (record !== stored) changed = true;
      const api = remoteById.get(record.id);
      if (!api) {
        // App-made records stay: they may belong to a previous key.
        if (record.entityType !== "external") return [record];
        const via = record.discoveredVia ?? "api";
        const inFeed = profileIds.has(record.id) || scannedById.has(record.id);
        const feedUnavailable =
          via === "profile" ? profile === null : via === "session" ? scanned === null : !complete;
        if (via === "link" || inFeed || feedUnavailable) return [record];
        changed = true;
        return [];
      }
      const title = api.title || record.title;
      const videoUrl = api.video_url ?? record.videoUrl;
      if (
        title === record.title &&
        api.privacy === record.privacy &&
        videoUrl === record.videoUrl
      ) {
        return [record];
      }
      changed = true;
      return [{ ...record, title, privacy: api.privacy, videoUrl }];
    });
    const known = new Set(store.explainers.map((e) => e.id));
    for (const api of remote) {
      if (known.has(api.id)) continue;
      store.explainers.push(externalRecord(api, "api"));
      known.add(api.id);
      changed = true;
    }
    for (const item of newFound) {
      if (known.has(item.id)) continue;
      const api = shared.get(item.id);
      store.explainers.push(
        api
          ? { ...externalRecord(api, item.via), title: api.title || item.title }
          : { ...bookmarkRecord(item, item.via), durationMs: item.durationMs },
      );
      known.add(item.id);
      changed = true;
    }
  });
  logger.info("scrimba", "Synced account videos", {
    fromApi: remote.length,
    fromProfile: profile?.length ?? null,
    fromSession: scanned?.length ?? null,
    newlyFound: newFound.length,
  });

  if (changed) ipcMain.broadcast("scrimba:videosChanged", {});
  ensureVideoPolling();
  void backfillVideoDetails().catch((error) => {
    logger.warn("scrimba", "Video backfill failed", { error: String(error) });
  });
  return { synced: true, remoteCount: remote.length };
}

/**
 * Caches transcripts (for search) and durations (the list endpoint omits them) a few videos at a
 * time, so a large account fills in gradually across syncs.
 */
async function backfillVideoDetails(): Promise<void> {
  const pending = (await readStore()).explainers
    .filter((e) => e.status === "ready" && e.transcript == null)
    .slice(0, BACKFILL_PER_SYNC);
  if (!pending.length) return;

  const updates = new Map<string, { transcript: TranscriptEntry[]; durationMs?: number }>();
  for (const record of pending) {
    try {
      const transcript = await fetchTranscript(record.id);
      const api =
        record.durationMs === null
          ? await scrimbaFetch<ApiExplainer>(`/explainers/${encodeURIComponent(record.id)}`)
          : null;
      updates.set(record.id, { transcript, durationMs: api?.duration_ms || undefined });
    } catch (error) {
      if (error instanceof ScrimbaError && (error.status === 404 || error.status === 403)) {
        // No transcript available; store it empty so it isn't retried every sync.
        updates.set(record.id, { transcript: [] });
      } else if (error instanceof ScrimbaError && error.status === 429) {
        break;
      } else {
        logger.warn("scrimba", "Failed to backfill video", { id: record.id, error: String(error) });
      }
    }
  }
  if (!updates.size) return;

  await updateStore((store) => {
    for (const record of store.explainers) {
      const update = updates.get(record.id);
      if (!update) continue;
      record.transcript = update.transcript;
      if (update.durationMs) record.durationMs = update.durationMs;
    }
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
}

export async function findVideo(id: string): Promise<VideoExplainer | null> {
  return (await readStore()).explainers.find((e) => e.id === id) ?? null;
}

/** After sign-out: drops videos only the signed-in page could see. */
export async function removeSessionVideos(): Promise<void> {
  await updateStore((store) => {
    store.explainers = store.explainers.filter((e) => e.discoveredVia !== "session");
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
}

export async function deleteVideo(id: string): Promise<void> {
  try {
    await scrimbaFetch<unknown>(`/explainers/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    // Already gone on Scrimba's side — still drop the local record.
    if (!(error instanceof ScrimbaError && (error.status === 404 || error.status === 403))) {
      throw error;
    }
  }
  await updateStore((store) => {
    store.explainers = store.explainers.filter((e) => e.id !== id);
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
}

async function fetchTranscript(id: string): Promise<TranscriptEntry[]> {
  const data = await scrimbaFetch<{ entries?: TranscriptEntry[] }>(
    `/explainers/${encodeURIComponent(id)}/transcript`,
  );
  return (data.entries ?? []).map((e) => ({
    index: e.index,
    slide: e.slide,
    title: e.title ?? "",
    text: e.text ?? "",
  }));
}

/** Returns the cached transcript, fetching (and caching) it the first time. */
export async function getTranscript(id: string): Promise<TranscriptEntry[]> {
  const cached = (await readStore()).explainers.find((e) => e.id === id)?.transcript;
  if (cached?.length) return cached;
  const entries = await fetchTranscript(id);
  await updateStore((store) => {
    const record = store.explainers.find((e) => e.id === id);
    if (record) record.transcript = entries;
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
  return entries;
}

// ---------------------------------------------------------------------------
// Prompt + notes built from app content
// ---------------------------------------------------------------------------

interface EntitySource {
  entityName: string;
  prompt: string;
  notes: string;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function lessonNotesSection(lesson: TopicTree["lessons"][number]): string {
  const parts: string[] = [];
  if (lesson.type === "markdown" && lesson.content.trim()) parts.push(lesson.content.trim());
  if (lesson.type === "link" && lesson.content.trim())
    parts.push(`Lesson link: ${lesson.content.trim()}`);
  if (lesson.notes.trim()) parts.push(`Notes: ${lesson.notes.trim()}`);
  return parts.length ? `## ${lesson.name}\n\n${parts.join("\n\n")}` : "";
}

function lessonLine(lesson: TopicTree["lessons"][number], indent = ""): string {
  return `${indent}- ${lesson.name}${lesson.tags.length ? ` (${lesson.tags.join(", ")})` : ""}`;
}

const VIDEO_GOAL =
  "Walk through the key ideas in a sensible learning order, explain why each one matters, and show how they build on each other. Finish with a short recap of what I'll be able to do afterwards.";

function buildTopicSource(topicId: string): EntitySource {
  const tree = getTopicTree(topicId);
  const { topic } = tree;
  const lines: string[] = [
    `Create a video explainer that gives me an overview of what I'll learn in the topic "${topic.name}".`,
  ];
  if (topic.description.trim()) lines.push("", topic.description.trim());
  lines.push("", VIDEO_GOAL);

  if (tree.courses.length) {
    lines.push("", "Courses:");
    for (const c of tree.courses) lines.push(`- ${c.name}${c.provider ? ` (${c.provider})` : ""}`);
  }
  const chapters = tree.chapters;
  if (chapters.length) {
    lines.push("", "Outline:");
    for (const chapter of chapters) {
      lines.push(`- ${chapter.name}`);
      for (const lesson of tree.lessons.filter((l) => l.chapterId === chapter.id)) {
        lines.push(lessonLine(lesson, "  "));
      }
    }
  }
  const loose = tree.lessons.filter((l) => l.chapterId === null);
  if (loose.length) {
    lines.push("", chapters.length ? "Other lessons:" : "Lessons:");
    for (const lesson of loose) lines.push(lessonLine(lesson));
  }

  const notes: string[] = [];
  for (const c of tree.courses)
    if (c.notes.trim()) notes.push(`## Course: ${c.name}\n\n${c.notes.trim()}`);
  for (const chapter of chapters) {
    if (chapter.notes.trim()) notes.push(`## Chapter: ${chapter.name}\n\n${chapter.notes.trim()}`);
  }
  for (const lesson of tree.lessons) {
    const section = lessonNotesSection(lesson);
    if (section) notes.push(section);
  }

  return { entityName: topic.name, prompt: lines.join("\n"), notes: notes.join("\n\n") };
}

function buildChapterSource(chapterId: string): EntitySource {
  const row = getDatabase().prepare("SELECT topic_id FROM chapters WHERE id = ?").get(chapterId) as
    | { topic_id: string }
    | undefined;
  if (!row) throw new Error(`Chapter not found: ${chapterId}`);
  const tree = getTopicTree(row.topic_id);
  const chapter = tree.chapters.find((c) => c.id === chapterId);
  if (!chapter) throw new Error(`Chapter not found: ${chapterId}`);
  const lessons = tree.lessons.filter((l) => l.chapterId === chapterId);

  const lines: string[] = [
    `Create a video explainer that gives me an overview of what I'll learn in the chapter "${chapter.name}" (part of the topic "${tree.topic.name}").`,
  ];
  if (chapter.notes.trim()) lines.push("", chapter.notes.trim());
  lines.push("", VIDEO_GOAL);
  if (lessons.length) {
    lines.push("", "Lessons:");
    for (const lesson of lessons) lines.push(lessonLine(lesson));
  }

  const notes = lessons.map(lessonNotesSection).filter(Boolean);
  return { entityName: chapter.name, prompt: lines.join("\n"), notes: notes.join("\n\n") };
}

function buildLessonSource(lessonId: string): EntitySource {
  const lesson = getLesson(lessonId);
  const tree = getTopicTree(lesson.topicId);
  const chapter = lesson.chapterId ? tree.chapters.find((c) => c.id === lesson.chapterId) : null;
  const context = chapter
    ? `the chapter "${chapter.name}" of the topic "${tree.topic.name}"`
    : `the topic "${tree.topic.name}"`;

  const lines: string[] = [
    `Create a video explainer that teaches the lesson "${lesson.name}" from ${context}.`,
    "",
    "Explain the core concepts clearly with concrete examples, call out common mistakes, and end with a short recap.",
  ];
  if (lesson.tags.length) lines.push("", `Key concepts: ${lesson.tags.join(", ")}`);
  if (lesson.notes.trim()) lines.push("", `My notes: ${lesson.notes.trim()}`);
  if (lesson.type === "link" && lesson.content.trim()) {
    lines.push("", `The lesson material is at ${lesson.content.trim()}`);
  } else if (lesson.content.trim()) {
    // Leave room for the instructions above; the full content can also go in as an attachment.
    const header = lines.join("\n");
    const room = MAX_PROMPT_CHARS - header.length - 40;
    if (room > 500) lines.push("", "Lesson content:", truncate(lesson.content.trim(), room));
  }

  return {
    entityName: lesson.name,
    prompt: lines.join("\n"),
    notes: lessonNotesSection(lesson),
  };
}

function buildBlogPostSource(postId: string): EntitySource {
  const post = getBlogPost(postId);
  const tree = getTopicTree(post.topicId);
  const lines: string[] = [
    `Create a video explainer based on my blog post "${post.title}" (from the topic "${tree.topic.name}").`,
    "",
    "Turn the post into a clear, engaging walkthrough: introduce the problem it addresses, explain each key idea with concrete examples, and finish with the main takeaways.",
  ];
  if (post.categories.trim()) lines.push("", `Categories: ${post.categories.trim()}`);
  if (post.content.trim()) {
    // Leave room for the instructions above; the full post can also go in as an attachment.
    const room = MAX_PROMPT_CHARS - lines.join("\n").length - 40;
    if (room > 500) lines.push("", "Blog post:", truncate(post.content.trim(), room));
  }
  return {
    entityName: post.title,
    prompt: lines.join("\n"),
    notes: post.content.trim() ? `# ${post.title}\n\n${post.content.trim()}` : "",
  };
}

function buildJobSource(jobId: string): EntitySource {
  const job = getJobPosting(jobId);
  const role = job.company ? `${job.title} at ${job.company}` : job.title;
  const skillLine = (s: JobSkill) =>
    `- ${s.name}${s.matched ? ` (already studied${s.matchedTopicName ? `: ${s.matchedTopicName}` : ""})` : " (gap — not studied yet)"}`;

  const lines: string[] = [
    `Create a video explainer that prepares me for the role "${role}".`,
    "",
    "Explain what each required skill means in this kind of job, how the skills fit together day to day, and what I should focus on learning first — especially the gaps I haven't studied yet. Finish with a short plan for getting ready to apply.",
  ];
  if (job.mustHave.length) {
    lines.push("", "Must-have skills:");
    for (const s of job.mustHave) lines.push(skillLine(s));
  }
  if (job.niceToHave.length) {
    lines.push("", "Nice-to-have skills:");
    for (const s of job.niceToHave) lines.push(skillLine(s));
  }
  if (job.recommendedImprovements.length) {
    lines.push("", "Suggested improvements:");
    for (const i of job.recommendedImprovements) lines.push(`- ${i.skill}: ${i.advice}`);
  }

  const notes: string[] = [];
  if (job.recommendedReason.trim()) notes.push(`## Readiness\n\n${job.recommendedReason.trim()}`);
  if (job.howToApply.trim()) notes.push(`## How to apply\n\n${job.howToApply.trim()}`);
  if (job.sourceUrl) notes.push(`Job posting: ${job.sourceUrl}`);

  return { entityName: role, prompt: lines.join("\n"), notes: notes.join("\n\n") };
}

function buildSectionSource(sectionId: string): EntitySource {
  const row = getDatabase()
    .prepare("SELECT path_id FROM path_sections WHERE id = ?")
    .get(sectionId) as { path_id: string } | undefined;
  if (!row) throw new Error(`Section not found: ${sectionId}`);
  const tree = getPathTree(row.path_id);
  const section = tree.sections.find((s) => s.id === sectionId);
  if (!section) throw new Error(`Section not found: ${sectionId}`);

  const lines: string[] = [
    `Create a video explainer that teaches what I'll learn in the section "${section.name}" of my learning path "${tree.path.name}".`,
  ];
  if (tree.path.description.trim())
    lines.push("", `About the learning path: ${tree.path.description.trim()}`);
  lines.push("", VIDEO_GOAL);

  const sectionSteps = tree.steps.filter((s) => s.sectionId === sectionId);
  const childrenOf = (parentId: string) => sectionSteps.filter((s) => s.parentStepId === parentId);
  const pushSteps = (steps: PathStep[], indent: string) => {
    for (const step of steps) {
      lines.push(`${indent}- ${step.name}`);
      pushSteps(childrenOf(step.id), `${indent}  `);
    }
  };
  const topLevel = sectionSteps.filter((s) => s.parentStepId === null);
  if (topLevel.length) {
    lines.push("", "Steps:");
    pushSteps(topLevel, "");
  }

  const notes = sectionSteps
    .filter((s) => s.notes.trim())
    .map((s) => `## ${s.name}\n\n${s.notes.trim()}${s.url ? `\n\nLink: ${s.url}` : ""}`);

  return { entityName: section.name, prompt: lines.join("\n"), notes: notes.join("\n\n") };
}

function buildPathSource(pathId: string): EntitySource {
  const tree = getPathTree(pathId);
  const { path: learningPath } = tree;
  const lines: string[] = [
    `Create a video explainer that gives me an overview of what I'll learn on the learning path "${learningPath.name}".`,
  ];
  if (learningPath.description.trim()) lines.push("", learningPath.description.trim());
  lines.push("", VIDEO_GOAL);

  const childrenOf = (parentId: string) => tree.steps.filter((s) => s.parentStepId === parentId);
  const pushSteps = (steps: PathStep[], indent: string) => {
    for (const step of steps) {
      lines.push(`${indent}- ${step.name}`);
      pushSteps(childrenOf(step.id), `${indent}  `);
    }
  };

  const topLevel = tree.steps.filter((s) => s.parentStepId === null);
  if (tree.sections.length) {
    lines.push("", "Roadmap:");
    for (const section of tree.sections) {
      lines.push(`- ${section.name}`);
      pushSteps(
        topLevel.filter((s) => s.sectionId === section.id),
        "  ",
      );
    }
  }
  const loose = topLevel.filter((s) => s.sectionId === null);
  if (loose.length) {
    lines.push("", tree.sections.length ? "Other steps:" : "Steps:");
    pushSteps(loose, "");
  }

  const notes = tree.steps
    .filter((s) => s.notes.trim())
    .map((s) => `## ${s.name}\n\n${s.notes.trim()}${s.url ? `\n\nLink: ${s.url}` : ""}`);

  return { entityName: learningPath.name, prompt: lines.join("\n"), notes: notes.join("\n\n") };
}

/** A chat message as plain text, noting shared files and images the transcript can't show. */
function chatMessageText(message: ExplainChatMessage): string {
  const parts: string[] = [];
  if (message.attachment) parts.push(`[Shared file: ${message.attachment.name}]`);
  if (message.images?.length) parts.push(`[Shared ${message.images.length} image(s)]`);
  if (message.content.trim()) parts.push(message.content.trim());
  return parts.join("\n");
}

/** Shortens only the longest messages, so a long chat fits with every turn still represented. */
function fitChatMessages(texts: string[], room: number): string[] {
  let left = Math.max(room, 0);
  let count = texts.length;
  let cap = left;
  for (const length of texts.map((text) => text.length).sort((a, b) => a - b)) {
    cap = Math.floor(left / count);
    if (length > cap) break;
    left -= length;
    count -= 1;
  }
  return texts.map((text) => truncate(text, Math.max(cap, 1)));
}

function buildExplainChatSource(conversationId: string): EntitySource {
  const conversation = getExplainConversation(conversationId);
  const speaker = (message: ExplainChatMessage) => (message.role === "user" ? "You" : "Assistant");
  const texts = conversation.messages.map(chatMessageText);
  const lines: string[] = [
    `Create a video explainer based on my chat "${conversation.title}".`,
    "",
    "Turn what we discussed into a clear, engaging walkthrough: start from the question I was trying to answer, explain each key idea with concrete examples, and finish with the main takeaways. Explain the ideas directly rather than presenting them as a conversation.",
    "",
    "Chat:",
  ];
  // Each message also costs its speaker label and the blank line after it.
  const room = MAX_PROMPT_CHARS - lines.join("\n").length - conversation.messages.length * 14;
  fitChatMessages(texts, room).forEach((text, index) => {
    lines.push("", `${speaker(conversation.messages[index])}: ${text}`);
  });
  const notes = conversation.messages
    .map((message, index) => `**${speaker(message)}:** ${texts[index]}`)
    .join("\n\n");
  return {
    entityName: conversation.title,
    prompt: lines.join("\n"),
    notes: `# ${conversation.title}\n\n${notes}`,
  };
}

function buildSource(entityType: VideoEntityType, entityId: string): EntitySource {
  switch (entityType) {
    case "topic":
      return buildTopicSource(entityId);
    case "chapter":
      return buildChapterSource(entityId);
    case "lesson":
      return buildLessonSource(entityId);
    case "path":
      return buildPathSource(entityId);
    case "blogPost":
      return buildBlogPostSource(entityId);
    case "job":
      return buildJobSource(entityId);
    case "section":
      return buildSectionSource(entityId);
    case "explainChat":
      return buildExplainChatSource(entityId);
  }
}

export function getVideoDraft(entityType: VideoEntityType, entityId: string): VideoDraft {
  const source = buildSource(entityType, entityId);
  return {
    entityName: source.entityName,
    prompt: truncate(source.prompt, MAX_PROMPT_CHARS),
    notesChars: source.notes.length,
  };
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "notes"
  );
}

/** Splits notes into up to 5 markdown files of ≤30,000 chars each (Scrimba's text attachment limits). */
function notesToAttachments(name: string, notes: string): { fileName: string; content: string }[] {
  const chunks: string[] = [];
  let remaining = notes;
  while (remaining.length && chunks.length < MAX_ATTACHMENTS) {
    if (remaining.length <= MAX_ATTACHMENT_CHARS) {
      chunks.push(remaining);
      break;
    }
    // Prefer to break at a section heading or paragraph so files stay readable.
    const window = remaining.slice(0, MAX_ATTACHMENT_CHARS);
    let cut = Math.max(window.lastIndexOf("\n## "), window.lastIndexOf("\n\n"));
    if (cut < MAX_ATTACHMENT_CHARS / 2) cut = MAX_ATTACHMENT_CHARS;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).trimStart();
  }
  const slug = slugify(name);
  return chunks.map((content, i) => ({
    fileName: chunks.length > 1 ? `${slug}-notes-${i + 1}.md` : `${slug}-notes.md`,
    content,
  }));
}

// ---------------------------------------------------------------------------
// Create + poll
// ---------------------------------------------------------------------------

export async function createVideo(input: CreateVideoInput): Promise<VideoExplainer> {
  const source = buildSource(input.entityType, input.entityId);
  const attachments = input.attachNotes ? notesToAttachments(source.entityName, source.notes) : [];

  let body: string | FormData;
  const headers: Record<string, string> = { "Idempotency-Key": input.idempotencyKey };
  if (attachments.length) {
    const form = new FormData();
    form.append("prompt", input.prompt);
    form.append("mode", input.mode);
    form.append("privacy", input.privacy);
    form.append("teacher", input.teacher);
    if (input.language) form.append("language", input.language);
    if (input.watermark !== null) form.append("watermark", String(input.watermark));
    for (const file of attachments) {
      form.append(
        "attachments",
        new Blob([file.content], { type: "text/markdown" }),
        file.fileName,
      );
    }
    body = form;
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      prompt: input.prompt,
      mode: input.mode,
      privacy: input.privacy,
      teacher: input.teacher,
      language: input.language,
      ...(input.watermark !== null ? { watermark: input.watermark } : {}),
    });
  }

  const api = await scrimbaFetch<ApiExplainer>("/explainers", { method: "POST", headers, body });
  logger.info("scrimba", "Created explainer", { id: api.id, entityType: input.entityType });

  const base: VideoExplainer = {
    id: api.id,
    entityType: input.entityType,
    entityId: input.entityId,
    entityName: source.entityName,
    title: source.entityName,
    url: api.url,
    status: api.status,
    errorMessage: null,
    mode: input.mode,
    privacy: input.privacy,
    teacher: input.teacher,
    language: input.language,
    videoUrl: null,
    durationMs: null,
    createdAt: Date.parse(api.created_at) || Date.now(),
    finishedAt: null,
  };
  const record = applyApiExplainer(base, api);

  await updateStore((store) => {
    // A repeated Idempotency-Key returns the existing explainer — keep a single record.
    store.explainers = [record, ...store.explainers.filter((e) => e.id !== record.id)];
  });
  ipcMain.broadcast("scrimba:videosChanged", {});
  ensureVideoPolling();
  return record;
}

function notifyFinished(record: VideoExplainer): void {
  if (!Notification.isSupported()) return;
  const ready = record.status === "ready";
  const notification = new Notification({
    title: ready ? "Video explainer ready" : "Video explainer failed",
    body: ready
      ? record.title
      : `${record.entityName}: ${record.errorMessage ?? "Generation failed."}`,
  });
  if (ready) {
    notification.on("click", () => {
      void shell.openExternal(record.url);
    });
  }
  notification.show();
}

let pollTimer: ReturnType<typeof setTimeout> | null = null;

async function pollGeneratingVideos(): Promise<boolean> {
  const generating = (await readStore()).explainers.filter((e) => e.status === "generating");
  if (!generating.length) return false;

  const updates = new Map<string, ApiExplainer | "gone">();
  for (const record of generating) {
    try {
      updates.set(
        record.id,
        await scrimbaFetch<ApiExplainer>(`/explainers/${encodeURIComponent(record.id)}`),
      );
    } catch (error) {
      if (error instanceof ScrimbaError && error.status === 404) updates.set(record.id, "gone");
      else
        logger.warn("scrimba", "Failed to refresh explainer", {
          id: record.id,
          error: String(error),
        });
    }
  }

  // Cache transcripts of newly finished videos so they're searchable without a round trip.
  const transcripts = new Map<string, TranscriptEntry[]>();
  for (const [id, update] of updates) {
    if (update === "gone" || update.status !== "ready") continue;
    try {
      transcripts.set(id, await fetchTranscript(id));
    } catch (error) {
      logger.warn("scrimba", "Failed to fetch transcript", { id, error: String(error) });
    }
  }

  const finished: VideoExplainer[] = [];
  let changed = false;
  await updateStore((store) => {
    store.explainers = store.explainers.flatMap((record) => {
      const update = updates.get(record.id);
      if (!update) return [record];
      if (update === "gone") {
        changed = true;
        return [];
      }
      const next = applyApiExplainer(record, update);
      const transcript = transcripts.get(record.id);
      if (transcript) next.transcript = transcript;
      if (next.status !== record.status || next.title !== record.title) changed = true;
      if (record.status === "generating" && next.status !== "generating") finished.push(next);
      return [next];
    });
  });

  if (changed) ipcMain.broadcast("scrimba:videosChanged", {});
  for (const record of finished) {
    notifyFinished(record);
    ipcMain.broadcast("scrimba:videoFinished", {
      id: record.id,
      title: record.title,
      entityName: record.entityName,
      url: record.url,
      status: record.status,
      errorMessage: record.errorMessage,
    } satisfies VideoFinishedEvent);
  }
  return (await readStore()).explainers.some((e) => e.status === "generating");
}

/** Starts the background poller if any explainer is still generating (no-op if already running). */
export function ensureVideoPolling(): void {
  if (pollTimer) return;
  pollTimer = setTimeout(() => {
    void pollGeneratingVideos()
      .catch((error) => {
        logger.warn("scrimba", "Video poll failed", { error: String(error) });
        return true;
      })
      .then((stillGenerating) => {
        pollTimer = null;
        if (stillGenerating) ensureVideoPolling();
      });
  }, POLL_INTERVAL_MS);
}
