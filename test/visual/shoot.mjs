// Renders each platform fixture with one post hidden, so the presentation
// layer can be reviewed against the feed it is meant to disappear into.
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync('dist/hide.css', 'utf8')
const JS = readFileSync('test/visual/entry.js', 'utf8')

const FEEDS = [
  // X themes through body's inline style, which the Sift CSS keys on.
  { id: 'twitter',    host: 'x.com',                w: 700, h: 1000, altBody: 'background-color: rgb(255, 255, 255);',
    alt: `body{background:#fff!important;color:#0f1419!important}
          [data-testid="cellInnerDiv"]>div{border-color:#eff3f4!important}
          #feed{border-color:#eff3f4!important}.av{background:#cfd9de!important}
          .name{color:#0f1419!important}.handle,.dot,.time,.acts{color:#536471!important}
          .media{background:#f7f9f9!important;border-color:#eff3f4!important}` },
  { id: 'bluesky',    host: 'bsky.app',             w: 700, h: 950,
    alt: `body{background:#161e27!important;color:#f1f3f5!important}
          #feed,[data-testid^="feedItem-"]{border-color:#2e3f4f!important}
          .av{background:#2e3f4f!important}.handle,.time,.acts{color:#8a9aab!important}
          .card{background:#1e2936!important;border-color:#2e3f4f!important}` },
  { id: 'mastodon',   host: 'mastodon.social',      w: 700, h: 950,
    alt: `body{background:#f2f5f7!important;color:#17063b!important}
          #feed{background:#fff!important}article[data-id]{border-color:#c0cdd9!important}
          .av{background:#d9e1e8!important}.handle{color:#606984!important}
          .time,.acts{color:#8c8dab!important}.media{background:#e6ebf0!important}` },
  { id: 'reddit',     host: 'www.reddit.com',       w: 860, h: 1050,
    alt: `body{background:#0e1113!important;color:#f2f4f5!important}
          article+article{border-color:#1f2c33!important}.sub{background:#1f2c33!important}
          .subname{color:#f2f4f5!important}.meta{color:#8ba2ad!important}
          .txt{color:#c8d1d6!important}.thumb{background:#16202a!important;border-color:#1f2c33!important}
          .pill{background:#1a282d!important;color:#f2f4f5!important}` },
  { id: 'youtube',    host: 'www.youtube.com',      w: 780, h: 620,
    alt: `body{background:#fff!important;color:#0f0f0f!important}
          .av{background:#e5e5e5!important}.when,.acts{color:#606060!important}
          .reply{color:#0f0f0f!important}` },
  // Hacker News ships no dark theme, so there is no alternate to test.
  { id: 'hackernews', host: 'news.ycombinator.com', w: 940, h: 300, alt: null }
]

const SHORT = 'football'
const LONG = 'football, rugby league and cricket highlights'

/** One case per thing that has actually broken this layer before: the two
 *  actions, the host's other theme, a label too long for the row, and a
 *  narrow column. */
function cases(f) {
  const out = [
    { name: 'collapse', action: 'collapse', label: SHORT },
    { name: 'blur', action: 'blur', label: SHORT },
    { name: 'long', action: 'collapse', label: LONG },
    { name: 'narrow', action: 'collapse', label: SHORT, w: 380 }
  ]
  if (f.alt) out.push({ name: 'alt', action: 'collapse', label: SHORT, css: f.alt, body: f.altBody })
  return out
}

mkdirSync('test/visual/shots', { recursive: true })
const fails = []
const shots = []
mkdirSync('test/visual/shots/crop', { recursive: true })
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=2'] })

