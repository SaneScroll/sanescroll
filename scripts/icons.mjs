// Renders the extension's icons from design/logo.svg. The 16px toolbar icon
// has its own pixel-aligned drawing, design/logo-16.svg, so its lines land on
// whole pixels. Run after changing either file: node scripts/icons.mjs
import puppeteer from 'puppeteer'
import { readFileSync } from 'node:fs'
import { CHROME } from '../test/chrome.mjs'

const SIZES = { 16: 'design/logo-16.svg', 32: 'design/logo.svg', 48: 'design/logo.svg', 128: 'design/logo.svg', 512: 'design/logo.svg' }

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
const page = await browser.newPage()
for (const [n, file] of Object.entries(SIZES)) {
  const size = Number(n)
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 })
  const svg = readFileSync(file, 'utf8').replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`)
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`)
  await page.screenshot({ path: `src/icons/icon${size}.png`, omitBackground: true })
}
await browser.close()
console.log('icons:', Object.keys(SIZES).join(', '))
