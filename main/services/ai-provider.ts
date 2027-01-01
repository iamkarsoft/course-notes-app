/**
 * Resolves the app's configured default AI agent (provider + key + model) to a
 * Vercel AI SDK LanguageModel, so callers just do `model: await getAIModel()`
 * regardless of which provider the user picked in Settings.
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel, ToolSet } from "ai";

import { AI_PROVIDERS, getApiKey, getDefaultProvider, getModelId, type AIProvider } from "./ai-settings.js";

function providerLabel(provider: AIProvider): string {
  return AI_PROVIDERS.find((p) => p.id === provider)?.label ?? provider;
}

/** Returns the LanguageModel for the user's default AI agent, or throws a user-facing error if none is configured. */
export async function getAIModel(): Promise<LanguageModel> {
  return (await resolveAgent()).model;
}

/** The same model, with its provider's own web search for it to use. */
export async function getWebSearchAgent(): Promise<{ model: LanguageModel; tools: ToolSet }> {
  const { model, searchTools } = await resolveAgent();
  return { model, tools: searchTools() };
}

async function resolveAgent(): Promise<{ model: LanguageModel; searchTools: () => ToolSet }> {
  const provider = await getDefaultProvider();
  if (!provider) {
    throw new Error("No AI agent configured. Add an API key in Settings and set it as default.");
  }

  const apiKey = await getApiKey(provider);
  if (!apiKey) {
    throw new Error(`${providerLabel(provider)} API key not set. Add one in Settings.`);
  }

  const modelId = await getModelId(provider);

  switch (provider) {
    case "anthropic": {
      // Claude Opus 4.7+ / Opus 5 / Sonnet 5 reject `temperature`, `top_p`, and
      // `top_k` (400 error: "deprecated for this model"). The Vercel AI SDK
      // defaults `temperature` to 0 on every call, which triggers this. The
      // `transformRequestBody` option is dropped by `createAnthropic` before
      // reaching the model, so intercept the request at the `fetch` layer and
      // strip the deprecated sampling params from the JSON body.
      const stripDeprecatedSamplingParams = async (
        input: URL | string,
        init: { body?: string } & Record<string, unknown> | undefined,
      ) => {
        if (init?.body && typeof init.body === "string") {
          try {
            const parsed = JSON.parse(init.body) as Record<string, unknown>;
            if ("temperature" in parsed || "top_p" in parsed || "top_k" in parsed) {
              const { temperature, top_p, top_k, ...rest } = parsed;
              void temperature;
              void top_p;
              void top_k;
              init = { ...init, body: JSON.stringify(rest) };
            }
          } catch {
            // Not JSON or unparseable — leave the body untouched.
          }
        }
        return globalThis.fetch(input as unknown as URL, init as unknown as Record<string, unknown>);
      };
      // `fetch` is supported at runtime by `createAnthropic` but not exposed in
      // its TypeScript types, so cast the options bag to satisfy the compiler.
      const anthropicOptions = { apiKey, fetch: stripDeprecatedSamplingParams, ...(process.env.CN_ANTHROPIC_API ? { baseURL: process.env.CN_ANTHROPIC_API } : {}) } as unknown as Parameters<typeof createAnthropic>[0];
      const anthropic = createAnthropic(anthropicOptions);
      return {
        model: anthropic(modelId),
        searchTools: () => ({ web_search: anthropic.tools.webSearch_20250305({ maxUses: 6 }) }),
      };
    }
    case "openai": {
      const openai = createOpenAI({ apiKey, ...(process.env.CN_OPENAI_API ? { baseURL: process.env.CN_OPENAI_API } : {}) });
      return {
        model: openai(modelId),
        searchTools: () => ({ web_search: openai.tools.webSearch({}) }),
      };
    }
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey });
      return {
        model: google(modelId),
        searchTools: () => ({ google_search: google.tools.googleSearch({}) }),
      };
    }
  }
}
