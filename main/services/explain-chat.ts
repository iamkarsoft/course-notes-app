/**
 * Explain chat
 *
 * A free-form Q&A chat backed by the user's configured default AI agent
 * (see ai-provider.ts) — a lightweight "ask your AI" panel, not tied to any
 * topic/lesson/path entity.
 */

import { randomUUID } from "crypto";
import * as fs from "fs";
import { generateText, generateObject, type ModelMessage } from "ai";
import { z } from "zod";

import { logger } from "@glaze/core/backend";

import { repairJsonReply } from "./ai-json-repair.js";
import { getAIModel } from "./ai-provider.js";
import { getDatabase } from "./courses-db.js";
import { MAX_IMAGES, MAX_IMAGE_BASE64_LENGTH } from "./ai-import.js";

const GENERATE_TIMEOUT_MS = 90000;
const MAX_MESSAGE_LENGTH = 20000;
const MAX_TRANSCRIPT_LENGTH = 150000;
const TITLE_MAX_LENGTH = 60;
const MAX_FILE_READ_BYTES = 256_000; // ~256KB of text is plenty for chat context.
const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

// Extensions we know are binary — reject before even reading, to avoid shipping
// garbage bytes to the AI (which wastes tokens and can trip account safety checks).
const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "tiff", "tif", "ico", "heic", "avif",
  "zip", "gz", "tar", "rar", "7z", "dmg", "pkg", "iso",
  "mp3", "wav", "flac", "ogg", "m4a", "aac", "mp4", "mov", "avi", "mkv", "webm", "m4v",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx", "key", "numbers", "pages",
  "exe", "dll", "so", "dylib", "bin", "dat", "wasm", "class", "o", "a", "obj",
  "ttf", "otf", "woff", "woff2", "eot", "sqlite", "db",
]);

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Heuristic: a NUL byte or a high fraction of control bytes means the file isn't plain text. */
function looksBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8000);
  if (sample.length === 0) return false;
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return true; // NUL byte → not text.
    // Control chars other than tab (9), LF (10), FF (12), CR (13).
    if (byte < 9 || (byte > 13 && byte < 32)) suspicious++;
  }
  return suspicious / sample.length > 0.1;
}

/** Strips control characters (except tab/newline) so nothing garbled reaches the AI. */
function stripControlChars(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B\u000E-\u001F]/g, "");
}

export interface ExplainChatAttachment {
  name: string;
  sizeBytes: number;
}

export interface ExplainChatImage {
  name: string;
  /** Base64-encoded image data (no `data:` URL prefix). */
  data: string;
  mimeType: string;
}

export interface ExplainChatMessage {
  role: "user" | "assistant";
  content: string;
  attachment?: ExplainChatAttachment;
  /** Images pasted or dropped alongside this message, sent to the AI as real vision input. */
  images?: ExplainChatImage[];
}

