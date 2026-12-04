// Checks that need no running app: the calendar helper, and that the real Glaze
// data on this Mac (when there is some) has the shape this app reads.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const helper = join(import.meta.dirname, "..", "out", "calendar-helper");
const support = join(homedir(), "Library", "Application Support");
const glazeDirs = existsSync(support)
  ? readdirSync(support)
      .filter((n) => /^app\.glaze\.macos\..+-local$/.test(n))
      .map((n) => join(support, n))
      .filter((d) => existsSync(join(d, "course-notes.db")))
  : [];

test("the calendar helper answers with a permission status", { skip: !existsSync(helper) && "run npm run build first" }, () => {
  const { status } = JSON.parse(execFileSync(helper, ["status"], { encoding: "utf8" }));
  assert.ok(["not-determined", "restricted", "denied", "full-access", "write-only"].includes(status));
  assert.throws(() => execFileSync(helper, ["nonsense"], { stdio: "pipe" }), /usage/);
});

test("the Glaze database has every table the app uses", { skip: glazeDirs.length === 0 && "no Glaze Course Notes data here" }, () => {
  const db = new DatabaseSync(join(glazeDirs[0], "course-notes.db"), { readOnly: true });
  const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((t) => t.name));
  for (const t of ["topics", "chapters", "lessons", "courses", "blog_posts", "tombstones", "learning_paths", "path_sections", "path_steps", "job_postings", "explain_conversations", "meta"]) {
    assert.ok(tables.has(t), t);
  }
  db.close();
});

test("the Glaze sync file, when one is linked, is in the format this app syncs with", (t) => {
  const settings = glazeDirs.map((d) => join(d, "sync-settings.json")).find(existsSync);
  const file = settings && (JSON.parse(readFileSync(settings, "utf8")) as { syncFilePath?: string }).syncFilePath;
  if (!file || !existsSync(file)) return t.skip("no sync file linked in Glaze");
  const snapshot = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(typeof snapshot.version, "number");
  for (const key of ["topics", "chapters", "lessons", "courses", "blogPosts", "learningPaths", "pathSections", "pathSteps", "jobPostings", "tombstones"]) {
    assert.ok(Array.isArray(snapshot[key]), key);
  }
  for (const topic of snapshot.topics) assert.equal(typeof topic.updatedAt, "number");
});
