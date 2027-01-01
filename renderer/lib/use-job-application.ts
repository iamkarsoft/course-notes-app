import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@glaze/core/components";
import { aiImportApi } from "./ai-import-api";
import { cleanImportError } from "./course-lesson-import";
import { cvStoreApi } from "./cv-store-api";
import { jobBoardApi, type JobPosting } from "./job-board-api";
import { jobBoardKeys } from "./use-job-board";

const reportStatusKey = (id: string) => ["jobReportStatus", id] as const;

/**
 * Runs a change to a job's application and puts the updated job in the cache. `failure` is the
 * fallback error toast; null when the page shows the error itself.
 */
export function useApplicationMutation<A>(
  mutationFn: (arg: A) => Promise<JobPosting>,
  failure: string | null,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (updated) => {
      qc.setQueryData(jobBoardKeys.job(updated.id), updated);
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
    },
    onError: (err: unknown) => {
      if (failure !== null) toast.error(cleanImportError(err, failure));
    },
  });
}

/** Follows a job's report build, which runs in the main process, and reloads the job when it ends. */
export function useReportStatus(id: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: reportStatusKey(id),
    queryFn: () => jobBoardApi.reportStatus(id),
    refetchInterval: (q) => (q.state.data?.step ? 600 : false),
    // A cached status could be from a build that has since finished.
    gcTime: 0,
  });
  const step = query.data?.step ?? null;
  const previousStep = React.useRef(step);
  React.useEffect(() => {
    if (previousStep.current && !step) {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(id) });
    }
    previousStep.current = step;
  }, [step, id, qc]);
  return query;
}

export function useStartReport(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (options: { rebuild?: boolean; note?: string }) =>
      jobBoardApi.startReport(id, options),
    onSuccess: (status) => {
      qc.setQueryData(reportStatusKey(id), status);
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(id) });
    },
    onError: (err: unknown) => {
      toast.error(cleanImportError(err, "Failed to start the report"));
    },
  });
}

/**
 * Drafts the CV and cover letter from the stored CV, the posting and everything confirmed so far,
 * and saves both. A letter the user worked out step by step is kept.
 */
export function useGenerateDrafts() {
  return useApplicationMutation(async (job: JobPosting) => {
    const cv = await cvStoreApi.get();
    if (!cv.trim()) throw new Error("No CV on file. Add your CV in Settings first.");
    const result = await aiImportApi.draftJobApplication(cv, {
      title: job.title,
      company: job.company,
      mustHave: job.mustHave.map((s) => s.name),
      niceToHave: job.niceToHave.map((s) => s.name),
      howToApply: job.howToApply,
      posting: job.postingMarkdown || job.postingText,
      studiedSkills: [...job.mustHave, ...job.niceToHave]
        .filter((s) => s.matched)
        .map((s) => s.name),
      confirmedFacts: await jobBoardApi.confirmedFacts(job.id),
    });
    const latest = await jobBoardApi.get(job.id);
    return jobBoardApi.saveDrafts(
      job.id,
      result.improvedCv,
      latest.application?.letter?.written ? latest.draftCoverLetter : result.coverLetter,
    );
  }, "Failed to generate drafts");
}
