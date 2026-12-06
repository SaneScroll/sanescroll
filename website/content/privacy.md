---
title: "Privacy"
kicker: "Privacy policy"
description: "SaneScroll is built so that what you scroll never has to leave your device. Here is exactly what it touches, and where it goes."
---

**Last updated:** December 6, 2026

## The short version

SaneScroll has no account, no servers of its own, no analytics and no ads. By default, every decision about a post is made by a model running inside your browser.

## What the extension reads

On the sites it supports (X, Reddit, YouTube, Hacker News, Bluesky, Mastodon and Lobsters), and on any other site you turn it on for, SaneScroll reads the text of posts on the page: what a post says, who posted it, and the domain it links to. It doesn't read forms, messages or passwords, and it doesn't run on other sites.

## Where that goes

- **By default, nowhere.** Posts are scored on your device by gte-small, an open embedding model. The model is downloaded once, then runs offline.
- **A local server, if you choose.** You can point SaneScroll at Ollama or LM Studio on your own machine. Posts then go to that server and nowhere else.
- **A cloud model, if you choose.** You can add your own OpenRouter API key to use a larger model. Post text is then sent to OpenRouter under your key and its privacy policy. This is off until you turn it on, and the toolbar popup shows when it's active. Your key is stored in your browser and never shown on any page.

## What is stored

Your filters, settings and corrections are kept in your browser's local extension storage, on this device only. They are not synced. SaneScroll keeps short-lived caches of post scores in memory, so it doesn't score the same post twice.

## Permissions

- **Site access** for the supported feed sites, to read and fold posts.
- **Storage**, for your filters and settings.
- **Offscreen document**, to run the model away from the page.
- **Context menus**, for the right-click "Hide posts like this" entry.
- **Scripting**, to start SaneScroll on a site you've turned it on for.
- **Optional site access**, requested only when you turn SaneScroll on for another site.

## This website

sanescroll.com is a static site. It loads no third-party scripts, fonts or trackers, and sets no cookies. Your theme choice is kept in your browser's local storage.

## Contact

Questions or concerns: open an issue on [GitHub]({{< param github >}}/issues).
