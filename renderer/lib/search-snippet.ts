/**
 * Finds `query` (already lower-cased) in a named text field and returns a short one-line
 * excerpt around the first hit, e.g. `Notes: …use hooks to share state…`. Null when absent.
 */
export function findSnippet(query: string, label: string, text: string | null | undefined): string | null {
  if (!text) return null;
  const index = text.toLowerCase().indexOf(query);
  if (index < 0) return null;
  const radius = 48;
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + query.length + radius);
  const excerpt = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${label}: ${start > 0 ? "…" : ""}${excerpt}${end < text.length ? "…" : ""}`;
}

/** First snippet found across the given [label, text] fields, or null. */
export function findSnippetInFields(
  query: string,
  fields: Array<[label: string, text: string | null | undefined]>,
): string | null {
  for (const [label, text] of fields) {
    const snippet = findSnippet(query, label, text);
    if (snippet) return snippet;
  }
  return null;
}
