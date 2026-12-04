import React from "react";
import { Dialog, FieldSet, Field, Select, SelectTrigger, SelectValue, SelectContent, SelectItem, toast } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useTopics, useCreateBlogPost } from "../lib/use-courses";
import { BlogPostFormFields, type BlogPostFormState } from "./blog-post-form-fields";

interface CreateBlogPostFromPathDialogProps {
  pathName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const emptyForm = (title: string): BlogPostFormState => ({ title, content: "", categories: "", protected: false });

export function CreateBlogPostFromPathDialog({ pathName, open, onOpenChange }: CreateBlogPostFromPathDialogProps) {
  const { data: topics } = useTopics();
  const [topicId, setTopicId] = React.useState("");
  const [form, setForm] = React.useState<BlogPostFormState>(emptyForm(pathName));
  const createBlogPost = useCreateBlogPost();
  const navigate = useNavigate();

  function reset() {
    setTopicId("");
    setForm(emptyForm(pathName));
  }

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
    reset();
    onOpenChange(false);
    void navigate({ to: "/topic/$topicId/blogpost/$postId", params: { topicId, postId: post.id } });
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  const canConfirm = Boolean(topicId) && form.title.trim().length > 0 && !createBlogPost.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Create Blog Post"
      description="Write a post inspired by this learning path, filed under one of your topics."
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
