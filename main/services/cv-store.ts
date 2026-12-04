/**
 * CV store service
 *
 * Persists the user's CV/résumé as extracted plaintext (the renderer extracts
 * text from an uploaded PDF/text file before sending it here) in a small JSON
 * file under userData, alongside the original file name for display. The CV
 * is not a secret (unlike API keys), so it lives in its own unencrypted file
 * rather than ai-secrets.json. Used by the Job Board's "Draft CV & Cover
 * Letter" AI feature, which also reads the editable drafting prompts kept here.
 */

import * as fs from "fs";
import * as path from "path";

import { app, logger, shell } from "@glaze/core/backend";

interface CvStoreFile {
  content?: string;
  /** Original file name, when the CV was uploaded from a file (unset for CVs saved before file upload was added). */
  fileName?: string;
  updatedAt?: number;
  /** Name of the kept copy of the uploaded file in userData (unset when only its text was saved). */
  originalFile?: string;
  /** Unset means the default prompt, so improvements to the defaults reach users who haven't customized them. */
  cvPrompt?: string;
  coverLetterPrompt?: string;
}

export type DraftPromptKind = "cv" | "coverLetter";

export const MAX_DRAFT_PROMPT_CHARS = 4_000;

export const DEFAULT_DRAFT_PROMPTS: Record<DraftPromptKind, string> = {
  cv: "Tailor my CV to this specific job and role, not just my original CV's wording: write a summary aimed at this position, mirror the posting's language and keywords where they fit my experience, lead with my most relevant work, rewrite bullets around this role's responsibilities, and list skills in the order the job asks for them, including skills I've been studying.\n\nThe result should be a complete, ready-to-use résumé. Keep my contact info, work history, and education accurate, but present everything in the strongest light for this role.",
  coverLetter:
    "Write a concise (3–4 paragraphs), professional cover letter written for this specific job and company. Reference the role and company by name, pick up specific details from the posting, connect my most relevant experience to their requirements, and mention the skills I'm actively building toward this role.",
};

export interface DraftPrompts extends Record<DraftPromptKind, string> {
  defaults: Record<DraftPromptKind, string>;
}

export interface CvInfo {
  content: string;
  fileName: string | null;
  updatedAt: number | null;
  /** Whether the uploaded file itself was kept and can be opened. */
  hasOriginal: boolean;
}

const ORIGINAL_EXTENSIONS = [".pdf", ".txt", ".md"];
const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

/** Path of the kept CV file; only ever one of the fixed `cv-original.*` names. */
function originalPath(store: CvStoreFile): string | null {
  const name = ORIGINAL_EXTENSIONS.map((ext) => `cv-original${ext}`).find(
    (candidate) => candidate === store.originalFile,
  );
  return name ? path.join(app.getPath("userData"), name) : null;
}

async function removeOriginals(except?: string): Promise<void> {
  for (const ext of ORIGINAL_EXTENSIONS) {
    if (`cv-original${ext}` === except) continue;
    await fs.promises.rm(path.join(app.getPath("userData"), `cv-original${ext}`), { force: true });
  }
}

/** Copies the uploaded file into userData. Best-effort: the CV's text is saved either way. */
async function keepOriginal(sourcePath: string): Promise<string | undefined> {
  try {
    const ext = path.extname(sourcePath).toLowerCase();
    const stat = await fs.promises.stat(sourcePath);
    if (!ORIGINAL_EXTENSIONS.includes(ext) || !stat.isFile() || stat.size > MAX_ORIGINAL_BYTES) {
      return undefined;
    }
    const name = `cv-original${ext}`;
    await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
    await fs.promises.copyFile(sourcePath, path.join(app.getPath("userData"), name));
    return name;
  } catch (error) {
    logger.warn("cv-store", "Couldn't keep the original CV file", { message: String(error) });
    return undefined;
  }
}

