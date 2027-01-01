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

/** Where the user is with a role, from the application plan. */
export type ApplicationStage =
  | "about_to_apply"
  | "applied"
  | "screening"
  | "interviewing"
  | "offer"
  | "closed";

export type PlanItemKind =
  | "resume"
  | "cover_letter"
  | "questions"
  | "materials"
  | "screening"
  | "interviews"
  | "outreach"
  | "custom";

export type PlanItemNeed = "needed" | "optional" | "not_mentioned" | "not_needed";

/** One thing an application needs. The standard ones use their kind as id; custom ones get a UUID. */
export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  title: string;
  need: PlanItemNeed;
  note: string;
  /** Specifics quoted from the posting, such as the questions it asks. */
  details: string[];
  done: boolean;
}

export type RequirementCoverage = "covered" | "partial" | "missing";

export interface ReportRequirement {
  name: string;
  importance: "must" | "nice";
  coverage: RequirementCoverage;
  /** What the CV and earlier answers show today. */
  evidence: string;
  /** What will be asked or done: closing a gap, or making covered experience easier to see. */
  plan: string;
  /** What to ask the candidate about a gap; empty when covered. */
  question: string;
  /** Name of the `sequence` entry to ask about it under, or empty when none fits. */
  askAbout: string;
}

export interface FitDimension {
  verdict: string;
  detail: string;
}

/** The audit of the candidate's experience against one role. */
export interface FitReport {
  createdAt: number;
  /** What kind of employer it is, in a few words. Like the other optional fields, absent in older reports. */
  employerType?: string;
  /** What the employer cares about in this role, and what the CV should make easy to see. */
  employerValues?: string;
  fit: "strong" | "transferable" | "stretch";
  /** The bottom line: strongest matches, then the CV's main problem for this job. */
  standing: string;
  fitPoints?: string[];
  /** Older reports only: what `employerValues` and `fitPoints` replaced. */
  companyDetails?: string;
  fitWhy?: string;
  role: FitDimension;
  industry: FitDimension;
  level: FitDimension;
  requirements: ReportRequirement[];
  /** CV sections or roles to fix: the change in short, what's weak now, and what it must show. */
  workOn: { area: string; change: string; weakNow: string; mustShow: string }[];
  /** Past roles or projects to go through, in order, each with an opening question. */
  sequence: { name: string; question: string }[];
  sequenceReason: string;
}

/** Something the candidate told the app while filling gaps. Unique per question within a job. */
export interface ApplicationAnswer {
  /** The requirement it's evidence for, or empty for a role's opening question. */
  requirement: string;
  question: string;
  answer: string;
}

/** One CV bullet being improved for a job, step by step. Fields fill in as the user goes. */
export interface BulletWork {
  id: string;
  /** The report's role or project it was picked for. Stays the same if another bullet is chosen. */
  group: string;
  /** Employer or project the bullet itself is under. */
  role: string;
  /** The bullet as it is in the CV, or empty when the user is adding a new one. */
  original: string;
  /** Requirements of the job it can show. */
  requirements: string[];
  /** Other CV bullets that could show the same requirements. */
  alternatives: { role: string; text: string; note: string }[];
  /** What the AI thinks happened, with its guesses and the job's own terms marked; empty until asked for. */
  story: { text: string; guessed: boolean; keyTerm: boolean }[];
  metrics: { label: string; detail: string; question: string }[];
  /** Asked when the user has no result to give. */
  scaleQuestion: string;
  /** The story once the user has confirmed or corrected it. */
  confirmed: string;
  /** The result they chose to measure (empty label: none), or null if not chosen yet. */
  metric: { label: string; question: string } | null;
  /** Their answer to the metric's question; empty if skipped. */
  measure: string;
  /** Results given before the user chose to add another one. */
  results: { label: string; question: string; answer: string }[];
  /** Figures left out of the rewrite because another approved bullet already shows them. */
  repeated: string[];
  rewrite: string;
  needsNumber: boolean;
  status: "todo" | "accepted" | "skipped";
}

