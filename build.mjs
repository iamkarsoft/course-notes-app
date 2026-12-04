// Builds the app into out/:
//   out/main/index.mjs   main process (the Glaze app's main/ code on the Electron shim in platform/)
//   out/preload.cjs      window.glazeAPI bridge
//   out/assets/*.js      the two windows' renderers (the Glaze app's renderer/ code + the Glaze UI library)
//   out/assets/*.css     Glaze UI library styles + the app's Tailwind build
//   out/calendar-helper  EventKit helper for calendar plans
import * as esbuild from 'esbuild'
import { transformAsync } from '@babel/core'
import { compile } from '@tailwindcss/node'
import { Scanner } from '@tailwindcss/oxide'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const prod = process.argv.includes('--prod')
const root = import.meta.dirname
const r = (p) => resolve(root, p)
const helper = r('out/calendar-helper')
// Keep the compiled calendar helper between builds; swiftc takes a while.
const keepHelper = existsSync(helper) && statSync(helper).mtimeMs > statSync(r('platform/calendar-helper.swift')).mtimeMs
const savedHelper = keepHelper ? readFileSync(helper) : null
rmSync(r('out'), { recursive: true, force: true })
mkdirSync(r('out/assets'), { recursive: true })

const glaze = {
  '@glaze/core/backend': r('platform/backend.ts'),
  '@glaze/core/oauth': r('platform/oauth.ts'),
  '@glaze/core/components': r('vendor/glaze-core/components.js'),
  '@glaze/core/hooks': r('vendor/glaze-core/hooks.js'),
  '@glaze/core/utils': r('vendor/glaze-core/utils.js'),
}
const common = { bundle: true, logLevel: 'warning', sourcemap: prod ? false : 'linked', minify: prod, alias: glaze, legalComments: 'none' }

// The Glaze build runs the React Compiler over the renderer, and the app relies on it:
// some components call useMemo/useCallback after an early return, which the compiler
// turns into one memo cache at the top. Plain React would fail with "Rendered more hooks".
const reactCompiler = {
  name: 'react-compiler',
  setup(b) {
    b.onLoad({ filter: /[\\/]renderer[\\/].*\.tsx?$/ }, async ({ path: file }) => {
      const source = readFileSync(file, 'utf8')
      const out = await transformAsync(source, {
        filename: file, babelrc: false, configFile: false, sourceMaps: 'inline',
        parserOpts: { plugins: ['typescript', 'jsx'] },
        plugins: [['babel-plugin-react-compiler', { target: '19' }]],
      })
      return { contents: out.code, loader: file.endsWith('x') ? 'tsx' : 'ts' }
    })
  },
}

// CSS is built by Tailwind below, so the renderer's `import "../styles.css"` is dropped here.
const skipCss = { name: 'skip-css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })) } }

const main = esbuild.build({
  ...common,
  // Electron tells BrowserWindows apart from other windows by the class's name
  // (BrowserWindow.getAllWindows, fromWebContents…), so minifying must not rename the shim's subclass.
  keepNames: true,
  entryPoints: { 'main/index': 'platform/entry.ts' },
  outdir: 'out', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', target: 'node24',
  external: ['electron'],
  // Bundled CommonJS packages still call require() for Node's own modules.
  banner: { js: "import { createRequire as __cnRequire } from 'node:module'; const require = __cnRequire(import.meta.url);" },
  define: { 'process.env.GLAZE_DEV_HARNESS': '"0"' },
})
const preload = esbuild.build({ ...common, entryPoints: { preload: 'platform/preload.ts' }, outdir: 'out', outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', target: 'node24', external: ['electron'] })
const renderer = esbuild.build({
  ...common,
  entryPoints: { 'main-window': 'renderer/main/index.tsx', 'settings-window': 'renderer/settings/index.tsx' },
  outdir: 'out/assets', platform: 'browser', format: 'iife', target: 'chrome140', jsx: 'automatic',
  plugins: [skipCss, reactCompiler],
  define: {
    'process.env.NODE_ENV': prod ? '"production"' : '"development"',
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
    'import.meta.env.MODE': '"production"',
    'import.meta.hot': 'undefined',
    __APP_DISPLAY_NAME__: '"Course Notes"',
  },
})

// ── Styles ─────────────────────────────────────────────────────────────
async function css() {
  const base = r('renderer')
  const input = `@import "tailwindcss" source(none);\n@import "../vendor/glaze-core/components.tailwind.css";\n@import "./styles.css";\n`
  const compiler = await compile(input, { base, onDependency: () => {} })
  const scanner = new Scanner({ sources: compiler.sources })
  writeFileSync(r('out/assets/app.css'), compiler.build(scanner.scan()))
  // The Glaze host injects its UI library's precompiled styles and fonts; here they ship as files.
  const glazeCss = readFileSync(r('vendor/glaze-core/components.css'), 'utf8').replaceAll('glaze-core://fonts/', '../fonts/')
  writeFileSync(r('out/assets/glaze-components.css'), glazeCss)
  cpSync(r('vendor/glaze-core/fonts'), r('out/fonts'), { recursive: true })
}

function html(name) {
  const page = readFileSync(r(`${name}.html`), 'utf8')
  const entry = /<script type="module" src="\.\/renderer\/[^"]+"><\/script>/
  if (!entry.test(page)) throw new Error(`${name}.html: renderer script tag not found`)
  const out = page
    .replace(entry, `<link rel="stylesheet" href="./assets/glaze-components.css" />\n    <link rel="stylesheet" href="./assets/app.css" />\n    <script defer src="./assets/${name}.js"></script>`)
    .replace(/<title>[^<]*<\/title>/, '<title>Course Notes</title>')
  writeFileSync(r(`out/${name}.html`), out)
}

function calendarHelper() {
  if (savedHelper) return writeFileSync(helper, savedHelper, { mode: 0o755 })
  try {
    execFileSync('swiftc', ['-O', '-o', helper, r('platform/calendar-helper.swift')], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (error) {
    console.warn(`calendar helper not built (calendar plans won't work): ${String(error.stderr || error.message).split('\n')[0]}`)
  }
}

await Promise.all([main, preload, renderer, css()])
html('main-window')
html('settings-window')
calendarHelper()
mkdirSync(dirname(helper), { recursive: true })
console.log(`built out/ (${prod ? 'production' : 'development'})`)
