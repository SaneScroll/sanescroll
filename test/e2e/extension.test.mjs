import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { launch, setSettings, openFeed, waitForVerdicts, classifyViaBackground, showControl, appendPost } from './harness.mjs'
import { POSTS } from './posts.mjs'
import { sites } from '../sites.mjs'

const SITES = await sites()
/** The feed the behaviour tests (settings, counts, corrections) run on. Any
 *  site would do; these only need one. */
const HOME = SITES.find((s) => s.id === 'bluesky').feeds[0]

let browser, id

const SETTINGS = {
  categories: [
    { id: 'cat-crypto', text: 'cryptocurrency hype', enabled: true, sensitivity: 50, action: 'collapse' }
  ],
  platforms: {},
  hideFirst: true
}

before(async () => {
  ;({ browser, id } = await launch())
  await setSettings(browser, id, SETTINGS)
})
after(async () => { await browser?.close() })

test('extension loads and its service worker starts', () => {
  assert.match(id, /^[a-z]{32}$/)
})

test('offscreen document is created and the model loads locally', async () => {
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const offscreen = browser.targets().find((t) => t.url().endsWith('/offscreen.html'))
  assert.ok(offscreen, 'offscreen document was never created')
  await page.close()
})

test('the engine returns real scores, not empty verdicts', async () => {
  const reply = await classifyViaBackground(browser, id, [
    { key: 'k-crypto', text: POSTS.find((p) => p.crypto).text },
    { key: 'k-neutral', text: POSTS.find((p) => !p.crypto).text }
  ])
  assert.equal(reply?.kind, 'classified')
  assert.equal(reply.results.length, 2, 'the engine answered for every post it was given')

  for (const r of reply.results) {
    assert.ok(r.verdicts.length > 0, `no verdict for ${r.key}: inference did not run`)
    for (const v of r.verdicts) {
      assert.equal(v.categoryId, 'cat-crypto')
      assert.equal(typeof v.score, 'number')
      assert.ok(Number.isFinite(v.score), 'score must be a real number')
      assert.equal(typeof v.matched, 'boolean')
    }
  }

  const score = (k) => reply.results.find((r) => r.key === k).verdicts[0].score
  assert.ok(
    score('k-crypto') > score('k-neutral'),
    'the model scored a neutral post above a crypto one: the engine is not discriminating'
  )
})

for (const site of SITES) for (const feed of site.feeds) {
  const label = site.feeds.length > 1 ? `${site.id} (${feed.name ?? new URL(feed.url).host})` : site.id
  const sel = feed.posts
  test(`${label}: every post is released from pending`, async () => {
    const page = await openFeed(browser, feed)
    await waitForVerdicts(page, sel)
    const pending = await page.$$eval(sel, (ns) => ns.filter((n) => n.hasAttribute('data-cleanscroll-pending')).length)
    assert.equal(pending, 0, 'a post left hidden forever is worse than an unfiltered feed')
    await page.close()
  })

  test(`${label}: classification actually ran and separated the feed`, async () => {
    const page = await openFeed(browser, feed)
    await waitForVerdicts(page, sel)
    const state = await page.$$eval(sel, (ns) =>
      ns.map((n) => ({
        text: n.textContent ?? '',
        hidden: n.hasAttribute('data-cleanscroll-hidden')
      }))
    )
    assert.equal(state.length, POSTS.length, 'adapter did not see every post')

    const cryptoTexts = POSTS.filter((p) => p.crypto).map((p) => p.text.slice(0, 30))
    const hiddenCrypto = state.filter(
      (s) => s.hidden && cryptoTexts.some((t) => s.text.includes(t.slice(0, 25)))
    ).length
    const hiddenTotal = state.filter((s) => s.hidden).length

    console.log(`    ${label}: hid ${hiddenTotal}/${state.length}, of which ${hiddenCrypto} were crypto`)
    // Precision at sensitivity 50 is 0.60 on the benchmark, so false positives
    // are expected and must not fail the build. What E2E proves is that the
    // engine separated this feed, and separated it the right way round.
    const nCrypto = POSTS.filter((p) => p.crypto).length
    const cryptoRate = hiddenCrypto / nCrypto
    const neutralRate = (hiddenTotal - hiddenCrypto) / (POSTS.length - nCrypto)
    assert.ok(hiddenTotal > 0, 'nothing was hidden: the pipeline did not classify')
    assert.ok(
      cryptoRate > neutralRate,
      `no separation: hid ${(100 * cryptoRate).toFixed(0)}% of crypto vs ${(100 * neutralRate).toFixed(0)}% of the rest`
    )
    await page.close()
  })

  test(`${label}: a hidden post offers a way back`, async () => {
    const page = await openFeed(browser, feed)
    await waitForVerdicts(page, sel)
    const hidden = await page.$(`${sel}[data-cleanscroll-hidden]`)
    if (!hidden) return // nothing matched at this threshold; covered above
    const bar = await showControl(hidden)
    assert.ok(bar, 'a hidden post must always expose "Show"')
    await bar.click()
    const stillHidden = await page.evaluate((el) => el.hasAttribute('data-cleanscroll-hidden'), hidden)
    assert.equal(stillHidden, false, '"Show" did not reveal the post')
    await page.close()
  })
}

