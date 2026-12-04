// Typed IPC client for AI agent key management (aiSettings:* backend handlers).

export type AIProvider = "anthropic" | "openai" | "google";

export const AI_PROVIDERS: { id: AIProvider; label: string; placeholder: string }[] = [
  { id: "anthropic", label: "Anthropic", placeholder: "sk-ant-…" },
  { id: "openai", label: "OpenAI", placeholder: "sk-…" },
  { id: "google", label: "Google", placeholder: "AIza…" },
];

/** Available models per provider, mirroring the backend `AI_MODELS` map. */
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

export interface AiSettingsStatus {
  keyStatus: Record<AIProvider, boolean>;
  defaultProvider: AIProvider | null;
  modelIds: Record<AIProvider, string>;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const aiSettingsApi = {
  getStatus(): Promise<AiSettingsStatus> {
    return invoke<AiSettingsStatus>("aiSettings:getStatus");
  },

  setApiKey(provider: AIProvider, apiKey: string): Promise<void> {
    return invoke<void>("aiSettings:setApiKey", { provider, apiKey });
  },

  clearApiKey(provider: AIProvider): Promise<void> {
    return invoke<void>("aiSettings:clearApiKey", { provider });
  },

  setDefaultProvider(provider: AIProvider): Promise<void> {
    return invoke<void>("aiSettings:setDefaultProvider", { provider });
  },

  setModel(provider: AIProvider, modelId: string): Promise<void> {
    return invoke<void>("aiSettings:setModel", { provider, modelId });
  },
};
