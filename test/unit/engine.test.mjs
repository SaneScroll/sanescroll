import { test } from 'node:test'
import assert from 'node:assert/strict'
import esbuild from 'esbuild'

const { outputFiles } = await esbuild.build({
  stdin: {
    contents: `
      export { compile, isBait } from './src/engine/rules.ts'
      export { LlmEngine, cutoff, parseAnswer, systemPrompt, userPrompt } from './src/engine/llm.ts'
      export { Router } from './src/engine/router.ts'
      export { textOf } from './src/engine/engine.ts'
      export { isLocalUrl, hostOf } from './src/shared/endpoint.ts'
    `,
    resolveDir: process.cwd(),
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false
})
const E = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)

const cat = (text, extra = {}) => ({ id: text, text, enabled: true, sensitivity: 50, action: 'collapse', ...extra })
const post = (fields) => ({ key: fields.key ?? JSON.stringify(fields), text: '', ...fields })

// ---------------------------------------------------------------- rules

test('topics a model must judge compile to no rule', () => {
  for (const t of ['crypto', 'rage bait, outrage', 'node.js', 'socket.io', 'AI news except papers', 'politics', 'from the hip']) {
    assert.equal(E.compile(t), null, t)
  }
})

test('handles match exactly, and a bare local part matches any instance', () => {
  const r = E.compile('@alice')
  assert.ok(r.exclusive)
  assert.ok(r.test(post({ handle: '@alice' })))
  assert.ok(r.test(post({ handle: 'alice@mastodon.social' })))
  assert.ok(!r.test(post({ handle: '@alicex' })))
  assert.ok(!r.test(post({ text: 'hi @alice' })), 'a mention is not authorship')
  const one = E.compile('from:alice@one.social')
  assert.ok(one.test(post({ handle: 'alice@one.social' })))
  assert.ok(!one.test(post({ handle: 'alice@two.social' })))
})

test('subreddits, flairs and sites read the structured fields', () => {
  assert.ok(E.compile('r/WallStreetBets').test(post({ community: 'r/wallstreetbets' })))
  assert.ok(!E.compile('r/wallstreetbets').test(post({ community: 'r/stocks' })))
  assert.ok(E.compile('flair:meme').test(post({ flair: 'Meme 🔥' })))
  const site = E.compile('site:example.com')
  assert.ok(site.test(post({ linkDomain: 'news.example.com' })))
  assert.ok(site.test(post({ linkDomain: 'www.example.com' })))
  assert.ok(!site.test(post({ linkDomain: 'notexample.com' })))
  assert.ok(E.compile('nytimes.com').test(post({ linkDomain: 'nytimes.com' })), 'a bare common domain is a site')
})

test('quoted phrases match whole words only, in any script', () => {
  const r = E.compile('"ape"')
  assert.ok(r.test(post({ text: 'Ape in now' })))
  assert.ok(!r.test(post({ text: 'grape season' })))
  assert.ok(E.compile('“to the moon”').test(post({ text: 'BTC to   the moon!' })))
  assert.ok(E.compile('"野球"').test(post({ text: '今日は 野球 の日' })))
  assert.ok(E.compile('"spoiler"').test(post({ title: 'Big spoiler inside', text: '' })), 'titles count')
})

test('several rule tokens are any-of; one topic word makes the category a topic', () => {
  const r = E.compile('@alice, r/crypto, "moon"')
  assert.ok(r.test(post({ community: 'r/crypto' })))
  assert.ok(r.test(post({ text: 'to the moon' })))
  assert.equal(E.compile('@alice crypto'), null)
})

test('ads, reposts and bait are rules; ads and bait still reach the model', () => {
  const ads = E.compile('Promoted posts')
  assert.ok(ads.test(post({ isPromoted: true })) && !ads.exclusive)
  const reposts = E.compile('retweets')
  assert.ok(reposts.test(post({ isRepost: true })) && reposts.exclusive)
  assert.ok(!E.compile('engagement bait').exclusive)
  assert.ok(E.compile('is:ad').test(post({ isPromoted: true })))
  assert.equal(E.compile('is:nonsense'), null)
})

