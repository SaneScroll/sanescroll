/**
 * SaneScroll's cost on a heavy X timeline, measured in Chrome over the
 * DevTools Protocol. Not part of `npm test`: it takes a minute, and the
 * numbers are for reading, not for a pass/fail gate on every machine.
 *
 *   node test/perf/twitter.perf.mjs [--ext dist] [--label after] [--runs 3] [--json out.json]
 *   node test/perf/twitter.perf.mjs --compare before.json after.json
 *
 * --ext points at a built extension (`npm run build` writes dist/), so two
 * builds can be measured side by side. Each run loads the extension in a
 * fresh Chrome for Testing, serves test/perf/feed.mjs at https://x.com/home,
 * and measures five phases:
 *
 *   load     200 tweets parse, the content script judges what is near the
 *            viewport, the model answers
 *   scroll   a fast flick: 50 new tweets appended, 5 a frame, while scrolling
 *   churn    500 changes that are not posts (counters ticking inside tweets,
 *            the sidebar's trends and clock) over 2.5 seconds
 *   idle     5 seconds with nothing happening
 *   hover    the pointer moved across 50 tweets
 *
 * Per phase it reports Performance.getMetrics deltas for the whole page
 * (LayoutCount, RecalcStyleCount, ScriptDuration, TaskDuration), and, from a
 * trace, the main-thread time spent in the content script itself, with the
 * layouts and style recalcs the content script forced. Calls the content
 * script makes to getComputedStyle, getBoundingClientRect and
 * elementFromPoint are counted by wrapping them in its own isolated world.
 * Long tasks and frame times come from the page.
 */
import puppeteer from 'puppeteer'
import { readFile, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { CHROME } from '../chrome.mjs'
import { page as feedPage } from './feed.mjs'

const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 ? argv[i + 1] : fallback
}

const URL_HOME = 'https://x.com/home'
const INITIAL = 200

const SETTINGS = {
  categories: [
    { id: 'perf-topic', text: 'crypto, memecoins and NFTs', enabled: true, sensitivity: 50, action: 'collapse' },
    { id: 'perf-rule', text: '@spambot', enabled: true, sensitivity: 50, action: 'collapse' },
    { id: 'perf-ads', text: 'is:ad', enabled: true, sensitivity: 50, action: 'vanish' }
  ],
  platforms: {},
  hideFirst: true,
  engine: { backend: 'local', llm: { baseUrl: 'https://openrouter.ai/api/v1', model: '' } },
  modes: {},
  spoilers: ''
}

const TRACE_CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute']

async function launch(ext) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--window-size=1280,900']
  })
  const target = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 20000 })
  const id = new URL(target.url()).host
  const opt = await browser.newPage()
  await opt.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opt.evaluate((s) => chrome.storage.local.set({ settings: s }), SETTINGS)
  await opt.close()
  return { browser, id }
}

async function openFeed(browser) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  const body = feedPage(INITIAL)
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    if (req.url() === URL_HOME) return req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body })
    if (req.isNavigationRequest()) return req.respond({ status: 200, contentType: 'text/html', body: '<html></html>' })
    req.abort()
  })
  return page
}

/** The content script's isolated world, found by its origin, with its DOM
 *  reads wrapped so they can be counted. */
async function instrument(cdp, id) {
  const contexts = []
  cdp.on('Runtime.executionContextCreated', ({ context }) => contexts.push(context))
  await cdp.send('Runtime.enable')
  const deadline = Date.now() + 10000
  let ctx
  while (!(ctx = contexts.find((c) => c.auxData?.type === 'isolated' && c.origin?.includes(id))) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100))
  }
  if (!ctx) throw new Error('content script world not found')
  await cdp.send('Runtime.evaluate', {
    contextId: ctx.id,
    expression: `(() => {
      const c = globalThis.__perfCounts = { getComputedStyle: 0, getBoundingClientRect: 0, elementFromPoint: 0 }
      const g = window.getComputedStyle
      window.getComputedStyle = function (...a) { c.getComputedStyle++; return g.apply(this, a) }
      const b = Element.prototype.getBoundingClientRect
      Element.prototype.getBoundingClientRect = function () { c.getBoundingClientRect++; return b.call(this) }
      const e = Document.prototype.elementFromPoint
      Document.prototype.elementFromPoint = function (...a) { c.elementFromPoint++; return e.apply(this, a) }
    })()`
  })
  return async () => {
    const { result } = await cdp.send('Runtime.evaluate', { contextId: ctx.id, expression: 'JSON.stringify(globalThis.__perfCounts)', returnByValue: true })
    return JSON.parse(result.value)
  }
}

