/**
 * AI import IPC handlers
 *
 * Thin boundary layer for the "Import Learning Plan" feature: API key
 * management and the extract-from-text/URL flow. Channels namespaced
 * `aiImport:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import { getDraftPrompts } from "../services/cv-store.js";

import {
  fetchUrlText,
  findCoursesOnPage,
  type CourseListing,
  extractLearningPlan,
  extractLearningPlanFromImages,
  extractRoadmap,
  extractPdfText,
  rephraseContent,
  formatContent,
  rephraseStepNotes,
  suggestTemplateVariableValues,
  compilePathToBlogPost,
  summarizeTopicSkills,
  summarizePathSkills,
  draftJobApplication,
  type ExtractedPlan,
  type ExtractedRoadmap,
  type ImageInput,
  type PathSource,
  type PathSkillsSource,
  type PathSkillsStepInput,
  type RephraseVariable,
  type SuggestedVariable,
  type TopicSkillsSource,
  type JobDraftSource,
  type JobDraftResult,
} from "../services/ai-import.js";

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("Expected an object argument");
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value.trim();
}

function parseVariables(value: unknown): RephraseVariable[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      const raw = asRecord(item);
      return {
        name: typeof raw.name === "string" ? raw.name : "",
        value: typeof raw.value === "string" ? raw.value : "",
      };
    })
    .filter((variable) => variable.name.trim() !== "");
}

function requireImages(value: unknown): ImageInput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Missing or invalid "images"');
  }
  return value.map((item) => {
    const raw = asRecord(item);
    if (typeof raw.data !== "string" || raw.data.trim() === "") {
      throw new Error('Missing or invalid "images[].data"');
    }
    if (typeof raw.mimeType !== "string" || raw.mimeType.trim() === "") {
      throw new Error('Missing or invalid "images[].mimeType"');
    }
    return { data: raw.data, mimeType: raw.mimeType };
  });
}

function toStepSource(raw: unknown): { name: string; url: string; notes: string } {
  const rec = asRecord(raw);
  return {
    name: typeof rec.name === "string" ? rec.name : "",
    url: typeof rec.url === "string" ? rec.url : "",
    notes: typeof rec.notes === "string" ? rec.notes : "",
  };
}

function toLessonSource(raw: unknown): {
  name: string;
  tags: string[];
  notes: string;
  completed: boolean;
} {
  const rec = asRecord(raw);
  return {
    name: typeof rec.name === "string" ? rec.name : "",
    tags: Array.isArray(rec.tags) ? rec.tags.filter((t): t is string => typeof t === "string") : [],
    notes: typeof rec.notes === "string" ? rec.notes : "",
    completed: rec.completed === true,
  };
}

function toTopicSkillsSource(value: unknown): TopicSkillsSource {
  const raw = asRecord(value);
  const courses = Array.isArray(raw.courses)
    ? raw.courses.map((course) => {
        const c = asRecord(course);
        return {
          name: typeof c.name === "string" ? c.name : "",
          provider: typeof c.provider === "string" ? c.provider : "",
          notes: typeof c.notes === "string" ? c.notes : "",
          completed: c.completed === true,
        };
      })
    : [];
  const chapters = Array.isArray(raw.chapters)
    ? raw.chapters.map((chapter) => {
        const c = asRecord(chapter);
        return {
          name: typeof c.name === "string" ? c.name : "",
          notes: typeof c.notes === "string" ? c.notes : "",
          lessons: Array.isArray(c.lessons) ? c.lessons.map(toLessonSource) : [],
        };
      })
    : [];
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    description: typeof raw.description === "string" ? raw.description : "",
    courses,
    chapters,
    looseLessons: Array.isArray(raw.looseLessons) ? raw.looseLessons.map(toLessonSource) : [],
  };
}

function toPathSkillsStep(raw: unknown): PathSkillsStepInput {
  const rec = asRecord(raw);
  return {
    name: typeof rec.name === "string" ? rec.name : "",
    notes: typeof rec.notes === "string" ? rec.notes : "",
    completed: rec.completed === true,
    subSteps: Array.isArray(rec.subSteps)
      ? rec.subSteps.map((sub) => {
          const s = asRecord(sub);
          return {
            name: typeof s.name === "string" ? s.name : "",
            notes: typeof s.notes === "string" ? s.notes : "",
            completed: s.completed === true,
          };
        })
      : [],
  };
}

function toPathSkillsSource(value: unknown): PathSkillsSource {
  const raw = asRecord(value);
  const sections = Array.isArray(raw.sections)
    ? raw.sections.map((section) => {
        const s = asRecord(section);
        return {
          name: typeof s.name === "string" ? s.name : "",
          steps: Array.isArray(s.steps) ? s.steps.map(toPathSkillsStep) : [],
        };
      })
    : [];
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    description: typeof raw.description === "string" ? raw.description : "",
    sections,
    looseSteps: Array.isArray(raw.looseSteps) ? raw.looseSteps.map(toPathSkillsStep) : [],
  };
}

function toPathSource(value: unknown): PathSource {
  const raw = asRecord(value);
  const sections = Array.isArray(raw.sections)
    ? raw.sections.map((section) => {
        const s = asRecord(section);
        return {
          name: typeof s.name === "string" ? s.name : "",
          steps: Array.isArray(s.steps) ? s.steps.map(toStepSource) : [],
        };
      })
    : [];
  return {
    name: typeof raw.name === "string" ? raw.name : "",
    description: typeof raw.description === "string" ? raw.description : "",
    sourceUrl:
      typeof raw.sourceUrl === "string" && raw.sourceUrl.trim() !== "" ? raw.sourceUrl : null,
    sections,
    looseSteps: Array.isArray(raw.looseSteps) ? raw.looseSteps.map(toStepSource) : [],
  };
}

export function registerAiImportHandlers(): void {
  ipcMain.handle("aiImport:extract", async (_event, arg: unknown): Promise<ExtractedPlan> => {
    const raw = asRecord(arg);
    const source = raw.source === "url" ? "url" : raw.source === "images" ? "images" : "text";
    try {
      if (source === "images") {
        return await extractLearningPlanFromImages(requireImages(raw.images));
      }
      const value = requireString(raw.value, "value");
      const text =
        source === "url"
          ? await fetchUrlText(value, { includeEmbeddedData: true, expandContent: true })
          : value;
      return await extractLearningPlan(text);
    } catch (error) {
      logger.error("handlers", "aiImport:extract failed", {
        source,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("aiImport:findCourses", async (_event, url: unknown): Promise<CourseListing> => {
    try {
      const value = requireString(url, "url").trim();
      if (!/^https?:\/\//i.test(value)) throw new Error("Enter a full link starting with https://");
      return await findCoursesOnPage(value);
    } catch (error) {
      logger.error("handlers", "aiImport:findCourses failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle(
    "aiImport:extractRoadmap",
    async (_event, arg: unknown): Promise<ExtractedRoadmap> => {
      const raw = asRecord(arg);
      const source = raw.source === "url" ? "url" : raw.source === "pdf" ? "pdf" : "text";
      try {
        // For "pdf", value is a local file path; for "url" it's a URL; for "text" the raw text.
        const value = requireString(raw.value, "value");
        const text =
          source === "url"
            ? await fetchUrlText(value, { includeEmbeddedData: true, expandContent: true })
            : source === "pdf"
              ? await extractPdfText(value)
              : value;
        logger.info("handlers", "aiImport:extractRoadmap input", {
          source,
          url: source === "url" ? value : undefined,
          textLength: text.length,
          textHead: text.slice(0, 500),
        });
        return await extractRoadmap(text);
      } catch (error) {
        logger.error("handlers", "aiImport:extractRoadmap failed", {
          source,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  ipcMain.handle("aiImport:extractPdfText", async (_event, filePath: unknown): Promise<string> => {
    try {
      return await extractPdfText(requireString(filePath, "filePath"));
    } catch (error) {
      logger.error("handlers", "aiImport:extractPdfText failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("aiImport:rephraseContent", async (_event, arg: unknown): Promise<string> => {
    const raw = asRecord(arg);
    const title = requireString(raw.title, "title");
    const content = requireString(raw.content, "content");
    const variables = parseVariables(raw.variables);
    try {
      return await rephraseContent(title, content, variables);
    } catch (error) {
      logger.error("handlers", "aiImport:rephraseContent failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle(
    "aiImport:suggestTemplateVariables",
    async (_event, arg: unknown): Promise<SuggestedVariable[]> => {
      const raw = asRecord(arg);
      const names = Array.isArray(raw.names)
        ? raw.names.filter((n): n is string => typeof n === "string" && n.trim() !== "")
        : [];
      const postTitle = typeof raw.postTitle === "string" ? raw.postTitle : "";
      const postContent = typeof raw.postContent === "string" ? raw.postContent : "";
      try {
        return await suggestTemplateVariableValues(names, postTitle, postContent);
      } catch (error) {
        logger.error("handlers", "aiImport:suggestTemplateVariables failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  ipcMain.handle(
    "aiImport:compilePathToBlogPost",
    async (_event, arg: unknown): Promise<{ title: string; content: string }> => {
      const source = toPathSource(arg);
      try {
        return await compilePathToBlogPost(source);
      } catch (error) {
        logger.error("handlers", "aiImport:compilePathToBlogPost failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  ipcMain.handle("aiImport:formatContent", async (_event, arg: unknown): Promise<string> => {
    const raw = asRecord(arg);
    const content = requireString(raw.content, "content");
    try {
      return await formatContent(content);
    } catch (error) {
      logger.error("handlers", "aiImport:formatContent failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("aiImport:rephraseStepNotes", async (_event, arg: unknown): Promise<string> => {
    const raw = asRecord(arg);
    const stepName = requireString(raw.stepName, "stepName");
    const stepUrl =
      typeof raw.stepUrl === "string" && raw.stepUrl.trim() !== "" ? raw.stepUrl : null;
    const notes = typeof raw.notes === "string" ? raw.notes : "";
    try {
      return await rephraseStepNotes(stepName, stepUrl, notes);
    } catch (error) {
      logger.error("handlers", "aiImport:rephraseStepNotes failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("aiImport:summarizeTopicSkills", async (_event, arg: unknown): Promise<string> => {
    const source = toTopicSkillsSource(arg);
    try {
      return await summarizeTopicSkills(source);
    } catch (error) {
      logger.error("handlers", "aiImport:summarizeTopicSkills failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("aiImport:summarizePathSkills", async (_event, arg: unknown): Promise<string> => {
    const source = toPathSkillsSource(arg);
    try {
      return await summarizePathSkills(source);
    } catch (error) {
      logger.error("handlers", "aiImport:summarizePathSkills failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle(
    "aiImport:draftJobApplication",
    async (_event, arg: unknown): Promise<JobDraftResult> => {
      const raw = asRecord(arg);
      const cv = typeof raw.cv === "string" ? raw.cv : "";
      const jobRaw = asRecord(raw.job);
      const job: JobDraftSource = {
        title: typeof jobRaw.title === "string" ? jobRaw.title : "",
        company: typeof jobRaw.company === "string" ? jobRaw.company : "",
        mustHave: Array.isArray(jobRaw.mustHave)
          ? jobRaw.mustHave.filter((s): s is string => typeof s === "string")
          : [],
        niceToHave: Array.isArray(jobRaw.niceToHave)
          ? jobRaw.niceToHave.filter((s): s is string => typeof s === "string")
          : [],
        howToApply: typeof jobRaw.howToApply === "string" ? jobRaw.howToApply : "",
        posting: typeof jobRaw.posting === "string" ? jobRaw.posting : "",
        studiedSkills: Array.isArray(jobRaw.studiedSkills)
          ? jobRaw.studiedSkills.filter((s): s is string => typeof s === "string")
          : [],
        confirmedFacts: typeof jobRaw.confirmedFacts === "string" ? jobRaw.confirmedFacts : "",
      };
      try {
        return await draftJobApplication(cv, job, await getDraftPrompts());
      } catch (error) {
        logger.error("handlers", "aiImport:draftJobApplication failed", {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    },
  );

  logger.info("handlers", "✓ AI import handlers registered");
}
