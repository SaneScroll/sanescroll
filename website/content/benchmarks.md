---
title: "Benchmarks"
kicker: "Benchmarks"
description: "How well each local model tells the posts you want from the ones you don't, and how fast it runs in a real browser."
---

SaneScroll's job is a ranking problem. For each filter, can a model put the posts that match it above the ones that don't? We measure that with **AUC**, where 1.0 is perfect and 0.5 is a coin toss. Every number below comes from our own bake-off, run on the code in this repository.

> **What ships today:** gte-small, 34 MB, quantised to 8 bits. **What's next:** EmbeddingGemma-300m, which beats it on every slice but conditional filters and is fast on WebGPU.

## The test sets

- **Judged feed (qrels):** 89 filters and 7,834 posts labelled by hand. It covers broad and narrow topics, people, events, tone, spoilers and non-English posts.
- **Hard cases:** 496 posts over 26 filters, written to break embedding filters. They include keyword traps (the word is there but the topic isn't), people who share a name, rage bait, conditional filters ("crypto, but not technical posts") and posts in other languages. The set is synthetic, so treat it as a stress test, not a forecast for your feed.

## Accuracy

AUC with no examples given. Higher is better.

| Model | Download | Judged feed | Tone | Non-English | Hard cases | Multilingual |
|---|---|---|---|---|---|---|
| gte-small (ships today) | 34 MB | .856 | .601 | .781 | .711 | .734 |
| **EmbeddingGemma-300m q4** | 197 MB | **.926** | .661 | **.954** | **.856** | **.990** |
| Qwen3-Embedding-0.6B | ~570 MB | .908 | .560 | .959 | .784 | .923 |
| WaterSheep (decision model) | 158 MB | .903 | **.765** | .863 | .797 | .757 |
| Qwen3-0.6B, yes/no | 570 MB | .885 | .715 | .930 | .816 | .894 |
| potion-base-8M (static) | 8M params | .797 | .581 | .735 | .551 | .616 |

Embedding models are weakest on tone, such as rage bait or smugness. A small decision model like WaterSheep does better there, which is why a later version will route only the uncertain posts to one.

## Corrections

When you tell SaneScroll that a post is "Not about this", it moves the filter away from that example (Rocchio feedback). On gte-small, ten corrections raise held-out AUC from **.813 to .896**. On EmbeddingGemma they raise it from .901 to .960, and hard conditional filters jump from .523 to .817.

## Speed in a real browser

Measured in Chrome for Testing on Apple Silicon, with the weights cached on disk. The machine was busy with another job, so treat these times as upper bounds.

| Model | Size | Device | Load | Warm, per post | 15 posts, batched |
|---|---|---|---|---|---|
| gte-small (ships today) | 34 MB | CPU (WASM) | 10.6 s | 33.5 ms | 1,969 ms |
| gte-small | 34 MB | WebGPU | 1.3 s | 173 ms | 2,537 ms |
| **EmbeddingGemma-300m q4** | 197 MB | WebGPU | **1.1 s** | **16.6 ms** | **341 ms** |

Posts are scored as they scroll into view, in batches, away from the page. A filtered post never changes height when you show or hide it, so scoring never moves what you're reading.

## Method

- AUC is computed per filter, then averaged per slice. Filters with fewer than five matching posts are skipped.
- Our gte-small scorer reproduces the repository's own evaluation (.856 against .858).
- The full tables, scripts and raw metrics are in [`test/bench/v2/`]({{< param github >}}/tree/main/test/bench/v2) on GitHub.
