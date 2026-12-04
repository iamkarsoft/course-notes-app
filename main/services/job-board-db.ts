/**
 * Job Board database service
 *
 * Persists imported job postings: title/company, the must-have and
 * nice-to-have skill lists (each entry flagged with whether it already
 * matches one of the user's existing topics), and the id of the learning
 * path generated for any skill gaps. Shares the single SQLite connection
 * owned by `courses-db.ts`.
 */

import { randomUUID } from "crypto";
import type { DatabaseSync } from "node:sqlite";

import { getDatabase, recordTombstone } from "./courses-db.js";

export interface JobSkill {
  name: string;
  matched: boolean;
  matchedTopicId: string | null;
  matchedTopicName: string | null;
  /** Id of the corresponding step (matched by name) in the job's linked learning path, if any.
   *  Computed at read time only — never persisted, so it always reflects the path's current state. */
  linkedStepId?: string | null;
  /** Whether that linked step is marked completed. Only meaningful when `linkedStepId` is set. */
  linkedStepCompleted?: boolean;
}

/** A concrete, actionable step to close one requirement gap, suggested by the readiness check. */
export interface JobImprovement {
  skill: string;
  advice: string;
  /** Whether the job's learning path has a step with this skill's name. Computed at read time only — never persisted. */
  addedToPath?: boolean;
  /** Whether that step is completed. Computed at read time only — never persisted. */
  stepCompleted?: boolean;
}

export type JobApplicationStatus = "not_applied" | "applied";

export interface JobPosting {
  id: string;
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  /** Learning path created to cover skill gaps, or null if there were none (or the user excluded them all). */
  pathId: string | null;
  status: JobApplicationStatus;
  /** AI-extracted application instructions (link/email/steps), or empty string if the posting didn't have one. */
  howToApply: string;
  /** AI-drafted improved CV for this job, or empty string if not yet generated. */
  draftCv: string;
  /** AI-drafted cover letter for this job, or empty string if not yet generated. */
  draftCoverLetter: string;
  /** When the posting was archived, or null if it's active. */
  archivedAt: number | null;
  /** Whether the posting is pinned to the top of the job board. */
  pinned: boolean;
  /** AI's "ready to apply" judgment, or null if it hasn't been assessed yet. */
  recommended: boolean | null;
  /** One-to-two sentence explanation for the `recommended` verdict; empty until assessed. */
  recommendedReason: string;
  /** Skills to work on with concrete advice, from the last readiness check. Shrinks as items get added to a learning path. */
  recommendedImprovements: JobImprovement[];
  /** Saved copy of the posting's text (pasted, or read from the link when added), or empty if none was saved. */
  postingText: string;
  /** When `postingText` was saved, or null if there's no copy. */
  postingSavedAt: number | null;
  /** AI-cleaned markdown of just the job from `postingText`, or empty if it hasn't been formatted. */
  postingMarkdown: string;
  /** Full AI explanation behind the `recommended` verdict (markdown); empty until asked for. */
  recommendedDetails: string;
  createdAt: number;
  updatedAt: number;
}

export interface JobPostingInput {
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  pathId: string | null;
  howToApply: string;
  postingText: string;
}

function db(): DatabaseSync {
  return getDatabase();
}

interface JobPostingRow {
  id: string;
  title: string;
  company: string;
  source_url: string | null;
  must_have: string;
  nice_to_have: string;
  path_id: string | null;
  status: string;
  how_to_apply: string;
  draft_cv: string;
  draft_cover_letter: string;
  archived_at: number | null;
  pinned: number;
  recommended: number | null;
  recommended_reason: string;
  recommended_improvements: string;
  posting_text: string | null;
  posting_saved_at: number | null;
  posting_markdown: string | null;
  recommended_details: string | null;
  created_at: number;
  updated_at: number;
}

