// Capture real feed markup so adapters are written against actual DOM, not guesses.
import puppeteer from 'puppeteer'
import { CHROME } from './chrome.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'

const TARGETS = [
  { id: 'bluesky',  url: 'https://bsky.app/profile/bsky.app',            wait: '[data-testid="postText"], article' },
  { id: 'mastodon', url: 'https://mastodon.social/@Mastodon',            wait: 'article, .status' },
  { id: 'hackernews', url: 'https://news.ycombinator.com/',              wait: 'tr.athing' }
]

mkdirSync('test/fixtures', { recursive: true })
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })

for (const t of TARGETS) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 2000 })
  try {
    await page.goto(t.url, { waitUntil: 'networkidle2', timeout: 45000 })
    await page.waitForSelector(t.wait, { timeout: 25000 }).catch(() => {})
    await new Promise(r => setTimeout(r, 3000))
    const html = await page.content()
    writeFileSync(`test/fixtures/${t.id}.html`, html)
    // Probe which candidate selectors actually match.
    const probe = await page.evaluate(() => {
      const sels = [
        '[data-testid^="feedItem-"]', '[data-testid="postText"]', 'article[data-testid="tweet"]',
        'article.status', '.status__content', 'article', 'tr.athing', '.titleline',
        'shreddit-post', '[role="article"]', '[data-testid="contentHider-post"]'
      ]
      return Object.fromEntries(sels.map(s => [s, document.querySelectorAll(s).length]))
    })
    console.log(t.id, JSON.stringify(probe))
  } catch (e) {
    console.log(t.id, 'FAILED', e.message.slice(0, 120))
  }
  await page.close()
}
await browser.close()
