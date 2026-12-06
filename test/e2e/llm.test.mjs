import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { launch, setSettings, openFeed, waitForVerdicts } from './harness.mjs'
import { POSTS } from './posts.mjs'
import { sites } from '../sites.mjs'

/**
 * The language-model engine end to end, against a fake OpenAI-compatible
 * server on this machine: settings and key in storage, the background's push
 * to the offscreen document, batching, the strict JSON answer, and verdicts
 * painted in a feed.
 */
const SITES = await sites()
const HOME = SITES.find((s) => s.id === 'hackernews').feeds[0]
const KEY = 'test-key-not-real'

/** What the fake server was sent, and how it should answer next. */
const seen = []
let mode = 'ok'

/** Matches a rule when the post reads like crypto hype: the server stands in
 *  for a model, so its judgement is a word list. */
const CRYPTO = /memecoin|bitcoin|altcoin|defi/i

const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return }
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'fake-model' }] }))
    return
  }
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const body = JSON.parse(raw)
    seen.push({ auth: req.headers.authorization, body })
    if (mode === 'unauthorised') {
      res.writeHead(401, { ...cors, 'Content-Type': 'application/json' })
      res.end('{"error":{"message":"invalid key"}}')
      return
    }
    const posts = JSON.parse(body.messages.at(-1).content).posts
    const answer = { posts: posts.map((p) => ({ id: p.id, matches: CRYPTO.test(p.text ?? '') ? [{ rule: 'R1', score: 92 }] : [] })) }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }))
  })
})

let browser, id, base

const settings = (categories) => ({
  categories: categories.map((text, i) => ({ id: `c${i}`, text, enabled: true, sensitivity: 50, action: 'collapse' })),
  platforms: {},
  hideFirst: true,
  engine: { backend: 'llm', llm: { baseUrl: base, model: 'fake-model' } }
})

/** Sends a message to the background from an extension page. */
async function ask(msg) {
  const page = await browser.newPage()
  await page.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
  const reply = await page.evaluate((m) => chrome.runtime.sendMessage(m), msg)
  await page.close()
  return reply
}

async function hiddenTexts(page) {
  return page.$$eval(HOME.posts, (ns) => ns.filter((n) => n.hasAttribute('data-cleanscroll-hidden')).map((n) => n.textContent ?? ''))
}

before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/v1`
  ;({ browser, id } = await launch())
  await setSettings(browser, id, settings(['crypto hype']))
  assert.deepEqual(await ask({ kind: 'setKey', key: KEY }), { kind: 'key', present: true })
})
after(async () => {
  await browser?.close()
  server.close()
})

test('a feed is judged by the language model, in batches, with the key', async () => {
  seen.length = 0
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const hidden = await hiddenTexts(page)
  const crypto = POSTS.filter((p) => p.crypto)
  assert.equal(hidden.length, crypto.length, `hid ${hidden.length}, expected the ${crypto.length} crypto posts`)
  for (const p of crypto) assert.ok(hidden.some((t) => t.includes(p.text.slice(0, 25))), p.text)
  assert.ok(seen.length >= 1 && seen.length <= 3, `${seen.length} requests for ${POSTS.length} posts: not batched`)
  assert.equal(seen[0].auth, `Bearer ${KEY}`)
  assert.equal(seen[0].body.model, 'fake-model')
  assert.equal(seen[0].body.response_format?.type, 'json_schema')
  assert.match(seen[0].body.messages[0].content, /R1: crypto hype/)
  assert.ok(!('provider' in seen[0].body), 'OpenRouter-only options were sent to another server')
  await page.close()
})

test('the key never reaches a tab: settings carry no secret', async () => {
  const reply = await ask({ kind: 'getSettings' })
  assert.ok(!JSON.stringify(reply).includes(KEY))
})

test('the popup is told the engine is a language model on this machine', async () => {
  const status = await ask({ kind: 'engineStatus' })
  assert.equal(status.kind, 'status')
  assert.equal(status.backend, 'llm')
  assert.equal(status.remote, false)
  assert.equal(status.state, 'ready')
  assert.ok(status.usage.posts >= POSTS.length)
})

test('check connection sends one post and reports success', async () => {
  const r = await ask({ kind: 'checkEngine' })
  assert.equal(r.kind, 'checked')
  assert.equal(r.ok, true, r.detail)
})

test('a category that is only a rule never reaches the model', async () => {
  await setSettings(browser, id, settings(['"sourdough"']))
  seen.length = 0
  const page = await openFeed(browser, HOME)
  await waitForVerdicts(page, HOME.posts)
  const hidden = await hiddenTexts(page)
  assert.equal(hidden.length, 1)
  assert.match(hidden[0], /sourdough/)
  assert.equal(seen.length, 0, 'the model was asked about a category a rule settles')
  await page.close()
})

test('a rejected key leaves the feed unfiltered and says why', async () => {
  await setSettings(browser, id, settings(['crypto hype, rejected']))
  mode = 'unauthorised'
  try {
    const page = await openFeed(browser, HOME)
    await waitForVerdicts(page, HOME.posts)
    assert.equal((await hiddenTexts(page)).length, 0)
    const status = await ask({ kind: 'engineStatus' })
    assert.equal(status.state, 'error')
    assert.match(status.detail, /did not accept the API key/)
    await page.close()
  } finally {
    mode = 'ok'
  }
})

test('the options page says where posts go, and never shows the key', async () => {
  const look = async (s) => {
    await setSettings(browser, id, s)
    const page = await browser.newPage()
    await page.goto(`chrome-extension://${id}/options.html`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !document.getElementById('llm').hidden || document.querySelector('input[value="local"]').checked)
    const out = await page.evaluate(() => ({
      lede: document.getElementById('lede').textContent,
      where: document.getElementById('where').textContent,
      keyShown: !document.getElementById('keyRow').hidden,
      keyValue: document.getElementById('apiKey').value,
      keyHint: document.getElementById('apiKey').placeholder,
      llmNote: !document.querySelector('[data-engine="llm"]').hidden,
      html: document.documentElement.outerHTML
    }))
    await page.close()
    return out
  }
  const local = await look(settings(['crypto hype']))
  assert.match(local.lede, /Nothing you type, and nothing you read, leaves this machine/)
  assert.match(local.where, /stay on this machine/)
  assert.equal(local.keyShown, false, 'a server on this machine needs no key field')
  assert.ok(local.llmNote)

  const remote = await look({ ...settings(['crypto hype']), engine: { backend: 'llm', llm: { baseUrl: 'https://openrouter.ai/api/v1', model: 'some/model' } } })
  assert.match(remote.lede, /sent to openrouter\.ai/)
  assert.match(remote.where, /sent to openrouter\.ai/)
  assert.ok(remote.keyShown)
  assert.equal(remote.keyValue, '')
  assert.match(remote.keyHint, /Saved/)
  assert.ok(!remote.html.includes(KEY), 'the key is in the options page')

  const device = await look({ ...settings(['crypto hype']), engine: { backend: 'local', llm: { baseUrl: base, model: '' } } })
  assert.match(device.lede, /leaves this machine/)
  assert.equal(device.llmNote, false)
})