test('bait phrasings are caught and ordinary posts are not', () => {
  for (const t of ['Like if you agree', 'Comment "GUIDE" below and I’ll send it', 'Follow for more tips', 'Tag a friend who needs this', '1000 likes and I’ll post part 2'])
    assert.ok(E.isBait(t), t)
  for (const t of ['I like it if you bring snacks.', 'We shipped the new release today', 'Follow the instructions in the README', 'Drop me a line when you land'])
    assert.ok(!E.isBait(t), t)
})

test('textOf joins the readable fields without repeats', () => {
  assert.equal(E.textOf(post({ title: 'T', text: 'T', quotedText: 'Q', mediaAlt: ['A', ''] })), 'T\nQ\nA')
})

// ---------------------------------------------------------------- language model

test('the cutoff falls as sensitivity rises and stays in range', () => {
  assert.equal(E.cutoff(0), 80)
  assert.equal(E.cutoff(50), 55)
  assert.equal(E.cutoff(100), 30)
  assert.equal(E.cutoff(500), 30)
})

test('the system prompt numbers rules and is stable for the same categories', () => {
  const a = E.systemPrompt([cat('crypto'), cat('AI news, except research papers')])
  assert.match(a, /R1: crypto\nR2: AI news, except research papers/)
  assert.equal(a, E.systemPrompt([cat('crypto'), cat('AI news, except research papers')]))
})

test('the user prompt carries only the fields a site filled, capped', () => {
  const u = JSON.parse(E.userPrompt([
    { post: post({ text: 'x'.repeat(2000), handle: '@a', isPromoted: true }), platform: 'twitter' },
    { post: post({ text: 'hello', linkTitle: 'Story', linkDomain: 'example.com' }), platform: undefined }
  ]))
  assert.equal(u.posts[0].id, 'p0')
  assert.equal(u.posts[0].site, 'twitter')
  assert.equal(u.posts[0].promoted, true)
  assert.ok(u.posts[0].text.length <= 701)
  assert.equal(u.posts[1].link, 'Story (example.com)')
  assert.ok(!('community' in u.posts[1]))
})

test('answers are read through fences and chatter; scores are clamped', () => {
  const a = E.parseAnswer('Sure!\n```json\n{"posts":[{"id":"p0","matches":[{"rule":"R1","score":140}]},{"id":"p1","matches":[]}]}\n```')
  assert.equal(a.get('p0').get('R1'), 100)
  assert.equal(a.get('p1').size, 0)
  assert.equal(E.parseAnswer('no json here').size, 0)
  assert.equal(E.parseAnswer('{"posts": 3}').size, 0)
})

/** A fake endpoint: records requests and answers with `reply(body, n)`. */
function endpoint(reply) {
  const calls = []
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url, headers: init.headers, body })
    const r = await reply(body, calls.length)
    if (r instanceof Response) return r
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(r) } }], usage: { cost: 0.0001 } }), { status: 200 })
  }
  return { calls, fetcher }
}

const allMatch = (body) => {
  const posts = JSON.parse(body.messages[1].content).posts
  return { posts: posts.map((p) => ({ id: p.id, matches: p.text.includes('bitcoin') ? [{ rule: 'R1', score: 90 }] : [] })) }
}

test('posts are batched across calls into one request, with verdicts per post', async () => {
  const { calls, fetcher } = endpoint(allMatch)
  const llm = new E.LlmEngine({ baseUrl: 'https://openrouter.ai/api/v1/', model: 'm', apiKey: 'k' }, fetcher)
  await llm.setCategories([cat('crypto')], {})
  const [a, b] = await Promise.all([
    llm.classify([post({ key: 'a', text: 'bitcoin to 200k' })], 'twitter'),
    llm.classify([post({ key: 'b', text: 'my cat' })], 'twitter')
  ])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(calls[0].headers.Authorization, 'Bearer k')
  assert.deepEqual(calls[0].body.provider, { data_collection: 'deny' })
  assert.equal(calls[0].body.response_format.type, 'json_schema')
  assert.deepEqual(a[0].verdicts, [{ categoryId: 'crypto', score: 0.9, matched: true, by: 'llm' }])
  assert.equal(b[0].verdicts[0].matched, false)
  assert.equal(llm.usage.posts, 2)
  assert.ok(llm.remote)
})

