/**
 * Template variables IPC handlers
 *
 * Thin boundary layer over the template-variables service. All channels are
 * namespaced `templateVariables:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as templateVariables from "../services/template-variables.js";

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

export function registerTemplateVariablesHandlers(): void {
  ipcMain.handle("templateVariables:list", async () => templateVariables.listTemplateVariables());

  ipcMain.handle("templateVariables:create", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const value = typeof raw.value === "string" ? raw.value : "";
    return templateVariables.createTemplateVariable(requireString(raw.name, "name"), value);
  });

  ipcMain.handle("templateVariables:update", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const value = typeof raw.value === "string" ? raw.value : "";
    return templateVariables.updateTemplateVariable(
      requireString(raw.id, "id"),
      requireString(raw.name, "name"),
      value,
    );
  });

  ipcMain.handle("templateVariables:delete", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    await templateVariables.deleteTemplateVariable(requireString(raw.id, "id"));
  });

  logger.info("handlers", "✓ Template variables handlers registered");
}
