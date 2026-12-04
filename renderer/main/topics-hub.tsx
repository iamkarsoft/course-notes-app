import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  Button,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@glaze/core/components";
import { PlusIcon, BookOpenIcon, ChevronDownIcon } from "lucide-react";
import { useTopics } from "../lib/use-courses";
import { HubListRow } from "./hub-list-row";
import { formatTopicSubtitle } from "./topics-sidebar";
import { NewTopicDialog } from "./new-topic-dialog";
import { useImportDialog } from "../lib/import-dialog-context";

export function TopicsHub() {
  const [searchValue, setSearchValue] = React.useState("");
  const [newTopicOpen, setNewTopicOpen] = React.useState(false);
  const { setOpen: setImportOpen } = useImportDialog();
  const navigate = useNavigate();

  const { data: topics, isLoading } = useTopics();

  const q = searchValue.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    if (!topics) return [];
    if (!q) return topics;
    return topics.filter((t) => t.name.toLowerCase().includes(q));
  }, [topics, q]);

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Topics</ToolbarTitle>
            </ToolbarContent>
            <ToolbarActions>
              <ToolbarSearchButton value={searchValue} onChange={setSearchValue} size="large" />
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Add"
                  className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                >
                  <PlusIcon className="size-4.5" />
                  Add
                  <ChevronDownIcon className="size-3.5 text-secondary" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem icon="plus" onSelect={() => setNewTopicOpen(true)}>
                    New Topic
                  </DropdownMenuItem>
                  <DropdownMenuItem icon="sparkles" onSelect={() => setImportOpen(true)}>
                    Import Learning Plan
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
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
              <EmptyStateTitle>{q ? "No matching topics" : "No topics yet"}</EmptyStateTitle>
              {!q && (
                <>
                  <EmptyStateDescription>
                    Create a topic to start tracking courses, chapters, and lessons.
                  </EmptyStateDescription>
                  <EmptyStateActions>
                    <Button variant="filled" onClick={() => setNewTopicOpen(true)}>
                      New Topic
                    </Button>
                  </EmptyStateActions>
                </>
              )}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filtered.map((topic) => (
                <HubListRow
                  key={topic.id}
                  icon={<BookOpenIcon className="size-4 text-tertiary" />}
                  title={topic.name}
                  subtitle={formatTopicSubtitle(topic)}
                  onClick={() => void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } })}
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>

      <NewTopicDialog open={newTopicOpen} onOpenChange={setNewTopicOpen} />
    </div>
  );
}
