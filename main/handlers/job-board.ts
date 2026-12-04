/**
 * Job Board IPC handlers
 *
 * Thin boundary layer for the "Job Board" feature: paste a job posting
 * (text or URL), preview the extracted + matched requirements, then save.
 * Channels namespaced `jobBoard:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";
import * as fs from "fs";

import * as jobBoard from "../services/job-board.js";
import type { JobSkill } from "../services/job-board.js";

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

function optionalString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toJobSkills(value: unknown): JobSkill[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const raw = asRecord(item);
    return {
      name: requireString(raw.name, "name"),
      matched: raw.matched === true,
      matchedTopicId: typeof raw.matchedTopicId === "string" ? raw.matchedTopicId : null,
      matchedTopicName: typeof raw.matchedTopicName === "string" ? raw.matchedTopicName : null,
    };
  });
}

export function registerJobBoardHandlers(): void {
  ipcMain.handle("jobBoard:list", async () => jobBoard.listJobPostings());

  ipcMain.handle("jobBoard:get", async (_event, id: unknown) =>
    jobBoard.getJobPosting(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:delete", async (_event, id: unknown) => {
    jobBoard.deleteJobPosting(requireString(id, "id"));
  });

  ipcMain.handle("jobBoard:listArchived", async () => jobBoard.listArchivedJobPostings());

  ipcMain.handle("jobBoard:archive", async (_event, id: unknown) =>
    jobBoard.archiveJobPosting(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:unarchive", async (_event, id: unknown) =>
    jobBoard.unarchiveJobPosting(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:setPinned", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobBoard.setJobPostingPinned(requireString(raw.id, "id"), raw.pinned === true);
  });

  ipcMain.handle("jobBoard:assessReadiness", async (_event, id: unknown) => {
    try {
      return await jobBoard.assessJobPostingReadiness(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:assessReadiness failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:assessReadinessForAll", async () => {
    try {
      return await jobBoard.assessReadinessForAllJobPostings();
    } catch (error) {
      logger.error("handlers", "jobBoard:assessReadinessForAll failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:addImprovementToPath", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    try {
      return await jobBoard.addJobPostingImprovementToPath(
        requireString(raw.id, "id"),
        requireString(raw.skill, "skill"),
        optionalString(raw.advice),
      );
    } catch (error) {
      logger.error("handlers", "jobBoard:addImprovementToPath failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:dismissImprovement", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    try {
      return jobBoard.dismissJobPostingImprovement(
        requireString(raw.id, "id"),
        requireString(raw.skill, "skill"),
      );
    } catch (error) {
      logger.error("handlers", "jobBoard:dismissImprovement failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:addAllImprovementsToPath", async (_event, id: unknown) => {
    try {
      return await jobBoard.addAllJobPostingImprovementsToPath(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:addAllImprovementsToPath failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:savePostingCopy", async (_event, id: unknown) => {
    try {
      return await jobBoard.saveJobPostingCopyFromLink(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:savePostingCopy failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:explainRecommendation", async (_event, id: unknown) => {
    try {
      return await jobBoard.explainJobPostingRecommendation(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:explainRecommendation failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:formatPostingCopy", async (_event, id: unknown) => {
    try {
      return await jobBoard.formatJobPostingCopy(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:formatPostingCopy failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:retryExtraction", async (_event, id: unknown) => {
    try {
      return await jobBoard.retryJobPostingExtraction(requireString(id, "id"));
    } catch (error) {
      logger.error("handlers", "jobBoard:retryExtraction failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:preview", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const source = raw.source === "url" ? "url" : "text";
    const value = requireString(raw.value, "value");
    try {
      return await jobBoard.previewJobPosting(source, value);
    } catch (error) {
      logger.error("handlers", "jobBoard:preview failed", {
        source,
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:create", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const includedGapSkills = Array.isArray(raw.includedGapSkills)
      ? raw.includedGapSkills.filter((s): s is string => typeof s === "string")
      : [];
    try {
      return jobBoard.saveJobPosting({
        title: requireString(raw.title, "title"),
        company: optionalString(raw.company),
        sourceUrl:
          typeof raw.sourceUrl === "string" && raw.sourceUrl.trim() ? raw.sourceUrl.trim() : null,
        mustHave: toJobSkills(raw.mustHave),
        niceToHave: toJobSkills(raw.niceToHave),
        includedGapSkills,
        howToApply: optionalString(raw.howToApply),
        postingText: typeof raw.postingText === "string" ? raw.postingText : "",
      });
    } catch (error) {
      logger.error("handlers", "jobBoard:create failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:toggleSkill", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobBoard.toggleJobSkill(
      requireString(raw.id, "id"),
      requireString(raw.skillName, "skillName"),
      raw.completed === true,
    );
  });

  ipcMain.handle("jobBoard:setStatus", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const status = raw.status === "applied" ? "applied" : "not_applied";
    return jobBoard.setJobPostingStatus(requireString(raw.id, "id"), status);
  });

  ipcMain.handle("jobBoard:saveDrafts", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const id = requireString(raw.id, "id");
    const draftCv = typeof raw.draftCv === "string" ? raw.draftCv : "";
    const draftCoverLetter = typeof raw.draftCoverLetter === "string" ? raw.draftCoverLetter : "";
    try {
      return jobBoard.saveJobPostingDrafts(id, draftCv, draftCoverLetter);
    } catch (error) {
      logger.error("handlers", "jobBoard:saveDrafts failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  });

  ipcMain.handle("jobBoard:exportDraft", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const filePath = requireString(raw.filePath, "filePath");
    const content = typeof raw.content === "string" ? raw.content : "";
    if (!content.trim()) {
      throw new Error("Nothing to export — generate a draft first.");
    }
    try {
      await fs.promises.writeFile(filePath, content, "utf-8");
      logger.info("handlers", "Exported job draft", { filePath });
      return { filePath };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to write "${filePath}": ${message}`);
    }
  });

  logger.info("handlers", "✓ Job board handlers registered");
}
