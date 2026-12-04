import { coursesApi, type Chapter, type Lesson } from "./courses-api";
import { aiImportApi, type ExtractedPlan } from "./ai-import-api";

/** Drops the "Error invoking remote method '…': Error:" wrapper so only the backend's message shows. */
export function cleanImportError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  return message.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/i, "") || fallback;
}

/** Adds the extracted chapters and lessons under `courseId`, keeping the course's own structure. */
export async function addPlanToCourse(
  topicId: string,
  courseId: string,
  plan: ExtractedPlan,
): Promise<number> {
  let added = 0;
  for (const chapter of plan.chapters) {
    if (chapter.lessons.length === 0) continue;
    const created = await coursesApi.createChapter({
      topicId,
      courseId,
      name: chapter.name.trim() || "Chapter",
    });
    for (const lesson of chapter.lessons) {
      await coursesApi.createLesson({
        topicId,
        chapterId: created.id,
        courseId,
        name: lesson.name.trim() || "Lesson",
        type: lesson.type,
        content: lesson.content,
        notes: "",
        tags: lesson.tags,
      });
      added += 1;
    }
  }
  for (const lesson of plan.looseLessons) {
    await coursesApi.createLesson({
      topicId,
      chapterId: null,
      courseId,
      name: lesson.name.trim() || "Lesson",
      type: lesson.type,
      content: lesson.content,
      notes: "",
      tags: lesson.tags,
    });
    added += 1;
  }
  return added;
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Adds only what's missing: lessons whose name isn't already in the course go into the chapter of
 * the same name (created if needed). Existing chapters and lessons, and their progress, are kept.
 */
export async function mergePlanIntoCourse(
  topicId: string,
  courseId: string,
  plan: ExtractedPlan,
  existing: { chapters: Chapter[]; lessons: Lesson[] },
): Promise<number> {
  const knownLessons = existing.lessons.filter((l) => l.courseId === courseId).map((l) => l.name);
  const isKnown = (name: string) => knownLessons.some((known) => sameName(known, name));
  let added = 0;

  for (const chapter of plan.chapters) {
    const missing = chapter.lessons.filter((l) => !isKnown(l.name));
    if (missing.length === 0) continue;
    const chapterName = chapter.name.trim() || "Chapter";
    const chapterId =
      existing.chapters.find((c) => c.courseId === courseId && sameName(c.name, chapterName))?.id ??
      (await coursesApi.createChapter({ topicId, courseId, name: chapterName })).id;
    for (const lesson of missing) {
      await coursesApi.createLesson({
        topicId,
        chapterId,
        courseId,
        name: lesson.name.trim() || "Lesson",
        type: lesson.type,
        content: lesson.content,
        notes: "",
        tags: lesson.tags,
      });
      knownLessons.push(lesson.name);
      added += 1;
    }
  }
  for (const lesson of plan.looseLessons.filter((l) => !isKnown(l.name))) {
    await coursesApi.createLesson({
      topicId,
      chapterId: null,
      courseId,
      name: lesson.name.trim() || "Lesson",
      type: lesson.type,
      content: lesson.content,
      notes: "",
      tags: lesson.tags,
    });
    knownLessons.push(lesson.name);
    added += 1;
  }
  return added;
}

/** Deletes the course's chapters (with their lessons) and its loose lessons, then adds the plan fresh. */
export async function replaceCourseContent(
  topicId: string,
  courseId: string,
  plan: ExtractedPlan,
  existing: { chapters: Chapter[]; lessons: Lesson[] },
): Promise<number> {
  for (const chapter of existing.chapters.filter((c) => c.courseId === courseId)) {
    await coursesApi.deleteChapter(chapter.id);
  }
  for (const lesson of existing.lessons.filter(
    (l) => l.courseId === courseId && l.chapterId === null,
  )) {
    await coursesApi.deleteLesson(lesson.id);
  }
  return addPlanToCourse(topicId, courseId, plan);
}

/** Reads a course's page and adds its lessons under the course. Returns how many were added. */
export async function importLessonsFromCourseUrl(
  topicId: string,
  course: { id: string; url: string },
): Promise<number> {
  const plan = await aiImportApi.extract("url", course.url);
  return addPlanToCourse(topicId, course.id, plan);
}
