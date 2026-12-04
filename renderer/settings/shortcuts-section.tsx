import React from "react";
import { Button, Field, FieldGroup, FieldSet, toast } from "@glaze/core/components";
import { cn } from "@glaze/core/utils";
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_LABELS,
  eventToShortcut,
  formatShortcut,
  shortcutsApi,
  useShortcuts,
  type ShortcutId,
} from "../lib/shortcuts";

/** Settings section for recording in-app keyboard shortcuts. */
export function ShortcutsSection() {
  const shortcuts = useShortcuts();
  const [recording, setRecording] = React.useState<ShortcutId | null>(null);

  async function save(id: ShortcutId, shortcut: string | null) {
    try {
      await shortcutsApi.set(id, shortcut);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save shortcut");
    }
  }

  // Capture-phase listener so the recorded keys (including Escape) never reach the
  // window's own handlers, e.g. Escape-to-close-Settings.
  React.useEffect(() => {
    if (!recording) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape" && !event.metaKey && !event.ctrlKey) {
        setRecording(null);
        return;
      }
      if ((event.key === "Backspace" || event.key === "Delete") && !event.metaKey && !event.ctrlKey) {
        void save(recording, "");
        setRecording(null);
        return;
      }
      const shortcut = eventToShortcut(event);
      if (!shortcut) return;
      if (!event.metaKey && !event.ctrlKey) {
        toast.error("Shortcuts must include ⌘ or ⌃");
        return;
      }
      const clash = SHORTCUT_LABELS.find((s) => s.id !== recording && shortcuts[s.id] === shortcut);
      if (clash) {
        toast.error(`${formatShortcut(shortcut)} is already used for ${clash.label}`);
        return;
      }
      void save(recording, shortcut);
      setRecording(null);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recording, shortcuts]);

  return (
    <FieldSet
      title="Keyboard Shortcuts"
      description="Click a shortcut, then press the new key combination. Press Delete to clear it or Esc to cancel."
    >
      <FieldGroup>
        {SHORTCUT_LABELS.map(({ id, label, description }) => {
          const isRecording = recording === id;
          const current = shortcuts[id];
          return (
            <Field key={id} orientation="horizontal" label={label} description={description}>
              <div className="flex items-center gap-2">
                <Button
                  variant={isRecording ? "filled" : "muted"}
                  size="small"
                  className={cn("min-w-24 tabular-nums", !isRecording && !current && "text-tertiary")}
                  onClick={() => setRecording(isRecording ? null : id)}
                >
                  {isRecording ? "Press keys…" : current ? formatShortcut(current) : "None"}
                </Button>
                {current !== DEFAULT_SHORTCUTS[id] && !isRecording ? (
                  <Button variant="transparent" size="small" onClick={() => void save(id, null)}>
                    Reset
                  </Button>
                ) : null}
              </div>
            </Field>
          );
        })}
      </FieldGroup>
    </FieldSet>
  );
}
