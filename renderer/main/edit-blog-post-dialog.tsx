import React from "react";
import { Dialog } from "@glaze/core/components";
import { useUpdateBlogPost } from "../lib/use-courses";
import type { BlogPost } from "../lib/courses-api";
import { BlogPostFormFields, type BlogPostFormState } from "./blog-post-form-fields";

interface EditBlogPostDialogProps {
  post: BlogPost;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditBlogPostDialog({ post, topicId, open, onOpenChange }: EditBlogPostDialogProps) {
  const [form, setForm] = React.useState<BlogPostFormState>({
    title: post.title,
    content: post.content,
    categories: post.categories,
    protected: post.protected,
  });
  const updateBlogPost = useUpdateBlogPost(topicId);

  async function handleConfirm() {
    await updateBlogPost.mutateAsync({
      id: post.id,
      title: form.title.trim(),
      content: form.content,
      categories: form.categories.trim(),
      protected: form.protected,
    });
    onOpenChange(false);
  }

  const canConfirm = form.title.trim().length > 0 && !updateBlogPost.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Blog Post"
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <BlogPostFormFields state={form} onChange={setForm} />
    </Dialog>
  );
}
