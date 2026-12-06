# CleanScroll

**Local AI feed filter for every site you scroll.**

![CleanScroll hides a post about football on X and keeps who posted it](design/out/hero.png)

A browser extension that hides posts matching topics you type yourself. By
default the model runs in the extension, and nothing about what you read or
what you filter leaves the machine.

Works on Bluesky, Mastodon, Hacker News, Reddit, YouTube comments and X.

## How it works

You write a category in plain words ("crypto hype", "football", "diet talk").
Each category is turned into a prototype vector by averaging ten phrasings of
it, and scored against a fixed bank of bland generic posts. The number that
gets thresholded is the margin between the two, which is far more comparable
across categories than a raw cosine.

One embedding pass per post scores every category you have configured, so
adding a tenth filter costs nothing at browse time. That is the whole reason
this is affordable on a live feed; a cross-encoder would cost one forward pass
per (post, category) pair.

The model is `Xenova/gte-small`, quantised to int8, 34MB. The ONNX runtime is
another 40MB, for a 74MB package.

Some categories need no model: `@handle`, `r/subreddit`, `site:example.com`,
`flair:meme`, `"exact phrase"`, `#hashtag`, `ads` and `reposts` are matched
exactly against the fields each site extracts.

For rules an embedding can't express ("AI news, except research papers", "posts
that just dunk on someone"), the options page can switch the engine to a
language model behind any OpenAI-compatible endpoint: OpenRouter with your own
key, or Ollama or LM Studio on your machine. The page and the popup say which
host receives your posts. See `ARCHITECTURE.md` §4.

## What it actually scores

Measured on 12,962 posts from all six supported sites, labelled by the
community that hosts them: 19 categories from `cardiffnlp/tweet_topic_multi`
(the only human-annotated source here), and subreddits, hashtags, feeds and
searches standing in for a label everywhere else. That is 246,278 post/category
judgements. Every number below was produced by scoring through the shipped q8
build, not a PyTorch proxy. `test/bench` rebuilds all of it.

Model choice, on the `tweet_topic_multi` `test_2021` split (31,901 pairs):

| model | AUC | best F1 | size |
|---|---|---|---|
| gte-small | 0.837 | 0.517 | 34MB |
| all-MiniLM-L6-v2 | 0.818 | 0.478 | 23MB |
| mpnet-base, bge-base | no higher | | 106MB |

The prompt ensemble, the negative bank and the negative aggregation were chosen
by sweeping 140 configurations, each fitted on half the corpus and scored on the
other half, ranked by the worst platform's F1 at one shared threshold -- the
property a single slider needs. The winner lifted the worst platform from F1
0.384 to 0.412 and improved every other platform too.

The sensitivity slider is fitted the same way, on half the corpus, reported on
the other half:

| slider | threshold | precision | recall |
|---|---|---|---|
| 0 | 0.089 | 0.92 | 0.12 |
| 50 | 0.047 | 0.60 | 0.56 |
| 100 | 0.030 | 0.31 | 0.73 |

One threshold cannot mean one precision everywhere: a headline, a status update
and a video comment sit at different distances from the negative bank. Each
site therefore carries a fitted shift, which cuts the precision spread across
sites at mid-slider from 0.36 to 0.13.

Per site, at the best threshold for that site:

| site | AUC | best F1 |
|---|---|---|
| hacker news | 0.952 | 0.765 |
| reddit | 0.948 | 0.668 |
| mastodon | 0.939 | 0.623 |
| twitter | 0.850 | 0.594 |
| bluesky | 0.856 | 0.513 |
| youtube | 0.756 | 0.417 |

Quality per category varies, and this is the most important thing to know before
using it. Concrete topics work: sports 0.981 AUC, family 0.960, music 0.943.
Diffuse ones do not: dailylife 0.658, art 0.782. Negations and comparisons do
not work at all. The options page says so.

A category can also be a comma-separated list of related words: "rage bait,
outrage, clickbait, drama". Each item gets its own prototype and the category
uses their average, with the threshold raised slightly to match. On a 63-topic
benchmark hand-judged over 8,602 posts (`test/bench/qeval.mjs`), lists of 4-6
related words written without seeing the judgments raised mean AUC from 0.858
to 0.877 and F1 at the default slider from 0.729 to 0.745. Tone topics like
rage bait gain the most, 0.339 to 0.432 F1, though they remain the weakest kind.
Hidden posts are labelled with the first item. Lists hurt clear topics
("politics" alone beats a padded list), so the options page has eight quick-add
presets, each either a list or the plain phrase, whichever scored higher.

Named people and brands ("Elon Musk", "BTS", "Star Wars") get a stricter
threshold, since the embedding alone flags every post from their field, and a
post that names them is always hidden. F1 at the default slider for these goes
from 0.632 to 0.820.

Posts in other languages work best against topics typed in English. German,
French, Spanish, Portuguese and Italian posts score about the same against a
native or an English topic (mean AUC 0.91 native, 0.90 English). Japanese posts do not:
"野球" scores 0.30 AUC and "baseball" 0.93, so the options page asks for an English
topic whenever one contains Chinese, Japanese or Korean characters.

There is no second stage. An earlier build put a cross-encoder reranker behind
the embedder; on a stratified 400-pair sample it scored AUC 0.791 against the
single stage's 0.804, at 1257ms per pair and 138MB. It was removed.

## Build

    npm install
    node build.mjs        # -> dist/, load unpacked
    npm test              # typecheck, unit, end-to-end
    node test/visual/shoot.mjs   # screenshots of each site's hidden post

The end-to-end suite drives a real Chrome with the extension loaded against a
synthetic feed for every site, and asserts on the scores the engine returns
rather than on the DOM alone.

Adding a site is one folder under `src/sites/`; see `src/sites/README.md`.

`node build.mjs --bench` adds a benchmark page that exposes the engine to
`test/bench`. It must never be in a shipped build; a unit test pins the
package contents.

See `ARCHITECTURE.md` for the design and the measurements behind it.
