/**
 * Job Board orchestration
 *
 * Extracts requirements from a pasted job posting (text or URL), matches
 * them against the user's existing topics, and — when saved — creates a
 * learning path covering any skill gaps the user chose to keep.
 */

import { logger } from "@glaze/core/backend";

import { listTopics } from "./courses-db.js";
import * as pathsDb from "./paths-db.js";
import * as jobBoardDb from "./job-board-db.js";
import type { JobSkill, JobPosting, JobApplicationStatus } from "./job-board-db.js";
import { fetchUrlText } from "./ai-import.js";
import {
  extractJobRequirements,
  matchSkillsToTopics,
  assessJobReadiness,
  explainJobReadiness,
  formatJobPostingMarkdown,
} from "./job-extraction.js";
import { getStoredCv } from "./cv-store.js";

export type { JobPosting, JobSkill, JobApplicationStatus } from "./job-board-db.js";
export { deleteJobPosting } from "./job-board-db.js";
export { saveJobPostingDrafts } from "./job-board-db.js";

export interface PreviewedJobPosting {
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  howToApply: string;
  /** The posting's text as pasted or read from the link, kept so a copy can be saved with the job. */
  postingText: string;
}

/** Longest posting copy kept, matching how much of a posting extraction reads. */
const MAX_POSTING_TEXT_LENGTH = 150000;

export async function previewJobPosting(
  source: "text" | "url",
  value: string,
): Promise<PreviewedJobPosting> {
  const text = source === "url" ? await fetchUrlText(value) : value;
  const sourceUrl = source === "url" ? value : null;

  const extracted = await extractJobRequirements(text);
  const topics = listTopics().map((t) => ({ id: t.id, name: t.name }));
  const allSkillNames = [
    ...extracted.mustHave.map((s) => s.name),
    ...extracted.niceToHave.map((s) => s.name),
  ];
  const matches = await matchSkillsToTopics(allSkillNames, topics);

  const toSkill = (name: string): JobSkill => {
    const matchedTopicId = matches.get(name) ?? null;
    const matchedTopicName = matchedTopicId
      ? (topics.find((t) => t.id === matchedTopicId)?.name ?? null)
      : null;
    return { name, matched: matchedTopicId !== null, matchedTopicId, matchedTopicName };
  };

  return {
    title: extracted.title.trim() || "Job Posting",
    company: extracted.company.trim(),
    sourceUrl,
    mustHave: extracted.mustHave.map((s) => toSkill(s.name)),
    niceToHave: extracted.niceToHave.map((s) => toSkill(s.name)),
    howToApply: extracted.howToApply.trim(),
    postingText: text.trim().slice(0, MAX_POSTING_TEXT_LENGTH),
  };
}

/**
 * A job posting's stored `matched` flags are a one-time snapshot from import.
 * Skills that later get learned via the generated gap-learning-path (steps
 * are named after the skill) should also read as covered, so this overlays
 * live step completion onto the snapshot at read time without persisting it.
 * Also attaches the linked step's id (matched by name) and its own completed
 * state, so the job view can toggle it directly and stay in sync both ways.
 */
function overlayPathCompletion(posting: JobPosting): JobPosting {
  if (!posting.pathId) return posting;

  let stepsByName: Map<string, { id: string; completed: boolean }>;
  try {
    const tree = pathsDb.getPathTree(posting.pathId);
    stepsByName = new Map(tree.steps.map((s) => [s.name, { id: s.id, completed: s.completed }]));
  } catch {
    return posting;
  }

  const overlay = (skill: JobSkill): JobSkill => {
    const linked = stepsByName.get(skill.name);
    if (!linked) return { ...skill, linkedStepId: null, linkedStepCompleted: false };
    return {
      ...skill,
      matched: skill.matched || linked.completed,
      linkedStepId: linked.id,
      linkedStepCompleted: linked.completed,
    };
  };

  return {
    ...posting,
    mustHave: posting.mustHave.map(overlay),
    niceToHave: posting.niceToHave.map(overlay),
    recommendedImprovements: posting.recommendedImprovements.map((item) => ({
      ...item,
      addedToPath: stepsByName.has(item.skill),
      stepCompleted: stepsByName.get(item.skill)?.completed ?? false,
    })),
  };
}

export function listJobPostings(): JobPosting[] {
  return jobBoardDb.listJobPostings().map(overlayPathCompletion);
}

export function listArchivedJobPostings(): JobPosting[] {
  return jobBoardDb.listArchivedJobPostings().map(overlayPathCompletion);
}

