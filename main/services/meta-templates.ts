/**
 * Meta templates service
 *
 * Reusable metadata/signature snippets a user can insert into a blog post
 * before publishing (e.g. an author bio, canonical link, disclaimer). Kept
 * as user-editable templates rather than hardcoded so any user of the app
 * can define their own.
 */

import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";

import { app, logger } from "@glaze/core/backend";

export interface MetaTemplate {
  id: string;
  name: string;
  content: string;
}

interface MetaTemplatesFile {
  templates: MetaTemplate[];
}

function storePath(): string {
  return path.join(app.getPath("userData"), "meta-templates.json");
}

async function readStore(): Promise<MetaTemplatesFile> {
  try {
    const raw = await fs.promises.readFile(storePath(), "utf-8");
    const parsed = JSON.parse(raw) as MetaTemplatesFile;
    return { templates: Array.isArray(parsed.templates) ? parsed.templates : [] };
  } catch {
    return { templates: [] };
  }
}

async function writeStore(store: MetaTemplatesFile): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(storePath(), JSON.stringify(store, null, 2), "utf-8");
}

export async function listMetaTemplates(): Promise<MetaTemplate[]> {
  const { templates } = await readStore();
  return templates;
}

export async function createMetaTemplate(name: string, content: string): Promise<MetaTemplate> {
  const store = await readStore();
  const template: MetaTemplate = { id: randomUUID(), name, content };
  store.templates.push(template);
  await writeStore(store);
  logger.info("meta-templates", "Created template", { id: template.id, name });
  return template;
}

export async function updateMetaTemplate(id: string, name: string, content: string): Promise<MetaTemplate> {
  const store = await readStore();
  const template = store.templates.find((t) => t.id === id);
  if (!template) {
    throw new Error(`Template "${id}" not found`);
  }
  template.name = name;
  template.content = content;
  await writeStore(store);
  logger.info("meta-templates", "Updated template", { id, name });
  return template;
}

export async function deleteMetaTemplate(id: string): Promise<void> {
  const store = await readStore();
  store.templates = store.templates.filter((t) => t.id !== id);
  await writeStore(store);
  logger.info("meta-templates", "Deleted template", { id });
}