test('more than a batch splits into several requests', async () => {
  const { calls, fetcher } = endpoint(allMatch)
  const llm = new E.LlmEngine({ baseUrl: 'http://localhost:11434/v1', model: 'm' }, fetcher)
  await llm.setCategories([cat('crypto')], {})
  const res = await llm.classify(Array.from({ length: 30 }, (_, i) => post({ key: `k${i}`, text: `bitcoin ${i}` })))
  assert.equal(res.length, 30)
  assert.ok(res.every((r) => r.verdicts[0]?.matched))
  assert.equal(calls.length, 3)
  assert.ok(!('Authorization' in calls[0].headers))
  assert.ok(!('provider' in calls[0].body), 'OpenRouter options go only to OpenRouter')
  assert.ok(!llm.remote, 'localhost is this machine')
})

test('a server without JSON schema support is retried with plainer formats', async () => {
  const { calls, fetcher } = endpoint((body) => {
    if (body.response_format?.type === 'json_schema') return new Response('{"error":{"message":"response_format json_schema not supported"}}', { status: 400 })
    return allMatch(body)
  })
  const llm = new E.LlmEngine({ baseUrl: 'http://localhost:1234/v1', model: 'm' }, fetcher)
  await llm.setCategories([cat('crypto')], {})
  const [r] = await llm.classify([post({ key: 'a', text: 'bitcoin' })])
  assert.equal(r.verdicts[0].matched, true)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.response_format.type, 'json_object')
})

test('failures leave posts unjudged and say why in words', async () => {
  const { fetcher } = endpoint(() => new Response('{"error":{"message":"bad key"}}', { status: 401 }))
  const llm = new E.LlmEngine({ baseUrl: 'https://openrouter.ai/api/v1', model: 'm', apiKey: 'nope' }, fetcher)
  await llm.setCategories([cat('crypto')], {})
  const [r] = await llm.classify([post({ key: 'a', text: 'bitcoin' })])
  assert.deepEqual(r.verdicts, [])
  assert.deepEqual(llm.status(), { state: 'error', detail: 'openrouter.ai did not accept the API key.' })
})

test('with no model chosen nothing is sent and the status says so', async () => {
  const { calls, fetcher } = endpoint(allMatch)
  const llm = new E.LlmEngine({ baseUrl: 'https://openrouter.ai/api/v1', model: ' ' }, fetcher)
  await llm.setCategories([cat('crypto')], {})
  const [r] = await llm.classify([post({ key: 'a', text: 'bitcoin' })])
  assert.deepEqual(r.verdicts, [])
  assert.equal(calls.length, 0)
  assert.equal(llm.status().state, 'error')
})

test('check sends one post and reports a malformed answer', async () => {
  const good = new E.LlmEngine({ baseUrl: 'http://localhost:11434/v1', model: 'm' }, endpoint(allMatch).fetcher)
  assert.equal((await good.check()).ok, true)
  const bad = new E.LlmEngine({ baseUrl: 'http://localhost:11434/v1', model: 'm' }, endpoint(() => ({ nope: 1 })).fetcher)
  const r = await bad.check()
  assert.equal(r.ok, false)
  assert.match(r.detail, /not in the form/)
})

test('local addresses are recognised', () => {
  for (const u of ['http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:8080/v1', 'http://ollama.localhost/v1']) assert.ok(E.isLocalUrl(u), u)
  for (const u of ['https://openrouter.ai/api/v1', 'http://192.168.1.4:11434/v1', 'not a url']) assert.ok(!E.isLocalUrl(u), u)
  assert.equal(E.hostOf('https://www.example.com/v1'), 'example.com')
})

// ---------------------------------------------------------------- router

