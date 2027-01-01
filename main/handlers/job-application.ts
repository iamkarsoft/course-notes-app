/**
 * Job application IPC handlers
 *
 * Thin boundary layer for the application workflow of a saved job: the plan, the fit report and
 * the answers that fill gaps. Shares the `jobBoard:*` namespace.
 */

import { ipcMain, logger } from "@glaze/core/backend";

import * as jobApplication from "../services/job-application.js";
import * as coverLetter from "../services/cover-letter.js";
import * as outreach from "../services/outreach.js";
import type { ApplicationStage, PlanItemNeed } from "../services/job-board-db.js";

const STAGES: ApplicationStage[] = [
  "about_to_apply",
  "applied",
  "screening",
  "interviewing",
  "offer",
  "closed",
];
const NEEDS: PlanItemNeed[] = ["needed", "optional", "not_mentioned", "not_needed"];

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

export function registerJobApplicationHandlers(): void {
  ipcMain.handle("jobBoard:createPlan", async (_event, id: unknown) =>
    jobApplication.createPlan(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:confirmPlan", async (_event, id: unknown) =>
    jobApplication.confirmPlan(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:setStage", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const stage = STAGES.find((s) => s === raw.stage);
    if (!stage) throw new Error('Missing or invalid "stage"');
    return jobApplication.setStage(requireString(raw.id, "id"), stage);
  });

  ipcMain.handle("jobBoard:addPlanItem", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.addPlanItem(
      requireString(raw.id, "id"),
      requireString(raw.title, "title"),
    );
  });

  ipcMain.handle("jobBoard:updatePlanItem", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const need = NEEDS.find((n) => n === raw.need);
    return jobApplication.updatePlanItem(
      requireString(raw.id, "id"),
      requireString(raw.itemId, "itemId"),
      {
        ...(need ? { need } : {}),
        ...(typeof raw.done === "boolean" ? { done: raw.done } : {}),
      },
    );
  });

  ipcMain.handle("jobBoard:removePlanItem", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.removePlanItem(
      requireString(raw.id, "id"),
      requireString(raw.itemId, "itemId"),
    );
  });

  ipcMain.handle("jobBoard:startReport", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.startReport(requireString(raw.id, "id"), {
      rebuild: raw.rebuild === true,
      note: typeof raw.note === "string" ? raw.note : "",
    });
  });

  ipcMain.handle("jobBoard:reportStatus", async (_event, id: unknown) =>
    jobApplication.getReportStatus(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:saveAnswers", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const answers = (Array.isArray(raw.answers) ? raw.answers : []).map((item) => {
      const answer = asRecord(item);
      return {
        requirement: typeof answer.requirement === "string" ? answer.requirement : "",
        question: requireString(answer.question, "question"),
        answer: typeof answer.answer === "string" ? answer.answer : "",
      };
    });
    return jobApplication.saveAnswers(requireString(raw.id, "id"), answers);
  });

  ipcMain.handle("jobBoard:planBullets", async (_event, id: unknown) =>
    jobApplication.planBullets(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:swapBullet", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.swapBullet(
      requireString(raw.id, "id"),
      requireString(raw.bulletId, "bulletId"),
      requireString(raw.text, "text"),
    );
  });

  ipcMain.handle("jobBoard:bulletStory", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.writeBulletStory(
      requireString(raw.id, "id"),
      requireString(raw.bulletId, "bulletId"),
      typeof raw.written === "string" ? raw.written : "",
    );
  });

  ipcMain.handle("jobBoard:updateBullet", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const change = asRecord(raw.change);
    const status = (["todo", "accepted", "skipped"] as const).find((s) => s === change.status);
    const metric = change.metric === undefined ? null : asRecord(change.metric);
    return jobApplication.updateBullet(
      requireString(raw.id, "id"),
      requireString(raw.bulletId, "bulletId"),
      {
        ...(change.confirmed === undefined
          ? {}
          : { confirmed: requireString(change.confirmed, "confirmed") }),
        ...(change.rewrite === undefined
          ? {}
          : { rewrite: requireString(change.rewrite, "rewrite") }),
        ...(metric
          ? {
              metric: {
                label: typeof metric.label === "string" ? metric.label.trim() : "",
                question: requireString(metric.question, "question"),
              },
            }
          : {}),
        ...(status ? { status } : {}),
        restart: change.restart === true,
        anotherResult: change.anotherResult === true,
      },
    );
  });

  ipcMain.handle("jobBoard:rewriteBullet", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return jobApplication.rewriteBullet(
      requireString(raw.id, "id"),
      requireString(raw.bulletId, "bulletId"),
      typeof raw.measure === "string" ? raw.measure : "",
    );
  });

  ipcMain.handle("jobBoard:letterResearch", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return coverLetter.researchLetter(
      requireString(raw.id, "id"),
      typeof raw.website === "string" ? raw.website : "",
    );
  });

  ipcMain.handle("jobBoard:letterConnection", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return coverLetter.recordConnection(requireString(raw.id, "id"), {
      picked: Array.isArray(raw.picked)
        ? raw.picked.filter((p): p is string => typeof p === "string")
        : [],
      context: requireString(raw.context, "context"),
      foundVia: typeof raw.foundVia === "string" ? raw.foundVia.trim() : "",
    });
  });

  ipcMain.handle("jobBoard:letterUpdate", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const change = asRecord(raw.change);
    const reopen = (["connection", "reason", "snippets"] as const).find((s) => s === change.reopen);
    return coverLetter.updateLetter(requireString(raw.id, "id"), {
      ...(typeof change.connection === "string" ? { connection: change.connection.trim() } : {}),
      ...(typeof change.reason === "string" ? { reason: change.reason.trim() } : {}),
      ...(Array.isArray(change.chosen)
        ? { chosen: change.chosen.filter((n): n is number => Number.isInteger(n)) }
        : {}),
      ...(reopen ? { reopen } : {}),
      restart: change.restart === true,
    });
  });

  ipcMain.handle("jobBoard:letterOpenings", async (_event, id: unknown) =>
    coverLetter.suggestOpenings(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:letterWrite", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return coverLetter.writeLetter(
      requireString(raw.id, "id"),
      requireString(raw.opening, "opening"),
      typeof raw.planNote === "string" ? raw.planNote : "",
    );
  });

  ipcMain.handle("jobBoard:outreachStart", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return outreach.startOutreach(requireString(raw.id, "id"), raw.making === true);
  });

  ipcMain.handle("jobBoard:outreachResearch", async (_event, id: unknown) =>
    outreach.researchOutreach(requireString(id, "id")),
  );

  ipcMain.handle("jobBoard:outreachPiece", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    const kind = (["plan", "analysis", "prototype"] as const).find((k) => k === raw.kind);
    if (!kind || typeof raw.problem !== "number") throw new Error("Choose a problem and a format.");
    return outreach.draftPiece(requireString(raw.id, "id"), raw.problem, kind);
  });

  ipcMain.handle("jobBoard:outreachPeople", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return outreach.findPeople(
      requireString(raw.id, "id"),
      typeof raw.ask === "string" ? raw.ask.trim() : "",
    );
  });

  ipcMain.handle("jobBoard:outreachEmail", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return outreach.writeEmail(
      requireString(raw.id, "id"),
      requireString(raw.personId, "personId"),
      raw.followUp === true,
    );
  });

  ipcMain.handle("jobBoard:outreachUpdate", async (_event, arg: unknown) => {
    const raw = asRecord(arg);
    return outreach.updateOutreach(
      requireString(raw.id, "id"),
      outreach.outreachChangeSchema.parse(raw.change),
    );
  });

  ipcMain.handle("jobBoard:confirmedFacts", async (_event, id: unknown) =>
    jobApplication.draftFacts(requireString(id, "id")),
  );

  logger.info("handlers", "✓ Job application handlers registered");
}
