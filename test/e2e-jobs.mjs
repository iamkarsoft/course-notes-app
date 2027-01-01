// End-to-end test of applying for a job: plan → fit report → gap questions → drafts.
// Drives the real app against a scratch folder and a fake Anthropic server.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'

const root = mkdtempSync(join(tmpdir(), 'cn-e2e-jobs-'))
const shots = process.env.CN_SHOTS

// ── Fake AI: answers by which schema the request asks for ─────────────
const need = (need, note, items) => ({ need, note, ...(items ? { items } : {}) })
const replies = {
  web_search_20250305: () => [
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'Motu' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: ['labs', 'team'].map((p) => ({ type: 'web_search_result', url: siteUrl + p, title: `Motu ${p}`, encrypted_content: 'x', page_age: null })) },
    { type: 'text', text: 'Motu is moving to new PHP. Ada Lim is Head of Engineering. Bo Roe is CEO. Cy Ode recruits.' },
  ],
  problemsFound: () => ({
    problemsFound: [
      { title: 'Speed up old PHP apps.', detail: 'Their labs page says so.', sources: [1] },
      { title: 'Cut support time.', detail: 'The posting asks for support.', sources: [0] },
      { title: 'Invented problem.', detail: 'No source.', sources: [9] },
    ],
    background: [{ label: 'Tooling', text: 'They use Symfony.', source: 1 }],
  }),
  pieceTitle: () => ({ pieceTitle: 'Faster PHP in 90 days', draft: 'Month one: measure.', judgment: ['What would you measure first?'] }),
  peopleFound: () => ({ peopleFound: ai.people }),
  emailBody: () => ({ subject: 'PHP at Motu', emailBody: ai.emails.shift() }),
  applyLink: () => ({
    coverLetter: need('optional', "They don't ask for one."),
    questions: need('needed', 'They ask one question.', ['Why do you want to work here?']),
    materials: need('not_mentioned', 'Nothing else asked for.', []),
    screening: need('not_mentioned', 'None mentioned.', []),
    interviews: { note: 'Stages not known yet.', items: [] },
    applyLink: ai.applyLink,
  }),
  employerType: () => ({
    employerType: 'Commercially inclined', employerValues: 'They build web shops and care about delivery.',
    requirements: [
      { name: 'Good knowledge of PHP', importance: 'must', coverage: 'covered', evidence: 'Six years of PHP at 3Z Brands.' },
      { name: 'Knowledge of Symfony', importance: 'must', coverage: 'partial', evidence: 'Laravel uses Symfony parts.' },
      { name: 'Confidentiality', importance: 'must', coverage: 'missing', evidence: 'Not shown.' },
      { name: 'Caching', importance: 'nice', coverage: 'partial', evidence: 'Not clear.' },
      { name: 'Docker', importance: 'nice', coverage: 'covered', evidence: 'Deployed with Docker.' },
    ],
    role: { verdict: 'Similar', detail: 'Both are PHP roles.' }, industry: { verdict: 'Related', detail: 'Both are retail.' }, level: { verdict: 'Below yours', detail: 'It asks for 1-3 years.' },
  }),
  sequenceReason: () => ({
    fit: 'transferable', standing: 'Your strongest match is PHP.', fitPoints: ['This is a similar role.', 'Symfony is the main new area.'],
    nextSteps: [
      { number: 1, plan: 'Put PHP first.', question: '', askAbout: '' },
      { number: 2, plan: "We'll ask about Symfony.", question: 'Which Symfony components have you used?', askAbout: '3Z Brands' },
      { number: 3, plan: "We'll ask about private data.", question: 'Have you handled confidential data?', askAbout: 'Not in the list' },
      { number: 4, plan: "We'll ask about caching.", question: 'Have you used caching?', askAbout: '' },
      { number: 5, plan: 'Keep Docker in skills.', question: '', askAbout: '' },
    ],
    workOn: ['Summary', 'Skills', '3Z Brands', 'AppGharage'].map((area) => ({ area, change: `Change ${area}.`, weakNow: `${area} is vague.`, mustShow: `${area} must be specific.` })),
    sequence: [{ name: '3Z Brands', question: 'What did you build at 3Z Brands?' }, { name: 'AppGharage', question: '' }],
    sequenceReason: 'Start with 3Z Brands because it shows PHP.',
  }),
  alternatives: () => ({ bullets: [
    { role: '3Z Brands', original: 'Build internal tools using Laravel for an e-commerce organization.', requirements: [1, 4], directRewrite: 'Built 40 tools.', alternatives: [{ role: 'AppGharage', text: 'Worked in a team of 4 on the backend.', note: 'Shows teamwork.' }, { role: 'X', text: 'Led a team of 90 people.', note: 'Invented.' }] },
    { role: '3Z Brands', original: 'Managed a budget of millions.', requirements: [1], directRewrite: '', alternatives: [] },
    { role: '3Z Brands', original: 'Wrote deployment scripts.', requirements: [3, 99], directRewrite: '', alternatives: [] },
    { role: 'AppGharage', original: 'Processed GHS 16,000 from 2 events.', requirements: [1], directRewrite: 'Processed GHS 16,000 across 2 events in PHP.', alternatives: [] },
  ] }),
  scaleQuestion: () => ({
    story: [{ text: 'Teams worked by hand. ', guessed: true, keyTerm: false }, { text: 'I built internal tools ', guessed: false, keyTerm: false }, { text: 'that used Symfony parts', guessed: true, keyTerm: true }, { text: '.', guessed: false, keyTerm: false }],
    metrics: [{ label: 'Time saved', detail: 'Hours saved by teams', question: 'How much time was saved? An estimate is fine.' }],
    scaleQuestion: 'Roughly how many tools were there?',
  }),
  needsNumber: () => ({ bullet: ai.bullets.shift(), needsNumber: false }),
  companyFacts: () => ({ companyFacts: [
    { label: 'Mission', text: 'Helps small firms launch new ideas.', page: 1, quote: 'We help small firms launch new ideas.' },
    { label: 'Labs', text: 'Builds prototypes.', page: 2, quote: 'Our labs build proto-types' },
    { label: 'Awards', text: 'Won best employer.', page: 1, quote: 'Voted best employer of the year' },
    { label: 'Size', text: 'Has 900 staff.', page: 1, quote: 'We help small firms launch new ideas.' },
  ] }),
  overlaps: () => ({
    overlaps: ['You build internal tools; they launch ideas.'],
    angles: ['Mission', 'Culture and values', 'Product used or built', 'Events', 'Referral or insider'].map((label) => ({ label, note: `Note on ${label}.` })),
    connectionExample: 'Mission first.', level: 'below', levelNote: 'You have led teams.', levelQuestion: 'Why this level?', levelExamples: ['I want to code again.', 'I am happiest in the code.'],
    snippets: [
      { title: 'Maintainable PHP', role: '3Z Brands', text: 'you built 12 internal tools.', why: 'Shows PHP.' },
      { title: 'Huge scale', role: '3Z Brands', text: 'you served 7777 clients.', why: 'Invented.' },
      { title: 'Deployments', role: '3Z Brands', text: 'you wrote deployment scripts.', why: 'Shows deployment.' },
      { title: 'Payments', role: 'AppGharage', text: 'you processed GHS 16,000 from 2 events.', why: 'Shows payments.' },
    ],
  }),
  recorded: () => ({ recorded: 'Mission first. Their labs pulled me in.' }),
  openings: () => ({
    openings: [{ title: 'Hands-on return', text: 'I am happiest when the work is the code.', basis: 'Rests on your reason.' }, { title: 'Invented', text: 'I led 5555 people.', basis: 'None.' }, { title: 'Client side', text: 'I have helped small firms for years.', basis: 'Warmer.' }],
    plan: [{ part: 'Opening', text: 'the hook you pick.' }, { part: 'Close', text: 'asks for an interview.' }],
  }),
  letterMarkdown: () => ({ letterMarkdown: ai.letters.shift() }),
  improvedCv: () => ({ improvedCv: '# Tailored CV\n\n**PHP Developer**\n\n---\n\n## Skills\n\n- **Core:** PHP\n- **Hosting:** Forge\n  - *Self-study:* Cloudflare\n\n1. First\n\n| Tool | Years |\n| --- | --- |\n| PHP | 6 |', coverLetter: 'Sam Doe\nAccra, Ghana\n\nDear team' }),
}
const ai = { requests: [], bullets: [], letters: [], people: [], emails: [], applyLink: 'https://jobs.test/apply', failing: false, hold: null }
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => (raw += c))
  req.on('end', async () => {
    const body = JSON.parse(raw)
    const schema = JSON.stringify([body.tools, body.output_format, body.output_config, body.system])
    const kind = Object.keys(replies).find((k) => schema.includes(k))
    ai.requests.push({ kind, text: JSON.stringify(body.messages) })
    if (ai.hold) await ai.hold
    const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }
    if (ai.failing || !kind) return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'The AI is unavailable' } })
    const input = replies[kind]()
    const content = kind.startsWith('web_search') ? input : body.tools?.length ? [{ type: 'tool_use', id: 't1', name: body.tools[0].name, input }] : [{ type: 'text', text: JSON.stringify(input) }]
    json(200, { id: 'm', type: 'message', role: 'assistant', model: body.model, content, stop_reason: body.tools?.length && !kind.startsWith('web_search') ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } })
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const site = createServer((req, res) => {
  const page = { '/': '<p>We help small firms launch new ideas.</p><a href="/labs">Labs</a><a href="/login">Log in</a><a href="https://elsewhere.test/about">Partner</a>', '/labs': '<p>Our labs build prototypes.</p>', '/team': '<p>Ada Lim, Head of Engineering, ada@motu.test</p>' }[req.url]
  site.seen.push(req.url)
  res.writeHead(page ? 200 : 404, { 'content-type': 'text/html' }); res.end(page ?? 'No')
})
site.seen = []
await new Promise((r) => site.listen(0, '127.0.0.1', r))
const siteUrl = `http://127.0.0.1:${site.address().port}/`