/** A cover letter being worked out with the user, step by step. Fields fill in as they go. */
export interface LetterWork {
  createdAt: number;
  /** The company site that was read, or empty if the user went without one. */
  website: string;
  /** Why the site couldn't be read, or empty. */
  siteError: string;
  /** What the company says about itself. `source` is the page it's on, or empty for the saved posting. */
  facts: { label: string; text: string; source: string }[];
  /** Where the candidate's experience meets what the company does; inferred. */
  overlaps: string[];
  /** Kinds of personal connection to choose from, with what was found for each. */
  angles: { label: string; note: string }[];
  connectionExample: string;
  /** How this job's level compares with the candidate's. */
  level: "below" | "same" | "above";
  levelNote: string;
  levelQuestion: string;
  levelExamples: string[];
  /** Work the letter could use as proof, best first. */
  snippets: { title: string; role: string; text: string; why: string }[];
  /** Where the user found the job; empty if they'd rather not say. */
  foundVia: string;
  /** Their connection as written up from their own words, before they've agreed to it. */
  recorded: string;
  /** The connection they agreed to (empty: none), or null if not settled yet. */
  connection: string | null;
  /** Why they want this job at this level (empty: left out), or null if not settled yet. */
  reason: string | null;
  /** Positions in `snippets` of the ones to use. */
  chosen: number[];
  snippetsAgreed: boolean;
  openings: { title: string; text: string; basis: string }[];
  plan: { part: string; text: string }[];
  /** The letter in `draftCoverLetter` was written from this. */
  written: boolean;
}

export type PieceKind = "plan" | "analysis" | "prototype";

export interface OutreachPerson {
  id: string;
  name: string;
  role: string;
  why: string;
  /** Page they were found on, or empty if the user added them. */
  url: string;
  /** Only ever one published on that page or typed by the user, or empty. */
  email: string;
  /** Their name was seen on that page, or the user added them. */
  confirmed: boolean;
}

export interface OutreachEmail {
  id: string;
  personId: string;
  followUp: boolean;
  subject: string;
  body: string;
  /** When the user said they sent it, or null. */
  sentAt: number | null;
}

/** Contacting people at the company, optionally with a small piece of work made for them. */
export interface OutreachWork {
  createdAt: number;
  /** Whether the user is making something for them first. */
  making: boolean;
  /** What the user knows about the company that isn't public. */
  notes: string;
  brief: {
    problems: { title: string; detail: string; sources: string[] }[];
    background: { label: string; text: string; source: string }[];
    sources: { title: string; url: string }[];
  } | null;
  piece: {
    /** Position in the brief's problems. */
    problem: number;
    kind: PieceKind;
    title: string;
    draft: string;
    /** Things only the user can add. */
    judgment: string[];
  } | null;
  /** Where the finished work can be seen, or empty. */
  workLink: string;
  /** The user has moved on to finding people. */
  reaching: boolean;
  people: OutreachPerson[];
  /** What the last search for people came to, or empty. */
  peopleNote: string;
  emails: OutreachEmail[];
}

export interface JobApplication {
  stage: ApplicationStage;
  plan: PlanItem[];
  /** Why the posting couldn't be checked for the plan, or empty when it was. */
  planError: string;
  planConfirmed: boolean;
  /** Application page or mailto: link found in the posting, or null. */
  applyUrl: string | null;
  report: FitReport | null;
  answers: ApplicationAnswer[];
  /** Corrections the candidate gave after reading a report. */
  notes: string[];
  /** CV bullets picked for this job. Absent until the user starts on them. */
  bullets?: BulletWork[];
  /** `createdAt` of the report the bullets were picked for. */
  bulletsFor?: number;
  /** Absent until the user starts on the cover letter. */
  letter?: LetterWork;
  /** Absent until the user starts on outreach. */
  outreach?: OutreachWork;
}

/** What the user can change on a bullet directly. `restart` goes back to its first step; `anotherResult` to
 * choosing a result, keeping the ones given. */
export interface BulletChange {
  confirmed?: string;
  metric?: { label: string; question: string };
  rewrite?: string;
  status?: BulletWork["status"];
  restart?: boolean;
  anotherResult?: boolean;
}

/** What the user can settle on a letter directly. `reopen` goes back to a step, and what follows from it. */
export interface LetterChange {
  connection?: string;
  reason?: string;
  chosen?: number[];
  reopen?: "connection" | "reason" | "snippets";
  restart?: boolean;
}

/** What the user can change on their outreach directly. */
export interface OutreachChange {
  making?: boolean;
  reaching?: boolean;
  notes?: string;
  workLink?: string;
  /** New text for the piece of work. */
  draft?: string;
  /** Goes back to choosing a problem, dropping the piece. */
  repick?: boolean;
  /** Drops the research so it's done again. */
  redo?: boolean;
  addPerson?: { name: string; role: string; email: string };
  setEmailAddress?: { personId: string; email: string };
  removePerson?: string;
  email?: { id: string; subject: string; body: string };
  sent?: { id: string; sent: boolean };
}

