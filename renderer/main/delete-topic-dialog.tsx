import { AlertDialog } from "@glaze/core/components";
import { useDeleteTopic } from "../lib/use-courses";
import type { Topic } from "../lib/courses-api";
import { useNavigate } from "@tanstack/react-router";

interface DeleteTopicDialogProps {
  topic: Topic;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteTopicDialog({ topic, open, onOpenChange }: DeleteTopicDialogProps) {
  const deleteTopic = useDeleteTopic();
  const navigate = useNavigate();

  async function handleConfirm() {
    await deleteTopic.mutateAsync(topic.id);
    onOpenChange(false);
    void navigate({ to: "/" });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${topic.name}"?`}
      description="This will permanently delete the topic and all its chapters and lessons. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
