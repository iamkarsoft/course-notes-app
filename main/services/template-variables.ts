/**
 * Template variables service
 *
 * Named values (e.g. author name, site URL) a user defines once in Settings
 * and can reference as {{name}} inside Blog Post Templates. Rephrase with AI
 * is also told about them so it treats them as facts to preserve/use rather
 * than prose to rewrite.
 */

import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";

import { app, logger } from "@glaze/core/backend";

export interface TemplateVariable {
  id: string;
  name: string;
  value: string;
}

interface TemplateVariablesFile {
  variables: TemplateVariable[];
}

function storePath(): string {
  return path.join(app.getPath("userData"), "template-variables.json");
}

async function readStore(): Promise<TemplateVariablesFile> {
  try {
    const raw = await fs.promises.readFile(storePath(), "utf-8");
    const parsed = JSON.parse(raw) as TemplateVariablesFile;
    return { variables: Array.isArray(parsed.variables) ? parsed.variables : [] };
  } catch {
    return { variables: [] };
  }
}

async function writeStore(store: TemplateVariablesFile): Promise<void> {
  await fs.promises.mkdir(app.getPath("userData"), { recursive: true });
  await fs.promises.writeFile(storePath(), JSON.stringify(store, null, 2), "utf-8");
}

export async function listTemplateVariables(): Promise<TemplateVariable[]> {
  const { variables } = await readStore();
  return variables;
}

export async function createTemplateVariable(name: string, value: string): Promise<TemplateVariable> {
  const store = await readStore();
  const variable: TemplateVariable = { id: randomUUID(), name, value };
  store.variables.push(variable);
  await writeStore(store);
  logger.info("template-variables", "Created variable", { id: variable.id, name });
  return variable;
}

export async function updateTemplateVariable(id: string, name: string, value: string): Promise<TemplateVariable> {
  const store = await readStore();
  const variable = store.variables.find((v) => v.id === id);
  if (!variable) {
    throw new Error(`Variable "${id}" not found`);
  }
  variable.name = name;
  variable.value = value;
  await writeStore(store);
  logger.info("template-variables", "Updated variable", { id, name });
  return variable;
}

export async function deleteTemplateVariable(id: string): Promise<void> {
  const store = await readStore();
  store.variables = store.variables.filter((v) => v.id !== id);
  await writeStore(store);
  logger.info("template-variables", "Deleted variable", { id });
}

/** Replaces every {{name}} occurrence in `content` with the matching variable's value. */
export function applyTemplateVariables(content: string, variables: TemplateVariable[]): string {
  return variables.reduce(
    (text, variable) => text.split(`{{${variable.name}}}`).join(variable.value),
    content,
  );
}