/** A backend that matches posts containing its category text, and counts. */
function fakeEngine() {
  return {
    remote: false,
    seen: [],
    told: [],
    loads: 0,
    async load() { this.loads++ },
    async setCategories(categories) { this.told = categories.map((c) => c.text) },
    async classify(posts) {
      this.seen.push(...posts.map((p) => p.key))
      return posts.map((p) => ({ key: p.key, verdicts: [{ categoryId: 'crypto', score: 0.9, matched: p.text.includes('bitcoin'), by: 'local' }] }))
    },
    async preview(posts, category) {
      this.previewed = posts.map((p) => p.key)
      return posts.map((p) => ({ key: p.key, verdicts: [{ categoryId: category.id, score: 0.9, matched: p.text.includes(category.text), by: 'local' }] }))
    },
    status() { return { state: 'ready', detail: '' } }
  }
}

test('a preview settles rule posts itself and asks the backend about the rest, saving nothing', async () => {
  const engine = fakeEngine()
  const router = new E.Router()
  router.use(engine)
  const topic = await router.preview([post({ key: 'a', text: 'bitcoin up' }), post({ key: 'b', text: 'my cat' })], cat('bitcoin'))
  assert.deepEqual(topic.map((r) => r.verdicts[0]?.matched), [true, false])
  assert.deepEqual(engine.previewed, ['a', 'b'])
  assert.deepEqual(engine.told, [], 'a preview never becomes a category')
  engine.previewed = undefined
  const rule = await router.preview([post({ key: 'c', text: 'x', handle: 'alice' }), post({ key: 'd', text: 'y', handle: 'bob' })], cat('@alice'))
  assert.deepEqual(rule.map((r) => r.verdicts[0]?.matched ?? false), [true, false])
  assert.equal(rule[0].verdicts[0].by, 'rule')
  assert.equal(engine.previewed, undefined, 'an exact rule needs no model')
})

test('rules settle posts before the backend, which never hears of rule-only categories', async () => {
  const engine = fakeEngine()
  const router = new E.Router()
  router.use(engine)
  await router.setCategories([cat('crypto'), cat('@spammer'), cat('ads'), cat('off', { enabled: false })], {})
  assert.deepEqual(engine.told, ['crypto', 'ads'])
  const res = await router.classify([
    post({ key: 'r', text: 'bitcoin', handle: '@spammer' }),
    post({ key: 'p', text: 'buy now', isPromoted: true }),
    post({ key: 'b', text: 'bitcoin' }),
    post({ key: 'n', text: 'my cat' })
  ], 'twitter')
  assert.deepEqual(res.map((r) => r.verdicts[0]?.by), ['rule', 'rule', 'local', 'local'])
  assert.equal(res[0].verdicts[0].categoryId, '@spammer')
  assert.deepEqual(engine.seen, ['b', 'n'])
})

test('verdicts are cached by content, and dropped when categories change', async () => {
  const engine = fakeEngine()
  const router = new E.Router()
  router.use(engine)
  await router.setCategories([cat('crypto')], {})
  await router.classify([post({ key: 'a', text: 'bitcoin' })], 'x')
  const [again] = await router.classify([post({ key: 'recycled', text: 'bitcoin' })], 'x')
  assert.equal(again.key, 'recycled')
  assert.equal(again.verdicts[0].matched, true)
  assert.deepEqual(engine.seen, ['a'])
  await router.setCategories([cat('crypto', { sensitivity: 90 })], {})
  await router.classify([post({ key: 'a', text: 'bitcoin' })], 'x')
  assert.deepEqual(engine.seen, ['a', 'a'])
})

test('with only rule categories the backend is never loaded', async () => {
  const engine = fakeEngine()
  const router = new E.Router()
  router.use(engine)
  await router.setCategories([cat('r/crypto')], {})
  const res = await router.classify([post({ key: 'a', text: 'bitcoin', community: 'r/stocks' })])
  assert.deepEqual(res, [{ key: 'a', verdicts: [] }])
  assert.equal(engine.loads, 0)
})
