import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  FieldSet,
  Field,
  Input,
  Checkbox,
  Label,
  Callout,
  Text,
  Button,
  toast,
} from "@glaze/core/components";
import { AlertCircleIcon, CheckCircle2Icon, CircleIcon, Loader2Icon } from "lucide-react";
import { coursesApi } from "../lib/courses-api";
import { queryKeys, useTopic } from "../lib/use-courses";
import { aiImportApi, type CourseListing } from "../lib/ai-import-api";
import { addPlanToCourse, cleanImportError as cleanError } from "../lib/course-lesson-import";
import { siteSessionApi } from "../lib/site-session-api";
import { BackgroundHint, useBackgroundTask } from "../lib/background-dialogs";

interface ImportCoursesDialogProps {
  topicId: string;
  /** False while minimized; the background host keeps it mounted so its work keeps running. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Phase = "input" | "finding" | "review" | "importing" | "done";

interface Progress {
  status: "waiting" | "working" | "done" | "failed";
  detail?: string;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Imports several courses at once from a page that lists them (e.g. a site's catalog filtered by
 * topic): finds each course and its link, then adds them one by one as courses on this topic,
 * optionally reading each course's page to add its lessons too.
 */
export function ImportCoursesDialog({ topicId, open, onOpenChange }: ImportCoursesDialogProps) {
  const task = useBackgroundTask();
  const onMinimize = task.minimize;
  const onClose = () => {
    task.close();
    onOpenChange(false);
  };
  const qc = useQueryClient();
  const { data: topicTree } = useTopic(topicId);
  const [phase, setPhase] = React.useState<Phase>("input");
  const [url, setUrl] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [listing, setListing] = React.useState<CourseListing | null>(null);
  const [picked, setPicked] = React.useState<Set<string>>(() => new Set());
  const [importLessons, setImportLessons] = React.useState(true);
  const [progress, setProgress] = React.useState<Record<string, Progress>>({});
  const [signingIn, setSigningIn] = React.useState(false);
  const stopRef = React.useRef(false);
  const linkLooksValid = /^https?:\/\/\S+\.\S+/i.test(url.trim());

  // Opens the site so the user can sign in; imports then read its pages as the signed-in user.
  async function handleSignIn() {
    setSigningIn(true);
    try {
      await siteSessionApi.signIn(url.trim());
      toast.success("Done. Imports from this site now use your sign-in.");
    } catch (err) {
      toast.error(cleanError(err, "Couldn't open the site"));
    } finally {
      setSigningIn(false);
    }
  }

  const existing = React.useMemo(() => {
    const courses = topicTree?.courses ?? [];
    return {
      urls: new Set(courses.filter((c) => c.url).map((c) => normalizeUrl(c.url))),
      names: new Set(courses.map((c) => c.name.trim().toLowerCase())),
    };
  }, [topicTree]);

  function isAlreadyAdded(course: { name: string; url: string }): boolean {
    return (
      existing.urls.has(normalizeUrl(course.url)) ||
      existing.names.has(course.name.trim().toLowerCase())
    );
  }

  const running = phase === "finding" || phase === "importing";

  // Closing while work is running just minimizes it (the host sees the tracked work); otherwise it ends.
  function handleOpenChange(next: boolean) {
    onOpenChange(next);
  }

  const progressValues = Object.values(progress);
  const finishedCount = progressValues.filter(
    (p) => p.status === "done" || p.status === "failed",
  ).length;
  React.useEffect(() => {
    task.setStatus(
      phase === "finding"
        ? "Finding courses…"
        : phase === "importing"
          ? `${finishedCount} of ${progressValues.length}`
          : "",
    );
    // Only re-report when the numbers change.
  }, [phase, finishedCount, progressValues.length]);

  function handleFind() {
    return task.track(runFind);
  }

  async function runFind() {
    setPhase("finding");
    setError(null);
    try {
      const found = await aiImportApi.findCourses(url.trim());
      setListing(found);
      setPicked(new Set(found.courses.filter((c) => !isAlreadyAdded(c)).map((c) => c.url)));
      setPhase("review");
    } catch (err) {
      setError(cleanError(err, "Couldn't read that page."));
      setPhase("input");
    }
  }

  function togglePicked(courseUrl: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(courseUrl)) next.delete(courseUrl);
      else next.add(courseUrl);
      return next;
    });
  }

  function handleImport() {
    return task.track(runImport);
  }

  async function runImport() {
    if (!listing) return;
    const chosen = listing.courses.filter((c) => picked.has(c.url));
    if (chosen.length === 0) return;
    stopRef.current = false;
    setProgress(Object.fromEntries(chosen.map((c) => [c.url, { status: "waiting" }])));
    setPhase("importing");

    let addedCourses = 0;
    for (const course of chosen) {
      if (stopRef.current) break;
      setProgress((prev) => ({ ...prev, [course.url]: { status: "working" } }));
      try {
        const created = await coursesApi.createCourse({
          topicId,
          name: course.name,
          url: course.url,
          provider: listing.provider,
          notes: "",
        });
        addedCourses += 1;
        let detail = "Added";
        if (importLessons) {
          try {
            const plan = await aiImportApi.extract("url", course.url);
            const lessons = await addPlanToCourse(topicId, created.id, plan);
            detail = `${lessons} lesson${lessons === 1 ? "" : "s"}`;
          } catch (err) {
            detail = `Added without lessons: ${cleanError(err, "couldn't read the course page")}`;
          }
        }
        setProgress((prev) => ({ ...prev, [course.url]: { status: "done", detail } }));
      } catch (err) {
        setProgress((prev) => ({
          ...prev,
          [course.url]: { status: "failed", detail: cleanError(err, "Couldn't add this course") },
        }));
      }
      void qc.invalidateQueries({ queryKey: queryKeys.topic(topicId) });
    }

    void qc.invalidateQueries({ queryKey: queryKeys.topics() });
    setPhase("done");
    if (stopRef.current) {
      toast.message(`Stopped after adding ${addedCourses} of ${chosen.length} courses`);
    } else if (addedCourses === chosen.length) {
      toast.success(`Added ${addedCourses} course${addedCourses === 1 ? "" : "s"}`);
    } else {
      toast.error(`Added ${addedCourses} of ${chosen.length} courses`);
    }
  }

  const courses = listing?.courses ?? [];
  const pickedCount = courses.filter((c) => picked.has(c.url)).length;
  const allPicked = courses.length > 0 && pickedCount === courses.length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="large">
        <DialogHeader>
          <DialogTitle variant="large-strong">Import Courses from a Page</DialogTitle>
          <DialogDescription>
            Paste a page that lists courses, such as a catalog filtered by topic. Each course on it
            is added to this topic one by one.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <BackgroundHint busy={running} />
          {(phase === "input" || phase === "finding") && (
            <FieldSet>
              <Field
                label="Page link"
                orientation="vertical"
                description="Only courses shown on the page itself are found. Load more pages separately."
              >
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://laracasts.com/series?topics[0]=vue"
                  disabled={phase === "finding"}
                  autoFocus
                />
              </Field>
              <div className="flex items-center justify-between gap-3">
                <Text variant="small" color="tertiary">
                  Need an account to see the courses or their lessons? Sign in first.
                </Text>
                <Button
                  variant="filled"
                  size="small"
                  disabled={!linkLooksValid || signingIn || phase === "finding"}
                  onClick={() => void handleSignIn()}
                >
                  {signingIn ? "Waiting for Sign-in Window…" : "Sign In to Site"}
                </Button>
              </div>
              {error && <Callout color="red">{error}</Callout>}
              {phase === "finding" && (
                <div className="flex items-center gap-2">
                  <Loader2Icon className="size-4 text-secondary animate-spin" />
                  <Text variant="small" color="secondary">
                    Reading the page and finding courses…
                  </Text>
                </div>
              )}
            </FieldSet>
          )}

          {phase === "review" && listing && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <Text variant="small" color="secondary">
                  Found {courses.length} course{courses.length === 1 ? "" : "s"}
                  {listing.provider ? ` on ${listing.provider}` : ""}. Uncheck any you don't want.
                </Text>
                <Button
                  variant="transparent"
                  size="small"
                  onClick={() =>
                    setPicked(allPicked ? new Set() : new Set(courses.map((c) => c.url)))
                  }
                >
                  {allPicked ? "Deselect All" : "Select All"}
                </Button>
              </div>
              <div className="flex flex-col gap-0.5">
                {courses.map((course) => (
                  <label
                    key={course.url}
                    className="flex items-start gap-2.5 rounded-control px-2 py-1.5 hover:bg-control-subtle cursor-pointer"
                  >
                    <div className="pt-0.5">
                      <Checkbox
                        checked={picked.has(course.url)}
                        onCheckedChange={() => togglePicked(course.url)}
                        aria-label={`Include ${course.name}`}
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <Text variant="small-strong" truncate>
                        {course.name}
                        {isAlreadyAdded(course) ? " (already added)" : ""}
                      </Text>
                      <Text variant="small" color="tertiary" truncate>
                        {course.url}
                      </Text>
                    </div>
                  </label>
                ))}
              </div>
              <Label>
                <Checkbox
                  checked={importLessons}
                  onCheckedChange={(checked) => setImportLessons(checked === true)}
                />
                Also add each course's lessons (reads every course page, so it takes longer)
              </Label>
            </div>
          )}

          {(phase === "importing" || phase === "done") && listing && (
            <div className="flex flex-col gap-0.5">
              {courses
                .filter((c) => progress[c.url])
                .map((course) => {
                  const p = progress[course.url];
                  return (
                    <div key={course.url} className="flex items-start gap-2.5 px-2 py-1.5">
                      <div className="pt-0.5">
                        {p.status === "working" ? (
                          <Loader2Icon className="size-4 text-secondary animate-spin" />
                        ) : p.status === "done" ? (
                          <CheckCircle2Icon className="size-4 text-support-green" />
                        ) : p.status === "failed" ? (
                          <AlertCircleIcon className="size-4 text-support-red" />
                        ) : (
                          <CircleIcon className="size-4 text-tertiary" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <Text variant="small-strong" truncate>
                          {course.name}
                        </Text>
                        <Text variant="small" color="tertiary" className="line-clamp-2">
                          {p.status === "working"
                            ? importLessons
                              ? "Adding the course and its lessons…"
                              : "Adding…"
                            : p.status === "waiting"
                              ? "Waiting"
                              : p.detail}
                        </Text>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </DialogBody>
        <DialogFooter className={phase === "review" ? "justify-between" : undefined}>
          {phase === "review" && (
            <Button variant="filled" onClick={() => setPhase("input")}>
              Back
            </Button>
          )}
          <div className="flex flex-row gap-2">
            {running && (
              <Button variant="filled" onClick={onMinimize}>
                Minimize
              </Button>
            )}
            {phase === "importing" && (
              <Button
                variant="filled"
                onClick={() => {
                  // Finishes the current course, then stops.
                  stopRef.current = true;
                  toast.message("Stopping after the current course…");
                }}
              >
                Stop
              </Button>
            )}
            {(phase === "input" || phase === "review" || phase === "finding") && (
              <Button variant="filled" onClick={onClose}>
                Cancel
              </Button>
            )}
            {(phase === "input" || phase === "finding") && (
              <Button
                variant="accent"
                disabled={!url.trim() || phase === "finding"}
                onClick={() => void handleFind()}
              >
                {phase === "finding" ? "Finding…" : "Find Courses"}
              </Button>
            )}
            {phase === "review" && (
              <Button
                variant="accent"
                disabled={pickedCount === 0}
                onClick={() => void handleImport()}
              >
                {pickedCount > 0
                  ? `Add ${pickedCount} Course${pickedCount === 1 ? "" : "s"}`
                  : "Add Courses"}
              </Button>
            )}
            {phase === "importing" && (
              <Button variant="accent" disabled>
                Adding…
              </Button>
            )}
            {phase === "done" && (
              <Button variant="accent" onClick={onClose}>
                Done
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
