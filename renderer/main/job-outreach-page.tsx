import React from "react";
import { Badge, Button, Input, Text, Textarea, toast } from "@glaze/core/components";
import { RotateCcwIcon } from "lucide-react";
import {
  jobBoardApi,
  type JobPosting,
  type OutreachChange,
  type OutreachEmail,
  type OutreachPerson,
  type OutreachWork,
  type PieceKind,
} from "../lib/job-board-api";
import { cleanImportError } from "../lib/course-lesson-import";
import { followUps, formatDay } from "../lib/outreach";
import { useApplicationMutation } from "../lib/use-job-application";
import { useJobPosting } from "../lib/use-job-board";
import { Choice, Failure, Said, Working } from "./guided-steps";
import { DisclosureRow, JobPage } from "./job-page";

const PIECES: { kind: PieceKind; title: string; detail: string }[] = [
  { kind: "plan", title: "One-page plan", detail: "Your first 90 days on the problem they're hiring for." },
  { kind: "analysis", title: "Small analysis", detail: "A dashboard or teardown built from public data." },
  { kind: "prototype", title: "Prototype", detail: "A clickable mock or small tool that shows the fix." },
];

async function openLink(url: string) {
  try {
    await window.glazeAPI.shell.openExternal(url);
  } catch (err) {
    toast.error(cleanImportError(err, "Failed to open link"));
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied");
  } catch {
    toast.error("Failed to copy");
  }
}

/** Helps the user write to people at the company, with something made for them if they like. */
export function JobOutreachPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const outreach = job?.application?.outreach;
  return (
    <JobPage job={job} here="outreach" title={job ? `Outreach · ${job.title}` : "Outreach"}>
      {!job ? null : !job.application ? (
        <Text color="secondary">Start the application first.</Text>
      ) : outreach ? (
        <Outreach job={job} outreach={outreach} />
      ) : (
        <Intro job={job} />
      )}
    </JobPage>
  );
}