const bin = process.env.CN_BIN
const app = await _electron.launch({
  ...(bin ? { executablePath: bin, args: [] } : { args: ['.'] }),
  env: { ...process.env, CN_QUIET: '1', CN_PLAIN_SECRETS: '1', CN_NO_OPEN: '1', CN_NO_RELAUNCH: '1', CN_DATA: join(root, 'data'), CN_GLAZE_DIR: join(root, 'none'), CN_EXPORT_DIR: root, CN_ANTHROPIC_API: `http://127.0.0.1:${server.address().port}/v1` },
})
const errors = []
const win = await app.firstWindow()
win.on('pageerror', (e) => errors.push(e.message))
win.setDefaultTimeout(8000)
const invoke = (channel, ...args) => win.evaluate(([c, a]) => window.glazeAPI.glaze.ipc.invoke(c, ...a), [channel, args])
const button = (name) => win.getByRole('button', { name, exact: true })
const heading = (name) => win.getByRole('heading', { name })
const pick = (label) => app.evaluate((_e, l) => { globalThis.cnPick = l }, label)
const shot = async (name) => { if (shots) await win.screenshot({ path: join(shots, `${name}.png`) }) }
const failure = (p) => p.then(() => 'ok', (e) => e.message)
let n = 0
const step = async (name, fn) => {
  try { await fn() } catch (e) { await win.screenshot({ path: join(root, 'failed.png') }).catch(() => {}); console.log(`failed: ${name} (${join(root, 'failed.png')})`, errors); await app.close(); throw e }
  console.log(`ok ${++n} - ${name}`)
}

