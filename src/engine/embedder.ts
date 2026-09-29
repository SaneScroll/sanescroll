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

export class Embedder {
  private pipe: FeatureExtractionPipeline | null = null
  private prototypes = new Map<string, Float32Array>()
  private negatives: Float32Array[] = []
  private examples = new Map<string, Examples>()

  private prefix = ''

  async load(modelRoot?: string, opts: EmbedderOptions = {}): Promise<void> {
    if (this.pipe) return
    if (modelRoot) configureRuntime(modelRoot)
    this.prefix = opts.prefix ?? ''
    this.pipe = await pipeline('feature-extraction', opts.modelId ?? STAGE1_MODEL, { dtype: 'q8' })
    this.negatives = await this.embedAll([...NEGATIVE_BANK])
  }

  async embedAll(texts: string[]): Promise<Float32Array[]> {
    if (!this.pipe) throw new Error('Embedder not loaded')
    const input = this.prefix ? texts.map((t) => this.prefix + t) : texts
    const out = await this.pipe(input, { pooling: 'mean', normalize: true })
    const dims = out.dims as number[]
    const rows = dims[0] ?? 1
    const dim = dims[dims.length - 1]!
    const flat = out.data as Float32Array
    const vecs: Float32Array[] = []
    for (let i = 0; i < rows; i++) vecs.push(l2normalise(flat.slice(i * dim, (i + 1) * dim)))
    return vecs
  }

  /** One prototype per category: each comma-separated part gets its own
   *  template ensemble, and the parts count equally. */
  async setCategories(
    categories: { id: string; text: string; pos?: string[]; neg?: string[] }[]
  ): Promise<void> {
    this.prototypes.clear()
    this.examples.clear()
    for (const c of categories) {
      if (!c.text.trim()) continue
      const parts = topicParts(c.text)
      const vecs = await this.embedAll(parts.flatMap(expand))
      const n = vecs.length / parts.length
      this.prototypes.set(c.id, meanNormalise(parts.map((_, i) => meanNormalise(vecs.slice(i * n, (i + 1) * n)))))
      const pos = c.pos?.length ? await this.embedAll(c.pos) : []
      const neg = c.neg?.length ? await this.embedAll(c.neg) : []
      if (pos.length || neg.length) this.examples.set(c.id, { pos, neg })
    }
  }

  async score(texts: string[]): Promise<Stage1Score[][]> {
    if (!this.prototypes.size) return texts.map(() => [])
    const posts = await this.embedAll(texts)
    return posts.map((p) => {
      // Mean, not max: the closest single negative is whichever phrasing happens
      // to match the platform, which made the margin mean different things on a
      // headline and on a video comment.
      const neg = this.negatives.reduce((sum, n) => sum + cosine(p, n), 0) / this.negatives.length
      return [...this.prototypes].map(([categoryId, proto]) => {
        const raw = cosine(p, proto)
        return { categoryId, raw, ...adjust(p, raw - neg, this.examples.get(categoryId)) }
      })
    })
  }
}
