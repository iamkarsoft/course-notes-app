// Typed IPC client for the CV store backend handlers.

export interface CvInfo {
  content: string;
  fileName: string | null;
  updatedAt: number | null;
  /** Whether the uploaded file itself was kept and can be opened. */
  hasOriginal: boolean;
}

export type DraftPromptKind = "cv" | "coverLetter";

export const MAX_DRAFT_PROMPT_CHARS = 4_000;

export interface DraftPrompts extends Record<DraftPromptKind, string> {
  defaults: Record<DraftPromptKind, string>;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const cvStoreApi = {
  /** Returns the stored CV text, or an empty string if none has been saved. */
  get(): Promise<string> {
    return invoke<string>("cvStore:get");
  },

  /** Returns the stored CV plus its display metadata (file name, last updated). */
  getInfo(): Promise<CvInfo> {
    return invoke<CvInfo>("cvStore:getInfo");
  },

  /**
   * Saves CV text extracted from an uploaded file (or pasted text, with `fileName: null`). With
   * `filePath`, a copy of the file is kept too, so it can be opened later.
   */
  set(payload: { content: string; fileName: string | null; filePath?: string }): Promise<CvInfo> {
    return invoke<CvInfo>("cvStore:set", payload);
  },

  /** Opens the kept CV file in its default app. */
  openOriginal(): Promise<void> {
    return invoke<void>("cvStore:openOriginal");
  },

  /** Removes the stored CV. */
  clear(): Promise<CvInfo> {
    return invoke<CvInfo>("cvStore:clear");
  },

  /** Returns the AI drafting prompts in use, plus their defaults. */
  getDraftPrompts(): Promise<DraftPrompts> {
    return invoke<DraftPrompts>("cvStore:getDraftPrompts");
  },

  /** Saves one AI drafting prompt. Saving the default text goes back to using the default. */
  setDraftPrompt(payload: { kind: DraftPromptKind; prompt: string }): Promise<DraftPrompts> {
    return invoke<DraftPrompts>("cvStore:setDraftPrompt", payload);
  },
};
