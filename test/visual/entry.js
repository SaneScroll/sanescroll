"use strict";
(() => {
  // src/content/theme.ts
  var TRANSPARENT = /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/;
  function nearestBackground(el) {
    let node = el;
    while (node) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && !TRANSPARENT.test(bg.replace(/\s/g, ""))) return bg;
      node = node.parentElement;
    }
    return "Canvas";
  }
  function nearestRadius(el) {
    let node = el;
    for (let i = 0; node && i < 4; i++) {
      const r = getComputedStyle(node).borderTopLeftRadius;
      if (r && r !== "0px") return r;
      node = node.parentElement;
    }
    return "0px";
  }
  function hostTheme(post) {
    const s = getComputedStyle(post);
    return {
      fg: s.color || "CanvasText",
      bg: nearestBackground(post),
      line: `color-mix(in srgb, ${s.color || "CanvasText"} 16%, transparent)`,
      font: s.fontFamily || "system-ui, sans-serif",
      radius: nearestRadius(post),
      size: clamp(parseFloat(s.fontSize))
    };
  }
  function clamp(px) {
    return `${Math.min(15, Math.max(12, Number.isFinite(px) ? px : 14))}px`;
  }
  function applyTheme(el, t) {
    el.style.setProperty("--sift-fg", t.fg);
    el.style.setProperty("--sift-bg", t.bg);
    el.style.setProperty("--sift-line", t.line);
    el.style.setProperty("--sift-font", t.font);
    el.style.setProperty("--sift-radius", t.radius);
    el.style.setProperty("--sift-size", t.size);
  }

  // src/content/present.ts
  var STRIP = "sift-strip";
  var EYE = "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z";
  function icon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "sift-strip__icon");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", EYE);
    const slash = document.createElementNS("http://www.w3.org/2000/svg", "path");
    slash.setAttribute("d", "M3 3l18 18");
    for (const el of [p, slash]) {
      el.setAttribute("fill", "none");
      el.setAttribute("stroke", "currentColor");
      el.setAttribute("stroke-width", "1.8");
      el.setAttribute("stroke-linecap", "round");
      svg.append(el);
    }
    return svg;
  }
  function strip(label, onShow) {
    const el = document.createElement("div");
    el.className = STRIP;
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", `Post hidden because it matched ${label}`);
    const text = document.createElement("span");
    text.className = "sift-strip__text";
    text.append("Hidden \xB7 ");
    const cat = document.createElement("span");
    cat.className = "sift-strip__cat";
    cat.textContent = label;
    text.append(cat);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sift-strip__btn";
    btn.textContent = "Show";
    for (const ev of ["click", "mousedown", "pointerdown", "touchstart"]) {
      btn.addEventListener(ev, (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (ev === "click") onShow();
      });
    }
    el.append(icon(), text, btn);
    return el;
  }
  function hosted(target, el) {
    if (target.tagName !== "TR") return el;
    const td = document.createElement("td");
    td.colSpan = 99;
    td.className = "sift-strip__cell";
    td.append(el);
    return td;
  }
  function present(target, label, action, onShow) {
    if (target.querySelector(`.${STRIP}`)) return;
    if (target.tagName === "TR") action = "collapse";
    const el = strip(label, onShow);
    applyTheme(el, hostTheme(target));
    target.classList.add(action === "blur" ? "sift-veiled" : "sift-collapsed");
    if (action === "blur") {
      el.classList.add("sift-strip--veil");
      if (getComputedStyle(target).position === "static") {
        target.classList.add("sift-anchor");
      }
    }
    target.prepend(hosted(target, el));
  }
  function clear(target) {
    target.classList.remove("sift-collapsed", "sift-veiled", "sift-anchor");
    const el = target.querySelector(`.${STRIP}`);
    const cell = el?.closest(".sift-strip__cell");
    (cell ?? el)?.remove();
  }

  // src/adapters/util.ts
  function visibleText(node, selectors) {
    const parts = [];
    for (const sel of selectors) {
      for (const el of node.querySelectorAll(sel)) {
        if (isHidden(el)) continue;
        const t = el.textContent ?? "";
        if (t.trim()) parts.push(t.trim());
      }
    }
    if (!parts.length && !isHidden(node)) {
      const t = node.textContent ?? "";
      if (t.trim()) parts.push(t.trim());
    }
    return normalise(parts.join("\n"));
  }
  function isHidden(el) {
    const view = el.ownerDocument.defaultView;
    if (!view) return false;
    if (el.closest(OURS)) return false;
    const s = view.getComputedStyle(el);
    return s.display === "none" || s.visibility === "hidden" || s.opacity === "0";
  }
  var OURS = "[data-sift-pending], .sift-collapsed, .sift-veiled, .sift-gone";
  function normalise(s) {
    return s.replace(/\s+/g, " ").trim().slice(0, 1e3);
  }
  function hrefKey(node, re) {
    for (const a of node.querySelectorAll("a[href]")) {
      const href = a.getAttribute("href") ?? "";
      const m = re.exec(href);
      if (m) return m[0];
    }
    return null;
  }

  // src/adapters/bluesky.ts
  var bluesky = {
    id: "bluesky",
    label: "Bluesky",
    hosts: ["https://bsky.app/*"],
    matches: (url) => url.hostname === "bsky.app",
    postNodes: (root) => [...root.querySelectorAll('[data-testid^="feedItem-"]')],
    extractText: (node) => visibleText(node, ['[data-testid="postText"]']),
    key: (node) => hrefKey(node, /\/profile\/[^/]+\/post\/[A-Za-z0-9]+/)
  };

  // src/adapters/mastodon.ts
  var mastodon = {
    id: "mastodon",
    label: "Mastodon",
    hosts: ["https://mastodon.social/*"],
    matches: (url) => url.hostname === "mastodon.social" || /^mastodon\./.test(url.hostname),
    postNodes: (root) => [...root.querySelectorAll("article[data-id]")],
    extractText: (node) => visibleText(node, [".status__content__text", ".status__content"]),
    key: (node) => node.getAttribute("data-id")
  };

  // src/adapters/hackernews.ts
  var hackernews = {
    id: "hackernews",
    label: "Hacker News",
    hosts: ["https://news.ycombinator.com/*"],
    matches: (url) => url.hostname === "news.ycombinator.com",
    postNodes: (root) => [...root.querySelectorAll("tr.athing")],
    extractText: (node) => visibleText(node, [".titleline"]),
    key: (node) => node.getAttribute("id"),
    /** A story occupies three rows: the title row, the subtext row under it and
     *  a spacer. Leaving the spacer behind leaves a gap where the story was. */
    companions: (node) => {
      const out = [];
      for (let el = node.nextElementSibling; el; el = el.nextElementSibling) {
        if (el.tagName !== "TR" || el.classList.contains("athing")) break;
        out.push(el);
      }
      return out;
    }
  };

  // src/adapters/twitter.ts
  var twitter = {
    id: "twitter",
    label: "X (Twitter)",
    hosts: ["https://x.com/*", "https://twitter.com/*"],
    matches: (url) => url.hostname === "x.com" || url.hostname === "twitter.com",
    postNodes: (root) => [...root.querySelectorAll('article[data-testid="tweet"]')],
    extractText: (node) => visibleText(node, ['[data-testid="tweetText"]']),
    key: (node) => hrefKey(node, /\/[^/]+\/status\/\d+/),
    /** The cell is absolutely positioned and its height feeds X's own
     *  ResizeObserver, which then recomputes every later cell's translateY.
     *  Collapsing the cell itself leaves that pass with nothing to react to. */
    target: (node) => node.closest('[data-testid="cellInnerDiv"]')?.firstElementChild ?? node
  };

  // src/adapters/reddit.ts
  var reddit = {
    id: "reddit",
    label: "Reddit",
    hosts: ["https://www.reddit.com/*"],
    matches: (url) => /(^|\.)reddit\.com$/.test(url.hostname),
    postNodes: (root) => {
      const modern = [...root.querySelectorAll("shreddit-post")];
      return modern.length ? modern : [...root.querySelectorAll('[data-testid="post-container"]')];
    },
    extractText: (node) => {
      const title = node.getAttribute("post-title");
      const body = visibleText(node, ['[slot="text-body"]', '[data-post-click-location="text-body"]']);
      return [title, body].filter(Boolean).join(" ").trim() || visibleText(node, ["h3"]);
    },
    key: (node) => node.getAttribute("id") ?? node.getAttribute("data-fullname"),
    /** `shreddit-post` carries margins that collapse out through the margin-less
     *  article, so hiding it alone leaves the gap behind. The article also holds
     *  the recommendation siblings that belong to this post. */
    target: (node) => node.closest("article") ?? node
  };

  // src/adapters/youtube.ts
  var youtube = {
    id: "youtube",
    label: "YouTube comments",
    hosts: ["https://www.youtube.com/*"],
    matches: (url) => /(^|\.)youtube\.com$/.test(url.hostname),
    postNodes: (root) => [...root.querySelectorAll("ytd-comment-thread-renderer")],
    extractText: (node) => visibleText(node, ["#content-text"]),
    key: (node) => {
      const a = node.querySelector('a.yt-simple-endpoint[href*="lc="]');
      const href = a?.getAttribute("href") ?? "";
      const m = /lc=([^&]+)/.exec(href);
      return m?.[1] ?? null;
    }
  };

  // src/adapters/index.ts
  var ADAPTERS = [bluesky, mastodon, hackernews, twitter, reddit, youtube];
  function adapterFor(url) {
    return ADAPTERS.find((a) => a.matches(url)) ?? null;
  }

  // test/visual/entry.ts
  window.siftDemo = (host, label, action) => {
    const a = adapterFor(new URL(`https://${host}/`));
    for (const node of document.querySelectorAll("[data-sift-demo]")) {
      for (const el of a?.companions?.(node) ?? []) el.classList.add("sift-gone");
      present(a?.target?.(node) ?? node, label, action, () => {
        for (const el of a?.companions?.(node) ?? []) el.classList.remove("sift-gone");
        clear(a?.target?.(node) ?? node);
      });
    }
  };
})();
