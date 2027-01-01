import { marked } from "marked";
import { markedHighlight } from "marked-highlight";
import hljs from "highlight.js";

// Configure marked with syntax highlighting
marked.use(
  markedHighlight({
    langPrefix: "hljs language-",
    highlight(code, lang) {
      const language = hljs.getLanguage(lang) ? lang : "plaintext";
      return hljs.highlight(code, { language }).value;
    },
  }),
);

marked.use({
  gfm: true,
  breaks: false,
});

/**
 * Renders a markdown string to HTML.
 * Content is the user's own local notes, so dangerouslySetInnerHTML is acceptable.
 * With `breaks`, single line breaks are kept instead of joining the lines.
 */
export function renderMarkdown(markdown: string, { breaks = false } = {}): string {
  const result = marked.parse(markdown, { breaks });
  if (typeof result === "string") {
    return result;
  }
  // marked.parse is synchronous when no async extensions are registered
  return String(result);
}

/**
 * Builds a complete standalone HTML document for opening markdown in the browser.
 */
export function buildBrowserDocument(title: string, markdownHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 15px;
      line-height: 1.6;
      color: #1d1d1f;
      background: #fff;
      max-width: 760px;
      margin: 0 auto;
      padding: 48px 24px 80px;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #1c1c1e; color: #f5f5f7; }
      pre { background: #2c2c2e !important; }
      code { background: #2c2c2e; }
      a { color: #0a84ff; }
      blockquote { border-color: #3a3a3c; color: #8e8e93; }
      th { background: #2c2c2e; }
      tr:nth-child(even) { background: #242426; }
    }
    h1, h2, h3, h4, h5, h6 { font-weight: 600; line-height: 1.25; margin-top: 1.5em; margin-bottom: 0.5em; }
    h1 { font-size: 2em; border-bottom: 1px solid #d2d2d7; padding-bottom: 0.3em; }
    h2 { font-size: 1.5em; border-bottom: 1px solid #d2d2d7; padding-bottom: 0.2em; }
    a { color: #0066cc; text-decoration: none; }
    a:hover { text-decoration: underline; }
    p { margin: 0.8em 0; }
    pre {
      background: #f2f2f7;
      border-radius: 8px;
      padding: 16px;
      overflow-x: auto;
      font-size: 13px;
    }
    code {
      font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 0.9em;
      background: #f2f2f7;
      border-radius: 4px;
      padding: 0.1em 0.3em;
    }
    pre code { background: none; padding: 0; }
    blockquote {
      margin: 1em 0;
      padding: 0 1em;
      border-left: 4px solid #d2d2d7;
      color: #6e6e73;
    }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    th, td { padding: 8px 12px; border: 1px solid #d2d2d7; text-align: left; }
    th { background: #f2f2f7; font-weight: 600; }
    tr:nth-child(even) { background: #f8f8fa; }
    ul, ol { padding-left: 1.5em; margin: 0.8em 0; }
    li { margin: 0.2em 0; }
    img { max-width: 100%; border-radius: 8px; }
    hr { border: none; border-top: 1px solid #d2d2d7; margin: 2em 0; }

    /* highlight.js overrides */
    .hljs { background: transparent; padding: 0; }

    /* GitHub Dark theme for code blocks */
    .hljs-keyword, .hljs-selector-tag, .hljs-literal { color: #ff7b72; }
    .hljs-string, .hljs-title.hljs-class, .hljs-title.hljs-class.hljs-inherited { color: #a5d6ff; }
    .hljs-number, .hljs-meta { color: #79c0ff; }
    .hljs-built_in, .hljs-type { color: #ffa657; }
    .hljs-comment, .hljs-quote { color: #8b949e; font-style: italic; }
    .hljs-title.hljs-function, .hljs-title { color: #d2a8ff; }
    .hljs-attr, .hljs-variable, .hljs-template-variable { color: #7ee787; }
    .hljs-section { color: #1f6feb; font-weight: bold; }
    .hljs-addition { background: #033a16; color: #56d364; }
    .hljs-deletion { background: #67060c; color: #ffa198; }
  </style>
</head>
<body>
${markdownHtml}
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
