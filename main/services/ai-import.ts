/**
 * AI learning-plan extraction
 *
 * Turns a pasted course outline (or a fetched course page's text) into a
 * structured Topic → Chapter → Lesson plan using Claude via the Vercel AI SDK.
 */

import { generateObject, generateText, NoObjectGeneratedError, type ModelMessage } from "ai";
import { z } from "zod";

import { logger, BrowserWindow, screen } from "@glaze/core/backend";

import { extractJsonText, repairJsonReply } from "./ai-json-repair.js";
import { getAIModel } from "./ai-provider.js";

const MAX_SOURCE_LENGTH = 150000;
const PAGE_LOAD_TIMEOUT_MS = 35000;
// If no standard load event (did-navigate/dom-ready/did-finish-load) fires within
// this grace window, fall back to polling for a non-empty <body> directly. Some
// heavy SPAs (e.g. laracasts.com series pages) commit navigation in a way that
// delays or skips every standard load signal, so the readiness promise would
// otherwise reject with "Timed out loading the page" even though the page is
// actually rendering. Bot-blocks (403/429) return a tiny error body fast and
// reliably fire did-navigate first, so they're still detected before this kicks in.
const LOAD_SIGNAL_GRACE_MS = 8000;
const BODY_POLL_INTERVAL_MS = 500;
const RENDER_SETTLE_CHECKS = 24;
const RENDER_SETTLE_INTERVAL_MS = 750;
/** Scroll-and-expand passes made when reading a course page for its lessons. */
const EXPAND_ROUNDS = 3;
const EXPAND_WAIT_MS = 1200;

/**
 * Runs in the page: scrolls the page and every scrollable panel to the bottom (to trigger lazy
 * loading), opens <details>, and clicks short "show all / curriculum / lessons"-style toggles and
 * collapsed sections in the main content. Never clicks links. Returns how many toggles it clicked.
 */
const EXPAND_CONTENT_SCRIPT = `(() => {
  try {
    const scrollables = [document.scrollingElement];
    for (const el of document.querySelectorAll("body *")) {
      if (el.scrollHeight > el.clientHeight + 50) {
        const overflow = getComputedStyle(el).overflowY;
        if (overflow === "auto" || overflow === "scroll") scrollables.push(el);
      }
    }
    for (const el of scrollables) if (el) el.scrollTop = el.scrollHeight;
    for (const d of document.querySelectorAll("details:not([open])")) d.open = true;
    const wanted = /^(show|view|see|load|expand)\\b.*\\b(all|more|lessons?|modules?|chapters?|sections?|curriculum|syllabus|content|episodes?|videos?)\\b|^expand( all)?$|^(curriculum|syllabus|course content|lessons|chapters)$/i;
    let clicked = 0;
    for (const el of document.querySelectorAll('button, [role="button"], summary')) {
      if (clicked >= 25) break;
      if (el.closest("a[href], nav, header, footer, [role='navigation'], [role='dialog']")) continue;
      const text = (el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim();
      if (!text || text.length > 40) continue;
      const collapsedSection = el.getAttribute("aria-expanded") === "false" && el.closest("main, article, section");
      if (wanted.test(text) || collapsedSection) {
        el.click();
        clicked++;
      }
    }
    return clicked;
  } catch (e) {
    return 0;
  }
})()`;
const GENERATE_TIMEOUT_MS = 90000;

export const MAX_IMAGES = 6;
export const MAX_IMAGE_BASE64_LENGTH = 12_000_000; // ~9MB decoded
const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export interface ImageInput {
  data: string;
  mimeType: string;
}

export const REALISTIC_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

/** Persistent session shared by page reads and the course-site sign-in window (`site-session.ts`). */
export const SITE_PARTITION = "persist:course-sites";

const extractedLessonSchema = z.object({
  name: z.string().describe("Short lesson/video/reading title"),
  type: z
    .enum(["markdown", "link"])
    .describe('"link" only if the source text gives an explicit URL for this item'),
  content: z
    .string()
    .describe(
      "The URL when type is link; otherwise a short markdown outline of what the lesson covers",
    ),
  tags: z.array(z.string()).describe("0-3 short topical tags"),
});

const extractedChapterSchema = z.object({
  name: z.string().describe("Chapter/module/section title"),
  lessons: z.array(extractedLessonSchema),
});

export const extractedPlanSchema = z.object({
  topicName: z.string().describe("Short descriptive title for the overall course/learning path"),
  topicDescription: z.string().describe("1-2 sentence summary of what the course covers"),
  chapters: z
    .array(extractedChapterSchema)
    .describe("Chapters/modules found in the source; empty if unstructured"),
  looseLessons: z.array(extractedLessonSchema).describe("Lessons that don't belong to any chapter"),
});

export type ExtractedPlan = z.infer<typeof extractedPlanSchema>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Loads a URL in a real browser window (so client-rendered/SPA course pages actually render) and
 * returns its visible text. Also surfaces the real HTTP status, since bot-blocked pages (403/429)
 * still "load" successfully with a body of their own.
 *
 * Some SPAs (e.g. Scrimba) gate their initial render on `document.visibilityState`, which macOS
 * derives from the window's occlusion state. A `show: false` or off-screen window is reported as
 * hidden (occlusion is nondeterministic for off-screen windows — it worked intermittently), so the
 * page never paints. To make the page reliably see itself as visible WITHOUT the user seeing the
 * window, we place it on-screen (occlusion-visible), keep it `alwaysOnTop` (never covered/occluded),
 * render it fully transparent via `setOpacity(0)`, and make it click-through so it never intercepts
 * the user's interaction with the real app. This scraper window has no Glaze preload attached, so
 * `executeJavaScript` runs in the page's main JS world — we also override the Page Visibility API
 * there each poll as reinforcement for SPAs that re-render on `visibilitychange`. */
