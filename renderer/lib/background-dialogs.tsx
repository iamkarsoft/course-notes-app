import React from "react";
import { Button, Text } from "@glaze/core/components";
import { CheckCircle2Icon, Loader2Icon, XIcon } from "lucide-react";

/**
 * Background dialogs
 *
 * Dialogs that run a long process (AI imports, plans, summaries…) are launched into this
 * root-level host instead of being rendered by the page that opened them. The host keeps each one
 * mounted while it's hidden, so the user can close (minimize) it mid-task, move around the app,
 * and bring it back from a pill in the corner — the work keeps running the whole time.
 *
 * Closing a dialog while it has tracked work running minimizes it; closing it when idle ends it.
 */

export interface BackgroundDialogRenderProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface LaunchDialogOptions {
  /** Stable id; launching an id that's already open just brings it back. */
  id: string;
  /** Shown on the minimized pill. */
  title: string;
  render: (props: BackgroundDialogRenderProps) => React.ReactNode;
}

interface Entry extends LaunchDialogOptions {
  visible: boolean;
  busy: boolean;
  /** Latest progress text from the dialog, e.g. "Importing 3 of 8". */
  status: string;
}

interface HostValue {
  launch: (options: LaunchDialogOptions) => void;
}

interface EntryValue {
  /** Wraps work so closing the dialog meanwhile minimizes it instead of ending it. */
  track: <T>(work: () => Promise<T>) => Promise<T>;
  setStatus: (status: string) => void;
  minimize: () => void;
  /** Ends the dialog even if work is still tracked (e.g. right after it finishes successfully). */
  close: () => void;
}

const HostContext = React.createContext<HostValue | null>(null);
const EntryContext = React.createContext<EntryValue | null>(null);

export function BackgroundDialogsProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = React.useState<Entry[]>([]);
  // Synchronous count of tracked work per dialog, read when the user closes one.
  const runningRef = React.useRef(new Map<string, number>());

  const patch = React.useCallback((id: string, change: Partial<Entry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...change } : e)));
  }, []);

  const remove = React.useCallback((id: string) => {
    runningRef.current.delete(id);
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const launch = React.useCallback((options: LaunchDialogOptions) => {
    setEntries((prev) =>
      prev.some((e) => e.id === options.id)
        ? prev.map((e) => (e.id === options.id ? { ...e, visible: true } : e))
        : [...prev, { ...options, visible: true, busy: false, status: "" }],
    );
  }, []);

  const entryValues = React.useMemo(() => {
    const values = new Map<string, EntryValue>();
    for (const entry of entries) {
      const id = entry.id;
      values.set(id, {
        track: async (work) => {
          const running = runningRef.current;
          running.set(id, (running.get(id) ?? 0) + 1);
          patch(id, { busy: true });
          try {
            return await work();
          } finally {
            const left = Math.max(0, (running.get(id) ?? 1) - 1);
            running.set(id, left);
            if (left === 0) patch(id, { busy: false });
          }
        },
        setStatus: (status) => patch(id, { status }),
        minimize: () => patch(id, { visible: false }),
        close: () => remove(id),
      });
    }
    return values;
    // Rebuilt only when the set of dialogs changes, so dialogs get stable functions.
  }, [entries.map((e) => e.id).join("|"), patch, remove]);

  const hostValue = React.useMemo<HostValue>(() => ({ launch }), [launch]);
  const minimized = entries.filter((e) => !e.visible);

  return (
    <HostContext.Provider value={hostValue}>
      {children}
      {entries.map((entry) => (
        <EntryContext.Provider key={entry.id} value={entryValues.get(entry.id) ?? null}>
          {entry.render({
            open: entry.visible,
            onOpenChange: (next) => {
              if (next) patch(entry.id, { visible: true });
              else if ((runningRef.current.get(entry.id) ?? 0) > 0) patch(entry.id, { visible: false });
              else remove(entry.id);
            },
          })}
        </EntryContext.Provider>
      ))}
      {minimized.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
          {minimized.map((entry) => (
            <div key={entry.id} className="flex items-center gap-1">
              <Button
                variant="glass"
                size="large"
                className="max-w-80"
                onClick={() => patch(entry.id, { visible: true })}
              >
                {entry.busy ? (
                  <Loader2Icon className="size-4 animate-spin shrink-0" />
                ) : (
                  <CheckCircle2Icon className="size-4 text-support-green shrink-0" />
                )}
                <span className="truncate">
                  {entry.title}
                  {entry.status ? ` · ${entry.status}` : entry.busy ? "" : " · Done"}
                </span>
              </Button>
              {!entry.busy && (
                <Button
                  variant="glass"
                  size="large"
                  iconOnly
                  aria-label={`Dismiss ${entry.title}`}
                  onClick={() => remove(entry.id)}
                >
                  <XIcon className="size-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </HostContext.Provider>
  );
}

/** Opens a dialog in the background host. */
export function useLaunchDialog(): (options: LaunchDialogOptions) => void {
  const ctx = React.useContext(HostContext);
  if (!ctx) throw new Error("useLaunchDialog must be used within BackgroundDialogsProvider");
  return ctx.launch;
}

/**
 * Drop-in for a page's `{open && <SomeDialog open onOpenChange />}`: when `open` turns true, the
 * dialog is launched into the background host (with `open`/`onOpenChange` supplied by the host) and
 * the page's flag is cleared, so it can be launched again later. The dialog keeps the props it was
 * launched with, and outlives the page.
 */
export function InBackground({
  id,
  title,
  open,
  onOpenChange,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactElement<BackgroundDialogRenderProps>;
}) {
  const launch = useLaunchDialog();
  const latest = React.useRef({ children, onOpenChange });
  latest.current = { children, onOpenChange };

  React.useEffect(() => {
    if (!open) return;
    const element = latest.current.children;
    launch({ id, title, render: (props) => React.cloneElement(element, props) });
    latest.current.onOpenChange(false);
  }, [open, id, title, launch]);

  return null;
}

const NOT_HOSTED: EntryValue & { hosted: false } = {
  hosted: false,
  track: (work) => work(),
  setStatus: () => undefined,
  minimize: () => undefined,
  close: () => undefined,
};

/** For a dialog's own use: track its work and report progress. A no-op when not hosted. */
export function useBackgroundTask(): EntryValue & { hosted: boolean } {
  const ctx = React.useContext(EntryContext);
  return React.useMemo(() => (ctx ? { ...ctx, hosted: true } : NOT_HOSTED), [ctx]);
}

/** Tells the user they can close a busy dialog without stopping it. */
export function BackgroundHint({ busy }: { busy: boolean }) {
  const task = useBackgroundTask();
  if (!busy || !task.hosted) return null;
  return (
    <Text variant="small" color="tertiary">
      You can close this window — it keeps working in the background. Reopen it from the corner.
    </Text>
  );
}
