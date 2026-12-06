/**
 * Scores every corpus post against every category through the shipped engine --
 * same q8 weights, same prompt ensemble, same ONNX runtime the extension loads.
 * A PyTorch proxy would measure a model the product never runs.
 *
 * Writes one margin per (post, category) pair to corpus/scores.json.
 *
 *   node build.mjs --bench && node test/bench/score.mjs
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { TOPICS } from './topics.mjs'

const DIR = new URL('./corpus/', import.meta.url)
const DIST = new URL('../../dist', import.meta.url).pathname
// Matches the cap in src/sites/kit/text.ts: the engine never sees more of a
// post than the content script sends it.
const MAX_TEXT = 1000
const BATCH = 16

const DERIVED = new Set(['scores.json', 'probes.json', 'detail.json'])
const only = process.argv.slice(2)
const files = (await readdir(DIR))
  .filter((f) => f.endsWith('.json') && !DERIVED.has(f))
  .filter((f) => !only.length || only.includes(f.replace('.json', '')))
const corpus = {}
for (const f of files) corpus[f.replace('.json', '')] = JSON.parse(await readFile(new URL(f, DIR), 'utf8'))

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

const t0 = Date.now()
await page.evaluate(() => bench.load())
// The category text is what a user types, not the internal id.
await page.evaluate((cats) => bench.setCategories(cats), TOPICS.map((t) => ({ id: t.id, text: t.type })))
console.error(`engine ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`)

// Written after every platform: a renderer that dies mid-run then costs one
// platform, not the whole sweep.
const path = new URL('scores.json', DIR)
const out = await readFile(path, 'utf8').then(JSON.parse).catch(() => ({}))
for (const [platform, rows] of Object.entries(corpus)) {
  const margins = []
  const start = Date.now()
  for (let i = 0; i < rows.length; i += BATCH) {
    const texts = rows.slice(i, i + BATCH).map((r) => r.text.slice(0, MAX_TEXT))
    const scored = await page.evaluate((t) => bench.stage1(t), texts)
    for (const per of scored) margins.push(Object.fromEntries(per.map((s) => [s.categoryId, s.margin])))
    if (i % (BATCH * 10) === 0) process.stderr.write(`  ${platform} ${i}/${rows.length}\r`)
  }
  const ms = Date.now() - start
  out[platform] = rows.map((r, i) => ({ topics: r.topics, margin: margins[i] }))
  console.error(`${platform}: ${rows.length} posts in ${(ms / 1000).toFixed(1)}s (${(ms / rows.length).toFixed(1)}ms/post)`)
  await writeFile(path, JSON.stringify(out))
}

await browser.close()
console.log('scored', Object.values(out).reduce((n, r) => n + r.length, 0), 'posts')
