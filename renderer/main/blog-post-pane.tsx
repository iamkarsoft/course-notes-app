import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ScrollArea,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  Button,
  Badge,
  Text,
  TabsRoot,
  Tabs,
  TabsTrigger,
  Textarea,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@glaze/core/components";
import {
  ChevronLeftIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  PencilIcon,
  GlobeIcon,
  UploadIcon,
  SparklesIcon,
  FileTextIcon,
  FolderOpenIcon,
  Trash2Icon,
  AlignLeftIcon,
  Wand2Icon,
} from "lucide-react";
import { useBlogPost, useUpdateBlogPost, queryKeys } from "../lib/use-courses";
import { useMetaTemplates } from "../lib/use-meta-templates";
import { useTemplateVariables } from "../lib/use-template-variables";
import { applyTemplateVariables } from "../lib/template-variables-api";
import { renderMarkdown, buildBrowserDocument } from "../lib/markdown";
import { coursesApi } from "../lib/courses-api";
import { blogPublishApi } from "../lib/blog-publish-api";
import { aiImportApi } from "../lib/ai-import-api";
import { toast } from "@glaze/core/components";
import { EditBlogPostDialog } from "./edit-blog-post-dialog";
import { DeleteBlogPostDialog } from "./delete-blog-post-dialog";
import { useAutoSave, SaveStatus } from "../lib/use-auto-save";
import { GenerateVideoButton, VideoLinks } from "./video-explainer-dialog";
import { useAutoFormatMarkdown } from "../lib/use-auto-format-markdown";

const DRAFT_TEXTAREA_ID = "blog-post-draft-textarea";

/** Wraps every case-insensitive occurrence of `query` inside `root`'s text nodes in a <mark>. Returns the match count. */
function highlightMatches(root: HTMLElement, query: string): number {
  const lowerQuery = query.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    textNodes.push(node as Text);
  }

  let count = 0;
  for (const textNode of textNodes) {
    const text = textNode.textContent ?? "";
    const lowerText = text.toLowerCase();
    let matchStart = lowerText.indexOf(lowerQuery);
    if (matchStart === -1) continue;

    const frag = document.createDocumentFragment();
    let lastEnd = 0;
    while (matchStart !== -1) {
      frag.appendChild(document.createTextNode(text.slice(lastEnd, matchStart)));
      const mark = document.createElement("mark");
      mark.className = "search-match rounded-sm bg-support-yellow/40";
      mark.textContent = text.slice(matchStart, matchStart + query.length);
      frag.appendChild(mark);
      count++;
      lastEnd = matchStart + query.length;
      matchStart = lowerText.indexOf(lowerQuery, lastEnd);
    }
    frag.appendChild(document.createTextNode(text.slice(lastEnd)));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  return count;
}

function formatPublishDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Template variables with an obvious, deterministic meaning — resolved directly instead of asking the AI. */
const BUILTIN_VARIABLE_RESOLVERS: Record<string, (postTitle: string) => string> = {
  todaydate: () =>
    new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }),
  title: (postTitle) => postTitle,
};

interface BlogPostPaneProps {
  postId: string;
  topicId: string;
  onClose: () => void;
}

