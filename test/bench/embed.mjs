/**
 * Dumps raw embeddings for every corpus post and every probe phrase, so model
 * candidates and feedback-learning schemes can be scored without a browser.
 * Runs on onnxruntime-node; outputs match the extension's WASM path to ~1e-3.
 *
 *   node test/bench/embed.mjs <hf-repo> [--dtype q8] [--query "query: "] [--doc "passage: "] [--pool mean|cls|last_token]
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { pipeline, env } from '@huggingface/transformers'
import { probeList } from './probes.mjs'

const args = process.argv.slice(2)
const repo = args[0]
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1] }
const dtype = opt('dtype', 'q8')
const query = opt('query', '')
const doc = opt('doc', '')
const pooling = opt('pool', 'mean')
const MAX_TEXT = 1000
const BATCH = Number(process.env.BATCH ?? 32)

env.localModelPath = new URL('../../models/', import.meta.url).pathname
env.cacheDir = env.localModelPath
const DIR = new URL('./corpus/', import.meta.url)
const OUT = new URL(`./corpus/emb/`, import.meta.url)
await mkdir(OUT, { recursive: true })
const slug = `${repo.replace('/', '__')}.${dtype}`

const extract = await pipeline('feature-extraction', repo, { dtype })
if (pooling === 'last_token') extract.tokenizer.padding_side = 'left'
async function embed(texts) {
  const out = []
  for (let i = 0; i < texts.length; i += BATCH) {
    const t = await extract(texts.slice(i, i + BATCH), { pooling, normalize: true })
    out.push(t.data)
    if (i % (BATCH * 20) === 0) process.stderr.write(`  ${i}/${texts.length}\r`)
  }
  const dim = out[0].length / Math.min(BATCH, texts.length)
  const all = new Float32Array(texts.length * dim)
  let o = 0
  for (const d of out) { all.set(d, o); o += d.length }
  return { all, dim }
}

const files = (await readdir(DIR)).filter((f) => f.endsWith('.json') && !['scores.json', 'probes.json', 'detail.json'].includes(f)).sort()
const meta = { repo, dtype, query, doc, pooling, platforms: {}, probes: probeList() }
const start = Date.now()
const probes = await embed(meta.probes.map((p) => query + p))
await writeFile(new URL(`${slug}.probes.bin`, OUT), Buffer.from(probes.all.buffer))
meta.dim = probes.dim
for (const f of files) {
  const platform = f.replace('.json', '')
  const rows = JSON.parse(await readFile(new URL(f, DIR), 'utf8'))
  const t0 = Date.now()
  const { all } = await embed(rows.map((r) => doc + r.text.slice(0, MAX_TEXT)))
  await writeFile(new URL(`${slug}.${platform}.bin`, OUT), Buffer.from(all.buffer))
  meta.platforms[platform] = { n: rows.length, topics: rows.map((r) => r.topics) }
  console.error(`${platform}: ${rows.length} posts, ${((Date.now() - t0) / rows.length).toFixed(1)}ms/post`)
}
meta.seconds = (Date.now() - start) / 1000
await writeFile(new URL(`${slug}.json`, OUT), JSON.stringify(meta))
console.log(slug, meta.dim, 'dims', meta.seconds.toFixed(0), 's')
