// Saves real markup to src/sites/<id>/test/captured.html for every site
// whose fixtures name a `captured.url`, so sites are written against actual
// DOM, not guesses. `node test/capture.mjs bluesky` captures one.
import puppeteer from 'puppeteer'
import { CHROME } from './chrome.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { sites } from './sites.mjs'

const only = process.argv.slice(2)
// Built by build.mjs: capture after a build, so the probe runs current code.
const BUNDLE = readFileSync('test/.build/sites.js', 'utf8')

/** Captures run logged out, but even an anonymous session's tokens have no
 *  business in the repository. */
const scrub = (html) => html
  .replace(/(name="csrf-token" content=")[^"]*/g, '$1')
  .replace(/(name="authenticity_token" value=")[^"]*/g, '$1')
const TARGETS = (await sites())
  .filter((s) => s.captured?.url && (!only.length || only.includes(s.id)))
  .map((s) => ({ id: s.id, url: s.captured.url, wait: s.captured.wait ?? s.feeds[0].posts, out: `${s.dir}/test/captured.html` }))

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })

for (const t of TARGETS) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 2000 })
  try {
    await page.goto(t.url, { waitUntil: 'networkidle2', timeout: 45000 })
    await page.waitForSelector(t.wait, { timeout: 25000 }).catch(() => {})
    await new Promise(r => setTimeout(r, 3000))
    writeFileSync(t.out, scrub(await page.content()))
    // What the site's own code finds in what was just saved. Evaluated rather
    // than added as a script tag, which the page's CSP may refuse.
    await page.evaluate(BUNDLE)
    const probe = await page.evaluate((id) => {
      const site = window.__cleanscroll.SITES.find((s) => s.id === id)
      const posts = site.posts(document)
      const texts = posts.map((p) => site.text(p))
      return { posts: posts.length, withText: texts.filter(Boolean).length, keys: new Set(posts.map((p) => site.key(p))).size, first: texts[0]?.slice(0, 80) }
    }, t.id)
    console.log(t.id, JSON.stringify(probe))
  } catch (e) {
    console.log(t.id, 'FAILED', e.message.slice(0, 120))
  }
  await page.close()
}
await browser.close()