test('no categories configured means nothing is touched', async () => {
  await setSettings(browser, id, { categories: [], platforms: {}, hideFirst: true })
  const page = await openFeed(browser, HOME)
  await new Promise((r) => setTimeout(r, 2500))
  const touched = await page.$$eval(HOME.posts, (ns) =>
    ns.filter((n) => n.hasAttribute('data-cleanscroll-pending') || n.hasAttribute('data-cleanscroll-hidden')).length
  )
  assert.equal(touched, 0, 'an empty filter list must be a no-op')
  await page.close()
  await setSettings(browser, id, SETTINGS)
})

test('the first category added filters a tab that is already open', async () => {
  await setSettings(browser, id, { categories: [], platforms: {}, hideFirst: true })
  const page = await openFeed(browser, HOME)
  await new Promise((r) => setTimeout(r, 1000))

  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate((s) => chrome.runtime.sendMessage({ kind: 'setSettings', settings: s }), SETTINGS)
  await opts.close()

  await waitForVerdicts(page, HOME.posts)
  const hidden = await page.$$eval(HOME.posts, (ns) => ns.filter((n) => n.hasAttribute('data-cleanscroll-hidden')).length)
  assert.ok(hidden > 0, 'the open tab ignored the new category until a reload')

  // The page's observers have to be live too, not just the one repaint.
  const crypto = POSTS.find((p) => p.crypto)
  await appendPost(page, HOME, { id: 'late0', n: 90, text: crypto.text })
  await page.waitForFunction((sel, n) => document.querySelectorAll(sel).length === n &&
    [...document.querySelectorAll(sel)].at(-1).hasAttribute('data-cleanscroll-judged'), { timeout: 20000 }, HOME.posts, POSTS.length + 1)
  await page.close()
})

test('a disabled platform is left alone', async () => {
  await setSettings(browser, id, { ...SETTINGS, platforms: { bluesky: false } })
  const page = await openFeed(browser, HOME)
  await new Promise((r) => setTimeout(r, 2500))
  const touched = await page.$$eval(HOME.posts, (ns) =>
    ns.filter((n) => n.hasAttribute('data-cleanscroll-pending') || n.hasAttribute('data-cleanscroll-hidden')).length
  )
  assert.equal(touched, 0, 'per-platform kill switch did not hold')
  await page.close()
  await setSettings(browser, id, SETTINGS)
})

