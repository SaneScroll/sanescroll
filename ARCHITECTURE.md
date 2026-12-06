# CleanScroll — architecture (draft, 2026-09-19)

Filter your social feeds by typing what you don't want to see. Posts are judged
on your machine unless you choose a model somewhere else.

## 0. The constraint that drives the design

The filter list is the sensitive data. "diet talk", "miscarriage", "my ex",
"layoffs at $EMPLOYER" is medical, personal and employment information. A
server-side version of this product should not exist — not as a principle, as a
precondition. Everything below follows from that.

Second constraint: judgement must land **before perception**. A post classified
after the user has read it is worthless. This rules out any architecture where
classification is a round trip.

The one exception is the reader's to make. The language-model backend (§4) sends
posts to a server the reader names: OpenRouter with their own key, or Ollama or
LM Studio on the same machine. It exists to try stronger models before they run
in the browser, and for readers who already run one locally. It is off by
default, and wherever the reader looks it says where posts go. Over a network it
is also a round trip, so its verdicts often land after a post was released
(§2's observer judges posts 600px before they scroll in, which usually covers
it at reading speed).

## 1. Why not Jev

TypeSafe's Jev is the right *shape* — a typed decision over a bounded option set,
calibrated, non-autoregressive, no parsing step. It is the wrong *deployment*:
closed weights, hosted API, per-token pricing, waitlist. Sending every post in a
user's feed to a third party is the exact product we refuse to build.

What we keep is the property, not the vendor: **constrain the output to the label
set so a wrong label is unrepresentable, and read a calibrated score off the
head.** Open weights give the same property.

## 2. Process topology (MV3)

```
content script (per tab, document_start)
  │  hide-first CSS, find post nodes, extract text, IntersectionObserver gating
  ▼
service worker (background)
  │  routing, settings, cache; may be killed at any time — holds no model state
  ▼
offscreen document (one, long-lived)
     owns the engine: structural rules, a verdict cache, and one backend
     (the local embedding, or a language model the reader chose)
```

The service worker is deliberately dumb. MV3 terminates it on ~30s idle, so
anything expensive to construct (a loaded model, a warm WebGPU context) cannot
live there. The offscreen document is the only context that is both long-lived
and has full WebGPU/WASM access.

## 3. One stage, not a cascade

This began as a two-stage cascade: a cheap embedding on every post, and a
cross-encoder reranker on the uncertain band. The reranker was the Jev-analogue
and the intellectual centre of the design. It was measured and removed.

```
every post ─▶ embed once ─▶ cosine vs every category prototype
                                  │
                          margin vs generic negatives
                                  │
                        threshold from the sensitivity slider
```

The measurement that settled it, on cardiffnlp/tweet_topic_multi scored through
this build:

| | AUC | cost | package |
|---|---|---|---|
| embedding stage | **0.804** | ~10ms/post, all categories | 34MB |
| gte reranker, q4f16 | 0.791 | 1257ms **per pair** | +138MB |

On the uncertain band the reranker exists to settle, it scored F1 0.456 against
the embedding stage's 0.447 — inside the noise of 478 pairs.

BTZSC ranks rerankers above embeddings in general, and that is still the right
prior. It does not rank them above a prompt-ensembled prototype scored against a
contrastive negative bank, which is what stage 1 actually is. The general result
did not survive contact with this specific pipeline, and the cost of believing
it anyway was 138MB and a second of latency per category per post.

One embedding scores every category at once. That is the property that makes
filtering a live feed affordable: cost is post-side, not post x category.

Category prototypes are embedded **once**, when the user edits their list, and
cached. Browse-time work is post-side only.

### 3a. Which embedding model

Seven small models were scored on a second benchmark: 63 topics a person would
type (broad, narrow, named entity, event, tone, spoiler, non-English), run over
the six-site corpus, with 8,602 posts judged by hand. The judged pools were drawn
from every model's top results, so no model is graded only on posts it surfaced.
`test/bench/qeval.mjs`, scored through the shipped templates and bank.

| model | AUC | F1, one global threshold | size | licence |
|---|---|---|---|---|
| **gte-small (shipped)** | 0.858 | 0.721 | 34MB | MIT |
| bge-small | 0.854 | 0.723 | 34MB | MIT |
| multilingual-e5-small | 0.837 | 0.724 | 118MB | MIT |
| paraphrase-multilingual-MiniLM | 0.830 | 0.709 | 118MB | Apache |
| arctic-embed-m-v2.0 | 0.881 | 0.739 | 311MB | Apache |
| jina-v5-nano, clustering | 0.906 | 0.738 | 247MB | CC BY-NC |

