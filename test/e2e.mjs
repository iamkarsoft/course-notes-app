// End-to-end test: drives the real app (from source, or the packaged app with CN_BIN=…/Course Notes)
// against scratch folders and fake GitHub / Anthropic servers. Nothing touches your own data.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const root = mkdtempSync(join(tmpdir(), 'cn-e2e-'))
const dirs = { glaze: join(root, 'glaze'), data: join(root, 'data'), sync: join(root, 'sync') }
const syncFile = join(dirs.sync, 'course-notes-backup.json')

// ── Fake servers ──────────────────────────────────────────────────────
const listen = (handler) => new Promise((resolve) => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => resolve(s)) })
const body = (req) => new Promise((resolve) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => resolve(b ? JSON.parse(b) : null)) })
const send = (res, status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(value === undefined ? '' : JSON.stringify(value)) }

const gh = { repos: new Map(), commits: 0, tokens: new Set() }
const github = await listen(async (req, res) => {
  gh.tokens.add(req.headers.authorization)
  if (req.headers.authorization !== 'Bearer test-token') return send(res, 401, { message: 'Bad credentials' })
  const url = new URL(req.url, 'http://x'), b = await body(req)
  if (url.pathname === '/user') return send(res, 200, { login: 'tester' })
  if (url.pathname === '/user/orgs') return send(res, 200, [])
  if (url.pathname === '/user/repos' && req.method === 'GET') return send(res, 200, [...gh.repos.keys()].map((name) => ({ name })))
  if (url.pathname === '/user/repos' && req.method === 'POST') { gh.repos.set(b.name, { private: b.private, file: null }); return send(res, 201, { name: b.name }) }
  const m = url.pathname.match(/^\/repos\/tester\/([^/]+)(\/contents\/(.+))?$/)
  const repo = m && gh.repos.get(m[1])
  if (!repo) return send(res, 404, { message: 'Not Found' })
  if (!m[2]) return send(res, 200, { name: m[1], private: repo.private })
  if (req.method === 'GET') return repo.file ? send(res, 200, { sha: repo.file.sha, content: repo.file.content }) : send(res, 404, { message: 'Not Found' })
  if (req.method === 'PUT') {
    if (repo.file && b.sha !== repo.file.sha) return send(res, 409, { message: 'sha mismatch' })
    gh.commits++
    repo.file = { sha: `sha${gh.commits}`, content: b.content }
    return send(res, 200, { content: { html_url: `https://github.com/tester/${m[1]}/blob/main/${m[3]}` } })
  }
  send(res, 405, {})
})

const ai = { requests: [] }
const anthropic = await listen(async (req, res) => {
  const b = await body(req)
  ai.requests.push({ path: req.url, key: req.headers['x-api-key'] ?? req.headers.authorization, body: b })
  if (!req.url.endsWith('/messages')) return send(res, 404, {})
  send(res, 200, { id: 'msg_1', type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text: 'A clearer version of the post.' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 8 } })
})