export async function fetchUrlText(
  url: string,
  options: { includeLinks?: boolean; includeEmbeddedData?: boolean; expandContent?: boolean } = {},
): Promise<string> {
  const workArea = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    show: false,
    x: workArea.x,
    y: workArea.y,
    width: 1280,
    height: 900,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    hiddenInMissionControl: true,
    // Shares sign-ins made in the course-site sign-in window.
    webPreferences: { partition: SITE_PARTITION, backgroundThrottling: false },
  });
  win.webContents.setUserAgent(REALISTIC_USER_AGENT);
  win.setOpacity(0);
  win.setIgnoreMouseEvents(true, { forward: true });
  win.showInactive();

  try {
    // Resolve readiness on the FIRST load signal we get. `did-navigate` carries the real HTTP
    // status (needed to detect 403/429 bot-blocks), but some heavy SPAs commit navigation in a way
    // that delays or skips it even though the document actually loads — so `dom-ready` /
    // `did-finish-load` also resolve (status unknown → assume 200; blocked pages return a small
    // error body fast and reliably fire `did-navigate` first, so they still get detected).
    //
    // As a last resort, if NO standard load signal fires within LOAD_SIGNAL_GRACE_MS, we start
    // polling the page for a non-empty <body> directly and resolve 200 once one appears. This
    // rescues heavy SPAs (e.g. laracasts.com series pages) that render content without ever
    // emitting did-navigate/dom-ready/did-finish-load, which would otherwise hit the hard
    // PAGE_LOAD_TIMEOUT_MS and reject with "Timed out loading the page." Status is unknown in
    // this branch (assumed 200) — acceptable because real 403/429 bot-blocks fire did-navigate
    // quickly with their error body and resolve before the grace window elapses.
    const httpStatus = await new Promise<number>((resolve, reject) => {
      let settled = false;
      let graceTimer: NodeJS.Timeout | undefined;
      let bodyPollTimer: NodeJS.Timeout | undefined;

      const cleanup = () => {
        clearTimeout(timer);
        clearTimeout(graceTimer);
        clearInterval(bodyPollTimer);
      };
      const finish = (code: number) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(code);
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("Timed out loading the page."));
      }, PAGE_LOAD_TIMEOUT_MS);

      // If no standard signal fires within the grace window, start polling for a non-empty body.
      graceTimer = setTimeout(() => {
        if (settled) return;
        bodyPollTimer = setInterval(() => {
          if (settled) return;
          win.webContents
            .executeJavaScript<boolean>(
              `(() => { try { return !!(document.body && document.body.textContent && document.body.textContent.trim().length > 0); } catch (e) { return false; } })()`,
            )
            .then((hasBody) => {
              if (hasBody) finish(200);
            })
            .catch(() => {});
        }, BODY_POLL_INTERVAL_MS);
      }, LOAD_SIGNAL_GRACE_MS);

      const onNavigate = (...args: unknown[]) => {
        const code = args.find((a): a is number => typeof a === "number");
        finish(code ?? 200);
      };
      const onFailLoad = (...args: unknown[]) => {
        if (settled) return;
        settled = true;
        cleanup();
        const description = args.find((a): a is string => typeof a === "string");
        reject(new Error(`Could not reach URL: ${description ?? "load failed"}`));
      };

      win.webContents.once("did-navigate", onNavigate);
      win.webContents.once("dom-ready", () => finish(200));
      win.webContents.once("did-finish-load", () => finish(200));
      win.webContents.once("did-fail-load", onFailLoad);

      win.loadURL(url).catch((error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });

    if (httpStatus === 403 || httpStatus === 429) {
      throw new Error(
        `That site blocked the request (${httpStatus}). Some course sites block automated access — try pasting the outline as text instead.`,
      );
    }
    if (httpStatus >= 400) {
      throw new Error(`Failed to fetch URL: ${httpStatus}`);
    }

    // Runs in the page's main JS world (no preload attached to this window). First force the Page
    // Visibility API to report "visible" and fire a `visibilitychange`, nudging SPAs that pause or
    // gate rendering while they think the tab is hidden. Then extract text: `innerText` depends on
    // layout (which a transparent window may not fully compute), so we fall back to `textContent`
    // (script/style stripped) whenever it yields more.
    const EXTRACT_TEXT_SCRIPT = `(() => {
      try {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
        document.dispatchEvent(new Event("visibilitychange"));
      } catch (e) {}
      if (!document.body) return "";
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll("script, style, noscript").forEach((el) => el.remove());
      const textContent = (clone.textContent || "").trim();
      const innerText = (document.body.innerText || "").trim();
      return innerText.length > textContent.length ? innerText : textContent;
    })()`;

    // Give client-rendered (SPA) pages time to fetch data and render, polling until the
    // extracted text stops growing instead of a single fixed delay.
    let previousLength = -1;
    for (let i = 0; i < RENDER_SETTLE_CHECKS; i++) {
      await sleep(RENDER_SETTLE_INTERVAL_MS);
      const length = await win.webContents
        .executeJavaScript<string>(EXTRACT_TEXT_SCRIPT)
        .then((t) => (typeof t === "string" ? t.length : -1))
        .catch(() => -1);
      if (length === previousLength && length > 0) break;
      previousLength = length;
    }

    // Course pages often load their lesson list only once it's scrolled into view, or keep it
    // behind "Show all lessons" / "Curriculum" toggles. Scroll everything to the bottom and open
    // those toggles, a few rounds, waiting for the text to settle after each.
    if (options.expandContent) {
      for (let round = 0; round < EXPAND_ROUNDS; round++) {
        const clicked = await win.webContents
          .executeJavaScript<number>(EXPAND_CONTENT_SCRIPT)
          .catch(() => 0);
        await sleep(EXPAND_WAIT_MS);
        let settled = -1;
        for (let i = 0; i < 8; i++) {
          const length = await win.webContents
            .executeJavaScript<string>(EXTRACT_TEXT_SCRIPT)
            .then((t) => (typeof t === "string" ? t.length : -1))
            .catch(() => -1);
          if (length === settled && length > 0) break;
          settled = length;
          await sleep(RENDER_SETTLE_INTERVAL_MS);
        }
        logger.info("ai-import", "Expanded page content", { url, round, clicked, length: settled });
        if (clicked === 0 && round > 0) break;
      }
    }

    const text = await win.webContents.executeJavaScript<string>(EXTRACT_TEXT_SCRIPT);
    if (!text || !text.trim()) {
      logger.warn("ai-import", "fetchUrlText got no visible text", { url, httpStatus });
    }
    let pageText = typeof text === "string" ? text : "";

    // Some sites (e.g. Codecourse, an Inertia app) keep a course's episode list in data embedded
    // in the page rather than in its visible text, so add the lists found there.
    if (options.includeEmbeddedData) {
      const blobs = await win.webContents
        .executeJavaScript<string[]>(
          `(() => {
            const out = [];
            const inertia = document.querySelector("[data-page]");
            if (inertia) out.push(inertia.getAttribute("data-page") || "");
            const next = document.getElementById("__NEXT_DATA__");
            if (next) out.push(next.textContent || "");
            for (const s of document.querySelectorAll('script[type="application/ld+json"]')) out.push(s.textContent || "");
            return out.filter(Boolean);
          })()`,
        )
        .catch(() => []);
      const embedded = condenseEmbeddedData(Array.isArray(blobs) ? blobs : []);
      if (embedded) {
        logger.info("ai-import", "Added embedded page data", { url, length: embedded.length });
        pageText = `${pageText}\n\nLists found in the page's embedded data:\n${embedded}`;
      }
    }

    if (!options.includeLinks) return pageText;

    // Every distinct http(s) link with its visible text, so a listing page's items can be matched to their URLs.
    const links = await win.webContents
      .executeJavaScript<Array<{ text: string; href: string }>>(
        `(() => {
          const seen = new Set();
          const out = [];
          for (const a of document.querySelectorAll("a[href]")) {
            const href = a.href;
            if (!/^https?:/i.test(href) || seen.has(href)) continue;
            seen.add(href);
            out.push({ text: (a.innerText || a.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 160), href });
            if (out.length >= ${MAX_PAGE_LINKS}) break;
          }
          return out;
        })()`,
      )
      .catch(() => []);
    const linkLines = (Array.isArray(links) ? links : []).map(
      (l) => `- ${l.text || "(no text)"} — ${l.href}`,
    );
    return `${pageText}\n\nLinks on the page:\n${linkLines.join("\n")}`;
  } finally {
    win.destroy();
  }
}

