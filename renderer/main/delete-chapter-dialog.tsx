import { AlertDialog } from "@glaze/core/components";
import { useDeleteChapter } from "../lib/use-courses";
import type { Chapter } from "../lib/courses-api";

interface DeleteChapterDialogProps {
  chapter: Chapter;
  topicId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteChapterDialog({ chapter, topicId, open, onOpenChange }: DeleteChapterDialogProps) {
  const deleteChapter = useDeleteChapter(topicId);

  async function handleConfirm() {
    await deleteChapter.mutateAsync(chapter.id);
    onOpenChange(false);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${chapter.name}"?`}
      description="This will permanently delete the chapter and all its lessons. This action cannot be undone."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