gte-small stays. arctic's gain (+0.023 AUC, most of it on non-English, 0.886
against 0.781) costs an install four to five times larger and three to four times the
latency, and was declined. jina's licence rules it out. The multilingual models
fix Japanese and lose on English. On every model, tone topics ("rage bait",
"ads") sit near chance with a bare topic name.

## 4. The engine

The offscreen document runs every post through three tiers, in
`src/engine/router.ts`:

1. **Rules** (`rules.ts`). A category written as `@handle`, `r/sub`,
   `site:example.com`, `flair:meme`, `"exact phrase"`, `#tag` or `is:ad`
   compiles to a test over the structured post and never reaches a model: the
   reader meant exactly that, and a model can only do worse at it. "ads",
   "reposts" and "engagement bait" get a rule too; ads and bait still go to the
   backend, which catches what the rule cannot. One word that is not a rule
   makes the whole category a topic, so "node.js" stays a topic.
2. **Cache.** Verdicts keyed by the post's content rather than its key, 5000 of
   them, dropped whenever the categories or the backend change. A recycled node
   or a repost is answered at once, and with a paid backend a post scrolled
   past twice is billed once.
3. **One backend**, behind the seam in `engine.ts`:

```ts
interface Engine {
  readonly remote: boolean   // true if posts leave this machine
  load(): Promise<void>
  setCategories(categories: Category[], feedback: Feedback): Promise<void>
  classify(posts: Post[], platform?: string): Promise<ClassifyResult[]>
  status(): { state: EngineState; detail: string }   // detail is for the reader
}
```

| Backend | File | Where posts go | What it reads |
|---|---|---|---|
| Embedding (default) | `classifier.ts` | nowhere | all the post's text, against category prototypes and corrections |
| Language model | `llm.ts` | the server the reader chose | every field the site extracted, and the categories as written |

The language-model backend speaks the OpenAI chat-completions dialect, so one
adapter covers OpenRouter, Ollama (`localhost:11434/v1`), LM Studio
(`localhost:1234/v1`) and llama.cpp's server. What matters in it:

- **Batching.** Up to 12 posts per request, from any tab, gathered over 40ms;
  at most 3 requests in flight.
- **Prefix caching.** The system message holds the rules and comes first. It
  does not change until the categories do, so providers that cache prompt
  prefixes bill it once. Posts follow as JSON, only the fields the site filled
  in, each capped at 700 characters.
- **Bounded output.** The answer is held to a strict JSON schema whose rule ids
  are an enum: a label outside the reader's list cannot be expressed, which is
  the property §1 wanted from Jev. A server that refuses a schema gets
  `json_object`, then plain instructions, and `parseAnswer` tolerates code
  fences and chatter.
- **Scores.** 0-100 per matched rule. The slider sets the cutoff at
  `80 − 0.5 × sensitivity`.
- **OpenRouter.** `provider.data_collection: "deny"` restricts routing to
  providers that neither keep nor train on prompts; reasoning is kept short and
  left out of the reply.
- **Failure.** A post the model skipped, or a failed request, gets no verdict
  and is shown (fail open). The reason is kept in words, such as
  "openrouter.ai did not accept the API key.", for the popup and the options
  page. "Check connection" sends one test post through the same path.

The API key is stored apart from the settings (`llmKey` in
`chrome.storage.local`), because settings are broadcast to every tab. Only the
background reads it, to pass it to the offscreen document, and the options page
never shows it again once saved. Access to the server's host is an optional
permission, requested when the reader picks the server.

Corrections ("Not about …") train the embedding's prototypes. The language model
reads categories as written and ignores them; a reader whose rule misfires
rewords it instead.

### 4a. Why one embedding pass is what makes this affordable

A cross-encoder scores one (query, document) pair per forward pass, so N
categories cost N passes per post. An embedding pays once per post and cosines
against every category prototype at once: adding a tenth category costs a dot
product, not a tenth forward pass.

That asymmetry, not raw accuracy, is why the reranker lost. Measured here it was
1257ms per pair; a reader with five categories on a feed of thirty visible posts
would wait three minutes. The embedding answers all five in about 10ms per post.

This is not an optimisation bolted on afterwards. It is the shape of the
product: the filter list is open-vocabulary and per-user, so per-category cost
is the thing that has to stay near zero.

## 5. Calibration — the actual hard problem

Cosine similarity has no absolute meaning; there is no universal threshold for
"this is diet talk". Four mitigations, the first three carried over from the
image work:

1. **Prompt ensembling.** Expand what the user types into a template ensemble and
   average the normalised embeddings into one prototype. Cheapest large win.
2. **Contrastive negative bank.** Score against the category *and* a fixed bank of
   generic negatives. A relative score is far more stable than an absolute one.
   The bank spans headlines, comments and chat, not only status updates: a bank
   of one shape absorbs a different amount on each site.
