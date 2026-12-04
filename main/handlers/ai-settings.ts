/**
 * AI agent key management IPC handlers
 *
 * Lets the user add/remove an API key per provider, choose a default, and
 * select which model each provider uses.
 * Channels namespaced `aiSettings:*`. Keys are never sent to the renderer —
 * only booleans (has a key), the default provider id, and model ids cross the boundary.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import {
  AI_PROVIDERS,
  getKeyStatus,
  getDefaultProvider,
  setDefaultProvider,
  setApiKey,
  clearApiKey,
  getModelIds,
  setModelId,
  type AIProvider,
} from "../services/ai-settings.js";

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("Expected an object argument");
  }
  return value as Record<string, unknown>;
}

function requireProvider(value: unknown): AIProvider {
  if (typeof value !== "string" || !AI_PROVIDERS.some((p) => p.id === value)) {
    throw new Error('Missing or invalid "provider"');
  }
  return value as AIProvider;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value.trim();
}

export function registerAiSettingsHandlers(): void {
  ipcMain.handle("aiSettings:getStatus", async () => ({
    keyStatus: await getKeyStatus(),
    defaultProvider: await getDefaultProvider(),
    modelIds: await getModelIds(),
  }));

  ipcMain.handle("aiSettings:setApiKey", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const provider = requireProvider(raw.provider);
    await setApiKey(provider, requireString(raw.apiKey, "apiKey"));
  });

  ipcMain.handle("aiSettings:clearApiKey", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    await clearApiKey(requireProvider(raw.provider));
  });

  ipcMain.handle("aiSettings:setDefaultProvider", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    await setDefaultProvider(requireProvider(raw.provider));
  });

  ipcMain.handle("aiSettings:setModel", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    await setModelId(requireProvider(raw.provider), requireString(raw.modelId, "modelId"));
  });

  logger.info("handlers", "✓ AI settings handlers registered");
}