const skill = (name) => ({ name, matched: false, matchedTopicId: null, matchedTopicName: null })
const makeJob = (title) => invoke('jobBoard:create', { title, company: 'Motu', sourceUrl: null, mustHave: [skill('PHP')], niceToHave: [], includedGapSkills: [], howToApply: '', postingText: `${title} at Motu. Apply at https://jobs.test/apply` })
let job
const openJob = async (title) => {
  await win.getByText('Job Board', { exact: true }).first().click()
  await win.getByText(title, { exact: true }).last().click()
  await win.getByRole("heading", { level: 1, name: title }).waitFor()
}

await win.getByText('Topics', { exact: true }).first().waitFor()
await invoke('aiSettings:setApiKey', { provider: 'anthropic', apiKey: 'sk-test' })
job = await makeJob('PHP Developer')

await step('the first visit makes a plan from the posting', async () => {
  await openJob('PHP Developer')
  await button('Start Application').click()
  await heading("Here's everything this application needs").waitFor()
  await win.getByText('Why do you want to work here?').waitFor()
  await win.getByText('https://jobs.test/apply').waitFor()
  await shot('plan')
  await button('Open apply page').click()
  assert.deepEqual(await app.evaluate(() => globalThis.cnOpened), ['https://jobs.test/apply'])
})

