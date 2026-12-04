import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  Badge,
} from "@glaze/core/components";
import { NewspaperIcon } from "lucide-react";
import { useAllBlogPosts } from "../lib/use-courses";
import { HubListRow } from "./hub-list-row";

function formatBlogPostSubtitle(post: { topicName: string; categories: string }): string {
  return post.categories ? `${post.topicName} · ${post.categories}` : post.topicName;
}

export function BlogPostsHub() {
  const [searchValue, setSearchValue] = React.useState("");
  const navigate = useNavigate();

  const { data: posts, isLoading } = useAllBlogPosts();

  const q = searchValue.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    if (!posts) return [];
    if (!q) return posts;
    return posts.filter(
      (p) => p.title.toLowerCase().includes(q) || p.topicName.toLowerCase().includes(q) || p.categories.toLowerCase().includes(q),
    );
  }, [posts, q]);

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Blog Posts</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <ToolbarSearchButton value={searchValue} onChange={setSearchValue} size="large" />
            </ToolbarActions>
          </Toolbar>
        }
      >
        <div className="px-5 py-4">
          {isLoading ? (
            <div className="flex flex-col gap-1.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 rounded-control bg-well animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState placement="inline">
              <EmptyStateTitle>{q ? "No matching posts" : "No blog posts yet"}</EmptyStateTitle>
              {!q && (
                <EmptyStateDescription>
                  Blog posts you write from any topic or learning path step show up here.
                </EmptyStateDescription>
              )}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map((post) => (
                <HubListRow
                  key={post.id}
                  icon={<NewspaperIcon className="size-4 text-tertiary" />}
                  title={post.title}
                  subtitle={formatBlogPostSubtitle(post)}
                  accessory={
                    post.publishedAt != null ? (
                      <Badge color="green" size="small">
                        Published
                      </Badge>
                    ) : undefined
                  }
                  onClick={() =>
                    void navigate({
                      to: "/topic/$topicId/blogpost/$postId",
                      params: { topicId: post.topicId, postId: post.id },
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