async function metrics(cdp) {
  const { metrics: list } = await cdp.send('Performance.getMetrics')
  return Object.fromEntries(list.map((m) => [m.name, m.value]))
}

/** Writes to SaneScroll's own control (its shadow root) during a phase. */
const watchUi = () => {
  const host = document.getElementById('sanescroll-ui')
  window.__uiWrites = 0
  if (!host?.shadowRoot) return
  window.__uiObs?.disconnect()
  window.__uiObs = new MutationObserver((r) => { window.__uiWrites += r.length })
  window.__uiObs.observe(host.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true })
}

/** Main-thread time in the content script, and the layouts and style
 *  recalcs it forced, from a trace. */
function attribute(trace, id) {
  const events = trace.traceEvents
  const main = new Set()
  for (const e of events) {
    if (e.name === 'thread_name' && e.args?.name === 'CrRendererMain') main.add(`${e.pid}:${e.tid}`)
  }
  const ours = (url) => typeof url === 'string' && url.includes(id)
  const onMain = (e) => main.has(`${e.pid}:${e.tid}`)
  let scriptMs = 0
  let end = -1
  const calls = events
    .filter((e) => e.ph === 'X' && onMain(e) && (e.name === 'FunctionCall' || e.name === 'EvaluateScript' || e.name === 'v8.callFunction') && ours(e.args?.data?.url ?? e.args?.data?.scriptName))
    .sort((a, b) => a.ts - b.ts)
  for (const e of calls) {
    if (e.ts < end) continue
    scriptMs += (e.dur ?? 0) / 1000
    end = e.ts + (e.dur ?? 0)
  }
  // A layout or style recalc that runs inside one of the content script's
  // calls is one it forced: the browser would otherwise have done it once,
  // at the next frame.
  const forced = { layouts: 0, layoutMs: 0, recalcs: 0, recalcMs: 0 }
  const spans = calls.map((e) => [e.pid, e.tid, e.ts, e.ts + (e.dur ?? 0)])
  const inside = (e) => spans.some(([pid, tid, a, b]) => pid === e.pid && tid === e.tid && e.ts >= a && e.ts < b)
  for (const e of events) {
    if (e.ph !== 'X' || !onMain(e)) continue
    const layout = e.name === 'Layout'
    const recalc = e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles'
    if (!(layout || recalc) || !inside(e)) continue
    if (layout) { forced.layouts++; forced.layoutMs += (e.dur ?? 0) / 1000 }
    else { forced.recalcs++; forced.recalcMs += (e.dur ?? 0) / 1000 }
  }
  return { scriptMs, calls: calls.length, ...forced }
}

const FIELDS = ['LayoutCount', 'RecalcStyleCount', 'ScriptDuration', 'TaskDuration']

async function phase(name, page, cdp, counts, id, run) {
  const before = await metrics(cdp)
  const c0 = await counts()
  const lt0 = await page.evaluate(() => window.__perf.longtasks.length)
  await page.evaluate(watchUi)
  await page.tracing.start({ categories: TRACE_CATEGORIES })
  const frames = (await run()) ?? []
  const trace = JSON.parse(new TextDecoder().decode(await page.tracing.stop()))
  const after = await metrics(cdp)
  const c1 = await counts()
  const { longtasks, uiWrites } = await page.evaluate((n) => ({ longtasks: window.__perf.longtasks.slice(n), uiWrites: window.__uiWrites }), lt0)
  const page_ = {}
  for (const f of FIELDS) page_[f] = f.endsWith('Duration') ? (after[f] - before[f]) * 1000 : after[f] - before[f]
  const sorted = [...frames].sort((a, b) => a - b)
  return {
    phase: name,
    page: page_,
    ext: attribute(trace, id),
    calls: Object.fromEntries(Object.keys(c1).map((k) => [k, c1[k] - c0[k]])),
    longtasks: longtasks.length,
    longestTaskMs: Math.max(0, ...longtasks.map((t) => t.duration)),
    uiWrites,
    frames: frames.length,
    p95FrameMs: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0,
    droppedFrames: frames.filter((t) => t > 25).length
  }
}

