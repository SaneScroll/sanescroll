import * as esbuild from 'esbuild'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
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
  logLevel: 'info'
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
  // Bundled separately so tests can exercise adapters in a page without the
  // rest of the extension present.
  { entryPoints: ['src/adapters/testbundle.ts'],   outfile: 'dist/adapters.js', format: 'iife' }
]

// Calibration page. Built on demand, never shipped.
if (bench) builds.push({ entryPoints: ['test/bench/bench.ts'], outfile: 'dist/bench.js' })
// The report reads the shipped knots rather than restating them, so a re-fit
// cannot silently leave the benchmark measuring the old thresholds.
if (bench) builds.push({ entryPoints: ['src/engine/calibrate.ts'], outfile: 'dist/calibrate.mjs', minify: false })

async function copyStatic() {
  await cp('src/manifest.json', 'dist/manifest.json')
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
  const cssDir = 'src/content/css'
  const sheets = (await readdir(cssDir)).filter((f) => f.endsWith('.css')).sort()
  // base.css first: per-site sheets override its generic strip.
  sheets.sort((a, b) => (a === 'base.css' ? -1 : b === 'base.css' ? 1 : 0))
  const css = await Promise.all(sheets.map((f) => readFile(`${cssDir}/${f}`, 'utf8')))
  await writeFile('dist/hide.css', css.join('\n'))
  if (bench) await cp('test/bench/bench.html', 'dist/bench.html')
  await cp('src/icons', 'dist/icons', { recursive: true }).catch(() => {})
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
