import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { pathsApi } from "./paths-api";
import { toast } from "@glaze/core/components";

// ── Query keys ────────────────────────────────────────────────────────────────
export const pathKeys = {
  paths: () => ["paths"] as const,
  path: (id: string) => ["path", id] as const,
  archivedPaths: () => ["archivedPaths"] as const,
};

// ── Queries ───────────────────────────────────────────────────────────────────
export function usePaths() {
  return useQuery({
    queryKey: pathKeys.paths(),
    queryFn: () => pathsApi.list(),
  });
}

export function usePath(id: string) {
  return useQuery({
    queryKey: pathKeys.path(id),
    queryFn: () => pathsApi.get(id),
    enabled: Boolean(id),
  });
}

export function useArchivedPaths() {
  return useQuery({
    queryKey: pathKeys.archivedPaths(),
    queryFn: () => pathsApi.listArchived(),
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────
export function useCreatePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.create,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create learning path");
    },
  });
}

export function useUpdatePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.update,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update learning path");
    },
  });
}

export function useDeletePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.delete,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete learning path");
    },
  });
}

export function useMarkPathOpened() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.markOpened,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
  });
}

/** Persists the AI-generated CV/skills summary so it shows below the path content. */
export function useSetPathSkillsSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, summary }: { id: string; summary: string }) =>
      pathsApi.setSkillsSummary(id, summary),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save summary");
    },
  });
}

export function useArchivePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.archive,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to archive learning path");
    },
  });
}

export function useUnarchivePath() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.unarchive,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to unarchive learning path");
    },
  });
}

export function useSetPathPinned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => pathsApi.setPinned(id, pinned),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to pin learning path");
    },
  });
}

export function useSetPathTopics() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, topicIds }: { id: string; topicIds: string[] }) =>
      pathsApi.setTopics(id, topicIds),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.path(data.id) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update topics");
    },
  });
}

export function useCreateSection(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.createSection,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create section");
    },
  });
}

export function useUpdateSection(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.updateSection,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update section");
    },
  });
}

export function useDeleteSection(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.deleteSection,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete section");
    },
  });
}

export function useReorderSections(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.reorderSections,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to reorder sections");
    },
  });
}

export function useCreateStep(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.createStep,
    onSuccess: () => {
      // A new (unticked) step can auto-unarchive a completed path.
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to add step");
    },
  });
}

export function useUpdateStep(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.updateStep,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update step");
    },
  });
}

function invalidateStepCompletion(qc: ReturnType<typeof useQueryClient>, pathId: string) {
  void qc.invalidateQueries({ queryKey: ["path"], exact: false });
  void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
  void qc.invalidateQueries({ queryKey: pathKeys.paths() });
  // Completion changes can auto-archive (100%) or auto-unarchive a path.
  void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
  // A step may also be linked to a job posting's requirements (job-detail.tsx shows/toggles it),
  // so keep the job list and every open job-detail query in sync. Raw keys (matching
  // `jobBoardKeys` in use-job-board.ts) avoid a circular import between the two hook modules.
  void qc.invalidateQueries({ queryKey: ["jobPostings"] });
  void qc.invalidateQueries({ queryKey: ["jobPosting"] });
}

export function useSetStepCompleted(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.setStepCompleted,
    onSuccess: ({ step, matchingCount, autoArchived, autoUnarchived }, { completed }) => {
      invalidateStepCompletion(qc, pathId);
      if (autoArchived) toast.success("Path 100% complete — moved to Archived");
      else if (autoUnarchived) toast("Path no longer complete — moved out of Archived");
      // Same-named steps elsewhere aren't changed automatically (a shared title like
      // "Introduction" is often a different lesson) — offer it as an explicit opt-in instead.
      if (matchingCount > 0) {
        toast(`${matchingCount} other step${matchingCount === 1 ? "" : "s"} named “${step.name}”`, {
          action: {
            label: completed ? "Mark Done Too" : "Unmark Too",
            onClick: () => {
              pathsApi
                .setMatchingStepsCompleted({ id: step.id, completed })
                .then(() => invalidateStepCompletion(qc, pathId))
                .catch((err: unknown) =>
                  toast.error(
                    err instanceof Error ? err.message : "Failed to update matching steps",
                  ),
                );
            },
          },
        });
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update step");
    },
  });
}

export function useSetSectionCompleted(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.setSectionCompleted,
    onSuccess: () => invalidateStepCompletion(qc, pathId),
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update section");
    },
  });
}

export function useDeleteStep(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.deleteStep,
    onSuccess: () => {
      // Deleting the last unticked step can auto-archive the path.
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete step");
    },
  });
}

export function useReorderSteps(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: pathsApi.reorderSteps,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to reorder steps");
    },
  });
}

/**
 * Asks AI for steps to learn `topic`, then adds each as a step under `sectionId`.
 * When `parentStepId` is set, the new steps are added as sub-tasks of that step
 * instead of top-level steps in the section.
 */
export function useSuggestSteps(pathId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      topic: string;
      sectionId: string | null;
      parentStepId?: string | null;
      existingStepNames: string[];
      guidance?: string;
    }) => {
      const suggestions = await pathsApi.suggestSteps({
        topic: payload.topic,
        existingStepNames: payload.existingStepNames,
        guidance: payload.guidance,
      });
      for (const suggestion of suggestions) {
        await pathsApi.createStep({
          pathId,
          sectionId: payload.sectionId,
          parentStepId: payload.parentStepId ?? null,
          name: suggestion.name,
          url: "",
          notes: suggestion.notes,
        });
      }
      return suggestions.length;
    },
    onSuccess: (count) => {
      void qc.invalidateQueries({ queryKey: pathKeys.path(pathId) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      toast.success(`AI added ${count} step${count === 1 ? "" : "s"}`);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to suggest steps");
    },
  });
}