/** Opens the kept CV file in its default app. */
export async function openOriginalCv(): Promise<void> {
  const filePath = originalPath(await readStore());
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error("The original CV file isn't available. Upload it again to open it from here.");
  }
  const error = await shell.openPath(filePath);
  if (error) throw new Error(`Couldn't open the CV file: ${error}`);
}

function storePath(): string {
  return path.join(app.getPath("userData"), "cv-store.json");
}

async function readStore(): Promise<CvStoreFile> {
  try {
    const raw = await fs.promises.readFile(storePath(), "utf-8");
    return JSON.parse(raw) as CvStoreFile;
  } catch {
    return {};
  }
}

async function writeStore(store: CvStoreFile): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(storePath(), JSON.stringify(store, null, 2), "utf-8");
}

/** Returns the stored CV text, or an empty string if none has been saved yet. */
export async function getStoredCv(): Promise<string> {
  const store = await readStore();
  return store.content ?? "";
}

/** Returns the stored CV plus its display metadata (file name, last updated), for the Settings UI. */
export async function getCvInfo(): Promise<CvInfo> {
  const store = await readStore();
  return {
    content: store.content ?? "",
    fileName: store.fileName ?? null,
    updatedAt: store.updatedAt ?? null,
    hasOriginal: hasOriginal(store),
  };
}

function hasOriginal(store: CvStoreFile): boolean {
  const filePath = originalPath(store);
  return filePath !== null && fs.existsSync(filePath);
}

export async function setStoredCv(
  content: string,
  fileName: string | null = null,
  sourcePath: string | null = null,
): Promise<CvInfo> {
  const trimmed = content ?? "";
  const updatedAt = Date.now();
  const { cvPrompt, coverLetterPrompt } = await readStore();
  const originalFile = sourcePath ? await keepOriginal(sourcePath) : undefined;
  await removeOriginals(originalFile);
  await writeStore({
    content: trimmed,
    fileName: fileName ?? undefined,
    updatedAt,
    originalFile,
    cvPrompt,
    coverLetterPrompt,
  });
  logger.info("cv-store", "CV saved", { length: trimmed.length, fileName });
  return { content: trimmed, fileName, updatedAt, hasOriginal: originalFile !== undefined };
}

export async function getDraftPrompts(): Promise<DraftPrompts> {
  const store = await readStore();
  return {
    cv: store.cvPrompt ?? DEFAULT_DRAFT_PROMPTS.cv,
    coverLetter: store.coverLetterPrompt ?? DEFAULT_DRAFT_PROMPTS.coverLetter,
    defaults: DEFAULT_DRAFT_PROMPTS,
  };
}

/** Saves one drafting prompt. Saving the default text (or nothing) goes back to using the default. */
export async function setDraftPrompt(kind: DraftPromptKind, prompt: string): Promise<DraftPrompts> {
  const trimmed = prompt.trim();
  if (trimmed.length > MAX_DRAFT_PROMPT_CHARS) {
    throw new Error(`Keep the prompt under ${MAX_DRAFT_PROMPT_CHARS.toLocaleString()} characters.`);
  }
  const custom = trimmed && trimmed !== DEFAULT_DRAFT_PROMPTS[kind] ? trimmed : undefined;
  const store = await readStore();
  await writeStore({ ...store, [kind === "cv" ? "cvPrompt" : "coverLetterPrompt"]: custom });
  logger.info("cv-store", "Drafting prompt saved", { kind, custom: Boolean(custom) });
  return getDraftPrompts();
}

/** Removes the CV; the drafting prompts are separate settings and stay as they are. */
export async function clearStoredCv(): Promise<CvInfo> {
  const { cvPrompt, coverLetterPrompt } = await readStore();
  await removeOriginals();
  await writeStore({ cvPrompt, coverLetterPrompt });
  logger.info("cv-store", "CV cleared");
  return { content: "", fileName: null, updatedAt: null, hasOriginal: false };
}
