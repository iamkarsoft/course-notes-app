/**
 * Repairs structured AI replies that have the right content in the wrong wrapping.
 *
 * Models sometimes put a whole reply inside one field as a JSON string, for example
 * `{"improvements": "{\"recommended\": true, \"improvements\": [...]}"}`, which fails schema
 * validation even though the answer is all there. `generateObject` only calls `repairJsonReply`
 * after a reply has failed, so replies that are already valid are never touched.
 */

import { logger } from "@glaze/core/backend";

/** Pulls the JSON object out of a model reply that may be wrapped in ```json fences or prose. */
export function extractJsonText(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) return fenced[1];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns the repaired JSON text, or null when there's nothing it knows how to fix. */
export async function repairJsonReply({ text }: { text: string }): Promise<string | null> {
  const extracted = extractJsonText(text);
  const parsed = parseJson(extracted);
  if (!isPlainObject(parsed)) return null;

  const repaired: Record<string, unknown> = { ...parsed };
  let unwrapped = false;
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string" || !/^\s*[{[]/.test(value)) continue;
    const inner = parseJson(value);
    if (inner === undefined) continue;
    // The whole reply is inside this field when it holds an object repeating the field's own name
    // or when this is the reply's only field. Otherwise only this field's value was encoded.
    if (isPlainObject(inner) && (key in inner || Object.keys(parsed).length === 1)) {
      logger.info("ai-json-repair", "Unwrapped a reply sent as a JSON string", { key });
      return JSON.stringify(inner);
    }
    repaired[key] = inner;
    unwrapped = true;
  }

  if (unwrapped) {
    logger.info("ai-json-repair", "Decoded fields sent as JSON strings");
    return JSON.stringify(repaired);
  }
  // Fences or surrounding prose were the only problem.
  return extracted === text ? null : extracted;
}
