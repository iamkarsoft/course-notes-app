import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  Button,
  Text,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
} from "@glaze/core/components";
import { BookOpenIcon, RouteIcon, BriefcaseIcon, ArchiveRestoreIcon } from "lucide-react";
import { useArchivedTopics, useUnarchiveTopic } from "../lib/use-courses";
import { useArchivedPaths, useUnarchivePath } from "../lib/use-paths";
import { useArchivedJobPostings, useUnarchiveJobPosting } from "../lib/use-job-board";
import { HubListRow } from "./hub-list-row";
import { formatTopicSubtitle, formatPathSubtitle, formatJobSubtitle } from "./topics-sidebar";

function UnarchiveButton({ onClick, pending }: { onClick: () => void; pending: boolean }) {
  return (
    <Button
      variant="filled"
      size="small"
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <ArchiveRestoreIcon className="size-3.5" />
      Unarchive
    </Button>
  );
}

export function ArchivedHub() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = React.useState("");

  const { data: topics, isLoading: topicsLoading } = useArchivedTopics();
  const { data: paths, isLoading: pathsLoading } = useArchivedPaths();
  const { data: jobPostings, isLoading: jobsLoading } = useArchivedJobPostings();

  const unarchiveTopic = useUnarchiveTopic();
  const unarchivePath = useUnarchivePath();
  const unarchiveJob = useUnarchiveJobPosting();

  const q = searchValue.trim().toLowerCase();
  const filteredTopics = React.useMemo(
    () => (topics ?? []).filter((t) => !q || t.name.toLowerCase().includes(q)),
    [topics, q],
  );
  const filteredPaths = React.useMemo(
    () => (paths ?? []).filter((p) => !q || p.name.toLowerCase().includes(q)),
    [paths, q],
  );
  const filteredJobs = React.useMemo(
    () => (jobPostings ?? []).filter((j) => !q || j.title.toLowerCase().includes(q)),
    [jobPostings, q],
  );

  const isLoading = topicsLoading || pathsLoading || jobsLoading;
  const isEmpty =
    !isLoading &&
    (topics?.length ?? 0) === 0 &&
    (paths?.length ?? 0) === 0 &&
    (jobPostings?.length ?? 0) === 0;
  const noMatches =
    !isLoading &&
    !isEmpty &&
    q !== "" &&
    filteredTopics.length === 0 &&
    filteredPaths.length === 0 &&
    filteredJobs.length === 0;

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Archived</ToolbarTitle>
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
          ) : isEmpty ? (
            <EmptyState placement="inline">
              <EmptyStateTitle>Nothing archived</EmptyStateTitle>
              <EmptyStateDescription>
                Archive topics, learning paths, or job postings to tuck them away here.
              </EmptyStateDescription>
            </EmptyState>
          ) : noMatches ? (
            <EmptyState placement="inline">
              <EmptyStateTitle>No matches for "{searchValue.trim()}"</EmptyStateTitle>
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-6">
              {filteredTopics.length > 0 && (
                <div className="flex flex-col gap-1">
                  <Text variant="strong">Topics</Text>
                  <div className="flex flex-col gap-0.5">
                    {filteredTopics.map((topic) => (
                      <HubListRow
                        key={topic.id}
                        icon={<BookOpenIcon className="size-4 text-tertiary" />}
                        title={topic.name}
                        subtitle={formatTopicSubtitle(topic)}
                        accessory={
                          <UnarchiveButton
                            pending={unarchiveTopic.isPending}
                            onClick={() => unarchiveTopic.mutate(topic.id)}
                          />
                        }
                        onClick={() =>
                          void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              {filteredPaths.length > 0 && (
                <div className="flex flex-col gap-1">
                  <Text variant="strong">Learning Paths</Text>
                  <div className="flex flex-col gap-0.5">
                    {filteredPaths.map((path) => (
                      <HubListRow
                        key={path.id}
                        icon={<RouteIcon className="size-4 text-tertiary" />}
                        title={path.name}
                        subtitle={formatPathSubtitle(path)}
                        accessory={
                          <UnarchiveButton
                            pending={unarchivePath.isPending}
                            onClick={() => unarchivePath.mutate(path.id)}
                          />
                        }
                        onClick={() =>
                          void navigate({ to: "/path/$pathId", params: { pathId: path.id } })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              {filteredJobs.length > 0 && (
                <div className="flex flex-col gap-1">
                  <Text variant="strong">Job Board</Text>
                  <div className="flex flex-col gap-0.5">
                    {filteredJobs.map((job) => (
                      <HubListRow
                        key={job.id}
                        icon={<BriefcaseIcon className="size-4 text-tertiary" />}
                        title={job.title}
                        subtitle={formatJobSubtitle(job)}
                        accessory={
                          <UnarchiveButton
                            pending={unarchiveJob.isPending}
                            onClick={() => unarchiveJob.mutate(job.id)}
                          />
                        }
                        onClick={() =>
                          void navigate({ to: "/job/$jobId", params: { jobId: job.id } })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