test('the options page is how a category actually gets created', async () => {
  await setSettings(browser, id, { categories: [], platforms: {}, hideFirst: true })

  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.click('#add')
  await opts.type('#cats .cat:last-of-type input[type="text"]', 'cryptocurrency hype')
  // No Save button: the page writes itself once typing stops.
  await opts.waitForFunction(() => document.getElementById('saved')?.textContent?.trim() === 'Saved')

  const stored = await opts.evaluate(() => chrome.storage.local.get('settings'))
  const cats = stored.settings.categories.filter((c) => c.text.trim())
  assert.equal(cats.length, 1, 'the category typed into the page was not persisted')
  assert.equal(cats[0].text, 'cryptocurrency hype')
  assert.equal(cats[0].enabled, true, 'a newly added category must be on')
  await opts.close()

  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const hidden = await page.$$eval(HOME.posts, (ns) =>
    ns.filter((n) => n.hasAttribute('data-cleanscroll-hidden')).length
  )
  assert.ok(hidden > 0, 'a category created through the UI had no effect on the feed')
  await page.close()
  await setSettings(browser, id, SETTINGS)
})

test('a quick-add chip fills the empty row, saves, and leaves the row list', async () => {
  await setSettings(browser, id, { categories: [], platforms: {}, hideFirst: true })

  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.waitForSelector('#presets .chip')
  const label = await opts.$eval('#presets .chip', (b) => b.textContent)
  await opts.click('#presets .chip')
  await opts.waitForFunction(() => document.getElementById('saved')?.textContent?.trim() === 'Saved')

  const rows = await opts.$$eval('#cats input[type="text"]', (xs) => xs.map((x) => x.value))
  assert.equal(rows.length, 1, 'the chip should fill the blank starter row, not add a second one')
  const stored = await opts.evaluate(() => chrome.storage.local.get('settings'))
  assert.equal(stored.settings.categories.length, 1)
  assert.equal(stored.settings.categories[0].text, rows[0])
  const chips = await opts.$$eval('#presets .chip', (bs) => bs.map((b) => b.textContent))
  assert.ok(!chips.includes(label), 'a chip already added should disappear')
  await opts.close()
  await setSettings(browser, id, SETTINGS)
})

test('editing settings updates an open feed without a reload', async () => {
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const before = await page.$$eval(HOME.posts, (ns) =>
    ns.filter((n) => n.hasAttribute('data-cleanscroll-hidden')).length
  )
  assert.ok(before > 0, 'nothing was hidden to begin with')

  // Turning the category off must reach the tab that is already open.
  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate((s) => chrome.runtime.sendMessage({ kind: 'setSettings', settings: s }), {
    ...SETTINGS,
    categories: [{ ...SETTINGS.categories[0], enabled: false }]
  })
  await opts.close()

  await page.waitForFunction(
    (sel) => [...document.querySelectorAll(sel)].every((n) => !n.hasAttribute('data-cleanscroll-hidden')),
    { timeout: 20000, polling: 300 },
    HOME.posts
  )
  await setSettings(browser, id, SETTINGS)
  await page.close()
})

test('the counts record what was hidden and what the reader overrode', async () => {
  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'resetStats' }))

  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const hidden = await page.$(`${HOME.posts}[data-cleanscroll-hidden]`)
  assert.ok(hidden, 'nothing was hidden, so there is nothing to count')
  await (await showControl(hidden)).click()

  // The content script buffers counts for two seconds before sending them.
  const stats = await opts.evaluate(
    () =>
      new Promise((resolve) => {
        const poll = async () => {
          const r = await chrome.runtime.sendMessage({ kind: 'getStats' })
          const s = r?.stats?.['cat-crypto']
          if (s?.hidden && s?.shown) resolve(s)
          else setTimeout(poll, 300)
        }
        poll()
      })
  )
  assert.ok(stats.hidden > 0, 'hides were not counted')
  assert.equal(stats.shown, 1, 'the override was not counted exactly once')

  // The page a user reads them on has to show the same numbers.
  await opts.reload({ waitUntil: 'domcontentloaded' })
  await opts.waitForSelector('#cats .cat .count')
  const shown = await opts.$eval('#cats .cat .count', (el) => el.textContent)
  assert.match(shown, /\d+ hidden, 1 shown anyway/)

  await page.close()
  await opts.close()
})

