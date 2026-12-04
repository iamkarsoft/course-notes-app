// Typed IPC client for the job board backend handlers.

export type JobApplicationStatus = "not_applied" | "applied";

export interface JobSkill {
  name: string;
  matched: boolean;
  matchedTopicId: string | null;
  matchedTopicName: string | null;
  /** Id of the corresponding step (matched by name) in the job's linked learning path, if any. */
  linkedStepId?: string | null;
  /** Whether that linked step is marked completed. Only meaningful when `linkedStepId` is set. */
  linkedStepCompleted?: boolean;
}

/** A concrete, actionable step to close one requirement gap, suggested by the readiness check. */
export interface JobImprovement {
  skill: string;
  advice: string;
  /** Whether the job's learning path already has a step for this skill. */
  addedToPath?: boolean;
  /** Whether that step is completed. */
  stepCompleted?: boolean;
}

export interface JobPosting {
  id: string;
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  pathId: string | null;
  status: JobApplicationStatus;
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
  /** Skills to work on with concrete advice, from the last readiness check. Items already added to the learning path stay listed with `addedToPath`. */
  recommendedImprovements: JobImprovement[];
  /** Saved copy of the posting's text, or empty if none was saved. */
  postingText: string;
  /** When `postingText` was saved, or null if there's no copy. */
  postingSavedAt: number | null;
  /** AI-cleaned markdown of just the job, or empty if the copy hasn't been formatted. */
  postingMarkdown: string;
  /** Full AI explanation behind the `recommended` verdict (markdown); empty until asked for. */
  recommendedDetails: string;
  createdAt: number;
  updatedAt: number;
}

export interface PreviewedJobPosting {
  title: string;
  company: string;
  sourceUrl: string | null;
  mustHave: JobSkill[];
  niceToHave: JobSkill[];
  howToApply: string;
  postingText: string;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const jobBoardApi = {
  list(): Promise<JobPosting[]> {
    return invoke<JobPosting[]>("jobBoard:list");
  },

  get(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:get", id);
  },

  delete(id: string): Promise<void> {
    return invoke<void>("jobBoard:delete", id);
  },

  listArchived(): Promise<JobPosting[]> {
    return invoke<JobPosting[]>("jobBoard:listArchived");
  },

  archive(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:archive", id);
  },

  unarchive(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:unarchive", id);
  },

  setPinned(id: string, pinned: boolean): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:setPinned", { id, pinned });
  },

  /** Runs the AI "ready to apply" check for one posting against the stored CV. */
  assessReadiness(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:assessReadiness", id);
  },

  /** Runs the readiness check across every active posting. */
  assessReadinessForAll(): Promise<JobPosting[]> {
    return invoke<JobPosting[]>("jobBoard:assessReadinessForAll");
  },

  /** Adds one suggested improvement to the posting's learning path (creating it if needed). */
  addImprovementToPath(id: string, skill: string, advice: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:addImprovementToPath", { id, skill, advice });
  },

  /** Adds every remaining suggested improvement to the posting's learning path in one go (creating it if needed). */
  addAllImprovementsToPath(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:addAllImprovementsToPath", id);
  },

  /** Dismisses one suggested improvement without adding it to any learning path. */
  dismissImprovement(id: string, skill: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:dismissImprovement", { id, skill });
  },

  /** Re-runs extraction on a posting's stored link and overwrites its title/company/requirements. */
  retryExtraction(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:retryExtraction", id);
  },

  /** Extracts requirements from a pasted job posting (text or URL) and matches them against existing topics, without saving. */
  preview(source: "text" | "url", value: string): Promise<PreviewedJobPosting> {
    return invoke<PreviewedJobPosting>("jobBoard:preview", { source, value });
  },

  create(payload: {
    title: string;
    company: string;
    sourceUrl: string | null;
    mustHave: JobSkill[];
    niceToHave: JobSkill[];
    includedGapSkills: string[];
    howToApply: string;
    postingText?: string;
  }): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:create", payload);
  },

  /** Reads the posting's link and saves its text as the job's copy. */
  savePostingCopy(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:savePostingCopy", id);
  },

  /** Writes and saves the full explanation behind the job's current readiness verdict. */
  explainRecommendation(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:explainRecommendation", id);
  },

  /** Formats the saved copy into clean markdown of just the job. */
  formatPostingCopy(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:formatPostingCopy", id);
  },

  setStatus(id: string, status: JobApplicationStatus): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:setStatus", { id, status });
  },

  /** Toggles one requirement's completion; also flips it on every other job posting listing the same skill name. */
  toggleSkill(id: string, skillName: string, completed: boolean): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:toggleSkill", { id, skillName, completed });
  },

  /** Persists AI-drafted CV and/or cover letter onto a job posting. */
  saveDrafts(id: string, draftCv: string, draftCoverLetter: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:saveDrafts", { id, draftCv, draftCoverLetter });
  },

  /** Writes a draft's markdown content to a file path (picked via the native save dialog). */
  exportDraft(filePath: string, content: string): Promise<{ filePath: string }> {
    return invoke<{ filePath: string }>("jobBoard:exportDraft", { filePath, content });
  },
};
