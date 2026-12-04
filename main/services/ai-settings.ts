/**
 * AI agent key settings
 *
 * Stores per-provider API keys encrypted via safeStorage (OS Keychain-backed),
 * persisted as base64 blobs in a small 0600 JSON file under userData. Keys are
 * never written back to the file in plaintext and never returned to the
 * renderer — only a boolean "is a key set" status crosses the IPC boundary.
 * Per-provider model selection is also stored here (plaintext model ids).
 */

import * as fs from "fs";
import * as path from "path";

import { app, safeStorage, logger } from "@glaze/core/backend";

export type AIProvider = "anthropic" | "openai" | "google";

export const AI_PROVIDERS: { id: AIProvider; label: string }[] = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
  { id: "google", label: "Google" },
];

/** Available model ids per provider, with a human-readable label. */
export const AI_MODELS: Record<AIProvider, { id: string; label: string }[]> = {
  anthropic: [
    { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
    { id: "claude-sonnet-5", label: "Claude Sonnet 5" },
    { id: "claude-opus-5", label: "Claude Opus 5" },
    { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
  ],
  openai: [
    { id: "gpt-4.1", label: "GPT-4.1" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
    { id: "gpt-4.1-nano", label: "GPT-4.1 nano" },
    { id: "o3-mini", label: "o3-mini" },
  ],
  google: [
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  ],
};

/** Default model id for a provider (first in the list). */
export function defaultModelId(provider: AIProvider): string {
  return AI_MODELS[provider][0].id;
}

interface SecretsFile {
  anthropicApiKey?: string;
  openaiApiKey?: string;
  googleApiKey?: string;
  /** Scrimba Explain (video explainers) — not an LLM provider, so it's never a default agent. */
  scrimbaApiKey?: string;
  defaultProvider?: AIProvider;
  modelIds?: Partial<Record<AIProvider, string>>;
}

const KEY_FIELD: Record<AIProvider, "anthropicApiKey" | "openaiApiKey" | "googleApiKey"> = {
  anthropic: "anthropicApiKey",
  openai: "openaiApiKey",
  google: "googleApiKey",
};

function getSecretsPath(): string {
  return path.join(app.getPath("userData"), "ai-secrets.json");
}

async function readSecrets(): Promise<SecretsFile> {
  try {
    const raw = await fs.promises.readFile(getSecretsPath(), "utf-8");
    return JSON.parse(raw) as SecretsFile;
  } catch {
    return {};
  }
}

async function writeSecrets(secrets: SecretsFile): Promise<void> {
  // mode 0600: only this user's OS account can read the file (the values inside are additionally encrypted).
  await fs.promises.writeFile(getSecretsPath(), JSON.stringify(secrets), {
    encoding: "utf-8",
    mode: 0o600,
  });
}

export async function getKeyStatus(): Promise<Record<AIProvider, boolean>> {
  const secrets = await readSecrets();
  return {
    anthropic: Boolean(secrets.anthropicApiKey),
    openai: Boolean(secrets.openaiApiKey),
    google: Boolean(secrets.googleApiKey),
  };
}

export async function getDefaultProvider(): Promise<AIProvider | null> {
  const secrets = await readSecrets();
  if (secrets.defaultProvider) return secrets.defaultProvider;
  // Back-fill for keys saved before multi-provider support existed: fall back to whichever
  // provider already has a key, so a pre-existing Anthropic key keeps working without the
  // user having to re-select it.
  const fallback = AI_PROVIDERS.find((p) => secrets[KEY_FIELD[p.id]])?.id;
  return fallback ?? null;
}

export async function setDefaultProvider(provider: AIProvider): Promise<void> {
  const secrets = await readSecrets();
  if (!secrets[KEY_FIELD[provider]]) {
    throw new Error("Add an API key for this provider before making it the default.");
  }
  secrets.defaultProvider = provider;
  await writeSecrets(secrets);
}

export async function getApiKey(provider: AIProvider): Promise<string | null> {
  const secrets = await readSecrets();
  const encoded = secrets[KEY_FIELD[provider]];
  if (!encoded) return null;

  try {
    return await safeStorage.decryptString(Buffer.from(encoded, "base64"));
  } catch (error) {
    logger.error("ai-settings", `Failed to decrypt ${provider} API key`, error);
    return null;
  }
}

export async function setApiKey(provider: AIProvider, apiKey: string): Promise<void> {
  const encrypted = await safeStorage.encryptString(apiKey);
  const secrets = await readSecrets();
  secrets[KEY_FIELD[provider]] = encrypted.toString("base64");
  if (!secrets.defaultProvider) secrets.defaultProvider = provider;
  await writeSecrets(secrets);
}

export async function clearApiKey(provider: AIProvider): Promise<void> {
  const secrets = await readSecrets();
  delete secrets[KEY_FIELD[provider]];
  if (secrets.defaultProvider === provider) delete secrets.defaultProvider;
  await writeSecrets(secrets);
}

/** Returns the stored model id for a provider, or the provider's default if none is set. */
export async function getModelId(provider: AIProvider): Promise<string> {
  const secrets = await readSecrets();
  return secrets.modelIds?.[provider] ?? defaultModelId(provider);
}

/** Returns the model ids for all providers (falling back to defaults for unset ones). */
export async function getModelIds(): Promise<Record<AIProvider, string>> {
  const secrets = await readSecrets();
  return {
    anthropic: secrets.modelIds?.anthropic ?? defaultModelId("anthropic"),
    openai: secrets.modelIds?.openai ?? defaultModelId("openai"),
    google: secrets.modelIds?.google ?? defaultModelId("google"),
  };
}

export async function hasScrimbaApiKey(): Promise<boolean> {
  return Boolean((await readSecrets()).scrimbaApiKey);
}

export async function getScrimbaApiKey(): Promise<string | null> {
  const encoded = (await readSecrets()).scrimbaApiKey;
  if (!encoded) return null;
  try {
    return await safeStorage.decryptString(Buffer.from(encoded, "base64"));
  } catch (error) {
    logger.error("ai-settings", "Failed to decrypt Scrimba API key", error);
    return null;
  }
}

export async function setScrimbaApiKey(apiKey: string): Promise<void> {
  const encrypted = await safeStorage.encryptString(apiKey);
  const secrets = await readSecrets();
  secrets.scrimbaApiKey = encrypted.toString("base64");
  await writeSecrets(secrets);
}

export async function clearScrimbaApiKey(): Promise<void> {
  const secrets = await readSecrets();
  delete secrets.scrimbaApiKey;
  await writeSecrets(secrets);
}

export async function setModelId(provider: AIProvider, modelId: string): Promise<void> {
  const secrets = await readSecrets();
  if (!secrets.modelIds) secrets.modelIds = {};
  secrets.modelIds[provider] = modelId;
  await writeSecrets(secrets);
}
