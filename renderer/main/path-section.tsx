import React from "react";
import {
  CollapsibleRoot,
  CollapsibleTrigger,
  CollapsibleContent,
  CollapsibleChevron,
  Button,
  Text,
  Badge,
} from "@glaze/core/components";
import { useCourseCollapsed } from "../lib/use-collapsed-courses";
import { InBackground } from "../lib/background-dialogs";
import { cn } from "@glaze/core/utils";
import {
  PlusIcon,
  PencilIcon,
  Trash2Icon,
  CheckIcon,
  CheckCheckIcon,
  ListRestartIcon,
  SparklesIcon,
  GripVerticalIcon,
  MapIcon,
} from "lucide-react";
import type { PathSection as PathSectionData, PathStep } from "../lib/paths-api";
import { useSuggestSteps, useReorderSteps, useSetSectionCompleted } from "../lib/use-paths";
import { useDragReorder } from "../lib/use-drag-reorder";
import { PathStepRow } from "./path-step-row";
import { EditSectionDialog } from "./edit-section-dialog";
import { DeleteSectionDialog } from "./delete-section-dialog";
import { ImportRoadmapDialog } from "./import-roadmap-dialog";
import { GenerateVideoButton } from "./video-explainer-dialog";
import { PlanCalendarButton, stepStudyItem } from "./plan-calendar-button";

interface PathSectionProps {
  section: PathSectionData;
  steps: PathStep[];
  pathId: string;
  isFirst: boolean;
  isLast: boolean;
  onAddStep: () => void;
  /** Drag-to-reorder wiring for this section among its siblings, from the parent list. */
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  onOpenNotes?: (stepId: string) => void;
  notesOpenStepId?: string | null;
  /** Whether the steps start hidden until the user toggles it (e.g. when the path has several sections). */
  defaultCollapsed?: boolean;
}

