---
title: "Benchmarks"
description: "How well each local model tells the posts you want from the ones you don't, and how fast it runs in a real browser."
---

For each filter, SaneScroll has to put the posts that match it above the ones that don't. That makes it a ranking problem, and the score used here is AUC: the chance that, given one matching post and one that isn't, the model ranks the match higher. 1.0 is perfect and 0.5 is a coin toss. Every number on this page comes from code in the repository.

The extension ships with gte-small, a 34 MB model quantised to 8 bits. EmbeddingGemma-300m is being tested for a later version. It scores higher on every slice except conditional filters, and it is fast on WebGPU.

## The test sets

The judged feed has 89 filters and 7,834 posts labelled by hand. It covers broad and narrow topics, named people, events, tone, spoilers and posts in other languages.

The hard cases are 496 posts over 26 filters, written to trip up embedding filters: posts that use a word without being about it, people who share a name, rage bait, conditional filters like “crypto, but not technical posts”, and posts in other languages. The set is synthetic, so read it as a stress test rather than a forecast for your own feed.

## Accuracy

AUC with no examples given. Higher is better.

| Model | Download | Judged feed | Tone | Non-English | Hard cases | Multilingual |
|---|---|---|---|---|---|---|
| gte-small (ships today) | 34 MB | .856 | .601 | .781 | .711 | .734 |
| EmbeddingGemma-300m q4 | 197 MB | .926 | .661 | .954 | .856 | .990 |
| Qwen3-Embedding-0.6B | ~570 MB | .908 | .560 | .959 | .784 | .923 |
| WaterSheep (decision model) | 158 MB | .903 | .765 | .863 | .797 | .757 |
| Qwen3-0.6B, yes/no | 570 MB | .885 | .715 | .930 | .816 | .894 |
| potion-base-8M (static) | 8M params | .797 | .581 | .735 | .551 | .616 |

Embedding models do worst on tone, on filters like rage bait or smugness. A small decision model such as WaterSheep does better there, so a later version will send only the posts the embedding model is unsure about to one.

## Corrections

When you mark a post “Not about this”, SaneScroll moves the filter away from that example, a method called Rocchio feedback. On gte-small, ten corrections raise AUC on posts they didn’t include from .813 to .896. On EmbeddingGemma they raise it from .901 to .960, and the hard conditional filters go from .523 to .817.

## Speed in a real browser

Measured in Chrome for Testing on Apple Silicon, with the weights already on disk. The machine was running another job at the time, so these are upper bounds.

| Model | Size | Device | Load | Warm, per post | 15 posts, batched |
|---|---|---|---|---|---|
| gte-small (ships today) | 34 MB | CPU (WASM) | 10.6 s | 33.5 ms | 1,969 ms |
| gte-small | 34 MB | WebGPU | 1.3 s | 173 ms | 2,537 ms |
| EmbeddingGemma-300m q4 | 197 MB | WebGPU | 1.1 s | 16.6 ms | 341 ms |

Posts are scored in batches as they scroll into view, off the page’s main thread. A filtered post keeps the same height whether it is shown or hidden, so nothing you are reading moves when a score comes in.

## Method

AUC is computed for each filter and then averaged over each slice. Filters with fewer than five matching posts are left out. The gte-small scorer used here reproduces the repository’s own evaluation, .856 against .858.

The full tables, scripts and raw metrics are in [`test/bench/v2/`]({{< param github >}}/tree/main/test/bench/v2) on GitHub.
