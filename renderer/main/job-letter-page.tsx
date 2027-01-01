import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, Callout, Input, Text, Textarea, toast } from "@glaze/core/components";
import {
  jobBoardApi,
  type JobPosting,
  type LetterChange,
  type LetterWork,
} from "../lib/job-board-api";
import { findCompanyWebsite } from "../lib/company-website";
import { cleanImportError } from "../lib/course-lesson-import";
import { useApplicationMutation } from "../lib/use-job-application";
import { useJobPosting } from "../lib/use-job-board";
import { Answer, Choice, Failure, Said, Working } from "./guided-steps";
import { JobPage } from "./job-page";

/** Works out a cover letter with the user, one question at a time, then writes it. */
export function JobLetterPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const letter = job?.application?.letter;
  return (
    <JobPage job={job} here="cover_letter" title={job ? `Cover letter · ${job.title}` : "Cover letter"}>
      {!job ? null : !job.application ? (
        <Text color="secondary">Start the application first.</Text>
      ) : letter ? (
        <Letter key={letter.createdAt} job={job} letter={letter} />
      ) : (
        <Start job={job} />
      )}
    </JobPage>
  );
}

function useResearch(job: JobPosting) {
  return useApplicationMutation(
    (website: string) => jobBoardApi.researchLetter(job.id, website),
    null,
  );
}

function Start({ job }: { job: JobPosting }) {
  const research = useResearch(job);
  const company = job.company || "the company";
  return (
    <>
      <div className="flex flex-col gap-1">
        <Text as="h1" variant="heading1">
          Write your cover letter
        </Text>
        <Text color="secondary">
          We&apos;ll look at what {company} is about, ask why you want to work there, choose your
          best proof, and only then write the letter.
        </Text>
      </div>
      {research.isPending ? (
        <Working>
          {research.variables
            ? "Reading their site and matching it with your experience…"
            : "Matching the posting with your experience…"}
        </Working>
      ) : (
        <WebsiteForm job={job} onSubmit={(website) => research.mutate(website)} />
      )}
      {research.isError && (
        <Failure
          message={cleanImportError(research.error, "Failed to start the letter")}
          onRetry={() => research.mutate(research.variables ?? "")}
        />
      )}
    </>
  );
}

function WebsiteForm({
  job,
  onSubmit,
}: {
  job: JobPosting;
  onSubmit: (website: string) => void;
}) {
  const [website, setWebsite] = React.useState(() =>
    findCompanyWebsite(job.company, `${job.postingText}\n${job.howToApply}`),
  );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (website.trim()) onSubmit(website);
      }}
    >
      <label className="flex flex-col gap-1.5">
        <Text variant="strong">What&apos;s their website?</Text>
        <Text variant="small" color="secondary">
          We&apos;ll read this page and up to three others on the site, such as About and Careers.
        </Text>
        <Input
          value={website}
          placeholder="company.com"
          onChange={(e) => setWebsite(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" variant="accent" size="large" disabled={!website.trim()}>
          Read their site
        </Button>
        <Button type="button" variant="transparent" size="large" onClick={() => onSubmit("")}>
          Use only the posting
        </Button>
      </div>
    </form>
  );
}

const LEVEL_TITLES: Record<LetterWork["level"], string> = {
  below: "Now the step down.",
  same: "Now what you want here.",
  above: "Now the step up.",
};