function mapJobPosting(row: JobPostingRow): JobPosting {
  return {
    id: row.id,
    title: row.title,
    company: row.company,
    sourceUrl: row.source_url ?? null,
    mustHave: JSON.parse(row.must_have) as JobSkill[],
    niceToHave: JSON.parse(row.nice_to_have) as JobSkill[],
    pathId: row.path_id ?? null,
    status: row.status === "applied" ? "applied" : "not_applied",
    howToApply: row.how_to_apply ?? "",
    draftCv: row.draft_cv ?? "",
    draftCoverLetter: row.draft_cover_letter ?? "",
    archivedAt: row.archived_at ?? null,
    pinned: row.pinned === 1,
    recommended:
      row.recommended === null || row.recommended === undefined ? null : row.recommended === 1,
    recommendedReason: row.recommended_reason ?? "",
    recommendedImprovements: JSON.parse(row.recommended_improvements || "[]") as JobImprovement[],
    postingText: row.posting_text ?? "",
    postingSavedAt: row.posting_saved_at ?? null,
    postingMarkdown: row.posting_markdown ?? "",
    recommendedDetails: row.recommended_details ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listJobPostings(): JobPosting[] {
  const rows = db()
    .prepare(
      "SELECT * FROM job_postings WHERE archived_at IS NULL ORDER BY pinned DESC, created_at DESC",
    )
    .all() as unknown as JobPostingRow[];
  return rows.map(mapJobPosting);
}

export function listArchivedJobPostings(): JobPosting[] {
  const rows = db()
    .prepare("SELECT * FROM job_postings WHERE archived_at IS NOT NULL ORDER BY archived_at DESC")
    .all() as unknown as JobPostingRow[];
  return rows.map(mapJobPosting);
}

/**
 * Archives a posting and its learning path, unless another active posting still uses that path.
 * The path takes the posting's exact timestamp, which is how unarchiving recognizes it later.
 */
export function archiveJobPosting(id: string): JobPosting {
  const now = Date.now();
  db()
    .prepare("UPDATE job_postings SET archived_at = ?, updated_at = ? WHERE id = ?")
    .run(now, now, id);
  db()
    .prepare(
      `UPDATE learning_paths SET archived_at = ?, updated_at = ?
       WHERE id = (SELECT path_id FROM job_postings WHERE id = ?)
         AND archived_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM job_postings j WHERE j.path_id = learning_paths.id AND j.archived_at IS NULL
         )`,
    )
    .run(now, now, id);
  return getJobPosting(id);
}

/**
 * Unarchives a posting and brings back its learning path if archiving a posting is what put it
 * there. Paths the user archived separately, and fully completed ones, stay archived.
 */
export function unarchiveJobPosting(id: string): JobPosting {
  const now = Date.now();
  db()
    .prepare(
      `UPDATE learning_paths SET archived_at = NULL, updated_at = ?
       WHERE id = (SELECT path_id FROM job_postings WHERE id = ?)
         AND archived_at IN (SELECT j.archived_at FROM job_postings j WHERE j.path_id = learning_paths.id)
         AND (
           NOT EXISTS (SELECT 1 FROM path_steps s WHERE s.path_id = learning_paths.id)
           OR EXISTS (SELECT 1 FROM path_steps s WHERE s.path_id = learning_paths.id AND s.completed = 0)
         )`,
    )
    .run(now, id);
  db()
    .prepare("UPDATE job_postings SET archived_at = NULL, updated_at = ? WHERE id = ?")
    .run(now, id);
  return getJobPosting(id);
}

/** Pins or unpins a job posting so it appears in the "Pinned" section of the job board. */
export function setJobPostingPinned(id: string, pinned: boolean): JobPosting {
  db()
    .prepare("UPDATE job_postings SET pinned = ?, updated_at = ? WHERE id = ?")
    .run(pinned ? 1 : 0, Date.now(), id);
  return getJobPosting(id);
}

/** Persists the AI's "ready to apply" verdict, its explanation, and the improvement suggestions for a job posting. */
export function setJobPostingRecommendation(
  id: string,
  recommended: boolean,
  reason: string,
  improvements: JobImprovement[],
): JobPosting {
  db()
    .prepare(
      // The explanation belongs to the previous verdict, so it's written again when next opened.
      "UPDATE job_postings SET recommended = ?, recommended_reason = ?, recommended_improvements = ?, recommended_details = '', updated_at = ? WHERE id = ?",
    )
    .run(recommended ? 1 : 0, reason, JSON.stringify(improvements), Date.now(), id);
  return getJobPosting(id);
}

/** Stores the full explanation behind the current readiness verdict. */
export function setJobPostingRecommendationDetails(id: string, details: string): JobPosting {
  db()
    .prepare("UPDATE job_postings SET recommended_details = ?, updated_at = ? WHERE id = ?")
    .run(details, Date.now(), id);
  return getJobPosting(id);
}

/** Updates just the stored improvement suggestions, e.g. after one gets added to a learning path. */
export function setJobPostingImprovements(id: string, improvements: JobImprovement[]): JobPosting {
  db()
    .prepare("UPDATE job_postings SET recommended_improvements = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(improvements), Date.now(), id);
  return getJobPosting(id);
}

/** Links a job posting to a learning path (used when an improvement is added to a path for a posting that didn't have one yet). */
export function setJobPostingPathId(id: string, pathId: string): JobPosting {
  db()
    .prepare("UPDATE job_postings SET path_id = ?, updated_at = ? WHERE id = ?")
    .run(pathId, Date.now(), id);
  return getJobPosting(id);
}

export function getJobPosting(id: string): JobPosting {
  const row = db().prepare("SELECT * FROM job_postings WHERE id = ?").get(id) as
    | JobPostingRow
    | undefined;
  if (!row) {
    throw new Error(`Job posting not found: ${id}`);
  }
  return mapJobPosting(row);
}

export function createJobPosting(input: JobPostingInput): JobPosting {
  const id = randomUUID();
  const now = Date.now();
  db()
    .prepare(
      `INSERT INTO job_postings (id, title, company, source_url, must_have, nice_to_have, path_id, how_to_apply, draft_cv, draft_cover_letter, posting_text, posting_saved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      input.title,
      input.company,
      input.sourceUrl,
      JSON.stringify(input.mustHave),
      JSON.stringify(input.niceToHave),
      input.pathId,
      input.howToApply,
      "",
      "",
      input.postingText,
      input.postingText ? now : null,
      now,
      now,
    );
  return {
    id,
    ...input,
    status: "not_applied",
    draftCv: "",
    draftCoverLetter: "",
    archivedAt: null,
    pinned: false,
    recommended: null,
    recommendedReason: "",
    recommendedImprovements: [],
    postingSavedAt: input.postingText ? now : null,
    postingMarkdown: "",
    recommendedDetails: "",
    createdAt: now,
    updatedAt: now,
  };
}

/** Stores a saved copy of the posting's text so it stays readable if the listing is taken down. */
export function setJobPostingText(id: string, postingText: string): JobPosting {
  const now = Date.now();
  db()
    .prepare(
      "UPDATE job_postings SET posting_text = ?, posting_saved_at = ?, posting_markdown = '', updated_at = ? WHERE id = ?",
    )
    .run(postingText, now, now, id);
  return getJobPosting(id);
}

/** Stores the AI-cleaned markdown version of the posting's saved text. */
export function setJobPostingMarkdown(id: string, postingMarkdown: string): JobPosting {
  db()
    .prepare("UPDATE job_postings SET posting_markdown = ?, updated_at = ? WHERE id = ?")
    .run(postingMarkdown, Date.now(), id);
  return getJobPosting(id);
}

/** Overwrites title/company/requirements/how-to-apply after a (re)extraction — e.g. retrying a link-only posting. */
export function updateJobPostingRequirements(
  id: string,
  input: {
    title: string;
    company: string;
    mustHave: JobSkill[];
    niceToHave: JobSkill[];
    howToApply: string;
  },
): JobPosting {
  db()
    .prepare(
      "UPDATE job_postings SET title = ?, company = ?, must_have = ?, nice_to_have = ?, how_to_apply = ?, updated_at = ? WHERE id = ?",
    )
    .run(
      input.title,
      input.company,
      JSON.stringify(input.mustHave),
      JSON.stringify(input.niceToHave),
      input.howToApply,
      Date.now(),
      id,
    );
  return getJobPosting(id);
}

/**
 * Sets `matched` on every stored skill (must-have and nice-to-have, across every job posting)
 * whose name exactly matches `skillName` — mirrors `path_steps`' cross-path completion sync
 * (same "update every row sharing this name" idea), but for job postings' own skill snapshots.
 * This is what makes ticking a requirement like "Laravel" in one job also tick it off in every
 * other job that lists it, even when that other posting has no learning-path step for it at all.
 */
export function syncSkillMatchAcrossJobs(skillName: string, matched: boolean): void {
  const database = db();
  const rows = database
    .prepare("SELECT id, must_have, nice_to_have FROM job_postings")
    .all() as unknown as Array<{
    id: string;
    must_have: string;
    nice_to_have: string;
  }>;
  const now = Date.now();
  const update = database.prepare(
    "UPDATE job_postings SET must_have = ?, nice_to_have = ?, updated_at = ? WHERE id = ?",
  );
  for (const row of rows) {
    let changed = false;
    const apply = (raw: string): string => {
      const skills = JSON.parse(raw) as JobSkill[];
      const next = skills.map((s) => {
        if (s.name !== skillName || s.matched === matched) return s;
        changed = true;
        return { ...s, matched };
      });
      return changed ? JSON.stringify(next) : raw;
    };
    const nextMustHave = apply(row.must_have);
    const nextNiceToHave = apply(row.nice_to_have);
    if (changed) {
      update.run(nextMustHave, nextNiceToHave, now, row.id);
    }
  }
}

export function setJobPostingStatus(id: string, status: JobApplicationStatus): JobPosting {
  db()
    .prepare("UPDATE job_postings SET status = ?, updated_at = ? WHERE id = ?")
    .run(status, Date.now(), id);
  return getJobPosting(id);
}

/** Persists AI-drafted CV and/or cover letter onto an existing job posting. */
export function saveJobPostingDrafts(
  id: string,
  draftCv: string,
  draftCoverLetter: string,
): JobPosting {
  db()
    .prepare(
      "UPDATE job_postings SET draft_cv = ?, draft_cover_letter = ?, updated_at = ? WHERE id = ?",
    )
    .run(draftCv, draftCoverLetter, Date.now(), id);
  return getJobPosting(id);
}

export function deleteJobPosting(id: string): void {
  db().prepare("DELETE FROM job_postings WHERE id = ?").run(id);
  recordTombstone("jobPosting", id, Date.now());
}
