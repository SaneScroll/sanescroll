/**
 * Pulls a labelled post corpus from each platform the extension filters.
 *
 * The labels are what each platform offers: a hashtag, a curated feed, a
 * subreddit, the topic of the video a comment sits under. Only the Twitter set
 * carries human annotation. That difference is the whole reason the report
 * separates the two -- see report.mjs.
 *
 *   node test/bench/corpus.mjs [source ...]
 */
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { TOPICS } from './topics.mjs'

const DIR = new URL('./corpus/', import.meta.url)
const UA = 'sift-research/0.1 (+https://github.com/navendu-pottekkat)'
const PER_TOPIC = 60

/** What a rerun already has on disk, per topic. Every source is rate-limited or
 *  IP-blocked in some way, so adding a topic must not re-pay for the others. */
let HAVE = {}
const short = (t) => (HAVE[t.id] ?? 0) < PER_TOPIC

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) })
      if (r.ok) return r.json()
      // 429 and the datasets-server's "index is loading" both clear on their own.
      if (r.status !== 429 && r.status < 500) throw new Error(`${r.status} ${url}`)
    } catch (e) {
      if (i === tries - 1) throw e
    }
    await sleep(2000 * (i + 1))
  }
  throw new Error(`gave up ${url}`)
}

async function text(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) })
      if (r.ok) return r.text()
      // Reddit throttles hard and says so only with a 429; nothing else here recovers.
      if (r.status === 429) await sleep(60000)
    } catch { /* retried below */ }
    await sleep(3000 * (i + 1))
  }
  throw new Error(`gave up ${url}`)
}

const clean = (s) =>
  String(s ?? '')
    .replace(/\{\{[A-Z]+\}\}/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/&\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Under ~25 characters there is no topic left to detect, and the duplicates
 *  are bot posts that would otherwise dominate a small per-topic sample. */
function keep(rows) {
  const seen = new Set()
  const out = []
  for (const r of rows) {
    const k = r.text.toLowerCase().slice(0, 120)
    if (r.text.length < 25 || seen.has(k)) continue
    seen.add(k)
    out.push(r)
  }
  return out
}

const SPLITS = ['test_2021', 'train_2021', 'train_2020', 'validation_2020', 'test_2020']

const sources = {
  /** Human-annotated, multi-label -- the only labels here a person assigned.
   *  validation_2021 is left out: the shipped thresholds were fitted on it. */
  async twitter() {
    const want = new Map(TOPICS.map((t) => [t.tweet, t.id]))
    const rows = []
    for (const split of SPLITS) {
      for (let off = 0; off < 4000; off += 100) {
        let d
        try {
          d = await get(
            'https://datasets-server.huggingface.co/rows?dataset=cardiffnlp%2Ftweet_topic_multi' +
              `&config=tweet_topic_multi&split=${split}&offset=${off}&length=100`
          )
        } catch { break }
        if (!d.rows?.length) break
        for (const { row } of d.rows) {
          const labels = row.label_name.map((n) => want.get(n)).filter(Boolean)
          if (labels.length) rows.push({ text: clean(row.text), topics: labels })
        }
      }
      console.error(`  ${split} -> ${rows.length}`)
    }
    return rows
  },

  async mastodon() {
    const rows = []
    for (const t of TOPICS.filter(short)) {
      let got = 0
      for (const tag of t.mastodon) {
        if (got >= PER_TOPIC) break
        let max = ''
        for (let page = 0; page < 3 && got < PER_TOPIC; page++) {
          const d = await get(
            `https://mastodon.social/api/v1/timelines/tag/${tag}?limit=40&only_media=false${max}`
          )
          if (!d.length) break
          for (const s of d) {
            const text = clean(`${s.spoiler_text ?? ''} ${s.content}`)
            if (text) { rows.push({ text, topics: [t.id] }); got++ }
          }
          max = `&max_id=${d[d.length - 1].id}`
          await sleep(400)
        }
      }
    }
    return rows
  },

  /** Bluesky's public appview refuses searchPosts from this host, so the label
   *  comes from a curated feed's subject instead of a query. */
  async bluesky() {
    const base = 'https://public.api.bsky.app/xrpc'
    const rows = []
    for (const t of TOPICS.filter(short)) {
      const gen = await get(`${base}/app.bsky.unspecced.getPopularFeedGenerators?limit=4&query=${encodeURIComponent(t.bsky)}`)
      let got = 0
      for (const f of gen.feeds ?? []) {
        if (got >= PER_TOPIC) break
        let cursor = ''
        for (let page = 0; page < 3 && got < PER_TOPIC; page++) {
          let d
          try {
            d = await get(`${base}/app.bsky.feed.getFeed?feed=${encodeURIComponent(f.uri)}&limit=50${cursor}`, 2)
          } catch { break }
          if (!d.feed?.length) break
          for (const item of d.feed) {
            const text = clean(item.post?.record?.text)
            if (text) { rows.push({ text, topics: [t.id] }); got++ }
          }
          if (!d.cursor) break
          cursor = `&cursor=${encodeURIComponent(d.cursor)}`
          await sleep(400)
        }
      }
    }
    return rows
  },

  /** Titles, not bodies: the adapter reads the title row, and a Hacker News
   *  title is the shortest text the engine is ever asked to judge. */
  async hackernews() {
    const rows = []
    for (const t of TOPICS.filter(short)) {
      for (let page = 0; page < 2; page++) {
        const d = await get(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(t.hn)}` +
            `&tags=story&hitsPerPage=40&page=${page}`
        )
        for (const h of d.hits ?? []) {
          const text = clean(h.title)
          if (text) rows.push({ text, topics: [t.id] })
        }
        await sleep(400)
      }
    }
    return rows
  },

  /** Reddit blocks its own JSON API from this host but still serves the Atom
   *  feeds, which carry the same title and self-text a card shows. */
  async reddit() {
    const subs = JSON.parse(await readFile(new URL('./subreddits.json', import.meta.url), 'utf8'))
    const rows = []
    for (const t of TOPICS.filter(short)) {
      let got = 0
      for (const sub of subs[t.id]) {
        for (const sort of ['', 'new/', 'top/']) {
          if (got >= PER_TOPIC) break
          const xml = await text(`https://www.reddit.com/r/${sub}/${sort}.rss?limit=100`)
          for (const entry of xml.split('<entry>').slice(1)) {
            const title = clean(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1])
            const body = clean(entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1])
            const post = `${title} ${body}`.trim().slice(0, 600)
            if (post) { rows.push({ text: post, topics: [t.id] }); got++ }
          }
          console.error(`  r/${sub} ${sort || 'hot'} -> ${got}`)
          await sleep(4000)
        }
      }
    }
    return rows
  }
}

const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(sources)
await mkdir(DIR, { recursive: true })
for (const name of which) {
  const file = new URL(`${name}.json`, DIR)
  const prev = await readFile(file, 'utf8').then(JSON.parse).catch(() => [])
  HAVE = {}
  for (const r of prev) for (const t of r.topics) HAVE[t] = (HAVE[t] ?? 0) + 1
  const rows = keep([...prev, ...(await sources[name]())])
  const byTopic = {}
  for (const r of rows) for (const t of r.topics) byTopic[t] = (byTopic[t] ?? 0) + 1
  await writeFile(file, JSON.stringify(rows, null, 1))
  console.log(name, rows.length, JSON.stringify(byTopic))
}
