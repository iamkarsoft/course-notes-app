import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { coursesApi } from "./courses-api";
import { toast } from "@glaze/core/components";

// ── Query keys ────────────────────────────────────────────────────────────────
export const queryKeys = {
  topics: () => ["topics"] as const,
  archivedTopics: () => ["archivedTopics"] as const,
  topic: (id: string) => ["topic", id] as const,
  lesson: (id: string) => ["lesson", id] as const,
  blogPost: (id: string) => ["blogPost", id] as const,
  allBlogPosts: () => ["allBlogPosts"] as const,
  activityStreak: () => ["activityStreak"] as const,
  dayActivity: (date: string) => ["dayActivity", date] as const,
};

// ── Queries ───────────────────────────────────────────────────────────────────
export function useTopics() {
  return useQuery({
    queryKey: queryKeys.topics(),
    queryFn: () => coursesApi.listTopics(),
  });
}

export function useArchivedTopics() {
  return useQuery({
    queryKey: queryKeys.archivedTopics(),
    queryFn: () => coursesApi.listArchivedTopics(),
  });
}

export function useTopic(id: string) {
  return useQuery({
    queryKey: queryKeys.topic(id),
    queryFn: () => coursesApi.getTopic(id),
    enabled: Boolean(id),
  });
}

export function useLesson(id: string) {
  return useQuery({
    queryKey: queryKeys.lesson(id),
    queryFn: () => coursesApi.getLesson(id),
    enabled: Boolean(id),
  });
}

export function useBlogPost(id: string) {
  return useQuery({
    queryKey: queryKeys.blogPost(id),
    queryFn: () => coursesApi.getBlogPost(id),
    enabled: Boolean(id),
  });
}

/** All blog posts across every topic, for the global "Blog Posts" sidebar/hub. */
export function useAllBlogPosts() {
  return useQuery({
    queryKey: queryKeys.allBlogPosts(),
    queryFn: () => coursesApi.listAllBlogPosts(),
  });
}

export function useActivityStreak() {
  return useQuery({
    queryKey: queryKeys.activityStreak(),
    queryFn: () => coursesApi.getActivityStreak(),
  });
}

export function useDayActivity(date: string | null) {
  return useQuery({
    queryKey: queryKeys.dayActivity(date ?? ""),
    queryFn: () => coursesApi.getDayActivity(date as string),
    enabled: !!date,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    gcTime: 0,
    throwOnError: false,
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────
/** Drops the "Error invoking remote method '…': Error:" wrapper so only the backend's message shows. */
function cleanIpcError(message: string): string {
  return message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/i, "");
}

export function useCreateTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.createTopic,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? cleanIpcError(err.message) : "Failed to create topic";
      toast.error(msg);
    },
  });
}

export function useUpdateTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.updateTopic,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.id) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? cleanIpcError(err.message) : "Failed to update topic";
      toast.error(msg);
    },
  });
}

/** Persists the AI-generated CV/skills summary so it shows below the topic content. */
export function useSetTopicSkillsSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, summary }: { id: string; summary: string }) =>
      coursesApi.setTopicSkillsSummary(id, summary),
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save summary");
    },
  });
}

export function useDeleteTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.deleteTopic,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to delete topic";
      toast.error(msg);
    },
  });
}

export function useArchiveTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.archiveTopic,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.archivedTopics() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to archive topic");
    },
  });
}

export function useUnarchiveTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.unarchiveTopic,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.archivedTopics() });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to unarchive topic");
    },
  });
}

export function useCreateChapter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.createChapter,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to create chapter";
      toast.error(msg);
    },
  });
}

export function useUpdateChapter(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.updateChapter,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update chapter";
      toast.error(msg);
    },
  });
}

export function useReorderChapters(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.reorderChapters,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to reorder chapters";
      toast.error(msg);
    },
  });
}

export function useDeleteChapter(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.deleteChapter,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to delete chapter";
      toast.error(msg);
    },
  });
}

export function useCreateLesson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.createLesson,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to create lesson";
      toast.error(msg);
    },
  });
}

export function useUpdateLesson(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.updateLesson,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.lesson(data.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update lesson";
      toast.error(msg);
    },
  });
}

export function useSetLessonCompleted(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.setLessonCompleted,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.lesson(data.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.activityStreak() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update lesson";
      toast.error(msg);
    },
  });
}

export function useReorderLessons(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.reorderLessons,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to reorder lessons";
      toast.error(msg);
    },
  });
}

export function useDeleteLesson(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.deleteLesson,
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: queryKeys.lesson(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to delete lesson";
      toast.error(msg);
    },
  });
}

export function useCreateCourse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.createCourse,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to add course";
      toast.error(msg);
    },
  });
}

export function useUpdateCourse(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.updateCourse,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update course";
      toast.error(msg);
    },
  });
}

export function useSetCourseCompleted(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.setCourseCompleted,
    onSuccess: () => {
      // Its lessons change with it, so refresh lesson panes and topic counts too.
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: ["lesson"] });
      void qc.invalidateQueries({ queryKey: queryKeys.activityStreak() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update course";
      toast.error(msg);
    },
  });
}

export function useReorderCourses(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.reorderCourses,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to reorder courses";
      toast.error(msg);
    },
  });
}

export function useDeleteCourse(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.deleteCourse,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to delete course";
      toast.error(msg);
    },
  });
}

export function useCreateBlogPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.createBlogPost,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.topic(data.topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.allBlogPosts() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to add blog post";
      toast.error(msg);
    },
  });
}

export function useUpdateBlogPost(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.updateBlogPost,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: queryKeys.blogPost(data.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update blog post";
      toast.error(msg);
    },
  });
}

export function useDeleteBlogPost(topicId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: coursesApi.deleteBlogPost,
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: queryKeys.blogPost(id) });
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
      void qc.invalidateQueries({ queryKey: queryKeys.topics() });
      void qc.invalidateQueries({ queryKey: queryKeys.allBlogPosts() });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to delete blog post";
      toast.error(msg);
    },
  });
}
