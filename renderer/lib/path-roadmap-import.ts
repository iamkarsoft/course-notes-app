import { pathsApi, type PathTree } from "./paths-api";
import type { ExtractedRoadmap } from "./ai-import-api";

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Adds only what's missing from a re-read roadmap: steps whose name isn't already anywhere in the
 * path go into the section of the same name (created if needed). Existing sections, steps, their
 * progress and notes are kept. Returns how many steps were added.
 */
export async function mergeRoadmapIntoPath(tree: PathTree, roadmap: ExtractedRoadmap): Promise<number> {
  const pathId = tree.path.id;
  const knownSteps = tree.steps.map((s) => s.name);
  const isKnown = (name: string) => knownSteps.some((known) => sameName(known, name));
  let added = 0;

  for (const section of roadmap.sections) {
    const missing = section.steps.filter((s) => !isKnown(s.name));
    if (missing.length === 0) continue;
    const sectionName = section.name.trim() || "Section";
    const sectionId =
      tree.sections.find((s) => sameName(s.name, sectionName))?.id ??
      (await pathsApi.createSection({ pathId, name: sectionName })).id;
    for (const step of missing) {
      await pathsApi.createStep({
        pathId,
        sectionId,
        name: step.name.trim() || "Step",
        url: step.url,
        notes: "",
      });
      knownSteps.push(step.name);
      added += 1;
    }
  }
  for (const step of roadmap.looseSteps.filter((s) => !isKnown(s.name))) {
    await pathsApi.createStep({
      pathId,
      sectionId: null,
      name: step.name.trim() || "Step",
      url: step.url,
      notes: "",
    });
    knownSteps.push(step.name);
    added += 1;
  }
  return added;
}

/** Deletes the path's sections (with their steps) and loose steps, then adds the roadmap fresh. */
export async function replacePathContent(tree: PathTree, roadmap: ExtractedRoadmap): Promise<number> {
  const pathId = tree.path.id;
  for (const section of tree.sections) {
    await pathsApi.deleteSection(section.id);
  }
  for (const step of tree.steps.filter((s) => s.sectionId === null && s.parentStepId === null)) {
    await pathsApi.deleteStep(step.id);
  }
  let added = 0;
  for (const section of roadmap.sections) {
    if (section.steps.length === 0) continue;
    const created = await pathsApi.createSection({ pathId, name: section.name.trim() || "Section" });
    for (const step of section.steps) {
      await pathsApi.createStep({
        pathId,
        sectionId: created.id,
        name: step.name.trim() || "Step",
        url: step.url,
        notes: "",
      });
      added += 1;
    }
  }
  for (const step of roadmap.looseSteps) {
    await pathsApi.createStep({
      pathId,
      sectionId: null,
      name: step.name.trim() || "Step",
      url: step.url,
      notes: "",
    });
    added += 1;
  }
  return added;
}
