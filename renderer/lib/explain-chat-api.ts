// Typed IPC client for the Explain chat backend handler.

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

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const explainChatApi = {
  /** Sends the full conversation so far and returns the assistant's reply. */
  ask(messages: ExplainChatMessage[]): Promise<string> {
    return invoke<string>("explainChat:ask", { messages });
  },
  /** Lists saved conversations, most recently updated first. */
  list(): Promise<ExplainConversationSummary[]> {
    return invoke<ExplainConversationSummary[]>("explainChat:list");
  },
  /** Loads a saved conversation's full message history. */
  get(id: string): Promise<ExplainConversation> {
    return invoke<ExplainConversation>("explainChat:get", { id });
  },
  /** Upserts a conversation: pass `id: null` to create one, an existing id to update it. */
  save(id: string | null, messages: ExplainChatMessage[]): Promise<ExplainConversationSummary> {
    return invoke<ExplainConversationSummary>("explainChat:save", { id, messages });
  },
  delete(id: string): Promise<void> {
    return invoke<void>("explainChat:delete", { id });
  },
  /** Generates a standalone blog post draft (title/content/categories) from the given conversation. */
  generateBlogPost(messages: ExplainChatMessage[]): Promise<GeneratedBlogPost> {
    return invoke<GeneratedBlogPost>("explainChat:generateBlogPost", { messages });
  },
  /** Generates a structured learning roadmap draft (name/description/sections/steps) from the given conversation. */
  generatePath(messages: ExplainChatMessage[]): Promise<GeneratedPath> {
    return invoke<GeneratedPath>("explainChat:generatePath", { messages });
  },
  /** Writes the conversation to `filePath` as a markdown transcript. */
  export(id: string, filePath: string): Promise<void> {
    return invoke<void>("explainChat:export", { id, filePath });
  },
  /** Reads a text file from disk so its content can be sent to the chat AI. */
  readFile(filePath: string): Promise<{ name: string; content: string; sizeBytes: number }> {
    return invoke<{ name: string; content: string; sizeBytes: number }>("explainChat:readFile", { filePath });
  },
};
