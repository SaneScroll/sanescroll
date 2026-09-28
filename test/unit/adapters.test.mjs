import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'

let browser
before(async () => {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
})
after(async () => { await browser?.close() })

/** Runs the real bundled adapter code against captured markup in a real browser. */
async function run(fixture, adapterId) {
  const page = await browser.newPage()
  await page.setContent(readFileSync(`test/fixtures/${fixture}.html`, 'utf8'), { waitUntil: 'domcontentloaded' })
  await page.addScriptTag({ path: 'dist/adapters.js' })
  const out = await page.evaluate((id) => {
    const a = window.__sift.ADAPTERS.find((x) => x.id === id)
    const nodes = a.postNodes(document)
    return {
      count: nodes.length,
      keys: nodes.map((n) => a.key(n)),
      texts: nodes.map((n) => a.extractText(n))
    }
  }, adapterId)
  await page.close()
  return out
}

for (const [fixture, id, minPosts] of [['bluesky', 'bluesky', 20], ['mastodon', 'mastodon', 15], ['hackernews', 'hackernews', 25]]) {
  test(`${id}: finds posts in real captured markup`, async () => {
    const r = await run(fixture, id)
    assert.ok(r.count >= minPosts, `expected >= ${minPosts} posts, got ${r.count}`)
  })

  test(`${id}: every post yields a stable key`, async () => {
    const r = await run(fixture, id)
    const missing = r.keys.filter((k) => !k).length
    assert.equal(missing, 0, `${missing}/${r.count} posts had no key`)
  })

  test(`${id}: keys are unique`, async () => {
    const r = await run(fixture, id)
    assert.equal(new Set(r.keys).size, r.keys.length, 'duplicate keys would cross-contaminate verdicts')
  })

  test(`${id}: extracts non-empty text for most posts`, async () => {
    const r = await run(fixture, id)
    const withText = r.texts.filter((t) => t && t.length > 0).length
    // Mastodon virtualises: off-screen articles legitimately carry no text.
    const floor = id === 'mastodon' ? 1 : Math.ceil(r.count * 0.8)
    assert.ok(withText >= floor, `only ${withText}/${r.count} posts had text`)
  })

  test(`${id}: does not leak chrome/script text into post text`, async () => {
    const r = await run(fixture, id)
    for (const t of r.texts.filter(Boolean)) {
      assert.ok(!t.includes('function('), 'script content leaked into extracted text')
      assert.ok(t.length <= 1000, 'text was not capped')
    }
  })
}

test('adapterFor routes hosts correctly', async () => {
  const page = await browser.newPage()
  await page.setContent('<html></html>')
  await page.addScriptTag({ path: 'dist/adapters.js' })
  const got = await page.evaluate(() => {
    const f = (u) => window.__sift.adapterFor(new URL(u))?.id ?? null
    return {
      bsky: f('https://bsky.app/profile/x'),
      masto: f('https://mastodon.social/@x'),
      mastoOther: f('https://mastodon.world/@x'),
      hn: f('https://news.ycombinator.com/'),
      x: f('https://x.com/home'),
      tw: f('https://twitter.com/home'),
      rd: f('https://www.reddit.com/r/all'),
      yt: f('https://www.youtube.com/watch?v=1'),
      none: f('https://example.com/')
    }
  })
  await page.close()
  assert.deepEqual(got, {
    bsky: 'bluesky', masto: 'mastodon', mastoOther: 'mastodon', hn: 'hackernews',
    x: 'twitter', tw: 'twitter', rd: 'reddit', yt: 'youtube', none: null
  })
})
