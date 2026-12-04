import React from "react";
import { Dialog } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useCreateBlogPost } from "../lib/use-courses";
import { BlogPostFormFields, type BlogPostFormState } from "./blog-post-form-fields";

interface AddBlogPostDialogProps {
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_STATE: BlogPostFormState = { title: "", content: "", categories: "", protected: false };

export function AddBlogPostDialog({ topicId, open, onOpenChange }: AddBlogPostDialogProps) {
  const [form, setForm] = React.useState<BlogPostFormState>(DEFAULT_STATE);
  const createBlogPost = useCreateBlogPost();
  const navigate = useNavigate();

  function reset() {
    setForm(DEFAULT_STATE);
  }

  async function handleConfirm() {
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

  const canConfirm = form.title.trim().length > 0 && !createBlogPost.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Add Blog Post"
      description="Write a post for this topic in markdown."
      confirmLabel="Add"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <BlogPostFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
