import React from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  ScrollArea,
  EmptyState,
  EmptyStateTitle,
  EmptyStateDescription,
  EmptyStateActions,
  Button,
  Text,
  Separator,
  Toolbar,
  ToolbarContent,
  ToolbarTitle,
  ToolbarActions,
  ToolbarSearchButton,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  toast,
} from "@glaze/core/components";
import {
  PlusIcon,
  MoreHorizontalIcon,
  LayersIcon,
  ListChecksIcon,
  CalendarIcon,
  SparklesIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  BriefcaseIcon,
  ChevronLeftIcon,
  PinIcon,
  PinOffIcon,
  BookOpenIcon,
} from "lucide-react";
import { useTopics } from "../lib/use-courses";
import {
  usePath,
  useMarkPathOpened,
  useReorderSections,
  useReorderSteps,
  useArchivePath,
  useUnarchivePath,
  useSetPathPinned,
  useSetPathTopics,
} from "../lib/use-paths";
import { TopicsMenu } from "./topics-picker";
import { useJobPostings } from "../lib/use-job-board";
import { useRoadmapImport } from "../lib/roadmap-import-context";
import { useDragReorder } from "../lib/use-drag-reorder";
import { findSnippetInFields } from "../lib/search-snippet";
import { PathSection } from "./path-section";
import { revealAndScrollTo } from "../lib/use-collapsed-courses";
import { InBackground } from "../lib/background-dialogs";
import { ReimportPathDialog } from "./reimport-path-dialog";
import { PathStepRow } from "./path-step-row";
import { StepNotesPane } from "./step-notes-pane";
import { HubListRow } from "./hub-list-row";
import { EditPathDialog } from "./edit-path-dialog";
import { DeletePathDialog } from "./delete-path-dialog";
import { AddSectionDialog } from "./add-section-dialog";
import { AddStepDialog } from "./add-step-dialog";
import { CreateBlogPostFromPathDialog } from "./create-blog-post-from-path-dialog";
import { CompilePathToBlogPostDialog } from "./compile-path-to-blog-post-dialog";
import { CalendarPlanDialog } from "./calendar-plan-dialog";
import { SummarizePathDialog } from "./summarize-path-dialog";
import { SkillsSummarySection } from "./skills-summary-section";
import { GenerateVideoButton, VideoLinks } from "./video-explainer-dialog";

interface PathDetailProps {
  pathId?: string;
}

