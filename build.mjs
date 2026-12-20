import * as esbuild from 'esbuild'
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { pathToFileURL } from 'node:url'

/** package.test.mjs imports ORT_FILES from here. Without this guard that import
 *  wipes dist and rebuilds it, quietly dropping whatever --bench had put there. */
const MAIN = argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href

const watch = process.argv.includes('--watch')
const dev = watch || process.argv.includes('--dev')
const bench = process.argv.includes('--bench')
// The bake-off pool costs 615MB of disk; only a model comparison needs it.
const pool = process.argv.includes('--pool')

const common = {
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  sourcemap: dev ? 'inline' : false,
  minify: !dev,
  logLevel: 'info',
  // SaneScroll's control styles its shadow root from a stylesheet imported as text.
  loader: { '.css': 'text' }
}

export const ORT_FILES = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs'
]

// Kept in step with STAGE1_MODEL in src/engine/embedder.ts; the package size
// test fails loudly if this drifts to a heavier model.
const SHIPPED_MODEL = 'Xenova/gte-small'

const builds = [
  { entryPoints: ['src/background/background.ts'], outfile: 'dist/background.js' },
  { entryPoints: ['src/content/content.ts'],       outfile: 'dist/content.js', format: 'iife' },
  { entryPoints: ['src/offscreen/offscreen.ts'],   outfile: 'dist/offscreen.js' },
  { entryPoints: ['src/options/options.ts'],       outfile: 'dist/options.js' },
  { entryPoints: ['src/popup/popup.ts'],           outfile: 'dist/popup.js' },
  // The site registry on `window`, so tests can run real site code against
  // captured markup without the rest of the extension. Outside dist: it is
  // not part of the package.
  { entryPoints: ['test/sites.bundle.ts'],         outfile: 'test/.build/sites.js', format: 'iife' }
]

// Calibration page. Built on demand, never shipped.
if (bench) builds.push({ entryPoints: ['test/bench/bench.ts'], outfile: 'dist/bench.js' })
// The report reads the shipped knots rather than restating them, so a re-fit
// cannot silently leave the benchmark measuring the old thresholds.
if (bench) builds.push({ entryPoints: ['src/engine/calibrate.ts'], outfile: 'dist/calibrate.mjs', minify: false })

/** id, label and hosts of every site, read from the registry itself so the
 *  manifest cannot drift from it. Site modules must not touch the DOM when
 *  they load (src/sites/types.ts), which is what makes this import safe. */
export async function loadSites() {
  const out = await esbuild.build({
    entryPoints: ['src/sites/index.ts'], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent'
  })
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)
  return mod.SITES.map(({ id, label, hosts, detect }) => ({ id, label, hosts, detect: typeof detect === 'function' }))
}

const exists = (p) => access(p).then(() => true, () => false)

/** One content-script entry carries the script and the shared CSS to every
 *  site; each site's own style.css gets an entry matching only its hosts, so
 *  no site's rules can reach another site's page.
 *
 *  A host the reader turns SaneScroll on for gets the script from the background
 *  worker instead, with `css/granted.css`: the sheets of every site that can
 *  recognise itself there (`detect`). Which one applies is not known until the
 *  page is read, and each sheet only styles its own site's markup. */
async function writeManifest(sites) {
  const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'))
  const hosts = [...new Set(sites.flatMap((s) => s.hosts))]
  manifest.host_permissions = hosts
  manifest.content_scripts = [
    { matches: hosts, js: ['content.js'], css: ['css/sanescroll.css'], run_at: 'document_start', all_frames: false }
  ]
  await mkdir('dist/css', { recursive: true })
  await writeFile('dist/css/sanescroll.css',
    (await Promise.all(['src/content/content.css', 'src/sites/kit/strip.css'].map((f) => readFile(f, 'utf8')))).join('\n'))
  const granted = []
  for (const s of sites) {
    const sheet = `src/sites/${s.id}/style.css`
    if (!(await exists(sheet))) continue
    if (s.detect) granted.push(await readFile(sheet, 'utf8'))
    if (!s.hosts.length) continue
    await cp(sheet, `dist/css/${s.id}.css`)
    manifest.content_scripts.push({ matches: s.hosts, css: [`css/${s.id}.css`], run_at: 'document_start', all_frames: false })
  }
  await writeFile('dist/css/granted.css', granted.join('\n'))
  await writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n')
}

async function copyStatic() {
  await writeManifest(await loadSites())
  // Weights and the ORT runtime ship inside the package: the extension must
  // work with no network at all, and a CDN fetch would leak which categories
  // a user is filtering on.
  // `models/` is also the bake-off pool. Only the engine's own weights ship;
  // the rest go in solely to compare candidates.
  if (pool) await cp('models', 'dist/models', { recursive: true })
  else await cp(`models/${SHIPPED_MODEL}`, `dist/models/${SHIPPED_MODEL}`, { recursive: true })
  // Which ORT variant loads is decided at runtime, and a missing one fails with
  // an opaque "no available backend found" -- so the set is pinned here and
  // asserted by test/unit/package.test.mjs rather than left to a wildcard.
  // WebGPU (jsep, 28MB) and JSPI (17MB) are excluded: this engine runs on the
  // WASM CPU backend, and shipping them triples the package for nothing.
  await mkdir('dist/ort', { recursive: true })
  const ortDir = 'node_modules/onnxruntime-web/dist'
  for (const f of ORT_FILES) await cp(`${ortDir}/${f}`, `dist/ort/${f}`)
  await cp('src/offscreen/offscreen.html', 'dist/offscreen.html')
  await cp('src/options/options.html', 'dist/options.html')
  await cp('src/popup/popup.html', 'dist/popup.html')
  if (bench) await cp('test/bench/bench.html', 'dist/bench.html')
  await cp('src/icons', 'dist/icons', { recursive: true }).catch(() => {})
  await cp('src/fonts', 'dist/fonts', { recursive: true })
}

if (MAIN) {
  await rm('dist', { recursive: true, force: true })
  await mkdir('dist', { recursive: true })
  if (watch) {
    for (const b of builds) (await esbuild.context({ ...common, ...b })).watch()
    await copyStatic()
    console.log('watching')
  } else {
    await Promise.all(builds.map((b) => esbuild.build({ ...common, ...b })))
    await copyStatic()
    console.log('built')
  }
}
