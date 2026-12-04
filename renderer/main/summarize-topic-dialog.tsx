import React from "react";
import { Dialog, Text, toast } from "@glaze/core/components";
import { aiImportApi, type TopicSkillsSource } from "../lib/ai-import-api";
import type { TopicTree } from "../lib/courses-api";
import { useSetTopicSkillsSummary } from "../lib/use-courses";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface SummarizeTopicDialogProps {
  tree: TopicTree;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Builds the plain-data TopicSkillsSource sent to the backend from the topic tree. */
function toTopicSkillsSource(tree: TopicTree): TopicSkillsSource {
  const lessonSource = (lesson: TopicTree["lessons"][number]) => ({
    name: lesson.name,
    tags: lesson.tags,
    notes: lesson.notes,
    completed: lesson.completed,
  });
  const topLevelChapters = tree.chapters.filter((c) => c.courseId === null);
  return {
    name: tree.topic.name,
    description: tree.topic.description,
    courses: tree.courses.map((c) => ({ name: c.name, provider: c.provider, notes: c.notes, completed: c.completed })),
    chapters: topLevelChapters.map((chapter) => ({
      name: chapter.name,
      notes: chapter.notes,
      lessons: tree.lessons.filter((l) => l.chapterId === chapter.id).map(lessonSource),
    })),
    looseLessons: tree.lessons.filter((l) => l.chapterId === null && l.courseId === null).map(lessonSource),
  };
}

export function SummarizeTopicDialog({ tree, open, onOpenChange }: SummarizeTopicDialogProps) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [markdown, setMarkdown] = React.useState("");
  const topicId = tree.topic.id;
  const task = useBackgroundTask();

  // Generates once per launch; minimizing and bringing it back keeps the result.
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    task
      .track(() => aiImportApi.summarizeTopicSkills(toTopicSkillsSource(tree)))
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
    // `tree` itself is intentionally excluded so re-fetches of the topic while the dialog is open
    // don't retrigger the AI call.
  }, [topicId]);

  const saveSummary = useSetTopicSkillsSummary();

  async function handleCopy() {
    await navigator.clipboard.writeText(markdown);
    saveSummary.mutate({ id: tree.topic.id, summary: markdown });
    toast.success("Copied to clipboard");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Skills Summary"
      description="A CV-ready markdown summary of what you've completed in this topic, generated from your courses, chapters, and lessons."
      size="large"
      confirmLabel="Save & Copy"
      confirmDisabled={loading || !markdown}
      onConfirm={handleCopy}
    >
      <BackgroundHint busy={loading} />
      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Text color="secondary">Reading your completed lessons and writing a summary…</Text>
        </div>
      ) : error ? (
        <Text color="red">{error}</Text>
      ) : (
        <pre className="text-small whitespace-pre-wrap font-mono bg-well rounded-card p-3">{markdown}</pre>
      )}
    </Dialog>
  );
}
