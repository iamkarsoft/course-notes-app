import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Text,
  toast,
} from "@glaze/core/components";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDotIcon,
  CircleIcon,
  MoreHorizontalIcon,
  PlusIcon,
} from "lucide-react";
import {
  jobBoardApi,
  type ApplicationStage,
  type JobApplication,
  type JobPosting,
  type PlanItem,
  type PlanItemKind,
  type PlanItemNeed,
} from "../lib/job-board-api";
import { cleanImportError } from "../lib/course-lesson-import";
import { followUps, formatDay } from "../lib/outreach";
import { useApplicationMutation } from "../lib/use-job-application";

const NEED_LABELS: Record<PlanItemNeed, string> = {
  needed: "Needed",
  optional: "Optional",
  not_mentioned: "",
  not_needed: "Not needed",
};

const hasApplied = (application: JobApplication) => application.stage !== "about_to_apply";

/** The plan beside a step of the workflow: a column when there's room, a fold-out above it when not. */
export function ApplicationTracker({ job, here }: { job: JobPosting; here: PlanItemKind }) {
  const [open, setOpen] = React.useState(false);
  const { application } = job;
  if (!application) return null;
  // Applying is a stage too, though it isn't one of the plan's items.
  const counted = application.plan.filter((item) => item.need !== "not_needed");
  const done = counted.filter((item) => item.done).length + (hasApplied(application) ? 1 : 0);
  const progress = (
    <Text variant="small" color="secondary" className="tabular-nums shrink-0">
      {done} of {counted.length + 1} done
    </Text>
  );
  const plan = <ApplicationPlan job={job} application={application} here={here} compact />;
  return (
    <aside
      aria-label="Your application"
      className="w-full @4xl:w-76 shrink-0 rounded-card border border-separator @4xl:sticky @4xl:top-4"
    >
      <div className="hidden @4xl:flex items-center justify-between gap-3 px-4 py-3">
        <Text as="h2" variant="strong">
          Your application
        </Text>
        {progress}
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="@4xl:hidden w-full flex items-center gap-3 px-4 py-3 text-left rounded-card focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Text variant="strong" className="flex-1">
          Your application
        </Text>
        {progress}
        <ChevronDownIcon
          aria-hidden
          className={`size-4 text-tertiary transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div className={`border-t border-separator ${open ? "" : "hidden @4xl:block"}`}>{plan}</div>
    </aside>
  );
}

/** Every stage of an application, each of which can be ticked off, changed or opened. */
export function ApplicationPlan({
  job,
  application,
  here,
  compact = false,
}: {
  job: JobPosting;
  application: JobApplication;
  /** The stage being worked on; without it, the first unfinished one is marked as next. */
  here?: PlanItemKind;
  compact?: boolean;
}) {
  const navigate = useNavigate();
  const setStage = useApplicationMutation(
    (stage: ApplicationStage) => jobBoardApi.setStage(job.id, stage),
    "Failed to update where you are",
  );

  const applied = hasApplied(application);
  const isAfterApplying = (item: PlanItem) =>
    item.kind === "screening" || item.kind === "interviews";
  const alongside = application.plan.filter((item) => item.kind === "outreach");
  const after = application.plan.filter(isAfterApplying);
  const before = application.plan.filter(
    (item) => !isAfterApplying(item) && item.kind !== "outreach",
  );
  // The next thing to do is the first unfinished one the posting asks for or allows.
  const next = [...(applied ? [] : before), ...after].find(
    (item) =>
      !item.done &&
      item.kind !== here &&
      item.need !== "not_needed" &&
      item.need !== "not_mentioned",
  );
  const [followUp] = followUps(application.outreach);
  const pageUrl = application.applyUrl ?? job.sourceUrl;

  async function openApplyPage() {
    if (!pageUrl) return;
    try {
      await window.glazeAPI.shell.openExternal(pageUrl);
    } catch (err) {
      toast.error(cleanImportError(err, "Failed to open link"));
    }
  }

  function openDrafts(tab: "cv" | "coverLetter") {
    void navigate({ to: "/job/$jobId/drafts", params: { jobId: job.id }, search: { tab } });
  }

  function itemAction(item: PlanItem): { label: string; run: () => void } | null {
    if (item.kind === here) return null;
    if (item.kind === "resume") {
      if (job.draftCv) return { label: "Open draft", run: () => openDrafts("cv") };
      if (!application.planConfirmed) return null;
      return {
        label: application.report ? "Open report" : "Build report",
        run: () => void navigate({ to: "/job/$jobId/apply/report", params: { jobId: job.id } }),
      };
    }
    if (item.kind === "outreach") {
      if (!application.planConfirmed || item.need === "not_needed") return null;
      return {
        label: application.outreach ? "Continue" : "Start",
        run: () => void navigate({ to: "/job/$jobId/apply/outreach", params: { jobId: job.id } }),
      };
    }
    if (item.kind === "cover_letter") {
      const started = application.letter && !application.letter.written;
      if (job.draftCoverLetter && !started) {
        return { label: "Open draft", run: () => openDrafts("coverLetter") };
      }
      if (!application.planConfirmed || item.need === "not_needed") return null;
      return {
        label: started ? "Continue" : "Write letter",
        run: () => void navigate({ to: "/job/$jobId/apply/letter", params: { jobId: job.id } }),
      };
    }
    return null;
  }

  const row = (item: PlanItem) => (
    <PlanRow
      key={item.id}
      jobId={job.id}
      item={item}
      place={item.kind === here ? "here" : item === next ? "next" : null}
      action={itemAction(item)}
    />
  );

  return (
    <div className="divide-y divide-separator">
      <div className="py-1.5">{before.map(row)}</div>
      <div className={`flex gap-3 px-4 py-3 ${compact ? "flex-wrap" : "items-center"}`}>
        {applied ? (
          <DoneMark />
        ) : (
          <span className="flex items-center justify-center size-5 rounded-full border border-current shrink-0">
            <ArrowUpRightIcon aria-hidden className="size-3" />
          </span>
        )}
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <Text variant="strong">Apply</Text>
          <Text variant="small" color="secondary" className="truncate">
            {applied
              ? "You've applied."
              : application.applyUrl
                ? application.applyUrl.replace(/^mailto:/, "")
                : "We haven't found the apply page yet."}
          </Text>
        </div>
        <div className={`flex gap-1 ${compact ? "basis-full pl-8" : ""}`}>
          {pageUrl && (
            <Button variant="glass" size="small" onClick={() => void openApplyPage()}>
              {application.applyUrl?.startsWith("mailto:")
                ? "Write email"
                : application.applyUrl
                  ? "Open apply page"
                  : "Open job page"}
            </Button>
          )}
          <Button
            variant="glass"
            size="small"
            disabled={setStage.isPending}
            onClick={() => setStage.mutate(applied ? "about_to_apply" : "applied")}
          >
            {applied ? "Undo" : "Mark applied"}
          </Button>
        </div>
      </div>
      <div className="py-1.5">{after.map(row)}</div>
      <div className="py-1.5">
        <Text as="h3" variant="small" color="secondary" className="px-4 pt-1.5">
          Alongside
        </Text>
        {alongside.map((item) =>
          row(
            followUp
              ? {
                  ...item,
                  note: `Follow up with ${followUp.person.name} from ${formatDay(followUp.from)}.`,
                }
              : item,
          ),
        )}
      </div>
      <AddPlanItem jobId={job.id} />
    </div>
  );
}

function DoneMark() {
  return (
    <span className="flex items-center justify-center size-5 rounded-full bg-support-green shrink-0">
      <CheckIcon aria-hidden className="size-3 text-white" />
    </span>
  );
}

function PlanRow({
  jobId,
  item,
  place,
  action,
}: {
  jobId: string;
  item: PlanItem;
  place: "here" | "next" | null;
  action: { label: string; run: () => void } | null;
}) {
  const update = useApplicationMutation(
    (change: { need?: PlanItemNeed; done?: boolean }) =>
      jobBoardApi.updatePlanItem(jobId, item.id, change),
    "Failed to update the plan",
  );
  const remove = useApplicationMutation(
    () => jobBoardApi.removePlanItem(jobId, item.id),
    "Failed to update the plan",
  );
  const need = NEED_LABELS[item.need];

  return (
    <div
      aria-current={place === "here" ? "step" : undefined}
      className={`flex items-start gap-3 px-4 py-2.5 ${place === "here" ? "bg-well" : ""}`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={`${item.title} done`}
        disabled={update.isPending}
        onClick={() => update.mutate({ done: !item.done })}
        className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        {item.done ? (
          <DoneMark />
        ) : place === "here" ? (
          <CircleDotIcon className="size-5" />
        ) : (
          <CircleIcon className="size-5 text-quaternary" />
        )}
      </button>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <Text variant="strong" color={item.need === "not_needed" ? "tertiary" : "primary"}>
          {item.title}
        </Text>
        <Text variant="small" color="secondary">
          {place && (
            <Text variant="small-strong" color={place === "here" ? "green" : "primary"}>
              {place === "here" ? "You are here" : "Next"}
            </Text>
          )}
          {place && (need || item.note) && " · "}
          {need && (place ? `${need}. ` : <Text variant="small-strong">{need}</Text>)}
          {!place && need && item.note && " · "}
          {item.note}
        </Text>
        {item.details.length > 0 && (
          <ul className="list-disc pl-4 mt-1 text-secondary">
            {item.details.map((detail) => (
              <li key={detail}>
                <Text variant="small" color="secondary" className="select-text">
                  {detail}
                </Text>
              </li>
            ))}
          </ul>
        )}
      </div>
      {action && (
        <Button variant="glass" size="small" onClick={action.run}>
          {action.label}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${item.title} options`}
          className="inline-flex items-center justify-center size-7 shrink-0 rounded-control text-secondary hover:bg-control-subtle focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <MoreHorizontalIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => update.mutate({ done: !item.done })}>
            {item.done ? "Mark as Not Done" : "Mark as Done"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => update.mutate({ need: "needed" })}>
            Needed
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => update.mutate({ need: "optional" })}>
            Optional
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => update.mutate({ need: "not_needed" })}>
            Not Needed
          </DropdownMenuItem>
          {item.kind === "custom" ? (
            <DropdownMenuItem icon="trash" color="red" onSelect={() => remove.mutate(undefined)}>
              Remove
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function AddPlanItem({ jobId }: { jobId: string }) {
  const [adding, setAdding] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const add = useApplicationMutation(
    (value: string) => jobBoardApi.addPlanItem(jobId, value),
    "Failed to add to the plan",
  );

  if (!adding) {
    return (
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-b-card hover:bg-control-subtle focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <PlusIcon aria-hidden className="size-4 mx-0.5 text-secondary" />
        <Text>Add something we missed</Text>
      </button>
    );
  }
  return (
    <form
      className="flex items-center gap-2 px-4 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        add.mutate(title, {
          onSuccess: () => {
            setTitle("");
            setAdding(false);
          },
        });
      }}
    >
      <Input
        autoFocus
        aria-label="What else does it need?"
        placeholder="For example, two references"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="flex-1"
      />
      <Button type="submit" variant="filled" disabled={!title.trim() || add.isPending}>
        Add
      </Button>
      <Button type="button" variant="transparent" onClick={() => setAdding(false)}>
        Cancel
      </Button>
    </form>
  );
}
