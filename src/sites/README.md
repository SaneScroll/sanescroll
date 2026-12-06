# Sites

Each site SaneScroll runs on is one folder here. The folder says how to read the
site's feed and, if someone has done the work, how to hide a post the way the
site itself would. Everything else (the manifest, the popup, the options page,
the test suites) reads the list in `index.ts` and picks the site up from there.

```text
src/sites/
  index.ts              the registry: one import and one entry per site
  types.ts              the Site and Presenter contracts
  kit/                  shared helpers, and the strip any site gets by default
  generic/              any other site, once the reader turns SaneScroll on for it
  lobsters/             a site that only reads the page
    index.ts
    test/
      fixtures.mjs      test data: synthetic feeds, capture settings
      captured.html     real markup, saved by test/capture.mjs
  reddit/               a site with its own look
    index.ts            reading the page
    presenter.ts        drawing a hidden post as Reddit would
    style.css           loaded on Reddit's hosts only
    test/
      fixtures.mjs
      replica.html      a hand-built page for screenshot review
```

## Adding a site

There are three steps. Only the first is required, and a site is useful once
that step is done.

### 1. Read the page

Create `src/sites/<id>/index.ts`. [`lobsters/index.ts`](lobsters/index.ts) is a
complete example in 18 lines:

```ts
import { visibleText } from '../kit/index.js'
import type { Site } from '../kit/index.js'

export const lobsters: Site = {
  id: 'lobsters',
  label: 'Lobsters',
  hosts: ['https://lobste.rs/*'],
  posts: (root) => [...root.querySelectorAll('li.story[data-shortid], div.comment[data-shortid]:not([data-shortid=""])')],
  text: (post) => visibleText(post, ['.u-url', '.tags', '.comment_text']),
  key: (post) => `${post.classList.contains('story') ? 's' : 'c'}/${post.getAttribute('data-shortid')}`
}
```

Then add it to `SITES` in `index.ts`. Rebuilding gives the site content-script
access, an entry in the options page, and a hidden-post strip coloured from
the page itself.

What each field is for (the full contract, with comments, is in
[`types.ts`](types.ts)):