for (const f of FEEDS) {
  for (const c of cases(f)) {
    const action = c.name
    const page = await browser.newPage()
    await page.setViewport({ width: c.w ?? f.w, height: f.h, deviceScaleFactor: 2 })
    await page.goto('file://' + resolve(`test/visual/feeds/${f.id}.html`), { waitUntil: 'load' })
    if (c.css) await page.addStyleTag({ content: c.css })
    if (c.body) await page.evaluate((b) => document.body.setAttribute('style', b), c.body)
    await page.addStyleTag({ content: CSS })
    await page.addScriptTag({ content: JS })
    await page.evaluate((h, l, a) => window.siftDemo(h, l, a), f.host, c.label, c.action)
    await new Promise(r => setTimeout(r, 400))
    await page.screenshot({ path: `test/visual/shots/${f.id}.${action}.png` })
    const box = await page.evaluate(() => {
      const r = document.querySelector('[data-sift-demo]').getBoundingClientRect()
      return { x: 0, y: Math.max(0, r.top - 130), w: document.documentElement.clientWidth,
               h: Math.min(r.height + 260, document.documentElement.clientHeight) }
    })
    await page.screenshot({ path: `test/visual/shots/crop/${f.id}.${action}.png`,
                            clip: { x: box.x, y: box.y, width: box.w, height: box.h } })
    shots.push({ id: f.id, case: action, file: `crop/${f.id}.${action}.png` })
    const probe = await page.evaluate(() => {
      const post = document.querySelector('[data-sift-demo]')
      const scopes = [post, post.closest('article'), post.previousElementSibling].filter(Boolean)
      const btn = scopes.flatMap((x) => [...x.querySelectorAll('[data-sift-toggle]')])
        .find((c) => c.getClientRects().length)
      if (!btn) return { strip: false }
      btn.setAttribute('data-shot-btn', '')
      // The row the control lives in is what the reader sees in place of the post.
      const s = btn.closest('.sift-rd, .sift-yt-row, .sift-hn-line, [class*="sift-"]:not(button):not(a)') ?? btn.parentElement
      const r = s.getBoundingClientRect()
      const cs = getComputedStyle(s)
      // A feed must stay contiguous: a hidden post that leaves a hole or
      // overlaps its neighbour is the bug this harness exists to catch.
      const cells = [...document.querySelectorAll('[data-testid="cellInnerDiv"]')]
        .map((c) => c.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
      let seam = 0
      for (let i = 1; i < cells.length; i++) seam = Math.max(seam, Math.abs(cells[i].top - cells[i - 1].bottom))
      const b = btn.getBoundingClientRect()
      const fits = !!b && b.right <= r.right + 1 && b.left >= r.left - 1 && b.width > 20
      return {
        strip: true, fits, w: Math.round(r.width), h: Math.round(r.height),
        seam: Math.round(seam), vis: r.width > 0 && r.height > 0,
        bg: cs.backgroundColor, fg: cs.color, font: cs.fontFamily.split(',')[0]
      }
    })

    if (probe.strip) await page.click('[data-shot-btn]')
    await new Promise(r => setTimeout(r, 200))
    const back = await page.evaluate(() => {
      const post = document.querySelector('[data-sift-demo]')
      return { strip: post?.hasAttribute('data-sift-hidden'), text: (post?.textContent ?? '').trim().length }
    })

    await page.screenshot({ path: `test/visual/shots/crop/${f.id}.${action}.open.png`,
                            clip: { x: box.x, y: box.y, width: box.w, height: box.h } })
    shots.push({ id: f.id, case: `${action} open`, file: `crop/${f.id}.${action}.open.png` })
    const wrong = await page.evaluate(() => {
      const post = document.querySelector('[data-sift-demo]')
      // HN puts it in the story's subline, the next row down.
      const scopes = [post, post.closest('article'), post.previousElementSibling, post.nextElementSibling].filter(Boolean)
      const find = (sel) => scopes.flatMap((x) => [...x.querySelectorAll(sel)]).find((c) => c.getClientRects().length)
      const w = find('[data-sift-wrong]')
      if (!w) return { found: false }
      const label = w.textContent
      w.click()
      return { found: true, label, cleared: post.hasAttribute('data-sift-cleared'), left: !!find('[data-sift-toggle], [data-sift-wrong]') }
    })

    const bad = []
    // Comments collapse in the host's own idiom, which has nowhere for it.
    if (!wrong.found && !f.noWrong) bad.push('no "Not about" control once shown')
    if (wrong.found && !wrong.cleared) bad.push('"Not about" did not clear the post')
    if (wrong.found && wrong.left) bad.push('"Not about" left Sift controls behind')
    if (!probe.strip || !probe.vis) bad.push('no visible Show control')
    if (!probe.fits) bad.push('Show control overflows the row')
    if (probe.seam > 1) bad.push(`feed left a ${probe.seam}px seam`)
    if (back.strip) bad.push('Show left the post hidden')
    if (back.text < 40) bad.push('Show did not restore the post')
    if (bad.length) fails.push(`${f.id}/${action}: ${bad.join('; ')}`)
    console.log(bad.length ? 'FAIL' : 'ok  ', f.id, action, JSON.stringify(probe))
    await page.close()
  }
}
await browser.close()

if (fails.length) {
  for (const f of fails) console.error('FAIL', f)
  process.exit(1)
}
writeFileSync('test/visual/shots/sheet.html', `<!doctype html><meta charset="utf-8"><style>
body{background:#6b7280;font:12px system-ui;margin:0;padding:14px;display:grid;
     grid-template-columns:repeat(3,1fr);gap:14px}
figure{margin:0;background:#111;border-radius:6px;overflow:hidden}
figcaption{color:#fff;padding:5px 8px;font-weight:600;letter-spacing:.02em}
img{display:block;width:100%}
</style>` + shots.map((s) =>
  `<figure><figcaption>${s.id} · ${s.case}</figcaption><img src="${s.file}"></figure>`).join(''))
console.log('all feeds contiguous, every hidden post reversible')
