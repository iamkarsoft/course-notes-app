/**
 * Scrimba Explain IPC handlers
 *
 * Channels namespaced `scrimba:*`: save/clear the Scrimba API key (validated against
 * `/me` before it's stored), read account/plan status, and create/list/delete video
 * explainers for a topic, chapter, lesson, or learning path. The key never crosses
 * the IPC boundary — only `hasKey` and account details do.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import { clearScrimbaApiKey, hasScrimbaApiKey, setScrimbaApiKey } from "../services/ai-settings.js";
import {
  clearScrimbaSession,
  getSessionStatus,
  openSignedInVideoWindow,
  openSignInWindow,
  type ScrimbaSessionStatus,
} from "../services/scrimba-session.js";
import {
  addVideoByLink,
  MAX_PROMPT_CHARS,
  VIDEO_ENTITY_TYPES,
  createVideo,
  deleteVideo,
  ensureVideoPolling,
  findVideo,
  removeSessionVideos,
  getScrimbaAccount,
  getTranscript,
  getVideoDraft,
  listAllVideos,
  listVideos,
  syncRemoteVideos,
  type ScrimbaAccount,
  type VideoEntityType,
} from "../services/scrimba-explain.js";

interface ScrimbaStatus {
  hasKey: boolean;
  account: ScrimbaAccount | null;
  accountError: string | null;
  session: ScrimbaSessionStatus;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("Expected an object argument");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value.trim();
}

function asOptionalRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function requireEntityType(value: unknown): VideoEntityType {
  if (typeof value !== "string" || !VIDEO_ENTITY_TYPES.includes(value as VideoEntityType)) {
    throw new Error('Missing or invalid "entityType"');
  }
  return value as VideoEntityType;
}

async function getStatus(): Promise<ScrimbaStatus> {
  const session = await getSessionStatus();
  if (!(await hasScrimbaApiKey())) {
    return { hasKey: false, account: null, accountError: null, session };
  }
  try {
    return { hasKey: true, account: await getScrimbaAccount(), accountError: null, session };
  } catch (error) {
    return {
      hasKey: true,
      account: null,
      accountError: error instanceof Error ? error.message : "Couldn't load your Scrimba account.",
      session,
    };
  }
}

export function registerScrimbaHandlers(): void {
  ipcMain.handle("scrimba:getStatus", async () => getStatus());

  ipcMain.handle("scrimba:setApiKey", async (_event, arg: unknown) => {
    const apiKey = requireString(asRecord(arg).apiKey, "apiKey");
    // Validate before storing so a typo surfaces immediately instead of at generation time.
    const account = await getScrimbaAccount(apiKey);
    await setScrimbaApiKey(apiKey);
    ipcMain.broadcast("scrimba:statusChanged", {});
    return {
      hasKey: true,
      account,
      accountError: null,
      session: await getSessionStatus(),
    } satisfies ScrimbaStatus;
  });

  ipcMain.handle("scrimba:clearApiKey", async () => {
    await clearScrimbaApiKey();
    ipcMain.broadcast("scrimba:statusChanged", {});
  });

  ipcMain.handle("scrimba:getDraft", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return getVideoDraft(
      requireEntityType(raw.entityType),
      requireString(raw.entityId, "entityId"),
    );
  });

  ipcMain.handle("scrimba:listVideos", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return listVideos(requireEntityType(raw.entityType), requireString(raw.entityId, "entityId"));
  });

  ipcMain.handle("scrimba:listAllVideos", async () => listAllVideos());

  ipcMain.handle("scrimba:syncVideos", async (_event, arg: unknown) =>
    syncRemoteVideos({ force: asOptionalRecord(arg).force === true }),
  );

  ipcMain.handle("scrimba:signIn", async () => {
    const { accountId } = await getScrimbaAccount();
    if (!accountId) throw new Error("Couldn't find your Scrimba profile. Check your API key.");
    await openSignInWindow(accountId, () => {
      void syncRemoteVideos({ afterSignIn: true })
        .catch((error) => logger.warn("scrimba", "Sync after sign-in failed", { error: String(error) }))
        .finally(() => ipcMain.broadcast("scrimba:statusChanged", {}));
    });
  });

  ipcMain.handle("scrimba:signOut", async () => {
    await clearScrimbaSession();
    await removeSessionVideos();
  });

  ipcMain.handle("scrimba:playSignedIn", async (_event, arg: unknown) => {
    const video = await findVideo(requireString(asRecord(arg).id, "id"));
    if (!video) throw new Error("That video is no longer in your list.");
    await openSignedInVideoWindow(video.url, video.title);
  });

  ipcMain.handle("scrimba:addVideoByLink", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    return addVideoByLink(requireString(raw.link, "link"), title || null);
  });

  ipcMain.handle("scrimba:createVideo", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const prompt = requireString(raw.prompt, "prompt");
    if (prompt.length > MAX_PROMPT_CHARS) {
      throw new Error(
        `The script is too long — Scrimba accepts up to ${MAX_PROMPT_CHARS.toLocaleString()} characters.`,
      );
    }
    const language = typeof raw.language === "string" ? raw.language.trim() : "";
    if (language && !/^[a-zA-Z]{2}(-[a-zA-Z]{2,4})?$/.test(language)) {
      throw new Error('Language must be a code like "en", "es", or "pt-BR".');
    }
    try {
      return await createVideo({
        entityType: requireEntityType(raw.entityType),
        entityId: requireString(raw.entityId, "entityId"),
        prompt,
        teacher: requireString(raw.teacher, "teacher"),
        mode: requireString(raw.mode, "mode"),
        privacy: requireString(raw.privacy, "privacy"),
        language: language || null,
        attachNotes: raw.attachNotes === true,
        watermark: typeof raw.watermark === "boolean" ? raw.watermark : null,
        idempotencyKey: requireString(raw.idempotencyKey, "idempotencyKey"),
      });
    } catch (error) {
      logger.error("scrimba", "Failed to create video explainer", error);
      throw error;
    }
  });

  ipcMain.handle("scrimba:getTranscript", async (_event, arg: unknown) =>
    getTranscript(requireString(asRecord(arg).id, "id")),
  );

  ipcMain.handle("scrimba:deleteVideo", async (_event, arg: unknown) => {
    await deleteVideo(requireString(asRecord(arg).id, "id"));
  });

  // Resume tracking any videos that were still generating when the app last quit.
  ensureVideoPolling();

  logger.info("handlers", "✓ Scrimba Explain handlers registered");
}