export function archiveJobPosting(id: string): JobPosting {
  return overlayPathCompletion(jobBoardDb.archiveJobPosting(id));
}

export function unarchiveJobPosting(id: string): JobPosting {
  return overlayPathCompletion(jobBoardDb.unarchiveJobPosting(id));
}

export function setJobPostingPinned(id: string, pinned: boolean): JobPosting {
  return overlayPathCompletion(jobBoardDb.setJobPostingPinned(id, pinned));
}

/** Runs the AI "ready to apply" check for one posting against the user's stored CV and persists the verdict. */
export async function assessJobPostingReadiness(id: string): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(id);
  const cv = await getStoredCv();
  const { recommended, reason, improvements } = await assessJobReadiness(cv, {
    title: posting.title,
    company: posting.company,
    mustHave: posting.mustHave,
    niceToHave: posting.niceToHave,
    posting: posting.postingMarkdown || posting.postingText,
  });
  return overlayPathCompletion(
    jobBoardDb.setJobPostingRecommendation(id, recommended, reason, improvements),
  );
}

/** Writes and saves the full explanation behind a posting's current readiness verdict. */
export async function explainJobPostingRecommendation(id: string): Promise<JobPosting> {
  const posting = overlayPathCompletion(jobBoardDb.getJobPosting(id));
  if (posting.recommended === null) {
    throw new Error("Check readiness for this job first.");
  }
  const details = await explainJobReadiness(await getStoredCv(), {
    title: posting.title,
    company: posting.company,
    mustHave: posting.mustHave,
    niceToHave: posting.niceToHave,
    posting: posting.postingMarkdown || posting.postingText,
    recommended: posting.recommended,
    reason: posting.recommendedReason,
  });
  // A recheck may have finished meanwhile; don't attach this explanation to a different verdict.
  const current = jobBoardDb.getJobPosting(id);
  if (
    current.recommended !== posting.recommended ||
    current.recommendedReason !== posting.recommendedReason
  ) {
    throw new Error("The readiness check was updated in the meantime. Try again.");
  }
  return overlayPathCompletion(jobBoardDb.setJobPostingRecommendationDetails(id, details));
}

