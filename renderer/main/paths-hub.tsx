import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  Button,
  Text,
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
import {
  PlusIcon,
  RouteIcon,
  BriefcaseIcon,
  ChevronDownIcon,
  PinIcon,
  PinOffIcon,
} from "lucide-react";
import { usePaths, useSetPathPinned } from "../lib/use-paths";
import { useJobPostings } from "../lib/use-job-board";
import { HubListRow } from "./hub-list-row";
import { formatPathSubtitle } from "./topics-sidebar";
import { NewPathDialog } from "./new-path-dialog";
import { useRoadmapImport } from "../lib/roadmap-import-context";

const RECENTLY_OPENED_LIMIT = 5;

function PinButton({
  pinned,
  pending,
  onClick,
}: {
  pinned: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      // @ts-expect-error As in the Glaze original: an unknown variant, so the button keeps its base style.
      variant="ghost"
      size="small"
      disabled={pending}
      aria-label={pinned ? "Unpin" : "Pin"}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {pinned ? (
        <PinOffIcon className="size-3.5 text-secondary" />
      ) : (
        <PinIcon className="size-3.5 text-tertiary" />
      )}
    </Button>
  );
}

export function PathsHub() {
  const [searchValue, setSearchValue] = React.useState("");
  const [newPathOpen, setNewPathOpen] = React.useState(false);
  const { setOpen: setRoadmapImportOpen } = useRoadmapImport();
  const navigate = useNavigate();

  const { data: paths, isLoading } = usePaths();
  const { data: jobPostings } = useJobPostings();
  const setPinned = useSetPathPinned();
  const jobPathIds = React.useMemo(
    () => new Set((jobPostings ?? []).map((j) => j.pathId).filter(Boolean)),
    [jobPostings],
  );

  const q = searchValue.trim().toLowerCase();
  const filtered = React.useMemo(() => {
    if (!paths) return [];
    if (!q) return paths;
    return paths.filter((p) => p.name.toLowerCase().includes(q));
  }, [paths, q]);

  const pinnedPaths = React.useMemo(() => filtered.filter((p) => p.pinned), [filtered]);

  const recentlyOpened = React.useMemo(() => {
    return filtered
      .filter((p) => p.lastOpenedAt !== null && !p.pinned)
      .sort((a, b) => (b.lastOpenedAt as number) - (a.lastOpenedAt as number))
      .slice(0, RECENTLY_OPENED_LIMIT);
  }, [filtered]);

  const remainingPaths = React.useMemo(() => filtered.filter((p) => !p.pinned), [filtered]);

  const pathIcon = (pathId: string) =>
    jobPathIds.has(pathId) ? (
      <BriefcaseIcon className="size-4 text-tertiary" />
    ) : (
      <RouteIcon className="size-4 text-tertiary" />
    );

  return (
    <div className="h-full flex flex-col">
      <ScrollArea
        className="h-full"
        toolbar={
          <Toolbar>
            <ToolbarContent>
              <ToolbarTitle>Learning Paths</ToolbarTitle>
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
                  <DropdownMenuItem icon="plus" onSelect={() => setNewPathOpen(true)}>
                    New Learning Path
                  </DropdownMenuItem>
                  <DropdownMenuItem icon="sparkles" onSelect={() => setRoadmapImportOpen(true)}>
                    Import Roadmap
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
              <EmptyStateTitle>{q ? "No matching paths" : "No learning paths yet"}</EmptyStateTitle>
              {!q && (
                <>
                  <EmptyStateDescription>
                    Create a roadmap or import one to start tracking your progress.
                  </EmptyStateDescription>
                  <EmptyStateActions>
                    <Button variant="filled" onClick={() => setNewPathOpen(true)}>
                      New Learning Path
                    </Button>
                  </EmptyStateActions>
                </>
              )}
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-0.5">
              {pinnedPaths.length > 0 && (
                <div className="mb-3">
                  <Text variant="small-strong" color="tertiary" className="px-3 mb-1">
                    Pinned
                  </Text>
                  <div className="flex flex-col gap-0.5">
                    {pinnedPaths.map((path) => (
                      <HubListRow
                        key={path.id}
                        icon={pathIcon(path.id)}
                        title={path.name}
                        subtitle={formatPathSubtitle(path)}
                        completed={path.stepCount > 0 && path.completedStepCount === path.stepCount}
                        accessory={
                          <PinButton
                            pinned
                            pending={setPinned.isPending}
                            onClick={() => setPinned.mutate({ id: path.id, pinned: false })}
                          />
                        }
                        onClick={() =>
                          void navigate({ to: "/path/$pathId", params: { pathId: path.id } })
                        }
                      />
                    ))}
                  </div>
                  <div className="border-t border-separator my-3" />
                </div>
              )}
              {recentlyOpened.length > 0 && (
                <div className="mb-3">
                  <Text variant="small-strong" color="tertiary" className="px-3 mb-1">
                    Recently opened
                  </Text>
                  <div className="flex flex-col gap-0.5">
                    {recentlyOpened.map((path) => (
                      <HubListRow
                        key={path.id}
                        icon={pathIcon(path.id)}
                        title={path.name}
                        subtitle={formatPathSubtitle(path)}
                        completed={path.stepCount > 0 && path.completedStepCount === path.stepCount}
                        accessory={
                          <PinButton
                            pinned={false}
                            pending={setPinned.isPending}
                            onClick={() => setPinned.mutate({ id: path.id, pinned: true })}
                          />
                        }
                        onClick={() =>
                          void navigate({ to: "/path/$pathId", params: { pathId: path.id } })
                        }
                      />
                    ))}
                  </div>
                  <div className="border-t border-separator my-3" />
                </div>
              )}
              {remainingPaths.map((path) => (
                <HubListRow
                  key={path.id}
                  icon={pathIcon(path.id)}
                  title={path.name}
                  subtitle={formatPathSubtitle(path)}
                  completed={path.stepCount > 0 && path.completedStepCount === path.stepCount}
                  accessory={
                    <PinButton
                      pinned={false}
                      pending={setPinned.isPending}
                      onClick={() => setPinned.mutate({ id: path.id, pinned: true })}
                    />
                  }
                  onClick={() =>
                    void navigate({ to: "/path/$pathId", params: { pathId: path.id } })
                  }
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>

      <NewPathDialog open={newPathOpen} onOpenChange={setNewPathOpen} />
    </div>
  );
}
