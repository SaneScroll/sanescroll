/**
 * One embedding pass over the corpus that keeps every similarity behind a
 * score -- each category prototype and each negative. Threshold re-fits and
 * alternative negative banks are then offline arithmetic over corpus/detail.json.
 *
 *   node build.mjs --bench && node test/bench/detail.mjs [platform ...]
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { TOPICS } from './topics.mjs'

const DIR = new URL('./corpus/', import.meta.url)
const DIST = new URL('../../dist', import.meta.url).pathname
const MAX_TEXT = 1000
const BATCH = 16

const only = process.argv.slice(2)
const skip = new Set(['scores.json', 'detail.json'])
const files = (await readdir(DIR))
  .filter((f) => f.endsWith('.json') && !skip.has(f))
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
await page.evaluate((cats) => bench.setCategories(cats), TOPICS.map((t) => ({ id: t.id, text: t.type })))

const path = new URL('detail.json', DIR)
const out = await readFile(path, 'utf8').then(JSON.parse).catch(() => ({}))
for (const f of files) {
  const platform = f.replace('.json', '')
  const rows = JSON.parse(await readFile(new URL(f, DIR), 'utf8'))
  const acc = []
  const start = Date.now()
  for (let i = 0; i < rows.length; i += BATCH) {
    const texts = rows.slice(i, i + BATCH).map((r) => r.text.slice(0, MAX_TEXT))
    acc.push(...(await page.evaluate((t) => bench.detail(t), texts)))
  }
  out[platform] = rows.map((r, i) => ({ topics: r.topics, proto: acc[i].proto, neg: acc[i].neg }))
  await writeFile(path, JSON.stringify(out))
  console.error(`${platform}: ${rows.length} in ${((Date.now() - start) / 1000).toFixed(1)}s`)
}
await browser.close()
