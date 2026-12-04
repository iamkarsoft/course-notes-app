/**
 * Meta templates IPC handlers
 *
 * Thin boundary layer over the meta-templates service. All channels are
 * namespaced `metaTemplates:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as metaTemplates from "../services/meta-templates.js";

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

export function registerMetaTemplatesHandlers(): void {
  ipcMain.handle("metaTemplates:list", async () => metaTemplates.listMetaTemplates());

  ipcMain.handle("metaTemplates:create", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const content = typeof raw.content === "string" ? raw.content : "";
    return metaTemplates.createMetaTemplate(requireString(raw.name, "name"), content);
  });

  ipcMain.handle("metaTemplates:update", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const content = typeof raw.content === "string" ? raw.content : "";
    return metaTemplates.updateMetaTemplate(requireString(raw.id, "id"), requireString(raw.name, "name"), content);
  });

  ipcMain.handle("metaTemplates:delete", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    await metaTemplates.deleteMetaTemplate(requireString(raw.id, "id"));
  });

  logger.info("handlers", "✓ Meta templates handlers registered");
}
