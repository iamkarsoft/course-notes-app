import { Outlet, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { SplitView, Status } from "@glaze/core/components";
import { useTheme, useConnection, useEnvironment } from "@glaze/core/hooks";
import { ImportDialogProvider, useImportDialog } from "../lib/import-dialog-context";
import { RoadmapImportProvider, useRoadmapImport } from "../lib/roadmap-import-context";
import { JobBoardProvider, useJobBoard } from "../lib/job-board-context";
import { BackgroundDialogsProvider, InBackground } from "../lib/background-dialogs";
import { ImportPlanDialog } from "./import-plan-dialog";
import { ImportRoadmapDialog } from "./import-roadmap-dialog";
import { NewJobPostingDialog } from "./new-job-posting-dialog";
import { eventToShortcut, requestGlobalSearch, useShortcuts } from "../lib/shortcuts";
import { useScrimbaLiveUpdates } from "../lib/use-scrimba";

export function RootView() {
  useTheme();
  const queryClient = useQueryClient();

  // IPC connection and environment
  const connectionQuery = useConnection();
  const environmentQuery = useEnvironment();

  // Live video-explainer status (sidebar spinner, finished toasts).
  useScrimbaLiveUpdates();

  // The Settings window can mutate the database (import / sync). It broadcasts
  // "sync:dataChanged" (delivered via the notification channel) so this window
  // refetches everything instead of showing stale topics/lessons.
  React.useEffect(() => {
    const unsubscribe = window.glazeAPI.glaze.ipc.onNotification("sync:dataChanged", () => {
      void queryClient.invalidateQueries();
    });
    return unsubscribe;
  }, [queryClient]);

  // Cleanup IPC connection on unmount
  React.useEffect(() => {
    return () => {
      console.log("[RootView] cleanup - disconnecting IPC client");
      window.glazeAPI?.glaze?.ipc?.disconnect();
    };
  }, []);

  return (
    <div className="h-full relative [&:not(:has([data-toolbar]))_.drag-region]:z-50">
      {/* Draggable top bar - fallback for when no toolbar is present */}
      <div className="drag-region fixed top-0 left-0 right-0 h-13" />
      <ImportDialogProvider>
        <RoadmapImportProvider>
          <JobBoardProvider>
            <BackgroundDialogsProvider>
              <SplitView className="h-full">
                <Outlet />
              </SplitView>
              <RootImportDialog />
              <RootRoadmapImportDialog />
              <RootJobBoardDialog />
              <GlobalShortcuts />
            </BackgroundDialogsProvider>
          </JobBoardProvider>
        </RoadmapImportProvider>
      </ImportDialogProvider>

      <div className="flex flex-col items-end gap-1 mt-2 fixed bottom-12 right-2">
        {import.meta.env.DEV ? (
          <>
            {connectionQuery.error ? <Status variant="error">Backend disconnected</Status> : null}
            {environmentQuery.data ? null : <Status variant="error">Dev Server not found</Status>}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Rendered once at the root — `/`, `/topic/$id`, and `/topic/$id/lesson/$id` are separate
 * route matches that remount everything under `Outlet` (including `TopicsSidebar`), so the
 * dialog itself must live above `Outlet` to survive topic/lesson navigation mid-import. */
function RootImportDialog() {
  const { open, setOpen } = useImportDialog();
  return (
    <InBackground id="import-plan" title="Import learning plan" open={open} onOpenChange={setOpen}>
      <ImportPlanDialog open={false} onOpenChange={() => undefined} />
    </InBackground>
  );
}

/**
 * Import Courses from Page, lifted above `Outlet` so it keeps running while minimized and the user
 * moves around the app. While minimized, a pill in the corner shows progress and brings it back.
 */
/** Roadmap import dialog, launched into the background host like `RootImportDialog`. */
function RootRoadmapImportDialog() {
  const { open, setOpen } = useRoadmapImport();
  return (
    <InBackground id="import-roadmap" title="Import roadmap" open={open} onOpenChange={setOpen}>
      <ImportRoadmapDialog open={false} onOpenChange={() => undefined} />
    </InBackground>
  );
}

/** Applies the in-app keyboard shortcuts recorded in Settings (search, import roadmap). */
function GlobalShortcuts() {
  const shortcuts = useShortcuts();
  const navigate = useNavigate();
  const { setOpen: setRoadmapImportOpen } = useRoadmapImport();

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      const pressed = eventToShortcut(event);
      if (!pressed) return;
      // Don't act behind an open dialog.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;

      if (pressed === shortcuts.search) {
        event.preventDefault();
        void navigate({ to: "/" });
        requestGlobalSearch();
      } else if (pressed === shortcuts.importRoadmap) {
        event.preventDefault();
        setRoadmapImportOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shortcuts, navigate, setRoadmapImportOpen]);

  return null;
}

/** Job Board "Add Job Posting" dialog, lifted above `Outlet` for the same reason as `RootImportDialog`. */
function RootJobBoardDialog() {
  const { open, setOpen } = useJobBoard();
  return (
    <InBackground id="new-job-posting" title="Add job posting" open={open} onOpenChange={setOpen}>
      <NewJobPostingDialog open={false} onOpenChange={() => undefined} />
    </InBackground>
  );
}