test('"Not about" reopens the post, teaches the engine, and survives a reload', async () => {
  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'forget', categoryId: 'cat-crypto' }))

  const sel = HOME.posts
  let page = await openFeed(browser, HOME)
  await waitForVerdicts(page, sel)
  const hidden = await page.$(`${sel}[data-cleanscroll-hidden]`)
  assert.ok(hidden, 'nothing was hidden, so there is nothing to correct')
  const key = await page.evaluate((el) => el.getAttribute('data-cleanscroll-key'), hidden)
  await (await showControl(hidden)).click()
  const wrong = await page.waitForFunction(
    (el) => [...el.querySelectorAll('[data-cleanscroll-wrong]')].find((b) => b.getClientRects().length),
    { timeout: 5000 },
    hidden
  )
  assert.match(await page.evaluate((b) => b.textContent, wrong), /^Not about cryptocurrency hype$/)
  await wrong.asElement().click()
  assert.equal(await page.evaluate((el) => el.hasAttribute('data-cleanscroll-hidden') || !!el.querySelector('[data-cleanscroll-toggle]'), hidden), false,
    'the post still carries CleanScroll UI after "Not about"')

  const fb = await opts.evaluate(
    () =>
      new Promise((resolve) => {
        const poll = async () => {
          const r = await chrome.runtime.sendMessage({ kind: 'getFeedback' })
          const f = r?.feedback?.['cat-crypto']
          if (f?.neg?.length) resolve(f)
          else setTimeout(poll, 200)
        }
        poll()
      })
  )
  assert.equal(fb.neg.length, 1)
  assert.equal(fb.topic, 'cryptocurrency hype')

  // A fresh page has no memory of the click: only the engine can keep it open.
  await page.close()
  page = await openFeed(browser, HOME)
  await waitForVerdicts(page, sel)
  const again = await page.$eval(`${sel}[data-cleanscroll-key="${key}"]`, (el) => el.hasAttribute('data-cleanscroll-hidden'))
  assert.equal(again, false, 'the corrected post was hidden again on reload')

  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'forget', categoryId: 'cat-crypto' }))
  await page.close()
  await opts.close()
})

test('"Hide posts like this" from the right-click menu hides that post and teaches the engine', async () => {
  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate((s) => chrome.runtime.sendMessage({ kind: 'setSettings', settings: s }), SETTINGS)
  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'forget', categoryId: 'cat-crypto' }))
  const title = await opts.evaluate(() => new Promise((resolve) =>
    chrome.contextMenus.update('cleanscroll-like:cat-crypto', {}, () => resolve(chrome.runtime.lastError?.message ?? 'ok'))))
  assert.equal(title, 'ok', 'the menu item for the one category was not created')

  const sel = HOME.posts
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, sel)
  const shown = await page.$(`${sel}[data-cleanscroll-key]:not([data-cleanscroll-hidden])`)
  assert.ok(shown, 'every post was hidden, so there is nothing to teach')
  const key = await page.evaluate((el) => el.getAttribute('data-cleanscroll-key'), shown)
  await page.evaluate((el) => el.querySelector('*')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })), shown)
  await opts.evaluate(async (cat, origin) => {
    const [tab] = await chrome.tabs.query({ url: `${origin}/*` })
    await chrome.tabs.sendMessage(tab.id, { kind: 'hideLike', categoryId: cat })
  }, 'cat-crypto', new URL(HOME.url).origin)

  await page.waitForFunction((k) => document.querySelector(`[data-cleanscroll-key="${k}"]`)?.hasAttribute('data-cleanscroll-hidden'),
    { timeout: 30000 }, key)
  const fb = await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'getFeedback' }))
  assert.equal(fb.feedback['cat-crypto'].pos.length, 1)

  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'forget', categoryId: 'cat-crypto' }))
  await page.close()
  await opts.close()
})

