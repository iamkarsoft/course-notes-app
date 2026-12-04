import React from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  ScrollArea,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  Textarea,
  Button,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  AlertDialog,
  Text,
  toast,
  Checkbox,
} from "@glaze/core/components";
import {
  SendIcon,
  SparklesIcon,
  PlusIcon,
  HistoryIcon,
  Trash2Icon,
  MessageSquareIcon,
  ChevronLeftIcon,
  DownloadIcon,
  FileTextIcon,
  MapIcon,
  PaperclipIcon,
  FileIcon,
  XIcon,
} from "lucide-react";
import { renderMarkdown } from "../lib/markdown";
import {
  explainChatApi,
  type ExplainChatMessage,
  type ExplainChatImage,
  type ExplainConversationSummary,
  type GeneratedBlogPost,
  type GeneratedPath,
} from "../lib/explain-chat-api";
import {
  useSaveExplainConversation,
  useExplainConversations,
  useDeleteExplainConversation,
} from "../lib/use-explain-chat";
import { HubListRow } from "./hub-list-row";
import { CreateBlogPostFromChatDialog } from "./create-blog-post-from-chat-dialog";
import { CreatePathFromChatDialog } from "./create-path-from-chat-dialog";
import { GenerateVideoButton, VideoLinks } from "./video-explainer-dialog";

