/**
 * Pulls recent non-English public posts so the query eval can ask whether a
 * filter typed in one language catches posts written in another.
 *
 * Mastodon supplies most of it: local timelines on language-specific instances
 * for the everyday mix, tag timelines for guaranteed on-topic posts. Reddit's
 * JSON API refuses this host, so its Atom feeds stand in, as in corpus.mjs.
 *
 *   node test/bench/multilingual.mjs
 */
import { writeFile, readFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const OUT = new URL('./corpus/multilingual.json', import.meta.url)
/** Raw responses, so a rerun that only changes cleaning pays no rate limits. */
const CACHE = new URL('./corpus/ml-cache/', import.meta.url)
const UA = 'sift-research/0.1 (multilingual eval corpus; +https://github.com/navendu-pottekkat)'
const PER_LANG = 380

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchOk(url, as, tries = 3) {
  const file = new URL(createHash('sha1').update(url).digest('hex'), CACHE)
  try { const t = await readFile(file, 'utf8'); return as === 'json' ? JSON.parse(t) : t } catch { /* not cached */ }
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) })
      if (r.ok) {
        const t = await r.text()
        await writeFile(file, t)
        await sleep(as === 'json' ? 600 : 8000)
        return as === 'json' ? JSON.parse(t) : t
      }
      if (r.status === 429) { await sleep(60000); continue }
      if (r.status < 500) return null
    } catch { /* retried below */ }
    await sleep(3000 * (i + 1))
  }
  return null
}

/** Mastodon splits a link into visible and invisible spans, and a hashtag into
 *  `#<span>tag</span>`; links go entirely, spans collapse without a space. */
const clean = (s) =>
  String(s ?? '')
    .replace(/<a (?![^>]*class="[^"]*mention)[^>]*>[\s\S]*?<\/a>/g, ' ')
    .replace(/<\/?span[^>]*>/g, '')
    .replace(/<br\s*\/?>|<\/p>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#?\w+;/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Instances whose local timeline is mostly one language; `language` on each
 *  status is still checked, since every instance has English posters. */
const INSTANCES = {
  de: ['chaos.social', 'social.tchncs.de', 'norden.social'],
  fr: ['piaille.fr', 'mamot.fr'],
  it: ['mastodon.uno'],
  pt: ['mastodon.com.br'],
  ja: ['pawoo.net'],
  es: [],
  nl: ['mastodon.nl'],
  ko: ['qdon.space']
}

const TAGS = {
  de: ['fussball', 'bundesliga', 'politik', 'kochen', 'musik', 'klimakrise', 'bahn', 'ukraine', 'katzen', 'wandern', 'kino'],
  fr: ['cuisine', 'football', 'politique', 'musique', 'cinema', 'jeuxvideo', 'climat', 'ukraine', 'chats'],
  es: ['futbol', 'politica', 'cocina', 'musica', 'cine', 'españa', 'mexico', 'videojuegos', 'libros', 'gatos', 'ciencia'],
  pt: ['futebol', 'politica', 'musica', 'culinaria', 'brasil', 'lula', 'cinema', 'livros'],
  it: ['calcio', 'politica', 'cucina', 'musica', 'cinema', 'meloni', 'libri'],
  ja: ['野球', '料理', '音楽', 'アニメ', 'ゲーム', '政治', 'サッカー', '猫', '写真', '映画'],
  nl: ['voetbal', 'politiek', 'muziek'],
  ko: ['케이팝', '음악', '게임']
}

const SUBS = {
  de: ['de', 'Finanzen', 'fussball', 'kochen', 'de_EDV'],
  fr: ['france', 'Quebec', 'AskFrance'],
  es: ['spain', 'mexico', 'argentina', 'chile', 'es'],
  pt: ['brasil', 'portugal', 'futebol'],
  it: ['italy', 'ItalyInformatica', 'calcio'],
  ja: ['newsokur', 'lowlevelaware']
}

await mkdir(CACHE, { recursive: true })
const rows = []
const seen = new Set()
function add(text, lang, platform) {
  const k = text.toLowerCase().slice(0, 120)
  if (text.length < 25 || seen.has(k)) return false
  seen.add(k)
  rows.push({ text: text.slice(0, 1000), topics: [], lang, platform })
  return true
}
const count = (lang) => rows.filter((r) => r.lang === lang).length

async function mastodon(url, lang, pages, cap) {
  let max = '', got = 0
  for (let p = 0; p < pages && got < cap; p++) {
    const d = await fetchOk(`${url}${url.includes('?') ? '&' : '?'}limit=40${max}`, 'json')
    if (!Array.isArray(d) || !d.length) break
    for (const s of d) {
      if (s.language !== lang || s.reblog) continue
      if (add(clean(`${s.spoiler_text ?? ''} ${s.content}`), lang, 'mastodon')) got++
    }
    max = `&max_id=${d[d.length - 1].id}`
  }
  return got
}

/** A crude script/stopword test, only to drop the English posts that
 *  non-English subreddits carry; Mastodon already labels its own. */
const STOP = {
  de: /\b(und|der|die|das|nicht|ist|ich|mit|auf|für)\b/gi,
  fr: /\b(le|la|les|et|est|une|pas|pour|des|que)\b/gi,
  es: /\b(el|los|las|y|que|una|por|para|con|es)\b/gi,
  pt: /\b(o|os|as|e|que|uma|não|para|com|é)\b/gi,
  it: /\b(il|la|che|e|di|una|non|per|con|è)\b/gi,
  en: /\b(the|and|is|to|of|for|with|that|this|you)\b/gi
}
function looks(text, lang) {
  if (lang === 'ja') return /[぀-ヿ一-鿿]/.test(text)
  const n = (re) => (text.match(re) ?? []).length
  return n(STOP[lang]) > n(STOP.en)
}

async function reddit(sub, lang) {
  let got = 0
  for (const sort of ['', 'new/']) {
    const xml = await fetchOk(`https://www.reddit.com/r/${sub}/${sort}.rss?limit=100`, 'text')
    if (!xml) continue
    for (const entry of xml.split('<entry>').slice(1)) {
      const title = clean(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1])
      const body = clean(entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1]?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
        .replace(/submitted by\s*$/, '').trim()
      const post = `${title} ${body}`.trim().slice(0, 600)
      if (looks(post, lang) && add(post, lang, 'reddit')) got++
    }
  }
  return got
}

for (const lang of Object.keys(TAGS)) {
  const cap = PER_LANG
  for (const tag of TAGS[lang]) {
    if (count(lang) >= cap * 0.55) break
    const n = await mastodon(`https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(tag)}`, lang, 3, 30)
    console.error(`${lang} #${tag} +${n}`)
  }
  for (const host of INSTANCES[lang]) {
    if (count(lang) >= cap * 0.8) break
    const n = await mastodon(`https://${host}/api/v1/timelines/public?local=true`, lang, 4, Math.ceil(cap * 0.3 / INSTANCES[lang].length))
    console.error(`${lang} ${host} +${n}`)
  }
}
for (const [lang, subs] of Object.entries(SUBS)) {
  for (const sub of subs) {
    if (count(lang) >= PER_LANG) break
    const n = await reddit(sub, lang)
    console.error(`${lang} r/${sub} +${n}`)
  }
}

await writeFile(OUT, JSON.stringify(rows))
const by = {}
for (const r of rows) by[`${r.lang}/${r.platform}`] = (by[`${r.lang}/${r.platform}`] ?? 0) + 1
console.log(rows.length, by)
