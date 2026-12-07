/**
 * Everything SaneScroll knows about one site. A site is one folder under
 * `src/sites/`, and this object is the whole contract between it and the rest
 * of the extension: the build reads `hosts` to write the manifest, the content
 * script uses the rest. See `src/sites/README.md`.
 *
 * Feeds are virtualised and recycle DOM nodes, so every result is keyed by
 * post identity (`key`) rather than by element. An element-keyed cache goes
 * stale silently and shows the previous post's verdict.
 *
 * A site module is imported by the build in Node, so it must not touch the
 * DOM when it loads. Page-level setup goes in `start`.
 */
import type { PostFields, Action } from '../shared/types.js'

export interface Site {
  /** Stable id. Settings, counts and the calibration offsets are keyed by it,
   *  so it never changes once shipped. */
  id: string
  /** Shown to the reader in the popup and on the options page. */
  label: string
  /** Chrome match patterns. The build turns these into the manifest's host
   *  permissions and content-script matches; nothing else lists them. Empty
   *  for a site that runs only where the reader turns SaneScroll on (`detect`). */
  hosts: string[]
  /** Narrower than `hosts`, for a site that shares a host with pages it does
   *  not handle. Defaults to matching `hosts`. */
  matches?(url: URL): boolean
  /** Recognises the site on a host `hosts` cannot list: software anyone can
   *  run on their own domain, such as a Mastodon instance. Asked only on hosts
   *  the reader turned SaneScroll on for, once the page has parsed, so it may read
   *  the document; sites are asked in registry order. */
  detect?(doc: Document): boolean
  /** Every post container currently in the DOM. */
  posts(root: ParentNode): Element[]
  /** What the post says, as the reader sees it. An empty string means there is
   *  nothing to judge and the post is left alone, unless `extract` finds a
   *  title, a quote, a link or alt text to judge instead. Use `visibleText`,
   *  or `ownText` when the post can contain another post. */
  text(post: Element): string
  /** The rest of the post, read as fields: who wrote it, where, what it
   *  quotes or links to, whether the site marks it as an ad or a repost.
   *  Rules (`@someone`, `r/sub`, `site:example.com`, "ads") need these, and
   *  the language model reads them. Leave out what the page does not show.
   *  A site without `extract` is judged on `text` alone. */
  extract?(post: Element): PostFields
  /** Stable identity, the same every time this post is rendered. Null when the
   *  node has no usable id yet; it is asked again on the next mutation. */
  key(post: Element): string | null
  /** The element the feed measures, which is what must collapse. Defaults to
   *  the post itself. */
  target?(post: Element): Element
  /** Nodes outside the post that belong to it and must vanish with it. */
  companions?(post: Element): Element[]
  /** How a hidden post is drawn: in the site's own idiom for hidden, muted or
   *  filtered content. Omit it and the generic strip from `kit` is used. */
  present?(site: Site): Presenter
  /** One-time page setup, run once SaneScroll is active on the page: capture
   *  listeners, a bridge to the page's own scripts. */
  start?(): void
  /** Where SaneScroll's own control sits in the site's chrome, as one of the
   *  site's links or buttons: an element to put it in, and the child to put
   *  it before (null for the end). The site's style.css styles
   *  `.sanescroll-dock`. Without it, the control floats in a corner of the page.
   *  Asked on every repaint until it answers, and again if the site's
   *  re-render drops the control. A site whose nav links carry classes and
   *  an icon names them, and the control takes their look from the site's
   *  own stylesheet. */
  dock?(doc: Document): DockSpot | null
  /** Where a post's own "less like this" link goes, for a site whose posts
   *  carry a row of text links (a byline, a subtext row). Same shape as
   *  `dock`; the site's style.css styles `.sanescroll-more`. Without it, the
   *  control appears beside the post while the pointer is over it. */
  more?(post: Element): { parent: Element; before: Node | null } | null
}

/** Where a site's own per-post menu is (X's "…", Reddit's, YouTube's ⋮,
 *  Bluesky's, Mastodon's), and which of its items to copy. SaneScroll adds one item to it, "Filter posts
 *  like this", cloned from one of the menu's own so the site's stylesheet
 *  draws it; picking it closes the site's menu and opens SaneScroll's at the
 *  same button. A site with one needs no hover button. Registered by site id
 *  in sites/menus.ts, from the site's presenter.ts. */
export interface NativeMenu {
  /** The post's own button that opens the menu, as a selector within it. */
  trigger: string
  /** The menu that button opened, once it is in the page (often a portal
   *  outside the post, sometimes in the shadow root of the button's own
   *  element); null until it is. Asked each frame for a moment after the
   *  trigger is clicked, so keep it to one selector. */
  find(doc: Document, trigger: Element): Element | null
  /** One of the menu's own items, not the first: the copy takes its look,
   *  and the first may be drawn hovered or focused when the menu opens. */
  model(menu: Element): Element | null
  /** The item SaneScroll's goes after. Default: the menu's first item, which
   *  on most sites is its own "Not interested". */
  after?(menu: Element): Element | null
  /** Closes the site's menu, for a site whose menu does not close on the
   *  Escape key sent from SaneScroll's item. */
  close?(menu: Element, trigger: Element): void
  /** The menu's items are custom elements that would start up again, empty,
   *  if cloned (YouTube's): the copy is made of plain elements instead, each
   *  carrying the computed look of the one it stands for. */
  still?: boolean
}

/** Where the dock goes, and the classes of the site's own links beside it. */
export interface DockSpot {
  parent: Element
  before: Node | null
  /** The classes the site's links there carry, put on the control. */
  className?: string
  /** For links with an icon: the classes of their icon, put on SaneScroll's. */
  icon?: string
}

/** What a site's presenter draws. Dim and vanish are the same on every site
 *  and the kit draws them (kit/display.ts), so a presenter only ever sees
 *  these two. */
export type Drawn = 'collapse' | 'blur'

export interface Hidden {
  /** What the page calls the category: its first part, or a mode's label. */
  label: string
  action: Drawn
  /** The reader chose to see it. Native hiders keep their row so it can close again. */
  revealed: boolean
  /** Who posted it and where, as read from the post, so the presenter can keep
   *  them in sight without reading the page again. */
  from?: Credit | undefined
}

/** Who and where a post is from. Any of it may be missing. */
export interface Credit {
  author?: string | undefined
  handle?: string | undefined
  community?: string | undefined
  domain?: string | undefined
}

/** What the content script asks for: any of the four actions. */
export interface Shown extends Omit<Hidden, 'action'> {
  action: Action
  /** The post's identity. A node a virtual list reuses for another post is drawn again. */
  key?: string
}

export type { Action }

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
  render(post: Element, h: Hidden, on: Handlers): void
  clear(post: Element): void
  /** Whether what `render` drew is all still there. When it is, and nothing
   *  about the post changed, a repaint draws nothing. Without it every
   *  repaint draws again. */
  intact?(post: Element): boolean
}

/** A presenter for all four actions: the site's own for collapse and blur,
 *  the kit's for dim and vanish. What the content script draws through. */
export interface Display {
  render(post: Element, h: Shown, on: Handlers): void
  clear(post: Element): void
}