export interface ExplainConversationSummary {
  id: string;
  title: string;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ExplainConversation extends ExplainConversationSummary {
  messages: ExplainChatMessage[];
}

const SYSTEM_PROMPT =
  "You are a helpful, knowledgeable AI assistant embedded in a personal learning app. Answer the user's questions clearly and concisely, using markdown when it helps (code blocks, lists).";

export async function askExplainChat(messages: ExplainChatMessage[]): Promise<string> {
  if (messages.length === 0) {
    throw new Error("No messages to send.");
  }

  for (const m of messages) {
    if (!m.images || m.images.length === 0) continue;
    if (m.images.length > MAX_IMAGES) {
      throw new Error(`Too many images — attach at most ${MAX_IMAGES} at a time.`);
    }
    for (const image of m.images) {
      if (!ALLOWED_IMAGE_MIME_TYPES.has(image.mimeType)) {
        throw new Error(`Unsupported image type: ${image.mimeType}`);
      }
      if (image.data.length > MAX_IMAGE_BASE64_LENGTH) {
        throw new Error("One of the images is too large. Try a smaller image.");
      }
    }
  }

  const model = await getAIModel();

  const coreMessages: ModelMessage[] = messages.map((m) => {
    const text = m.content.slice(0, MAX_MESSAGE_LENGTH);
    if (m.role === "user" && m.images && m.images.length > 0) {
      return {
        role: "user",
        content: [
          ...(text ? [{ type: "text" as const, text }] : []),
          ...m.images.map((image) => ({ type: "image" as const, image: image.data, mediaType: image.mimeType })),
        ],
      };
    }
    return { role: m.role, content: text };
  });

  logger.info("explain-chat", "Asking", { messageCount: coreMessages.length });

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      system: SYSTEM_PROMPT,
      messages: coreMessages,
    });
    return text.trim();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("explain-chat", "Ask failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

export interface GeneratedBlogPost {
  title: string;
  content: string;
  categories: string;
}

export interface GeneratedPathStep {
  name: string;
  notes: string;
}

export interface GeneratedPathSection {
  name: string;
  steps: GeneratedPathStep[];
}

export interface GeneratedPath {
  name: string;
  description: string;
  sections: GeneratedPathSection[];
}

const generatedBlogPostSchema = z.object({
  title: z.string().describe("A short, engaging blog post title"),
  content: z
    .string()
    .describe("The full blog post body in markdown, written as a polished standalone article (not a chat transcript)"),
  categories: z.string().describe('2-4 short comma-separated topical tags, e.g. "laravel, php, orm"'),
});

/** Turns a chat conversation into a standalone blog post draft via Claude. */
export async function generateBlogPostFromChat(messages: ExplainChatMessage[]): Promise<GeneratedBlogPost> {
  if (messages.length === 0) {
    throw new Error("No conversation to generate a post from.");
  }

  const model = await getAIModel();
  const transcript = messages
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, MAX_MESSAGE_LENGTH)}`)
    .join("\n\n");

  logger.info("explain-chat", "Generating blog post from chat", { messageCount: messages.length });

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: generatedBlogPostSchema,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Turn the following chat conversation into a polished, well-organized blog post that teaches the topic discussed. Write it as a standalone article in markdown — no "the user asked"/"the assistant replied" framing and no meta-commentary about the chat — while preserving the technical facts and code examples from the conversation.

Conversation:
"""
${transcript.slice(0, MAX_TRANSCRIPT_LENGTH)}
"""`,
    });
    return object;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("explain-chat", "Generate blog post failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

const generatedPathStepSchema = z.object({
  name: z.string().describe("Short, concrete title for one thing to learn or do"),
  notes: z.string().describe("1-2 sentence outline of what this step covers"),
});

const generatedPathSectionSchema = z.object({
  name: z.string().describe("A short section heading grouping related steps"),
  steps: z.array(generatedPathStepSchema).min(1).max(12),
});

const generatedPathSchema = z.object({
  name: z.string().describe("A short roadmap title, e.g. \"Learn Laravel\""),
  description: z.string().describe("1-2 sentence summary of what the roadmap covers"),
  sections: z.array(generatedPathSectionSchema).min(1).max(8),
});

/** Turns a chat conversation into a structured learning roadmap draft via Claude. */
export async function generatePathFromChat(messages: ExplainChatMessage[]): Promise<GeneratedPath> {
  if (messages.length === 0) {
    throw new Error("No conversation to generate a roadmap from.");
  }

  const model = await getAIModel();
  const transcript = messages
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, MAX_MESSAGE_LENGTH)}`)
    .join("\n\n");

  logger.info("explain-chat", "Generating learning roadmap from chat", { messageCount: messages.length });

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: generatedPathSchema,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Turn the following chat conversation into a structured learning roadmap (a checklist of things to study, organized into sections and steps). Extract the topic the user is learning about and design a practical, ordered roadmap that would take someone from beginner to the level discussed in the chat.

Guidelines:
- The roadmap name should be a short title like "Learn Laravel" or "Master React Hooks".
- The description is 1-2 sentences summarizing what the roadmap covers, drawn from the conversation.
- Group the steps into 1-8 logical sections (e.g. "Fundamentals", "Building an app", "Advanced topics"). Each section has 1-12 concrete, actionable steps.
- Each step name is short and concrete (a sub-topic, exercise, or resource to look up); each step notes field is 1-2 sentences outlining what it covers, grounded in the chat's content.
- Preserve the technical facts, terms, and code topics from the conversation. Do not invent specific URLs.
- Do not include any meta-commentary about the chat itself.

Conversation:
"""
${transcript.slice(0, MAX_TRANSCRIPT_LENGTH)}
"""`,
    });
    return object;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("explain-chat", "Generate learning roadmap failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

interface ExplainConversationRow {
  id: string;
  title: string;
  messages: string;
  created_at: number;
  updated_at: number;
}

function deriveTitle(messages: ExplainChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return "New chat";
  const text = firstUser.content.trim().replace(/\s+/g, " ");
  if (!text) {
    return firstUser.images?.length ? "Shared an image" : firstUser.attachment?.name || "New chat";
  }
  return text.length > TITLE_MAX_LENGTH ? `${text.slice(0, TITLE_MAX_LENGTH)}…` : text;
}

function mapConversationSummary(row: ExplainConversationRow): ExplainConversationSummary {
  const messages = JSON.parse(row.messages) as ExplainChatMessage[];
  return {
    id: row.id,
    title: row.title,
    messageCount: messages.length,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listExplainConversations(): ExplainConversationSummary[] {
  const rows = getDatabase()
    .prepare("SELECT * FROM explain_conversations ORDER BY updated_at DESC")
    .all() as unknown as ExplainConversationRow[];
  return rows.map(mapConversationSummary);
}

export function getExplainConversation(id: string): ExplainConversation {
  const row = getDatabase().prepare("SELECT * FROM explain_conversations WHERE id = ?").get(id) as
    | ExplainConversationRow
    | undefined;
  if (!row) {
    throw new Error("Conversation not found.");
  }
  return { ...mapConversationSummary(row), messages: JSON.parse(row.messages) as ExplainChatMessage[] };
}

/** Upserts a conversation: creates it when `id` is null/unknown, otherwise updates it in place. */
export function saveExplainConversation(
  id: string | null,
  messages: ExplainChatMessage[],
): ExplainConversationSummary {
  const database = getDatabase();
  const now = Date.now();
  const title = deriveTitle(messages);
  const serialized = JSON.stringify(messages);

  if (id) {
    const existing = database.prepare("SELECT created_at FROM explain_conversations WHERE id = ?").get(id) as
      | { created_at: number }
      | undefined;
    if (existing) {
      database
        .prepare("UPDATE explain_conversations SET title = ?, messages = ?, updated_at = ? WHERE id = ?")
        .run(title, serialized, now, id);
      return { id, title, messageCount: messages.length, createdAt: existing.created_at, updatedAt: now };
    }
  }

  const newId = id ?? randomUUID();
  database
    .prepare("INSERT INTO explain_conversations (id, title, messages, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .run(newId, title, serialized, now, now);
  return { id: newId, title, messageCount: messages.length, createdAt: now, updatedAt: now };
}

export function deleteExplainConversation(id: string): void {
  getDatabase().prepare("DELETE FROM explain_conversations WHERE id = ?").run(id);
}

/** Writes a conversation to `filePath` as a markdown transcript. */
export async function exportExplainConversation(id: string, filePath: string): Promise<void> {
  const conversation = getExplainConversation(id);

  const lines: string[] = [`# ${conversation.title}`, "", `_Exported ${new Date(Date.now()).toLocaleString()}_`, ""];
  for (const message of conversation.messages) {
    const imageNote = message.images?.length
      ? `_[${message.images.length} image${message.images.length === 1 ? "" : "s"} attached]_`
      : "";
    const body = [message.content, imageNote].filter(Boolean).join("\n\n");
    lines.push(message.role === "user" ? "**You:**" : "**Assistant:**", "", body, "");
  }

  await fs.promises.writeFile(filePath, lines.join("\n"), "utf-8");
  logger.info("explain-chat", "Exported conversation", { id, filePath });
}

/**
 * Reads a file from disk and returns text safe to send to the AI.
 *
 * Only real text is sent: PDFs are run through the text extractor, known binary
 * types are rejected up front, and anything that still sniffs as binary is
 * rejected. This keeps garbage bytes out of the API request — dumping raw binary
 * wastes tokens and can trip the provider account's automated safety checks.
 */
export async function readFileForChat(
  filePath: string,
): Promise<{ name: string; content: string; sizeBytes: number }> {
  const name = filePath.split(/[\\/]/).pop() || filePath;
  const ext = fileExtension(name);

  let buffer: Buffer;
  try {
    buffer = await fs.promises.readFile(filePath);
  } catch (error) {
    logger.error("explain-chat", "Failed to read dropped file", { filePath, message: String(error) });
    throw new Error("Couldn't read that file. Make sure it still exists and try again.");
  }

  // PDFs: extract the actual text instead of shipping the binary stream.
  if (ext === "pdf") {
    const { extractPdfText } = await import("./ai-import.js");
    const text = await extractPdfText(filePath);
    const content = stripControlChars(text).slice(0, MAX_FILE_READ_BYTES);
    return { name, content, sizeBytes: buffer.length };
  }

  if (BINARY_EXTENSIONS.has(ext)) {
    throw new Error(
      `"${name}" is a binary file (.${ext}) and can't be shared as text. Attach a text file — notes, markdown, code, JSON, or CSV.`,
    );
  }

  if (looksBinary(buffer)) {
    throw new Error(
      `"${name}" appears to be a binary file, not text, so it can't be shared with the AI. Attach a text file instead.`,
    );
  }

  const sliced = buffer.subarray(0, MAX_FILE_READ_BYTES);
  const content = stripControlChars(sliced.toString("utf-8"));
  return { name, content, sizeBytes: buffer.length };
}