/** Longest outline taken from a page's embedded data. */
const MAX_EMBEDDED_LENGTH = 30000;
/** Embedded-data keys that never hold course content. */
const SKIPPED_EMBEDDED_KEYS = new Set([
  "related",
  "recommended",
  "comments",
  "comment",
  "auth",
  "errors",
  "config",
  "toast",
  "user",
  "flash",
  "ziggy",
]);

function itemLabel(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const name = typeof record.title === "string" ? record.title : record.name;
  if (typeof name !== "string" || !name.trim()) return null;
  const extras = [record.duration, record.url].filter(
    (v): v is string => typeof v === "string" && v.trim() !== "" && v.length < 200,
  );
  return [name.trim(), ...extras].join(" — ");
}

function isTitledList(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length > 0 && value.some((item) => itemLabel(item) !== null);
}

function listLines(items: unknown[], indent: string, out: string[]): void {
  for (const item of items) {
    const label = itemLabel(item);
    if (!label) continue;
    out.push(`${indent}- ${label}`);
    for (const [key, child] of Object.entries(item as Record<string, unknown>)) {
      if (isTitledList(child)) {
        out.push(`${indent}  ${key}:`);
        listLines(child, `${indent}    `, out);
      }
    }
  }
}

function collectLists(value: unknown, path: string, out: string[], depth: number): void {
  if (depth > 6 || typeof value !== "object" || value === null) return;
  if (isTitledList(value)) {
    out.push(`${path}:`);
    listLines(value, "", out);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (SKIPPED_EMBEDDED_KEYS.has(key)) continue;
    collectLists(child, path ? `${path}.${key}` : key, out, depth + 1);
  }
}

/**
 * Turns JSON embedded in a page (Inertia `data-page`, Next.js `__NEXT_DATA__`, JSON-LD) into a
 * short outline of every titled list in it, e.g. a course's episodes, labelled by where it was found.
 */
export function condenseEmbeddedData(blobs: string[]): string {
  const out: string[] = [];
  for (const blob of blobs) {
    try {
      collectLists(JSON.parse(blob), "", out, 0);
    } catch {
      // Not JSON; skip it.
    }
  }
  return out.join("\n").slice(0, MAX_EMBEDDED_LENGTH);
}

/** Most links read from a listing page. */
const MAX_PAGE_LINKS = 600;
/** Most courses taken from one listing page. */
const MAX_LISTED_COURSES = 60;

export interface ListedCourse {
  name: string;
  url: string;
}

export interface CourseListing {
  /** Site or company offering the courses, e.g. "Laracasts". */
  provider: string;
  courses: ListedCourse[];
}

const courseListingSchema = z.object({
  provider: z
    .string()
    .describe('Name of the site or company offering these courses, e.g. "Laracasts"'),
  courses: z
    .array(
      z.object({
        name: z.string().describe("Course title as shown on the page"),
        url: z.string().describe("The course's own URL, copied exactly from the links list"),
      }),
    )
    .describe("Every course listed on the page, in page order"),
});

/** Site name from a URL's host, e.g. "laracasts.com" → "Laracasts". */
function providerFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const name = host.split(".")[0] ?? "";
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return "";
  }
}

/**
 * Reads a catalog/listing page (e.g. a site's courses filtered by topic) and returns each course
 * on it with its own URL. URLs are kept only if they appear among the page's real links.
 */
export async function findCoursesOnPage(listingUrl: string): Promise<CourseListing> {
  const pageText = await fetchUrlText(listingUrl, { includeLinks: true });
  const realLinks = new Set(
    [...pageText.matchAll(/ — (https?:\/\/\S+)$/gm)].map((m) => m[1].replace(/#.*$/, "")),
  );
  if (realLinks.size === 0) {
    throw new Error(
      "Couldn't read any links from that page. It may be behind a sign-in wall or blocking automated access.",
    );
  }

  const model = await getAIModel();
  logger.info("ai-import", "Finding courses on listing page", {
    url: listingUrl,
    links: realLinks.size,
  });
  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: courseListingSchema,
      maxOutputTokens: 8192,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `This is a web page that lists courses (for example a catalog filtered by a topic). List every course on it, in page order.

Rules:
- Only individual courses/series. Skip navigation, categories, instructors, filters, pricing, blog posts, and single episodes or lessons.
- Each course's "url" must be copied exactly from the "Links on the page" list — the link that opens that course. Never make up a URL.
- Use the course title as it appears on the page.

Page:
"""
${pageText.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });

    const seen = new Set<string>();
    const courses = object.courses
      .map((c) => ({ name: c.name.trim(), url: c.url.trim().replace(/#.*$/, "") }))
      .filter((c) => {
        if (!c.name || !realLinks.has(c.url) || c.url === listingUrl || seen.has(c.url))
          return false;
        seen.add(c.url);
        return true;
      })
      .slice(0, MAX_LISTED_COURSES);
    logger.info("ai-import", "Found courses on listing page", {
      proposed: object.courses.length,
      kept: courses.length,
    });
    if (courses.length === 0) {
      throw new Error(
        "Couldn't find any courses on that page. Check it's a page that lists courses, or try a different link.",
      );
    }
    return { provider: object.provider.trim() || providerFromUrl(listingUrl), courses };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Finding courses failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

const EXTRACTION_RULES = `Rules:
- Preserve the original ordering of chapters and lessons.
- Group lessons into chapters only if the source has natural sections/modules; otherwise put everything in looseLessons and leave chapters empty.
- A lesson's type is "link" only when the source gives an explicit URL for it; otherwise "markdown".
- For "link" lessons, content is exactly that URL. For "markdown" lessons, content is a short markdown outline/summary of what the lesson covers, based only on the source.
- Do not invent lessons or content not implied by the source.
- If the source ends with "Lists found in the page's embedded data", treat the course's own episode/lesson/chapter lists there as part of the course outline; ignore unrelated lists such as topics or tags.`;

/** Shared `generateObject` call + validation/error handling for every extraction entry point. */
async function runExtraction(
  input: { prompt: string } | { messages: ModelMessage[] },
): Promise<ExtractedPlan> {
  const model = await getAIModel();

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: extractedPlanSchema,
      maxOutputTokens: 8192,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      ...input,
    });

    logger.info("ai-import", "Extraction succeeded", {
      chapters: object.chapters.length,
      looseLessons: object.looseLessons.length,
    });

    const totalLessons =
      object.looseLessons.length + object.chapters.reduce((sum, c) => sum + c.lessons.length, 0);
    if (totalLessons === 0) {
      throw new Error(
        "Couldn't find any lessons in that source. The page may be behind a sign-in wall or blocking automated access — try pasting the outline as text instead.",
      );
    }

    return object;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Extraction failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
      name: error instanceof Error ? error.name : undefined,
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Extracts a structured learning plan from raw course/syllabus text via Claude. */
export async function extractLearningPlan(sourceText: string): Promise<ExtractedPlan> {
  const trimmed = sourceText.trim();
  if (!trimmed) {
    throw new Error("No course content to extract from.");
  }

  logger.info("ai-import", "Extracting learning plan", { sourceLength: trimmed.length });

  return runExtraction({
    prompt: `Extract a structured learning plan from the following course/learning-path content.

${EXTRACTION_RULES}

Course content:
"""
${trimmed.slice(0, MAX_SOURCE_LENGTH)}
"""`,
  });
}

/** Extracts a structured learning plan from one or more course/syllabus screenshots via Claude's vision input. */
export async function extractLearningPlanFromImages(images: ImageInput[]): Promise<ExtractedPlan> {
  if (images.length === 0) {
    throw new Error("No screenshots to extract from.");
  }
  if (images.length > MAX_IMAGES) {
    throw new Error(`Too many screenshots — attach at most ${MAX_IMAGES} at a time.`);
  }
  for (const image of images) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(image.mimeType)) {
      throw new Error(`Unsupported image type: ${image.mimeType}`);
    }
    if (image.data.length > MAX_IMAGE_BASE64_LENGTH) {
      throw new Error("One of the screenshots is too large. Try a smaller image.");
    }
  }

  logger.info("ai-import", "Extracting learning plan from images", { imageCount: images.length });

  return runExtraction({
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `These images are screenshots of a course/learning-path page (e.g. a curriculum or module list). Extract a structured learning plan from what's visible in them.

${EXTRACTION_RULES}`,
          },
          ...images.map((image) => ({
            type: "image" as const,
            image: image.data,
            mediaType: image.mimeType,
          })),
        ],
      },
    ],
  });
}

