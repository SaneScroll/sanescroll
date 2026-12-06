import { pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers'
import { l2normalise, meanNormalise, cosine } from './vector.js'
import { expand, topicParts, NEGATIVE_BANK } from './prompts.js'
import { configureRuntime } from './runtime.js'
import { adjust, type Examples } from './learn.js'

export interface Stage1Score {
  categoryId: string
  /** Similarity to the category prototype. */
  raw: number
  /** raw minus the mean generic-negative similarity, moved by the reader's
   *  corrections. This is what we threshold. */
  margin: number
  /** The reader already judged this post, or a near-copy of it. */
  verdict?: boolean
}

/**
 * Small enough to bundle. The prototype vectors it produces are computed once
 * per category edit, so browse-time cost is post-side only.
 *
 * Picked by measurement on tweet_topic_multi test_2021
 * (31901 pairs, scored through this build) gte-small reaches AUC 0.837 against
 * all-MiniLM-L6-v2's 0.818, for 11MB more. The 106MB encoders -- mpnet-base,
 * bge-base -- scored no higher, which is why nothing larger ships.
 */
export const STAGE1_MODEL = 'Xenova/gte-small'

export interface EmbedderOptions {
  modelId?: string | undefined
  /** Some encoders are trained with a fixed lead-in (e5 wants `query: `) and
   *  lose accuracy without it. Applied to categories and posts alike. */
  prefix?: string | undefined
}

/** Post vectors kept, by text. A rescore after a correction, a change of
 *  slider and a preview typed letter by letter all re-read the posts on
 *  screen, and none of them needs to run the model over those again. */
const POST_CACHE = 3000
/** Prototypes of topics being typed into the page's filter box. */
const DRAFT_CACHE = 16
/** Texts run through the model together. A batch is padded to its longest
 *  text, and attention costs the square of that, so a long thread in a batch
 *  of short posts made every one of them as dear as the thread. Texts are
 *  sorted by length and run in batches this size, with a pause between, so
 *  messages to the engine document are answered while a big batch runs. */
const CHUNK = 8

export class Embedder {
  private pipe: FeatureExtractionPipeline | null = null
  private prototypes = new Map<string, Float32Array>()
  /** The mean of the generic negatives' vectors. A post's mean similarity to
   *  them is its similarity to this (a dot product is linear), so that is
   *  one dot product per post, not one per negative. */
  private meanNegative: Float32Array = new Float32Array(0)
  private examples = new Map<string, Examples>()
  private posts = new Map<string, Float32Array>()
  private drafts = new Map<string, Float32Array>()

  private prefix = ''

  async load(modelRoot?: string, opts: EmbedderOptions = {}): Promise<void> {
    if (this.pipe) return
    if (modelRoot) configureRuntime(modelRoot)
    this.prefix = opts.prefix ?? ''
    this.pipe = await pipeline('feature-extraction', opts.modelId ?? STAGE1_MODEL, { dtype: 'q8' })
    const negatives = await this.embedAll([...NEGATIVE_BANK])
    const mean = new Float64Array(negatives[0]?.length ?? 0)
    for (const n of negatives) for (let i = 0; i < mean.length; i++) mean[i]! += n[i]!
    this.meanNegative = Float32Array.from(mean, (x) => x / negatives.length)
  }

  async embedAll(texts: string[]): Promise<Float32Array[]> {
    if (!this.pipe) throw new Error('Embedder not loaded')
    if (texts.length <= CHUNK) return this.run(texts)
    const order = texts.map((_, i) => i).sort((a, b) => texts[a]!.length - texts[b]!.length)
    const out: Float32Array[] = new Array(texts.length)
    for (let at = 0; at < order.length; at += CHUNK) {
      if (at) await new Promise((r) => setTimeout(r, 0))
      const ids = order.slice(at, at + CHUNK)
      const vecs = await this.run(ids.map((i) => texts[i]!))
      ids.forEach((i, j) => { out[i] = vecs[j]! })
    }
    return out
  }

  private async run(texts: string[]): Promise<Float32Array[]> {
    const input = this.prefix ? texts.map((t) => this.prefix + t) : texts
    const out = await this.pipe!(input, { pooling: 'mean', normalize: true })
    const dims = out.dims as number[]
    const rows = dims[0] ?? 1
    const dim = dims[dims.length - 1]!
    const flat = out.data as Float32Array
    const vecs: Float32Array[] = []
    for (let i = 0; i < rows; i++) vecs.push(l2normalise(flat.slice(i * dim, (i + 1) * dim)))
    return vecs
  }

  /** Each comma-separated part of a topic gets its own template ensemble,
   *  and the parts count equally. */
  private async prototypeOf(topic: string): Promise<Float32Array> {
    const parts = topicParts(topic)
    const vecs = await this.embedAll(parts.flatMap(expand))
    const n = vecs.length / parts.length
    return meanNormalise(parts.map((_, i) => meanNormalise(vecs.slice(i * n, (i + 1) * n))))
  }

  async setCategories(
    categories: { id: string; text: string; pos?: string[]; neg?: string[] }[]
  ): Promise<void> {
    this.prototypes.clear()
    this.examples.clear()
    for (const c of categories) {
      if (!c.text.trim()) continue
      this.prototypes.set(c.id, this.drafts.get(c.text.trim()) ?? await this.prototypeOf(c.text))
      const pos = c.pos?.length ? await this.embedAll(c.pos) : []
      const neg = c.neg?.length ? await this.embedAll(c.neg) : []
      if (pos.length || neg.length) this.examples.set(c.id, { pos, neg })
    }
  }

  /** Posts' vectors, from the cache where it has them. */
  private async embedPosts(texts: string[]): Promise<Float32Array[]> {
    const missing = [...new Set(texts.filter((t) => !this.posts.has(t)))]
    if (missing.length) {
      const vecs = await this.embedAll(missing)
      missing.forEach((t, i) => this.posts.set(t, vecs[i]!))
    }
    return texts.map((t) => {
      const v = this.posts.get(t)!
      // Most recently used last, so the oldest go first.
      this.posts.delete(t)
      this.posts.set(t, v)
      return v
    })
  }

  private trim(): void {
    while (this.posts.size > POST_CACHE) this.posts.delete(this.posts.keys().next().value!)
    while (this.drafts.size > DRAFT_CACHE) this.drafts.delete(this.drafts.keys().next().value!)
  }

  /** Mean, not max: the closest single negative is whichever phrasing happens
   *  to match the platform, which made the margin mean different things on a
   *  headline and on a video comment. */
  private negativeOf(post: Float32Array): number {
    return cosine(post, this.meanNegative)
  }

  async score(texts: string[]): Promise<Stage1Score[][]> {
    if (!this.prototypes.size) return texts.map(() => [])
    const posts = await this.embedPosts(texts)
    this.trim()
    return posts.map((p) => {
      const neg = this.negativeOf(p)
      return [...this.prototypes].map(([categoryId, proto]) => {
        const raw = cosine(p, proto)
        return { categoryId, raw, ...adjust(p, raw - neg, this.examples.get(categoryId)) }
      })
    })
  }

  /** Scores posts against a topic that is not one of the categories. The
   *  topic's prototype is kept, so the category it becomes starts from it. */
  async preview(texts: string[], topic: string): Promise<Stage1Score[]> {
    const key = topic.trim()
    const proto = this.drafts.get(key) ?? await this.prototypeOf(key)
    this.drafts.delete(key)
    this.drafts.set(key, proto)
    const posts = await this.embedPosts(texts)
    this.trim()
    return posts.map((p) => {
      const raw = cosine(p, proto)
      return { categoryId: '', raw, margin: raw - this.negativeOf(p) }
    })
  }
}
