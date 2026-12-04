import React from "react";
import { Text, Button } from "@glaze/core/components";
import { NewspaperIcon, Trash2Icon } from "lucide-react";
import { cn } from "@glaze/core/utils";
import type { BlogPost } from "../lib/courses-api";
import { DeleteBlogPostDialog } from "./delete-blog-post-dialog";

interface BlogPostRowProps {
  post: BlogPost;
  topicId: string;
  selected: boolean;
  onSelect: () => void;
}

export function BlogPostRow({ post, topicId, selected, onSelect }: BlogPostRowProps) {
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  function handleRowClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest("button[aria-label='Delete blog post']")) {
      return;
    }
    onSelect();
  }

  const updatedLabel = new Date(post.updatedAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          "flex items-center gap-2 px-2 py-2 rounded-control cursor-pointer group transition-colors",
          selected ? "bg-control-active" : "hover:bg-control-subtle",
        )}
      >
        <NewspaperIcon className="size-4 shrink-0 text-tertiary" />

        <Text variant="regular" truncate className="flex-1 min-w-0">
          {post.title}
        </Text>

        <Text variant="small" color="tertiary" className="shrink-0">
          {updatedLabel}
        </Text>

        <div
          className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Delete blog post"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2Icon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      {deleteOpen && (
        <DeleteBlogPostDialog post={post} topicId={topicId} open={deleteOpen} onOpenChange={setDeleteOpen} />
      )}
    </>
  );
}
