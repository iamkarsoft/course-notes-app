import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  Text,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  type ToolbarSearchButtonRef,
} from "@glaze/core/components";
import { BookOpenIcon, RouteIcon, BriefcaseIcon, NewspaperIcon } from "lucide-react";
import { useTopics, useAllBlogPosts } from "../lib/use-courses";
import { usePaths } from "../lib/use-paths";
import { useJobPostings } from "../lib/use-job-board";
import { HubListRow } from "./hub-list-row";
import { StreakWelcome } from "./streak-welcome";
import { formatTopicSubtitle, formatPathSubtitle, formatJobSubtitle } from "./topics-sidebar";
import { useGlobalSearchRequest } from "../lib/shortcuts";

/** Home landing view: streak welcome plus a global search across topics,
 * learning paths, job postings, and blog posts. */
export function HomeWelcome() {
  const [searchValue, setSearchValue] = React.useState("");
  const navigate = useNavigate();
  const searchRef = React.useRef<ToolbarSearchButtonRef>(null);
  useGlobalSearchRequest(() => searchRef.current?.focus());

  const { data: topics } = useTopics();
  const { data: paths } = usePaths();
  const { data: jobPostings } = useJobPostings();
  const { data: blogPosts } = useAllBlogPosts();

  const q = searchValue.trim().toLowerCase();

  const matchedTopics = React.useMemo(
    () => (q ? (topics ?? []).filter((t) => t.name.toLowerCase().includes(q)) : []),
    [topics, q],
  );
  const matchedPaths = React.useMemo(
    () => (q ? (paths ?? []).filter((p) => p.name.toLowerCase().includes(q)) : []),
    [paths, q],
  );
  const matchedJobs = React.useMemo(
    () => (q ? (jobPostings ?? []).filter((j) => j.title.toLowerCase().includes(q)) : []),
    [jobPostings, q],
  );
  const matchedPosts = React.useMemo(
    () =>
      q
        ? (blogPosts ?? []).filter(
            (p) => p.title.toLowerCase().includes(q) || p.topicName.toLowerCase().includes(q),
          )
        : [],
    [blogPosts, q],
  );

  const noMatches =
    q !== "" &&
    matchedTopics.length === 0 &&
    matchedPaths.length === 0 &&
    matchedJobs.length === 0 &&
    matchedPosts.length === 0;

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Home</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <ToolbarSearchButton
                ref={searchRef}
                value={searchValue}
                onChange={setSearchValue}
                size="large"
              />
            </ToolbarActions>
          </Toolbar>
        }
      >
        {q === "" ? (
          <div className="flex items-center justify-center min-h-[70vh] px-5 py-4">
            <StreakWelcome />
          </div>
        ) : noMatches ? (
          <div className="px-5 py-4">
            <EmptyState placement="inline">
              <EmptyStateTitle>No matches for "{searchValue.trim()}"</EmptyStateTitle>
            </EmptyState>
          </div>
        ) : (
          <div className="px-5 py-4 flex flex-col gap-6">
            {matchedTopics.length > 0 && (
              <div className="flex flex-col gap-1">
                <Text variant="strong">Topics</Text>
                <div className="flex flex-col gap-0.5">
                  {matchedTopics.map((topic) => (
                    <HubListRow
                      key={topic.id}
                      icon={<BookOpenIcon className="size-4 text-tertiary" />}
                      title={topic.name}
                      subtitle={formatTopicSubtitle(topic)}
                      onClick={() =>
                        void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {matchedPaths.length > 0 && (
              <div className="flex flex-col gap-1">
                <Text variant="strong">Learning Paths</Text>
                <div className="flex flex-col gap-0.5">
                  {matchedPaths.map((path) => (
                    <HubListRow
                      key={path.id}
                      icon={<RouteIcon className="size-4 text-tertiary" />}
                      title={path.name}
                      subtitle={formatPathSubtitle(path)}
                      onClick={() =>
                        void navigate({ to: "/path/$pathId", params: { pathId: path.id } })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {matchedJobs.length > 0 && (
              <div className="flex flex-col gap-1">
                <Text variant="strong">Job Board</Text>
                <div className="flex flex-col gap-0.5">
                  {matchedJobs.map((job) => (
                    <HubListRow
                      key={job.id}
                      icon={<BriefcaseIcon className="size-4 text-tertiary" />}
                      title={job.title}
                      subtitle={formatJobSubtitle(job)}
                      onClick={() =>
                        void navigate({ to: "/job/$jobId", params: { jobId: job.id } })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {matchedPosts.length > 0 && (
              <div className="flex flex-col gap-1">
                <Text variant="strong">Blog Posts</Text>
                <div className="flex flex-col gap-0.5">
                  {matchedPosts.map((post) => (
                    <HubListRow
                      key={post.id}
                      icon={<NewspaperIcon className="size-4 text-tertiary" />}
                      title={post.title}
                      subtitle={post.topicName}
                      onClick={() =>
                        void navigate({
                          to: "/topic/$topicId/blogpost/$postId",
                          params: { topicId: post.topicId, postId: post.id },
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
