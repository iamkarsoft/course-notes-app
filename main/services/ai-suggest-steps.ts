/**
 * AI step suggestions
 *
 * Given a chapter/lesson topic, asks Claude for a short ordered list of
 * concrete sub-steps a learner could add to a roadmap section.
 */

import { generateObject } from "ai";
import { z } from "zod";

import { logger } from "@glaze/core/backend";

import { repairJsonReply } from "./ai-json-repair.js";
import { getAIModel } from "./ai-provider.js";

const GENERATE_TIMEOUT_MS = 60000;

const suggestedStepSchema = z.object({
  name: z.string().describe("Short, concrete title for one thing to learn or do"),
  notes: z.string().describe("1-2 sentence outline of what this step covers"),
});

const suggestedStepsSchema = z.object({
  steps: z.array(suggestedStepSchema).min(3).max(8),
});

export interface SuggestedStep {
  name: string;
  notes: string;
}

/** Suggests an ordered list of concrete steps for learning a topic, via Claude. `guidance`, if given, is
 *  free-form user direction (focus area, skill level, format preference, etc.) to steer the suggestions. */
export async function suggestLearningSteps(
  topic: string,
  existingStepNames: string[],
  guidance?: string,
): Promise<SuggestedStep[]> {
  const model = await getAIModel();

  const existingList =
    existingStepNames.length > 0
      ? `\n\nSteps already in this roadmap for this topic (do not repeat these):\n${existingStepNames.map((n) => `- ${n}`).join("\n")}`
      : "";
  const guidanceLine = guidance?.trim() ? `\n\nUser guidance to follow: ${guidance.trim()}` : "";

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: suggestedStepsSchema,
      maxOutputTokens: 2048,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Suggest a concise, ordered list of concrete steps (3-8) to learn: "${topic}".${existingList}${guidanceLine}

Each step should be something a learner can do or read (a sub-topic, exercise, or resource to look up) — short and actionable, not vague. Do not invent specific URLs.`,
    });

    logger.info("ai-suggest-steps", "Suggested steps", { topic, count: object.steps.length });
    return object.steps;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-suggest-steps", "Suggestion failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}
