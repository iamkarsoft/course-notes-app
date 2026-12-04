/**
 * GitHub backup service
 *
 * Uploads the same full snapshot the manual "Export…" backup writes (topics,
 * learning paths, job postings, blog posts, tombstones) to a GitHub repository
 * as `course-notes-backup.json`. Auth goes through Glaze's hosted GitHub OAuth
 * preset, so tokens live in the secure token store — never in our settings file.
 * The chosen owner (the user's own account or one of their orgs) and repo name
 * are persisted in `github-backup-settings.json`; the repo is created (private)
 * on first backup if it doesn't exist yet.
 */

import * as fs from "fs";
import * as path from "path";

import { app, logger } from "@glaze/core/backend";
import { OAuthService } from "@glaze/core/oauth";

import { exportSnapshot } from "./courses-db.js";

const API_BASE = process.env.CN_GITHUB_API || "https://api.github.com";
const BACKUP_FILE_PATH = "course-notes-backup.json";
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export const githubOAuth = OAuthService.github({ scope: "repo read:user read:org" });

export interface GitHubOwner {
  login: string;
  type: "user" | "org";
}

export interface GitHubBackupStatus {
  connected: boolean;
  viewerLogin: string | null;
  owner: string | null;
  repo: string | null;
  lastBackupAt: number | null;
  lastBackupUrl: string | null;
}

interface GitHubBackupSettings {
  viewerLogin?: string;
  owner?: string;
  repo?: string;
  lastBackupAt?: number;
  lastBackupUrl?: string;
}

function settingsPath(): string {
  return path.join(app.getPath("userData"), "github-backup-settings.json");
}

async function readSettings(): Promise<GitHubBackupSettings> {
  try {
    return JSON.parse(await fs.promises.readFile(settingsPath(), "utf-8")) as GitHubBackupSettings;
  } catch {
    return {};
  }
}

async function writeSettings(settings: GitHubBackupSettings): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(settingsPath(), JSON.stringify(settings, null, 2), "utf-8");
}