3. **A sensitivity slider whose stops are measured, not intuited.** Each knot in
   `MARGIN_KNOTS` is a precision target fitted on half the corpus and reported
   on the other half.
4. **A per-site shift.** Even so, one threshold delivers a different precision
   per site, so each site carries a fitted offset. `PLATFORM_OFFSETS`.

The ensemble, the bank and the aggregation were not intuited either. One probe
pass records every post against every candidate phrasing; because

    cos(post, mean(v)) = sum_j cos(post, v_j) / ||sum_j v_j||

and the denominator comes from the probes' own Gram matrix, any template set,
negative bank or aggregation can then be scored offline. 140 configurations cost
one pass. The winner (ten templates, a 32-phrase bank, mean rather than max over
it) raised the worst platform's held-out F1 from 0.384 to 0.412.

Held out on half of 12962 posts x 19 categories, across all six sites:

| sensitivity | threshold | precision | recall | F1 |
|---|---|---|---|---|
| 0 | 0.089 | 0.916 | 0.118 | 0.209 |
| 25 | 0.059 | 0.753 | 0.437 | 0.553 |
| 50 | 0.047 | 0.601 | 0.556 | 0.577 |
| 75 | 0.039 | 0.464 | 0.634 | 0.536 |
| 100 | 0.030 | 0.314 | 0.729 | 0.439 |

Each row lands on the precision it was fitted for, so the slider generalises
rather than memorising the fitting half.

**Topic lists.** Every other prompt-side idea tried on the 63-topic set was
flat: new templates, a larger or max-pooled bank, z-scoring against background
posts, pseudo-relevance feedback. One thing moved it. A topic typed as a list,
"rage bait, outrage, clickbait, drama", gets one prototype per item and the
category takes their normalised mean. With lists written blind to the judgments:

| | AUC | F1 at s=50 | tone F1 at s=50 |
|---|---|---|---|
| topic name only | 0.858 | 0.729 | 0.339 |
| name plus 4-6 related words | 0.877 | 0.745 | 0.432 |

A mean of several directions sits closer to every post, on-topic or not: the best
single cutoff moves from 0.055 to 0.085. Uncorrected, lists would lose F1 at the
shipped threshold (0.690). `PART_SHIFT` raises the threshold by
0.035 x (1 - 1/items), which holds for two, three and six items.

Lists do not always help. On clear topics, padding costs more than it adds:
"politics" alone scores 0.85 F1 averaged over five slider stops, and
"politics, elections, politicians, government, parliament" scores 0.71. The
options page offers eight one-click presets, each the better of the plain phrase
and three or four candidate lists on that average. Selection was on the same
bench, so the smaller gains may not hold. The large ones are AI (0.84 to 0.93),
self-promotion (0.20 to 0.42), Ukraine war (0.51 to 0.62) and sad news (0.54 to
0.63). Rage bait and doomposting got no preset: the best list reached 0.23 F1.
Requiring a post to also match the capitalised word alone ("Ukraine") raised
"Ukraine war" from 0.47 to 0.65 at s=50 and helped "Marvel movies", but hurt "US election", "UK politics" and "TV show spoilers", because
the short acronyms embed poorly. Net change was zero, so it was not shipped.

**Named people.** "Elon Musk" scores every tech post and "Taylor Swift" every
pop post, so a name's best cutoff sits near 0.09 against 0.05 for a subject. A
topic that reads as a name (several capitalised words, or an acronym like BTS)
gets `NAME_SHIFT` (0.04, faded out below s=25) on its threshold, and any post
that names it outright is hidden: across the nine name topics, a literal mention
was wrong in 5 of 296 cases. F1 at s=50 for entity topics goes from 0.632 to 0.820, and
every slider stop improves. A single capitalised word is not treated as a name
because German capitalises every noun, which cost the German topics when tried.

**Corrections.** "Not about ..." on a hidden post and "Hide posts like this" on
a visible one store the post's text as a negative or positive example. A post's
margin moves by how close it sits to the nearest example (`learn.ts`), and a
near-copy (cosine >= 0.97) takes the reader's verdict outright. On the tweet
benchmark macro F1 rises with each correction: 0.562 at none, 0.602 at twenty.
Moving the threshold instead makes it fall.

Refitted on the 63-topic set (`test/bench/corrections.mjs`), a post starts to
move once its cosine to an example passes 0.8, down from 0.85:

| corrections | 0 | 1 | 3 | 5 | 10 | 20 |
|---|---|---|---|---|---|---|
| F1 at s=50, TAU 0.85 | 0.747 | 0.750 | 0.758 | 0.763 | 0.769 | 0.776 |
| F1 at s=50, TAU 0.8 | 0.747 | 0.751 | 0.769 | 0.778 | 0.791 | 0.798 |
| tone only, TAU 0.8 | 0.341 | 0.353 | 0.409 | 0.429 | 0.462 | 0.489 |

