import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@glaze/core/components";
import { scrimbaApi, type VideoEntityType, type VideoFinishedEvent } from "./scrimba-api";

export const scrimbaKeys = {
  status: () => ["scrimba", "status"] as const,
  draft: (type: VideoEntityType, id: string) => ["scrimba", "draft", type, id] as const,
  videos: (type: VideoEntityType, id: string) => ["scrimba", "videos", type, id] as const,
  allVideos: () => ["scrimba", "videos"] as const,
  everyVideo: () => ["scrimba", "videos", "all"] as const,
  sync: () => ["scrimba", "sync"] as const,
  transcript: (id: string) => ["scrimba", "transcript", id] as const,
};

/**
 * Mounted once in the main window: keeps Scrimba queries fresh when the key changes (Settings
 * window) or the backend poller updates a video, and toasts when a video finishes generating.
 */
export function useScrimbaLiveUpdates(): void {
  const qc = useQueryClient();
  // Pull in videos from the Scrimba account at launch so the sidebar count is complete.
  useSyncVideos();
  React.useEffect(() => {
    const offStatus = window.glazeAPI.glaze.ipc.onNotification("scrimba:statusChanged", () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.status() });
      void qc.invalidateQueries({ queryKey: scrimbaKeys.sync() });
    });
    const offVideos = window.glazeAPI.glaze.ipc.onNotification("scrimba:videosChanged", () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
    });
    const offFinished = window.glazeAPI.glaze.ipc.onNotification(
      "scrimba:videoFinished",
      (payload) => {
        const event = payload as VideoFinishedEvent;
        void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
        void qc.invalidateQueries({ queryKey: scrimbaKeys.status() });
        if (event.status === "ready") {
          toast.success("Video ready", {
            description: event.title,
            duration: 10000,
            action: {
              label: "Open",
              onClick: () => void window.glazeAPI.shell.openExternal(event.url),
            },
          });
        } else {
          toast.error("Video failed", {
            description: `${event.entityName}: ${event.errorMessage ?? "Generation failed."}`,
          });
        }
      },
    );
    return () => {
      offStatus();
      offVideos();
      offFinished();
    };
  }, [qc]);
}

export function useScrimbaStatus() {
  return useQuery({ queryKey: scrimbaKeys.status(), queryFn: () => scrimbaApi.getStatus() });
}

/** Merges videos from the Scrimba account into the local list; re-runs at most once a minute. */
export function useSyncVideos() {
  return useQuery({
    queryKey: scrimbaKeys.sync(),
    queryFn: () => scrimbaApi.syncVideos(),
    staleTime: 60_000,
    retry: false,
  });
}

/** The Refresh button: also re-reads the signed-in page, which routine syncs do only occasionally. */
export function useRefreshVideos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => scrimbaApi.syncVideos(true),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Couldn't refresh from Scrimba");
    },
  });
}

/** Every video across the app (generating first). Shared by the sidebar, hub, and video buttons. */
export function useAllVideos() {
  return useQuery({
    queryKey: scrimbaKeys.everyVideo(),
    queryFn: () => scrimbaApi.listAllVideos(),
  });
}

export function useVideoDraft(type: VideoEntityType, id: string) {
  return useQuery({
    queryKey: scrimbaKeys.draft(type, id),
    queryFn: () => scrimbaApi.getDraft(type, id),
    // Always rebuild from the latest notes when the dialog opens.
    staleTime: 0,
    gcTime: 0,
  });
}

export function useVideos(type: VideoEntityType, id: string) {
  return useQuery({
    queryKey: scrimbaKeys.videos(type, id),
    queryFn: () => scrimbaApi.listVideos(type, id),
  });
}

export function useTranscript(id: string | null) {
  return useQuery({
    queryKey: scrimbaKeys.transcript(id ?? ""),
    queryFn: () => scrimbaApi.getTranscript(id ?? ""),
    enabled: Boolean(id),
  });
}

export function useAddVideoByLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: scrimbaApi.addVideoByLink,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to add the video");
    },
  });
}

export function useCreateVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: scrimbaApi.createVideo,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
      void qc.invalidateQueries({ queryKey: scrimbaKeys.status() });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to start the video");
    },
  });
}

/** Deletes several videos one after another; reports how many went through. */
export function useDeleteVideos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0;
      for (const id of ids) {
        try {
          await scrimbaApi.deleteVideo(id);
          deleted += 1;
        } catch {
          // Keep going; the count below says how many didn't go through.
        }
      }
      return { deleted, requested: ids.length };
    },
    onSuccess: ({ deleted, requested }) => {
      if (deleted === requested) {
        toast.success(`Deleted ${deleted} video${deleted === 1 ? "" : "s"}`);
      } else {
        toast.error(`Deleted ${deleted} of ${requested} videos. Try the rest again.`);
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
    },
  });
}

export function useDeleteVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: scrimbaApi.deleteVideo,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: scrimbaKeys.allVideos() });
      toast.success("Video deleted");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to delete the video");
    },
  });
}
