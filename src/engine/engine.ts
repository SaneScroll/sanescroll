import type { Category, ClassifyResult, Feedback, Post } from '../shared/types.js'
import type { EngineState } from '../shared/messages.js'

/**
 * The seam every backend sits behind. The content script never sees which
 * one answered; it gets a verdict per category per post, and the `by` field
 * on each verdict for the reader's benefit.
 *
 * A backend is told the categories it is responsible for, which may be fewer
 * than the reader has: categories that structural rules settle on their own
 * (`@handle`, `r/sub`, a domain) never reach it. It is never told about
 * posts a rule already hid.
 */
export interface Engine {
  /** True if posts leave this machine. Shown to the reader, never inferred
   *  by them. */
  readonly remote: boolean
  /** Loads whatever the backend needs. Called before the first classify. */
  load(): Promise<void>
  setCategories(categories: Category[], feedback: Feedback): Promise<void>
  /** One result per post, in order. A post the backend could not judge gets
   *  empty verdicts, which the content script shows unfiltered. */
  classify(posts: Post[], platform?: string): Promise<ClassifyResult[]>
  /** Judges posts against one category the reader is still writing, without
   *  making it one of the categories: what lets the page show what a filter
   *  would hide before it is added. One verdict per post. */
  preview(posts: Post[], category: Category, platform?: string): Promise<ClassifyResult[]>
  /** Answered at once, without loading anything. `detail` is for the reader. */
  status(): { state: EngineState; detail: string }
}

/** Everything a backend can judge, as one string, for backends that read
 *  text rather than fields. */
export function textOf(post: Post): string {
  const parts = [post.title, post.text, post.quotedText, post.linkTitle, ...(post.mediaAlt ?? [])]
  const seen = new Set<string>()
  return parts.filter((p): p is string => {
    const t = p?.trim()
    if (!t || seen.has(t)) return false
    seen.add(t)
    return true
  }).join('\n')
}
