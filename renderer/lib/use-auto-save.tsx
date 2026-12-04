import React from "react";
import { Text } from "@glaze/core/components";
import { CheckIcon, LoaderIcon } from "lucide-react";

/**
 * Debounced auto-save for editor panes. Pass the current draft `value`, the
 * last-known `savedValue` (the source of truth from the query cache), and a
 * `save` callback. After the user stops typing for `debounceMs` (default 1200ms)
 * while the draft differs from the saved value, `save(value)` is called
 * automatically. `saveNow()` flushes immediately (e.g. on pane unmount).
 * `saving` is true while a save is in flight and `lastSavedAt` lets the
 * toolbar show a "Saved" status.
 *
 * The hook tracks its own "saved baseline" so it doesn't refire before the
 * query refetch lands, and resyncs to `savedValue` whenever that prop changes
 * from outside (entity switch, AI rephrase loading new content, etc.) — but
 * only when no save is mid-flight, so an in-progress save isn't clobbered.
 */
export function useAutoSave<T>(opts: {
  value: T;
  savedValue: T;
  save: (value: T) => Promise<void>;
  enabled?: boolean;
  debounceMs?: number;
}): {
  dirty: boolean;
  saving: boolean;
  saveNow: () => Promise<void>;
  lastSavedAt: number | null;
} {
  const { value, savedValue, save, enabled = true, debounceMs = 1200 } = opts;

  const savedBaselineRef = React.useRef<T>(savedValue);
  const [saving, setSaving] = React.useState(false);
  const [lastSavedAt, setLastSavedAt] = React.useState<number | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = React.useRef(false);

  // Keep the latest value/save reachable from the unmount handler (which has
  // empty deps and would otherwise capture stale values from the first render).
  const latestValueRef = React.useRef<T>(value);
  const latestSaveRef = React.useRef(save);
  latestValueRef.current = value;
  latestSaveRef.current = save;

  // Resync the baseline when the source-of-truth changes externally, but only
  // if we aren't mid-save (otherwise a refetch racing in could reset it).
  React.useEffect(() => {
    if (!inFlightRef.current) {
      savedBaselineRef.current = savedValue;
    }
  }, [savedValue]);

  const dirty = value !== savedBaselineRef.current;

  const flush = React.useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (value === savedBaselineRef.current) return;
    inFlightRef.current = true;
    setSaving(true);
    try {
      await save(value);
      savedBaselineRef.current = value;
      setLastSavedAt(Date.now());
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }, [value, save]);

  // Schedule a debounced save whenever the draft changes.
  React.useEffect(() => {
    if (!enabled) return;
    if (value === savedBaselineRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flush();
    }, debounceMs);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, enabled, debounceMs, flush]);

  // Flush on unmount so a half-typed edit isn't lost when the pane closes.
  // Reads the LATEST value/save via refs — capturing them directly here (empty
  // deps) would save the stale first-render value and wipe real edits.
  React.useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (latestValueRef.current !== savedBaselineRef.current && !inFlightRef.current) {
        // Fire-and-forget; the component is going away.
        void latestSaveRef.current(latestValueRef.current);
      }
    };
  }, []);

  return { dirty, saving, saveNow: flush, lastSavedAt };
}

/** Compact "Saving… / Saved" indicator for editor toolbars. */
export function SaveStatus({
  dirty,
  saving,
}: {
  dirty: boolean;
  saving: boolean;
}) {
  if (saving) {
    return (
      <Text variant="small" color="tertiary" className="flex items-center gap-1">
        <LoaderIcon className="size-3.5 animate-spin" />
        Saving…
      </Text>
    );
  }
  if (dirty) {
    return (
      <Text variant="small" color="tertiary">
        Unsaved
      </Text>
    );
  }
  return (
    <Text variant="small" color="tertiary" className="flex items-center gap-1">
      <CheckIcon className="size-3.5" />
      Saved
    </Text>
  );
}
