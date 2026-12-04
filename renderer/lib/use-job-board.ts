import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { jobBoardApi } from "./job-board-api";
import type { JobApplicationStatus } from "./job-board-api";
import { pathKeys } from "./use-paths";
import { toast } from "@glaze/core/components";

export const jobBoardKeys = {
  jobs: () => ["jobPostings"] as const,
  job: (id: string) => ["jobPosting", id] as const,
  archivedJobs: () => ["archivedJobPostings"] as const,
};

/** Archiving or unarchiving a posting can move its learning path too, so refresh the path views. */
function invalidatePathArchiveState(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: pathKeys.paths() });
  void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
  void qc.invalidateQueries({ queryKey: ["path"] });
}

export function useJobPostings() {
  return useQuery({
    queryKey: jobBoardKeys.jobs(),
    queryFn: () => jobBoardApi.list(),
  });
}

export function useJobPosting(id: string) {
  return useQuery({
    queryKey: jobBoardKeys.job(id),
    queryFn: () => jobBoardApi.get(id),
    enabled: Boolean(id),
  });
}

export function useArchivedJobPostings() {
  return useQuery({
    queryKey: jobBoardKeys.archivedJobs(),
    queryFn: () => jobBoardApi.listArchived(),
  });
}

export function useArchiveJobPosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.archive,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.archivedJobs() });
      invalidatePathArchiveState(qc);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to archive job posting");
    },
  });
}

/** Archives several postings in one go; the success toast offers Undo (unarchives them all). */
export function useArchiveJobPostings() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
    void qc.invalidateQueries({ queryKey: jobBoardKeys.archivedJobs() });
    invalidatePathArchiveState(qc);
  };
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) await jobBoardApi.archive(id);
      return ids;
    },
    onSuccess: (ids) => {
      toast.success(`Archived ${ids.length} job ${ids.length === 1 ? "posting" : "postings"}`, {
        action: {
          label: "Undo",
          onClick: () => {
            void Promise.all(ids.map((id) => jobBoardApi.unarchive(id)))
              .catch((err: unknown) =>
                toast.error(err instanceof Error ? err.message : "Failed to undo archive"),
              )
              .finally(invalidate);
          },
        },
      });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to archive job postings");
    },
    // Also refresh after a partial failure so already-archived postings disappear.
    onSettled: invalidate,
  });
}

export function useUnarchiveJobPosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.unarchive,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.archivedJobs() });
      invalidatePathArchiveState(qc);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to unarchive job posting");
    },
  });
}

export function useSetJobPostingPinned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      jobBoardApi.setPinned(id, pinned),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update pin");
    },
  });
}

export function useAssessJobReadiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.assessReadiness,
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to check readiness");
    },
  });
}

export function useAssessAllJobReadiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.assessReadinessForAll,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to check readiness");
    },
  });
}

export function useAddImprovementToPath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, skill, advice }: { id: string; skill: string; advice: string }) =>
      jobBoardApi.addImprovementToPath(id, skill, advice),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      if (updated.pathId) {
        void qc.invalidateQueries({ queryKey: pathKeys.path(updated.pathId) });
      }
      toast.success("Added to learning path");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to add to learning path");
    },
  });
}

export function useDismissImprovement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, skill }: { id: string; skill: string }) =>
      jobBoardApi.dismissImprovement(id, skill),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to dismiss suggestion");
    },
  });
}

export function useAddAllImprovementsToPath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.addAllImprovementsToPath,
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      if (updated.pathId) {
        void qc.invalidateQueries({ queryKey: pathKeys.path(updated.pathId) });
      }
      toast.success("Added to learning path");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to add to learning path");
    },
  });
}

export function useRetryJobExtraction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.retryExtraction,
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
      toast.success("Requirements extracted");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to extract requirements");
    },
  });
}

export function useSaveJobPostingCopy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.savePostingCopy,
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
      toast.success("Saved a copy of the posting");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save a copy of the posting");
    },
  });
}

export function useFormatJobPostingCopy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.formatPostingCopy,
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
      toast.success("Formatted the posting");
    },
    onError: (err: unknown) => {
      toast.error(
        err instanceof Error
          ? err.message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/i, "")
          : "Failed to format the posting",
      );
    },
  });
}

export function useDeleteJobPosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.delete,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete job posting");
    },
  });
}

export function useCreateJobPosting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: jobBoardApi.create,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save job posting");
    },
  });
}

export function useSetJobPostingStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobApplicationStatus }) =>
      jobBoardApi.setStatus(id, status),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update application status");
    },
  });
}

export function useToggleJobSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      skillName,
      completed,
    }: {
      id: string;
      skillName: string;
      completed: boolean;
    }) => jobBoardApi.toggleSkill(id, skillName, completed),
    onSuccess: (updated) => {
      // Other job postings' stored skill snapshots may have just changed too (same skill name,
      // ticked everywhere), so invalidate every cached posting, not just the one that was clicked.
      void qc.invalidateQueries({ queryKey: jobBoardKeys.jobs() });
      void qc.invalidateQueries({ queryKey: ["jobPosting"] });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      if (updated.pathId) {
        void qc.invalidateQueries({ queryKey: pathKeys.path(updated.pathId) });
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update requirement");
    },
  });
}

export function useSaveJobDrafts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      draftCv,
      draftCoverLetter,
    }: {
      id: string;
      draftCv: string;
      draftCoverLetter: string;
    }) => jobBoardApi.saveDrafts(id, draftCv, draftCoverLetter),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: jobBoardKeys.job(updated.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save drafts");
    },
  });
}
