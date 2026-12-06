/**
 * Every registered site, checked from its own folder: the contract a new site
 * has to meet, its reading of real captured markup, its reading of its own
 * synthetic feed, and its routing. Nothing here names a site; adding one adds
 * its tests.
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { sites, sampleUrl } from '../sites.mjs'
import { POSTS, render } from '../e2e/posts.mjs'

const SITES = await sites()
const BUNDLE = 'test/.build/sites.js'

let browser
before(async () => {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
})
after(async () => { await browser?.close() })

/** Runs the real bundled site code against `html` in a real browser. */
async function read(html, id) {
  const page = await browser.newPage()
  await page.setContent(html, { waitUntil: 'domcontentloaded' })
  await page.addScriptTag({ path: BUNDLE })
  const out = await page.evaluate((id) => {
    const { SITES, textOf } = window.__cleanscroll
    const site = SITES.find((s) => s.id === id)
    const nodes = site.posts(document)
    const fields = nodes.map((n) => {
      try { return site.extract ? site.extract(n) : {} } catch (e) { return { error: String(e) } }
    })
    const texts = nodes.map((n) => site.text(n))
    // What the engine is given: the text with the title, quote, card and alt text.
    const judged = texts.map((text, i) => textOf({ ...fields[i], key: '', text }))
    return { keys: nodes.map((n) => site.key(n)), texts, judged, fields }
  }, id)
  await page.close()
  return out
}

test('every site folder is registered, and every registered site has a folder', () => {
  const folders = readdirSync('src/sites', { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'kit')
    .map((d) => d.name)
    .sort()
  assert.deepEqual(folders, SITES.map((s) => s.id).sort(), 'add the site to SITES in src/sites/index.ts')
})

test('site ids are unique lowercase slugs', () => {
  const ids = SITES.map((s) => s.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9-]*$/, `${id} is also a folder, a CSS file and a storage key`)
})

for (const site of SITES) {
  test(`${site.id}: declares hosts and a synthetic feed`, () => {
    assert.ok(site.label, 'label is what the popup and options page show')
    assert.ok(site.hosts.length > 0 || site.detect, 'hosts decide where the content script runs; a site with none needs detect')
    for (const h of site.hosts) assert.doesNotThrow(() => sampleUrl(h), `unsupported host pattern ${h}`)
    assert.ok(site.feeds.length > 0, 'test/fixtures.mjs needs at least one feed for the end-to-end suite')
  })

  test(`${site.id}: reads every post of its synthetic feed`, async () => {
    for (const feed of site.feeds) {
      const r = await read(render(feed), site.id)
      assert.equal(r.keys.length, POSTS.length, `${feed.url}: posts() found ${r.keys.length}/${POSTS.length}`)
      assert.ok(r.keys.every(Boolean), `${feed.url}: a post had no key`)
      assert.equal(new Set(r.keys).size, r.keys.length, `${feed.url}: duplicate keys`)
      POSTS.forEach((p, i) => assert.ok(r.judged[i].includes(p.text.slice(0, 40)), `${feed.url}: post ${i} was read as ${JSON.stringify(r.judged[i])}`))
    }
  })

  for (const sample of site.samples) {
    test(`${site.id}: ${sample.name}`, async () => {
      const r = await read(sample.html, site.id)
      assert.equal(r.keys.length, sample.want.length, `posts() found ${r.keys.length}, the sample has ${sample.want.length}`)
      sample.want.forEach((want, i) => {
        const got = { ...r.fields[i], key: r.keys[i], text: r.texts[i] }
        // Only what the sample names is checked; a field named as undefined must be absent.
        for (const [field, value] of Object.entries(want)) {
          assert.deepEqual(got[field], value, `post ${i}: ${field}`)
        }
      })
    })
  }

  if (!site.captured) continue
  const { file, minPosts, minWithText } = site.captured

  test(`${site.id}: reads real captured markup`, async () => {
    assert.ok(file && existsSync(file), 'captured.html is missing: run node test/capture.mjs')
    const r = await read(readFileSync(file, 'utf8'), site.id)
    const n = r.keys.length
    assert.ok(n >= minPosts, `expected >= ${minPosts} posts, got ${n}`)
    assert.equal(r.keys.filter((k) => !k).length, 0, 'every post needs a stable key')
    assert.equal(new Set(r.keys).size, n, 'duplicate keys would cross-contaminate verdicts')
    const withText = r.judged.filter(Boolean).length
    const floor = minWithText ?? Math.ceil(n * 0.8)
    assert.ok(withText >= floor, `only ${withText}/${n} posts had text`)
    for (const t of r.texts.filter(Boolean)) {
      assert.ok(!t.includes('function('), 'script content leaked into extracted text')
      assert.ok(t.length <= 1000, 'text was not capped')
    }
    for (const fields of r.fields) {
      assert.ok(!fields.error, `extract() threw on real markup: ${fields.error}`)
      for (const [k, v] of Object.entries(fields)) {
        if (typeof v === 'string') assert.ok(v.length <= 1000, `${k} was not capped`)
      }
    }
  })
}

test('every host, feed and listed route goes to its own site, and nothing else does', async () => {
  const want = {}
  for (const s of SITES) {
    for (const u of [...s.hosts.map(sampleUrl), ...s.feeds.map((f) => f.url), ...s.routes]) want[u] = s.id
  }
  // A host the reader turned CleanScroll on for is not one the address alone can claim.
  for (const s of SITES) for (const f of s.feeds) if (f.granted) want[f.url] = null
  want['https://example.com/'] = null
  const page = await browser.newPage()
  await page.setContent('<html></html>')
  await page.addScriptTag({ path: BUNDLE })
  const got = await page.evaluate((urls) =>
    Object.fromEntries(urls.map((u) => [u, window.__cleanscroll.siteFor(new URL(u))?.id ?? null])), Object.keys(want))
  await page.close()
  assert.deepEqual(got, want, 'a feed on a host outside `hosts` needs `granted: true`')
})

test('on a host the reader turned CleanScroll on for, each granted feed is recognised from its page', async () => {
  for (const s of SITES) {
    for (const feed of s.feeds.filter((f) => f.granted)) {
      const page = await browser.newPage()
      await page.setContent(render(feed), { waitUntil: 'domcontentloaded' })
      await page.addScriptTag({ path: BUNDLE })
      const got = await page.evaluate((u) => window.__cleanscroll.siteFor(new URL(u), document)?.id ?? null, feed.url)
      await page.close()
      assert.equal(got, s.id, `${feed.url} was read as ${got}: an earlier site's detect claimed it, or ${s.id}'s missed it`)
    }
  }
})