function formatRelativeTime(ts: number): string {
  const diffMs = Date.now() - ts;
  const minute = 60_000;
  const hour = 3_600_000;
  const day = 86_400_000;
  if (diffMs < minute) return "just now";
  if (diffMs < hour) return `${Math.floor(diffMs / minute)}m ago`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)}h ago`;
  return `${Math.floor(diffMs / day)}d ago`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toUpperCase() : "FILE";
}

const MAX_CHAT_IMAGES = 4;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

interface PendingImage {
  name: string;
  dataUrl: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function dataUrlToImagePayload(dataUrl: string): { data: string; mimeType: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error("Invalid image data");
  return { mimeType: match[1], data: match[2] };
}

export function ExplainChat() {
  const [messages, setMessages] = React.useState<ExplainChatMessage[]>([]);
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [input, setInput] = React.useState("");
  const [isSending, setIsSending] = React.useState(false);
  const [showHistory, setShowHistory] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<ExplainConversationSummary | null>(null);
  const [selectMode, setSelectMode] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [generatingPost, setGeneratingPost] = React.useState(false);
  const [draftPost, setDraftPost] = React.useState<GeneratedBlogPost | null>(null);
  const [generatingPath, setGeneratingPath] = React.useState(false);
  const [draftPath, setDraftPath] = React.useState<GeneratedPath | null>(null);
  const [isDragOver, setIsDragOver] = React.useState(false);
  const [isReadingFile, setIsReadingFile] = React.useState(false);
  const [pendingImages, setPendingImages] = React.useState<PendingImage[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const saveConversation = useSaveExplainConversation();
  const { data: conversations = [] } = useExplainConversations();
  const deleteConversation = useDeleteExplainConversation();

  // Kept in sync with `messages` so sequential file-drop handling (which appends one message
  // per file, awaiting a save in between) always builds on the latest state instead of a stale
  // closure from whichever render started the loop.
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // The Videos page links back to a video's source chat with ?chat=<id>.
  const navigate = useNavigate();
  const { chat: chatToOpen } = useSearch({ strict: false });
  React.useEffect(() => {
    if (!chatToOpen) return;
    void handleResume(chatToOpen);
    void navigate({ to: "/explain", search: {}, replace: true });
  }, [chatToOpen]);

  async function handleSend() {
    const content = input.trim();
    if ((!content && pendingImages.length === 0) || isSending) return;

    const images: ExplainChatImage[] | undefined =
      pendingImages.length > 0
        ? pendingImages.map((img) => ({ name: img.name, ...dataUrlToImagePayload(img.dataUrl) }))
        : undefined;

    const nextMessages: ExplainChatMessage[] = [
      ...messagesRef.current,
      { role: "user", content, ...(images ? { images } : {}) },
    ];
    setMessages(nextMessages);
    messagesRef.current = nextMessages;
    setInput("");
    setPendingImages([]);
    setIsSending(true);
    try {
      const reply = await explainChatApi.ask(nextMessages);
      const finalMessages: ExplainChatMessage[] = [
        ...nextMessages,
        { role: "assistant", content: reply },
      ];
      setMessages(finalMessages);
      messagesRef.current = finalMessages;
      try {
        const saved = await saveConversation.mutateAsync({
          id: conversationId,
          messages: finalMessages,
        });
        setConversationId(saved.id);
      } catch (saveErr) {
        console.error("[explainChat:save] error", saveErr);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to get a response";
      console.error("[explainChat:ask] error", err);
      toast.error(msg);
      setMessages(nextMessages);
    } finally {
      setIsSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  function handleNewChat() {
    setMessages([]);
    setConversationId(null);
    setInput("");
  }

  async function handleResume(id: string) {
    try {
      const conversation = await explainChatApi.get(id);
      setMessages(conversation.messages);
      setConversationId(conversation.id);
      setShowHistory(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversation");
    }
  }

  async function handleGenerateBlogPost() {
    if (messages.length === 0 || generatingPost) return;
    setGeneratingPost(true);
    try {
      const post = await explainChatApi.generateBlogPost(messages);
      setDraftPost(post);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate blog post");
    } finally {
      setGeneratingPost(false);
    }
  }

  async function handleGeneratePath() {
    if (messages.length === 0 || generatingPath) return;
    setGeneratingPath(true);
    try {
      const path = await explainChatApi.generatePath(messages);
      setDraftPath(path);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate learning roadmap");
    } finally {
      setGeneratingPath(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    await deleteConversation.mutateAsync(deleteTarget.id);
    setDeleteTarget(null);
  }

  function toggleSelectMode() {
    setSelectMode((prev) => !prev);
    setSelectedIds(new Set());
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = [...selectedIds];
    await Promise.all(ids.map((id) => deleteConversation.mutateAsync(id)));
    setSelectedIds(new Set());
    setSelectMode(false);
    setBulkDeleteOpen(false);
  }

  async function handleExport(conversation: ExplainConversationSummary) {
    try {
      const defaultName = `${
        conversation.title
          .replace(/[\\/:*?"<>|]+/g, "")
          .trim()
          .slice(0, 60) || "conversation"
      }.md`;
      const result = await window.glazeAPI.dialog.showSaveDialog({
        title: "Export chat",
        defaultPath: defaultName,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (result.canceled || !result.filePath) return;
      await explainChatApi.export(conversation.id, result.filePath);
      toast.success("Chat exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to export chat");
    }
  }

  /** Reads a dropped/pasted/picked non-image file and injects its content as a user message. */
  async function handleFileRead(file: File) {
    const filePath = window.glazeAPI.webUtils.getPathForFile(file);
    if (!filePath) {
      toast.error("Couldn't resolve that file's path. Try the paperclip button instead.");
      return;
    }
    const { name, content, sizeBytes } = await explainChatApi.readFile(filePath);
    const trimmed = content.length > 20000 ? `${content.slice(0, 20000)}\n\n…(truncated)` : content;
    const fileMessage = `Here's the content of \`${name}\`:\n\n\`\`\`\n${trimmed}\n\`\`\``;
    const nextMessages: ExplainChatMessage[] = [
      ...messagesRef.current,
      { role: "user", content: fileMessage, attachment: { name, sizeBytes } },
    ];
    setMessages(nextMessages);
    messagesRef.current = nextMessages;
    try {
      const saved = await saveConversation.mutateAsync({
        id: conversationId,
        messages: nextMessages,
      });
      setConversationId(saved.id);
    } catch (saveErr) {
      console.error("[explainChat:save] error", saveErr);
    }
  }

  /** Stages a dropped/pasted/picked image as a thumbnail to send alongside the next message. */
  async function addPendingImage(file: File) {
    if (pendingImages.length >= MAX_CHAT_IMAGES) {
      toast.error(`You can attach at most ${MAX_CHAT_IMAGES} images at a time.`);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error(`Unsupported image type${file.type ? `: ${file.type}` : ""}.`);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error(
        `"${file.name || "Image"}" is too large. Try an image under ${formatFileSize(MAX_IMAGE_BYTES)}.`,
      );
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setPendingImages((prev) => [...prev, { name: file.name || "image", dataUrl }]);
  }

  /** Routes one incoming file (drag-drop, clipboard paste, or the paperclip picker) by type. */
  async function handleIncomingFile(file: File) {
    try {
      if (file.type.startsWith("image/")) {
        await addPendingImage(file);
      } else {
        await handleFileRead(file);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to read that file");
    }
  }

  async function handleIncomingFiles(files: File[]) {
    if (files.length === 0 || isReadingFile) return;
    setIsReadingFile(true);
    try {
      for (const file of files) {
        await handleIncomingFile(file);
      }
    } finally {
      setIsReadingFile(false);
    }
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOver(false);
    void handleIncomingFiles([...event.dataTransfer.files]);
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = [...event.clipboardData.items]
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);
    if (files.length === 0) return;
    event.preventDefault();
    void handleIncomingFiles(files);
  }

  function handleAttachFile() {
    if (isReadingFile) return;
    fileInputRef.current?.click();
  }

  function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? [...event.target.files] : [];
    event.target.value = "";
    void handleIncomingFiles(files);
  }

  if (showHistory) {
    return (
      <>
        <ScrollArea
          className="h-full"
          toolbar={
            <Toolbar>
              <ToolbarContent>
                <Button
                  variant="glass"
                  size="large"
                  iconOnly
                  aria-label={selectMode ? "Cancel selection" : "Back"}
                  onClick={() => (selectMode ? toggleSelectMode() : setShowHistory(false))}
                >
                  <ChevronLeftIcon className="size-4.5" />
                </Button>
                <ToolbarTitle>
                  {selectMode ? `${selectedIds.size} selected` : "Chat History"}
                </ToolbarTitle>
              </ToolbarContent>
              <ToolbarActions>
                {selectMode ? (
                  <Button
                    variant="transparent"
                    size="small"
                    disabled={selectedIds.size === 0}
                    onClick={() => setBulkDeleteOpen(true)}
                  >
                    Delete
                  </Button>
                ) : (
                  conversations.length > 0 && (
                    <Button variant="transparent" size="small" onClick={toggleSelectMode}>
                      Select
                    </Button>
                  )
                )}
              </ToolbarActions>
            </Toolbar>
          }
        >
          <div className="px-5 py-4">
            {conversations.length === 0 ? (
              <EmptyState placement="center">
                <EmptyStateTitle>No saved chats yet</EmptyStateTitle>
                <EmptyStateDescription>
                  Conversations are saved here automatically as you chat.
                </EmptyStateDescription>
              </EmptyState>
            ) : (
              <div className="flex flex-col gap-0.5">
                {conversations.map((conversation) => (
                  <HubListRow
                    key={conversation.id}
                    icon={
                      selectMode ? (
                        <Checkbox
                          checked={selectedIds.has(conversation.id)}
                          onCheckedChange={() => {}}
                          tabIndex={-1}
                          className="pointer-events-none"
                        />
                      ) : (
                        <MessageSquareIcon className="size-4 text-tertiary" />
                      )
                    }
                    title={conversation.title}
                    subtitle={`${conversation.messageCount} message${conversation.messageCount === 1 ? "" : "s"}`}
                    onClick={() =>
                      selectMode
                        ? toggleSelected(conversation.id)
                        : void handleResume(conversation.id)
                    }
                    accessory={
                      selectMode ? (
                        <Text variant="small" color="tertiary">
                          {formatRelativeTime(conversation.updatedAt)}
                        </Text>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Text variant="small" color="tertiary">
                            {formatRelativeTime(conversation.updatedAt)}
                          </Text>
                          {/* Stops clicks and typing in the video dialog from reaching the row, which would open this chat. */}
                          <div
                            className="contents"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <GenerateVideoButton
                              entityType="explainChat"
                              entityId={conversation.id}
                              variant="row"
                            />
                          </div>
                          <Button
                            variant="transparent"
                            size="small"
                            iconOnly
                            aria-label="Export conversation"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleExport(conversation);
                            }}
                          >
                            <DownloadIcon className="size-3.5 text-tertiary" />
                          </Button>
                          <Button
                            variant="transparent"
                            size="small"
                            iconOnly
                            aria-label="Delete conversation"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(conversation);
                            }}
                          >
                            <Trash2Icon className="size-3.5 text-tertiary" />
                          </Button>
                        </div>
                      )
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
        <AlertDialog
          open={deleteTarget !== null}
          onOpenChange={(open) => !open && setDeleteTarget(null)}
          title={deleteTarget ? `Delete "${deleteTarget.title}"?` : ""}
          description="This will permanently delete the conversation. This action cannot be undone."
          confirmLabel="Delete"
          confirmVariant="destructive"
          onConfirm={handleConfirmDelete}
        />
        <AlertDialog
          open={bulkDeleteOpen}
          onOpenChange={setBulkDeleteOpen}
          title={`Delete ${selectedIds.size} conversation${selectedIds.size === 1 ? "" : "s"}?`}
          description="This will permanently delete the selected conversations. This action cannot be undone."
          confirmLabel="Delete"
          confirmVariant="destructive"
          onConfirm={handleBulkDelete}
        />
      </>
    );
  }

  return (
    <>
      <div
        className="h-full relative"
        onDragEnter={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (e.currentTarget === e.target) setIsDragOver(false);
        }}
        onDrop={handleDrop}
      >
        {isDragOver && (
          <div className="absolute inset-0 z-50 m-2 rounded-card border-2 border-dashed border-accent bg-accent/10 flex items-center justify-center pointer-events-none">
            {/* @ts-expect-error As in the Glaze original: an unknown variant, so the text keeps its default style. */}
            <Text variant="body" color="accent">
              Drop files, images, or PDFs to share them with the AI
            </Text>
          </div>
        )}
        <ScrollArea
          className="h-full"
          autoScrollToBottom
          autoScrollDeps={[messages.length, isSending]}
          toolbar={
            <Toolbar>
              <ToolbarContent>
                <ToolbarTitle>Explain</ToolbarTitle>
              </ToolbarContent>
              <ToolbarActions>
                <Button
                  variant="transparent"
                  size="small"
                  iconOnly
                  aria-label="New chat"
                  onClick={handleNewChat}
                >
                  <PlusIcon className="size-4" />
                </Button>
                <Button
                  variant="transparent"
                  size="small"
                  iconOnly
                  aria-label="Generate blog post from this chat"
                  disabled={messages.length === 0 || generatingPost}
                  onClick={() => void handleGenerateBlogPost()}
                >
                  {generatingPost ? (
                    <SparklesIcon className="size-4 animate-pulse" />
                  ) : (
                    <FileTextIcon className="size-4" />
                  )}
                </Button>
                <Button
                  variant="transparent"
                  size="small"
                  iconOnly
                  aria-label="Generate learning roadmap from this chat"
                  disabled={messages.length === 0 || generatingPath}
                  onClick={() => void handleGeneratePath()}
                >
                  {generatingPath ? (
                    <SparklesIcon className="size-4 animate-pulse" />
                  ) : (
                    <MapIcon className="size-4" />
                  )}
                </Button>
                <GenerateVideoButton
                  entityType="explainChat"
                  entityId={conversationId ?? ""}
                  variant="compact"
                  disabled={!conversationId || isSending}
                />
                <Button
                  variant="transparent"
                  size="small"
                  iconOnly
                  aria-label="Chat history"
                  onClick={() => {
                    setSelectMode(false);
                    setSelectedIds(new Set());
                    setShowHistory(true);
                  }}
                >
                  <HistoryIcon className="size-4" />
                </Button>
              </ToolbarActions>
            </Toolbar>
          }
          footer={
            <div className="border-t border-separator p-3 flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFileInputChange}
              />
              {pendingImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pendingImages.map((img, idx) => (
                    <div key={idx} className="relative shrink-0">
                      <img
                        src={img.dataUrl}
                        alt={img.name}
                        className="size-14 rounded-control object-cover border border-separator"
                      />
                      <Button
                        variant="filled"
                        size="small"
                        iconOnly
                        aria-label={`Remove ${img.name}`}
                        className="absolute -top-1.5 -right-1.5 size-5 p-0 rounded-full"
                        onClick={() => setPendingImages((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <XIcon className="size-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <Button
                  variant="glass"
                  iconOnly
                  aria-label="Attach a file or image for the AI to read"
                  disabled={isReadingFile || isSending}
                  onClick={handleAttachFile}
                >
                  {isReadingFile ? (
                    <SparklesIcon className="size-4 animate-pulse" />
                  ) : (
                    <PaperclipIcon className="size-4" />
                  )}
                </Button>
                <Textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  placeholder="Ask anything…"
                  className="flex-1 min-h-10 max-h-40 resize-none"
                  disabled={isSending}
                />
                <Button
                  variant="filled"
                  iconOnly
                  aria-label="Send"
                  disabled={(!input.trim() && pendingImages.length === 0) || isSending}
                  onClick={() => void handleSend()}
                >
                  <SendIcon className="size-4" />
                </Button>
              </div>
            </div>
          }
        >
          <div className="px-5 py-4 flex flex-col gap-4">
            {conversationId && (
              <VideoLinks entityType="explainChat" entityId={conversationId} align="start" />
            )}
            {messages.length === 0 ? (
              <EmptyState placement="center">
                <EmptyStateTitle>Ask anything</EmptyStateTitle>
                <EmptyStateDescription>
                  Chat with your default AI agent, right here — no need to leave the app.
                </EmptyStateDescription>
              </EmptyState>
            ) : (
              messages.map((message, i) =>
                message.role === "user" ? (
                  <div key={i} className="flex justify-end">
                    {message.attachment ? (
                      <div className="max-w-[75%] rounded-card bg-accent text-accent-contrast px-3 py-2.5 text-sm flex items-center gap-2.5">
                        <FileIcon className="size-8 shrink-0 opacity-80" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-medium truncate">{message.attachment.name}</span>
                          <span className="text-xs opacity-70">
                            {fileExtension(message.attachment.name)} ·{" "}
                            {formatFileSize(message.attachment.sizeBytes)}
                          </span>
                        </div>
                      </div>
                    ) : message.images && message.images.length > 0 ? (
                      <div className="max-w-[75%] rounded-card bg-accent text-accent-contrast px-3 py-2.5 text-sm flex flex-col gap-2">
                        <div className="flex flex-wrap gap-2">
                          {message.images.map((img, idx) => (
                            <img
                              key={idx}
                              src={`data:${img.mimeType};base64,${img.data}`}
                              alt={img.name}
                              className="max-h-40 rounded-control object-cover"
                            />
                          ))}
                        </div>
                        {message.content && (
                          <div className="whitespace-pre-wrap">{message.content}</div>
                        )}
                      </div>
                    ) : (
                      <div className="max-w-[75%] rounded-card bg-accent text-accent-contrast px-3.5 py-2.5 text-sm whitespace-pre-wrap">
                        {message.content}
                      </div>
                    )}
                  </div>
                ) : (
                  <div key={i} className="flex justify-start">
                    <div
                      className="max-w-[75%] rounded-card bg-well px-3.5 py-2.5 text-sm prose-content"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                    />
                  </div>
                ),
              )
            )}
            {isSending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-card bg-well px-3.5 py-2.5 text-sm text-tertiary">
                  <SparklesIcon className="size-4 animate-pulse" />
                  Thinking…
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
      {draftPost && (
        <CreateBlogPostFromChatDialog
          draft={draftPost}
          open={draftPost !== null}
          onOpenChange={(open) => !open && setDraftPost(null)}
        />
      )}
      {draftPath && (
        <CreatePathFromChatDialog
          draft={draftPath}
          open={draftPath !== null}
          onOpenChange={(open) => !open && setDraftPath(null)}
        />
      )}
    </>
  );
}
