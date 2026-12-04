/**
 * Explain chat IPC handler
 *
 * Thin boundary for the "Explain" chat panel. Channel namespaced `explainChat:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import {
  askExplainChat,
  listExplainConversations,
  getExplainConversation,
  saveExplainConversation,
  deleteExplainConversation,
  exportExplainConversation,
  generateBlogPostFromChat,
  generatePathFromChat,
  readFileForChat,
  type ExplainChatMessage,
  type ExplainConversation,
  type ExplainConversationSummary,
  type GeneratedBlogPost,
  type GeneratedPath,
} from "../services/explain-chat.js";

function requireId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error('Missing or invalid "id"');
  }
  return value;
}

function requireFilePath(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error('Missing or invalid "filePath"');
  }
  return value;
}

function requireMessages(value: unknown): ExplainChatMessage[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Missing or invalid "messages"');
  }
  return value.map((item) => {
    if (typeof item !== "object" || item === null) {
      throw new Error('Invalid entry in "messages"');
    }
    const raw = item as Record<string, unknown>;
    if (raw.role !== "user" && raw.role !== "assistant") {
      throw new Error('Invalid "role" in messages entry');
    }
    if (typeof raw.content !== "string") {
      throw new Error('Invalid "content" in messages entry');
    }
    const rawImages = Array.isArray(raw.images) ? raw.images : [];
    const images = rawImages.flatMap((item2) => {
      if (typeof item2 !== "object" || item2 === null) return [];
      const img = item2 as Record<string, unknown>;
      if (typeof img.name === "string" && typeof img.data === "string" && typeof img.mimeType === "string") {
        return [{ name: img.name, data: img.data, mimeType: img.mimeType }];
      }
      return [];
    });
    if (raw.content.trim() === "" && images.length === 0) {
      throw new Error('Invalid "content" in messages entry');
    }
    const message: ExplainChatMessage = { role: raw.role, content: raw.content };
    if (images.length > 0) message.images = images;
    const rawAttachment = raw.attachment;
    if (rawAttachment !== undefined && rawAttachment !== null && typeof rawAttachment === "object") {
      const att = rawAttachment as Record<string, unknown>;
      if (typeof att.name === "string" && typeof att.sizeBytes === "number") {
        message.attachment = { name: att.name, sizeBytes: att.sizeBytes };
      }
    }
    return message;
  });
}

export function registerExplainChatHandlers(): void {
  ipcMain.handle("explainChat:ask", async (_event, arg: unknown): Promise<string> => {
    const messages = requireMessages((arg as Record<string, unknown> | undefined)?.messages);
    try {
      return await askExplainChat(messages);
    } catch (error) {
      logger.error("handlers", "explainChat:ask failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:list", async (): Promise<ExplainConversationSummary[]> => {
    return listExplainConversations();
  });

  ipcMain.handle("explainChat:get", async (_event, arg: unknown): Promise<ExplainConversation> => {
    const id = requireId((arg as Record<string, unknown> | undefined)?.id);
    return getExplainConversation(id);
  });

  ipcMain.handle("explainChat:save", async (_event, arg: unknown): Promise<ExplainConversationSummary> => {
    const raw = arg as Record<string, unknown> | undefined;
    const messages = requireMessages(raw?.messages);
    const rawId = raw?.id;
    if (rawId !== undefined && rawId !== null && typeof rawId !== "string") {
      throw new Error('Invalid "id"');
    }
    try {
      return saveExplainConversation((rawId as string | null | undefined) ?? null, messages);
    } catch (error) {
      logger.error("handlers", "explainChat:save failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:delete", async (_event, arg: unknown): Promise<void> => {
    const id = requireId((arg as Record<string, unknown> | undefined)?.id);
    try {
      deleteExplainConversation(id);
    } catch (error) {
      logger.error("handlers", "explainChat:delete failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:generateBlogPost", async (_event, arg: unknown): Promise<GeneratedBlogPost> => {
    const messages = requireMessages((arg as Record<string, unknown> | undefined)?.messages);
    try {
      return await generateBlogPostFromChat(messages);
    } catch (error) {
      logger.error("handlers", "explainChat:generateBlogPost failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:export", async (_event, arg: unknown): Promise<void> => {
    const raw = arg as Record<string, unknown> | undefined;
    const id = requireId(raw?.id);
    const filePath = requireFilePath(raw?.filePath);
    try {
      await exportExplainConversation(id, filePath);
    } catch (error) {
      logger.error("handlers", "explainChat:export failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:generatePath", async (_event, arg: unknown): Promise<GeneratedPath> => {
    const messages = requireMessages((arg as Record<string, unknown> | undefined)?.messages);
    try {
      return await generatePathFromChat(messages);
    } catch (error) {
      logger.error("handlers", "explainChat:generatePath failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("explainChat:readFile", async (_event, arg: unknown): Promise<{ name: string; content: string; sizeBytes: number }> => {
    const filePath = requireFilePath((arg as Record<string, unknown> | undefined)?.filePath);
    try {
      return await readFileForChat(filePath);
    } catch (error) {
      logger.error("handlers", "explainChat:readFile failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  logger.info("handlers", "✓ Explain chat handlers registered");
}