| Field | Required | What it does |
|---|---|---|
| `id` | yes | Folder name, CSS file name and settings key. Lowercase slug. |
| `label` | yes | What the popup and options page call the site. |
| `hosts` | yes | Match patterns. The build writes them into the manifest. Empty only for a site that has `detect`. |
| `posts(root)` | yes | Every post element under `root`. Called on each DOM change, so keep it to one or two selectors. |
| `text(post)` | yes | The body: what the post says. Use `visibleText`, or `ownText` when a post can contain another. A title, quote, card or alt text goes in `extract`, not here. |
| `key(post)` | yes | An id that stays the same when the site re-renders or recycles the node: a post id or permalink, never an index. Return `null` if you can't tell yet. |
| `extract(post)` | no | The rest of the post as fields (below). Without it the post is judged on `text` alone. |
| `detect(doc)` | no | Recognises the site on a host `hosts` can't list (below). |
| `matches(url)` | no | Overrides `hosts` when routing needs more than a pattern. |
| `target(post)` | no | The element to collapse, if it isn't the post. Virtual lists usually need the element their own measuring code watches (see `twitter/`). |
| `companions(post)` | no | Sibling elements that belong to the post and hide with it (Hacker News' subtext and spacer rows). |
| `present(site)` | no | Step 2. |
| `dock(doc)` | no | Step 3: where SaneScroll's control sits in the site's chrome. |
| `more(post)` | no | Step 3: where a post's own "filter" link goes. |
| `menu` (in presenter.ts, registered in `sites/menus.ts`) | no | The site's own per-post menu: `trigger`, `find`, `model`, `after`. SaneScroll clones one item into it as "Filter posts like this" and drops the hover button. |
| `start()` | no | Page-level setup, such as a capture listener. Runs once, and only on this site. |

#### Fields beyond the text

Rules like `@someone`, `r/sub`, `site:example.com` and "ads" need to know who
wrote a post, where, and what it links to, and a language model judges a post
better when it can see its headline and what it quotes. `extract` reads these
off the page:

| Field | What goes in it |
|---|---|
| `kind` | `post`, `comment`, `video` or `short` |
| `title` | A headline, a video or story title, a content warning |
| `author`, `handle` | The display name, and the handle without its `@` (or `u/`, or channel id) |
| `community`, `flair` | Subreddit, group or list without its prefix; the site's tag on the post |
| `quotedText` | A quoted post or crosspost shown inside this one |
| `linkTitle`, `linkDomain` | An embedded link card: its title, and the domain it points at |
| `mediaAlt` | Alt text of images and videos, deduplicated |
| `isPromoted`, `isRepost` | The site's own ad marker; a boost, retweet or repost |

Leave out what the page doesn't show; never guess. A field that can't be read
today is better missing than wrong, because rules act on it without asking a
model. The kit has what most sites need:

- `ownText(post, selectors, nested)` and `ownAll(post, selector, nested)` read
  a post without the post it quotes. `nested` is a selector for what to skip.
- `leafTexts(node)` gives each line a card shows (domain, title, description)
  without the markup between them.
- `linkDomain(href)` gives the domain, without `www.`, and `null` for links
  within the site and for shorteners.
- `normalise(s)` collapses whitespace and caps the length. Run every string
  through it.

A post whose `text` is empty is still judged when `extract` finds a title, a
quote, a card or alt text, so a photo with alt text or a bare link isn't
skipped. [`reddit/index.ts`](reddit/index.ts) reads two clients' markup into
the same fields; [`mastodon/index.ts`](mastodon/index.ts) reads two versions of
one client.

#### Sites anyone can host

Some software runs on thousands of domains: Mastodon, Lemmy, Discourse. No
list of hosts covers them. Give such a site `detect(doc)`, which says from the
parsed page whether it is one of yours:

```ts
detect: (doc) => !!doc.querySelector('#mastodon[data-props]') && !!doc.querySelector('script#initial-state')
```

The reader turns SaneScroll on for a host from the popup. Chrome asks them to let SaneScroll
read that site, the background worker registers the content script there, and
the first site in `SITES` whose `detect` accepts the page takes it. Keep
`hosts` for the domains you can name (`mastodon.social`), so the common case
needs no permission prompt.

`generic` is last in `SITES` and accepts every page. It finds the run of items
built alike, either `<article>` elements or a list of cards with the same tag
and classes, and reads each as a post. A site of your own beats it, so write
one when the generic reading of a site is wrong.

`style.css` of a site with `detect` is also loaded on every host the reader
turns on, because which site a page is isn't known until it has loaded. Scope
its rules to your site's own markup.

Two rules keep every site safe to load together:

- **Nothing runs at import.** The build imports the registry in Node to write
  the manifest, and the content script imports every site on every host. Put
  listeners and DOM work in `start()` or `present()`.
- **Keys must survive re-rendering.** Verdicts are cached by key. A key that
  changes when the node is recycled re-classifies the post. A key shared by
  two posts gives one post's verdict to the other.

### 2. Look native

The default strip works anywhere but looks like nobody in particular. A
presenter makes a hidden post look like one of the site's own: Reddit's "Post
hidden" card, Mastodon's filter banner, Hacker News' `[flagged]` comment.

Put it in `presenter.ts`, export `present`, and add `present` to the site
object. A presenter has two methods:

```ts
interface Presenter {
  render(post: Element, h: Hidden, on: Handlers): void  // h: { label, action, revealed }
  clear(post: Element): void                            // undo everything render did
}
```

`render` runs again on every change (a reveal, a re-hide, the site
re-rendering under you), so it has to find and update what it drew last time
rather than draw a second copy. Fall back to `strip(site)` for layouts you
haven't matched (see `bluesky/presenter.ts`).

Use the kit for controls: `ownClicks` stops the click from opening the post
underneath and marks the control with `data-sanescroll-toggle`. `wrongButton` and
`syncWrong` give the "Not about <topic>" correction, marked
`data-sanescroll-wrong`. The test suites find controls by those two attributes.

Styles go in `style.css` next to it. The build injects that file on this
site's hosts only, so rules can't reach another site. Prefix your classes
(`sanescroll-rd-`, `sanescroll-hn-`) anyway, so they can't collide with the host's own.
Prefer the host's own theme variables and classes to copied colours:
Mastodon's banner reuses Mastodon's classes, so every instance theme styles it.

What makes a hidden post feel native:

1. **Take one line, never a gap.** Collapse to a single row in the site's own
   type, keep whatever the reader navigates by (Hacker News keeps the story
   number), and leave no hole in a virtual list.
2. **Name the topic.** "Hidden: football" tells the reader why. "Content
   hidden" leaves them wondering whether the site removed it.
3. **One tap to Show, then let them re-hide.** Put the action where the site
   puts its own (usually on the right, in its link colour), and leave a way
   back once the post is open.
4. **Look native, say SaneScroll.** Borrow the site's look, but put SaneScroll's name on
   the row or its tooltip, so nobody reports the site for hiding posts.
5. **Match the strength to the place.** In a thread, always leave a
   placeholder, because a missing reply breaks the conversation. In a feed, a
   single line is enough.

Check it with a replica: save a trimmed copy of the site's feed as
`test/replica.html`, put `data-sanescroll-demo` on the post to hide, add a
`replica` entry to `fixtures.mjs`, and run `node test/visual/shoot.mjs <id>`.
It screenshots collapse, blur, a long label, a narrow column and the site's
other theme, and fails if the feed leaves a seam or Show doesn't bring the
post back. The contact sheet is `test/visual/shots/sheet.html`.

### 3. Native controls

SaneScroll has one control per page and one per post. Without these hooks the page
control is a small pill in a corner showing "N filtered", and the post control is
a button that appears beside a post while the pointer is over it. Both open
SaneScroll's own popover and menu, which live in a shadow root and take the page's
colours and font from a post. Either hook makes the control one of the site's own:

```ts
dock?(doc: Document): DockSpot | null   // { parent, before, className?, icon? }
more?(post: Element): { parent: Element; before: Node | null } | null
```

- **`dock`** returns the element of the site's chrome that the control goes
  in, and the child it goes before (`null` for the end). The control is
  `a.sanescroll-dock` with a `.sanescroll-dock-label` ("SaneScroll") and a `.sanescroll-dock-count`,
  which is empty when nothing is filtered. In a `ul` or `ol` it is wrapped in an
  `li`. Where the site's links carry classes and an icon, name them in
  `className` and `icon`, and the site's own stylesheet draws the control (see
  `mastodon/`). Otherwise style `.sanescroll-dock` in `style.css` (see
  `hackernews/`: lowercase, a pipe, the count in brackets). The hook is asked
  on every repaint until it answers, and again whenever the site's re-render
  drops the control. If it throws, the pill stands in.
