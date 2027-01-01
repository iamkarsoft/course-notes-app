/**
 * Handler Registration
 *
 * Register all your IPC handlers here
 */

import * as path from "path";
import { fileURLToPath } from "url";

import { appHandlers } from "./app.js";
import { registerCoursesHandlers } from "./courses.js";
import { registerPathsHandlers } from "./paths.js";
import { registerJobBoardHandlers } from "./job-board.js";
import { registerJobApplicationHandlers } from "./job-application.js";
import { registerAiImportHandlers } from "./ai-import.js";
import { registerAiSettingsHandlers } from "./ai-settings.js";
import { registerExplainChatHandlers } from "./explain-chat.js";
import { registerSyncHandlers } from "./sync.js";
import { registerBlogPublishHandlers } from "./blog-publish.js";
import { registerMetaTemplatesHandlers } from "./meta-templates.js";
import { registerTemplateVariablesHandlers } from "./template-variables.js";
import { registerCalendarPlanHandlers } from "./calendar-plan.js";
import { registerCalendarAccessHandlers } from "./calendar-access.js";
import { registerCvStoreHandlers } from "./cv-store.js";
import { registerGitHubBackupHandlers } from "./github-backup.js";
import { registerShortcutsHandlers } from "./shortcuts.js";
import { registerScrimbaHandlers } from "./scrimba.js";
import { registerSiteSessionHandlers } from "./site-session.js";
import { getSettingsWindow, openSettingsWindow } from "../windows/settings-window.js";

import { ipcMain, logger } from "@glaze/core/backend";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function registerHandlers(): void {
  logger.info("handlers", "Registering IPC handlers...");

  // Register app handlers using ipcMain API
  ipcMain.handle("app:getInfo", async (_event) => {
    return await appHandlers.getInfo();
  });

  // Return the .glaze project path (used for deep links back to the host)
  // __dirname = build/main, so two levels up is the app root
  ipcMain.handle("app:getProjectPath", async () => {
    return path.join(__dirname, "..", "..");
  });

  // Settings window handlers
  ipcMain.handle("window:openSettings", async (_event) => {
    await openSettingsWindow();
  });

  ipcMain.handle("window:closeSettings", async (_event) => {
    getSettingsWindow()?.close();
  });

  // Courses (topics / chapters / lessons) data handlers
  registerCoursesHandlers();

  // Learning paths (roadmaps: path / section / step) data handlers
  registerPathsHandlers();

  // Job board (paste a job posting, match requirements against existing topics)
  registerJobBoardHandlers();

  // Job application workflow (plan, fit report, gap questions)
  registerJobApplicationHandlers();

  // AI import (extract a learning plan from pasted text or a course URL)
  registerAiImportHandlers();

  // AI agent key management (add/remove provider API keys, choose a default)
  registerAiSettingsHandlers();

  // Explain chat (free-form Q&A with the user's default AI agent)
  registerExplainChatHandlers();

  // Sync / import / export (backup file + two-way sync)
  registerSyncHandlers();

  // Blog publish (export a post to a Markdown file with frontmatter)
  registerBlogPublishHandlers();

  // Meta templates (reusable metadata snippets to insert into blog posts)
  registerMetaTemplatesHandlers();

  // Template variables (named values referenced as {{name}} in templates + rephrase context)
  registerTemplateVariablesHandlers();

  // Calendar plan (AI builds a dated study schedule from the user's calendar)
  registerCalendarPlanHandlers();

  // Calendar access (Settings: view/request the Calendar permission)
  registerCalendarAccessHandlers();

  // CV store (the user's stored résumé, used by the Job Board draft feature)
  registerCvStoreHandlers();

  // GitHub backup (OAuth-connected upload of the data snapshot to a repo)
  registerGitHubBackupHandlers();

  // In-app keyboard shortcuts (recorded in Settings, applied in the main window)
  registerShortcutsHandlers();

  // Scrimba Explain (narrated video explainers for topics, chapters, lessons, paths)
  registerScrimbaHandlers();
  registerSiteSessionHandlers();

  logger.info("handlers", "✓ IPC handlers registered");

  // TODO: Add more handlers here using ipcMain.handle()
  // Example:
  // ipcMain.handle('file:read', async (event, path) => {
  //   const fs = await import('fs/promises');
  //   return await fs.readFile(path, 'utf-8');
  // });
}
