// Renders every frame in design/store.html to design/out/<frame>.png at its
// store size: the Chrome Web Store screenshots (1280×800), the small and
// marquee promo tiles, and the README hero. Run: node design/render.mjs
import puppeteer from 'puppeteer'
import { mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { CHROME } from '../test/chrome.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const page_url = pathToFileURL(`${here}store.html`).href
mkdirSync(`${here}out`, { recursive: true })

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
const page = await browser.newPage()
await page.goto(page_url)
const frames = await page.$$eval('section[data-frame]', (s) => s.map((x) => [x.dataset.frame, x.dataset.size]))
for (const [name, size] of frames) {
  const [width, height] = size.split('x').map(Number)
  // The store wants exact sizes; the README hero is drawn at 2x for sharp screens.
  const scale = name === 'hero' ? 2 : 1
  await page.setViewport({ width, height, deviceScaleFactor: scale })
  await page.goto(`${page_url}?frame=${name}`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${here}out/${name}.png` })
}
await browser.close()
console.log('rendered:', frames.map(([n]) => n).join(', '))