- **`more`** is for sites whose posts carry a row of text links (a byline, a
  subtext row). It returns where in that row an `a.sanescroll-more` "filter" link
  goes. Style it in `style.css` to match its neighbours. Sites with icon
  action bars should leave it out: the hover button is less intrusive there
  than one more icon.

The menu either control opens has the same items everywhere: Show / Hide again
and "Not about X" for a hidden post, then "Less like this" for each of the
reader's filters, then rules for who or what the post is from ("Hide posts
from @handle", "Hide links to domain", the subreddit on Reddit), and "New
filter…". The rules use the fields `extract` returns, so a site with no
`handle` or `linkDomain` offers none.

What the popover does needs nothing from a site: the feed mode (Default,
Focus, Calm, Spoiler Shield, Pause, stored per site in `settings.modes`), a
filter written with a live preview on the page, the reader's filters, and the
list of what was filtered here. Dim and remove are drawn by the kit
(`kit/display.ts`), so a presenter only ever draws collapse and blur.

## Test data

`test/fixtures.mjs` is what the test suites know about your site:

```js
// A synthetic feed in the site's markup. The end-to-end suite serves it at
// the real origin, loads the built extension, and checks that posts are
// classified, hidden and revealed. `posts` gets { id, n, text }, with text
// already escaped.
export const feeds = [{
  url: 'https://lobste.rs/',
  posts: 'li.story[data-shortid]',
  html: (posts) => `<!doctype html><ol>${posts.map((p) => `<li class="story" data-shortid="${p.id}">...${p.text}...</li>`).join('')}</ol>`
}]

// Hand-written posts, and what extract() must read from each, in page order.
// Only the fields named are checked; a field named as undefined must be absent.
export const samples = [{
  name: 'a link post with flair, and an ad',
  html: page(...),
  want: [
    { key: 't3_aa01', text: '', title: 'Solar farm starts feeding the grid', community: 'energy', linkDomain: 'news.example.com' },
    { key: 't3_aa04', handle: 'ShinyShoesCo', isPromoted: true }
  ]
}]

// Where test/capture.mjs saves real markup from, and how many posts the unit
// suite must find in it.
export const captured = { url: 'https://lobste.rs/', minPosts: 20 }

// Optional: extra URLs that must route here; replica viewport and theme.
export const routes = []
export const replica = { w: 700, h: 950, alt: 'body{background:#000!important}' }
```

A site with more than one markup (an old and a new client) gives each feed a
`name`. A feed on a host outside `hosts`, which only `detect` can claim, sets
`granted: true`: the unit suite checks that its page is recognised, and the
end-to-end suite loads the extension as if the reader had turned SaneScroll on there.
Use invented names, handles and words in samples, even when the markup is
copied from the real site.

To capture real markup, build first, then run `node test/capture.mjs <id>`.
It loads `captured.url` logged out, saves the page to `test/captured.html`
with session tokens removed, and prints what your `posts()`, `text()` and
`key()` found in it. A site behind a login (X) can't be captured this way;
say so in a comment and verify by hand.

## Checklist

- [ ] `src/sites/<id>/index.ts` exports a `Site`, and `SITES` in `index.ts` lists it
- [ ] `test/fixtures.mjs` has a feed; `captured.html` is saved if the site works logged out
- [ ] If you wrote `extract`: a sample for each kind of post (a repost, a quote, a link card, an ad, a reply) checks its fields
- [ ] `npm run build && npm test` passes. The unit suite checks the folder and registry agree, reads both the synthetic feed and the capture, and checks routing.
- [ ] If you wrote a presenter: `node test/visual/shoot.mjs <id>` passes, and the screenshots look like the site, light and dark
- [ ] If you wrote `dock` or `more`: the control sits among the site's own links in light and dark, and survives the site's client-side navigation
- [ ] You loaded `dist/` unpacked and scrolled the real site
