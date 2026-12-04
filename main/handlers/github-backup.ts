/**
 * GitHub backup IPC handlers — thin boundary over `services/github-backup.ts`.
 * Channels namespaced `githubBackup:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as githubBackup from "../services/github-backup.js";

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

function logged<T>(channel: string, fn: () => Promise<T>): Promise<T> {
  return fn().catch((error: unknown) => {
    logger.error("handlers", `${channel} failed`, {
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  });
}

export function registerGitHubBackupHandlers(): void {
  ipcMain.handle("githubBackup:getStatus", async () => githubBackup.getGitHubBackupStatus());

  ipcMain.handle("githubBackup:connect", async () =>
    logged("githubBackup:connect", () => githubBackup.connectGitHub()),
  );

  ipcMain.handle("githubBackup:disconnect", async () => githubBackup.disconnectGitHub());

  ipcMain.handle("githubBackup:listOwners", async () =>
    logged("githubBackup:listOwners", () => githubBackup.listGitHubOwners()),
  );

  ipcMain.handle("githubBackup:listRepos", async (_event, owner: unknown) =>
    logged("githubBackup:listRepos", () => githubBackup.listGitHubRepos(requireString(owner, "owner"))),
  );

  ipcMain.handle("githubBackup:setTarget", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const repo = typeof raw.repo === "string" ? raw.repo : null;
    return githubBackup.setGitHubBackupTarget(requireString(raw.owner, "owner"), repo);
  });

  ipcMain.handle("githubBackup:backUpNow", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return logged("githubBackup:backUpNow", () =>
      githubBackup.backUpToGitHub(requireString(raw.owner, "owner"), requireString(raw.repo, "repo")),
    );
  });

  logger.info("handlers", "✓ GitHub backup handlers registered");
}
