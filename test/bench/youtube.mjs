/**
 * YouTube has no public comment API without a key, so the comments come out of
 * yt-dlp. The label is the topic of the video the comment sits under, which is
 * the same thing a person means when they filter a topic out of a comment
 * section.
 *
 *   node test/bench/youtube.mjs
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { TOPICS } from './topics.mjs'

const run = promisify(execFile)
const YTDLP = process.env.YTDLP ?? 'yt-dlp'
const PER_VIDEO = 40
const VIDEOS = 5
const PER_TOPIC = 60

const clean = (s) =>
  String(s ?? '').replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim()

/** YouTube serves this host only through the VR client, and comments come from
 *  a separate continuation the search step cannot reach -- hence two passes. */
const CLIENT = 'youtube:player_client=android_vr'

async function ytdlp(args, ms = 240000) {
  const { stdout } = await run(YTDLP, ['--no-warnings', '--extractor-args', CLIENT, ...args], {
    maxBuffer: 256 * 1024 * 1024,
    timeout: ms
  })
  return stdout
}

const FILE = new URL('./corpus/youtube.json', import.meta.url)
const rows = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => [])
// yt-dlp is the slowest source here by an order of magnitude; a rerun only
// pays for the topics that are still short.
const have = {}
for (const r of rows) for (const t of r.topics) have[t] = (have[t] ?? 0) + 1

for (const t of TOPICS.filter((t) => (have[t.id] ?? 0) < PER_TOPIC)) {
  let ids = []
  try {
    ids = (await ytdlp(['--flat-playlist', '--print', '%(id)s', `ytsearch${VIDEOS}:${t.type}`]))
      .split('\n').map((l) => l.trim()).filter(Boolean)
  } catch (e) {
    console.error(t.id, 'search failed:', String(e.message).slice(0, 100))
    continue
  }
  let got = have[t.id] ?? 0
  for (const id of ids) {
    if (got >= PER_TOPIC) break
    try {
      const out = await ytdlp([
        '--skip-download', '--ignore-no-formats-error', '--write-comments', '--dump-single-json',
        '--extractor-args', `youtube:comment_sort=top;max_comments=${PER_VIDEO},all,${PER_VIDEO},0`,
        `https://www.youtube.com/watch?v=${id}`
      ])
      for (const line of out.split('\n')) {
        if (!line.startsWith('{')) continue
        for (const c of JSON.parse(line).comments ?? []) {
          const text = clean(c.text)
          if (text.length >= 25) { rows.push({ text, topics: [t.id] }); got++ }
        }
      }
    } catch (e) {
      console.error(t.id, id, 'comments failed:', String(e.message).slice(0, 100))
    }
  }
  console.error(t.id, got)
}

const seen = new Set()
const uniq = rows.filter((r) => {
  const k = r.text.toLowerCase().slice(0, 120)
  return seen.has(k) ? false : (seen.add(k), true)
})
await writeFile(FILE, JSON.stringify(uniq, null, 1))
const by = {}
for (const r of uniq) by[r.topics[0]] = (by[r.topics[0]] ?? 0) + 1
console.log('youtube', uniq.length, JSON.stringify(by))
