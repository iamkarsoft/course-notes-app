import React from "react";
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Text,
  toast,
} from "@glaze/core/components";

import { cvStoreApi, type CvInfo } from "../lib/cv-store-api";

/** Shows the stored CV's text (what the AI reads), and opens the uploaded file when it was kept. */
export function CvPreviewButton({ cv, disabled }: { cv: CvInfo; disabled?: boolean }) {
  const [open, setOpen] = React.useState(false);

  async function handleOpenOriginal() {
    try {
      await cvStoreApi.openOriginal();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't open the CV file";
      toast.error(message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/i, ""));
    }
  }

  return (
    <>
      <Button variant="muted" size="small" disabled={disabled} onClick={() => setOpen(true)}>
        Preview
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle variant="large-strong">{cv.fileName ?? "My CV"}</DialogTitle>
            <DialogDescription>
              The text the AI reads from your CV, without its original layout.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-3">
              <div className="rounded-control bg-well p-4">
                <Text variant="small" className="block whitespace-pre-wrap select-text">
                  {cv.content}
                </Text>
              </div>
              {!cv.hasOriginal && cv.fileName && (
                <Text variant="small" color="tertiary">
                  The original file wasn&apos;t kept. Upload it again with Replace to open it from
                  here.
                </Text>
              )}
            </div>
          </DialogBody>
          <DialogFooter>
            {cv.hasOriginal && (
              <Button variant="filled" onClick={() => void handleOpenOriginal()}>
                Open Original
              </Button>
            )}
            <DialogClose asChild>
              <Button variant="accent">Done</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
