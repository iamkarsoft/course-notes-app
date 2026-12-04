import { Button, Text, Separator } from "@glaze/core/components";
import { PlusIcon } from "lucide-react";
import type { BlogPost } from "../lib/courses-api";
import { BlogPostRow } from "./blog-post-row";

interface BlogPostsSectionProps {
  posts: BlogPost[];
  topicId: string;
  selectedPostId?: string;
  onSelectPost: (id: string) => void;
  onAddPost: () => void;
}

export function BlogPostsSection({ posts, topicId, selectedPostId, onSelectPost, onAddPost }: BlogPostsSectionProps) {
  return (
    <div className="mb-4">
      <div className="flex items-center gap-1 mb-2 group">
        <Text variant="large-strong" as="h3" className="flex-1 min-w-0">
          Blog Posts
        </Text>
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          <Button variant="transparent" size="small" iconOnly aria-label="Add blog post" onClick={onAddPost}>
            <PlusIcon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      <div className="flex flex-col">
        {posts.map((post) => (
          <BlogPostRow
            key={post.id}
            post={post}
            topicId={topicId}
            selected={post.id === selectedPostId}
            onSelect={() => onSelectPost(post.id)}
          />
        ))}
      </div>

      <Separator className="mt-4" />
    </div>
  );
}
