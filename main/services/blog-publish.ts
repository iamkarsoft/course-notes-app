/**
 * Blog publish service
 *
 * Exports a blog post to a standalone Markdown file with Jekyll-style
 * frontmatter, in a folder the user picks once in Settings.
 */

import { execFile } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { promisify } from "util";

import { app, logger, shell } from "@glaze/core/backend";

import * as db from "./courses-db.js";
import type { BlogPost } from "./courses-db.js";

interface BlogPublishSettings {
  folderPath?: string;
}

export interface BlogPublishStatus {
  folderPath: string | null;
}

function settingsPath(): string {
  return path.join(app.getPath("userData"), "blog-publish-settings.json");
}

async function readSettings(): Promise<BlogPublishSettings> {
  try {
    const raw = await fs.promises.readFile(settingsPath(), "utf-8");
    return JSON.parse(raw) as BlogPublishSettings;
  } catch {
    return {};
  }
}

async function writeSettings(settings: BlogPublishSettings): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(settingsPath(), JSON.stringify(settings, null, 2), "utf-8");
}

export async function getBlogPublishStatus(): Promise<BlogPublishStatus> {
  const settings = await readSettings();
  return { folderPath: settings.folderPath ?? null };
}

export async function setBlogPublishFolder(folderPath: string): Promise<BlogPublishStatus> {
  const trimmed = folderPath.trim();
  await writeSettings(trimmed ? { folderPath: trimmed } : {});
  logger.info("blog-publish", "Set publish folder", { folderPath: trimmed || null });
  return { folderPath: trimmed || null };
}

async function requirePublishFolder(): Promise<string> {
  const { folderPath } = await getBlogPublishStatus();
  if (!folderPath) {
    throw new Error("Choose a blog post folder in Settings first.");
  }
  return folderPath;
}

export async function openPublishFolder(): Promise<void> {
  const folderPath = await requirePublishFolder();
  const error = await shell.openPath(folderPath);
  if (error) {
    throw new Error(error);
  }
}

const execFileAsync = promisify(execFile);

export async function openPublishFolderInTerminal(): Promise<void> {
  const folderPath = await requirePublishFolder();
  await execFileAsync("open", ["-a", "Terminal", folderPath], { timeout: 10_000 });
}

const COMBINING_DIACRITICS = /[\u0300-\u036f]/g;

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(COMBINING_DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "post";
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Jekyll's `categories` frontmatter is a bare, space-separated scalar — normalize the comma-separated UI input to that shape. */
function formatCategories(categories: string): string {
  return categories
    .split(/[,\s]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .join(" ");
}

function buildFrontmatter(post: BlogPost): string {
  const date = new Date(post.createdAt).toISOString().slice(0, 10);
  return [
    "---",
    "layout: post",
    `title: "${escapeYamlString(post.title)}"`,
    `date: ${date}`,
    `categories: ${formatCategories(post.categories)}`,
    `protected: ${post.protected}`,
    "---",
    "",
    "",
  ].join("\n");
}

function buildFileName(post: BlogPost): string {
  const date = new Date(post.createdAt).toISOString().slice(0, 10);
  return `${date}-${slugify(post.title)}.md`;
}

export async function publishBlogPost(
  postId: string,
): Promise<{ filePath: string; publishedAt: number; lastPublishedAt: number }> {
  const { folderPath } = await getBlogPublishStatus();
  if (!folderPath) {
    throw new Error("Choose a blog post folder in Settings before publishing.");
  }

  const post = db.getBlogPost(postId);
  const filePath = path.join(folderPath, buildFileName(post));
  const fileContent = buildFrontmatter(post) + post.content + "\n";

  try {
    await fs.promises.writeFile(filePath, fileContent, "utf-8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to write "${filePath}": ${message}`);
  }

  const published = db.markBlogPostPublished(postId);
  logger.info("blog-publish", "Published blog post", { postId, filePath });
  return { filePath, publishedAt: published.publishedAt!, lastPublishedAt: published.lastPublishedAt! };
}

/** Reveals the published Markdown file for a post in Finder. The path is derived the same way `publishBlogPost` names the file, since it isn't persisted separately. */
export async function revealPublishedFile(postId: string): Promise<void> {
  const post = db.getBlogPost(postId);
  if (!post.publishedAt) {
    throw new Error("This post hasn't been published yet.");
  }
  const folderPath = await requirePublishFolder();
  const filePath = path.join(folderPath, buildFileName(post));

  try {
    await fs.promises.access(filePath);
  } catch {
    throw new Error(`Published file not found at "${filePath}". Try publishing again.`);
  }

  shell.showItemInFolder(filePath);
}
