import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Badge, Button, Input, Text } from "@glaze/core/components";
import { ArrowRightIcon } from "lucide-react";
import {
  jobBoardApi,
  type BulletChange,
  type BulletWork,
  type JobPosting,
} from "../lib/job-board-api";
import { cleanImportError } from "../lib/course-lesson-import";
import { useApplicationMutation } from "../lib/use-job-application";
import { useJobPosting } from "../lib/use-job-board";
import { Answer, Choice, Failure, Said, Working } from "./guided-steps";
import { JobPage } from "./job-page";

/** Improves the CV's bullets for one job, one at a time, from what the user confirms. */
export function JobBulletsPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const plan = useApplicationMutation(jobBoardApi.planBullets, null);
  const { mutate: pickBullets } = plan;
  const application = job?.application;
  const report = application?.report;
  const ready = Boolean(report && application?.bulletsFor === report.createdAt);
  const shouldPick = Boolean(report && !ready);

  // Asking twice is harmless: the backend runs one at a time and keeps what it has.
  React.useEffect(() => {
    if (shouldPick) pickBullets(jobId);
  }, [shouldPick, jobId, pickBullets]);

  return (
    <JobPage job={job} here="resume" title={job ? `Improve your bullets · ${job.title}` : "Improve your bullets"}>
      {!job ? null : !report ? (
        <Text color="secondary">Build your report first to see which bullets to improve.</Text>
      ) : ready ? (
        <Bullets key={application?.bulletsFor} job={job} bullets={application?.bullets ?? []} />
      ) : plan.isError ? (
        <Failure
          message={cleanImportError(plan.error, "Failed to choose bullets")}
          onRetry={() => pickBullets(jobId)}
        />
      ) : (
        <Working>Going through your CV for the bullets that matter here…</Working>
      )}
    </JobPage>
  );
}

function Bullets({ job, bullets }: { job: JobPosting; bullets: BulletWork[] }) {
  const navigate = useNavigate();
  const [at, setAt] = React.useState(() => {
    const next = bullets.findIndex((b) => b.status === "todo");
    return next === -1 ? bullets.length : next;
  });
  const bullet = bullets[at];
  const roles = [...new Set(bullets.map((b) => b.group))];
  const goToQuestions = () =>
    void navigate({ to: "/job/$jobId/apply/questions", params: { jobId: job.id } });

  if (!bullet) {
    const accepted = bullets.filter((b) => b.status === "accepted");
    return (
      <>
        <div className="flex flex-col gap-1">
          <Text as="h1" variant="heading1">
            {bullets.length === 0
              ? "No bullets to improve"
              : `${accepted.length} ${accepted.length === 1 ? "bullet" : "bullets"} ready`}
          </Text>
          <Text color="secondary">
            {bullets.length === 0
              ? "We couldn't match any bullet in your CV to this job. You can still answer a few questions and get a tailored resume."
              : "They'll go into your resume for this job. Next, a few questions about anything they don't cover."}
          </Text>
        </div>
        {accepted.length > 0 && (
          <BulletList bullets={accepted} />
        )}
        <div className="flex gap-2">
          {bullets.length > 0 && (
            <Button variant="filled" size="large" onClick={() => setAt(0)}>
              Go through them again
            </Button>
          )}
          <Button variant="accent" size="large" onClick={goToQuestions}>
            Fill the remaining gaps
          </Button>
        </div>
      </>
    );
  }

  const inRole = bullets.filter((b) => b.group === bullet.group);
  const previousRole = inRole[0] === bullet ? bullets[at - 1]?.group : undefined;
  const finished = bullets.filter((b) => b.group === previousRole && b.status === "accepted");
  return (
    <>
      {roles.length > 1 && (
        <ol className="flex flex-wrap items-center gap-2">
          {roles.map((role, i) => (
            <li
              key={role}
              aria-current={role === bullet.group ? "step" : undefined}
              className="flex items-center gap-2"
            >
              {i > 0 && <ArrowRightIcon aria-hidden className="size-3.5 text-tertiary" />}
              <Badge color={role === bullet.group ? "green" : "secondary"}>{role}</Badge>
            </li>
          ))}
        </ol>
      )}
      {previousRole && (
        <div className="flex flex-col gap-2">
          <Text>
            <Text variant="strong">{previousRole} is done.</Text>{" "}
            {finished.length === 0
              ? "You didn't change any of its bullets."
              : `Here ${finished.length === 1 ? "is its bullet" : `are its ${finished.length} bullets`}:`}
          </Text>
          <BulletList bullets={finished} />
          <Text>Next: {bullet.group}.</Text>
        </div>
      )}
      <BulletSteps
        // Each bullet, and each fresh start on one, begins with clean inputs.
        key={`${bullet.id}:${bullet.original}`}
        jobId={job.id}
        bullet={bullet}
        title={
          inRole[0] === bullet
            ? `${bullet.group} · bullet 1 of ${inRole.length}`
            : `Next: bullet ${inRole.indexOf(bullet) + 1} of ${inRole.length} at ${bullet.group}`
        }
        takenElsewhere={bullets.filter((b) => b !== bullet).map((b) => b.original)}
        onNext={() => setAt(at + 1)}
      />
      <div className="flex items-center gap-2 border-t border-separator pt-4">
        {at > 0 && (
          <Button variant="transparent" onClick={() => setAt(at - 1)}>
            Previous bullet
          </Button>
        )}
        <Button variant="transparent" onClick={() => setAt(bullets.length)}>
          Finish here
        </Button>
      </div>
    </>
  );
}

