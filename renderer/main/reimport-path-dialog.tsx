import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  FieldSet,
  Field,
  RadioGroup,
  RadioGroupItem,
  Label,
  Text,
  toast,
} from "@glaze/core/components";
import type { PathTree } from "../lib/paths-api";
import { aiImportApi } from "../lib/ai-import-api";
import { pathKeys } from "../lib/use-paths";
import { cleanImportError } from "../lib/course-lesson-import";
import { mergeRoadmapIntoPath, replacePathContent } from "../lib/path-roadmap-import";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface ReimportPathDialogProps {
  pathTree: PathTree;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Mode = "merge" | "replace";

/** Reads the path's source link again and either adds the steps that are missing or rebuilds the path. */
export function ReimportPathDialog({ pathTree, open, onOpenChange }: ReimportPathDialogProps) {
  const qc = useQueryClient();
  const task = useBackgroundTask();
  const [mode, setMode] = React.useState<Mode>("merge");
  const [running, setRunning] = React.useState(false);
  const { path, steps } = pathTree;
  const sourceUrl = path.sourceUrl ?? "";
  const completed = steps.filter((s) => s.completed).length;

  async function handleConfirm() {
    setRunning(true);
    try {
      const added = await task.track(async () => {
        // Read the page first, so nothing is removed if it can't be read.
        const roadmap = await aiImportApi.extractRoadmap("url", sourceUrl);
        return mode === "merge"
          ? mergeRoadmapIntoPath(pathTree, roadmap)
          : replacePathContent(pathTree, roadmap);
      });
      toast.success(
        mode === "merge"
          ? added > 0
            ? `Added ${added} new step${added === 1 ? "" : "s"} to ${path.name}`
            : `${path.name} is already up to date`
          : `Re-imported ${path.name} with ${added} step${added === 1 ? "" : "s"}`,
      );
      task.close();
    } catch (err) {
      toast.error(cleanImportError(err, `Couldn't read ${path.name}'s page`));
      throw err;
    } finally {
      setRunning(false);
      void qc.invalidateQueries({ queryKey: pathKeys.path(path.id) });
      void qc.invalidateQueries({ queryKey: pathKeys.paths() });
      void qc.invalidateQueries({ queryKey: pathKeys.archivedPaths() });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Re-import from Link"
      description={`Reads ${sourceUrl} again and updates "${path.name}".`}
      confirmLabel={running ? "Re-importing…" : "Re-import"}
      confirmVariant={mode === "replace" ? "destructive" : "accent"}
      confirmDisabled={running || !sourceUrl}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldSet>
        <BackgroundHint busy={running} />
        <Field label="What to do" orientation="vertical">
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)} disabled={running}>
            <Label>
              <RadioGroupItem value="merge" />
              Add only steps that are missing (keeps your progress and notes)
            </Label>
            <Label>
              <RadioGroupItem value="replace" />
              Replace all sections and steps with a fresh import
            </Label>
          </RadioGroup>
        </Field>
        {mode === "replace" && steps.length > 0 && (
          <Text variant="small" color="red">
            This deletes the path&apos;s {steps.length} current step{steps.length === 1 ? "" : "s"}
            {completed > 0 ? `, including ${completed} you've completed,` : ""} along with their
            notes and sub-tasks. They&apos;re only removed once the page has been read successfully.
          </Text>
        )}
      </FieldSet>
    </Dialog>
  );
}