async function once(ext) {
  const { browser, id } = await launch(ext)
  try {
    const page = await openFeed(browser)
    const cdp = await page.createCDPSession()
    await cdp.send('Performance.enable')
    const results = []
    // load: from navigation to every tweet near the viewport judged.
    const before = { LayoutCount: 0, RecalcStyleCount: 0, ScriptDuration: 0, TaskDuration: 0 }
    await page.tracing.start({ categories: TRACE_CATEGORIES })
    const t0 = Date.now()
    await page.goto(URL_HOME, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => {
      const near = [...document.querySelectorAll('article[data-testid="tweet"]')].filter((a) => {
        const r = a.getBoundingClientRect()
        return r.top < innerHeight + 600 && r.bottom > -600
      })
      return near.length > 0 && near.every((a) => a.hasAttribute('data-sanescroll-judged'))
    }, { timeout: 120000, polling: 100 })
    const loadMs = Date.now() - t0
    const trace = JSON.parse(new TextDecoder().decode(await page.tracing.stop()))
    const counts = await instrument(cdp, id)
    const m = await metrics(cdp)
    const nodes = await page.evaluate(() => {
      const a = [...document.querySelectorAll('article[data-testid="tweet"]')]
      return Math.round(a.reduce((n, el) => n + el.getElementsByTagName('*').length, 0) / a.length)
    })
    results.push({
      phase: 'load',
      page: Object.fromEntries(FIELDS.map((f) => [f, f.endsWith('Duration') ? (m[f] - before[f]) * 1000 : m[f]])),
      ext: attribute(trace, id),
      calls: {},
      longtasks: await page.evaluate(() => window.__perf.longtasks.length),
      longestTaskMs: await page.evaluate(() => Math.max(0, ...window.__perf.longtasks.map((t) => t.duration))),
      uiWrites: null,
      frames: 0, p95FrameMs: 0, droppedFrames: 0,
      wallMs: loadMs,
      nodesPerTweet: nodes
    })
    // Let the rest of the first screen settle before the timed phases.
    await new Promise((r) => setTimeout(r, 1500))
    results.push(await phase('scroll', page, cdp, counts, id, () => page.evaluate(() => window.__perf.scrollInsert(50, 5))))
    await new Promise((r) => setTimeout(r, 1500))
    results.push(await phase('churn', page, cdp, counts, id, () => page.evaluate(() => window.__perf.churn(500, 2500))))
    await new Promise((r) => setTimeout(r, 500))
    results.push(await phase('idle', page, cdp, counts, id, () => page.evaluate(() => window.__perf.idle(5000))))
    // hover: the pointer crossing 50 tweets. They are scrolled through once
    // first, untimed, so the phase measures hovering, not judging.
    const boxes = await page.evaluate(() => [...document.querySelectorAll('article[data-testid="tweet"]')].slice(0, 50).map((a) => {
      const r = a.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + window.scrollY + 40 }
    }))
    for (const b of boxes) {
      await page.evaluate((y) => window.scrollTo(0, y - 300), b.y)
      await new Promise((r) => setTimeout(r, 30))
    }
    await new Promise((r) => setTimeout(r, 2500))
    results.push(await phase('hover', page, cdp, counts, id, async () => {
      for (const b of boxes) {
        await page.evaluate((y) => window.scrollTo(0, y - 300), b.y)
        await page.mouse.move(b.x, 300)
        await page.mouse.move(b.x + 20, 310)
      }
      return []
    }))
    return results
  } finally {
    await browser.close()
  }
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0
}

