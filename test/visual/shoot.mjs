// Renders each site's replica (src/sites/<id>/test/replica.html) with one
// post hidden, so the presentation layer can be reviewed against the feed it
// is meant to disappear into. Needs a build first.
import puppeteer from 'puppeteer'
import { CHROME } from '../chrome.mjs'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { sites } from '../sites.mjs'

const JS = readFileSync('test/.build/sites.js', 'utf8')
/** The CSS the manifest gives a page of this site: shared, then its own. */
const css = (id) => ['dist/css/cleanscroll.css', `dist/css/${id}.css`]
  .filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n')

const only = process.argv.slice(2)
const FEEDS = (await sites())
  .filter((s) => s.replica?.file && (!only.length || only.includes(s.id)))
  .map((s) => ({ id: s.id, file: s.replica.file, ...s.replica }))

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
  if (f.alt) out.push({ name: 'alt', action: 'collapse', label: SHORT, css: f.alt, body: f.altBody, root: f.altClass })
  if (f.dim) out.push({ name: 'dimtheme', action: 'collapse', label: SHORT, css: f.dim.css, body: f.dim.body })
  // Dimmed has no control of its own: the post stays, faded, and is only shot.
  out.push({ name: 'dimmed', action: 'dim', label: SHORT, look: true })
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
    await page.goto('file://' + resolve(f.file), { waitUntil: 'load' })
    if (c.css) await page.addStyleTag({ content: c.css })
    if (c.body) await page.evaluate((b) => document.body.setAttribute('style', b), c.body)
    if (c.root) await page.evaluate((k) => { document.documentElement.className = k }, c.root)
    await page.addStyleTag({ content: css(f.id) })
    await page.addScriptTag({ content: JS })
    await page.evaluate((id, l, a) => window.cleanscrollDemo(id, l, a), f.id, c.label, c.action)
    await new Promise(r => setTimeout(r, 400))
    await page.screenshot({ path: `test/visual/shots/${f.id}.${action}.png` })
    const box = await page.evaluate(() => {
      const r = document.querySelector('[data-cleanscroll-demo]').getBoundingClientRect()
      return { x: 0, y: Math.max(0, r.top - 130), w: document.documentElement.clientWidth,
               h: Math.min(r.height + 260, document.documentElement.clientHeight) }
    })
    await page.screenshot({ path: `test/visual/shots/crop/${f.id}.${action}.png`,
                            clip: { x: box.x, y: box.y, width: box.w, height: box.h } })
    shots.push({ id: f.id, case: action, file: `crop/${f.id}.${action}.png` })
    if (c.look) {
      const faded = await page.evaluate(() => {
        const post = document.querySelector('[data-cleanscroll-demo]')
        return [post, ...post.querySelectorAll('*')].some((el) => Number(getComputedStyle(el).opacity) < 0.9) ||
          !!document.querySelector('.cleanscroll-dimmed')
      })
      if (!faded) fails.push(`${f.id}/${action}: the dimmed post is not faded`)
      console.log(faded ? 'ok  ' : 'FAIL', f.id, action)
      await page.close()
      continue
    }
    const probe = await page.evaluate(() => {
      const post = document.querySelector('[data-cleanscroll-demo]')
      const scopes = [post, post.closest('article'), post.previousElementSibling].filter(Boolean)
      const btn = scopes.flatMap((x) => [...x.querySelectorAll('[data-cleanscroll-toggle]')])
        .find((c) => c.getClientRects().length)
      if (!btn) return { strip: false }
      btn.setAttribute('data-shot-btn', '')
      // The row the control lives in is what the reader sees in place of the post.
      const s = btn.closest('.cleanscroll-rd, .cleanscroll-yt-row, .cleanscroll-hn-line, [class*="cleanscroll-"]:not(button):not(a)') ?? btn.parentElement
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
      const post = document.querySelector('[data-cleanscroll-demo]')
      return { strip: post?.hasAttribute('data-cleanscroll-hidden'), text: (post?.textContent ?? '').trim().length }
    })

    await page.screenshot({ path: `test/visual/shots/crop/${f.id}.${action}.open.png`,
                            clip: { x: box.x, y: box.y, width: box.w, height: box.h } })
    shots.push({ id: f.id, case: `${action} open`, file: `crop/${f.id}.${action}.open.png` })
    const wrong = await page.evaluate(() => {
      const post = document.querySelector('[data-cleanscroll-demo]')
      // HN puts it in the story's subline, the next row down.
      const scopes = [post, post.closest('article'), post.previousElementSibling, post.nextElementSibling].filter(Boolean)
      const find = (sel) => scopes.flatMap((x) => [...x.querySelectorAll(sel)]).find((c) => c.getClientRects().length)
      const w = find('[data-cleanscroll-wrong]')
      if (!w) return { found: false }
      const label = w.textContent
      w.click()
      return { found: true, label, cleared: post.hasAttribute('data-cleanscroll-cleared'), left: !!find('[data-cleanscroll-toggle], [data-cleanscroll-wrong]') }
    })

    const bad = []
    // Comments collapse in the host's own idiom, which has nowhere for it.
    if (!wrong.found && !f.noWrong) bad.push('no "Not about" control once shown')
    if (wrong.found && !wrong.cleared) bad.push('"Not about" did not clear the post')
    if (wrong.found && wrong.left) bad.push('"Not about" left CleanScroll controls behind')
    if (!probe.strip || !probe.vis) bad.push('no visible Show control')
    if (!probe.fits) bad.push('Show control overflows the row')
    if (probe.seam > 1) bad.push(`feed left a ${probe.seam}px seam`)
    if (back.strip) bad.push('Show left the post hidden')
    if (back.text < 40) bad.push('Show did not restore the post')
    // Nothing CleanScroll draws may spill out of the page's column.
    const spill = await page.evaluate(() => [...document.querySelectorAll('[class*="cleanscroll-"]')]
      .some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.clientWidth > 0 && !el.matches('svg, svg *')))
    if (spill) bad.push('text overflows a CleanScroll box')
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
