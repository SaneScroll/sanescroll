/**
 * One module per site. Feeds are virtualised and recycle DOM nodes, so every
 * result is keyed by post identity rather than by element -- an element-keyed
 * cache goes stale silently and shows the previous post's verdict.
 */
export interface Adapter {
  id: string
  label: string
  /** Host patterns this adapter claims, for the manifest and the options UI. */
  hosts: string[]
  matches(url: URL): boolean
  /** Candidate post containers currently in the DOM. */
  postNodes(root: ParentNode): Element[]
  /** Visible text of a post. Empty string means "nothing to judge". */
  extractText(node: Element): string
  /** Stable identity. Null when the node has no usable id yet. */
  key(node: Element): string | null
  /** The element the feed measures, which is what must collapse. Defaults to
   *  the post node itself. */
  target?(node: Element): Element
  /** Nodes that belong to the same post and must vanish with it. */
  companions?(node: Element): Element[]
}
