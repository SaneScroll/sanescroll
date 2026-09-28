export type Action = 'collapse' | 'blur'

export interface Hidden {
  /** The category text exactly as the user typed it. */
  label: string
  action: Action
  /** The reader chose to see it. Native hiders keep their row so it can close again. */
  revealed: boolean
}

export interface Handlers {
  toggle(): void
  /** The reader says the post is not about the topic. */
  wrong(): void
}

/**
 * Draws a hidden post in the host's own idiom. Called on every repaint, and
 * feeds repaint constantly, so `render` must be idempotent and must rebuild
 * whatever the host's re-render threw away.
 */
export interface Presenter {
  render(node: Element, h: Hidden, on: Handlers): void
  clear(node: Element): void
}