function BulletList({ bullets }: { bullets: BulletWork[] }) {
  return (
    <ul className="list-disc pl-5 flex flex-col gap-2 marker:text-secondary">
      {bullets.map((b) => (
        <li key={b.id}>
          <Text className="select-text">{b.rewrite}</Text>
        </li>
      ))}
    </ul>
  );
}

function BulletSteps({
  jobId,
  bullet,
  title,
  takenElsewhere,
  onNext,
}: {
  jobId: string;
  bullet: BulletWork;
  title: string;
  takenElsewhere: string[];
  onNext: () => void;
}) {
  const [panel, setPanel] = React.useState<"matches" | "new" | "fix" | "ownMetric" | "edit" | null>(
    null,
  );
  const [text, setText] = React.useState("");
  const update = useApplicationMutation(
    (change: BulletChange) => jobBoardApi.updateBullet(jobId, bullet.id, change),
    "Failed to save",
  );
  const swap = useApplicationMutation(
    (chosen: string) => jobBoardApi.swapBullet(jobId, bullet.id, chosen),
    "Failed to switch bullets",
  );
  const story = useApplicationMutation(
    (written: string) => jobBoardApi.bulletStory(jobId, bullet.id, written),
    null,
  );
  const rewrite = useApplicationMutation(
    (measure: string) => jobBoardApi.rewriteBullet(jobId, bullet.id, measure),
    null,
  );
  const busy = update.isPending || swap.isPending || story.isPending || rewrite.isPending;

  function open(next: typeof panel, initial = "") {
    setText(initial);
    setPanel(next);
  }
  function save(change: BulletChange, then?: () => void) {
    update.mutate(change, {
      onSuccess: () => {
        open(null);
        then?.();
      },
    });
  }

  const options = bullet.metrics.filter((m) => !bullet.results.some((r) => r.label === m.label));
  const told = bullet.story.map((part) => part.text).join("");
  const alternatives = bullet.alternatives.filter((a) => !takenElsewhere.includes(a.text));
  const started = bullet.story.length > 0;
  // Already gave a result in the CV, so it was rewritten without asking anything.
  const direct = !started && Boolean(bullet.rewrite);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Text as="h1" variant="large-strong">
          {title}
        </Text>
        {bullet.requirements.length > 0 && (
          <Text>
            This bullet can show {bullet.requirements.map((name) => `“${name}”`).join(", ")}:
          </Text>
        )}
        {/* A bullet with its rewrite ready shows the original in the comparison below. */}
        {!direct && (
          <blockquote className="border-l-2 border-separator bg-well px-4 py-3">
            <Text className="select-text">{bullet.original || "A new bullet"}</Text>
            {bullet.original && bullet.role !== bullet.group && (
              <Text as="p" variant="small" color="secondary">
                From {bullet.role}
              </Text>
            )}
          </blockquote>
        )}
      </div>

      {!started && !direct && !story.isPending && !story.isError && panel === null && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="accent"
            size="large"
            disabled={busy}
            onClick={() => (bullet.original ? story.mutate("") : open("new"))}
          >
            {bullet.original ? "Use this one" : "Tell us about it"}
          </Button>
          <Button variant="filled" size="large" disabled={busy} onClick={() => open("matches")}>
            See other matches
          </Button>
          <Button
            variant="transparent"
            size="large"
            disabled={busy}
            onClick={() => save({ status: "skipped" }, onNext)}
          >
            Skip this bullet
          </Button>
        </div>
      )}

      {panel === "matches" && (
        <div className="flex flex-col gap-2">
          <Text>Other bullets that can show the same:</Text>
          {alternatives.map((a) => (
            <Choice
              key={a.text}
              title={a.text}
              detail={`${a.role}. ${a.note}`}
              disabled={busy}
              onClick={() => swap.mutate(a.text)}
            />
          ))}
          <Choice
            title="Write a new bullet"
            detail="Tell us about work that isn't in your CV yet."
            disabled={busy}
            onClick={() => open("new")}
          />
          <Button variant="transparent" className="self-start" onClick={() => open(null)}>
            Keep this one
          </Button>
        </div>
      )}

      {panel === "new" && (
        <Answer
          label="What did you do?"
          hint="A sentence or two in your own words."
          value={text}
          onChange={setText}
          action="Continue"
          disabled={busy}
          onSubmit={() => {
            story.mutate(text);
            setPanel(null);
          }}
          onCancel={() => open(null)}
        />
      )}

      {(started || story.isPending || story.isError) && panel !== "new" && (
        <Said>{bullet.original ? "Use this one" : "Write a new bullet"}</Said>
      )}
      {story.isPending && <Working>Working out what happened…</Working>}
      {story.isError && !story.isPending && panel === null && (
        <Failure
          message={cleanImportError(story.error, "Failed to work on this bullet")}
          onRetry={() => story.mutate(story.variables ?? "")}
        />
      )}

      {started && !story.isPending && (
        <div className="flex flex-col gap-3">
          {!bullet.confirmed && (
            <Text>Here&apos;s what we think happened. We guessed the underlined parts.</Text>
          )}
          <div className="flex flex-col gap-1">
            <Text variant="strong">What happened</Text>
            <Text className="select-text">
              {bullet.confirmed ||
                bullet.story.map((part, i) => {
                  const Part = part.guessed ? "u" : "span";
                  return (
                    <Part
                      key={i}
                      className={`${part.guessed ? "underline underline-offset-2" : ""} ${part.keyTerm ? "font-semibold" : ""}`}
                    >
                      {part.text}
                    </Part>
                  );
                })}
            </Text>
          </div>
          {!bullet.confirmed &&
            (panel === "fix" ? (
              <Answer
                label="What really happened?"
                value={text}
                onChange={setText}
                action="Save"
                disabled={busy}
                onSubmit={() => save({ confirmed: text })}
                onCancel={() => open(null)}
              />
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="accent"
                  size="large"
                  disabled={busy}
                  onClick={() => save({ confirmed: told })}
                >
                  That&apos;s right
                </Button>
                <Button
                  variant="filled"
                  size="large"
                  disabled={busy}
                  onClick={() => open("fix", told)}
                >
                  Fix something
                </Button>
              </div>
            ))}
        </div>
      )}

      {bullet.confirmed && (
        <>
          <Said>{bullet.confirmed === told.trim() ? "That's right" : "I fixed it"}</Said>
          {bullet.results.map((r, i) => (
            <React.Fragment key={i}>
              <Text>{r.question}</Text>
              <Said>{r.answer}</Said>
            </React.Fragment>
          ))}
          <div className="flex flex-col gap-2">
            <Text>How would you know this worked?{bullet.metric ? "" : " Pick one, or tell us your own."}</Text>
            {!bullet.metric && (
              <>
                {options.map((m) => (
                  <Choice
                    key={m.label}
                    title={m.label}
                    detail={m.detail}
                    disabled={busy}
                    onClick={() => save({ metric: { label: m.label, question: m.question } })}
                  />
                ))}
                {panel === "ownMetric" ? (
                  <Answer
                    label="What changed because of this work?"
                    value={text}
                    onChange={setText}
                    action="Continue"
                    disabled={busy}
                    onSubmit={() =>
                      save({
                        metric: {
                          label: text,
                          question: "Roughly how much, or how many? An estimate is fine.",
                        },
                      })
                    }
                    onCancel={() => open(null)}
                  />
                ) : (
                  <div className="flex gap-2">
                    <Button variant="filled" disabled={busy} onClick={() => open("ownMetric")}>
                      Something else
                    </Button>
                    <Button
                      variant="transparent"
                      disabled={busy}
                      onClick={() =>
                        save({
                          metric: {
                            label: "",
                            question:
                              bullet.scaleQuestion ||
                              "Roughly how big was this work? An estimate is fine.",
                          },
                        })
                      }
                    >
                      I don&apos;t have a number
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}

      {bullet.metric && (
        <>
          <Said>{bullet.metric.label || "I don't have a number"}</Said>
          {bullet.rewrite || rewrite.isPending || rewrite.isError ? (
            <>
              <Text>{bullet.metric.question}</Text>
              <Said>{(rewrite.variables ?? bullet.measure) || "Skip"}</Said>
            </>
          ) : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) rewrite.mutate(text);
              }}
            >
              <label className="flex flex-col gap-2">
                <Text>{bullet.metric.question}</Text>
                <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} />
              </label>
              <div className="flex gap-2">
                <Button type="submit" variant="accent" disabled={!text.trim() || busy}>
                  Continue
                </Button>
                <Button
                  type="button"
                  variant="transparent"
                  disabled={busy}
                  onClick={() => rewrite.mutate("")}
                >
                  Skip
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      {rewrite.isPending && <Working>Rewriting the bullet…</Working>}
      {rewrite.isError && !rewrite.isPending && (
        <Failure
          message={cleanImportError(rewrite.error, "Failed to rewrite this bullet")}
          onRetry={() => rewrite.mutate(rewrite.variables ?? "")}
        />
      )}

      {bullet.rewrite && !rewrite.isPending && (
        <div className="flex flex-col gap-3">
          {bullet.repeated.length > 0 && (
            <Text>
              Another bullet already shows {bullet.repeated.map((f) => `“${f}”`).join(", ")}, so we
              left it out here.
            </Text>
          )}
          {bullet.original && (
            <Text color="tertiary" className="line-through">
              <span className="sr-only">Before: </span>
              {bullet.original}
            </Text>
          )}
          {panel === "edit" ? (
            <Answer
              label="Edit the bullet"
              value={text}
              onChange={setText}
              action="Save"
              disabled={busy}
              onSubmit={() => save({ rewrite: text })}
              onCancel={() => open(null)}
            />
          ) : (
            <>
              <Text variant="strong" className="select-text">
                {bullet.rewrite}
              </Text>
              {bullet.needsNumber && (
                <Text color="secondary">A number would make this stronger.</Text>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="accent"
                  size="large"
                  disabled={busy}
                  onClick={() => save({ status: "accepted" }, onNext)}
                >
                  Use this
                </Button>
                <Button
                  variant="filled"
                  size="large"
                  disabled={busy}
                  onClick={() => open("edit", bullet.rewrite)}
                >
                  Edit
                </Button>
                {bullet.confirmed && (
                  <Button
                    variant="transparent"
                    size="large"
                    disabled={busy}
                    onClick={() => {
                      rewrite.reset();
                      save({ anotherResult: true });
                    }}
                  >
                    Add another result
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {(started || direct) && !busy && panel !== "edit" && (
        <div className="flex gap-2">
          <Button
            variant="transparent"
            size="small"
            onClick={() => {
              rewrite.reset();
              save({ restart: true });
            }}
          >
            {direct ? "Add more to it" : "Start this bullet over"}
          </Button>
          <Button
            variant="transparent"
            size="small"
            onClick={() => save({ status: "skipped" }, onNext)}
          >
            Skip this bullet
          </Button>
        </div>
      )}
    </div>
  );
}