/** Runs the readiness check across every active posting, skipping ones that fail individually rather than aborting the batch. */
export async function assessReadinessForAllJobPostings(): Promise<JobPosting[]> {
  const cv = await getStoredCv();
  if (!cv.trim()) {
    throw new Error("No CV on file. Add your CV in Settings first.");
  }
  const postings = jobBoardDb.listJobPostings();
  const results: JobPosting[] = [];
  for (const posting of postings) {
    try {
      const { recommended, reason, improvements } = await assessJobReadiness(cv, {
        title: posting.title,
        company: posting.company,
        mustHave: posting.mustHave,
        niceToHave: posting.niceToHave,
        posting: posting.postingMarkdown || posting.postingText,
      });
      results.push(
        overlayPathCompletion(
          jobBoardDb.setJobPostingRecommendation(posting.id, recommended, reason, improvements),
        ),
      );
    } catch (error) {
      logger.error("job-board", "Readiness assessment failed for posting", {
        id: posting.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

/**
 * Ensures the posting has a learning path (creating one if needed) with a "Recommended to Learn"
 * section (reused across calls) ready to receive improvement steps.
 */
function ensureImprovementSection(posting: JobPosting): { pathId: string; sectionId: string } {
  let pathId = posting.pathId;
  if (!pathId) {
    const path = pathsDb.createPath(
      `Skills for ${posting.title}${posting.company ? ` at ${posting.company}` : ""}`,
      `Skills to learn for the ${posting.title} role${posting.company ? ` at ${posting.company}` : ""}.`,
      posting.sourceUrl,
    );
    pathId = path.id;
    jobBoardDb.setJobPostingPathId(posting.id, pathId);
  }

  const tree = pathsDb.getPathTree(pathId);
  const section =
    tree.sections.find((s) => s.name === "Recommended to Learn") ??
    pathsDb.createSection(pathId, "Recommended to Learn");
  return { pathId, sectionId: section.id };
}

/**
 * Adds one AI-suggested improvement as a step in the job's linked learning path, creating the path
 * (and a "Recommended to Learn" section) if the posting doesn't have one yet. The item stays in the
 * posting's list and reads back as `addedToPath`; it's never added twice.
 */
export async function addJobPostingImprovementToPath(
  jobId: string,
  skill: string,
  advice: string,
): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(jobId);
  const { pathId, sectionId } = ensureImprovementSection(posting);
  const existing = new Set(pathsDb.getPathTree(pathId).steps.map((s) => s.name));
  if (!existing.has(skill)) {
    pathsDb.createStep(pathId, sectionId, { name: skill, url: "", notes: advice });
  }
  return overlayPathCompletion(jobBoardDb.getJobPosting(jobId));
}

/** Removes one AI-suggested improvement from the posting's list without adding it to any learning path. */
export function dismissJobPostingImprovement(jobId: string, skill: string): JobPosting {
  const posting = jobBoardDb.getJobPosting(jobId);
  const remaining = posting.recommendedImprovements.filter((i) => i.skill !== skill);
  return overlayPathCompletion(jobBoardDb.setJobPostingImprovements(jobId, remaining));
}

/** Adds every AI-suggested improvement not yet in the job's learning path in one go (same target section as the single-item add). */
export async function addAllJobPostingImprovementsToPath(jobId: string): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(jobId);
  if (posting.recommendedImprovements.length === 0) {
    return overlayPathCompletion(posting);
  }

  const { pathId, sectionId } = ensureImprovementSection(posting);
  const existing = new Set(pathsDb.getPathTree(pathId).steps.map((s) => s.name));
  for (const item of posting.recommendedImprovements) {
    if (existing.has(item.skill)) continue;
    pathsDb.createStep(pathId, sectionId, { name: item.skill, url: "", notes: item.advice });
    existing.add(item.skill);
  }

  return overlayPathCompletion(jobBoardDb.getJobPosting(jobId));
}

export function getJobPosting(id: string): JobPosting {
  return overlayPathCompletion(jobBoardDb.getJobPosting(id));
}

/**
 * Toggles one requirement's completion for a job posting. If the skill has a linked
 * learning-path step (the normal case — see `overlayPathCompletion`), that step is completed/
 * uncompleted too, which already syncs across any other path with a same-named step. Either
 * way, every OTHER job posting's stored skill snapshot with the same name is also flipped, so
 * a requirement shared across postings (e.g. "Laravel") reads as covered everywhere the moment
 * it's ticked in one of them — including postings that never got their own path step for it.
 */
export function toggleJobSkill(jobId: string, skillName: string, completed: boolean): JobPosting {
  const overlaid = overlayPathCompletion(jobBoardDb.getJobPosting(jobId));
  const skill = [...overlaid.mustHave, ...overlaid.niceToHave].find((s) => s.name === skillName);
  if (skill?.linkedStepId) {
    // Requirement names are skills (e.g. "Laravel"), so sync the same-named step in every job's
    // gap path — but not in unrelated learning paths, where a shared name may be a different lesson.
    const pathIds = [...jobBoardDb.listJobPostings(), ...jobBoardDb.listArchivedJobPostings()]
      .map((p) => p.pathId)
      .filter((id): id is string => Boolean(id));
    pathsDb.setStepsCompletedByNameInPaths(skillName, pathIds, completed);
  }
  jobBoardDb.syncSkillMatchAcrossJobs(skillName, completed);
  return overlayPathCompletion(jobBoardDb.getJobPosting(jobId));
}

/** Re-runs extraction on a posting's stored link and overwrites its title/company/requirements with the result. */
export async function retryJobPostingExtraction(id: string): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(id);
  if (!posting.sourceUrl) {
    throw new Error("This posting has no link to extract from.");
  }
  const extracted = await previewJobPosting("url", posting.sourceUrl);
  if (!posting.postingText && extracted.postingText) {
    jobBoardDb.setJobPostingText(id, extracted.postingText);
    await formatPostingCopyQuietly(id, extracted.postingText);
  }
  return overlayPathCompletion(
    jobBoardDb.updateJobPostingRequirements(id, {
      title: extracted.title,
      company: extracted.company,
      mustHave: extracted.mustHave,
      niceToHave: extracted.niceToHave,
      howToApply: extracted.howToApply,
    }),
  );
}

/** Reads the posting's link again and saves its text as the job's copy, without changing anything else on the job. */
export async function saveJobPostingCopyFromLink(id: string): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(id);
  if (!posting.sourceUrl) {
    throw new Error("This posting has no link to save a copy from.");
  }
  const text = (await fetchUrlText(posting.sourceUrl)).trim().slice(0, MAX_POSTING_TEXT_LENGTH);
  if (!text) {
    throw new Error("The page didn't have any text to save. The listing may have been taken down.");
  }
  jobBoardDb.setJobPostingText(id, text);
  await formatPostingCopyQuietly(id, text);
  return overlayPathCompletion(jobBoardDb.getJobPosting(id));
}

/** Turns the job's saved page text into a clean markdown copy of just the posting. */
export async function formatJobPostingCopy(id: string): Promise<JobPosting> {
  const posting = jobBoardDb.getJobPosting(id);
  if (!posting.postingText) {
    throw new Error("There's no saved copy of this posting to format.");
  }
  const markdown = await formatJobPostingMarkdown(posting.postingText);
  if (!markdown) {
    throw new Error(
      "Couldn't find a job posting in the saved copy. The listing may have been taken down.",
    );
  }
  return overlayPathCompletion(jobBoardDb.setJobPostingMarkdown(id, markdown));
}

/** Best-effort formatting: on failure the raw copy stays and the job page offers Format Copy. */
async function formatPostingCopyQuietly(id: string, text: string): Promise<void> {
  try {
    const markdown = await formatJobPostingMarkdown(text);
    if (markdown) jobBoardDb.setJobPostingMarkdown(id, markdown);
  } catch (error) {
    logger.error("job-board", "Posting copy formatting failed", {
      id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export function setJobPostingStatus(id: string, status: JobApplicationStatus): JobPosting {
  return overlayPathCompletion(jobBoardDb.setJobPostingStatus(id, status));
}

export interface SaveJobPostingInput {
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  /** Names of unmatched skills the user wants included in the generated learning path. */
  includedGapSkills: string[];
  howToApply: string;
  postingText: string;
}

/** Persists a (possibly user-edited) preview, creating a learning path for any unmatched skills the user kept included. */
export async function saveJobPosting(input: SaveJobPostingInput): Promise<JobPosting> {
  const gapMustHave = input.mustHave.filter(
    (s) => !s.matched && input.includedGapSkills.includes(s.name),
  );
  const gapNiceToHave = input.niceToHave.filter(
    (s) => !s.matched && input.includedGapSkills.includes(s.name),
  );

  let pathId: string | null = null;
  if (gapMustHave.length > 0 || gapNiceToHave.length > 0) {
    const pathName = `Skills for ${input.title}${input.company ? ` at ${input.company}` : ""}`;
    const path = pathsDb.createPath(
      pathName,
      `Skills to learn for the ${input.title} role${input.company ? ` at ${input.company}` : ""}.`,
      input.sourceUrl,
    );
    pathId = path.id;

    if (gapMustHave.length > 0) {
      const section = pathsDb.createSection(path.id, "Must-have");
      for (const skill of gapMustHave) {
        pathsDb.createStep(path.id, section.id, { name: skill.name, url: "", notes: "" });
      }
    }
    if (gapNiceToHave.length > 0) {
      const section = pathsDb.createSection(path.id, "Good-to-have");
      for (const skill of gapNiceToHave) {
        pathsDb.createStep(path.id, section.id, { name: skill.name, url: "", notes: "" });
      }
    }
  }

  const posting = jobBoardDb.createJobPosting({
    title: input.title,
    company: input.company,
    sourceUrl: input.sourceUrl,
    mustHave: input.mustHave,
    niceToHave: input.niceToHave,
    pathId,
    howToApply: input.howToApply,
    postingText: input.postingText.trim().slice(0, MAX_POSTING_TEXT_LENGTH),
  });

  // Best-effort, alongside the readiness check below: format the saved copy into clean markdown.
  const formatting = posting.postingText
    ? formatPostingCopyQuietly(posting.id, posting.postingText)
    : Promise.resolve();

  // Best-effort: tag the new posting with a readiness verdict right away if a CV is on file.
  // Never blocks or fails the save itself.
  try {
    const cv = await getStoredCv();
    if (cv.trim()) {
      const { recommended, reason, improvements } = await assessJobReadiness(cv, {
        title: posting.title,
        company: posting.company,
        mustHave: posting.mustHave,
        niceToHave: posting.niceToHave,
        posting: posting.postingMarkdown || posting.postingText,
      });
      await formatting;
      return jobBoardDb.setJobPostingRecommendation(posting.id, recommended, reason, improvements);
    }
  } catch (error) {
    logger.error("job-board", "Readiness assessment failed during save", {
      id: posting.id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
  await formatting;
  return jobBoardDb.getJobPosting(posting.id);
}
