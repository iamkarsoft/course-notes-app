import React from "react";
import { Dialog, FieldSet, Field, Select, SelectTrigger, SelectValue, SelectContent, SelectItem, toast } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useTopics, useCreateBlogPost } from "../lib/use-courses";
import { BlogPostFormFields, type BlogPostFormState } from "./blog-post-form-fields";
import type { GeneratedBlogPost } from "../lib/explain-chat-api";

interface CreateBlogPostFromChatDialogProps {
  draft: GeneratedBlogPost;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateBlogPostFromChatDialog({ draft, open, onOpenChange }: CreateBlogPostFromChatDialogProps) {
  const { data: topics } = useTopics();
  const [topicId, setTopicId] = React.useState("");
  const [form, setForm] = React.useState<BlogPostFormState>({
    title: draft.title,
    content: draft.content,
    categories: draft.categories,
    protected: false,
  });
  const createBlogPost = useCreateBlogPost();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (open) {
      setForm({ title: draft.title, content: draft.content, categories: draft.categories, protected: false });
      setTopicId("");
    }
  }, [open, draft]);

  async function handleConfirm() {
    if (!topicId) {
      toast.error("Choose a topic to file this post under");
      return;
    }
    const post = await createBlogPost.mutateAsync({
      topicId,
      title: form.title.trim(),
      content: form.content,
      categories: form.categories.trim(),
      protected: form.protected,
    });
    onOpenChange(false);
    void navigate({ to: "/topic/$topicId/blogpost/$postId", params: { topicId, postId: post.id } });
  }

  const canConfirm = Boolean(topicId) && form.title.trim().length > 0 && !createBlogPost.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Create Blog Post"
      description="Generated from your chat — review and edit before saving."
      confirmLabel="Create"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldSet>
        <Field label="Topic" orientation="vertical">
          <Select value={topicId} onValueChange={setTopicId}>
            <SelectTrigger>
              <SelectValue placeholder={topics?.length ? "Choose a topic…" : "No topics yet"} />
            </SelectTrigger>
            <SelectContent>
              {topics?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldSet>
      <BlogPostFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