function Intro({ job }: { job: JobPosting }) {
  const start = useApplicationMutation(
    (making: boolean) => jobBoardApi.startOutreach(job.id, making),
    "Failed to start outreach",
  );
  const steps = [
    {
      title: "Find two people",
      detail: "The likely hiring manager and the recruiter for this role, with where we found them.",
    },
    {
      title: "Make something for them",
      optional: true,
      detail:
        "A small piece of work on a problem this role is there to solve. We research the problem and draft it with you; you add your judgment.",
    },
    {
      title: "Send a short email",
      detail:
        "Two or three sentences, with a link to your work. Best before you apply, or right after. You send it, and we show when to follow up.",
    },
  ];
  return (
    <>
      <Text as="h1" variant="heading1">
        How outreach works
      </Text>
      <ol className="flex flex-col gap-4">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex items-center justify-center size-6 shrink-0 rounded-full bg-well border border-separator"
            >
              <Text variant="small-strong">{i + 1}</Text>
            </span>
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <Text variant="strong">{s.title}</Text>
                {s.optional && <Badge color="secondary">Optional</Badge>}
              </div>
              <Text color="secondary">{s.detail}</Text>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3">
        <Text>What you make depends on the role. For example:</Text>
        <ul className="grid grid-cols-3 gap-2">
          {PIECES.map((p) => (
            <li key={p.kind} className="rounded-card border border-separator bg-well px-3.5 py-3">
              <Text as="p" variant="strong">
                {p.title}
              </Text>
              <Text as="p" variant="small" color="secondary">
                {p.detail}
              </Text>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3 border-t border-separator pt-5">
        <Text variant="strong">
          Want to make something for {job.company || "them"}? It&apos;s worth it when you care about
          their mission or the problem this role solves.
        </Text>
        <div className="flex gap-2">
          <Button
            variant="accent"
            size="large"
            disabled={start.isPending}
            onClick={() => start.mutate(true)}
          >
            Yes, let&apos;s make something
          </Button>
          <Button
            variant="transparent"
            size="large"
            disabled={start.isPending}
            onClick={() => start.mutate(false)}
          >
            Skip, just reach out
          </Button>
        </div>
      </div>
    </>
  );
}

type Update = (change: OutreachChange, then?: () => void) => void;

function Outreach({ job, outreach }: { job: JobPosting; outreach: OutreachWork }) {
  const save = useApplicationMutation(
    (change: OutreachChange) => jobBoardApi.updateOutreach(job.id, change),
    "Failed to save",
  );
  const update: Update = (change, then) => save.mutate(change, { onSuccess: then });
  const company = job.company || "the company";
  return (
    <>
      <Text as="h1" variant="heading1">
        Reach out to {company}
      </Text>
      {outreach.making && <Making job={job} outreach={outreach} update={update} />}
      {outreach.reaching && (
        <>
          <People job={job} outreach={outreach} update={update} />
          {!outreach.making && (
            <div className="border-t border-separator pt-4">
              <Button
                variant="transparent"
                onClick={() => update({ making: true, reaching: false })}
              >
                Make something for them first
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

// ── Something for them ──────────────────────────────────────────────────

function Making({
  job,
  outreach,
  update,
}: {
  job: JobPosting;
  outreach: OutreachWork;
  update: Update;
}) {
  const [notes, setNotes] = React.useState(outreach.notes);
  const [picked, setPicked] = React.useState<number | null>(null);
  const research = useApplicationMutation(jobBoardApi.researchOutreach, null);
  const draft = useApplicationMutation(
    (input: { problem: number; kind: PieceKind }) =>
      jobBoardApi.draftPiece(job.id, input.problem, input.kind),
    null,
  );
  const { mutate: startResearch } = research;
  const { brief, piece } = outreach;
  const needsResearch = !brief;
  const { id } = job;

  // Asking twice is harmless: the backend runs one at a time and keeps what it has.
  React.useEffect(() => {
    if (needsResearch) startResearch(id);
  }, [needsResearch, id, startResearch]);

  const skip = (
    <Button
      variant="transparent"
      className="self-start"
      onClick={() => update({ making: false, reaching: true })}
    >
      Skip it, just reach out
    </Button>
  );
  const problem = piece ? brief?.problems[piece.problem] : undefined;

  if (!brief) {
    return (
      <div className="flex flex-col gap-4">
        {research.isError ? (
          <Failure
            message={cleanImportError(research.error, "Failed to research the company")}
            onRetry={() => startResearch(id)}
          />
        ) : (
          <>
            <Text>
              We&apos;re looking into what {job.company || "the company"} is trying to fix right now,
              so you can pick the problem to work on. It can take a few minutes, and you don&apos;t
              need to wait here.
            </Text>
            <Working>Searching the web and reading sources…</Working>
          </>
        )}
        <label className="flex flex-col gap-1.5">
          <Text variant="strong">Know something about them that isn&apos;t public?</Text>
          <Text variant="small" color="secondary">
            It guides what you make. It isn&apos;t used in the web search.
          </Text>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== outreach.notes && update({ notes })}
            className="min-h-16"
          />
        </label>
        {skip}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-card border border-separator">
        <div className="flex items-start gap-3 px-4 py-3 border-b border-separator">
          <div className="flex-1 flex flex-col gap-0.5">
            <Text as="h2" variant="strong">
              Research brief
            </Text>
            <Text variant="small" color="secondary">
              {brief.sources.length} {brief.sources.length === 1 ? "source" : "sources"}. Open one
              before you rely on it.
            </Text>
          </div>
          <Button
            variant="transparent"
            size="small"
            disabled={draft.isPending}
            onClick={() => update({ redo: true }, () => setPicked(null))}
          >
            <RotateCcwIcon className="size-3.5" />
            Redo research
          </Button>
        </div>
        <ol className="px-4 divide-y divide-separator">
          {brief.problems.map((p, i) => (
            <li key={i} className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <DisclosureRow title={`${i + 1}. ${p.title}`}>
                  <Text className="select-text">{p.detail}</Text>
                  <Links urls={p.sources} />
                </DisclosureRow>
              </div>
              {!piece && (
                <Button
                  variant={picked === i ? "accent" : "filled"}
                  size="small"
                  className="mt-2.5"
                  aria-label={`Pick problem ${i + 1}`}
                  aria-pressed={picked === i}
                  disabled={draft.isPending}
                  onClick={() => setPicked(i)}
                >
                  {picked === i ? "Picked" : "Pick"}
                </Button>
              )}
            </li>
          ))}
        </ol>
        {brief.background.length > 0 && (
          <div className="px-4 border-t border-separator">
            <DisclosureRow title="Worth knowing">
              <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
                {brief.background.map((b, i) => (
                  <li key={i}>
                    <Text className="select-text">
                      <Text variant="strong">{b.label}:</Text> {b.text}
                    </Text>
                    <Links urls={b.source ? [b.source] : []} />
                  </li>
                ))}
              </ul>
            </DisclosureRow>
          </div>
        )}
      </div>

      {!piece && picked !== null && !draft.isPending && (
        <div className="flex flex-col gap-2">
          <Text variant="strong">What do you want to make?</Text>
          {PIECES.map((p) => (
            <Choice
              key={p.kind}
              title={p.title}
              detail={p.detail}
              disabled={draft.isPending}
              onClick={() => draft.mutate({ problem: picked, kind: p.kind })}
            />
          ))}
        </div>
      )}
      {draft.isPending && <Working>Drafting it with your experience in mind…</Working>}
      {draft.isError && !draft.isPending && !piece && (
        <Failure
          message={cleanImportError(draft.error, "Failed to draft it")}
          onRetry={() => draft.variables && draft.mutate(draft.variables)}
        />
      )}
      {piece && (
        <Piece
          key={`${piece.problem}:${piece.kind}:${piece.title}`}
          problem={problem?.title ?? ""}
          outreach={outreach}
          piece={piece}
          update={update}
          onRepick={() => update({ repick: true }, () => setPicked(null))}
        />
      )}
      {!outreach.reaching && skip}
    </div>
  );
}

function Links({ urls }: { urls: string[] }) {
  if (urls.length === 0) {
    return (
      <Text as="p" variant="small" color="secondary">
        From the job posting
      </Text>
    );
  }
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {[...new Set(urls)].map((url) => (
        <button
          key={url}
          type="button"
          title={url}
          className="text-secondary underline underline-offset-2"
          onClick={() => void openLink(url)}
        >
          <Text variant="small" color="secondary">
            {URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url}
          </Text>
        </button>
      ))}
    </div>
  );
}

function Piece({
  problem,
  outreach,
  piece,
  update,
  onRepick,
}: {
  problem: string;
  outreach: OutreachWork;
  piece: NonNullable<OutreachWork["piece"]>;
  update: Update;
  onRepick: () => void;
}) {
  const [draft, setDraft] = React.useState(piece.draft);
  const [link, setLink] = React.useState(outreach.workLink);

  async function exportPiece() {
    try {
      const result = await window.glazeAPI.dialog.showSaveDialog({
        title: "Export",
        defaultPath: `${piece.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "draft"}.md`,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (result.canceled || !result.filePath) return;
      await jobBoardApi.exportDraft(result.filePath, `# ${piece.title}\n\n${draft}`);
      toast.success("Exported");
    } catch (err) {
      toast.error(cleanImportError(err, "Failed to export"));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Said>{PIECES.find((p) => p.kind === piece.kind)?.title}: {problem}</Said>
      <div className="flex flex-col gap-1">
        <Text as="h2" variant="large-strong">
          {piece.title}
        </Text>
        <Text color="secondary">
          This is a starting point. Check it, and make it yours before anyone sees it.
        </Text>
      </div>
      {piece.judgment.length > 0 && (
        <div className="flex flex-col gap-2">
          <Text variant="strong">Add your judgment</Text>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
            {piece.judgment.map((question) => (
              <li key={question}>
                <Text>{question}</Text>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Textarea
        aria-label="Draft"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== piece.draft && update({ draft })}
        className="min-h-80 max-h-none"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="filled" onClick={() => void copy(`# ${piece.title}\n\n${draft}`)}>
          Copy
        </Button>
        <Button variant="filled" onClick={() => void exportPiece()}>
          Export
        </Button>
        <Button variant="transparent" onClick={onRepick}>
          Pick something else
        </Button>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          update({ workLink: link, draft, reaching: true });
        }}
      >
        <label className="flex flex-col gap-1.5">
          <Text variant="strong">Link to your finished work</Text>
          <Text variant="small" color="secondary">
            Put it somewhere they can open it, such as a public doc, a repo or your site. Without a
            link, the emails won&apos;t mention it.
          </Text>
          <Input value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} />
        </label>
        <Button
          type="submit"
          variant={outreach.reaching ? "filled" : "accent"}
          size="large"
          className="self-start"
        >
          {outreach.reaching ? "Save link" : "Continue to people"}
        </Button>
      </form>
    </div>
  );
}

// ── People and emails ───────────────────────────────────────────────────

function People({
  job,
  outreach,
  update,
}: {
  job: JobPosting;
  outreach: OutreachWork;
  update: Update;
}) {
  const [ask, setAsk] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const find = useApplicationMutation(
    (wanted: string) => jobBoardApi.findPeople(job.id, wanted),
    null,
  );
  const company = job.company || "the company";
  const searched = outreach.people.length > 0 || outreach.peopleNote !== "";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Text as="h2" variant="large-strong">
          People at {company}
        </Text>
        {!searched && (
          <Text color="secondary">
            We&apos;ll look for the likely hiring manager and the recruiter. Your emails will show
            why you fit the role.
          </Text>
        )}
      </div>
      {outreach.people.map((person) => (
        <Person key={person.id} job={job} outreach={outreach} person={person} update={update} />
      ))}
      {find.isPending ? (
        <Working>Looking for people at {company}…</Working>
      ) : find.isError ? (
        <Failure
          message={cleanImportError(find.error, "Failed to look for people")}
          onRetry={() => find.mutate(find.variables ?? "")}
        />
      ) : (
        <>
          {outreach.peopleNote && (
            <Text>
              {outreach.peopleNote} Ask for someone specific, such as their CEO or Head of People, or
              add someone yourself.
            </Text>
          )}
          {!searched ? (
            <Button
              variant="accent"
              size="large"
              className="self-start"
              onClick={() => find.mutate("")}
            >
              Find people at {company}
            </Button>
          ) : (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (ask.trim()) find.mutate(ask, { onSuccess: () => setAsk("") });
              }}
            >
              <label className="flex-1 flex flex-col gap-1.5">
                <Text variant="strong">Look for someone else</Text>
                <Input
                  value={ask}
                  placeholder="Head of Engineering"
                  onChange={(e) => setAsk(e.target.value)}
                />
              </label>
              <Button type="submit" variant="filled" disabled={!ask.trim()}>
                Find
              </Button>
            </form>
          )}
        </>
      )}
      {adding ? (
        <AddPerson
          onAdd={(person) => update({ addPerson: person }, () => setAdding(false))}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button variant="transparent" className="self-start" onClick={() => setAdding(true)}>
          Add someone yourself
        </Button>
      )}
    </div>
  );
}

function AddPerson({
  onAdd,
  onCancel,
}: {
  onAdd: (person: { name: string; role: string; email: string }) => void;
  onCancel: () => void;
}) {
  const [person, setPerson] = React.useState({ name: "", role: "", email: "" });
  const field = (key: keyof typeof person, label: string) => (
    <label className="flex flex-col gap-1.5">
      <Text variant="strong">{label}</Text>
      <Input
        autoFocus={key === "name"}
        value={person[key]}
        onChange={(e) => setPerson((p) => ({ ...p, [key]: e.target.value }))}
      />
    </label>
  );
  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-separator p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (person.name.trim()) onAdd(person);
      }}
    >
      {field("name", "Name")}
      {field("role", "Role (optional)")}
      {field("email", "Email (optional)")}
      <div className="flex gap-2">
        <Button type="submit" variant="accent" disabled={!person.name.trim()}>
          Add Person
        </Button>
        <Button type="button" variant="transparent" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Person({
  job,
  outreach,
  person,
  update,
}: {
  job: JobPosting;
  outreach: OutreachWork;
  person: OutreachPerson;
  update: Update;
}) {
  const [address, setAddress] = React.useState(person.email);
  const write = useApplicationMutation(
    (followUp: boolean) => jobBoardApi.writeOutreachEmail(job.id, person.id, followUp),
    null,
  );
  const emails = outreach.emails
    .filter((e) => e.personId === person.id)
    .sort((a, b) => Number(a.followUp) - Number(b.followUp));
  const due = followUps(outreach).find((f) => f.person.id === person.id);
  const hasFollowUp = emails.some((e) => e.followUp);

  return (
    <section
      aria-label={person.name}
      className="flex flex-col gap-3 rounded-card border border-separator p-4"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 flex flex-col gap-0.5">
          <Text as="h3" variant="strong" className="select-text">
            {person.name}
          </Text>
          {person.role && <Text className="select-text">{person.role}</Text>}
          <Text variant="small" color="secondary">
            {person.why}
          </Text>
          {person.url && (
            <div className="flex flex-wrap items-center gap-2">
              <Links urls={[person.url]} />
              {!person.confirmed && (
                <Text variant="small" color="secondary">
                  We couldn&apos;t confirm this on the page, so check they still work there.
                </Text>
              )}
            </div>
          )}
        </div>
        <Button
          variant="transparent"
          size="small"
          aria-label={`Remove ${person.name}`}
          onClick={() => update({ removePerson: person.id })}
        >
          Remove
        </Button>
      </div>
      <label className="flex flex-col gap-1.5">
        <Text variant="small" color="secondary">
          {person.email ? "Email" : "Email (we didn't find a published one)"}
        </Text>
        <Input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onBlur={() =>
            address.trim() !== person.email &&
            update({ setEmailAddress: { personId: person.id, email: address } })
          }
        />
      </label>
      {emails.map((email) => (
        <Email key={email.id} email={email} address={person.email} update={update} />
      ))}
      {due && !hasFollowUp && (
        <Text>No reply? Follow up from {formatDay(due.from)}.</Text>
      )}
      {write.isPending ? (
        <Working>Writing a short email…</Working>
      ) : write.isError ? (
        <Failure
          message={cleanImportError(write.error, "Failed to write the email")}
          onRetry={() => write.mutate(write.variables ?? false)}
        />
      ) : emails.length === 0 ? (
        <Button variant="accent" className="self-start" onClick={() => write.mutate(false)}>
          Write email
        </Button>
      ) : due && !hasFollowUp ? (
        <Button variant="filled" className="self-start" onClick={() => write.mutate(true)}>
          Write follow-up
        </Button>
      ) : null}
    </section>
  );
}

function Email({
  email,
  address,
  update,
}: {
  email: OutreachEmail;
  address: string;
  update: Update;
}) {
  const [subject, setSubject] = React.useState(email.subject);
  const [body, setBody] = React.useState(email.body);
  const sent = email.sentAt !== null;
  const save = () =>
    (subject !== email.subject || body !== email.body) &&
    update({ email: { id: email.id, subject, body } });
  const label = email.followUp ? "Follow-up" : "Email";

  return (
    <div className="flex flex-col gap-2 border-t border-separator pt-3">
      <Text variant="strong">
        {label}
        {email.sentAt !== null && ` · sent ${formatDay(email.sentAt)}`}
      </Text>
      <Input
        aria-label={`${label} subject`}
        value={subject}
        readOnly={sent}
        onChange={(e) => setSubject(e.target.value)}
        onBlur={save}
      />
      <Textarea
        aria-label={`${label} text`}
        value={body}
        readOnly={sent}
        onChange={(e) => setBody(e.target.value)}
        onBlur={save}
        className="min-h-36"
      />
      <div className="flex flex-wrap gap-2">
        {!sent && (
          <Button
            variant="accent"
            onClick={() =>
              void openLink(
                `mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
              )
            }
          >
            Open in Mail
          </Button>
        )}
        <Button variant="filled" onClick={() => void copy(body)}>
          Copy
        </Button>
        <Button
          variant="filled"
          onClick={() => update({ sent: { id: email.id, sent: !sent } })}
        >
          {sent ? "Not sent yet" : "Mark as sent"}
        </Button>
      </div>
    </div>
  );
}