export function BlogPostPane({ postId, topicId, onClose }: BlogPostPaneProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [openingBrowser, setOpeningBrowser] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const [revealing, setRevealing] = React.useState(false);
  const [rephrasing, setRephrasing] = React.useState(false);
  const [formatting, setFormatting] = React.useState(false);
  const [autoFormat, setAutoFormat] = useAutoFormatMarkdown();
  const [resolvingTemplate, setResolvingTemplate] = React.useState(false);
  const [mode, setMode] = React.useState<"preview" | "edit">("preview");
  const [draftContent, setDraftContent] = React.useState("");
  const [findQuery, setFindQuery] = React.useState("");
  const [matchIndex, setMatchIndex] = React.useState(0);
  const [matchCount, setMatchCount] = React.useState(0);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const { data: post, isLoading } = useBlogPost(postId);
  const { data: metaTemplates = [] } = useMetaTemplates();
  const { data: templateVariables = [] } = useTemplateVariables();
  const updateBlogPost = useUpdateBlogPost(topicId);
  const qc = useQueryClient();

  React.useEffect(() => {
    setMode("preview");
    setFindQuery("");
  }, [postId]);

  // Seed the draft from the post once per post — when the post first loads for
  // this postId (covering the case where the user switches to Edit before the
  // post has arrived, so draftContent would otherwise stay "" and the autosave
  // would wipe the real content). We intentionally do NOT resync on every
  // post.content change: a background refetch (e.g. the "sync:dataChanged"
  // broadcast invalidating all queries) would otherwise overwrite an in-flight
  // edit — including text the user just pasted — with the pre-edit value. The
  // autosave hook manages its own baseline resync via savedValue.
  const initializedForPostIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (post && initializedForPostIdRef.current !== postId) {
      initializedForPostIdRef.current = postId;
      setDraftContent(post.content);
    }
  }, [postId, post]);

  const renderedHtml = React.useMemo(() => {
    if (!post) return "";
    return renderMarkdown(post.content);
  }, [post]);

  React.useEffect(() => {
    const root = contentRef.current;
    if (!root || mode !== "preview") return;
    root.innerHTML = renderedHtml;
    const query = findQuery.trim();
    if (!query) {
      setMatchCount(0);
      return;
    }
    const count = highlightMatches(root, query);
    setMatchCount(count);
    setMatchIndex(0);
  }, [renderedHtml, findQuery, mode]);

  React.useEffect(() => {
    const root = contentRef.current;
    if (!root || matchCount === 0) return;
    const marks = root.querySelectorAll<HTMLElement>("mark.search-match");
    marks.forEach((mark, i) => {
      if (i === matchIndex) {
        mark.classList.remove("bg-support-yellow/40");
        mark.classList.add("bg-support-yellow");
      } else {
        mark.classList.remove("bg-support-yellow");
        mark.classList.add("bg-support-yellow/40");
      }
    });
    marks[matchIndex]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [matchIndex, matchCount]);

  function goToMatch(delta: number) {
    if (matchCount === 0) return;
    setMatchIndex((i) => (i + delta + matchCount) % matchCount);
  }

  function handleModeChange(next: string) {
    if (next === "edit" && post) {
      setDraftContent(post.content);
    }
    setMode(next as "preview" | "edit");
  }

  async function handleSaveContent(value: string) {
    if (!post) return;
    let contentToSave = value;
    if (autoFormat && value.trim()) {
      try {
        contentToSave = await aiImportApi.formatContent(value);
        setDraftContent(contentToSave);
      } catch (err) {
        console.error("[aiImport:formatContent] auto-format on save failed", err);
      }
    }
    await updateBlogPost.mutateAsync({
      id: post.id,
      title: post.title,
      content: contentToSave,
      categories: post.categories,
      protected: post.protected,
    });
  }

  const autoSave = useAutoSave({
    value: draftContent,
    savedValue: post?.content ?? "",
    save: handleSaveContent,
    enabled: mode === "edit",
  });

  async function handleOpenInBrowser() {
    if (!post) return;
    setOpeningBrowser(true);
    try {
      const doc = buildBrowserDocument(post.title, renderedHtml);
      await coursesApi.openInBrowser(doc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open in browser";
      console.error("[courses:openInBrowser] error", err);
      toast.error(msg);
    } finally {
      setOpeningBrowser(false);
    }
  }

  async function handleRephrase() {
    if (!post) return;
    setRephrasing(true);
    try {
      const fullContent = draftContent || post.content;
      const el = document.getElementById(DRAFT_TEXTAREA_ID) as HTMLTextAreaElement | null;
      const hasSelection =
        mode === "edit" &&
        el &&
        el.selectionStart !== null &&
        el.selectionEnd !== null &&
        el.selectionStart !== el.selectionEnd;

      if (hasSelection && el.selectionStart !== null && el.selectionEnd !== null) {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const selectedText = fullContent.slice(start, end);
        const rephrasedSection = await aiImportApi.rephraseContent(
          post.title,
          selectedText,
          templateVariables.map(({ name, value }) => ({ name, value })),
        );
        setDraftContent(fullContent.slice(0, start) + rephrasedSection + fullContent.slice(end));
        toast.success("Rephrased selection with AI — saved automatically");
      } else {
        const rephrased = await aiImportApi.rephraseContent(
          post.title,
          fullContent,
          templateVariables.map(({ name, value }) => ({ name, value })),
        );
        setDraftContent(rephrased);
        setMode("edit");
        toast.success("Rephrased with AI — saved automatically");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to rephrase content";
      console.error("[aiImport:rephraseContent] error", err);
      toast.error(msg);
    } finally {
      setRephrasing(false);
    }
  }

  async function handleFormat() {
    if (!post) return;
    const content = draftContent || post.content;
    if (!content.trim()) return;
    setFormatting(true);
    try {
      const formatted = await aiImportApi.formatContent(content);
      setDraftContent(formatted);
      toast.success("Formatted — saved automatically");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to format content";
      console.error("[aiImport:formatContent] error", err);
      toast.error(msg);
    } finally {
      setFormatting(false);
    }
  }

  async function handleInsertTemplate(templateContent: string) {
    if (!post) return;

    const referencedNames = Array.from(
      new Set(Array.from(templateContent.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g), (m) => m[1])),
    );
    const definedVariables = templateVariables.filter((v) => v.value.trim() !== "");
    const definedNames = new Set(definedVariables.map((v) => v.name));
    const unresolvedNames = referencedNames.filter((name) => !definedNames.has(name));

    const extraVariables: Array<{ name: string; value: string }> = [];
    const namesNeedingAi: string[] = [];
    for (const name of unresolvedNames) {
      const builtin = BUILTIN_VARIABLE_RESOLVERS[name.toLowerCase()];
      if (builtin) {
        extraVariables.push({ name, value: builtin(post.title) });
      } else {
        namesNeedingAi.push(name);
      }
    }

    if (namesNeedingAi.length > 0) {
      setResolvingTemplate(true);
      try {
        const suggested = await aiImportApi.suggestTemplateVariables(
          namesNeedingAi,
          post.title,
          draftContent || post.content,
        );
        extraVariables.push(...suggested);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to auto-fill some template variables";
        console.error("[aiImport:suggestTemplateVariables] error", err);
        toast.error(msg);
      } finally {
        setResolvingTemplate(false);
      }
    }

    const resolved = applyTemplateVariables(templateContent, [
      ...definedVariables,
      ...extraVariables,
    ]);
    const el = document.getElementById(DRAFT_TEXTAREA_ID) as HTMLTextAreaElement | null;
    if (el && document.activeElement === el && el.selectionStart !== null) {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const next = draftContent.slice(0, start) + resolved + draftContent.slice(end);
      setDraftContent(next);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + resolved.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      setDraftContent((current) => resolved + (current ? "\n\n" + current : ""));
    }
  }

  async function handlePublish() {
    if (!post) return;
    const alreadyPublished = post.publishedAt != null;
    setPublishing(true);
    try {
      const { filePath } = await blogPublishApi.publish(postId);
      void qc.invalidateQueries({ queryKey: queryKeys.blogPost(postId) });
      toast.success(
        alreadyPublished
          ? `Updated published file ${filePath.split("/").pop()}`
          : `Published to ${filePath.split("/").pop()}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to publish";
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  }

  async function handleRevealPublishedFile() {
    if (!post) return;
    setRevealing(true);
    try {
      await blogPublishApi.revealFile(postId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to show published file";
      toast.error(msg);
    } finally {
      setRevealing(false);
    }
  }

  if (isLoading || !post) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-13 shrink-0 flex items-center px-4">
          <div className="flex-1 h-5 w-40 rounded-control bg-well animate-pulse" />
        </div>
        <div className="flex flex-col gap-3 px-4 py-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-4 rounded-control bg-well animate-pulse"
              style={{ width: `${70 + i * 5}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <Button variant="glass" size="large" iconOnly aria-label="Back" onClick={onClose}>
                <ChevronLeftIcon className="size-4.5" />
              </Button>
              <ToolbarTitle>{post.title}</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <TabsRoot value={mode} onValueChange={handleModeChange}>
                <Tabs variant="glass" size="small">
                  <TabsTrigger value="preview">Preview</TabsTrigger>
                  <TabsTrigger value="edit">Edit</TabsTrigger>
                </Tabs>
              </TabsRoot>
              <Button
                variant="glass"
                size="large"
                onClick={handleRephrase}
                disabled={rephrasing}
                aria-label="Rephrase with AI"
              >
                <SparklesIcon className="size-4.5" />
                {rephrasing ? "Rephrasing…" : "Rephrase with AI"}
              </Button>
              {mode === "preview" && (
                <>
                  <ToolbarSearchButton value={findQuery} onChange={setFindQuery} size="large" />
                  {findQuery.trim() && (
                    <>
                      <Text variant="small" color="tertiary" className="tabular-nums shrink-0">
                        {matchCount > 0 ? `${matchIndex + 1} of ${matchCount}` : "No results"}
                      </Text>
                      <Button
                        variant="glass"
                        size="large"
                        iconOnly
                        aria-label="Previous match"
                        disabled={matchCount === 0}
                        onClick={() => goToMatch(-1)}
                      >
                        <ChevronUpIcon className="size-4.5" />
                      </Button>
                      <Button
                        variant="glass"
                        size="large"
                        iconOnly
                        aria-label="Next match"
                        disabled={matchCount === 0}
                        onClick={() => goToMatch(1)}
                      >
                        <ChevronDownIcon className="size-4.5" />
                      </Button>
                    </>
                  )}
                  <Button
                    variant="glass"
                    size="large"
                    onClick={handlePublish}
                    disabled={publishing}
                    aria-label={
                      post.publishedAt ? "Update published blog post" : "Publish blog post"
                    }
                  >
                    <UploadIcon className="size-4.5" />
                    {post.publishedAt ? "Update" : "Publish"}
                  </Button>
                  {post.publishedAt != null && (
                    <Button
                      variant="glass"
                      size="large"
                      iconOnly
                      onClick={handleRevealPublishedFile}
                      disabled={revealing}
                      aria-label="Show published file in Finder"
                    >
                      <FolderOpenIcon className="size-4.5" />
                    </Button>
                  )}
                  <Button
                    variant="glass"
                    size="large"
                    onClick={handleOpenInBrowser}
                    disabled={openingBrowser}
                    aria-label="Open in browser"
                  >
                    <GlobeIcon className="size-4.5" />
                    Open in Browser
                  </Button>
                  <GenerateVideoButton entityType="blogPost" entityId={post.id} />
                  <Button
                    variant="glass"
                    size="large"
                    iconOnly
                    aria-label="Edit blog post details"
                    onClick={() => setEditOpen(true)}
                  >
                    <PencilIcon className="size-4.5" />
                  </Button>
                  <Button
                    variant="glass"
                    size="large"
                    iconOnly
                    aria-label="Delete blog post"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2Icon className="size-4.5" />
                  </Button>
                </>
              )}
              {mode === "edit" && (
                <>
                  <Button
                    variant="glass"
                    size="large"
                    onClick={handleFormat}
                    disabled={formatting}
                    aria-label="Format markdown"
                  >
                    <AlignLeftIcon className="size-4.5" />
                    {formatting ? "Formatting…" : "Format"}
                  </Button>
                  <Button
                    variant={autoFormat ? "accent" : "glass"}
                    size="large"
                    iconOnly
                    onClick={() => setAutoFormat((v) => !v)}
                    aria-label="Auto-format markdown"
                    aria-pressed={autoFormat}
                    title={autoFormat ? "Auto-format on save: ON" : "Auto-format on save: OFF"}
                  >
                    <Wand2Icon className="size-4.5" />
                  </Button>
                  <DropdownMenu disabled={metaTemplates.length === 0 || resolvingTemplate}>
                    <DropdownMenuTrigger
                      aria-label="Insert template"
                      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                    >
                      <FileTextIcon className="size-4.5" />
                      {resolvingTemplate ? "Filling in…" : "Insert Template"}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {metaTemplates.map((template) => (
                        <DropdownMenuItem
                          key={template.id}
                          onSelect={() => handleInsertTemplate(template.content)}
                        >
                          {template.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <SaveStatus dirty={autoSave.dirty} saving={autoSave.saving} />
                </>
              )}
            </ToolbarActions>
          </Toolbar>
        }
      >
        <div className="px-5 py-4">
          {mode === "preview" && (
            <>
              <VideoLinks entityType="blogPost" entityId={post.id} align="start" />
              {post.publishedAt != null && (
                <div className="flex items-center gap-2 mb-3">
                  <Badge color="green" size="small">
                    Published
                  </Badge>
                  <Text variant="small" color="tertiary">
                    {formatPublishDate(post.publishedAt)}
                    {post.lastPublishedAt != null && post.lastPublishedAt !== post.publishedAt
                      ? ` · Updated ${formatPublishDate(post.lastPublishedAt)}`
                      : ""}
                  </Text>
                </div>
              )}
              <div ref={contentRef} className="prose-content" />
            </>
          )}
          {mode === "edit" && (
            <Textarea
              id={DRAFT_TEXTAREA_ID}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder="Write your post in markdown…"
              className="min-h-[360px] max-h-none"
              autoFocus
            />
          )}
        </div>
      </ScrollArea>

      {editOpen && (
        <EditBlogPostDialog
          post={post}
          topicId={topicId}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
      {deleteOpen && (
        <DeleteBlogPostDialog
          post={post}
          topicId={topicId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onDeleted={onClose}
        />
      )}
    </>
  );
}
