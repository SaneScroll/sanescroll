import puppeteer from 'puppeteer'
import { cp, rm, readFile, writeFile } from 'node:fs/promises'
import { constants, rmSync } from 'node:fs'
import { CHROME } from '../chrome.mjs'
import { sites } from '../sites.mjs'
import { render } from './posts.mjs'

const DIST = new URL('../../dist', import.meta.url).pathname
/** One copy per test process: the suites run side by side. */
const GRANTED = new URL(`../.build/granted-${process.pid}`, import.meta.url).pathname

export async function launch() {
  const ext = await granted()
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--disable-extensions-except=${ext}`,
      `--load-extension=${ext}`
    ]
  })
  const id = await extensionId(browser)
  await registered(browser)
  return { browser, id }
}

/** The extension as it is once the reader has turned CleanScroll on for every
 *  feed marked `granted`: a reader grants a host from the popup, through a
 *  prompt a test cannot answer, so the grant is written into a copy of the
 *  manifest instead. The background worker cannot tell the difference, and
 *  registers its content script there as it would for the reader. */
async function granted() {
  const hosts = (await sites()).flatMap((s) => s.feeds.filter((f) => f.granted).map((f) => `*://${new URL(f.url).hostname}/*`))
  await rm(GRANTED, { recursive: true, force: true })
  // A clone where the disk supports it: the package carries the model.
  await cp(DIST, GRANTED, { recursive: true, mode: constants.COPYFILE_FICLONE })
  const manifest = JSON.parse(await readFile(`${GRANTED}/manifest.json`, 'utf8'))
  manifest.host_permissions = [...manifest.host_permissions, ...hosts]
  await writeFile(`${GRANTED}/manifest.json`, JSON.stringify(manifest, null, 2))
  process.on('exit', () => rmSync(GRANTED, { recursive: true, force: true }))
  return GRANTED
}

/** Waits for the worker to register its script on the granted hosts, which
 *  it does as the extension installs. */
async function registered(browser, timeoutMs = 10000) {
  const target = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'))
  const worker = await target.worker()
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const n = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts().then((s) => s.length))
    if (n > 0) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('the background worker never registered its script on the granted hosts')
}

async function extensionId(browser, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const target = browser.targets().find(
      (t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://')
    )
    if (target) return new URL(target.url()).host
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('extension service worker never appeared')
}

/** Write settings straight into extension storage from an extension page. */
export async function setSettings(browser, id, settings) {
  const page = await browser.newPage()
  await page.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((s) => chrome.storage.local.set({ settings: s }), settings)
  await page.close()
}

/** Serve a site's synthetic feed (its test/fixtures.mjs) at the real origin,
 *  so the manifest's content-script match patterns, and the registered ones
 *  on granted hosts, are exercised exactly as they ship. */
export async function openFeed(browser, feed) {
  const { url } = feed
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    if (req.url() === url || req.url() === url.replace(/\/$/, '')) {
      const body = render(feed)
      req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body })
      return
    }
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      req.respond({ status: 200, contentType: 'text/html', body: '<html></html>' })
      return
    }
    req.abort()
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  return page
}

/** Waits for a verdict on every post, not just for hide-first to let go:
 *  a post the engine is slow on is released before it is judged. */
export async function waitForVerdicts(page, selector, timeoutMs = 90000) {
  await page.waitForFunction(
    (sel) => {
      const nodes = [...document.querySelectorAll(sel)]
      return nodes.length > 0 && nodes.every((n) => n.hasAttribute('data-cleanscroll-judged') && !n.hasAttribute('data-cleanscroll-pending'))
    },
    { timeout: timeoutMs, polling: 500 },
    selector
  )
}

/** Drive the real background -> offscreen path from an extension page, so a
 *  test can see the scores themselves rather than only their visible effect. */
export async function classifyViaBackground(browser, id, posts) {
  const page = await browser.newPage()
  await page.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  const reply = await page.evaluate(
    (p) => chrome.runtime.sendMessage({ kind: 'classify', posts: p }),
    posts
  )
  await page.close()
  return reply
}

/** The visible Show control for a hidden post. Each site draws it somewhere
 *  different: inside the post, in its article or list item (the node the
 *  feed measures), or just before it. */
export async function showControl(post) {
  const handle = await post.evaluateHandle((el) => {
    const scopes = [el, el.closest('article'), el.closest('li'), el.previousElementSibling].filter(Boolean)
    for (const s of scopes) {
      for (const c of s.querySelectorAll('[data-cleanscroll-toggle]')) if (c.getClientRects().length) return c
    }
    return null
  })
  return handle.asElement()
}

/** Add one post to an open feed, in the site's own markup, as infinite scroll
 *  would. */
export async function appendPost(page, feed, post) {
  const html = feed.html([post])
  await page.evaluate((html, sel) => {
    const node = new DOMParser().parseFromString(html, 'text/html').querySelector(sel)
    const last = [...document.querySelectorAll(sel)].at(-1)
    last.after(document.importNode(node, true))
  }, html, feed.posts)
}