export interface RephraseVariable {
  name: string;
  value: string;
}

/** Rewrites a blog post's markdown content via Claude to make it clearer and better written. */
export async function rephraseContent(
  title: string,
  content: string,
  variables: RephraseVariable[] = [],
): Promise<string> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error("No content to rephrase.");
  }

  const model = await getAIModel();

  logger.info("ai-import", "Rephrasing content", {
    title,
    contentLength: trimmed.length,
    variableCount: variables.length,
  });

  const variablesBlock =
    variables.length > 0
      ? `\n\nThe author has defined these template variables (referenced in the post as {{name}}):\n${variables
          .map((v) => `- {{${v.name}}} = "${v.value}"`)
          .join(
            "\n",
          )}\nTreat each {{name}} placeholder and its resolved value as a fact to preserve exactly — do not rewrite, translate, or remove them, and use their values (not made-up ones) if you need to refer to what they represent.`
      : "";

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Rewrite the following markdown blog post titled "${title}" to make it a better article: clearer, better organized, more engaging prose, while preserving all factual content and code blocks. Keep it in markdown. Return only the rewritten markdown, with no preamble or commentary.${variablesBlock}

Original:
"""
${trimmed.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    return text.trim();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Rephrase failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Formats/tidies markdown content without rewriting the prose — normalizes
 *  heading levels, list markers, spacing, blank lines, and code fences while
 *  preserving the original wording, links, and code blocks. Used by the
 *  "Format" action available in every markdown editor. */
export async function formatContent(content: string): Promise<string> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error("No content to format.");
  }

  const model = await getAIModel();

  logger.info("ai-import", "Formatting content", { contentLength: trimmed.length });

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Tidy and format the following markdown document. Normalize heading levels (a single top-level #, then ##, ###), list markers, blockquote spacing, blank lines between blocks, and code fence languages. Fix obvious markdown syntax mistakes (e.g. missing blank line before a list, broken emphasis). Do NOT rewrite, rephrase, translate, add, or remove any prose — the wording must stay exactly the same, only the markdown structure and formatting should change. Preserve all links, images, and code blocks as-is. Return only the formatted markdown, with no preamble or commentary.

Original:
"""
${trimmed.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    return text.trim();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Format content failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Generates or rewrites markdown notes for a learning-path step.
 *  - When `notes` is empty, drafts fresh focus-point notes from the step name (and optional URL).
 *  - When `notes` has content, rewrites them to be clearer and better organized. */
export async function rephraseStepNotes(
  stepName: string,
  stepUrl: string | null,
  notes: string,
): Promise<string> {
  const trimmed = notes.trim();
  const model = await getAIModel();

  const urlLine =
    stepUrl && stepUrl.trim() !== "" ? `\nThe step has this resource link: ${stepUrl.trim()}` : "";

  if (trimmed === "") {
    logger.info("ai-import", "Generating step notes", { stepName, hasUrl: Boolean(urlLine) });
    try {
      const { text } = await generateText({
        model,
        abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
        prompt: `A learner is studying the step "${stepName}" as part of a learning path.${urlLine}\n\nDraft concise markdown study notes for this step: 3-6 focus points covering the key ideas a learner should understand, plus a short "Resources" or "Reminders" section only if it adds value. Use bullet lists. Keep it tight and practical — not a full article. Return only the markdown notes, with no preamble or commentary.`,
      });
      return text.trim();
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      logger.error("ai-import", "Step notes generation failed", {
        timedOut,
        message: error instanceof Error ? error.message : String(error),
      });
      if (timedOut) {
        throw new Error("The AI request timed out. Check your network connection and try again.");
      }
      throw error;
    }
  }

  logger.info("ai-import", "Rephrasing step notes", { stepName, contentLength: trimmed.length });
  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `Rewrite the following markdown study notes for the learning-path step "${stepName}" to make them clearer and better organized: tighten the prose, improve structure, and keep them useful as quick focus points. Preserve all factual content and any links. Keep it in markdown. Return only the rewritten markdown, with no preamble or commentary.

Original:
"""
${trimmed.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    return text.trim();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Step notes rephrase failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

export interface SuggestedVariable {
  name: string;
  value: string;
}

const suggestedVariablesSchema = z.object({
  variables: z.array(
    z.object({
      name: z.string(),
      value: z
        .string()
        .describe(
          "A sensible value for this template variable, inferred from its name and the post context",
        ),
    }),
  ),
});

/** Suggests values for template variables that have no user-defined value (e.g. {{tags}}), inferring a sensible
 * value from the variable's name and the post it's being inserted into. Variables with an obvious, deterministic
 * meaning (today's date, the post's own title) are resolved by the caller without an AI call. */
export async function suggestTemplateVariableValues(
  names: string[],
  postTitle: string,
  postContent: string,
): Promise<SuggestedVariable[]> {
  if (names.length === 0) return [];

  const model = await getAIModel();

  logger.info("ai-import", "Suggesting template variable values", { names, postTitle });

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: suggestedVariablesSchema,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `A blog post template references these variables that have no user-defined value: ${names
        .map((n) => `{{${n}}}`)
        .join(", ")}.

Infer a sensible value for each one from its name and the post below, and return exactly one entry per name (same casing). For example {{tags}} should be a short comma-separated list of relevant topical tags; {{summary}} a one-sentence summary; {{slug}} a url-safe slug of the title; etc.

Post title: "${postTitle}"

Post content:
"""
${postContent.trim().slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    return object.variables;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Suggest template variables failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

// ── Roadmap / learning-path extraction ──────────────────────────────────
//
// A roadmap is a checklist of things to learn: ordered sections of concrete
// steps (topics/skills/tools), each optionally linking to a resource.

const roadmapStepSchema = z.object({
  name: z
    .string()
    .describe("Short title of one concrete thing to learn (a topic, skill, tool, or concept)"),
  url: z
    .string()
    .describe(
      "An explicit resource URL for this step if the source gives one; otherwise an empty string",
    ),
});

const roadmapSectionSchema = z.object({
  name: z.string().describe("Section/stage/group title"),
  steps: z.array(roadmapStepSchema),
});

export const extractedRoadmapSchema = z.object({
  pathName: z.string().describe("Short descriptive title for the overall learning path / roadmap"),
  pathDescription: z.string().describe("1-2 sentence summary of what this roadmap covers"),
  sections: z
    .array(roadmapSectionSchema)
    .describe("Ordered sections/stages of the roadmap; empty if the source is unstructured"),
  looseSteps: z.array(roadmapStepSchema).describe("Steps that don't belong to any section"),
});

export type ExtractedRoadmap = z.infer<typeof extractedRoadmapSchema>;

const ROADMAP_RULES = `Rules:
- Preserve the original ordering of sections and steps.
- Group steps into sections only if the source has natural stages/groups/columns/levels; otherwise put everything in looseSteps and leave sections empty.
- Each step is a single concrete thing to learn (a topic, skill, tool, or concept). Keep step names short.
- Set a step's url only when the source gives an explicit link for it; otherwise use an empty string.
- Do not invent steps or sections not implied by the source.`;

const NO_STEPS_MESSAGE =
  "Couldn't find any steps in that source. The page may be behind a sign-in wall or blocking automated access — try pasting the roadmap as text or importing a PDF instead.";

/**
 * Leniently maps a loosely-shaped roadmap JSON (seen in the wild: `roadmap`/`levels` instead of
 * `sections`, `section`/`title` instead of `name`, string steps, missing `pathName`) onto
 * `ExtractedRoadmap`. Returns null when nothing usable is there.
 */
function normalizeRoadmap(raw: unknown, sourceText: string): ExtractedRoadmap | null {
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

  const toSteps = (value: unknown) =>
    (Array.isArray(value) ? value : [])
      .map((step) => {
        if (typeof step === "string") return { name: step.trim(), url: "" };
        if (typeof step !== "object" || step === null) return null;
        const s = step as Record<string, unknown>;
        return {
          name: str(s.name) || str(s.title) || str(s.step) || str(s.topic),
          url: str(s.url),
        };
      })
      .filter((step): step is { name: string; url: string } => Boolean(step && step.name));

  const rawSections = obj.sections ?? obj.roadmap ?? obj.levels ?? obj.stages ?? obj.modules;
  const sections = (Array.isArray(rawSections) ? rawSections : [])
    .filter(
      (section): section is Record<string, unknown> =>
        typeof section === "object" && section !== null,
    )
    .map((section) => ({
      name:
        str(section.name) ||
        str(section.section) ||
        str(section.title) ||
        str(section.level) ||
        "Section",
      steps: toSteps(section.steps ?? section.items ?? section.topics),
    }))
    .filter((section) => section.steps.length > 0);
  const looseSteps = toSteps(obj.looseSteps ?? obj.steps);

  if (sections.length === 0 && looseSteps.length === 0) return null;
  const heading = /^#\s+(.+)$/m.exec(sourceText)?.[1]?.trim() ?? "";
  return {
    pathName: str(obj.pathName) || str(obj.title) || str(obj.name) || heading || "Imported Roadmap",
    pathDescription: str(obj.pathDescription) || str(obj.description),
    sections,
    looseSteps,
  };
}

function parseRoadmapText(text: string | undefined, sourceText: string): ExtractedRoadmap | null {
  if (!text) return null;
  try {
    return normalizeRoadmap(JSON.parse(extractJsonText(text)), sourceText);
  } catch {
    return null;
  }
}

function countSteps(roadmap: ExtractedRoadmap): number {
  return roadmap.looseSteps.length + roadmap.sections.reduce((sum, s) => sum + s.steps.length, 0);
}

/**
 * Roadmap extraction: structured `generateObject` first. If the reply doesn't match the schema
 * (long sources sometimes come back with renamed keys), salvage the raw reply leniently; failing
 * that, make one plain-text JSON request with the exact shape spelled out and parse it the same way.
 */
async function runRoadmapExtraction(prompt: string, sourceText: string): Promise<ExtractedRoadmap> {
  const model = await getAIModel();
  const isTimeout = (error: unknown) => error instanceof Error && error.name === "TimeoutError";
  const timeoutError = () =>
    new Error("The AI request timed out. Check your network connection and try again.");

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      schema: extractedRoadmapSchema,
      maxOutputTokens: 16000,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt,
    });
    if (countSteps(object) === 0) throw new Error(NO_STEPS_MESSAGE);
    logger.info("ai-import", "Roadmap extraction succeeded", {
      sections: object.sections.length,
      looseSteps: object.looseSteps.length,
    });
    return object;
  } catch (error) {
    if (isTimeout(error)) throw timeoutError();
    if (!NoObjectGeneratedError.isInstance(error)) throw error;

    logger.error("ai-import", "Roadmap structured extraction didn't match schema", {
      finishReason: error.finishReason,
      cause: error.cause instanceof Error ? error.cause.message.slice(0, 500) : undefined,
      textHead: error.text?.slice(0, 500),
      textLength: error.text?.length,
    });

    const salvaged = parseRoadmapText(error.text, sourceText);
    if (salvaged) {
      logger.info("ai-import", "Roadmap salvaged from non-conforming reply", {
        steps: countSteps(salvaged),
      });
      return salvaged;
    }
  }

  let text: string;
  try {
    ({ text } = await generateText({
      model,
      maxOutputTokens: 16000,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `${prompt}

Respond with ONLY a JSON object (no markdown fences, no commentary) in exactly this shape:
{"pathName": string, "pathDescription": string, "sections": [{"name": string, "steps": [{"name": string, "url": string}]}], "looseSteps": [{"name": string, "url": string}]}`,
    }));
  } catch (error) {
    if (isTimeout(error)) throw timeoutError();
    throw error;
  }

  const parsed = parseRoadmapText(text, sourceText);
  if (!parsed) {
    logger.error("ai-import", "Roadmap JSON fallback unparseable", {
      textHead: text.slice(0, 500),
      textLength: text.length,
    });
    throw new Error(
      "The AI couldn't turn that source into a roadmap. Try again, or paste a shorter section as text.",
    );
  }
  logger.info("ai-import", "Roadmap extracted via JSON fallback", { steps: countSteps(parsed) });
  return parsed;
}

/** Extracts a structured roadmap (sections of steps) from raw text via Claude. */
export async function extractRoadmap(sourceText: string): Promise<ExtractedRoadmap> {
  const trimmed = sourceText.trim();
  if (!trimmed) {
    throw new Error("No roadmap content to extract from.");
  }

  logger.info("ai-import", "Extracting roadmap", { sourceLength: trimmed.length });

  return runRoadmapExtraction(
    `Extract a structured learning roadmap from the following content.

${ROADMAP_RULES}

Roadmap content:
"""
${trimmed.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    trimmed,
  );
}

// ── Compile a learning path's notes into a blog post ─────────────────────
//
// The user picks a learning path; we serialize its sections/steps (with their
// notes and links) into a prompt and ask Claude to weave them into a single
// coherent markdown blog post.

/** Plain-data view of a learning path, passed from the renderer. */
export interface PathSource {
  name: string;
  description: string;
  sourceUrl: string | null;
  sections: Array<{ name: string; steps: Array<{ name: string; url: string; notes: string }> }>;
  looseSteps: Array<{ name: string; url: string; notes: string }>;
}

/** Serializes a learning path into a compact markdown outline for the AI prompt. */
function pathSourceToOutline(source: PathSource): string {
  const lines: string[] = [];
  lines.push(`# ${source.name}`);
  if (source.description.trim()) lines.push(`\n${source.description.trim()}`);
  if (source.sourceUrl) lines.push(`\n_Source: ${source.sourceUrl}_`);

  const formatStep = (step: { name: string; url: string; notes: string }, indent: string) => {
    let line = `${indent}- ${step.name}`;
    if (step.url.trim()) line += ` — ${step.url.trim()}`;
    lines.push(line);
    if (step.notes.trim())
      lines.push(
        `${indent}  ${step.notes
          .trim()
          .split("\n")
          .join("\n" + indent + "  ")}`,
      );
  };

  for (const section of source.sections) {
    lines.push(`\n## ${section.name}`);
    for (const step of section.steps) formatStep(step, "  ");
  }
  if (source.looseSteps.length > 0) {
    lines.push(source.sections.length > 0 ? "\n## Other steps" : "\n## Steps");
    for (const step of source.looseSteps) formatStep(step, "  ");
  }
  return lines.join("\n");
}

/** Compiles a learning path's notes into a single markdown blog post via Claude. */
export async function compilePathToBlogPost(
  source: PathSource,
): Promise<{ title: string; content: string }> {
  const outline = pathSourceToOutline(source).trim();
  if (!outline) {
    throw new Error("This learning path has no sections or steps to compile.");
  }

  logger.info("ai-import", "Compiling path to blog post", {
    path: source.name,
    sections: source.sections.length,
    looseSteps: source.looseSteps.length,
    outlineLength: outline.length,
  });

  const model = await getAIModel();

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `You are turning a developer's learning-path notes into a single coherent blog post in markdown.

The learning path is a checklist of things they studied, organized into sections and steps. Each step may have a name, an optional resource link, and optional freeform notes the user wrote while learning. Weave all of this — the step names, the user's notes, and the overall narrative of the path — into one well-structured, readable blog post that reads as if the author is sharing what they learned and built while working through the path.

Guidelines:
- Write in first person, as the learner recounting their journey.
- Use the path's sections as H2 headings (## Section name) and group the steps under them. For loose steps with no section, put them under a final "## Wrapping up" or similarly natural heading.
- Preserve the user's notes faithfully — they are the substance of the post. Expand terse notes into full sentences only where needed for readability; do not invent facts, code, or conclusions that aren't supported by the notes or step names.
- Keep resource links as inline markdown links where the step had a URL.
- Open with a short introductory paragraph (no heading) summarizing what the path covers, drawn from the path description if present.
- Return ONLY the markdown blog post — no preamble, no commentary, no wrapping fences.
- Do not include a top-level H1 title; the post title is managed separately.

Learning path notes:
"""
${outline.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    const content = text.trim();
    if (!content) {
      throw new Error(
        "The AI returned an empty post. Try again, or add more notes to your path steps first.",
      );
    }
    return { title: source.name, content };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Compile path to blog post failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Plain-data view of a topic's learning content passed to the backend for a CV-ready skills summary. */
export interface TopicSkillsSource {
  name: string;
  description: string;
  courses: Array<{ name: string; provider: string; notes: string; completed: boolean }>;
  chapters: Array<{
    name: string;
    notes: string;
    lessons: Array<{ name: string; tags: string[]; notes: string; completed: boolean }>;
  }>;
  looseLessons: Array<{ name: string; tags: string[]; notes: string; completed: boolean }>;
}

/** Serializes a topic's courses/chapters/lessons into a compact markdown outline for the AI prompt. */
function topicSourceToOutline(source: TopicSkillsSource): string {
  const lines: string[] = [];
  lines.push(`# ${source.name}`);
  if (source.description.trim()) lines.push(`\n${source.description.trim()}`);

  if (source.courses.length > 0) {
    lines.push("\n## Courses");
    for (const course of source.courses) {
      let line = `- [${course.completed ? "x" : " "}] ${course.name}`;
      if (course.provider.trim()) line += ` (${course.provider.trim()})`;
      lines.push(line);
      if (course.notes.trim()) lines.push(`  ${course.notes.trim().split("\n").join("\n  ")}`);
    }
  }

  const formatLesson = (
    lesson: { name: string; tags: string[]; notes: string; completed: boolean },
    indent: string,
  ) => {
    let line = `${indent}- [${lesson.completed ? "x" : " "}] ${lesson.name}`;
    if (lesson.tags.length > 0) line += ` [${lesson.tags.join(", ")}]`;
    lines.push(line);
    if (lesson.notes.trim())
      lines.push(
        `${indent}  ${lesson.notes
          .trim()
          .split("\n")
          .join("\n" + indent + "  ")}`,
      );
  };

  for (const chapter of source.chapters) {
    lines.push(`\n## ${chapter.name}`);
    if (chapter.notes.trim()) lines.push(chapter.notes.trim());
    for (const lesson of chapter.lessons) formatLesson(lesson, "  ");
  }
  if (source.looseLessons.length > 0) {
    lines.push(source.chapters.length > 0 ? "\n## Other lessons" : "\n## Lessons");
    for (const lesson of source.looseLessons) formatLesson(lesson, "  ");
  }
  return lines.join("\n");
}

/** Summarizes a topic's completed courses/chapters/lessons into a CV/skills-ready markdown blurb via Claude. */
export async function summarizeTopicSkills(source: TopicSkillsSource): Promise<string> {
  const outline = topicSourceToOutline(source).trim();
  const totalItems =
    source.courses.length +
    source.looseLessons.length +
    source.chapters.reduce((sum, c) => sum + c.lessons.length, 0);
  if (totalItems === 0) {
    throw new Error("This topic has no courses or lessons to summarize yet.");
  }

  logger.info("ai-import", "Summarizing topic skills", {
    topic: source.name,
    courses: source.courses.length,
    chapters: source.chapters.length,
    looseLessons: source.looseLessons.length,
  });

  const model = await getAIModel();

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `You are helping a learner turn their course notes into a short, CV-ready summary of what they learned, suitable for pasting into a resume's "Skills" section or a LinkedIn skills list.

Below is an outline of a topic's courses, chapters, and lessons. Each item is checked "[x]" if the learner completed it, or unchecked "[ ]" if not. Tags in brackets after a lesson name are topical keywords. Indented text under an item is the learner's own notes about it.

Guidelines:
- Start the markdown with a single "#" top-level heading line containing the topic's name (the "# <name>" at the top of the outline below), so the copied output is self-titled.
- Then write a short (2-4 sentence) intro paragraph describing the overall competency gained, followed by a "## Skills" section with a bullet list of specific, resume-friendly skills/technologies.
- Base the summary primarily on COMPLETED items ([x]). Only mention an uncompleted item if it's clearly in-progress and adds real signal; otherwise ignore it.
- Extract concrete skills, tools, and concepts from the item names, tags, and notes — do not just restate the outline structure.
- Be concise, concrete, and professional — no filler, no first-person "I learned" narration in the bullets (bullets should read like resume skill entries, e.g. "REST API design with Express" not "I learned REST APIs").
- Do not invent skills that aren't supported by the outline.
- Return ONLY the markdown, with no preamble, commentary, or wrapping fences.

Topic outline:
"""
${outline.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    const content = text.trim();
    if (!content) {
      throw new Error(
        "The AI returned an empty summary. Try again once you've completed a few more lessons.",
      );
    }
    return content;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Summarize topic skills failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Plain-data view of a learning path's steps passed to the backend for a CV-ready skills summary. */
export interface PathSkillsSource {
  name: string;
  description: string;
  sections: Array<{ name: string; steps: PathSkillsStepInput[] }>;
  looseSteps: PathSkillsStepInput[];
}

export interface PathSkillsStepInput {
  name: string;
  notes: string;
  completed: boolean;
  subSteps: Array<{ name: string; notes: string; completed: boolean }>;
}

/** Serializes a learning path's sections/steps into a compact markdown outline for the AI prompt. */
function pathSourceToSkillsOutline(source: PathSkillsSource): string {
  const lines: string[] = [];
  lines.push(`# ${source.name}`);
  if (source.description.trim()) lines.push(`\n${source.description.trim()}`);

  const formatStep = (step: PathSkillsStepInput, indent: string) => {
    lines.push(`${indent}- [${step.completed ? "x" : " "}] ${step.name}`);
    if (step.notes.trim())
      lines.push(
        `${indent}  ${step.notes
          .trim()
          .split("\n")
          .join("\n" + indent + "  ")}`,
      );
    for (const sub of step.subSteps) {
      lines.push(`${indent}  - [${sub.completed ? "x" : " "}] ${sub.name}`);
      if (sub.notes.trim())
        lines.push(
          `${indent}    ${sub.notes
            .trim()
            .split("\n")
            .join("\n" + indent + "    ")}`,
        );
    }
  };

  for (const section of source.sections) {
    lines.push(`\n## ${section.name}`);
    for (const step of section.steps) formatStep(step, "  ");
  }
  if (source.looseSteps.length > 0) {
    lines.push(source.sections.length > 0 ? "\n## Other steps" : "\n## Steps");
    for (const step of source.looseSteps) formatStep(step, "  ");
  }
  return lines.join("\n");
}

/** Summarizes a learning path's completed steps into a CV/skills-ready markdown blurb via Claude. */
export async function summarizePathSkills(source: PathSkillsSource): Promise<string> {
  const outline = pathSourceToSkillsOutline(source).trim();
  const countSteps = (steps: PathSkillsStepInput[]): number =>
    steps.reduce((sum, s) => sum + 1 + s.subSteps.length, 0);
  const totalItems =
    source.looseSteps.length === 0 && source.sections.length === 0
      ? 0
      : countSteps(source.looseSteps) +
        source.sections.reduce((sum, sec) => sum + countSteps(sec.steps), 0);
  if (totalItems === 0) {
    throw new Error("This learning path has no steps to summarize yet.");
  }

  logger.info("ai-import", "Summarizing path skills", {
    path: source.name,
    sections: source.sections.length,
    looseSteps: source.looseSteps.length,
  });

  const model = await getAIModel();

  try {
    const { text } = await generateText({
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      prompt: `You are helping a learner turn their learning-path checklist into a short, CV-ready summary of what they learned, suitable for pasting into a resume's "Skills" section or a LinkedIn skills list.

Below is an outline of a learning path's sections and steps (sub-tasks are nested under their parent step). Each item is checked "[x]" if the learner completed it, or unchecked "[ ]" if not. Indented text under an item is the learner's own notes about it.

Guidelines:
- Start the markdown with a single "#" top-level heading line containing the learning path's name (the "# <name>" at the top of the outline below), so the copied output is self-titled.
- Then write a short (2-4 sentence) intro paragraph describing the overall competency gained, followed by a "## Skills" section with a bullet list of specific, resume-friendly skills/technologies.
- Base the summary primarily on COMPLETED items ([x]). Only mention an uncompleted item if it's clearly in-progress and adds real signal; otherwise ignore it.
- Extract concrete skills, tools, and concepts from the step names and notes — do not just restate the outline structure.
- Be concise, concrete, and professional — no filler, no first-person "I learned" narration in the bullets (bullets should read like resume skill entries, e.g. "REST API design with Express" not "I learned REST APIs").
- Do not invent skills that aren't supported by the outline.
- Return ONLY the markdown, with no preamble, commentary, or wrapping fences.

Learning path outline:
"""
${outline.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });
    const content = text.trim();
    if (!content) {
      throw new Error(
        "The AI returned an empty summary. Try again once you've completed a few more steps.",
      );
    }
    return content;
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Summarize path skills failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}

/** Reads a PDF file from disk and returns its extracted text. */
export async function extractPdfText(filePath: string): Promise<string> {
  const { readFile } = await import("node:fs/promises");
  let buffer: Buffer;
  try {
    buffer = await readFile(filePath);
  } catch (error) {
    logger.error("ai-import", "Failed to read PDF", { filePath, message: String(error) });
    throw new Error("Couldn't read that PDF file. Make sure the file still exists and try again.");
  }

  try {
    // Uses pdfjs-dist (the actively-maintained upstream PDF.js) directly rather than the
    // abandoned `pdf-parse` wrapper, which bundled a PDF.js build from 2018 that silently
    // returned empty text for PDFs using newer PDF features (embedded/CID fonts, modern
    // compression, etc.) even though the PDF has perfectly real, selectable text.
    //
    // pdf.js always runs an in-process "fake worker" here (it detects Electron's main process
    // as Node-like and disables the real Worker), but its fake-worker fallback still does
    // `await import(this.workerSrc)` with a runtime-computed path — esbuild can't inline that
    // (unlike the literal-string imports below), so it fails at runtime looking for a
    // `pdf.worker.mjs` file that doesn't exist next to the bundled output. Pre-registering
    // `globalThis.pdfjsWorker` with the worker module (imported here as its own literal-string
    // import, which *does* get inlined) makes pdf.js use it directly and skip that dynamic
    // import entirely. cMap/standard-font paths aren't set since they're only needed for
    // predefined non-embedded CJK encodings or render-time font substitution — not for
    // extracting text from the embedded-font PDFs this fix targets.
    const [pdfjsLib, pdfjsWorker] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.mjs"),
    ]);
    (
      globalThis as typeof globalThis & { pdfjsWorker?: { WorkerMessageHandler: unknown } }
    ).pdfjsWorker = {
      WorkerMessageHandler: pdfjsWorker.WorkerMessageHandler,
    };
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;

    let text = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
        .join("")
        .replace(/[ \t]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .trim();
      if (pageText) text += (text ? "\n\n" : "") + pageText;
    }
    text = text.trim();

    if (!text) {
      throw new Error(
        "That PDF has no extractable text (it may be a scanned image). Try a text-based PDF, or paste the roadmap as text.",
      );
    }
    return text;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("That PDF has no extractable text")) {
      throw error;
    }
    logger.error("ai-import", "Failed to parse PDF", { filePath, message: String(error) });
    throw new Error(
      "Couldn't extract text from that PDF. Try a different file or paste the roadmap as text.",
    );
  }
}

/** Plain-data view of a job posting passed to the backend for CV/cover-letter drafting. */
export interface JobDraftSource {
  title: string;
  company: string;
  mustHave: string[];
  niceToHave: string[];
  howToApply: string;
  /** The saved posting itself (formatted copy, or its raw text), so drafts can use its wording. */
  posting?: string;
  /** Job requirements the user has studied in the app (matched topics or completed path steps). */
  studiedSkills?: string[];
  /** What the user told the app beyond their CV while filling this application's gaps. */
  confirmedFacts?: string;
}

/** Longest posting text sent with a draft request. */
const MAX_DRAFT_POSTING_LENGTH = 20000;

const jobDraftSchema = z.object({
  improvedCv: z
    .string()
    .describe("The improved CV/résumé in markdown, tailored to the job's requirements."),
  coverLetter: z
    .string()
    .describe("A tailored cover letter in markdown for this specific job application."),
});

export type JobDraftResult = z.infer<typeof jobDraftSchema>;

/**
 * Uses the user's stored CV plus a job posting's requirements to draft an
 * improved CV and a tailored cover letter, following the user's editable
 * drafting prompts. Both are returned as markdown text.
 */
export async function draftJobApplication(
  cv: string,
  job: JobDraftSource,
  prompts: { cv: string; coverLetter: string },
): Promise<JobDraftResult> {
  const trimmedCv = cv.trim();
  if (!trimmedCv) {
    throw new Error("No CV on file. Add your CV in Settings first.");
  }

  const mustHave = job.mustHave.filter((s) => s.trim()).join(", ") || "—";
  const niceToHave = job.niceToHave.filter((s) => s.trim()).join(", ") || "—";
  const studied = (job.studiedSkills ?? []).filter((s) => s.trim()).join(", ");
  const posting = (job.posting ?? "").trim().slice(0, MAX_DRAFT_POSTING_LENGTH);

  logger.info("ai-import", "Drafting job application", {
    jobTitle: job.title,
    company: job.company,
    cvLength: trimmedCv.length,
    mustHaveCount: job.mustHave.length,
    niceToHaveCount: job.niceToHave.length,
    postingLength: posting.length,
    studiedSkillsCount: job.studiedSkills?.length ?? 0,
  });

  const model = await getAIModel();

  try {
    const { object } = await generateObject({
      experimental_repairText: repairJsonReply,
      model,
      abortSignal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
      schema: jobDraftSchema,
      prompt: `You are a career coach helping a job seeker tailor their application for a specific role.

The user has provided their current CV/résumé and the details of a job posting. Produce an **improved CV** and a **cover letter** written for THIS job and role, following the user's instructions for each. Don't just tidy up the original CV — rebuild it around what this employer is asking for.

Job posting:
- Title: ${job.title}
- Company: ${job.company || "—"}
- Must-have skills: ${mustHave}
- Good-to-have skills: ${niceToHave}
- How to apply: ${job.howToApply || "—"}
${studied ? `\nSkills from this posting the candidate has been studying (tracked in their learning app, beyond what the CV says): ${studied}\n` : ""}${posting ? `\nThe posting as advertised:\n"""\n${posting}\n"""\n` : ""}
${job.confirmedFacts?.trim() ? `\nWhat the candidate has confirmed about their experience beyond the CV. Treat it as true and work it in where it helps, without adding to it:\n"""\n${job.confirmedFacts.trim()}\n"""\n` : ""}
Instructions for the improved CV:
"""
${prompts.cv.trim()}
"""

Instructions for the cover letter:
"""
${prompts.coverLetter.trim()}
"""

Guidelines:
- Tailor everything to the role: open the CV with a professional summary written for this job title, use the posting's own terminology and keywords where they truthfully apply, lead with the most relevant experience and projects, and rewrite each bullet to show the outcomes this employer cares about.
- Bring out transferable experience: describe what the candidate already did in the terms this role uses (e.g. the same work framed around the posting's responsibilities and tech stack).
- Include the studied skills above in the skills section (they may be framed as recent training or self-study), and draw on them in the cover letter as skills being actively developed.
- Put the skills section in the order of the job's requirements, must-haves first.
- The cover letter must address this company and role specifically, referencing details from the posting, not generic praise.
- Stay truthful: never invent employers, job titles, dates, degrees, certifications, or achievements, and don't claim years of experience the CV or the candidate's confirmed facts don't support.
- Both outputs are markdown. Use standard markdown structure (headings, bullet lists, bold for emphasis).
- Do not include any preamble, commentary, or wrapping fences in either field — just the markdown content.

User's current CV:
"""
${trimmedCv.slice(0, MAX_SOURCE_LENGTH)}
"""`,
    });

    if (!object.improvedCv.trim() && !object.coverLetter.trim()) {
      throw new Error(
        "The AI returned empty drafts. Try again, or add more detail to your CV in Settings.",
      );
    }

    return {
      improvedCv: object.improvedCv.trim(),
      coverLetter: object.coverLetter.trim(),
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logger.error("ai-import", "Draft job application failed", {
      timedOut,
      message: error instanceof Error ? error.message : String(error),
    });
    if (timedOut) {
      throw new Error("The AI request timed out. Check your network connection and try again.");
    }
    throw error;
  }
}
