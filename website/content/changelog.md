---
title: "Changelog"
description: "What changed in each version of SaneScroll."
---

## 0.1.0, December 2026

The first public release.

You describe a topic in plain words, and a model running in your browser judges each post by what it means. For exact cases a filter can be a rule instead: `@handle`, `site:domain`, `r/community` or `is:ad`. The model is gte-small, run in an offscreen document, and by default nothing leaves the browser. Ollama, LM Studio or your own OpenRouter key can be used instead.

On X, Reddit, YouTube, Hacker News, Bluesky and Mastodon, filtered posts are drawn in the site’s own style for hidden posts, with the author still in view. Lobsters and any site you turn on get a neutral strip. A filtered post keeps the same size whether it is shown or hidden, so nothing moves when you open one.

Each filter can collapse, blur, dim or remove what it matches. “Not about this” corrects a filter from your own examples. On X, Bluesky and Mastodon, “Filter posts like this” is in each post’s “…” menu. The settings page previews what a new filter would catch on the page you have open.

This release also renames the extension to SaneScroll, with a new logo and a redesigned popup and settings page.