export function PathDetail({ pathId }: PathDetailProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [addSectionOpen, setAddSectionOpen] = React.useState(false);
  const [addStepOpen, setAddStepOpen] = React.useState(false);
  const [addStepSectionId, setAddStepSectionId] = React.useState<string | null>(null);
  const [createBlogPostOpen, setCreateBlogPostOpen] = React.useState(false);
  const [compileBlogPostOpen, setCompileBlogPostOpen] = React.useState(false);
  const [calendarPlanOpen, setCalendarPlanOpen] = React.useState(false);
  const [summarizeOpen, setSummarizeOpen] = React.useState(false);
  const [reimportOpen, setReimportOpen] = React.useState(false);
  const [searchValue, setSearchValue] = React.useState("");
  const [notesStepId, setNotesStepId] = React.useState<string | null>(null);
  const [notesExpanded, setNotesExpanded] = React.useState(false);
  const openStepNotes = React.useCallback((stepId: string) => {
    setNotesStepId(stepId);
    setNotesExpanded(true);
  }, []);
  const { setOpen: setImportOpen } = useRoadmapImport();
  const navigate = useNavigate();
  const router = useRouter();

  const { data: tree, isLoading } = usePath(pathId ?? "");
  const { data: jobPostings } = useJobPostings();
  const linkedJob = jobPostings?.find((j) => j.pathId === pathId) ?? null;
  const { data: topics } = useTopics();
  const setPathTopics = useSetPathTopics();
  const markOpened = useMarkPathOpened();
  const archivePath = useArchivePath();
  const unarchivePath = useUnarchivePath();
  const setPinned = useSetPathPinned();
  const reorderSections = useReorderSections(pathId ?? "");
  const sectionDrag = useDragReorder(
    tree ? tree.sections.map((s) => s.id) : [],
    (orderedIds) => void reorderSections.mutateAsync(orderedIds),
  );
  const reorderSteps = useReorderSteps(pathId ?? "");
  const looseStepDrag = useDragReorder(
    tree
      ? tree.steps.filter((s) => s.sectionId === null && s.parentStepId === null).map((s) => s.id)
      : [],
    (orderedIds) => void reorderSteps.mutateAsync(orderedIds),
  );

  const markPathOpened = markOpened.mutate;
  React.useEffect(() => {
    if (pathId) markPathOpened(pathId);
  }, [pathId, markPathOpened]);

  if (isLoading || !tree) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-13 shrink-0" />
        <div className="flex flex-col gap-3 px-5 py-4">
          <div className="h-7 w-48 rounded-control bg-well animate-pulse" />
          <div className="h-4 w-96 rounded-control bg-well animate-pulse" />
          <div className="h-4 w-72 rounded-control bg-well animate-pulse" />
        </div>
      </div>
    );
  }

  const { path, sections, steps } = tree;
  const taggedTopics = path.topicIds
    .map((id) => topics?.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const notesStep = notesStepId ? (steps.find((s) => s.id === notesStepId) ?? null) : null;

  const totalSteps = steps.length;
  const completedSteps = steps.filter((s) => s.completed).length;
  const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const looseSteps = steps.filter((s) => s.sectionId === null && s.parentStepId === null);
  const createdLabel = new Date(path.createdAt).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });

  function openAddStep(sectionId: string | null) {
    setAddStepSectionId(sectionId);
    setAddStepOpen(true);
  }

  function handleJumpTo(elementId: string) {
    setSearchValue("");
    requestAnimationFrame(() => revealAndScrollTo(elementId));
  }

  const searchQuery = searchValue.trim().toLowerCase();
  const searchResults = React.useMemo(() => {
    if (!searchQuery) return [];
    const results: Array<{
      key: string;
      icon: React.ReactNode;
      title: string;
      subtitle: string;
      onClick: () => void;
    }> = [];

    for (const section of sections) {
      if (section.name.toLowerCase().includes(searchQuery)) {
        results.push({
          key: `section-result-${section.id}`,
          icon: <LayersIcon className="size-4 text-tertiary" />,
          title: section.name,
          subtitle: "Section",
          onClick: () => handleJumpTo(`section-${section.id}`),
        });
      }
    }
    for (const step of steps) {
      const nameHit = step.name.toLowerCase().includes(searchQuery);
      const bodyHit = nameHit
        ? null
        : findSnippetInFields(searchQuery, [
            ["Notes", step.notes],
            ["Link", step.url],
          ]);
      if (nameHit || bodyHit) {
        const section = step.sectionId ? sections.find((s) => s.id === step.sectionId) : null;
        results.push({
          key: `step-result-${step.id}`,
          icon: <ListChecksIcon className="size-4 text-tertiary" />,
          title: step.name,
          subtitle: bodyHit ?? (section ? `Section: ${section.name}` : "Step"),
          onClick: () => handleJumpTo(`step-${step.id}`),
        });
      }
    }
    return results;
  }, [searchQuery, sections, steps]);

  async function handleOpenSourceUrl() {
    if (!path.sourceUrl) return;
    try {
      await window.glazeAPI.shell.openExternal(path.sourceUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to open link";
      console.error("[paths:openExternal] error", err);
      toast.error(msg);
    }
  }

  const hasContent = sections.length > 0 || looseSteps.length > 0;

  function handleArchivePath() {
    archivePath.mutate(path.id, {
      onSuccess: () => void navigate({ to: "/paths" }),
    });
  }

  function handleUnarchivePath() {
    unarchivePath.mutate(path.id, {
      onSuccess: () => toast.success("Path moved out of Archived"),
    });
  }

  return (
    <div className="h-full flex">
      <div className={notesExpanded ? "hidden" : "flex-1 min-w-0 h-full flex flex-col"}>
        <ScrollArea
          className="h-full"
          toolbar={
            <Toolbar>
              <ToolbarContent>
                <Button
                  variant="glass"
                  size="large"
                  iconOnly
                  aria-label="Back"
                  onClick={() => router.history.back()}
                >
                  <ChevronLeftIcon className="size-4.5" />
                </Button>
                <ToolbarTitle>{path.name}</ToolbarTitle>
              </ToolbarContent>
              <ToolbarActions>
                <ToolbarSearchButton value={searchValue} onChange={setSearchValue} size="large" />
                <GenerateVideoButton entityType="path" entityId={path.id} />
                {linkedJob && (
                  <Button
                    variant="glass"
                    size="large"
                    aria-label="View job posting"
                    onClick={() =>
                      void navigate({ to: "/job/$jobId", params: { jobId: linkedJob.id } })
                    }
                  >
                    <BriefcaseIcon className="size-4.5" />
                    View Job Posting
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Path options"
                    className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 p-0 w-9 h-9 rounded-pill"
                  >
                    <MoreHorizontalIcon className="size-4.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem icon="pencil" onSelect={() => setEditOpen(true)}>
                      Edit Path
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="sparkles" onSelect={() => setSummarizeOpen(true)}>
                      Summarize Skills
                    </DropdownMenuItem>
                    {path.sourceUrl && (
                      <DropdownMenuItem
                        icon="arrow.clockwise"
                        onSelect={() => setReimportOpen(true)}
                      >
                        Re-import from Link…
                      </DropdownMenuItem>
                    )}
                    {path.archivedAt !== null ? (
                      <DropdownMenuItem icon="archivebox" onSelect={handleUnarchivePath}>
                        Unarchive Path
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem icon="archivebox" onSelect={handleArchivePath}>
                        Archive Path
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem icon="trash" color="red" onSelect={() => setDeleteOpen(true)}>
                      Delete Path
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="glass"
                  size="large"
                  aria-label="Import roadmap"
                  onClick={() => setImportOpen(true)}
                >
                  <SparklesIcon className="size-4.5" />
                  Import
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Add content"
                    className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-glass dimmable hover:bg-control-subtle text-primary border border-transparent active:bg-control focus:outline-none data-[state='open']:bg-control h-9 px-3 gap-1.5 [&_svg:not([class*='size-'])]:size-5 rounded-pill"
                  >
                    <PlusIcon className="size-4.5" />
                    Add
                    <ChevronDownIcon className="size-3.5 text-secondary" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem icon="checklist" onSelect={() => openAddStep(null)}>
                      Add Step
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="square.stack" onSelect={() => setAddSectionOpen(true)}>
                      Add Section
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="newspaper" onSelect={() => setCreateBlogPostOpen(true)}>
                      Create Blog Post
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="sparkles" onSelect={() => setCompileBlogPostOpen(true)}>
                      Compile to Blog Post
                    </DropdownMenuItem>
                    <DropdownMenuItem icon="calendar" onSelect={() => setCalendarPlanOpen(true)}>
                      Plan from Calendar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ToolbarActions>
            </Toolbar>
          }
        >
          <div className="px-5 py-4 flex flex-col gap-1">
            {/* Hero */}
            <div className="flex flex-col items-center text-center gap-3 pt-4 pb-7">
              <Text as="h1" variant="heading1" align="center">
                {path.name}
              </Text>

              {path.sourceUrl && (
                <Button
                  variant="transparent"
                  size="small"
                  className="text-secondary max-w-full"
                  onClick={handleOpenSourceUrl}
                >
                  <ExternalLinkIcon className="size-3.5 shrink-0" />
                  <span className="truncate">Imported from {path.sourceUrl}</span>
                </Button>
              )}

              <div className="flex items-center gap-1 flex-wrap justify-center max-w-full">
                {taggedTopics.map((topic) => (
                  <Button
                    key={topic.id}
                    variant="transparent"
                    size="small"
                    className="text-secondary max-w-full"
                    onClick={() =>
                      void navigate({ to: "/topic/$topicId", params: { topicId: topic.id } })
                    }
                  >
                    <BookOpenIcon className="size-3.5 shrink-0" />
                    <span className="truncate">{topic.name}</span>
                  </Button>
                ))}
                <TopicsMenu
                  selectedIds={path.topicIds}
                  onChange={(topicIds) => setPathTopics.mutate({ id: path.id, topicIds })}
                  disabled={setPathTopics.isPending}
                >
                  <Button variant="glass" size="small" aria-label="Choose topics for this path">
                    <PlusIcon className="size-3.5 text-tertiary" />
                    {taggedTopics.length > 0 ? "Topics" : "Add to Topic"}
                  </Button>
                </TopicsMenu>
              </div>

              <div className="flex items-center gap-4 flex-wrap justify-center">
                {sections.length > 0 && (
                  <StatItem
                    icon={<LayersIcon className="size-3.5" />}
                    label={`${sections.length} ${sections.length === 1 ? "section" : "sections"}`}
                  />
                )}
                <StatItem
                  icon={<ListChecksIcon className="size-3.5" />}
                  label={`${totalSteps} ${totalSteps === 1 ? "step" : "steps"}`}
                />
                <StatItem icon={<CalendarIcon className="size-3.5" />} label={createdLabel} />
                <Button
                  variant="glass"
                  size="small"
                  disabled={setPinned.isPending}
                  aria-label={path.pinned ? "Unpin" : "Pin"}
                  onClick={() => setPinned.mutate({ id: path.id, pinned: !path.pinned })}
                >
                  {path.pinned ? (
                    <PinOffIcon className="size-3.5 text-secondary" />
                  ) : (
                    <PinIcon className="size-3.5 text-tertiary" />
                  )}
                  {path.pinned ? "Unpin" : "Pin"}
                </Button>
              </div>

              <VideoLinks entityType="path" entityId={path.id} />

              {path.description && (
                <Text color="secondary" align="center" className="max-w-lg">
                  {path.description}
                </Text>
              )}

              {totalSteps > 0 && (
                <div className="flex flex-col items-center gap-1.5 w-full max-w-sm mt-1">
                  <div className="h-1.5 w-full rounded-pill bg-well overflow-hidden">
                    <div
                      className={
                        progressPct === 100
                          ? "h-full rounded-pill bg-support-green"
                          : "h-full rounded-pill bg-support-yellow"
                      }
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <Text
                    variant="small-strong"
                    color={progressPct === 100 ? "green" : "yellow"}
                    className="tabular-nums"
                  >
                    {completedSteps}/{totalSteps} · {progressPct}% completed
                  </Text>
                </div>
              )}
            </div>

            {hasContent && <Separator className="mb-4" />}

            {searchQuery ? (
              /* Search results */
              <div className="flex flex-col gap-0.5">
                {searchResults.length === 0 ? (
                  <EmptyState placement="inline">
                    <EmptyStateTitle>No matches for "{searchValue.trim()}"</EmptyStateTitle>
                  </EmptyState>
                ) : (
                  searchResults.map((result) => (
                    <HubListRow
                      key={result.key}
                      icon={result.icon}
                      title={result.title}
                      subtitle={result.subtitle}
                      onClick={result.onClick}
                    />
                  ))
                )}
              </div>
            ) : (
              <>
                {/* Empty state */}
                {!hasContent && (
                  <EmptyState placement="inline">
                    <EmptyStateTitle>No steps yet</EmptyStateTitle>
                    <EmptyStateDescription>
                      Import a roadmap from text, a URL, or a PDF, or add sections and steps
                      manually.
                    </EmptyStateDescription>
                    <EmptyStateActions>
                      <Button variant="filled" size="small" onClick={() => setImportOpen(true)}>
                        <SparklesIcon className="size-4" />
                        Import
                      </Button>
                      <Button variant="filled" size="small" onClick={() => setAddSectionOpen(true)}>
                        <PlusIcon className="size-4" />
                        Add Section
                      </Button>
                      <Button variant="filled" size="small" onClick={() => openAddStep(null)}>
                        <PlusIcon className="size-4" />
                        Add Step
                      </Button>
                    </EmptyStateActions>
                  </EmptyState>
                )}

                {/* Sections */}
                {sections.map((section, idx) => (
                  <PathSection
                    key={section.id}
                    section={section}
                    steps={steps.filter((s) => s.sectionId === section.id)}
                    pathId={path.id}
                    isFirst={idx === 0}
                    isLast={idx === sections.length - 1 && looseSteps.length === 0}
                    onAddStep={() => openAddStep(section.id)}
                    dragHandleProps={sectionDrag.getHandleProps(section.id)}
                    dropZoneProps={sectionDrag.getDropZoneProps(section.id)}
                    isDragging={sectionDrag.isDragging(section.id)}
                    isOver={sectionDrag.isOver(section.id)}
                    onOpenNotes={openStepNotes}
                    notesOpenStepId={notesStepId}
                    defaultCollapsed={sections.length > 1}
                  />
                ))}

                {/* Loose steps */}
                {looseSteps.length > 0 && (
                  <div className="mt-2">
                    {sections.length > 0 && (
                      <Text variant="large-strong" as="h3" className="pl-10 mb-1">
                        Steps
                      </Text>
                    )}
                    <div className="flex flex-col pl-7">
                      {looseSteps.map((step, idx) => (
                        <PathStepRow
                          key={step.id}
                          step={step}
                          pathId={path.id}
                          isFirst={idx === 0}
                          isLast={idx === looseSteps.length - 1}
                          childSteps={steps.filter((s) => s.parentStepId === step.id)}
                          dragHandleProps={looseStepDrag.getHandleProps(step.id)}
                          dropZoneProps={looseStepDrag.getDropZoneProps(step.id)}
                          isDragging={looseStepDrag.isDragging(step.id)}
                          isOver={looseStepDrag.isOver(step.id)}
                          onOpenNotes={openStepNotes}
                          notesOpenStepId={notesStepId}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Skills summary (generated, persisted, copyable) */}
                {path.skillsSummary.trim() !== "" && (
                  <SkillsSummarySection
                    summary={path.skillsSummary}
                    onRegenerate={() => setSummarizeOpen(true)}
                  />
                )}
              </>
            )}
          </div>
        </ScrollArea>
      </div>

      {notesStep && (
        <>
          {!notesExpanded && <Separator orientation="vertical" />}
          <div
            className={
              notesExpanded
                ? "flex-1 min-w-0 h-full flex flex-col"
                : "w-[420px] shrink-0 h-full flex flex-col"
            }
          >
            <StepNotesPane
              step={notesStep}
              pathId={path.id}
              onClose={() => {
                setNotesStepId(null);
                setNotesExpanded(false);
              }}
              expanded={notesExpanded}
              onToggleExpanded={() => setNotesExpanded((v) => !v)}
            />
          </div>
        </>
      )}

      {editOpen && <EditPathDialog path={path} open={editOpen} onOpenChange={setEditOpen} />}
      {deleteOpen && (
        <DeletePathDialog path={path} open={deleteOpen} onOpenChange={setDeleteOpen} />
      )}
      {addSectionOpen && (
        <AddSectionDialog pathId={path.id} open={addSectionOpen} onOpenChange={setAddSectionOpen} />
      )}
      {addStepOpen && (
        <AddStepDialog
          pathId={path.id}
          sectionId={addStepSectionId}
          open={addStepOpen}
          onOpenChange={setAddStepOpen}
        />
      )}
      {createBlogPostOpen && (
        <CreateBlogPostFromPathDialog
          pathName={path.name}
          open={createBlogPostOpen}
          onOpenChange={setCreateBlogPostOpen}
        />
      )}
      <InBackground
        id={`compile-blog-post-${path.id}`}
        title={`Blog post from ${path.name}`}
        open={compileBlogPostOpen}
        onOpenChange={setCompileBlogPostOpen}
      >
        <CompilePathToBlogPostDialog pathTree={tree} open={false} onOpenChange={() => undefined} />
      </InBackground>
      <InBackground
        id={`calendar-path-${path.id}`}
        title={`Plan ${path.name}`}
        open={calendarPlanOpen}
        onOpenChange={setCalendarPlanOpen}
      >
        <CalendarPlanDialog
          source={{
            kind: "path",
            name: path.name,
            description: path.description,
            items: steps
              .filter((s) => !s.completed)
              .map((s) => ({ name: s.name, url: s.url, notes: s.notes })),
          }}
          open={false}
          onOpenChange={() => undefined}
        />
      </InBackground>
      <InBackground
        id={`reimport-path-${path.id}`}
        title={`Re-import ${path.name}`}
        open={reimportOpen}
        onOpenChange={setReimportOpen}
      >
        <ReimportPathDialog pathTree={tree} open={false} onOpenChange={() => undefined} />
      </InBackground>
      <InBackground
        id={`summarize-path-${path.id}`}
        title={`Skills summary · ${path.name}`}
        open={summarizeOpen}
        onOpenChange={setSummarizeOpen}
      >
        <SummarizePathDialog pathTree={tree} open={false} onOpenChange={() => undefined} />
      </InBackground>
    </div>
  );
}

function StatItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-tertiary">
      {icon}
      <Text variant="small" color="tertiary">
        {label}
      </Text>
    </div>
  );
}