await step('the plan can be changed', async () => {
  await button('Add something we missed').click()
  await win.getByLabel('What else does it need?').fill('Two references')
  await button('Add').last().click()
  await win.getByText('Two references', { exact: true }).waitFor()
  await win.getByRole('checkbox', { name: 'Two references done' }).click()
  await win.getByRole('checkbox', { name: 'Two references done', checked: true }).waitFor()
  await pick('Not Needed')
  await button('Cover letter options').click()
  await win.getByText('Not needed', { exact: true }).waitFor()
  await pick('Interviewing')
  await win.getByLabel('Where are you with this role?').click()
  await win.getByText("You've applied.").waitFor()
  assert.equal((await invoke('jobBoard:get', job.id)).status, 'applied')
  const back = await invoke('jobBoard:setStatus', { id: job.id, status: 'not_applied' })
  assert.equal(back.application.stage, 'about_to_apply', 'the job page switch and the stage agree')
})

await step('without a CV the report asks for one and does not call the AI', async () => {
  const before = ai.requests.length
  await button("Looks right, let's start").click()
  await win.getByText('Add your CV in Settings to see how you match this job.').waitFor()
  assert.equal(ai.requests.length, before)
})

await step('the report is built in the background, even after leaving the page', async () => {
  await invoke('cvStore:set', { content: 'Six years of PHP\n3Z Brands\n• Build internal tools using Laravel for an e-\ncommerce organization.\n• Wrote deployment scripts.\nAppGharage\n• Worked in a team of 4 on the backend.\n• Processed GHS 16,000 from 2 events.', fileName: null })
  let release
  ai.hold = new Promise((r) => { release = r })
  await win.evaluate(() => window.dispatchEvent(new Event('focus')))
  await win.getByText('Building your report').waitFor()
  await win.locator('li[aria-current="step"]', { hasText: 'Matching it to this job' }).waitFor()
  await shot('building')
  await button('Back').click()
  await heading("Here's everything this application needs").waitFor()
  release(); ai.hold = null
  await button('Build your report').click()
  await heading("Your experience vs Motu's PHP Developer role").waitFor()
  assert.equal(ai.requests.filter((r) => r.kind === 'employerType').length, 1, 'built once')
})

await step('the summary counts must-haves and opens for details', async () => {
  await win.getByText('Of the 3 must-haves').waitFor()
  await win.getByText('Transferable fit').waitFor()
  for (const title of ['1. Bottom line', '2. What Motu values', '3. How you fit', '4. Requirements', '5. What to fix on your resume', '6. Where we start']) await heading(title).waitFor()
  await win.getByText('Commercially inclined').waitFor()
  await win.getByText('They build web shops and care about delivery.').waitFor()
  await win.getByRole('listitem').getByText('Symfony is the main new area.').waitFor()
  await shot('report-top')
  await win.getByRole('button', { name: /^Confidentiality/ }).click()
  await win.getByText("We'll ask about private data.").waitFor()
  await win.getByRole('button', { name: /^Already covered/ }).click()
  await win.getByRole('button', { name: /^Docker/ }).waitFor()
  await win.getByRole('button', { name: /Level/ }).click()
  await win.getByText('It asks for 1-3 years.').waitFor()
  const fixes = win.getByRole('table', { name: 'What to fix on your resume' })
  assert.equal(await fixes.getByRole('row').count(), 5, 'every fix is shown without opening anything')
  await fixes.getByText('AppGharage is vague.').waitFor()
  await fixes.scrollIntoViewIfNeeded()
  await shot('summary')
})

await step('the table view shows every requirement and fix in full', async () => {
  await win.getByText('Table', { exact: true }).click()
  const must = win.getByRole('table', { name: 'Must-have requirements' })
  assert.equal(await must.getByRole('row').count(), 4)
  await must.getByRole('img', { name: 'Not shown yet' }).waitFor()
  await must.getByText('Put PHP first.').waitFor()
  await win.getByRole('table', { name: 'Nice to have requirements' }).getByText('Docker', { exact: true }).waitFor()
  await win.getByRole('table', { name: 'What to fix on your resume' }).getByText('Skills must be specific.').waitFor()
  await shot('table')
  await must.scrollIntoViewIfNeeded(); await shot('table-2')
})

await step('a correction rebuilds the report and is kept', async () => {
  await button('Change something').click()
  await win.getByLabel('What should change?').fill('I also ran the servers')
  await button('Update report').click()
  await button('Change something').waitFor()
  assert.match(ai.requests.findLast((r) => r.kind === 'employerType').text, /I also ran the servers/)
})

