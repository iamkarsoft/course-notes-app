/**
 * Blog publish IPC handlers
 *
 * Thin boundary layer over the blog-publish service. All channels are
 * namespaced `blogPublish:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as blogPublish from "../services/blog-publish.js";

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

export function registerBlogPublishHandlers(): void {
  ipcMain.handle("blogPublish:getStatus", async () => blogPublish.getBlogPublishStatus());

  ipcMain.handle("blogPublish:setFolder", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const folderPath = typeof raw.folderPath === "string" ? raw.folderPath : "";
    return blogPublish.setBlogPublishFolder(folderPath);
  });

  ipcMain.handle("blogPublish:publish", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return blogPublish.publishBlogPost(requireString(raw.postId, "postId"));
  });

  ipcMain.handle("blogPublish:openFolder", async () => blogPublish.openPublishFolder());

  ipcMain.handle("blogPublish:openFolderInTerminal", async () => blogPublish.openPublishFolderInTerminal());

  ipcMain.handle("blogPublish:revealFile", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return blogPublish.revealPublishedFile(requireString(raw.postId, "postId"));
  });

  logger.info("handlers", "✓ Blog publish handlers registered");
}
