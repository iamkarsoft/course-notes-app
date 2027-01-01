import React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  SegmentedControl,
  SegmentedControlItem,
  Text,
  Textarea,
  toast,
} from "@glaze/core/components";
import {
  ArrowRightIcon,
  CheckIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  ContrastIcon,
  CopyIcon,
  Loader2Icon,
  RefreshCwIcon,
} from "lucide-react";
import type {
  FitReport,
  JobPosting,
  ReportRequirement,
  ReportStatus,
  RequirementCoverage,
} from "../lib/job-board-api";
import { cvStoreApi } from "../lib/cv-store-api";
import { useReportStatus, useStartReport } from "../lib/use-job-application";
import { useJobPosting } from "../lib/use-job-board";
import { DisclosureRow, JobPage, MissingCvCallout } from "./job-page";

const STEPS: { step: NonNullable<ReportStatus["step"]>; title: string; detail: string }[] = [
  {
    step: "gathering",
    title: "Gathering what you've shared",
    detail: "Your CV, studied skills and earlier answers",
  },
  { step: "matching", title: "Matching it to this job", detail: "Requirement by requirement" },
  { step: "writing", title: "Writing your report", detail: "Gaps, CV changes and where to start" },
];

const FIT: Record<FitReport["fit"], { label: string; color: "green" | "yellow" | "orange" }> = {
  strong: { label: "Strong fit", color: "green" },
  transferable: { label: "Transferable fit", color: "yellow" },
  stretch: { label: "Stretch", color: "orange" },
};

const COVERAGE: Record<
  RequirementCoverage,
  { label: string; text: string; bar: string; color: "green" | "orange" | "red" }
> = {
  covered: {
    label: "covered",
    text: "Covered",
    bar: "bg-support-green",
    color: "green",
  },
  partial: {
    label: "partly covered",
    text: "Partly covered",
    bar: "bg-support-orange",
    color: "orange",
  },
  missing: {
    label: "not shown yet",
    text: "Not shown yet",
    bar: "bg-support-red",
    color: "red",
  },
};
type ReportView = "summary" | "table";
const VIEW_KEY = "job-report-view";

const COVERAGES: RequirementCoverage[] = ["covered", "partial", "missing"];

function CoverageIcon({ coverage }: { coverage: RequirementCoverage }) {
  if (coverage === "covered") {
    return <CircleCheckIcon aria-hidden className="size-4 text-support-green" />;
  }
  if (coverage === "partial") {
    return <ContrastIcon aria-hidden className="size-4 text-support-orange" />;
  }
  return <CircleIcon aria-hidden className="size-4 text-support-red" />;
}