await step('a failed rebuild keeps the report and says what went wrong', async () => {
  ai.failing = true
  await button('Rebuild').click()
  await win.getByRole('alert').getByText('The AI is unavailable').waitFor()
  await heading("Your experience vs Motu's PHP Developer role").waitFor()
  ai.failing = false
  await button('Try Again').click()
  await win.getByRole('alert').waitFor({ state: 'detached' })
})

await step('CV bullets are improved one at a time, from what the user confirms', async () => {
  await button('Start with 3Z Brands').click()
  await heading('3Z Brands · bullet 1 of 2').waitFor()
  await win.getByText(/“Good knowledge of PHP”/).waitFor()
  await shot('bullet-start')
  await button('See other matches').click()
  await win.getByRole('button', { name: /Worked in a team of 4/ }).waitFor()
  assert.equal(await win.getByText('Led a team of 90').count(), 0, 'bullets the CV does not have are dropped')
  await shot('bullet-matches')
  await button('Keep this one').click()
  await button('Use this one').click()
  await win.locator('u', { hasText: 'that used Symfony parts' }).waitFor()
  assert.equal(await win.locator('u', { hasText: 'that used Symfony parts' }).evaluate((e) => getComputedStyle(e).fontWeight), '600')
  assert.equal(await button('Use this one').count(), 0)
  await win.getByText('Use this one', { exact: true }).waitFor()
  await shot('bullet-story')
  await button('Fix something').click()
  await win.getByLabel('What really happened?').fill('I built 12 internal tools.')
  await button('Save').click()
  await win.getByRole('button', { name: /^Time saved/ }).click()
  await win.getByLabel(/How much time was saved/).fill('about 5 hours a week')
  ai.bullets = ['Saved 500 hours with internal tools.', 'Saved about 5 hours a week by building 12 internal tools.']
  await button('Continue').click()
  await win.getByText('Saved about 5 hours a week by building 12 internal tools.').waitFor()
  assert.match(ai.requests.at(-1).text, /used 500/, 'an invented figure is sent back')
  await shot('bullet-result')
  await button('Use this').click()

  await heading('Next: bullet 2 of 2 at 3Z Brands').waitFor()
  await button('Use this one').click()
  await button("That's right").click()
  await button("I don't have a number").click()
  await win.getByText('Roughly how many tools were there?').waitFor()
  ai.bullets = ['Cut costs by 70%.', 'Cut costs by 80%.']
  await button('Skip').click()
  await win.getByRole('alert').getByText(/using only what you confirmed/).waitFor()
  ai.bullets = ['Wrote deployment scripts for internal tools.']
  await button('Try Again').click()
  await button('Add another result').click()
  await win.getByRole('button', { name: /^Time saved/ }).click()
  await win.getByLabel(/How much time was saved/).fill('5 hours, for 5 people')
  ai.bullets = ['Wrote deployment scripts for 5 people.']
  await button('Continue').click()
  await win.getByText('Another bullet already shows “5 hours”, so we left it out here.').waitFor()
  await win.getByText('Wrote deployment scripts for 5 people.').waitFor()
  assert.doesNotMatch(ai.requests.at(-1).text, /answer: 5 hours/)
  await shot('bullet-repeated')
  await button('Edit').click()
  await win.getByLabel('Edit the bullet').fill('Wrote the deployment scripts.')
  await button('Save').click()
  await win.getByText('Wrote the deployment scripts.', { exact: true }).waitFor()
  await button('Skip this bullet').click()
  await win.getByText('3Z Brands is done.').waitFor()
  await win.getByRole('listitem').getByText(/^Saved about 5 hours/).waitFor()
  await heading('AppGharage · bullet 1 of 1').waitFor()
  await win.getByText('Processed GHS 16,000 across 2 events in PHP.').waitFor()
  await shot('bullet-direct')
  await button('Use this').click()
  await heading('2 bullets ready').waitFor()
  await shot('bullet-done')
  await button('Back').click()
  await button('Start with 3Z Brands').click()
  await heading('2 bullets ready').waitFor()
  assert.equal(ai.requests.filter((r) => r.kind === 'alternatives').length, 1, 'progress is kept')
})

