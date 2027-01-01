# Course Notes (Electron)

The Glaze **Course Notes** app, running as a standalone Electron app. Every feature
comes along: topics, chapters and lessons, courses, blog posts (publish, templates,
template variables), learning paths, the job board (CV, readiness checks, cover
letters, and an application workflow: plan, fit report, bullet rewrites, gap questions, guided cover letter, outreach), Explain chat, AI imports, calendar study plans, Scrimba video explainers,
archive, search and keyboard shortcuts. It also keeps two-way sync, GitHub backup
and Import from Glaze.

## How it is built

The app code under `main/` and `renderer/` is the Glaze app's own source, nearly
unchanged. Glaze apps are written against `@glaze/core`, whose backend API is
modelled on Electron's. This repo provides that layer on Electron:

| Glaze piece | Here |
| --- | --- |
| `@glaze/core/backend` (app, windows, IPC, logger, calendar…) | `platform/backend.ts`, re-exporting Electron. Calendar goes through `platform/calendar-helper.swift` (EventKit). |
| `@glaze/core/oauth` (Glaze-hosted GitHub sign-in) | `platform/oauth.ts`. Uses the `gh` CLI's token, or asks for a personal access token. Stored encrypted with the Keychain. |
| The Glaze host's `window.glazeAPI` bridge | `platform/preload.ts` + `platform/native.ts` (dialogs, native menus with SF Symbols, theme, links) |
| Glaze UI library (`@glaze/core/components`, hooks, utils, styles, fonts) | `vendor/glaze-core/`, copied from the Glaze SDK 0.14.6, for personal use |
| Glaze's build (Vite + React Compiler + Tailwind 4) | `build.mjs` (esbuild + React Compiler + Tailwind 4) |

The app needs the React Compiler: some components call hooks after an early return,
and only work once the compiler rewrites them.

Changes to the Glaze source: `main/index.ts` (menu bar, first-run import, sync on
open and quit), `main/windows/window-paths.ts`, a test hook for the AI endpoints,
the newest Claude models in the model list, atomic sync-file writes, and GitHub
backup refusing public repos and skipping unchanged backups. The router's error
screen no longer offers Glaze's agent.

## Data

- Kept in `~/Library/Application Support/Course Notes/`, in the same SQLite
  database (`course-notes.db`) and settings files as Glaze.
- **Import from Glaze** (offered on first launch, and later from File → Import
  from Glaze…) copies the Glaze database and settings in. Anything already here is
  moved to a `Before Glaze import …` folder.
- API keys, the GitHub sign-in and course-site/Scrimba sign-ins stay with Glaze,
  because Glaze locks them to itself. Add them again in Settings.
- **Sync** uses the same file format as the Glaze app, so both apps (and other
  Macs) can share one iCloud Drive or Dropbox file. The newest edit wins, and
  deletions carry across.
  - Sync runs on launch, on the auto-sync timer, on File → Sync Now (⇧⌘S), and on
    quit when there are unsynced edits.
  - A sync file that can't be read is never written over.
- **GitHub backup** writes `course-notes-backup.json` to a private repository. It
  creates the repository as private and refuses one that is public.

## Commands

```sh
npm install
npm start              # build and run
npm run typecheck
npm test               # calendar helper + checks against the Glaze data on this Mac (read-only)
npm run e2e            # both e2e files at once: drives the app against scratch folders and fake GitHub/Anthropic servers
npm run package        # dist/Course Notes-darwin-arm64/Course Notes.app
npm run install-app    # package, then copy to /Applications/Course Notes.app
CN_BIN="dist/Course Notes-darwin-arm64/Course Notes.app/Contents/MacOS/Course Notes" node test/e2e.mjs   # e2e on the packaged app
```

Calendar plans need the packaged app: the permission prompt reads its
`NSCalendarsFullAccessUsageDescription`, which `electron .` does not have.
