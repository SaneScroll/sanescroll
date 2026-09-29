import { Embedder } from './embedder.js'
import { thresholdFor, MARGIN_KNOTS } from './calibrate.js'
import { topicParts, isName, mentions } from './prompts.js'
import type { Category, CategoryVerdict, ClassifyRequest, ClassifyResult, Feedback } from '../shared/types.js'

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
export class Classifier {
  private embedder = new Embedder()
  private categories: Category[] = []
  private loaded = false

  async load(modelRoot?: string): Promise<void> {
    await this.embedder.load(modelRoot)
    this.loaded = true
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

  async classify(posts: ClassifyRequest[], platform?: string): Promise<ClassifyResult[]> {
    if (!this.loaded || !this.categories.length || !posts.length) {
      return posts.map((p) => ({ key: p.key, verdicts: [] }))
    }

    const scored = await this.embedder.score(posts.map((p) => p.text))

    return posts.map((p, i) => ({
      key: p.key,
      verdicts: (scored[i] ?? []).map((s): CategoryVerdict => {
        const cat = this.categoryById(s.categoryId)
        const topic = cat?.text ?? ''
        const name = isName(topic)
        return {
          categoryId: s.categoryId,
          score: s.margin,
          matched: s.verdict ?? ((name && mentions(topic, p.text)) ||
            s.margin >= thresholdFor(cat?.sensitivity ?? 50, platform, MARGIN_KNOTS, topicParts(topic).length, name))
        }
      })
    }))
  }
}