/** How the user's experience measures up to one job. Built on the first visit, then saved. */
export function JobReportPage({ jobId }: { jobId: string }) {
  const { data: job } = useJobPosting(jobId);
  const { data: status } = useReportStatus(jobId);
  const cv = useQuery({ queryKey: ["storedCv"], queryFn: () => cvStoreApi.get(), gcTime: 0 });
  const start = useStartReport(jobId);
  const { mutate: startReport } = start;
  const hasCv = Boolean(cv.data?.trim());
  const [view, setView] = React.useState<ReportView>(() =>
    localStorage.getItem(VIEW_KEY) === "table" ? "table" : "summary",
  );
  const report = job?.application?.report ?? null;
  const shouldStart = Boolean(
    job?.application && !report && hasCv && status && !status.step && !status.error,
  );

  // Starts once; the backend ignores this when a report already exists or is being built.
  const startedRef = React.useRef(false);
  React.useEffect(() => {
    if (!shouldStart || startedRef.current) return;
    startedRef.current = true;
    startReport({});
  }, [shouldStart, startReport]);

  // The CV may be added in the Settings window while this page is open.
  const { refetch: refetchCv } = cv;
  React.useEffect(() => {
    const recheck = () => void refetchCv();
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [refetchCv]);

  const building = Boolean(status?.step) || start.isPending;
  const title = job ? `Report · ${job.title}` : "Report";
  if (!job) return <JobPage title={title}>{null}</JobPage>;

  return (
    <JobPage
      job={job}
      here="resume"
      title={title}
      wide={view === "table"}
      actions={
        report && !building ? (
          <>
            <SegmentedControl
              value={view}
              onValueChange={(value) => {
                setView(value as ReportView);
                localStorage.setItem(VIEW_KEY, value);
              }}
              variant="glass"
              aria-label="Report view"
            >
              <SegmentedControlItem value="summary">Summary</SegmentedControlItem>
              <SegmentedControlItem value="table">Table</SegmentedControlItem>
            </SegmentedControl>
            <Button variant="glass" size="large" onClick={() => void copyReport(job, report)}>
              <CopyIcon className="size-4.5" />
              Copy
            </Button>
            <Button
              variant="glass"
              size="large"
              disabled={!hasCv}
              onClick={() => startReport({ rebuild: true })}
            >
              <RefreshCwIcon className="size-4.5" />
              Rebuild
            </Button>
          </>
        ) : null
      }
    >
      <Text>
        <Text variant="strong">
          Getting your resume ready for the {job.title} role
          {job.company ? ` at ${job.company}` : ""}.
        </Text>{" "}
        You&apos;ll see where you stand, then we&apos;ll fill any gaps with what you haven&apos;t
        told us yet.
      </Text>

      {cv.isSuccess && !hasCv && <MissingCvCallout />}
      {status?.error && !building && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <Text color="red">{status.error}</Text>
          <Button variant="filled" onClick={() => startReport({ rebuild: true })}>
            Try Again
          </Button>
        </div>
      )}
      {building ? (
        <BuildProgress step={status?.step ?? "gathering"} />
      ) : (
        report && (
          <Report
            // A rebuilt report starts with its rows closed again.
            key={report.createdAt}
            job={job}
            report={report}
            view={view}
            onChange={(note) => startReport({ rebuild: true, note })}
          />
        )
      )}
    </JobPage>
  );
}

function BuildProgress({ step }: { step: NonNullable<ReportStatus["step"]> }) {
  const at = STEPS.findIndex((s) => s.step === step);
  return (
    <div role="status" className="rounded-card border border-separator p-5 flex flex-col gap-4">
      <div className="flex items-center gap-2.5">
        <Loader2Icon aria-hidden className="size-4 text-secondary animate-spin" />
        <Text variant="large-strong">Building your report</Text>
      </div>
      <ol className="flex flex-col gap-3 pl-1">
        {STEPS.map((s, i) => (
          <li
            key={s.step}
            aria-current={i === at ? "step" : undefined}
            className="flex items-start gap-3"
          >
            {i < at ? (
              <CircleCheckIcon aria-hidden className="size-5 text-support-green" />
            ) : i === at ? (
              <CircleDotIcon aria-hidden className="size-5" />
            ) : (
              <CircleIcon aria-hidden className="size-5 text-quaternary" />
            )}
            <div className="flex flex-col gap-0.5">
              <Text color={i <= at ? "primary" : "tertiary"}>{s.title}</Text>
              {i === at && (
                <Text variant="small" color="secondary">
                  {s.detail}
                </Text>
              )}
            </div>
          </li>
        ))}
      </ol>
      <Text variant="small" color="tertiary">
        This can take a minute or two. You can leave this page; it keeps going.
      </Text>
    </div>
  );
}

