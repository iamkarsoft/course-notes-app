import { AlertDialog } from "@glaze/core/components";
import { useDeleteBlogPost } from "../lib/use-courses";
import type { BlogPost } from "../lib/courses-api";

interface DeleteBlogPostDialogProps {
  post: BlogPost;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the post is successfully deleted (after onOpenChange(false)). */
  onDeleted?: () => void;
}

export function DeleteBlogPostDialog({ post, topicId, open, onOpenChange, onDeleted }: DeleteBlogPostDialogProps) {
  const deleteBlogPost = useDeleteBlogPost(topicId);

  async function handleConfirm() {
    await deleteBlogPost.mutateAsync(post.id);
    onOpenChange(false);
    onDeleted?.();
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${post.title}"?`}
      description="This blog post will be permanently deleted. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
