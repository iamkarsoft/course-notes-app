/**
 * Courses IPC handlers
 *
 * Thin boundary layer: validates renderer input, then delegates to the
 * courses-db service. All channels are namespaced `courses:*`.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as db from "../services/courses-db.js";
import type { BlogPostInput, CourseInput, LessonInput, LessonType } from "../services/courses-db.js";
import { openHtmlInBrowser } from "../services/browser-export.js";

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

/** Trimmed non-empty string, or null (used for the optional chapter id). */
function optionalId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function toLessonType(value: unknown): LessonType {
  return value === "link" ? "link" : "markdown";
}

function toTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean);
}

function toLessonInput(raw: Record<string, unknown>): LessonInput {
  const type = toLessonType(raw.type);
  const content = optionalString(raw.content);
  return {
    name: requireString(raw.name, "name"),
    type,
    // For link lessons, the content must be a URL.
    content: type === "link" ? content.trim() : content,
    notes: optionalString(raw.notes),
    tags: toTags(raw.tags),
  };
}

function toCourseInput(raw: Record<string, unknown>): CourseInput {
  return {
    name: requireString(raw.name, "name"),
    url: optionalString(raw.url).trim(),
    provider: optionalString(raw.provider).trim(),
    notes: optionalString(raw.notes),
  };
}

function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
    throw new Error(`Missing or invalid "${field}"`);
  }
  return value as string[];
}

function toBlogPostInput(raw: Record<string, unknown>): BlogPostInput {
  return {
    title: requireString(raw.title, "title"),
    content: optionalString(raw.content),
    categories: optionalString(raw.categories).trim(),
    protected: raw.protected === true,
  };
}

export function registerCoursesHandlers(): void {
  // Topics
  ipcMain.handle("courses:listTopics", async () => db.listTopics());

  ipcMain.handle("courses:getTopic", async (_event, id: unknown) => db.getTopicTree(requireString(id, "id")));

  ipcMain.handle("courses:createTopic", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.createTopic(
      requireString(raw.name, "name"),
      optionalString(raw.description),
      optionalString(raw.source).trim(),
    );
  });

  ipcMain.handle("courses:updateTopic", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateTopic(
      requireString(raw.id, "id"),
      requireString(raw.name, "name"),
      optionalString(raw.description),
      optionalString(raw.source).trim(),
    );
  });

  ipcMain.handle("courses:deleteTopic", async (_event, id: unknown) => {
    db.deleteTopic(requireString(id, "id"));
  });

  ipcMain.handle("courses:listArchivedTopics", async () => db.listArchivedTopics());

  ipcMain.handle("courses:archiveTopic", async (_event, id: unknown) => db.archiveTopic(requireString(id, "id")));

  ipcMain.handle("courses:unarchiveTopic", async (_event, id: unknown) => db.unarchiveTopic(requireString(id, "id")));

  ipcMain.handle("courses:setTopicSkillsSummary", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setTopicSkillsSummary(requireString(raw.id, "id"), optionalString(raw.summary));
  });

  // Chapters
  ipcMain.handle("courses:createChapter", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    // courseId is optional — set it to nest the chapter under one of the topic's courses.
    return db.createChapter(
      requireString(raw.topicId, "topicId"),
      requireString(raw.name, "name"),
      optionalId(raw.courseId),
      optionalString(raw.notes),
    );
  });

  ipcMain.handle("courses:updateChapter", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateChapter(
      requireString(raw.id, "id"),
      requireString(raw.name, "name"),
      optionalString(raw.notes),
    );
  });

  ipcMain.handle("courses:deleteChapter", async (_event, id: unknown) => {
    db.deleteChapter(requireString(id, "id"));
  });

  ipcMain.handle("courses:reorderChapters", async (_event, orderedIds: unknown) => {
    db.reorderChapters(requireStringArray(orderedIds, "orderedIds"));
  });

  // Lessons
  ipcMain.handle("courses:getLesson", async (_event, id: unknown) => db.getLesson(requireString(id, "id")));

  ipcMain.handle("courses:createLesson", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    // chapterId is optional — null attaches the lesson directly to the topic (or, with
    // courseId set, directly to that course as a loose lesson).
    return db.createLesson(
      requireString(raw.topicId, "topicId"),
      optionalId(raw.chapterId),
      toLessonInput(raw),
      optionalId(raw.courseId),
    );
  });

  ipcMain.handle("courses:updateLesson", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateLesson(requireString(raw.id, "id"), toLessonInput(raw));
  });

  ipcMain.handle("courses:setLessonCompleted", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setLessonCompleted(requireString(raw.id, "id"), raw.completed === true);
  });

  ipcMain.handle("courses:deleteLesson", async (_event, id: unknown) => {
    db.deleteLesson(requireString(id, "id"));
  });

  ipcMain.handle("courses:reorderLessons", async (_event, orderedIds: unknown) => {
    db.reorderLessons(requireStringArray(orderedIds, "orderedIds"));
  });

  // Courses
  ipcMain.handle("courses:createCourse", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.createCourse(requireString(raw.topicId, "topicId"), toCourseInput(raw));
  });

  ipcMain.handle("courses:updateCourse", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateCourse(requireString(raw.id, "id"), toCourseInput(raw));
  });

  ipcMain.handle("courses:setCourseCompleted", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.setCourseCompleted(requireString(raw.id, "id"), raw.completed === true);
  });

  ipcMain.handle("courses:deleteCourse", async (_event, id: unknown) => {
    db.deleteCourse(requireString(id, "id"));
  });

  ipcMain.handle("courses:reorderCourses", async (_event, orderedIds: unknown) => {
    db.reorderCourses(requireStringArray(orderedIds, "orderedIds"));
  });

  // Activity streak
  ipcMain.handle("courses:getActivityStreak", async () => db.getActivityStreak());

  ipcMain.handle("courses:getDayActivity", async (_event, date: unknown) => {
    return db.getDayActivity(requireString(date, "date"));
  });

  // Blog posts
  ipcMain.handle("courses:listAllBlogPosts", async () => db.listAllBlogPosts());

  ipcMain.handle("courses:getBlogPost", async (_event, id: unknown) => db.getBlogPost(requireString(id, "id")));

  ipcMain.handle("courses:createBlogPost", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.createBlogPost(requireString(raw.topicId, "topicId"), toBlogPostInput(raw));
  });

  ipcMain.handle("courses:updateBlogPost", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return db.updateBlogPost(requireString(raw.id, "id"), toBlogPostInput(raw));
  });

  ipcMain.handle("courses:deleteBlogPost", async (_event, id: unknown) => {
    db.deleteBlogPost(requireString(id, "id"));
  });

  // Rendered-content export: renderer sends a complete HTML document; we write
  // it to a temp file and open it in the user's default browser.
  ipcMain.handle("courses:openInBrowser", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return openHtmlInBrowser(requireString(raw.html, "html"));
  });

  logger.info("handlers", "✓ Courses handlers registered");
}