await step('gap questions go role by role and end in tailored drafts', async () => {
  await button('Fill the remaining gaps').click()
  await win.getByLabel(/What did you build at 3Z/).waitFor({ state: 'detached' })
  await win.getByLabel(/Which Symfony components/).fill('HttpFoundation and Console')
  await shot('questions')
  await button('Next: Everything else').click()
  assert.equal(await win.getByText('Have you used caching?').count(), 0, 'an approved bullet already shows it')
  await win.getByLabel(/Have you handled confidential data/).fill('Yes, payroll records')
  await button('Previous').click()
  assert.equal(await win.getByLabel(/Which Symfony components/).inputValue(), 'HttpFoundation and Console')
  await button('Next: Everything else').click()
  await button('Write my resume').click()
  await heading('Tailored CV').waitFor()
  const sent = ai.requests.findLast((r) => r.kind === 'improvedCv').text
  for (const fact of ['Saved about 5 hours a week by building 12 internal tools.', 'word for word', 'HttpFoundation and Console', 'payroll records', 'I also ran the servers']) assert.ok(sent.includes(fact), fact)
  await button('Back').click()
  await heading('2 bullets ready').waitFor()
  await button('Back').click()
  await heading("Your experience vs Motu's PHP Developer role").waitFor()
  await button('Back').click()
  await button('Open draft').last().click()
  await win.getByText('Dear team').waitFor()
})

await step('stages can be ticked from any step, beside it or folded above it', async () => {
  const tracker = win.getByRole('complementary', { name: 'Your application' })
  await tracker.getByRole('button', { name: /^Your application/ }).click()
  await tracker.locator('[aria-current="step"]', { hasText: 'Cover letter' }).getByText('You are here').waitFor()
  const before = await tracker.getByText(/of \d+ done/).filter({ visible: true }).innerText()
  await tracker.getByRole('checkbox', { name: 'Resume done' }).click()
  await tracker.getByRole('checkbox', { name: 'Resume done', checked: true }).waitFor()
  assert.notEqual(await tracker.getByText(/of \d+ done/).filter({ visible: true }).innerText(), before)
  await shot('tracker-narrow')
  await tracker.getByRole('button', { name: /^Your application/ }).click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900))
  await tracker.getByRole('heading', { name: 'Your application' }).waitFor()
  await tracker.getByText('Outreach', { exact: true }).waitFor()
  await shot('tracker-wide')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 700))
  await tracker.getByRole('button', { name: /^Your application/ }).waitFor()
})

await step('drafts are formatted: bullets, numbers, lines and line breaks', async () => {
  const letter = await win.locator('.draft-content').innerText()
  assert.match(letter, /Sam Doe\nAccra, Ghana/)
  await win.getByText('CV', { exact: true }).click()
  await heading('Tailored CV').waitFor()
  const css = (selector, name) => win.locator(`.draft-content ${selector}`).first().evaluate((e, n) => getComputedStyle(e)[n], name)
  assert.equal(await css('ul', 'listStyleType'), 'disc')
  assert.equal(await css('ul ul', 'listStyleType'), 'circle')
  assert.equal(await css('ol', 'listStyleType'), 'decimal')
  assert.equal(await css('h2', 'borderBottomWidth'), '1px')
  assert.equal(await css('td', 'borderTopWidth'), '1px')
  assert.equal(await css('hr', 'display'), 'none')
  await shot('draft')
})