// ── Launching ─────────────────────────────────────────────────────────
const bin = process.env.CN_BIN
async function launch(env) {
  const app = await _electron.launch({
    ...(bin ? { executablePath: bin, args: [] } : { args: ['.'] }),
    env: {
      ...process.env, CN_QUIET: '1', CN_PLAIN_SECRETS: '1', CN_NO_OPEN: '1', CN_NO_RELAUNCH: '1',
      CN_GITHUB_API: `http://127.0.0.1:${github.address().port}`, CN_GITHUB_TOKEN: 'test-token',
      CN_ANTHROPIC_API: `http://127.0.0.1:${anthropic.address().port}/v1`,
      CN_EXPORT_DIR: dirs.sync, CN_GLAZE_DIR: join(root, 'no-glaze'), ...env,
    },
  })
  const errors = []
  const watch = (w) => w.on('pageerror', (e) => errors.push(e.message))
  app.on('window', watch)
  const win = await app.firstWindow()
  watch(win)
  win.setDefaultTimeout(8000)
  await win.getByText('Topics', { exact: true }).first().waitFor()
  return { app, win, errors, invoke: (channel, ...args) => win.evaluate(([c, a]) => window.glazeAPI.glaze.ipc.invoke(c, ...a), [channel, args]) }
}
const pick = (app, label) => app.evaluate((_e, label) => { globalThis.cnPick = label }, label)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const until = async (ok, what) => { for (let i = 0; i < 80 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(ok(), `waited for ${what}`) }
let n = 0
const step = async (name, fn) => { await fn(); console.log(`ok ${++n} - ${name}`) }

// ── 1. A Glaze data folder, made by the app itself (same schema as Glaze's) ──
await step('a Glaze data folder to import from', async () => {
  const { app, invoke } = await launch({ CN_DATA: dirs.glaze })
  const topic = await invoke('courses:createTopic', { name: 'From Glaze', description: 'made in Glaze', source: '' })
  await invoke('courses:createLesson', { topicId: topic.id, chapterId: null, name: 'Glaze lesson', type: 'markdown', content: '# Hello', notes: '', tags: [] })
  await app.close()
  writeFileSync(join(dirs.glaze, 'ai-secrets.json'), JSON.stringify({ anthropicApiKey: 'ENCRYPTED-BY-GLAZE', defaultProvider: 'anthropic', modelIds: { anthropic: 'claude-sonnet-5' } }))
  writeFileSync(join(dirs.glaze, 'github-backup-settings.json'), JSON.stringify({ viewerLogin: 'someone', owner: 'tester', repo: 'course-notes-backup' }))
})

let s = await launch({ CN_DATA: dirs.data, CN_GLAZE_DIR: dirs.glaze, CN_FIRST_RUN_IMPORT: '1' })

await step('first launch brings in the Glaze data, but not its secrets', async () => {
  await s.win.getByText('Topics', { exact: true }).first().click()
  await s.win.getByText('From Glaze', { exact: true }).waitFor()
  const secrets = readJson(join(dirs.data, 'ai-secrets.json'))
  assert.equal(secrets.anthropicApiKey, undefined, 'Glaze-encrypted keys are not copied')
  assert.equal(secrets.defaultProvider, 'anthropic')
  assert.equal(readJson(join(dirs.data, 'github-backup-settings.json')).viewerLogin, undefined)
  assert.equal(readJson(join(dirs.data, 'github-backup-settings.json')).repo, 'course-notes-backup')
})

await step('native menus: New Topic from the sidebar Add menu', async () => {
  await pick(s.app, 'New Topic')
  await s.win.getByRole('button', { name: 'Add', exact: true }).first().click()
  const dialog = s.win.getByRole('dialog')
  await dialog.getByRole('textbox').first().fill('Electron Topic')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await s.win.getByRole('heading', { level: 1, name: 'Electron Topic' }).waitFor()
})

await step('adding a lesson from the topic page', async () => {
  await pick(s.app, 'Add Lesson')
  await s.win.getByRole('button', { name: 'Add content' }).click()
  const dialog = s.win.getByRole('dialog')
  await dialog.getByRole('textbox').first().fill('First lesson')
  await dialog.getByRole('button', { name: /^Add/ }).last().click()
  await s.win.getByText('First lesson', { exact: true }).waitFor()
  const topics = await s.invoke('courses:listTopics')
  const tree = await s.invoke('courses:getTopic', topics.find((t) => t.name === 'Electron Topic').id)
  assert.deepEqual(tree.lessons.map((l) => l.name), ['First lesson'])
})

let settings
await step('Settings: creating a sync file writes everything in the Glaze sync format', async () => {
  ;[settings] = await Promise.all([s.app.waitForEvent('window'), s.invoke('window:openSettings')])
  settings.setDefaultTimeout(8000)
  await settings.getByRole('button', { name: 'New…' }).click()
  await settings.getByRole('button', { name: 'Sync now' }).waitFor()
  const file = readJson(syncFile)
  for (const key of ['topics', 'chapters', 'lessons', 'courses', 'blogPosts', 'learningPaths', 'pathSections', 'pathSteps', 'jobPostings', 'tombstones']) assert.ok(Array.isArray(file[key]), key)
  assert.ok(file.topics.some((t) => t.name === 'Electron Topic'))
  assert.ok(file.lessons.some((l) => l.name === 'Glaze lesson'))
})

await step('an edit from another Mac arrives with Sync Now, and a delete travels back', async () => {
  const file = readJson(syncFile)
  const template = file.topics.find((t) => t.name === 'From Glaze')
  file.topics.push({ ...template, id: 'other-mac-topic', name: 'Other Mac Topic', updatedAt: Date.now() + 1000 })
  writeFileSync(syncFile, JSON.stringify(file))
  await s.app.evaluate(() => globalThis.cnMenu.syncNow())
  await s.win.getByText('Topics', { exact: true }).first().click()
  await s.win.getByText('Other Mac Topic', { exact: true }).waitFor()
  await s.invoke('courses:deleteTopic', template.id)
  await s.invoke('sync:now')
  const after = readJson(syncFile)
  assert.ok(!after.topics.some((t) => t.id === template.id))
  assert.ok(after.tombstones.some((t) => t.id === template.id), 'the delete is recorded for the other Mac')
})

await step('a sync file that is not valid is never written over', async () => {
  writeFileSync(syncFile, '{ broken')
  const r = await s.invoke('sync:now').then(() => 'synced', (e) => e.message)
  assert.match(r, /not a valid backup file/)
  assert.equal(readFileSync(syncFile, 'utf8'), '{ broken')
  await s.invoke('sync:unlink')
  await s.invoke('sync:link', { filePath: syncFile + '.2' })
})

await step('GitHub backup: connect, back up to a new private repo, skip when unchanged', async () => {
  await settings.getByRole('button', { name: 'Connect GitHub…' }).click()
  await settings.getByText('tester').first().waitFor()
  const repo = settings.locator('input[list="github-backup-repos"]')
  await repo.fill('course-notes-backup')
  await settings.getByRole('button', { name: 'Back Up Now' }).click()
  await until(() => gh.commits === 1, 'the backup commit')
  assert.equal(gh.repos.get('course-notes-backup')?.private, true, 'created as a private repo')
  assert.equal(gh.commits, 1)
  const saved = JSON.parse(Buffer.from(gh.repos.get('course-notes-backup').file.content, 'base64').toString())
  assert.ok(saved.topics.some((t) => t.name === 'Electron Topic'))
  await s.invoke('githubBackup:backUpNow', { owner: 'tester', repo: 'course-notes-backup' })
  assert.equal(gh.commits, 1, 'no commit when nothing changed')
  gh.repos.set('open-repo', { private: false, file: null })
  const r = await s.invoke('githubBackup:backUpNow', { owner: 'tester', repo: 'open-repo' }).then(() => 'ok', (e) => e.message)
  assert.match(r, /is public/)
  const token = readJson(join(dirs.data, 'github-token.json')).github
  assert.ok(token && token !== 'test-token', 'the token is not stored as typed')
})

await step('AI uses your own key and the model chosen in Glaze', async () => {
  await s.invoke('aiSettings:setApiKey', { provider: 'anthropic', apiKey: 'sk-test' })
  const text = await s.invoke('aiImport:rephraseContent', { title: 'Post', content: 'Some words to make clearer.' })
  assert.match(text, /clearer version/)
  const last = ai.requests.at(-1)
  assert.equal(last.key, 'sk-test'); assert.equal(last.body.model, 'claude-sonnet-5')
  assert.equal(readJson(join(dirs.data, 'ai-secrets.json')).anthropicApiKey.includes('sk-test'), false, 'the key is stored encrypted')
})

await step('the theme choice is remembered', async () => {
  await s.invoke('nativeTheme:setThemeSource', 'dark')
  assert.equal(readJson(join(dirs.data, 'theme.json')).source, 'dark')
  assert.equal((await s.invoke('nativeTheme:getInfo')).shouldUseDarkColors, true)
})

await step('quitting sends unsynced edits to the sync file', async () => {
  await s.invoke('courses:createTopic', { name: 'Late Edit', description: '', source: '' })
  assert.deepEqual(s.errors, [])
  await s.app.close()
  assert.ok(readJson(syncFile + '.2').topics.some((t) => t.name === 'Late Edit'))
})

await step('Import from Glaze later keeps what was here in a folder of its own', async () => {
  s = await launch({ CN_DATA: dirs.data, CN_GLAZE_DIR: dirs.glaze })
  await s.app.evaluate(() => { globalThis.cnConfirm = 0; return globalThis.cnMenu.importFromGlaze() })
  assert.equal(await s.app.evaluate(() => globalThis.cnRelaunched), true)
  const kept = readdirSync(dirs.data).find((f) => f.startsWith('Before Glaze import'))
  assert.ok(kept && existsSync(join(dirs.data, kept, 'course-notes.db')))
  assert.ok(existsSync(join(dirs.data, 'course-notes.db')))
  await s.app.close()
})

github.close(); anthropic.close()
console.log(`all ${n} steps passed${bin ? ' (packaged app)' : ''}`)
