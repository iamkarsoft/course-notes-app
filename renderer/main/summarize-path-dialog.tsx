import React from "react";
import { Dialog, Text, toast } from "@glaze/core/components";
import { aiImportApi, type PathSkillsSource, type PathSkillsStepInput } from "../lib/ai-import-api";
import type { PathTree, PathStep } from "../lib/paths-api";
import { useSetPathSkillsSummary } from "../lib/use-paths";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface SummarizePathDialogProps {
  pathTree: PathTree;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Builds the plain-data PathSkillsSource sent to the backend from the path tree, nesting each
 *  step's sub-tasks (steps with a `parentStepId`) under it instead of flattening them. */
function toPathSkillsSource(tree: PathTree): PathSkillsSource {
  const toStep = (step: PathStep): PathSkillsStepInput => ({
    name: step.name,
    notes: step.notes,
    completed: step.completed,
    subSteps: tree.steps
      .filter((s) => s.parentStepId === step.id)
      .map((s) => ({ name: s.name, notes: s.notes, completed: s.completed })),
  });
  const topLevelSteps = tree.steps.filter((s) => s.parentStepId === null);
  return {
    name: tree.path.name,
    description: tree.path.description,
    sections: tree.sections.map((section) => ({
      name: section.name,
      steps: topLevelSteps.filter((s) => s.sectionId === section.id).map(toStep),
    })),
    looseSteps: topLevelSteps.filter((s) => s.sectionId === null).map(toStep),
  };
}

export function SummarizePathDialog({ pathTree, open, onOpenChange }: SummarizePathDialogProps) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [markdown, setMarkdown] = React.useState("");
  const pathId = pathTree.path.id;
  const task = useBackgroundTask();

  // Generates once per launch; minimizing and bringing it back keeps the result.
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    task
      .track(() => aiImportApi.summarizePathSkills(toPathSkillsSource(pathTree)))
      .then((text) => {
        if (!cancelled) setMarkdown(text);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to generate summary");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `pathTree` itself is intentionally excluded so re-fetches of the path while the dialog is
    // open don't retrigger the AI call.
  }, [pathId]);

  const saveSummary = useSetPathSkillsSummary();

  async function handleCopy() {
    await navigator.clipboard.writeText(markdown);
    saveSummary.mutate({ id: pathTree.path.id, summary: markdown });
    toast.success("Copied to clipboard");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Skills Summary"
      description="A CV-ready markdown summary of what you've completed in this learning path, generated from your sections and steps."
      size="large"
      confirmLabel="Save & Copy"
      confirmDisabled={loading || !markdown}
      onConfirm={handleCopy}
    >
      <BackgroundHint busy={loading} />
      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Text color="secondary">Reading your completed steps and writing a summary…</Text>
        </div>
      ) : error ? (
        <Text color="red">{error}</Text>
      ) : (
        <pre className="text-small whitespace-pre-wrap font-mono bg-well rounded-card p-3">{markdown}</pre>
      )}
    </Dialog>
  );
}
