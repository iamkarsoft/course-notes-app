/**
 * Learning paths IPC handlers
 *
 * Thin boundary layer: validates renderer input, then delegates to the
 * paths-db service. All channels are namespaced `paths:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as db from "../services/paths-db.js";
import type { PathStepInput } from "../services/paths-db.js";
import { suggestLearningSteps } from "../services/ai-suggest-steps.js";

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

/** Trimmed non-empty string, or null (used for the optional section id). */
function optionalId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Non-empty, de-duplicated id strings; anything else (missing, non-array, blanks) yields []. */
function optionalIdArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim()))];
}

function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value as string[];
}

function toStepInput(raw: Record<string, unknown>): PathStepInput {
  return {
    name: requireString(raw.name, "name"),
    url: optionalString(raw.url).trim(),
    notes: optionalString(raw.notes),
  };
}

export function registerPathsHandlers(): void {
  // Paths
  ipcMain.handle("paths:list", async () => db.listPaths());

  ipcMain.handle("paths:get", async (_event, id: unknown) =>
    db.getPathTree(requireString(id, "id")),
  );

  ipcMain.handle("paths:create", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.createPath(
      requireString(raw.name, "name"),
      optionalString(raw.description),
      optionalId(raw.sourceUrl),
      optionalIdArray(raw.topicIds),
    );
  });

  ipcMain.handle("paths:setTopics", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setPathTopics(requireString(raw.id, "id"), optionalIdArray(raw.topicIds));
  });

  ipcMain.handle("paths:update", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updatePath(
      requireString(raw.id, "id"),
      requireString(raw.name, "name"),
      optionalString(raw.description),
      optionalId(raw.sourceUrl),
      optionalIdArray(raw.topicIds),
    );
  });

  ipcMain.handle("paths:delete", async (_event, id: unknown) => {
    db.deletePath(requireString(id, "id"));
  });

  ipcMain.handle("paths:markOpened", async (_event, id: unknown) => {
    return db.markPathOpened(requireString(id, "id"));
  });

  ipcMain.handle("paths:listArchived", async () => db.listArchivedPaths());

  ipcMain.handle("paths:archive", async (_event, id: unknown) =>
    db.archivePath(requireString(id, "id")),
  );

  ipcMain.handle("paths:unarchive", async (_event, id: unknown) =>
    db.unarchivePath(requireString(id, "id")),
  );

  ipcMain.handle("paths:setPinned", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setPathPinned(requireString(raw.id, "id"), raw.pinned === true);
  });

  ipcMain.handle("paths:setSkillsSummary", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setPathSkillsSummary(requireString(raw.id, "id"), optionalString(raw.summary));
  });

  // Sections
  ipcMain.handle("paths:createSection", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.createSection(requireString(raw.pathId, "pathId"), requireString(raw.name, "name"));
  });

  ipcMain.handle("paths:updateSection", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateSection(requireString(raw.id, "id"), requireString(raw.name, "name"));
  });

  ipcMain.handle("paths:deleteSection", async (_event, id: unknown) => {
    db.deleteSection(requireString(id, "id"));
  });

  ipcMain.handle("paths:reorderSections", async (_event, orderedIds: unknown) => {
    db.reorderSections(requireStringArray(orderedIds, "orderedIds"));
  });

  // Steps
  ipcMain.handle("paths:createStep", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    // sectionId is optional — null attaches the step directly to the path.
    // parentStepId is optional — non-null makes this a sub-task of another step.
    return db.createStep(
      requireString(raw.pathId, "pathId"),
      optionalId(raw.sectionId),
      toStepInput(raw),
      optionalId(raw.parentStepId),
    );
  });

  ipcMain.handle("paths:updateStep", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateStep(requireString(raw.id, "id"), toStepInput(raw));
  });

  ipcMain.handle("paths:setStepCompleted", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setStepCompleted(requireString(raw.id, "id"), raw.completed === true);
  });

  ipcMain.handle("paths:setMatchingStepsCompleted", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setMatchingStepsCompleted(requireString(raw.id, "id"), raw.completed === true);
  });

  ipcMain.handle("paths:setSectionCompleted", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    db.setSectionStepsCompleted(requireString(raw.id, "id"), raw.completed === true);
  });

  ipcMain.handle("paths:deleteStep", async (_event, id: unknown) => {
    db.deleteStep(requireString(id, "id"));
  });

  ipcMain.handle("paths:reorderSteps", async (_event, orderedIds: unknown) => {
    db.reorderSteps(requireStringArray(orderedIds, "orderedIds"));
  });

  // AI: suggest steps for a chapter/lesson topic
  ipcMain.handle("paths:suggestSteps", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const topic = requireString(raw.topic, "topic");
    const existingStepNames = Array.isArray(raw.existingStepNames)
      ? raw.existingStepNames.filter((n): n is string => typeof n === "string")
      : [];
    const guidance = typeof raw.guidance === "string" ? raw.guidance : undefined;
    return suggestLearningSteps(topic, existingStepNames, guidance);
  });

  logger.info("handlers", "✓ Learning paths handlers registered");
}