It matches or beats 0.85 at every slider stop; at s=0, ten corrections reach
0.735 against 0.650. Going lower, or raising BETA, lets a single correction
drag whole clusters: at TAU 0.7 and BETA 0.15, F1 after one correction falls
to 0.62.

**What this engine can and cannot do.** Per-category AUC varies by a wide
margin, and this is the single most important fact about the product:

| works | | struggles | |
|---|---|---|---|
| sports | 0.981 | daily life | 0.658 |
| family | 0.960 | art | 0.782 |
| fashion | 0.954 | hobbies | 0.805 |

Concrete, lexically distinctive topics work. Diffuse or residual ones do not.
The options page says so in as many words rather than implying the filter box
accepts anything. Note also that these category names are a dataset taxonomy,
including residual buckets like "other hobbies" that no user would ever type, so
the macro average understates real use.

## 6. Sites

Each site is one folder under `src/sites/`, listed once in
`src/sites/index.ts`. The build reads that list to write the manifest's hosts
and per-site CSS entries; the popup, options page and every test suite read
it too, so nothing else names a site.

```ts
interface Site {
  id: string; label: string; hosts: string[]
  posts(root: ParentNode): Element[]
  text(post: Element): string
  key(post: Element): string | null   // stable across DOM recycling
  target?, companions?, matches?      // layout quirks
  present?(site: Site): Presenter     // native hidden-post UI
  start?(): void                      // page-level listeners
}
```

A site that only implements reading gets the kit's strip, coloured from the
host page. A presenter draws the hidden post the way the site would; its
`style.css` is injected on that site's hosts only. Virtualised feeds recycle
DOM nodes, so verdicts are keyed by post identity, not by element.
`src/sites/README.md` is the contributor guide; Lobsters is the minimal example.

## 7. Hiding UX

Flash-of-unfiltered-content is the failure mode that makes this feel broken.
Hide-first: inject CSS at `document_start` that collapses candidate posts to a
placeholder, then reveal on a "no match" verdict. A matched post degrades to a
collapsed bar with the matched category and a "show anyway" control — never a
silent deletion, because a user who cannot tell the filter fired cannot tell it
is wrong.

A correction is one click from where the error shows. The collapsed bar carries
"Not about <topic>". A post that got through has "Hide posts like this" in the
page's right-click menu, which leaves the page itself untouched.

There are four ways to hide. **Collapse** (the default) and **blur** are drawn
by the site's presenter. **Dim** fades the post in place, and pointing at it brings it back.
**Remove** takes the post out, with nothing left in its place, and keeps it in
the popover's list, where Show brings it back. Remove is for the reader who has
seen enough "Hidden:" rows. It is never the default, because a filter that
fires silently cannot be seen to be wrong.

CleanScroll's control lives in each site's own chrome where the site declares a spot
(`dock`), and each post gets a "filter" link or a hover button (`more`, see
`src/sites/README.md` §3). The popover:

- **Feed modes**, per site: Default (the reader's filters as set), Focus
  (removes ads, reposts and engagement bait, and the reader's filters remove
  instead of collapsing), Calm (removes outrage, breaking news and
  disasters), Spoiler Shield (blurs spoilers, which the reader can name) and
  Pause (nothing filtered on the site for an hour). A mode layers built-in
  categories over the reader's own and may override their action while it is
  on (`src/shared/modes.ts`). The stored filters are never rewritten.
- **A filter with a live preview.** As the reader types, the draft category
  goes through the same Router as a real one (rules first, then the engine) over
  the posts already on the page. The matches are marked on the page and
  counted: "Would hide 5 of the 30 posts here." The preview waits 350 ms for
  the local engine and 800 ms for a language model, because a language model
  is billed per request. A draft that compiles to an exact rule says so ("no
  AI involved").
- **The audit list.** Everything filtered on this page, with Go to, Show and
  "Not about X".

## 8. Open decisions

- Weights stay bundled. With the default engine the extension makes no network
  request of its own, so there is nothing to download at first run. 74MB is
  large for a store listing.
- With a remote language model, verdicts usually arrive after the 1200ms
  hide-first budget, so posts are shown and then collapse. The engine could
  report its own budget, or a remote engine could skip hide-first entirely.
- Whether a user-visible confidence, rather than a hidden threshold, would make
  the bimodal per-category quality legible instead of surprising.
- The X/Twitter site's selectors target the testid markup; the web client now
  served to some accounts has none, so it needs rebuilding against live markup.
