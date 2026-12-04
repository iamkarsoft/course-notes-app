/**
 * CV store IPC handlers
 *
 * Lets the renderer read/write the user's stored CV (plaintext, used by the
 * Job Board's "Draft CV & Cover Letter" feature). Channels namespaced
 * `cvStore:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import {
  getStoredCv,
  getCvInfo,
  setStoredCv,
  clearStoredCv,
  openOriginalCv,
  getDraftPrompts,
  setDraftPrompt,
} from "../services/cv-store.js";

export function registerCvStoreHandlers(): void {
  ipcMain.handle("cvStore:get", async () => getStoredCv());

  ipcMain.handle("cvStore:getInfo", async () => getCvInfo());

  ipcMain.handle("cvStore:set", async (_event, arg: unknown) => {
    const raw = typeof arg === "object" && arg !== null ? (arg as Record<string, unknown>) : {};
    const content = typeof raw.content === "string" ? raw.content : "";
    const fileName =
      typeof raw.fileName === "string" && raw.fileName.trim() ? raw.fileName.trim() : null;
    const sourcePath =
      typeof raw.filePath === "string" && raw.filePath.trim() ? raw.filePath : null;
    try {
      return await setStoredCv(content, fileName, sourcePath);
    } catch (error) {
      logger.error("handlers", "cvStore:set failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("cvStore:clear", async () => clearStoredCv());

  ipcMain.handle("cvStore:openOriginal", async () => openOriginalCv());

  ipcMain.handle("cvStore:getDraftPrompts", async () => getDraftPrompts());

  ipcMain.handle("cvStore:setDraftPrompt", async (_event, arg: unknown) => {
    const raw = typeof arg === "object" && arg !== null ? (arg as Record<string, unknown>) : {};
    if (raw.kind !== "cv" && raw.kind !== "coverLetter") {
      throw new Error('Missing or invalid "kind"');
    }
    if (typeof raw.prompt !== "string") {
      throw new Error('Missing or invalid "prompt"');
    }
    return setDraftPrompt(raw.kind, raw.prompt);
  });

  logger.info("handlers", "✓ CV store handlers registered");
}
