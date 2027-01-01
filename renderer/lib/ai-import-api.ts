// Typed IPC client for the AI import backend handlers.

export interface ExtractedLesson {
  name: string;
  type: "markdown" | "link";
  content: string;
  tags: string[];
}

export interface ExtractedChapter {
  name: string;
  lessons: ExtractedLesson[];
}

export interface ExtractedPlan {
  topicName: string;
  topicDescription: string;
  chapters: ExtractedChapter[];
  looseLessons: ExtractedLesson[];
}

export interface ListedCourse {
  name: string;
  url: string;
}

export interface CourseListing {
  /** Site or company offering the courses, e.g. "Laracasts". */
  provider: string;
  courses: ListedCourse[];
}

export interface ImageInput {
  data: string;
  mimeType: string;
}

export interface ExtractedRoadmapStep {
  name: string;
  url: string;
}

export interface ExtractedRoadmapSection {
  name: string;
  steps: ExtractedRoadmapStep[];
}

export interface ExtractedRoadmap {
  pathName: string;
  pathDescription: string;
  sections: ExtractedRoadmapSection[];
  looseSteps: ExtractedRoadmapStep[];
}

/** Plain-data view of a learning path passed to the backend for blog-post compilation. */
export interface PathSource {
  name: string;
  description: string;
  sourceUrl: string | null;
  sections: Array<{ name: string; steps: Array<{ name: string; url: string; notes: string }> }>;
  looseSteps: Array<{ name: string; url: string; notes: string }>;
}

/** Plain-data view of a topic's learning content passed to the backend for a CV-ready skills summary. */
export interface TopicSkillsSource {
  name: string;
  description: string;
  courses: Array<{ name: string; provider: string; notes: string; completed: boolean }>;
  chapters: Array<{
    name: string;
    notes: string;
    lessons: Array<{ name: string; tags: string[]; notes: string; completed: boolean }>;
  }>;
  looseLessons: Array<{ name: string; tags: string[]; notes: string; completed: boolean }>;
}

export interface PathSkillsStepInput {
  name: string;
  notes: string;
  completed: boolean;
  subSteps: Array<{ name: string; notes: string; completed: boolean }>;
}

/** Plain-data view of a learning path's steps passed to the backend for a CV-ready skills summary. */
export interface PathSkillsSource {
  name: string;
  description: string;
  sections: Array<{ name: string; steps: PathSkillsStepInput[] }>;
  looseSteps: PathSkillsStepInput[];
}

/** Plain-data view of a job posting passed to the backend for CV/cover-letter drafting. */
export interface JobDraftSource {
  title: string;
  company: string;
  mustHave: string[];
  niceToHave: string[];
  howToApply: string;
  /** The saved posting itself, so drafts can follow its wording. */
  posting?: string;
  /** Requirements the user has studied in the app. */
  studiedSkills?: string[];
  /** What the user told the app beyond their CV while filling this application's gaps. */
  confirmedFacts?: string;
}

export interface JobDraftResult {
  improvedCv: string;
  coverLetter: string;
}

function invoke<T>(channel: string, arg?: unknown): Promise<T> {
  return window.glazeAPI.glaze.ipc.invoke(channel, arg) as Promise<T>;
}

export const aiImportApi = {
  extract(source: "text" | "url", value: string): Promise<ExtractedPlan> {
    return invoke<ExtractedPlan>("aiImport:extract", { source, value });
  },

  /** Reads a page that lists courses and returns each course with its own link. */
  findCourses(url: string): Promise<CourseListing> {
    return invoke<CourseListing>("aiImport:findCourses", url);
  },

  extractFromImages(images: ImageInput[]): Promise<ExtractedPlan> {
    return invoke<ExtractedPlan>("aiImport:extract", { source: "images", images });
  },

  /** Extract a roadmap (sections of steps). For "pdf", value is a local file path. */
  extractRoadmap(source: "text" | "url" | "pdf", value: string): Promise<ExtractedRoadmap> {
    return invoke<ExtractedRoadmap>("aiImport:extractRoadmap", { source, value });
  },

  /** Reads a PDF file from disk and returns its extracted text. Used for CV import. */
  extractPdfText(filePath: string): Promise<string> {
    return invoke<string>("aiImport:extractPdfText", filePath);
  },

  /** Rewrites a blog post's markdown content via Claude to make it a better-written article. */
  rephraseContent(
    title: string,
    content: string,
    variables: { name: string; value: string }[] = [],
  ): Promise<string> {
    return invoke<string>("aiImport:rephraseContent", { title, content, variables });
  },

  /** Tidies and formats markdown content via Claude — normalizes headings, lists,
   *  spacing, and code fences without rewriting the prose. Used by every editor's
   *  "Format" action. */
  formatContent(content: string): Promise<string> {
    return invoke<string>("aiImport:formatContent", { content });
  },

  /** Generates fresh study notes for a path step (when notes is empty) or rewrites existing
   *  step notes to be clearer and better organized. */
  rephraseStepNotes(stepName: string, stepUrl: string | null, notes: string): Promise<string> {
    return invoke<string>("aiImport:rephraseStepNotes", { stepName, stepUrl, notes });
  },

  /** Suggests values for template variables with no user-defined value, inferred from their names and the post. */
  suggestTemplateVariables(
    names: string[],
    postTitle: string,
    postContent: string,
  ): Promise<{ name: string; value: string }[]> {
    return invoke<{ name: string; value: string }[]>("aiImport:suggestTemplateVariables", {
      names,
      postTitle,
      postContent,
    });
  },

  /** Compiles a learning path's notes into a single markdown blog post via the AI. */
  compilePathToBlogPost(source: PathSource): Promise<{ title: string; content: string }> {
    return invoke<{ title: string; content: string }>("aiImport:compilePathToBlogPost", source);
  },

  /** Summarizes a topic's completed courses/chapters/lessons into a CV/skills-ready markdown blurb. */
  summarizeTopicSkills(source: TopicSkillsSource): Promise<string> {
    return invoke<string>("aiImport:summarizeTopicSkills", source);
  },

  /** Summarizes a learning path's completed steps into a CV/skills-ready markdown blurb. */
  summarizePathSkills(source: PathSkillsSource): Promise<string> {
    return invoke<string>("aiImport:summarizePathSkills", source);
  },

  /** Drafts an improved CV and a tailored cover letter from the user's stored CV + a job posting. */
  draftJobApplication(cv: string, job: JobDraftSource): Promise<JobDraftResult> {
    return invoke<JobDraftResult>("aiImport:draftJobApplication", { cv, job });
  },
};