/** Calls the GitHub REST API. Returns `null` for a 404 when `allow404` is set; throws on any other non-2xx. */
async function githubRequest<T>(
  method: string,
  pathname: string,
  options: { body?: unknown; allow404?: boolean } = {},
): Promise<T | null> {
  const accessToken = await githubOAuth.getAccessToken();
  const response = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });

  if (response.status === 404 && options.allow404) return null;
  if (response.status === 401) {
    throw new Error("Your GitHub session has expired. Disconnect and reconnect GitHub in Settings.");
  }
  if (!response.ok) {
    let detail = "";
    try {
      const data = (await response.json()) as { message?: string };
      detail = data.message ?? "";
    } catch {
      // Non-JSON error body; fall back to the status code alone.
    }
    logger.error("github-backup", "GitHub request failed", { method, pathname, status: response.status, detail });
    throw new Error(`GitHub request failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }
  if (response.status === 204) return null;
  return (await response.json()) as T;
}

function requireOwner(owner: string): string {
  const trimmed = owner.trim();
  if (!OWNER_PATTERN.test(trimmed)) throw new Error(`"${owner}" isn't a valid GitHub account or organization name.`);
  return trimmed;
}

function requireRepo(repo: string): string {
  const trimmed = repo.trim();
  if (!REPO_PATTERN.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw new Error(`"${repo}" isn't a valid repository name. Use letters, numbers, dots, dashes or underscores.`);
  }
  return trimmed;
}

export async function getGitHubBackupStatus(): Promise<GitHubBackupStatus> {
  const [tokens, settings] = await Promise.all([githubOAuth.getTokens(), readSettings()]);
  return {
    connected: Boolean(tokens),
    viewerLogin: tokens ? (settings.viewerLogin ?? null) : null,
    owner: settings.owner ?? null,
    repo: settings.repo ?? null,
    lastBackupAt: settings.lastBackupAt ?? null,
    lastBackupUrl: settings.lastBackupUrl ?? null,
  };
}

export async function connectGitHub(): Promise<GitHubBackupStatus> {
  await githubOAuth.authorize();
  const viewer = await githubRequest<{ login: string }>("GET", "/user");
  const settings = await readSettings();
  await writeSettings({ ...settings, viewerLogin: viewer?.login, owner: settings.owner ?? viewer?.login });
  logger.info("github-backup", "Connected GitHub", { login: viewer?.login });
  return getGitHubBackupStatus();
}

export async function disconnectGitHub(): Promise<GitHubBackupStatus> {
  await githubOAuth.removeTokens();
  const settings = await readSettings();
  await writeSettings({ ...settings, viewerLogin: undefined });
  logger.info("github-backup", "Disconnected GitHub");
  return getGitHubBackupStatus();
}

/** The signed-in user's own account first, then every organization they belong to. */
export async function listGitHubOwners(): Promise<GitHubOwner[]> {
  const [viewer, orgs] = await Promise.all([
    githubRequest<{ login: string }>("GET", "/user"),
    githubRequest<Array<{ login: string }>>("GET", "/user/orgs?per_page=100"),
  ]);
  const owners: GitHubOwner[] = viewer ? [{ login: viewer.login, type: "user" }] : [];
  for (const org of orgs ?? []) owners.push({ login: org.login, type: "org" });
  return owners;
}

/** Repository names under `owner`, most recently updated first (first 100 — any other name can still be typed). */
export async function listGitHubRepos(owner: string): Promise<string[]> {
  const validOwner = requireOwner(owner);
  const settings = await readSettings();
  const pathname =
    validOwner.toLowerCase() === settings.viewerLogin?.toLowerCase()
      ? "/user/repos?affiliation=owner&sort=updated&per_page=100"
      : `/orgs/${encodeURIComponent(validOwner)}/repos?type=all&sort=updated&per_page=100`;
  const repos = await githubRequest<Array<{ name: string }>>("GET", pathname);
  return (repos ?? []).map((r) => r.name);
}

export async function setGitHubBackupTarget(owner: string, repo: string | null): Promise<GitHubBackupStatus> {
  const settings = await readSettings();
  await writeSettings({
    ...settings,
    owner: requireOwner(owner),
    repo: repo && repo.trim() ? requireRepo(repo) : undefined,
  });
  return getGitHubBackupStatus();
}

async function ensureRepo(owner: string, repo: string, isViewer: boolean): Promise<void> {
  const existing = await githubRequest("GET", `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
    allow404: true,
  });
  if (existing) {
    // A backup holds every note, so it never goes to a repository anyone can read.
    if ((existing as { private?: boolean }).private === false) {
      throw new Error(`${owner}/${repo} is public. Choose a private repository for backups.`);
    }
    return;
  }
  const body = {
    name: repo,
    private: true,
    auto_init: true,
    description: "Course Notes backups",
  };
  await githubRequest("POST", isViewer ? "/user/repos" : `/orgs/${encodeURIComponent(owner)}/repos`, { body });
  logger.info("github-backup", "Created backup repository", { owner, repo });
}

/** True when the file in the repo holds the same data (ignoring when it was exported). */
function sameSnapshot(base64: string, snapshot: { exportedAt?: number }): boolean {
  try {
    const previous = JSON.parse(Buffer.from(base64, "base64").toString("utf-8")) as { exportedAt?: number };
    return JSON.stringify({ ...previous, exportedAt: 0 }) === JSON.stringify({ ...snapshot, exportedAt: 0 });
  } catch {
    return false;
  }
}

/** Saves the target, creates the repo if needed, and commits the current snapshot as `course-notes-backup.json`. */
export async function backUpToGitHub(owner: string, repo: string): Promise<GitHubBackupStatus> {
  const validOwner = requireOwner(owner);
  const validRepo = requireRepo(repo);
  const settings = await readSettings();
  const isViewer = validOwner.toLowerCase() === settings.viewerLogin?.toLowerCase();

  await ensureRepo(validOwner, validRepo, isViewer);

  const filePath = `/repos/${encodeURIComponent(validOwner)}/${encodeURIComponent(validRepo)}/contents/${BACKUP_FILE_PATH}`;
  const existingFile = await githubRequest<{ sha: string; content?: string }>("GET", filePath, { allow404: true });
  const snapshot = exportSnapshot();
  const content = Buffer.from(JSON.stringify(snapshot, null, 2), "utf-8").toString("base64");
  const now = Date.now();
  if (existingFile?.content && sameSnapshot(existingFile.content, snapshot)) {
    // Nothing changed since the last backup: skip the empty commit.
    await writeSettings({ ...settings, owner: validOwner, repo: validRepo, lastBackupAt: now });
    logger.info("github-backup", "Backup already up to date", { owner: validOwner, repo: validRepo });
    return getGitHubBackupStatus();
  }
  const result = await githubRequest<{ content?: { html_url?: string } }>("PUT", filePath, {
    body: {
      message: `Course Notes backup — ${new Date(now).toISOString()}`,
      content,
      ...(existingFile?.sha ? { sha: existingFile.sha } : {}),
    },
  });

  await writeSettings({
    ...settings,
    owner: validOwner,
    repo: validRepo,
    lastBackupAt: now,
    lastBackupUrl: result?.content?.html_url ?? `https://github.com/${validOwner}/${validRepo}`,
  });
  logger.info("github-backup", "Backed up to GitHub", { owner: validOwner, repo: validRepo });
  return getGitHubBackupStatus();
}