/** The median of each number across runs, phase by phase. */
function combine(runs) {
  return runs[0].map((p, i) => {
    const all = runs.map((r) => r[i])
    const med = (get) => median(all.map(get))
    return {
      phase: p.phase,
      page: Object.fromEntries(FIELDS.map((f) => [f, med((r) => r.page[f])])),
      ext: Object.fromEntries(Object.keys(p.ext).map((k) => [k, med((r) => r.ext[k])])),
      calls: Object.fromEntries(Object.keys(p.calls).map((k) => [k, med((r) => r.calls[k])])),
      longtasks: med((r) => r.longtasks),
      longestTaskMs: med((r) => r.longestTaskMs),
      uiWrites: p.uiWrites === null ? null : med((r) => r.uiWrites),
      frames: med((r) => r.frames),
      p95FrameMs: med((r) => r.p95FrameMs),
      droppedFrames: med((r) => r.droppedFrames),
      ...(p.wallMs !== undefined ? { wallMs: med((r) => r.wallMs), nodesPerTweet: p.nodesPerTweet } : {})
    }
  })
}

const f1 = (n) => (n === null || n === undefined ? '–' : Number.isInteger(n) ? String(n) : n.toFixed(1))

function table(label, rows) {
  const out = [`### ${label}`, '',
    '| phase | ext script ms | ext forced layouts | ext forced recalcs | getComputedStyle | getBoundingClientRect | elementFromPoint | UI writes | page Layouts | page Recalcs | page Script ms | page Task ms | long tasks | p95 frame ms |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|']
  for (const r of rows) {
    out.push(`| ${r.phase} | ${f1(r.ext.scriptMs)} | ${f1(r.ext.layouts)} | ${f1(r.ext.recalcs)} | ${f1(r.calls.getComputedStyle)} | ${f1(r.calls.getBoundingClientRect)} | ${f1(r.calls.elementFromPoint)} | ${f1(r.uiWrites)} | ${f1(r.page.LayoutCount)} | ${f1(r.page.RecalcStyleCount)} | ${f1(r.page.ScriptDuration)} | ${f1(r.page.TaskDuration)} | ${f1(r.longtasks)} | ${f1(r.p95FrameMs)} |`)
  }
  return out.join('\n')
}

function compare(a, b) {
  const out = [`### ${a.label} → ${b.label}`, '',
    '| phase | metric | ' + a.label + ' | ' + b.label + ' |', '|---|---|---|---|']
  const rows = [
    ['ext script ms', (r) => r.ext.scriptMs],
    ['ext forced layouts', (r) => r.ext.layouts],
    ['ext forced style recalcs', (r) => r.ext.recalcs],
    ['getComputedStyle calls', (r) => r.calls.getComputedStyle],
    ['getBoundingClientRect calls', (r) => r.calls.getBoundingClientRect],
    ['elementFromPoint calls', (r) => r.calls.elementFromPoint],
    ['UI writes', (r) => r.uiWrites],
    ['page LayoutCount', (r) => r.page.LayoutCount],
    ['page RecalcStyleCount', (r) => r.page.RecalcStyleCount],
    ['page ScriptDuration ms', (r) => r.page.ScriptDuration],
    ['page TaskDuration ms', (r) => r.page.TaskDuration],
    ['long tasks', (r) => r.longtasks],
    ['p95 frame ms', (r) => r.p95FrameMs]
  ]
  for (let i = 0; i < a.rows.length; i++) {
    for (const [name, get] of rows) {
      const x = get(a.rows[i]); const y = get(b.rows[i])
      if (x === undefined && y === undefined) continue
      out.push(`| ${a.rows[i].phase} | ${name} | ${f1(x)} | ${f1(y)} |`)
    }
  }
  return out.join('\n')
}

if (argv.includes('--compare')) {
  const i = argv.indexOf('--compare')
  const [a, b] = await Promise.all([argv[i + 1], argv[i + 2]].map(async (f) => JSON.parse(await readFile(f, 'utf8'))))
  console.log(compare(a, b))
} else {
  const ext = arg('ext', new URL('../../dist', import.meta.url).pathname)
  const label = arg('label', 'current')
  const n = Number(arg('runs', '3'))
  const runs = []
  for (let i = 0; i < n; i++) {
    runs.push(await once(ext))
    process.stderr.write(`run ${i + 1}/${n} done\n`)
  }
  const rows = combine(runs)
  console.log(table(`${label} (median of ${n})`, rows))
  const load = rows[0]
  console.log(`\nload: ${f1(load.wallMs)} ms to judge the first screen, ${load.nodesPerTweet} elements per tweet`)
  const out = arg('json')
  if (out) await writeFile(out, JSON.stringify({ label, ext, runs: n, rows }, null, 2))
}
