import { AlertDialog } from "@glaze/core/components";
import { useNavigate } from "@tanstack/react-router";
import { useDeleteJobPosting } from "../lib/use-job-board";
import type { JobPosting } from "../lib/job-board-api";

interface DeleteJobPostingDialogProps {
  job: JobPosting;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteJobPostingDialog({ job, open, onOpenChange }: DeleteJobPostingDialogProps) {
  const deleteJobPosting = useDeleteJobPosting();
  const navigate = useNavigate();

  async function handleConfirm() {
    await deleteJobPosting.mutateAsync(job.id);
    onOpenChange(false);
    void navigate({ to: "/" });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${job.title}"?`}
      description="This removes the job posting from the Job Board. Any learning path it generated is kept."
      confirmLabel="Delete"
      confirmVariant="destructive"
      onConfirm={handleConfirm}
    />
  );
}