/** A roadmap stage: a collapsible tree node with its own progress and steps. */
export function PathSection({
  section,
  steps,
  pathId,
  isFirst,
  isLast,
  onAddStep,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  onOpenNotes,
  notesOpenStepId,
  defaultCollapsed = false,
}: PathSectionProps) {
  const [collapsed, toggleCollapsed] = useCourseCollapsed(
    section.id,
    defaultCollapsed,
    steps.map((s) => `step-${s.id}`),
  );
  const open = !collapsed;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    if (value !== open) toggleCollapsed();
  };
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [importRoadmapOpen, setImportRoadmapOpen] = React.useState(false);
  const suggestSteps = useSuggestSteps(pathId);
  const reorderSteps = useReorderSteps(pathId);
  const setSectionCompleted = useSetSectionCompleted(pathId);

  function handleSuggestSteps() {
    suggestSteps.mutate({
      topic: section.name,
      sectionId: section.id,
      existingStepNames: steps.map((s) => s.name),
    });
  }

  const topSteps = steps.filter((s) => s.parentStepId === null);
  const stepDrag = useDragReorder(
    topSteps.map((s) => s.id),
    (orderedIds) => void reorderSteps.mutateAsync(orderedIds),
  );
  const completed = steps.filter((s) => s.completed).length;
  const total = steps.length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isComplete = total > 0 && completed === total;

  return (
    <div
      id={`section-${section.id}`}
      {...dropZoneProps}
      className={cn("relative", isDragging && "opacity-50", isOver && "bg-control-subtle")}
    >
      <CollapsibleRoot open={open} onOpenChange={setOpen}>
        <div className="relative flex items-center gap-3 py-1.5 pl-10 group">
          {/* Trunk line + node */}
          <div className="absolute inset-y-0 left-0 w-7">
            {!isFirst && (
              <div
                className="absolute left-1/2 -translate-x-1/2 top-0 w-px bg-separator"
                style={{ height: "calc(50% - 14px)" }}
              />
            )}
            {!isLast && (
              <div
                className="absolute left-1/2 -translate-x-1/2 bottom-0 w-px bg-separator"
                style={{ height: "calc(50% - 14px)" }}
              />
            )}
            <div
              role="button"
              tabIndex={-1}
              onClick={() => setOpen((o) => !o)}
              className={cn(
                "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer",
                isComplete
                  ? "bg-support-green"
                  : "bg-well border border-separator hover:bg-control-subtle",
              )}
            >
              {isComplete ? (
                <CheckIcon className="size-4 text-white" />
              ) : (
                <CollapsibleChevron open={open} className="size-4 text-secondary" />
              )}
            </div>
          </div>

          <CollapsibleTrigger className="flex-1 flex items-center gap-2 min-w-0">
            <Text
              variant="large-strong"
              color="accent"
              as="h3"
              truncate
              className="flex-1 min-w-0 text-left"
            >
              {section.name}
            </Text>
            {total > 0 && (
              <Badge color={isComplete ? "green" : "secondary"} size="small">
                {pct}%
              </Badge>
            )}
          </CollapsibleTrigger>

          {total > 0 && (
            <Text variant="small" color="secondary" className="tabular-nums shrink-0">
              {completed}/{total}
            </Text>
          )}

          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            {dragHandleProps && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Drag to reorder section"
                className="cursor-grab"
                {...dragHandleProps}
              >
                <GripVerticalIcon className="size-3.5 text-tertiary" />
              </Button>
            )}
            {total > 0 && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label={isComplete ? "Mark all steps incomplete" : "Mark all steps complete"}
                title={isComplete ? "Mark all steps incomplete" : "Mark all steps complete"}
                disabled={setSectionCompleted.isPending}
                onClick={() =>
                  setSectionCompleted.mutate({ id: section.id, completed: !isComplete })
                }
              >
                {isComplete ? (
                  <ListRestartIcon className="size-3.5 text-tertiary" />
                ) : (
                  <CheckCheckIcon className="size-3.5 text-tertiary" />
                )}
              </Button>
            )}
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Suggest steps with AI"
              disabled={suggestSteps.isPending}
              onClick={handleSuggestSteps}
            >
              <SparklesIcon
                className={cn("size-3.5 text-tertiary", suggestSteps.isPending && "animate-pulse")}
              />
            </Button>
            <PlanCalendarButton
              source={{
                kind: "section",
                name: section.name,
                description: "",
                items: steps.filter((s) => !s.completed).map(stepStudyItem),
              }}
            />
            <GenerateVideoButton entityType="section" entityId={section.id} variant="row" />
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Import roadmap as linked learning path"
              onClick={() => setImportRoadmapOpen(true)}
            >
              <MapIcon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Edit section"
              onClick={() => setEditOpen(true)}
            >
              <PencilIcon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Delete section"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2Icon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Add step to section"
              onClick={onAddStep}
            >
              <PlusIcon className="size-3.5 text-tertiary" />
            </Button>
          </div>
        </div>

        <CollapsibleContent>
          <div className="flex flex-col pl-7 pb-1">
            {topSteps.length === 0 ? (
              <button
                className="flex items-center gap-2 px-2 py-2 rounded-control text-tertiary hover:bg-control-subtle transition-colors text-left w-full"
                onClick={onAddStep}
              >
                <PlusIcon className="size-4 shrink-0" />
                <Text variant="small" color="tertiary">
                  Add first step
                </Text>
              </button>
            ) : (
              topSteps.map((step, idx) => (
                <PathStepRow
                  key={step.id}
                  step={step}
                  pathId={pathId}
                  isFirst={idx === 0}
                  isLast={idx === topSteps.length - 1}
                  childSteps={steps.filter((s) => s.parentStepId === step.id)}
                  dragHandleProps={stepDrag.getHandleProps(step.id)}
                  dropZoneProps={stepDrag.getDropZoneProps(step.id)}
                  isDragging={stepDrag.isDragging(step.id)}
                  isOver={stepDrag.isOver(step.id)}
                  onOpenNotes={onOpenNotes}
                  notesOpenStepId={notesOpenStepId}
                />
              ))
            )}
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>

      {editOpen && (
        <EditSectionDialog
          section={section}
          pathId={pathId}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
      {deleteOpen && (
        <DeleteSectionDialog
          section={section}
          pathId={pathId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
      <InBackground
        id={`import-roadmap-section-${section.id}`}
        title={`Roadmap into ${section.name}`}
        open={importRoadmapOpen}
        onOpenChange={setImportRoadmapOpen}
      >
        <ImportRoadmapDialog
          open={false}
          onOpenChange={() => undefined}
          targetSection={{ id: section.id, name: section.name, pathId }}
        />
      </InBackground>
    </div>
  );
}
