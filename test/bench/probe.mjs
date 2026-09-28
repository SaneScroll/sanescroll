/**
 * One embedding pass that keeps every similarity the sweep could need: each
 * post against every template instantiation and every candidate negative, plus
 * the probes' own Gram matrix. sweep.mjs then reconstructs any prototype or
 * negative bank from these without touching the model again.
 *
 *   node build.mjs --bench && node test/bench/probe.mjs [platform ...]
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { TOPICS } from './topics.mjs'
import { TEMPLATE_POOL, NEGATIVE_POOL } from './probes.mjs'

const DIR = new URL('./corpus/', import.meta.url)
const DIST = new URL('../../dist', import.meta.url).pathname
const MAX_TEXT = 1000
const BATCH = 16
const DERIVED = new Set(['scores.json', 'probes.json', 'detail.json'])

/** Probe order is the contract between this file and sweep.mjs: every
 *  template for topic 0, then for topic 1, and the negatives last. */
export const probeList = () => [
  ...TOPICS.flatMap((t) => TEMPLATE_POOL.map((p) => p.replace('{c}', t.type))),
  ...NEGATIVE_POOL
]

const only = process.argv.slice(2)
const files = (await readdir(DIR))
  .filter((f) => f.endsWith('.json') && !DERIVED.has(f))
  .filter((f) => !only.length || only.includes(f.replace('.json', '')))

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', `--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`]
})

const deadline = Date.now() + 20000
let id
while (Date.now() < deadline && !id) {
  const t = browser.targets().find((x) => x.type() === 'service_worker' && x.url().startsWith('chrome-extension://'))
  if (t) id = new URL(t.url()).host
  else await new Promise((r) => setTimeout(r, 250))
}
if (!id) throw new Error('extension service worker never appeared')

const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text().slice(0, 200)) })
await page.goto(`chrome-extension://${id}/bench.html`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => globalThis.bench, { timeout: 30000 })
await page.evaluate(() => bench.load())

const probes = probeList()
const path = new URL('probes.json', DIR)
const out = await readFile(path, 'utf8').then(JSON.parse).catch(() => ({ platforms: {} }))
out.probes = probes

// Four decimals: cosines live in [-1, 1] and the thresholds being fitted sit
// around 0.01, so the rounding is three orders below anything measured.
const round = (x) => Math.round(x * 1e4) / 1e4

for (const f of files) {
  const platform = f.replace('.json', '')
  const rows = JSON.parse(await readFile(new URL(f, DIR), 'utf8'))
  const sims = []
  const start = Date.now()
  for (let i = 0; i < rows.length; i += BATCH) {
    const texts = rows.slice(i, i + BATCH).map((r) => r.text.slice(0, MAX_TEXT))
    const r = await page.evaluate((t, p) => bench.probe(t, p), texts, probes)
    if (!out.gram) out.gram = r.gram.map((row) => row.map(round))
    for (const row of r.sims) sims.push(row.map(round))
    if (i % (BATCH * 10) === 0) process.stderr.write(`  ${platform} ${i}/${rows.length}\r`)
  }
  const ms = Date.now() - start
  out.platforms[platform] = rows.map((r, i) => ({ topics: r.topics, sims: sims[i] }))
  console.error(`${platform}: ${rows.length} posts in ${(ms / 1000).toFixed(1)}s (${(ms / rows.length).toFixed(1)}ms/post)`)
  await writeFile(path, JSON.stringify(out))
}

await browser.close()
console.log('probed', Object.values(out.platforms).reduce((n, r) => n + r.length, 0), 'posts against', probes.length, 'probes')