await step('a cover letter is worked out step by step from sourced facts', async () => {
  await win.getByText('Cover Letter', { exact: true }).click()
  await button('Step by step').click()
  await win.getByLabel(/What's their website/).fill(`${siteUrl}missing`)
  await button('Read their site').click()
  await win.getByText(/We couldn't read/).waitFor({ timeout: 30000 })
  await button('Start the letter over').click()
  await win.getByLabel(/What's their website/).fill(siteUrl)
  await button('Read their site').click()
  await heading('What Motu is about').waitFor({ timeout: 30000 })
  await win.getByText('Helps small firms launch new ideas.').waitFor()
  await win.getByText('Builds prototypes.').waitFor()
  for (const text of ['Won best employer.', 'Has 900 staff.']) assert.equal(await win.getByText(text).count(), 0, text)
  assert.ok(site.seen.includes('/labs') && !site.seen.includes('/login'))
  await button('Source for Labs').click()
  assert.equal((await app.evaluate(() => globalThis.cnOpened)).at(-1), `${siteUrl}labs`)
  await shot('letter-company')

  await win.getByRole('button', { name: /^Product used/ }).click()
  await win.getByRole('button', { name: /^Mission/ }).click()
  await win.getByLabel(/In your own words/).fill('their labs page got me')
  await win.getByLabel(/Where did you find/).fill('Appyl.ai')
  await shot('letter-connection')
  await button('Continue').click()
  await win.getByText('Mission first. Their labs pulled me in.').waitFor()
  assert.match(ai.requests.at(-1).text, /Product used or built, Mission/)
  await button('Change it').click()
  await win.getByLabel('Your connection').fill('Their labs page pulled me in.')
  await button('Save').click()

  await win.getByText('Now the step down.').waitFor()
  await win.getByRole('button', { name: /happiest in the code/ }).click()
  await win.getByLabel('Your reason').fill('I am happiest in the code, in a team.')
  await button('Continue').click()

  await heading("The 2 stories we'd use").waitFor()
  await button('Swap Deployments').click()
  assert.equal(await win.getByText('Huge scale').count(), 0, 'a story with an invented figure is dropped')
  await win.getByRole('button', { name: /^Payments/ }).click()
  await shot('letter-stories')
  await button('Use these').click()

  await win.getByText('Hands-on return').waitFor()
  assert.equal(await win.getByText('I led 5555 people').count(), 0)
  for (const fact of ['Their labs page pulled me in.', 'in a team', 'Payments (AppGharage)', 'Appyl.ai']) assert.ok(ai.requests.at(-1).text.includes(fact), fact)
  await win.getByRole('radio', { name: /Client side/ }).check()
  await win.getByLabel('Anything to change in the plan?').fill('Keep it short')
  await shot('letter-openings')
  ai.letters = ['Saved 8888 hours.', 'Saved 9999 hours.']
  await button('Write my letter').click()
  await win.getByRole('alert').getByText(/using only what you confirmed/).waitFor()
  assert.equal((await invoke('jobBoard:get', job.id)).draftCoverLetter.includes('Dear team'), true, 'a failed letter leaves the draft')
  ai.letters = ['Sam Doe\nAccra\n\nI have helped small firms for years. I built 12 tools.']
  await button('Try Again').click()
  await win.getByText(/I have helped small firms for years. I built 12 tools/).waitFor()
  const sent = ai.requests.at(-1).text
  assert.ok(sent.includes('Keep it short') && sent.includes('I have helped small firms for years.'))
  await shot('letter-draft')
  assert.equal(await win.getByRole('button', { name: /^Generate CV/ }).count(), 0)
})

await step('regenerating the CV keeps a letter written step by step', async () => {
  await win.getByText('CV', { exact: true }).click()
  await win.getByRole('button', { name: /^Generate CV/ }).click()
  await win.getByText('Drafts generated and saved').waitFor()
  const saved = await invoke('jobBoard:get', job.id)
  assert.match(saved.draftCoverLetter, /I built 12 tools/)
  assert.match(saved.draftCv, /Tailored CV/)
})

await step('outreach: research, something for them, people, and emails the user sends', async () => {
  await openJob('PHP Developer')
  await button('Continue Application').click()
  await button('Start').click()
  await heading('How outreach works').waitFor()
  await shot('outreach-intro')
  await button("Yes, let's make something").click()
  await win.getByText('1. Speed up old PHP apps.').waitFor({ timeout: 15000 })
  const search = ai.requests.find((r) => r.kind === 'web_search_20250305').text
  assert.ok(search.includes('Motu') && !search.includes('Six years of PHP'), 'the CV stays out of web searches')
  assert.equal(await win.getByText('Invented problem.').count(), 0)
  await button('Pick problem 1').click()
  await shot('outreach-brief')
  await win.getByRole('button', { name: /^One-page plan/ }).click()
  await heading('Faster PHP in 90 days').waitFor()
  await win.getByLabel('Draft').fill('Month one: measure the slow pages.')
  await win.getByLabel(/Link to your finished work/).fill('my.site/plan')
  await shot('outreach-piece')
  await button('Continue to people').click()

  ai.people = [{ name: 'Bo Roe', role: 'CEO', why: 'Runs it.', fits: false, source: 2, email: '' }, { name: 'Zed Made-Up', role: 'CTO', why: 'x', fits: true, source: 2, email: '' }]
  await button('Find people at Motu').click()
  await win.getByText(/no one whose role fits/).waitFor()
  ai.people = [{ name: 'Ada Lim', role: 'Head of Engineering', why: 'Leads the team.', fits: true, source: 2, email: 'ada@motu.test' }, { name: 'Cy Ode', role: 'Recruiter', why: 'Recruits.', fits: true, source: 1, email: 'guess@motu.test' }]
  await win.getByLabel('Look for someone else').fill('Head of Engineering')
  await button('Find').click()
  const ada = win.getByRole('region', { name: 'Ada Lim' }), cy = win.getByRole('region', { name: 'Cy Ode' })
  await ada.waitFor({ timeout: 20000 })
  assert.equal(await ada.getByRole('textbox').inputValue(), 'ada@motu.test')
  assert.equal(await cy.getByRole('textbox').inputValue(), '', 'an email that is not on the page is dropped')
  await cy.getByText(/couldn't confirm/).waitFor()
  await shot('outreach-people')
  await button('Remove Cy Ode').click()
  await cy.waitFor({ state: 'detached' })

  ai.emails = ['See https://evil.test/x', 'Hi Ada, I made this: https://my.site/plan Sam']
  await ada.getByRole('button', { name: 'Write email' }).click()
  await ada.getByLabel('Email text').waitFor()
  assert.match(ai.requests.at(-1).text, /measure the slow pages/)
  await ada.getByRole('button', { name: 'Open in Mail' }).click()
  assert.match((await app.evaluate(() => globalThis.cnOpened)).at(-1), /^mailto:ada%40motu\.test\?subject=PHP%20at%20Motu&body=Hi%20Ada/)
  await ada.getByRole('button', { name: 'Mark as sent' }).click()
  await ada.getByText(/No reply\? Follow up from/).waitFor()
  ai.emails = ['Hi Ada, one more idea. Sam']
  await ada.getByRole('button', { name: 'Write follow-up' }).click()
  await ada.getByLabel('Follow-up text').waitFor()
  await shot('outreach-email')
  await button('Back').click()
  await win.getByText(/Follow up with Ada Lim from/).waitFor()
})

await step('a report saved by the previous version still opens', async () => {
  const file = join(root, 'old-report.json')
  await invoke('sync:export', { filePath: file })
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const old = data.jobPostings.find((j) => j.id === job.id)
  const report = old.application.report
  Object.assign(report, { companyDetails: 'An older description.', fitWhy: 'An older reason.' })
  for (const key of ['employerType', 'employerValues', 'fitPoints']) delete report[key]
  old.updatedAt = Date.now() + 1000
  writeFileSync(file, JSON.stringify(data))
  await invoke('sync:import', { filePath: file })
  await openJob('PHP Developer')
  await button('Continue Application').click()
  await button('See your report').click()
  await win.getByText('An older description.').waitFor()
  await win.getByText('An older reason.').waitFor()
})

await step('answers carry over to the next job, and an invented apply link is dropped', async () => {
  ai.applyLink = 'https://evil.test/apply'
  const other = await makeJob('Backend Developer')
  const planned = await invoke('jobBoard:createPlan', other.id)
  assert.equal(planned.application.applyUrl, null)
  assert.match(await invoke('jobBoard:confirmedFacts', other.id), /payroll records/)
  assert.doesNotMatch(await invoke('jobBoard:confirmedFacts', other.id), /ran the servers/)
})

await step('a posting that cannot be checked still gets a standard plan, and can be retried', async () => {
  const other = await makeJob('Support Engineer')
  ai.failing = true
  const planned = await invoke('jobBoard:createPlan', other.id)
  assert.match(planned.application.planError, /unavailable/)
  assert.equal(planned.application.plan.length, 7)
  await invoke('jobBoard:addPlanItem', { id: other.id, title: 'Portfolio' })
  ai.failing = false
  const again = await invoke('jobBoard:createPlan', other.id)
  assert.equal(again.application.planError, '')
  assert.ok(again.application.plan.some((i) => i.title === 'Portfolio'))
})

await step('the application syncs, and survives an edit from an app that lacks it', async () => {
  const file = join(root, 'sync.json')
  await invoke('sync:link', { filePath: file })
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const mine = data.jobPostings.find((j) => j.id === job.id)
  assert.equal(mine.application.answers.length, 2)
  delete mine.application
  Object.assign(mine, { pinned: true, updatedAt: Date.now() + 5000 })
  writeFileSync(file, JSON.stringify(data))
  await invoke('sync:now')
  const after = await invoke('jobBoard:get', job.id)
  assert.equal(after.pinned, true)
  assert.equal(after.application.answers.length, 2)
  assert.match(await failure(invoke('jobBoard:setStage', { id: job.id, stage: 'nonsense' })), /invalid "stage"/)
  assert.deepEqual(errors, [])
})

await app.close(); server.close(); site.close()
console.log(`all ${n} job steps passed${bin ? ' (packaged app)' : ''}`)
