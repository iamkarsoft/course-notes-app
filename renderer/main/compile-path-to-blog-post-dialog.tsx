import React from "react";
import { Dialog, FieldSet, Field, Select, SelectTrigger, SelectValue, SelectContent, SelectItem, Text, toast } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useTopics, useCreateBlogPost } from "../lib/use-courses";
import { aiImportApi, type PathSource } from "../lib/ai-import-api";
import type { PathTree } from "../lib/paths-api";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface CompilePathToBlogPostDialogProps {
  pathTree: PathTree;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Builds the plain-data PathSource sent to the backend from the path tree. */
function toPathSource(tree: PathTree): PathSource {
  const stepToSource = (step: PathTree["steps"][number]) => ({
    name: step.name,
    url: step.url,
    notes: step.notes,
  });
  return {
    name: tree.path.name,
    description: tree.path.description,
    sourceUrl: tree.path.sourceUrl,
    sections: tree.sections.map((section) => ({
      name: section.name,
      steps: tree.steps.filter((s) => s.sectionId === section.id).map(stepToSource),
    })),
    looseSteps: tree.steps.filter((s) => s.sectionId === null && s.parentStepId === null).map(stepToSource),
  };
}

export function CompilePathToBlogPostDialog({ pathTree, open, onOpenChange }: CompilePathToBlogPostDialogProps) {
  const { data: topics } = useTopics();
  const [topicId, setTopicId] = React.useState("");
  const [compiling, setCompiling] = React.useState(false);
  const createBlogPost = useCreateBlogPost();
  const navigate = useNavigate();
  const task = useBackgroundTask();

  async function handleConfirm() {
    if (!topicId) {
      toast.error("Choose a topic to file this post under");
      return;
    }
    setCompiling(true);
    try {
      const post = await task.track(async () => {
        const { title, content } = await aiImportApi.compilePathToBlogPost(toPathSource(pathTree));
        return createBlogPost.mutateAsync({
          topicId,
          title,
          content,
          categories: "",
          protected: false,
        });
      });
      const goToPost = () =>
        void navigate({
          to: "/topic/$topicId/blogpost/$postId",
          params: { topicId, postId: post.id },
        });
      // Don't pull the user away from what they're doing if they minimized it meanwhile.
      if (open) goToPost();
      else toast.success(`"${post.title}" is ready`, { action: { label: "Open", onClick: goToPost } });
      task.close();
      onOpenChange(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to compile blog post";
      toast.error(msg);
    } finally {
      setCompiling(false);
    }
  }

  const canConfirm = Boolean(topicId) && !compiling && !createBlogPost.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Compile to Blog Post"
      description="Uses AI to weave this path's notes into a single blog post, filed under one of your topics."
      confirmLabel={compiling ? "Compiling…" : "Compile"}
      confirmVariant="accent"
      confirmDisabled={!canConfirm}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldSet>
        <Field label="Topic" orientation="vertical" description="The blog post is filed under this topic.">
          <Select value={topicId} onValueChange={setTopicId} disabled={compiling}>
            <SelectTrigger>
              <SelectValue placeholder={topics?.length ? "Choose a topic…" : "No topics yet"} />
            </SelectTrigger>
            <SelectContent>
              {topics?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {compiling && (
          <Text variant="small" color="secondary">
            Reading every section and step's notes, then writing the post…
          </Text>
        )}
        <BackgroundHint busy={compiling} />
      </FieldSet>
    </Dialog>
  );
}
