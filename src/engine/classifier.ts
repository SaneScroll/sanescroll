import { Embedder, type Stage1Score } from './embedder.js'
import { thresholdFor, MARGIN_KNOTS } from './calibrate.js'
import { topicParts, isName, mentions } from './prompts.js'
import type { Category, CategoryVerdict, Post, ClassifyResult, Feedback } from '../shared/types.js'
import { textOf, type Engine } from './engine.js'
import type { EngineState } from '../shared/messages.js'

/**
 * One embedding per post scores every category at once, which is what makes
 * filtering a live feed affordable: cost is post-side, not post x category.
 *
 * This replaced a two-stage cascade whose second stage was a cross-encoder
 * reranker. Measured on tweet_topic_multi validation_2021 through this exact
 * build, the reranker did not earn its place: AUC 0.791 against this stage's
 * 0.804 on a stratified 400-pair sample, at 1257ms per pair and 138MB of extra
 * package. BTZSC ranks rerankers above embeddings in general; it does not rank
 * them above a prompt-ensembled prototype with a contrastive negative bank,
 * which is what this is.
 */
export class Classifier implements Engine {
  readonly remote = false
  private embedder = new Embedder()
  private categories: Category[] = []
  private loaded = false
  private loading: Promise<void> | null = null
  private error = ''

  constructor(private modelRoot?: string) {}

  /** Once, however many callers ask at the same time. A failure can be
   *  retried by asking again. */
  load(): Promise<void> {
    this.loading ??= this.embedder.load(this.modelRoot).then(
      () => { this.loaded = true; this.error = '' },
      (e: unknown) => {
        this.loading = null
        this.error = e instanceof Error ? e.message : String(e)
        throw e
      }
    )
    return this.loading
  }

  status(): { state: EngineState; detail: string } {
    if (this.loaded) return { state: 'ready', detail: '' }
    if (this.error) return { state: 'error', detail: this.error }
    return { state: this.loading ? 'loading' : 'idle', detail: '' }
  }

  get ready(): boolean {
    return this.loaded
  }

  async setCategories(categories: Category[], feedback: Feedback = {}): Promise<void> {
    this.categories = categories.filter((c) => c.enabled && c.text.trim())
    await this.embedder.setCategories(this.categories.map((c) => ({ id: c.id, text: c.text, ...feedback[c.id] })))
  }

  private categoryById(id: string): Category | undefined {
    return this.categories.find((c) => c.id === id)
  }

  async classify(posts: Post[], platform?: string): Promise<ClassifyResult[]> {
    if (!this.loaded || !this.categories.length || !posts.length) {
      return posts.map((p) => ({ key: p.key, verdicts: [] }))
    }

    const texts = posts.map(textOf)
    const scored = await this.embedder.score(texts)

    return posts.map((p, i) => ({
      key: p.key,
      verdicts: (scored[i] ?? []).flatMap((s) => {
        const cat = this.categoryById(s.categoryId)
        return cat ? [verdict(cat, s, texts[i]!, platform)] : []
      })
    }))
  }

  async preview(posts: Post[], category: Category, platform?: string): Promise<ClassifyResult[]> {
    if (!this.loaded || !category.text.trim() || !posts.length) {
      return posts.map((p) => ({ key: p.key, verdicts: [] }))
    }
    const texts = posts.map(textOf)
    const scored = await this.embedder.preview(texts, category.text)
    return posts.map((p, i) => ({ key: p.key, verdicts: [verdict(category, scored[i]!, texts[i]!, platform)] }))
  }
}

/** A named person or thing mentioned outright is a match; otherwise the
 *  margin has to clear the category's calibrated threshold, unless the reader
 *  already judged this post. */
function verdict(cat: Category, s: Pick<Stage1Score, 'margin' | 'verdict'>, text: string, platform: string | undefined): CategoryVerdict {
  const name = isName(cat.text)
  return {
    categoryId: cat.id,
    score: s.margin,
    matched: s.verdict ?? ((name && mentions(cat.text, text)) ||
      s.margin >= thresholdFor(cat.sensitivity, platform, MARGIN_KNOTS, topicParts(cat.text).length, name)),
    by: 'local'
  }
}