/** Progress of a report build; both null when none is running. */
export interface ReportStatus {
  step: "gathering" | "matching" | "writing" | null;
  error: string | null;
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
  /** Application plan, fit report and answers, or null if the user hasn't started applying. */
  application: JobApplication | null;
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

  /** Checks the posting for what applying involves and saves the plan. Returns the existing plan if it already worked. */
  createPlan(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:createPlan", id);
  },

  confirmPlan(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:confirmPlan", id);
  },

  setStage(id: string, stage: ApplicationStage): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:setStage", { id, stage });
  },

  addPlanItem(id: string, title: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:addPlanItem", { id, title });
  },

  updatePlanItem(
    id: string,
    itemId: string,
    change: { need?: PlanItemNeed; done?: boolean },
  ): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:updatePlanItem", { id, itemId, ...change });
  },

  removePlanItem(id: string, itemId: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:removePlanItem", { id, itemId });
  },

  /**
   * Starts building the fit report in the background and returns at once. Without `rebuild` it does
   * nothing when a report exists. `note` is a correction to take into account.
   */
  startReport(id: string, options: { rebuild?: boolean; note?: string } = {}): Promise<ReportStatus> {
    return invoke<ReportStatus>("jobBoard:startReport", { id, ...options });
  },

  reportStatus(id: string): Promise<ReportStatus> {
    return invoke<ReportStatus>("jobBoard:reportStatus", id);
  },

  /** Saves answers to gap questions. A blank answer removes the saved one. */
  saveAnswers(id: string, answers: ApplicationAnswer[]): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:saveAnswers", { id, answers });
  },

  /** Picks the CV bullets to improve. Returns the saved ones if they're for the current report. */
  planBullets(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:planBullets", id);
  },

  /** Works on another CV bullet instead, chosen from the bullet's alternatives. */
  swapBullet(id: string, bulletId: string, text: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:swapBullet", { id, bulletId, text });
  },

  /** Works out what happened behind a bullet. With `written`, starts a new bullet from the user's own words. */
  bulletStory(id: string, bulletId: string, written?: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:bulletStory", { id, bulletId, written });
  },

  updateBullet(id: string, bulletId: string, change: BulletChange): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:updateBullet", { id, bulletId, change });
  },

  /** Rewrites a bullet from the confirmed story and the user's answer about its result. */
  rewriteBullet(id: string, bulletId: string, measure: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:rewriteBullet", { id, bulletId, measure });
  },

  /** Starts a cover letter: reads the company's site (if given) and matches it with the user's experience. */
  researchLetter(id: string, website: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:letterResearch", { id, website });
  },

  /** Writes up the user's connection to the company from their own words, for them to check. */
  recordConnection(
    id: string,
    input: { picked: string[]; context: string; foundVia: string },
  ): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:letterConnection", { id, ...input });
  },

  updateLetter(id: string, change: LetterChange): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:letterUpdate", { id, change });
  },

  /** Suggests ways to open the letter and a plan for the rest. */
  suggestOpenings(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:letterOpenings", id);
  },

  /** Writes the letter and saves it as the job's cover letter draft. */
  writeLetter(id: string, opening: string, planNote: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:letterWrite", { id, opening, planNote });
  },

  /** Starts outreach, with or without making something for the company first. */
  startOutreach(id: string, making: boolean): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachStart", { id, making });
  },

  /** Searches the web for the problems the company is working on. Keeps research already done. */
  researchOutreach(id: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachResearch", id);
  },

  /** Drafts a small piece of work on one of the problems found. */
  draftPiece(id: string, problem: number, kind: PieceKind): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachPiece", { id, problem, kind });
  },

  /** Searches the web for people to contact; `ask` names a particular role. */
  findPeople(id: string, ask: string): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachPeople", { id, ask });
  },

  writeOutreachEmail(id: string, personId: string, followUp: boolean): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachEmail", { id, personId, followUp });
  },

  updateOutreach(id: string, change: OutreachChange): Promise<JobPosting> {
    return invoke<JobPosting>("jobBoard:outreachUpdate", { id, change });
  },

  /** Everything the user has told the app beyond their CV, for use in drafts of this job. */
  confirmedFacts(id: string): Promise<string> {
    return invoke<string>("jobBoard:confirmedFacts", id);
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
