import React from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import {
  Button,
  Callout,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@glaze/core/components";
import { Loader2Icon } from "lucide-react";
import {
  jobBoardApi,
  type ApplicationStage,
  type JobApplication,
  type JobPosting,
} from "../lib/job-board-api";
import { useJobPosting } from "../lib/use-job-board";
import { useApplicationMutation } from "../lib/use-job-application";
import { cleanImportError } from "../lib/course-lesson-import";
import { ApplicationPlan } from "./application-plan";
import { JobPage } from "./job-page";

const STAGES: { value: ApplicationStage; label: string }[] = [
  { value: "about_to_apply", label: "About to apply" },
  { value: "applied", label: "Applied" },
  { value: "screening", label: "Doing screening tests" },
  { value: "interviewing", label: "Interviewing" },
  { value: "offer", label: "Got an offer" },
  { value: "closed", label: "No longer in progress" },
];

/** Everything one application needs, and where the user is with it. */
export function JobPlanPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const createPlan = useApplicationMutation(jobBoardApi.createPlan, "Failed to make a plan");
  const { mutate: startPlan } = createPlan;
  const missing = Boolean(job && !job.application);

  // The first visit makes the plan. Asking twice is harmless: the backend runs one at a time.
  React.useEffect(() => {
    if (missing) startPlan(jobId);
  }, [missing, jobId, startPlan]);

  const title = job ? `Apply · ${job.title}` : "Apply";
  if (!job?.application) {
    return (
      <JobPage title={title}>
        {createPlan.isError ? (
          <div className="flex flex-col items-start gap-3">
            <Text color="red">{cleanImportError(createPlan.error, "Failed to make a plan")}</Text>
            <Button variant="filled" onClick={() => startPlan(jobId)}>
              Try Again
            </Button>
          </div>
        ) : (
          <div role="status" className="flex items-center gap-2 py-6">
            <Loader2Icon className="size-4 text-secondary animate-spin" />
            <Text color="secondary">Checking what this application needs…</Text>
          </div>
        )}
      </JobPage>
    );
  }
  return (
    <Plan
      title={title}
      job={job}
      application={job.application}
      rechecking={createPlan.isPending}
      onRecheck={() => startPlan(jobId)}
    />
  );
}

function Plan({
  title,
  job,
  application,
  rechecking,
  onRecheck,
}: {
  title: string;
  job: JobPosting;
  application: JobApplication;
  rechecking: boolean;
  onRecheck: () => void;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  const setStage = useApplicationMutation(
    (stage: ApplicationStage) => jobBoardApi.setStage(job.id, stage),
    "Failed to update where you are",
  );
  const confirmPlan = useApplicationMutation(jobBoardApi.confirmPlan, "Failed to save the plan");

  function openReport() {
    void navigate({ to: "/job/$jobId/apply/report", params: { jobId: job.id } });
  }

  return (
    <JobPage title={title}>
      <div className="flex flex-col gap-1">
        <Text as="h1" variant="heading1">
          Here&apos;s everything this application needs
        </Text>
        <Text color="secondary">
          Check it, add anything we missed, then start. You can change it later.
        </Text>
      </div>

      {application.planError && (
        <Callout color="orange">
          <Text variant="small">
            This is a standard list, because the posting couldn&apos;t be checked.{" "}
            {application.planError}
          </Text>
          <Callout.Actions>
            <Button variant="glass" size="small" disabled={rechecking} onClick={onRecheck}>
              {rechecking ? "Checking…" : "Try Again"}
            </Button>
          </Callout.Actions>
        </Callout>
      )}

      <div className="flex flex-col gap-2">
        <Text as="h2" variant="large-strong">
          Where are you with this role?
        </Text>
        <Select
          value={application.stage}
          onValueChange={(value) => setStage.mutate(value as ApplicationStage)}
        >
          <SelectTrigger
            size="large"
            className="w-full justify-between"
            aria-label="Where are you with this role?"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STAGES.map((stage) => (
              <SelectItem key={stage.value} value={stage.value}>
                {stage.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Text as="h2" variant="large-strong">
          Plan
        </Text>
        <div className="rounded-card border border-separator">
          <ApplicationPlan job={job} application={application} />
        </div>
      </div>

      <div className="flex items-center gap-2">
        {application.planConfirmed ? (
          <Button variant="accent" size="large" onClick={openReport}>
            {application.report ? "See your report" : "Build your report"}
          </Button>
        ) : (
          <>
            <Button
              variant="accent"
              size="large"
              disabled={confirmPlan.isPending}
              onClick={() => confirmPlan.mutate(job.id, { onSuccess: openReport })}
            >
              Looks right, let&apos;s start
            </Button>
            <Button variant="transparent" size="large" onClick={() => router.history.back()}>
              Skip for now
            </Button>
          </>
        )}
      </div>
    </JobPage>
  );
}
