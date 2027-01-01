import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Badge, Button, Callout, Text, Textarea } from "@glaze/core/components";
import { ArrowRightIcon, Loader2Icon } from "lucide-react";
import {
  jobBoardApi,
  type ApplicationAnswer,
  type FitReport,
  type JobPosting,
} from "../lib/job-board-api";
import { questionGroups } from "../lib/job-questions";
import { useApplicationMutation, useGenerateDrafts } from "../lib/use-job-application";
import { useJobPosting } from "../lib/use-job-board";
import { JobPage } from "./job-page";

/** Asks about the report's gaps one role at a time, then drafts the CV from the answers. */
export function JobQuestionsPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const title = job ? `Fill the gaps · ${job.title}` : "Fill the gaps";
  const report = job?.application?.report;
  return (
    <JobPage job={job} here="resume" title={title}>
      {job && report ? (
        <Questions job={job} report={report} />
      ) : (
        job && <Text color="secondary">Build your report first to see what to fill in.</Text>
      )}
    </JobPage>
  );
}

function Questions({ job, report }: { job: JobPosting; report: FitReport }) {
  const navigate = useNavigate();
  // Fixed for the visit, so questions don't move while they're being answered.
  const [groups] = React.useState(() => questionGroups(report, job.application?.bullets));
  const [at, setAt] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(
      (job.application?.answers ?? []).map((a) => [a.question, a.answer] as const),
    ),
  );
  const save = useApplicationMutation(
    (changed: ApplicationAnswer[]) => jobBoardApi.saveAnswers(job.id, changed),
    "Failed to save your answers",
  );
  const generate = useGenerateDrafts();
  const writing = generate.isPending;
  const group = groups[at];
  const last = at >= groups.length - 1;

  const inGroup = (group?.questions ?? []).map((q) => ({
    ...q,
    answer: answers[q.question] ?? "",
  }));

  function goTo(index: number) {
    save.mutate(inGroup, { onSuccess: () => setAt(index) });
  }

  async function finish() {
    try {
      const saved = await save.mutateAsync(inGroup);
      await generate.mutateAsync(saved);
    } catch {
      return; // Both already show what went wrong.
    }
    // Replaces this page, so Back from the drafts returns to the bullets.
    void navigate({
      to: "/job/$jobId/drafts",
      params: { jobId: job.id },
      search: { tab: "cv" },
      replace: true,
    });
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <Text as="h1" variant="heading1">
          {!group
            ? "Nothing left to ask"
            : group.name === "Everything else"
              ? group.name
              : `Tell us about ${group.name}`}
        </Text>
        <Text color="secondary">
          {group
            ? "Answer what you can and leave the rest blank. Only what you write here and what's in your CV goes into your resume."
            : "Your CV and the bullets you approved cover what this job asks for."}
        </Text>
      </div>

      {groups.length > 1 && (
        <ol className="flex flex-wrap items-center gap-2">
          {groups.map((g, i) => (
            <li
              key={g.name}
              aria-current={i === at ? "step" : undefined}
              className="flex items-center gap-2"
            >
              {i > 0 && <ArrowRightIcon aria-hidden className="size-3.5 text-tertiary" />}
              <Badge color={i === at ? "green" : "secondary"}>{g.name}</Badge>
            </li>
          ))}
        </ol>
      )}

      {inGroup.map((q) => (
        <label key={q.question} className="flex flex-col gap-1.5">
          <Text variant="strong">{q.question}</Text>
          {q.requirement && (
            <Text variant="small" color="secondary">
              For: {q.requirement}
            </Text>
          )}
          <Textarea
            value={q.answer}
            disabled={writing}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [q.question]: e.target.value }))}
            // Saved on the way out of each box, so leaving the page keeps what was written.
            onBlur={() => save.mutate([q])}
            className="min-h-20"
          />
        </label>
      ))}

      {last && (job.draftCv || job.draftCoverLetter) && !writing && (
        <Callout color="orange">
          {job.application?.letter?.written
            ? "Writing your resume replaces the CV draft you have for this job. Your cover letter stays."
            : "Writing your resume replaces the CV and cover letter drafts you have for this job."}
        </Callout>
      )}
      <div className="flex items-center gap-2">
        {at > 0 && (
          <Button variant="filled" size="large" disabled={writing} onClick={() => goTo(at - 1)}>
            Previous
          </Button>
        )}
        {last ? (
          <Button variant="accent" size="large" disabled={writing} onClick={() => void finish()}>
            {writing && <Loader2Icon className="size-4 animate-spin" />}
            {writing ? "Writing your resume…" : "Write my resume"}
          </Button>
        ) : (
          <Button variant="accent" size="large" onClick={() => goTo(at + 1)}>
            Next: {groups[at + 1].name}
          </Button>
        )}
      </div>
    </>
  );
}
