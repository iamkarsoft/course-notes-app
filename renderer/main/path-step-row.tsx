import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, Text } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import {
  CheckIcon,
  PencilIcon,
  Trash2Icon,
  ExternalLinkIcon,
  SparklesIcon,
  GripVerticalIcon,
  NotebookPenIcon,
  MapIcon,
} from "lucide-react";
import type { PathStep } from "../lib/paths-api";
import { useSetStepCompleted, useReorderSteps } from "../lib/use-paths";
import { useDragReorder } from "../lib/use-drag-reorder";
import { EditStepDialog } from "./edit-step-dialog";
import { DeleteStepDialog } from "./delete-step-dialog";
import { ImportRoadmapDialog } from "./import-roadmap-dialog";
import { InBackground } from "../lib/background-dialogs";
import { SuggestStepsDialog } from "./suggest-steps-dialog";
import { PlanCalendarButton, stepStudyItem } from "./plan-calendar-button";

interface PathStepRowProps {
  step: PathStep;
  pathId: string;
  isFirst: boolean;
  isLast: boolean;
  /** Sub-tasks nested under this step (rendered indented below it). */
  childSteps?: PathStep[];
  /** True when this row is itself a sub-task — adds extra indent, hides the AI suggest action. */
  nested?: boolean;
  /** Drag-to-reorder wiring for this step among its siblings, from the parent list. */
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
  isOver?: boolean;
  /** Opens the step notes sidepanel for this step's id. */
  onOpenNotes?: (stepId: string) => void;
  /** Id of the step whose notes panel is currently open, to highlight the button. */
  notesOpenStepId?: string | null;
}