function Letter({ job, letter }: { job: JobPosting; letter: LetterWork }) {
  const navigate = useNavigate();
  const update = useApplicationMutation(
    (change: LetterChange) => jobBoardApi.updateLetter(job.id, change),
    "Failed to save",
  );
  const openings = useApplicationMutation(() => jobBoardApi.suggestOpenings(job.id), null);
  const write = useApplicationMutation(
    (input: { opening: string; planNote: string }) =>
      jobBoardApi.writeLetter(job.id, input.opening, input.planNote),
    null,
  );
  const busy = update.isPending || openings.isPending || write.isPending;
  const connected = letter.connection !== null;
  const reasoned = connected && letter.reason !== null;
  const proven = reasoned && letter.snippetsAgreed;

  function writeLetter(input: { opening: string; planNote: string }) {
    write.mutate(input, {
      // Replaces this page, so Back from the draft doesn't return to a finished conversation.
      onSuccess: () =>
        void navigate({
          to: "/job/$jobId/drafts",
          params: { jobId: job.id },
          search: { tab: "coverLetter" },
          replace: true,
        }),
    });
  }

  const reopen = (step: NonNullable<LetterChange["reopen"]>) => (
    <Button
      variant="transparent"
      size="small"
      className="self-end"
      disabled={busy}
      onClick={() => update.mutate({ reopen: step })}
    >
      Change
    </Button>
  );

  return (
    <>
      <Company job={job} letter={letter} />

      {connected ? (
        <div className="flex flex-col gap-2">
          <Text variant="strong">Your connection to {job.company || "them"}</Text>
          <Said>{letter.connection || "No particular connection"}</Said>
          {reopen("connection")}
        </div>
      ) : (
        <Connection
          job={job}
          letter={letter}
          saving={update.isPending}
          onSettle={(connection) => update.mutate({ connection })}
        />
      )}

      {connected && (
        <div className="flex flex-col gap-3">
          <Text>
            <Text variant="strong">{LEVEL_TITLES[letter.level]}</Text> {letter.levelNote}
          </Text>
          <Text>{letter.levelQuestion}</Text>
          {letter.reason !== null ? (
            <>
              <Said>{letter.reason || "Skip"}</Said>
              {reopen("reason")}
            </>
          ) : (
            <Reason
              examples={letter.levelExamples}
              disabled={busy}
              onSettle={(reason) => update.mutate({ reason })}
            />
          )}
        </div>
      )}

      {reasoned && letter.snippets.length > 0 && (
        <Snippets
          // Starts from the saved choice again whenever it's reopened.
          key={String(letter.snippetsAgreed)}
          letter={letter}
          disabled={busy}
          onAgree={(chosen) =>
            update.mutate({ chosen }, { onSuccess: () => openings.mutate(undefined) })
          }
          reopen={reopen("snippets")}
        />
      )}

      {openings.isPending && <Working>Finding ways to open the letter…</Working>}
      {openings.isError && !openings.isPending && letter.openings.length === 0 && (
        <Failure
          message={cleanImportError(openings.error, "Failed to suggest openings")}
          onRetry={() => openings.mutate(undefined)}
        />
      )}
      {(proven || (reasoned && letter.snippets.length === 0)) &&
        letter.openings.length === 0 &&
        !openings.isPending &&
        !openings.isError && (
          <Button
            variant="accent"
            size="large"
            className="self-start"
            disabled={busy}
            onClick={() => openings.mutate(undefined)}
          >
            Show ways to open it
          </Button>
        )}

      {letter.openings.length > 0 && !openings.isPending && (
        <Openings
          letter={letter}
          replaces={Boolean(job.draftCoverLetter)}
          disabled={busy}
          onWrite={writeLetter}
        />
      )}
      {write.isPending && <Working>Writing your letter…</Working>}
      {write.isError && !write.isPending && (
        <Failure
          message={cleanImportError(write.error, "Failed to write the letter")}
          onRetry={() => write.variables && writeLetter(write.variables)}
        />
      )}

      <div className="border-t border-separator pt-4">
        <Button
          variant="transparent"
          disabled={busy}
          onClick={() => update.mutate({ restart: true })}
        >
          Start the letter over
        </Button>
      </div>
    </>
  );
}

