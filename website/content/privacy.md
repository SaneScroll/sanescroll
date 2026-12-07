---
title: "Privacy"
description: "What SaneScroll reads, where it goes, and what it keeps. Last updated December 6, 2026."
---

SaneScroll has no account, no server of its own, no analytics and no ads. Unless you set up something else, every post is judged by a model running inside your browser.

## What the extension reads

SaneScroll runs on X, Reddit, YouTube, Hacker News, Bluesky, Mastodon and Lobsters, and on any other site you turn it on for. There it reads the posts on the page: what each post says, who posted it, and the domain it links to. It doesn’t read forms, messages or passwords.

## Where that goes

By default, nowhere. Posts are scored on your computer by gte-small, an open embedding model that is downloaded once and then runs offline.

You can point SaneScroll at Ollama or LM Studio running on your own computer. Posts are then sent to that program and nowhere else.

You can also add your own OpenRouter key to use a larger hosted model. Post text is then sent to OpenRouter under your key, and its privacy policy applies. This stays off until you add a key, and the toolbar popup shows when it is in use. The key is kept in your browser and is never shown on a page.

## What is kept

Your filters, settings and corrections are kept in the extension’s local storage on this computer and are not synced. Scores for posts you have already seen are held in memory for a short time, so the same post isn’t scored twice.

## Permissions

| Permission | Why |
|---|---|
| Access to the feed sites | To read posts and fold the ones your filters match. |
| Storage | For your filters and settings. |
| Offscreen document | To run the model outside the page you are reading. |
| Context menus | For “Hide posts like this” in the right-click menu. |
| Scripting | To start SaneScroll on a site you have turned it on for. |
| Optional site access | Asked for only when you turn SaneScroll on for another site. |

## This website

sanescroll.com is a static site. It loads no scripts, fonts or trackers from other domains and sets no cookies. If you switch between light and dark, that choice is kept in your browser’s local storage.

## Contact

For questions, [open an issue on GitHub]({{< param github >}}/issues).
