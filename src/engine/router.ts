import type { Category, CategoryVerdict, ClassifyResult, Feedback, Post } from '../shared/types.js'
import { textOf, type Engine } from './engine.js'
import { compile, type Rule } from './rules.js'

/** Verdicts kept per engine and category set. A post scrolled past twice,
 *  or seen again after a reload, is not judged twice: with a paid backend,
 *  not billed twice. */
const CACHE = 5000

/**
 * Runs each post through the tiers in order: structural rules first, then
 * one backend for whatever the rules left. Lives in the offscreen document,
 * so it survives the service worker being stopped.
 */
export class Router {
  private rules: { category: Category; rule: Rule }[] = []
  private cache = new Map<string, CategoryVerdict[]>()
  private engine: Engine | null = null
  private forBackend: Category[] = []

  /** Swaps the backend. The old one's cached verdicts go with it. */
  use(engine: Engine): void {
    this.engine = engine
    this.cache.clear()
  }

  get backend(): Engine | null {
    return this.engine
  }

  async setCategories(categories: Category[], feedback: Feedback): Promise<void> {
    const active = categories.filter((c) => c.enabled && c.text.trim())
    this.rules = []
    this.forBackend = []
    for (const category of active) {
      const rule = compile(category.text)
      if (rule) this.rules.push({ category, rule })
      if (!rule?.exclusive) this.forBackend.push(category)
    }
    this.cache.clear()
    if (this.engine && this.forBackend.length) {
      await this.engine.load()
      await this.engine.setCategories(this.forBackend, feedback)
    }
  }

  async classify(posts: Post[], platform?: string): Promise<ClassifyResult[]> {
    const out = new Map<string, CategoryVerdict[]>()
    const ask: Post[] = []
    for (const post of posts) {
      const hit = this.rules.find((r) => r.rule.test(post))
      if (hit) {
        // A rule settles the post: no backend needs to see it.
        out.set(post.key, [{ categoryId: hit.category.id, score: 1, matched: true, by: 'rule' }])
        continue
      }
      // A photo with no words: only a rule can say anything about it.
      if (!textOf(post)) continue
      const cached = this.cache.get(cacheKey(post, platform))
      if (cached) out.set(post.key, cached)
      else ask.push(post)
    }
    if (ask.length && this.engine && this.forBackend.length) {
      await this.engine.load()
      const results = await this.engine.classify(ask, platform)
      results.forEach((r, i) => {
        out.set(r.key, r.verdicts)
        if (r.verdicts.length) this.remember(cacheKey(ask[i]!, platform), r.verdicts)
      })
    }
    return posts.map((p) => ({ key: p.key, verdicts: out.get(p.key) ?? [] }))
  }

  /** What a category the reader is still writing would hide among these
   *  posts. Nothing is cached: the words change with every pause in typing. */
  async preview(posts: Post[], category: Category, platform?: string): Promise<ClassifyResult[]> {
    const rule = compile(category.text)
    const out = new Map<string, CategoryVerdict[]>()
    const ask: Post[] = []
    for (const post of posts) {
      if (rule?.test(post)) out.set(post.key, [{ categoryId: category.id, score: 1, matched: true, by: 'rule' }])
      else if (!rule?.exclusive && textOf(post)) ask.push(post)
    }
    if (ask.length && this.engine) {
      await this.engine.load()
      for (const r of await this.engine.preview(ask, category, platform)) out.set(r.key, r.verdicts)
    }
    return posts.map((p) => ({ key: p.key, verdicts: out.get(p.key) ?? [] }))
  }

  private remember(key: string, verdicts: CategoryVerdict[]): void {
    this.cache.delete(key)
    this.cache.set(key, verdicts)
    if (this.cache.size > CACHE) this.cache.delete(this.cache.keys().next().value!)
  }
}

/** By content, not by post key: the same text under a new key (a repost, a
 *  recycled node) gets the same answer. */
function cacheKey(post: Post, platform: string | undefined): string {
  return JSON.stringify([platform ?? '', post.text, post.title, post.quotedText, post.linkTitle, post.linkDomain,
    post.community, post.flair, post.handle, post.isPromoted, post.isRepost, post.mediaAlt])
}
