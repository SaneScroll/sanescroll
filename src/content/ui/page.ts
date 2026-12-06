import type { Site } from '../../sites/index.js'
import type { Action, Category, Post, Settings } from '../../shared/types.js'
import type { Mode } from '../../shared/modes.js'

/** One post CleanScroll filtered on this page, as its control lists it. */
export interface Entry {
  key: string
  categoryId: string
  /** What the page calls the category that caught it. */
  label: string
  action: Action
  /** The start of what the post says, for the reader to recognise it by. */
  snippet: string
  author: string
  /** The reader chose to see it anyway. */
  revealed: boolean
  /** Still in the page. A virtual feed drops posts that scroll far away. */
  present: boolean
}

/** What a filter being written would catch among the posts it read. */
export interface PreviewResult {
  hits: number
  of: number
  /** False when the engine gave no answer at all. */
  answered: boolean
}

/** A post under the pointer: its node, its key, and whether CleanScroll hides it. */
export interface At {
  node: Element
  key: string
  hidden: boolean
}

/**
 * What CleanScroll's control can see and do on the page. The content script owns
 * every post and verdict; the control only asks and tells through this, so it
 * can be rebuilt or replaced without touching how posts are judged.
 */
export interface Page {
  site: Site
  settings(): Settings | null
  /** The categories filtering this page: the reader's own, as the site's mode
   *  has them hide, and the mode's. */
  categories(): Category[]
  mode(): Mode | null
  /** Applies new settings at once and saves them. */
  save(next: Settings): void
  /** How many posts CleanScroll filtered here: cheaper than entries().length. */
  count(): number
  entries(): Entry[]
  reveal(key: string, open: boolean): void
  /** The reader says a filtered post is not about what caught it. */
  wrong(key: string): void
  locate(key: string): Element | null
  /** Shows what a filter would hide, without saving it; null drops it. Null
   *  back means a newer call overtook this one. */
  preview(draft: Category | null): Promise<PreviewResult | null>
  add(category: Category): void
  /** Hides a post under one of the reader's categories and teaches it. */
  lessLike(key: string, categoryId: string): void
  at(el: Element): At | null
  post(key: string): Post | null
  hiddenBy(key: string): Category | null
  /** Whether a category is the reader's own rather than a mode's. */
  isOwn(id: string): boolean
  openOptions(): void
}
