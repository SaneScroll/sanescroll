import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { FEEDS } from './feed.mjs'

const DIST = new URL('../../dist', import.meta.url).pathname

export async function launch() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`
    ]
  })
  const id = await extensionId(browser)
  return { browser, id }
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

/** Serve synthetic feeds at the real origins so the manifest's content-script
 *  match patterns are exercised exactly as they ship. */
export async function openFeed(browser, url) {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    if (req.url() === url || req.url() === url.replace(/\/$/, '')) {
      const body = FEEDS[url]()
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

export async function waitForVerdicts(page, selector, timeoutMs = 90000) {
  await page.waitForFunction(
    (sel) => {
      const nodes = [...document.querySelectorAll(sel)]
      return nodes.length > 0 && nodes.every((n) => !n.hasAttribute('data-sift-pending'))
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
 *  different: inside the post, in its article, or just before it. */
export async function showControl(post) {
  const handle = await post.evaluateHandle((el) => {
    const scopes = [el, el.closest('article'), el.previousElementSibling].filter(Boolean)
    for (const s of scopes) {
      for (const c of s.querySelectorAll('[data-sift-toggle]')) if (c.getClientRects().length) return c
    }
    return null
  })
  return handle.asElement()
}
