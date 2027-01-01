import type { BulletWork, FitReport } from "./job-board-api";

export interface QuestionGroup {
  name: string;
  questions: { requirement: string; question: string }[];
}

/**
 * The report's gap questions in the order they're asked: each role or project with its opening
 * question and the gaps it could fill, then whatever none of them covers. Leaves out what approved
 * bullets already settled.
 */
export function questionGroups(report: FitReport, bullets: BulletWork[] = []): QuestionGroup[] {
  const approved = bullets.filter((b) => b.status === "accepted");
  const shown = new Set(approved.flatMap((b) => b.requirements));
  const discussed = new Set(approved.map((b) => b.role));
  const gaps = report.requirements.filter(
    (r) => r.coverage !== "covered" && r.question && !shown.has(r.name),
  );
  const about = (name: string) =>
    gaps
      .filter((r) => r.askAbout === name)
      .map((r) => ({ requirement: r.name, question: r.question }));
  const groups = [
    ...report.sequence.map((s) => ({
      name: s.name,
      questions: [
        ...(s.question.trim() && !discussed.has(s.name) ? [{ requirement: "", question: s.question }] : []),
        ...about(s.name),
      ],
    })),
    { name: "Everything else", questions: about("") },
  ];
  // Answers are stored per question, so the same one is never asked twice.
  const seen = new Set<string>();
  return groups
    .map((group) => ({
      ...group,
      questions: group.questions.filter((q) => !seen.has(q.question) && seen.add(q.question)),
    }))
    .filter((group) => group.questions.length > 0);
}