/** One roadmap step: a tree node whose completion toggles when the row is clicked. */
export function PathStepRow({
  step,
  pathId,
  isFirst,
  isLast,
  childSteps = [],
  nested = false,
  dragHandleProps,
  dropZoneProps,
  isDragging,
  isOver,
  onOpenNotes,
  notesOpenStepId,
}: PathStepRowProps) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [importRoadmapOpen, setImportRoadmapOpen] = React.useState(false);
  const [suggestOpen, setSuggestOpen] = React.useState(false);
  const navigate = useNavigate();
  const setCompleted = useSetStepCompleted(pathId);
  const reorderSteps = useReorderSteps(pathId);
  const childDrag = useDragReorder(
    childSteps.map((s) => s.id),
    (orderedIds) => void reorderSteps.mutateAsync(orderedIds),
  );

  function toggle() {
    void setCompleted.mutateAsync({ id: step.id, completed: !step.completed });
  }

  function handleOpenLink(e: React.MouseEvent) {
    e.stopPropagation();
    if (!step.url) return;
    // `path:<id>` is an in-app symlink to another learning path — navigate to it
    // instead of opening a browser.
    const pathMatch = /^path:(.+)$/.exec(step.url);
    if (pathMatch) {
      void navigate({ to: "/path/$pathId", params: { pathId: pathMatch[1] } });
      return;
    }
    void window.glazeAPI.shell.openExternal(step.url);
  }

  return (
    <>
      <div
        id={`step-${step.id}`}
        {...dropZoneProps}
        role="button"
        tabIndex={0}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        className={cn(
          "relative flex items-start gap-2.5 py-1.5 pr-2 rounded-control cursor-pointer group transition-colors hover:bg-control-subtle",
          nested ? "pl-8 ml-6" : "pl-8",
          step.completed && "opacity-60",
          isDragging && "opacity-50",
          isOver && "bg-control-subtle",
        )}
      >
        <div className="absolute inset-y-0 left-0 w-5">
          {!isFirst && (
            <div
              className="absolute left-1/2 -translate-x-1/2 top-0 w-px bg-separator"
              style={{ height: "calc(50% - 10px)" }}
            />
          )}
          {!isLast && (
            <div
              className="absolute left-1/2 -translate-x-1/2 bottom-0 w-px bg-separator"
              style={{ height: "calc(50% - 10px)" }}
            />
          )}
          <div
            className={cn(
              "absolute left-1/2 top-[13px] -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center",
              step.completed ? "bg-support-green" : "bg-well border border-separator",
            )}
          >
            {step.completed && <CheckIcon className="size-3 text-white" />}
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <Text
            variant="regular"
            color={step.completed ? "tertiary" : "primary"}
            className={cn("min-w-0", step.completed && "line-through")}
          >
            {step.name}
          </Text>
          {step.notes && (
            <Text variant="small" color="secondary" className="line-clamp-2 min-w-0">
              {step.notes}
            </Text>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {step.url && (
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Open resource link"
              onClick={handleOpenLink}
            >
              <ExternalLinkIcon className="size-3.5 text-tertiary" />
            </Button>
          )}
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
            {dragHandleProps && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Drag to reorder step"
                className="cursor-grab"
                {...dragHandleProps}
              >
                <GripVerticalIcon className="size-3.5 text-tertiary" />
              </Button>
            )}
            {!nested && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Suggest sub-tasks with AI"
                onClick={() => setSuggestOpen(true)}
              >
                <SparklesIcon className="size-3.5 text-tertiary" />
              </Button>
            )}
            {!nested && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Import roadmap as linked learning path"
                onClick={() => setImportRoadmapOpen(true)}
              >
                <MapIcon className="size-3.5 text-tertiary" />
              </Button>
            )}
            {onOpenNotes && (
              <Button
                variant="transparent"
                size="small"
                iconOnly
                aria-label="Edit step notes"
                onClick={() => onOpenNotes(step.id)}
              >
                <NotebookPenIcon
                  className={cn(
                    "size-3.5",
                    notesOpenStepId === step.id ? "text-accent" : "text-tertiary",
                  )}
                />
              </Button>
            )}
            <PlanCalendarButton
              source={{
                kind: "step",
                name: step.name,
                description: "",
                items: [step, ...childSteps.filter((s) => !s.completed)].map(stepStudyItem),
              }}
            />
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Edit step"
              onClick={() => setEditOpen(true)}
            >
              <PencilIcon className="size-3.5 text-tertiary" />
            </Button>
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Delete step"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2Icon className="size-3.5 text-tertiary" />
            </Button>
          </div>
        </div>
      </div>

      {childSteps.length > 0 && (
        <div className="flex flex-col">
          {childSteps.map((child, idx) => (
            <PathStepRow
              key={child.id}
              step={child}
              pathId={pathId}
              isFirst={idx === 0}
              isLast={idx === childSteps.length - 1}
              nested
              dragHandleProps={childDrag.getHandleProps(child.id)}
              dropZoneProps={childDrag.getDropZoneProps(child.id)}
              isDragging={childDrag.isDragging(child.id)}
              isOver={childDrag.isOver(child.id)}
              onOpenNotes={onOpenNotes}
              notesOpenStepId={notesOpenStepId}
            />
          ))}
        </div>
      )}

      {editOpen && (
        <EditStepDialog step={step} pathId={pathId} open={editOpen} onOpenChange={setEditOpen} />
      )}
      {deleteOpen && (
        <DeleteStepDialog
          step={step}
          pathId={pathId}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
      <InBackground
        id={`suggest-steps-${step.id}`}
        title={`Sub-tasks for ${step.name}`}
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
      >
        <SuggestStepsDialog
          pathId={pathId}
          topic={step.name}
          sectionId={step.sectionId}
          parentStepId={step.id}
          existingStepNames={childSteps.map((s) => s.name)}
          open={false}
          onOpenChange={() => undefined}
        />
      </InBackground>
      <InBackground
        id={`import-roadmap-step-${step.id}`}
        title={`Roadmap into ${step.name}`}
        open={importRoadmapOpen}
        onOpenChange={setImportRoadmapOpen}
      >
        <ImportRoadmapDialog
          open={false}
          onOpenChange={() => undefined}
          targetStep={{ id: step.id, name: step.name, pathId, sectionId: step.sectionId }}
        />
      </InBackground>
    </>
  );
}