function Report({
  job,
  report,
  view,
  onChange,
}: {
  job: JobPosting;
  report: FitReport;
  view: ReportView;
  onChange: (note: string) => void;
}) {
  const navigate = useNavigate();
  const [dimension, setDimension] = React.useState<"role" | "industry" | "level" | null>(null);
  const [changing, setChanging] = React.useState(false);
  const [note, setNote] = React.useState("");

  const mustHaves = report.requirements.filter((r) => r.importance === "must");
  const counted = mustHaves.length > 0 ? mustHaves : report.requirements;
  const fitPoints = report.fitPoints ?? (report.fitWhy ? [report.fitWhy] : []);
  const first = report.sequence[0]?.name;
  const dimensions = [
    { key: "role", label: "Role" },
    { key: "industry", label: "Industry" },
    { key: "level", label: "Level" },
  ] as const;

  return (
    <>
      <section className="flex flex-col gap-2">
        <Text as="h1" variant="heading1">
          Your experience vs {job.company ? `${job.company}'s` : "the"} {job.title} role
        </Text>
        <SectionTitle number={1}>Bottom line</SectionTitle>
        <Text>{report.standing}</Text>
        <div aria-hidden className="flex gap-0.5 h-1.5 rounded-full overflow-hidden">
          {COVERAGES.map((coverage) => {
            const count = counted.filter((r) => r.coverage === coverage).length;
            return count ? (
              <div key={coverage} className={COVERAGE[coverage].bar} style={{ flexGrow: count }} />
            ) : null;
          })}
        </div>
        <Text variant="small" color="secondary">
          Of the {counted.length} {mustHaves.length > 0 ? "must-haves" : "requirements"}
        </Text>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {COVERAGES.map((coverage) => (
            <span key={coverage} className="flex items-center gap-1.5">
              <CoverageIcon coverage={coverage} />
              <Text variant="small" color="secondary" className="tabular-nums">
                <Text variant="small-strong">
                  {counted.filter((r) => r.coverage === coverage).length}
                </Text>{" "}
                {COVERAGE[coverage].label}
              </Text>
            </span>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <SectionTitle number={2}>What {job.company || "this employer"} values</SectionTitle>
        {report.employerType && (
          <Text>
            <Text variant="strong">Employer type:</Text> {report.employerType}
          </Text>
        )}
        <Text>{report.employerValues ?? report.companyDetails}</Text>
      </section>

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <SectionTitle number={3}>How you fit</SectionTitle>
          <Badge color={FIT[report.fit].color}>{FIT[report.fit].label}</Badge>
        </div>
        <ul className="list-disc pl-5 flex flex-col gap-1.5 marker:text-secondary">
          {fitPoints.map((point, i) => (
            <li key={i}>
              <Text>{point}</Text>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Text variant="small" color="tertiary">
            Select one for details
          </Text>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {dimensions.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={dimension === key}
              onClick={() => setDimension(dimension === key ? null : key)}
              className={`flex flex-col gap-0.5 rounded-control border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                dimension === key ? "border-current bg-well" : "border-separator hover:bg-control-subtle"
              }`}
            >
              <Text variant="small" color="secondary">
                {label}
              </Text>
              <Text variant="strong">{report[key].verdict}</Text>
            </button>
          ))}
        </div>
        {dimension && <Text color="secondary">{report[dimension].detail}</Text>}
      </section>

      {view === "table" ? <ReportTables report={report} /> : <ReportSummary report={report} />}
      <ResumeFixes report={report} />

      <section className="flex flex-col gap-3">
        <SectionTitle number={6}>Where we start</SectionTitle>
        {report.sequence.length > 0 && (
          <ol className="flex flex-wrap items-center gap-2">
            {report.sequence.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                {i > 0 && <ArrowRightIcon aria-hidden className="size-3.5 text-tertiary" />}
                <Badge color={i === 0 ? "green" : "secondary"}>{s.name}</Badge>
              </li>
            ))}
          </ol>
        )}
        <Text>{report.sequenceReason}</Text>
        <Text variant="strong">Does this assessment and order feel right to you?</Text>
        {changing ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) onChange(note);
            }}
          >
            <Textarea
              autoFocus
              aria-label="What should change?"
              placeholder="What did we get wrong or miss? For example, start with a different role, or experience your CV leaves out."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-24"
            />
            <div className="flex gap-2">
              <Button type="submit" variant="accent" disabled={!note.trim()}>
                Update report
              </Button>
              <Button type="button" variant="transparent" onClick={() => setChanging(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="accent"
              size="large"
              onClick={() =>
                void navigate({ to: "/job/$jobId/apply/bullets", params: { jobId: job.id } })
              }
            >
              {first ? `Start with ${first}` : "Continue to your resume"}
            </Button>
            <Button variant="filled" size="large" onClick={() => setChanging(true)}>
              Change something
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

/** Requirements as rows that open for details. */
function ReportSummary({ report }: { report: FitReport }) {
  const covered = report.requirements.filter((r) => r.coverage === "covered");
  // Biggest gaps first, and must-haves before nice-to-haves within each.
  const gaps = report.requirements
    .filter((r) => r.coverage !== "covered")
    .sort((a, b) => gapOrder(a) - gapOrder(b));

  return (
    <>
      <section className="flex flex-col gap-2">
        <SectionTitle number={4}>Requirements</SectionTitle>
        {covered.length > 0 && (
          <div className="border-y border-separator">
            <DisclosureRow
              icon={<CoverageIcon coverage="covered" />}
              title="Already covered"
              subtitle={
                <Text variant="small" color="secondary">
                  {covered.length} {covered.length === 1 ? "requirement" : "requirements"}
                </Text>
              }
            >
              <div className="flex flex-col divide-y divide-separator">
                {covered.map((r, i) => (
                  <DisclosureRow
                    key={i}
                    title={r.name}
                    subtitle={
                      r.importance === "nice" && (
                        <Text variant="small" color="secondary">
                          Nice to have
                        </Text>
                      )
                    }
                  >
                    <Labelled label="What shows it today">{r.evidence}</Labelled>
                    {r.plan && <Labelled label="What we'll do">{r.plan}</Labelled>}
                  </DisclosureRow>
                ))}
              </div>
            </DisclosureRow>
          </div>
        )}
        {gaps.length > 0 && (
          <>
            <Text variant="small-strong" color="secondary" className="mt-3">
              Needs more proof
            </Text>
            <div className="border-y border-separator divide-y divide-separator">
              {gaps.map((r, i) => (
                <DisclosureRow
                  key={i}
                  icon={<CoverageIcon coverage={r.coverage} />}
                  title={r.name}
                  subtitle={
                    <Text variant="small" color={COVERAGE[r.coverage].color}>
                      {COVERAGE[r.coverage].text}
                      {r.importance === "nice" ? " · Nice to have" : ""}
                    </Text>
                  }
                >
                  <Labelled label="What shows it today">{r.evidence}</Labelled>
                  <Labelled label="What we'll do">{r.plan}</Labelled>
                </DisclosureRow>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

/** The same requirements laid out in full, side by side. */
function ReportTables({ report }: { report: FitReport }) {
  const groups = [
    { title: "Must-have", rows: report.requirements.filter((r) => r.importance === "must") },
    { title: "Nice to have", rows: report.requirements.filter((r) => r.importance === "nice") },
  ].filter((group) => group.rows.length > 0);

  return (
    <>
      <section className="flex flex-col gap-3">
        <SectionTitle number={4}>Requirements</SectionTitle>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {COVERAGES.map((coverage) => (
            <span key={coverage} className="flex items-center gap-1.5">
              <CoverageIcon coverage={coverage} />
              <Text variant="small" color="secondary">
                {COVERAGE[coverage].text}
                {coverage === "missing" ? ", we'll ask you about it" : ""}
              </Text>
            </span>
          ))}
        </div>
        {groups.map((group) => (
          <div key={group.title} className="flex flex-col gap-2">
            <Text as="h3" variant="strong">
              {group.title}
            </Text>
            <ReportTable
              label={`${group.title} requirements`}
              columns={[
                { title: "Requirement", width: "26%" },
                { title: "Status", width: "44px", hidden: true },
                { title: "What shows it today" },
                { title: "What we'll ask or do", width: "30%" },
              ]}
              rows={group.rows.map((r) => [
                r.name,
                <span key="status" role="img" aria-label={COVERAGE[r.coverage].text}>
                  <CoverageIcon coverage={r.coverage} />
                </span>,
                r.evidence,
                r.plan,
              ])}
            />
          </div>
        ))}
      </section>
    </>
  );
}

/** What to change on the CV, always in full: it's the part of the report to act on. */
function ResumeFixes({ report }: { report: FitReport }) {
  if (report.workOn.length === 0) {
    return (
      <section className="flex flex-col gap-2">
        <SectionTitle number={5}>What to fix on your resume</SectionTitle>
        <Text>Nothing stands out. Your CV already shows what this job asks for.</Text>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle number={5}>What to fix on your resume</SectionTitle>
      <ReportTable
        label="What to fix on your resume"
        columns={[{ title: "Where", width: "22%" }, { title: "Weak now" }, { title: "Must show" }]}
        rows={report.workOn.map((w) => [
          <Text key="area" variant="strong">
            {w.area}
          </Text>,
          w.weakNow,
          w.mustShow,
        ])}
      />
    </section>
  );
}

function ReportTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: { title: string; width?: string; hidden?: boolean }[];
  rows: React.ReactNode[][];
}) {
  return (
    <div className="rounded-card border border-separator overflow-x-auto">
      <table aria-label={label} className="w-full min-w-xl table-fixed text-left select-text">
        <thead className="bg-well">
          <tr>
            {columns.map((c) => (
              <th
                key={c.title}
                scope="col"
                style={{ width: c.width }}
                className="px-3 py-2 not-first:border-l border-separator"
              >
                <Text variant="small-strong" className={c.hidden ? "sr-only" : ""}>
                  {c.title}
                </Text>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t border-separator">
              {cells.map((cell, j) => (
                <td key={j} className="px-3 py-2.5 align-top not-first:border-l border-separator">
                  {typeof cell === "string" ? <Text>{cell}</Text> : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function gapOrder(r: ReportRequirement): number {
  return (r.coverage === "missing" ? 0 : 2) + (r.importance === "must" ? 0 : 1);
}

function SectionTitle({ number, children }: { number: number; children: React.ReactNode }) {
  return (
    <Text as="h2" variant="large-strong">
      {number}. {children}
    </Text>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <Text variant="small" color="tertiary">
        {label}
      </Text>
      <Text>{children}</Text>
    </div>
  );
}

async function copyReport(job: JobPosting, report: FitReport) {
  const text = [
    `# ${job.title}${job.company ? ` at ${job.company}` : ""}`,
    "## Bottom line",
    report.standing,
    `## What ${job.company || "this employer"} values`,
    report.employerType ? `**Employer type:** ${report.employerType}` : "",
    report.employerValues ?? report.companyDetails ?? "",
    "## How you fit",
    `**${FIT[report.fit].label}**`,
    (report.fitPoints ?? [report.fitWhy ?? ""]).map((point) => `- ${point}`).join("\n"),
    "## Requirements",
    report.requirements
      .map(
        (r) =>
          `- ${r.name} (${COVERAGE[r.coverage].label}${r.importance === "nice" ? ", nice to have" : ""}): ${r.evidence}`,
      )
      .join("\n"),
    "## What to work on",
    report.workOn.map((w) => `- **${w.area}:** ${w.change} Weak now: ${w.weakNow} Must show: ${w.mustShow}`).join("\n"),
    "## Where to start",
    report.sequenceReason,
  ]
    .filter(Boolean)
    .join("\n\n");
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Report copied", { icon: <CheckIcon className="size-4" /> });
  } catch {
    toast.error("Couldn't copy the report");
  }
}