function Company({ job, letter }: { job: JobPosting; letter: LetterWork }) {
  const research = useResearch(job);
  const company = job.company || "this company";

  async function openSource(url: string) {
    try {
      await window.glazeAPI.shell.openExternal(url);
    } catch (err) {
      toast.error(cleanImportError(err, "Failed to open link"));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {letter.siteError && letter.connection === null && (
        <div className="flex flex-col gap-3">
          <Callout color="orange">
            We couldn&apos;t read {letter.website}, so this uses only the posting. (
            {letter.siteError})
          </Callout>
          {research.isPending ? (
            <Working>Trying again…</Working>
          ) : (
            <Button
              variant="filled"
              className="self-start"
              onClick={() => research.mutate(letter.website)}
            >
              Try the Site Again
            </Button>
          )}
          {research.isError && (
            <Text color="red">{cleanImportError(research.error, "Failed to read the site")}</Text>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Text as="h1" variant="large-strong">
          What {company} is about
        </Text>
        {letter.facts.length > 0 ? (
          <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
            {letter.facts.map((fact, i) => (
              <li key={i}>
                <Text className="select-text">
                  <Text variant="strong">{fact.label}:</Text> {fact.text}{" "}
                  {fact.source || job.sourceUrl ? (
                    <button
                      type="button"
                      aria-label={`Source for ${fact.label}`}
                      className="underline underline-offset-2 text-secondary"
                      onClick={() => void openSource(fact.source || job.sourceUrl || "")}
                    >
                      {fact.source ? "source" : "posting"}
                    </button>
                  ) : (
                    <Text color="secondary">(posting)</Text>
                  )}
                </Text>
              </li>
            ))}
          </ul>
        ) : (
          <Text>We didn&apos;t find anything they say about themselves.</Text>
        )}
        <Text color="secondary">
          We only checked {letter.website && !letter.siteError ? "their own site and " : ""}the
          posting, so the letter won&apos;t claim anything else about them.
        </Text>
      </div>
      {letter.overlaps.length > 0 && (
        <div className="flex flex-col gap-2">
          <Text as="h2" variant="strong">
            Where your story meets theirs
          </Text>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
            {letter.overlaps.map((overlap) => (
              <li key={overlap}>
                <Text className="select-text">{overlap}</Text>
              </li>
            ))}
          </ul>
          <Text color="secondary">We inferred these from your record.</Text>
        </div>
      )}
    </div>
  );
}

function Connection({
  job,
  letter,
  saving,
  onSettle,
}: {
  job: JobPosting;
  letter: LetterWork;
  saving: boolean;
  onSettle: (connection: string) => void;
}) {
  const [picked, setPicked] = React.useState<string[]>([]);
  const [context, setContext] = React.useState("");
  const [foundVia, setFoundVia] = React.useState(
    () =>
      letter.foundVia ||
      (job.sourceUrl && URL.canParse(job.sourceUrl)
        ? new URL(job.sourceUrl).hostname.replace(/^www\./, "")
        : ""),
  );
  const [editing, setEditing] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(!letter.recorded);
  const record = useApplicationMutation(
    (input: { picked: string[]; context: string; foundVia: string }) =>
      jobBoardApi.recordConnection(job.id, input),
    null,
  );
  const submit = () =>
    record.mutate({ picked, context, foundVia }, { onSuccess: () => setAsking(false) });

  if (!asking) {
    return (
      <div className="flex flex-col gap-3">
        <Text>Here&apos;s what we&apos;ve recorded. Change anything:</Text>
        {editing === null ? (
          <>
            <blockquote className="border-l-2 border-separator bg-well px-4 py-3">
              <Text className="select-text">{letter.recorded}</Text>
            </blockquote>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="accent"
                size="large"
                disabled={saving}
                onClick={() => onSettle(letter.recorded)}
              >
                That&apos;s right
              </Button>
              <Button
                variant="filled"
                size="large"
                disabled={saving}
                onClick={() => setEditing(letter.recorded)}
              >
                Change it
              </Button>
              <Button variant="transparent" size="large" onClick={() => setAsking(true)}>
                Answer again
              </Button>
            </div>
          </>
        ) : (
          <Answer
            label="Your connection"
            value={editing}
            onChange={setEditing}
            action="Save"
            disabled={saving}
            onSubmit={() => onSettle(editing)}
            onCancel={() => setEditing(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Text as="h2" variant="large-strong">
        What is your personal connection to {job.company || "this company"}?
      </Text>
      <Text>Pick any that apply, most important first, then say more in your own words.</Text>
      <div className="flex flex-col gap-2">
        {letter.angles.map((angle) => {
          const rank = picked.indexOf(angle.label) + 1;
          return (
            <button
              key={angle.label}
              type="button"
              aria-pressed={rank > 0}
              disabled={record.isPending}
              onClick={() =>
                setPicked((p) =>
                  rank > 0 ? p.filter((l) => l !== angle.label) : [...p, angle.label],
                )
              }
              className={`flex items-start gap-3 rounded-control border px-4 py-3 text-left hover:bg-control-subtle disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${rank > 0 ? "border-current" : "border-separator"}`}
            >
              <span className="flex-1 flex flex-col gap-0.5">
                <Text variant="strong">{angle.label}</Text>
                <Text variant="small" color="secondary">
                  {angle.note}
                </Text>
              </span>
              {rank > 0 && <Text variant="strong">{rank}</Text>}
            </button>
          );
        })}
      </div>
      <label className="flex flex-col gap-1.5">
        <Text variant="strong">In your own words</Text>
        {letter.connectionExample && (
          <Text variant="small" color="secondary">
            For example: “{letter.connectionExample}”
          </Text>
        )}
        <Textarea
          value={context}
          disabled={record.isPending}
          onChange={(e) => setContext(e.target.value)}
          className="min-h-24"
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <Text variant="strong">Where did you find this job?</Text>
        <Text variant="small" color="secondary">
          The letter can mention it. Leave it blank to keep it out.
        </Text>
        <Input
          value={foundVia}
          disabled={record.isPending}
          onChange={(e) => setFoundVia(e.target.value)}
        />
      </label>
      {record.isPending ? (
        <Working>Writing that down…</Working>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="accent"
            size="large"
            disabled={!context.trim() || saving}
            onClick={submit}
          >
            Continue
          </Button>
          <Button
            variant="transparent"
            size="large"
            disabled={saving}
            onClick={() => onSettle("")}
          >
            I don&apos;t have one
          </Button>
        </div>
      )}
      {record.isError && !record.isPending && (
        <Failure
          message={cleanImportError(record.error, "Failed to record that")}
          onRetry={submit}
        />
      )}
    </div>
  );
}

function Reason({
  examples,
  disabled,
  onSettle,
}: {
  examples: string[];
  disabled: boolean;
  onSettle: (reason: string) => void;
}) {
  const [text, setText] = React.useState("");
  return (
    <div className="flex flex-col gap-2">
      <Text variant="small" color="secondary">
        Start from one of these, or write your own.
      </Text>
      {examples.map((example) => (
        <button
          key={example}
          type="button"
          disabled={disabled}
          onClick={() => setText(example)}
          className="rounded-control border border-separator px-4 py-3 text-left hover:bg-control-subtle disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Text>“{example}”</Text>
        </button>
      ))}
      <Textarea
        aria-label="Your reason"
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        className="min-h-20"
      />
      <div className="flex gap-2">
        <Button
          variant="accent"
          size="large"
          disabled={disabled || !text.trim()}
          onClick={() => onSettle(text)}
        >
          Continue
        </Button>
        <Button variant="transparent" size="large" disabled={disabled} onClick={() => onSettle("")}>
          Skip
        </Button>
      </div>
    </div>
  );
}

function Snippets({
  letter,
  disabled,
  onAgree,
  reopen,
}: {
  letter: LetterWork;
  disabled: boolean;
  onAgree: (chosen: number[]) => void;
  reopen: React.ReactNode;
}) {
  const [chosen, setChosen] = React.useState(() => letter.chosen.filter((n) => letter.snippets[n]));
  const [swapping, setSwapping] = React.useState<number | null>(null);
  const others = letter.snippets.map((_, n) => n).filter((n) => !chosen.includes(n));
  const agreed = letter.snippetsAgreed;
  return (
    <div className="flex flex-col gap-3">
      <Text as="h2" variant="strong">
        {chosen.length === 1 ? "The story we'd use" : `The ${chosen.length} stories we'd use`}
      </Text>
      <ul className="flex flex-col gap-3">
        {chosen.map((n) => {
          const snippet = letter.snippets[n];
          return (
            <li key={n} className="flex items-start gap-3">
              <div className="flex-1 flex flex-col gap-0.5">
                <Text className="select-text">
                  <Text variant="strong">{snippet.title}</Text> ({snippet.role}): {snippet.text}
                </Text>
                <Text variant="small" color="secondary">
                  {snippet.why}
                </Text>
              </div>
              {!agreed && others.length > 0 && (
                <Button
                  variant="filled"
                  size="small"
                  aria-label={`Swap ${snippet.title}`}
                  disabled={disabled}
                  onClick={() => setSwapping(swapping === n ? null : n)}
                >
                  Swap
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {swapping !== null && !agreed && (
        <div className="flex flex-col gap-2">
          <Text>Use this instead of “{letter.snippets[swapping].title}”:</Text>
          {others.map((n) => (
            <Choice
              key={n}
              title={letter.snippets[n].title}
              detail={`${letter.snippets[n].role}: ${letter.snippets[n].text}`}
              disabled={disabled}
              onClick={() => {
                setChosen(chosen.map((c) => (c === swapping ? n : c)));
                setSwapping(null);
              }}
            />
          ))}
        </div>
      )}
      {agreed ? (
        <>
          <Said>Use {chosen.length === 1 ? "this" : "these"}</Said>
          {reopen}
        </>
      ) : (
        <Button
          variant="accent"
          size="large"
          className="self-start"
          disabled={disabled}
          onClick={() => onAgree(chosen)}
        >
          Use {chosen.length === 1 ? "this" : "these"}
        </Button>
      )}
    </div>
  );
}

function Openings({
  letter,
  replaces,
  disabled,
  onWrite,
}: {
  letter: LetterWork;
  replaces: boolean;
  disabled: boolean;
  onWrite: (input: { opening: string; planNote: string }) => void;
}) {
  const [picked, setPicked] = React.useState(0);
  const [own, setOwn] = React.useState("");
  const [planNote, setPlanNote] = React.useState("");
  const isOwn = picked === letter.openings.length;
  const opening = isOwn ? own : letter.openings[picked].text;
  const option = (index: number, children: React.ReactNode) => (
    <label
      key={index}
      className={`flex items-start gap-3 rounded-control border px-4 py-3 ${picked === index ? "border-current" : "border-separator"}`}
    >
      <input
        type="radio"
        name="opening"
        className="mt-1"
        checked={picked === index}
        disabled={disabled}
        onChange={() => setPicked(index)}
      />
      <span className="flex-1 flex flex-col gap-1">{children}</span>
    </label>
  );
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2">
          <Text variant="strong">Ways to open</Text>
        </legend>
        {letter.openings.map((o, i) =>
          option(
            i,
            <>
              <Text>
                <Text variant="strong">{o.title}</Text>
                {i === 0 && <Text color="secondary"> (our pick)</Text>}
              </Text>
              <Text className="select-text">“{o.text}”</Text>
              <Text variant="small" color="secondary">
                {o.basis}
              </Text>
            </>,
          ),
        )}
        {option(letter.openings.length, <Text variant="strong">Write my own</Text>)}
        {isOwn && (
          <Textarea
            autoFocus
            aria-label="Your opening"
            value={own}
            disabled={disabled}
            onChange={(e) => setOwn(e.target.value)}
            className="min-h-20"
          />
        )}
      </fieldset>
      {letter.plan.length > 0 && (
        <div className="flex flex-col gap-2">
          <Text as="h2" variant="strong">
            The plan
          </Text>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
            {letter.plan.map((p, i) => (
              <li key={i}>
                <Text className="select-text">
                  <Text variant="strong">{p.part}:</Text> {p.text}
                </Text>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="flex flex-col gap-1.5">
        <Text variant="strong">Anything to change in the plan?</Text>
        <Textarea
          value={planNote}
          disabled={disabled}
          onChange={(e) => setPlanNote(e.target.value)}
          className="min-h-16"
        />
      </label>
      {replaces && (
        <Callout color="orange">
          This replaces the cover letter draft you have for this job.
        </Callout>
      )}
      <Button
        variant="accent"
        size="large"
        className="self-start"
        disabled={disabled || !opening.trim()}
        onClick={() => onWrite({ opening, planNote })}
      >
        Write my letter
      </Button>
    </div>
  );
}