test('the toolbar popup reports engine state and what each category hid', async () => {
  const opts = await browser.newPage()
  await opts.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'resetStats' }))
  await opts.evaluate(() => chrome.runtime.sendMessage({ kind: 'count', counts: { 'cat-crypto': { hidden: 7, shown: 2 } } }))
  await opts.close()

  const popup = await browser.newPage()
  await popup.goto(`chrome-extension://${id}/popup.html`, { waitUntil: 'domcontentloaded' })
  await popup.waitForFunction(() => document.querySelectorAll('#cats li').length > 0)

  const row = await popup.$eval('#cats li', (li) => li.textContent)
  assert.match(row, /cryptocurrency hype/)
  assert.match(row, /7 hidden/)

  await popup.waitForFunction(() => document.getElementById('state')?.textContent?.trim())
  const state = await popup.$eval('#state', (el) => el.dataset.state)
  assert.ok(['idle', 'loading', 'ready'].includes(state), `unexpected engine state ${state}`)
  await popup.close()
})

test('the popup names the sites it works on when the tab is not one of them', async () => {
  const popup = await browser.newPage()
  await popup.goto(`chrome-extension://${id}/popup.html`, { waitUntil: 'domcontentloaded' })
  await popup.waitForFunction(() => !document.getElementById('elsewhere')?.hidden)

  const text = await popup.$eval('#elsewhere', (el) => el.textContent)
  for (const label of ['X', 'Bluesky', 'Mastodon', 'Reddit', 'YouTube', 'Hacker News']) {
    assert.ok(text.includes(label), `popup did not mention ${label}: ${text}`)
  }
  assert.equal(await popup.$eval('#site', (el) => el.hidden), true)
  await popup.close()
})

test('a busy feed stays inside the frame budget', async () => {
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  // A hundred more posts arrive, as an infinite scroll would load them.
  const more = Array.from({ length: 100 }, (_, n) => ({ id: `perf${n}`, n: 100 + n, text: POSTS[n % POSTS.length].text }))
  await page.evaluate((html, sel) => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const last = [...document.querySelectorAll(sel)].at(-1)
    last.after(...[...doc.querySelectorAll(sel)].map((n) => document.importNode(n, true)))
  }, HOME.html(more), HOME.posts)
  // Posts far below are judged as they near the viewport, so this does not
  // wait for all of them: the frames are timed while the feed is busy.
  await new Promise((r) => setTimeout(r, 500))

  // Then the page churns as live feeds do: counters, timers, tooltips. Five
  // hundred changes over twenty frames, while every frame is timed.
  const gaps = await page.evaluate(() => new Promise((done) => {
    const ticker = document.body.appendChild(document.createElement('div'))
    const stamps = []
    let left = 500
    const frame = (t) => {
      stamps.push(t)
      for (let i = 0; i < 25 && left > 0; i++, left--) {
        const s = document.createElement('span')
        s.textContent = String(left)
        ticker.replaceChildren(s)
      }
      if (stamps.length < 40) requestAnimationFrame(frame)
      else done(stamps.slice(1).map((s, i) => s - stamps[i]))
    }
    requestAnimationFrame(frame)
  }))
  const worst = Math.max(...gaps)
  const sorted = [...gaps].sort((a, b) => a - b)
  const p90 = sorted[Math.floor(sorted.length * 0.9)]
  assert.ok(p90 < 34, `frames ran long under churn: p90 ${p90.toFixed(1)}ms`)
  assert.ok(worst < 100, `a frame stalled under churn: ${worst.toFixed(1)}ms`)
  await page.close()
})
