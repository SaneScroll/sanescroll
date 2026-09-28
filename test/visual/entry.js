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

  // src/content/presenters/dom.ts
  var TOGGLE_ATTR = "data-sift-toggle";
  function ownClicks(el, onClick, mark = TOGGLE_ATTR) {
    el.setAttribute(mark, "");
    for (const ev of ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "touchstart"]) {
      el.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === "click") {
          e.preventDefault();
          onClick();
        }
      });
    }
    el.addEventListener("keydown", (e) => {
      if (el.tagName === "BUTTON" || e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
  }
  var WRONG_ATTR = "data-sift-wrong";
  function wrongButton(cls, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    ownClicks(b, onClick, WRONG_ATTR);
    return b;
  }
  function syncWrong(el, label, open) {
    if (!el) return;
    setText(el, `Not about ${label}`);
    el.hidden = !open;
  }
  var SVG = "http://www.w3.org/2000/svg";
  function icon(d, cls, size = 20) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("class", cls);
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill-rule", "evenodd");
    p.setAttribute("clip-rule", "evenodd");
    svg.append(p);
    return svg;
  }
  var EYE_SLASH = "M2.293 2.293a1 1 0 0 1 1.414 0L7.335 5.92l.03.03 3.22 3.222 4.243 4.242 3.22 3.22.03.03 3.63 3.629a1 1 0 0 1-1.415 1.414l-3.09-3.09c-2.65 1.478-5.625 1.778-8.421.869-3.039-.987-5.779-3.37-7.67-7.027a1 1 0 0 1 0-.918c1.086-2.1 2.452-3.78 3.996-5.019L2.293 3.707a1 1 0 0 1 0-1.414Zm4.24 5.654 2.021 2.021a4 4 0 0 0 5.478 5.478l1.688 1.688c-2.042.982-4.246 1.124-6.32.45-2.34-.76-4.594-2.586-6.265-5.584.97-1.739 2.135-3.083 3.398-4.053Zm3.535 3.535 2.45 2.45a2 2 0 0 1-2.45-2.45Zm.81-5.405c3.573-.49 7.45 1.369 9.987 5.923a14.797 14.797 0 0 1-1.347 2.02 1 1 0 1 0 1.564 1.247 17.078 17.078 0 0 0 1.806-2.808 1 1 0 0 0 0-.918c-2.833-5.479-7.584-8.088-12.281-7.446a1 1 0 0 0 .271 1.982Z";
  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  // src/content/presenters/generic.ts
  var STRIP = "sift-strip";
  function build() {
    const el = document.createElement("div");
    el.className = STRIP;
    el.setAttribute("role", "group");
    const text = document.createElement("span");
    text.className = "sift-strip__text";
    text.append("Hidden: ");
    const cat = document.createElement("span");
    cat.className = "sift-strip__cat";
    text.append(cat);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sift-strip__btn";
    el.append(icon(EYE_SLASH, "sift-strip__icon"), text, btn);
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
  function generic(adapter) {
    const targetOf2 = (node) => adapter.target?.(node) ?? node;
    const handlers5 = /* @__PURE__ */ new WeakMap();
    return {
      render(node, h, on) {
        const target = targetOf2(node);
        const action = target.tagName === "TR" ? "collapse" : h.action;
        let el = target.querySelector(`.${STRIP}`);
        if (!el) {
          el = build();
          const strip = el;
          el.querySelector(".sift-strip__btn").before(wrongButton("sift-strip__btn sift-strip__wrong", () => handlers5.get(strip)?.wrong()));
          applyTheme(el, hostTheme(target));
          target.prepend(hosted(target, el));
        }
        handlers5.set(el, on);
        const btn = el.querySelector(".sift-strip__btn:not(.sift-strip__wrong)");
        if (!btn.dataset.wired) {
          btn.dataset.wired = "1";
          const strip = el;
          ownClicks(btn, () => handlers5.get(strip)?.toggle());
        }
        setText(el.querySelector(".sift-strip__cat"), h.label);
        setText(btn, h.revealed ? "Hide" : "Show");
        syncWrong(el.querySelector(".sift-strip__wrong"), h.label, h.revealed);
        btn.setAttribute("aria-expanded", String(h.revealed));
        el.setAttribute("aria-label", `Hidden by Sift: ${h.label}`);
        const veiled = !h.revealed && action === "blur";
        el.classList.toggle("sift-strip--veil", veiled);
        el.classList.toggle("sift-strip--open", h.revealed);
        target.classList.toggle("sift-collapsed", !h.revealed && action === "collapse");
        target.classList.toggle("sift-veiled", veiled);
        if (veiled && getComputedStyle(target).position === "static") target.classList.add("sift-anchor");
        if (h.revealed && !target.classList.contains("sift-wraps")) {
          const cs = getComputedStyle(target);
          if (cs.display.endsWith("flex") && cs.flexDirection.startsWith("row")) target.classList.add("sift-wraps");
        }
        for (const c of adapter.companions?.(node) ?? []) c.classList.toggle("sift-gone", !h.revealed);
      },
      clear(node) {
        const target = targetOf2(node);
        target.classList.remove("sift-collapsed", "sift-veiled", "sift-anchor", "sift-wraps");
        const el = target.querySelector(`.${STRIP}`);
        (el?.closest(".sift-strip__cell") ?? el)?.remove();
        for (const c of adapter.companions?.(node) ?? []) c.classList.remove("sift-gone");
      }
    };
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
  var OURS = "[data-sift-pending], .sift-collapsed, .sift-veiled, .sift-gone, .sift-bsky-hid, .sift-bsky-blur, .sift-masto-hid, .sift-masto-blur, .sift-x-hid, .sift-x-blur, .sift-rd-hid, .sift-rd-blur, .sift-yt-hid, .sift-yt-blur";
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

  // src/content/presenters/bluesky.ts
  var ROW = "sift-bsky";
  var fallback = generic(bluesky);
  var handlers = /* @__PURE__ */ new WeakMap();
  function build2() {
    const row = document.createElement("div");
    row.className = ROW;
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    const label = document.createElement("span");
    label.className = "sift-bsky__label";
    const toggle = document.createElement("span");
    toggle.className = "sift-bsky__toggle";
    row.append(icon(EYE_SLASH, "sift-bsky__icon"), label, toggle);
    ownClicks(row, () => handlers.get(row)?.toggle());
    return row;
  }
  var blueskyPresenter = {
    render(node, h, on) {
      const region = node.querySelector('[data-testid="contentHider-post"]');
      if (!region) return fallback.render(node, h, on);
      let row = region.querySelector(`:scope > .${ROW}`);
      if (!row) {
        row = build2();
        region.prepend(row);
      }
      handlers.set(row, on);
      let wrong = region.querySelector(":scope > .sift-bsky__wrong");
      if (!wrong) {
        const r = row;
        wrong = wrongButton("sift-bsky__wrong", () => handlers.get(r)?.wrong());
        row.after(wrong);
      }
      syncWrong(wrong, h.label, h.revealed);
      setText(row.querySelector(".sift-bsky__label"), `Hidden: ${h.label}`);
      setText(row.querySelector(".sift-bsky__toggle"), h.revealed ? "Hide" : "Show");
      row.setAttribute("aria-expanded", String(h.revealed));
      row.setAttribute("aria-label", `${h.revealed ? "Hide" : "Show"} post hidden by Sift: ${h.label}`);
      region.classList.toggle("sift-bsky-hid", !h.revealed && h.action === "collapse");
      region.classList.toggle("sift-bsky-blur", !h.revealed && h.action === "blur");
    },
    clear(node) {
      const region = node.querySelector('[data-testid="contentHider-post"]');
      if (!region) return fallback.clear(node);
      region.querySelector(`:scope > .${ROW}`)?.remove();
      region.querySelector(":scope > .sift-bsky__wrong")?.remove();
      region.classList.remove("sift-bsky-hid", "sift-bsky-blur");
    }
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

  // src/content/presenters/mastodon.ts
  var BANNER = "sift-masto";
  var fallback2 = generic(mastodon);
  var handlers2 = /* @__PURE__ */ new WeakMap();
  function build3() {
    const box = document.createElement("div");
    box.className = `content-warning content-warning--filter ${BANNER}`;
    const p = document.createElement("p");
    p.append("Hidden by Sift: \u201C");
    const name = document.createElement("span");
    name.className = "filter-name";
    p.append(name, "\u201D");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-button";
    box.append(p, btn, wrongButton("link-button sift-masto__wrong", () => handlers2.get(box)?.wrong()));
    ownClicks(box, () => handlers2.get(box)?.toggle());
    return box;
  }
  var mastodonPresenter = {
    render(node, h, on) {
      const status = node.querySelector(".status");
      const info = status?.querySelector(":scope > .status__info");
      if (!status || !info) {
        if (node.querySelector(".status__wrapper")) return;
        return fallback2.render(node, h, on);
      }
      fallback2.clear(node);
      let box = status.querySelector(`:scope > .${BANNER}`);
      if (!box) {
        box = build3();
        info.after(box);
      }
      handlers2.set(box, on);
      setText(box.querySelector(".filter-name"), h.label);
      const btn = box.querySelector("button:not(.sift-masto__wrong)");
      setText(btn, h.revealed ? "Hide post" : "Show anyway");
      btn.setAttribute("aria-expanded", String(h.revealed));
      syncWrong(box.querySelector(".sift-masto__wrong"), h.label, h.revealed);
      status.classList.toggle("sift-masto-hid", !h.revealed && h.action === "collapse");
      status.classList.toggle("sift-masto-blur", !h.revealed && h.action === "blur");
    },
    clear(node) {
      const status = node.querySelector(".status");
      if (!status) return fallback2.clear(node);
      status.querySelector(`:scope > .${BANNER}`)?.remove();
      status.classList.remove("sift-masto-hid", "sift-masto-blur");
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

  // src/content/presenters/twitter.ts
  var BOX = "sift-x";
  var handlers3 = /* @__PURE__ */ new WeakMap();
  var targetOf = (node) => twitter.target?.(node) ?? node;
  function build4() {
    const box = document.createElement("div");
    box.className = BOX;
    const card = document.createElement("div");
    card.className = "sift-x__card";
    const label = document.createElement("span");
    label.className = "sift-x__label";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sift-x__btn";
    card.append(label, wrongButton("sift-x__btn sift-x__wrong", () => handlers3.get(box)?.wrong()), btn);
    box.append(card);
    ownClicks(btn, () => handlers3.get(box)?.toggle());
    return box;
  }
  var twitterPresenter = {
    render(node, h, on) {
      const target = targetOf(node);
      let box = target.querySelector(`:scope > .${BOX}`);
      if (!box) {
        box = build4();
        target.prepend(box);
      }
      handlers3.set(box, on);
      setText(box.querySelector(".sift-x__label"), `This post is hidden by Sift: ${h.label}`);
      const btn = box.querySelector("button:not(.sift-x__wrong)");
      setText(btn, h.revealed ? "Hide" : "Show");
      btn.setAttribute("aria-expanded", String(h.revealed));
      syncWrong(box.querySelector(".sift-x__wrong"), h.label, h.revealed);
      box.classList.toggle("sift-x--open", h.revealed);
      target.classList.toggle("sift-x-hid", !h.revealed && h.action === "collapse");
      target.classList.toggle("sift-x-blur", !h.revealed && h.action === "blur");
    },
    clear(node) {
      const target = targetOf(node);
      target.querySelector(`:scope > .${BOX}`)?.remove();
      target.classList.remove("sift-x-hid", "sift-x-blur");
    }
  };

  // src/adapters/reddit.ts
  var reddit = {
    id: "reddit",
    label: "Reddit",
    hosts: ["https://www.reddit.com/*", "https://old.reddit.com/*"],
    matches: (url) => /(^|\.)reddit\.com$/.test(url.hostname),
    postNodes: (root) => {
      for (const sel of ["shreddit-post", '[data-testid="post-container"]', ".thing[data-fullname]"]) {
        const found = [...root.querySelectorAll(sel)];
        if (found.length) return found;
      }
      return [];
    },
    extractText: (node) => {
      const title = node.getAttribute("post-title");
      const body = visibleText(node, ['[slot="text-body"]', '[data-post-click-location="text-body"]', ":scope > .entry .usertext-body"]);
      const text = [title, body].filter(Boolean).join(" ").trim();
      return text || visibleText(node, ["h3", "a.title"]);
    },
    key: (node) => node.getAttribute("id") ?? node.getAttribute("data-fullname"),
    /** `shreddit-post` carries margins that collapse out through the margin-less
     *  article, so hiding it alone leaves the gap behind. The article also holds
     *  the recommendation siblings that belong to this post. */
    target: (node) => node.classList.contains("thing") ? node : node.closest("article") ?? node
  };

  // src/content/presenters/reddit.ts
  var fallback3 = generic(reddit);
  var toggles = /* @__PURE__ */ new WeakMap();
  var wrongs = /* @__PURE__ */ new WeakMap();
  window.addEventListener(
    "click",
    (e) => {
      const thing = e.target?.closest?.("a.expand")?.closest(".thing.sift-old-coll");
      if (!thing) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      toggles.get(thing)?.();
    },
    true
  );
  function button(cls, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    ownClicks(b, onClick);
    return b;
  }
  function shreddit(post, h, on) {
    const box = post.closest("article");
    const host = box ?? post;
    const prev = post.previousElementSibling;
    let card = box ? box.querySelector(":scope > .sift-rd") : prev?.classList.contains("sift-rd") ? prev : null;
    if (!card) {
      card = document.createElement("div");
      card.className = "sift-rd";
      card.setAttribute("role", "group");
      const text = document.createElement("p");
      text.className = "sift-rd__text";
      const lead = document.createElement("span");
      lead.className = "sift-rd__lead";
      const cat = document.createElement("span");
      cat.className = "sift-rd__cat";
      text.append(lead, cat);
      const c = card;
      card.append(text, wrongButton("sift-rd__btn sift-rd__wrong", () => wrongs.get(c)?.()), button("sift-rd__btn", () => toggles.get(c)?.()));
      if (box) box.prepend(card);
      else post.before(card);
    }
    toggles.set(card, on.toggle);
    wrongs.set(card, on.wrong);
    const veil = !h.revealed && h.action === "blur" && !!box;
    setText(card.querySelector(".sift-rd__lead"), h.revealed ? "Filtered \xB7 " : "Post hidden \xB7 ");
    setText(card.querySelector(".sift-rd__cat"), h.label);
    const btn = card.querySelector("button:not(.sift-rd__wrong)");
    setText(btn, h.revealed ? "Hide" : veil ? `View ${h.label} post` : "Show");
    btn.setAttribute("aria-expanded", String(h.revealed));
    syncWrong(card.querySelector(".sift-rd__wrong"), h.label, h.revealed);
    card.setAttribute("aria-label", `Hidden by Sift: ${h.label}`);
    card.classList.toggle("sift-rd--open", h.revealed);
    card.classList.toggle("sift-rd--veil", veil);
    host.classList.toggle("sift-rd-hid", !h.revealed && !veil);
    host.classList.toggle("sift-rd-blur", veil);
  }
  function oldPost(thing, h, on) {
    toggles.set(thing, on.toggle);
    wrongs.set(thing, on.wrong);
    let ph = thing.previousElementSibling;
    if (!ph?.classList.contains("sift-placeholder")) {
      ph = document.createElement("div");
      ph.className = "hidden-post-placeholder sift-placeholder";
      const text = document.createElement("div");
      text.className = "text";
      const a = document.createElement("a");
      a.href = "#";
      a.textContent = "show";
      ownClicks(a, () => toggles.get(thing)?.());
      ph.append(text, a);
      thing.before(ph);
    }
    setText(ph.querySelector(".text"), `Post hidden \xB7 ${h.label}`);
    ph.classList.toggle("sift-gone", h.revealed);
    thing.classList.toggle("sift-gone", !h.revealed);
    const buttons = thing.querySelector(":scope > .entry .buttons");
    let li = buttons?.querySelector(":scope > .sift-btn");
    if (buttons && !li) {
      li = document.createElement("li");
      li.className = "sift-btn";
      const a = document.createElement("a");
      a.href = "#";
      a.textContent = "re-hide";
      ownClicks(a, () => toggles.get(thing)?.());
      li.append(a);
      buttons.append(li);
    }
    li?.setAttribute("title", `Sift: ${h.label}`);
    li?.classList.toggle("sift-gone", !h.revealed);
    let no = buttons?.querySelector(":scope > .sift-btn-wrong");
    if (buttons && !no) {
      no = document.createElement("li");
      no.className = "sift-btn-wrong";
      const a = document.createElement("a");
      a.href = "#";
      ownClicks(a, () => wrongs.get(thing)?.(), WRONG_ATTR);
      no.append(a);
      buttons.append(no);
    }
    if (no) setText(no.firstElementChild, `not about ${h.label}`);
    no?.classList.toggle("sift-gone", !h.revealed);
  }
  function oldComment(thing, h, on) {
    toggles.set(thing, on.toggle);
    const tagline = thing.querySelector(":scope > .entry .tagline");
    let reason = tagline?.querySelector(":scope > .sift-reason");
    if (tagline && !reason) {
      reason = document.createElement("span");
      reason.className = "sift-reason";
      tagline.append(reason);
    }
    if (reason) setText(reason, h.revealed ? "" : `hidden: ${h.label}`);
    if (thing.dataset.siftState === void 0 && thing.classList.contains("collapsed")) thing.dataset.siftState = "native";
    if (thing.dataset.siftState === "native") return;
    const want = h.revealed ? "shown" : "hid";
    if (thing.dataset.siftState === want) return;
    thing.dataset.siftState = want;
    const hidden = want === "hid";
    thing.classList.toggle("collapsed", hidden);
    thing.classList.toggle("noncollapsed", !hidden);
    thing.classList.toggle("sift-old-coll", hidden);
    const expand = thing.querySelector(":scope > .entry a.expand");
    expand?.toggleAttribute(TOGGLE_ATTR, hidden);
    if (expand) expand.textContent = hidden ? "[+]" : "[\u2013]";
  }
  var redditPresenter = {
    render(node, h, on) {
      if (node.tagName === "SHREDDIT-POST") return shreddit(node, h, on);
      if (!node.classList.contains("thing")) return fallback3.render(node, h, on);
      if (node.classList.contains("comment")) oldComment(node, h, on);
      else if (node.classList.contains("RESFiltered")) return;
      else oldPost(node, h, on);
    },
    clear(node) {
      if (node.tagName === "SHREDDIT-POST") {
        const host = node.closest("article") ?? node;
        const prev = node.previousElementSibling;
        (host === node ? prev?.classList.contains("sift-rd") ? prev : null : host.querySelector(":scope > .sift-rd"))?.remove();
        host.classList.remove("sift-rd-hid", "sift-rd-blur");
        return;
      }
      if (!node.classList.contains("thing")) return fallback3.clear(node);
      const thing = node;
      const ph = thing.previousElementSibling;
      if (ph?.classList.contains("sift-placeholder")) ph.remove();
      thing.classList.remove("sift-gone");
      thing.querySelector(":scope > .entry .sift-btn")?.remove();
      thing.querySelector(":scope > .entry .sift-btn-wrong")?.remove();
      thing.querySelector(":scope > .entry .sift-reason")?.remove();
      if (thing.dataset.siftState === "hid") {
        thing.classList.remove("collapsed", "sift-old-coll");
        thing.classList.add("noncollapsed");
        const expand = thing.querySelector(":scope > .entry a.expand");
        expand?.removeAttribute(TOGGLE_ATTR);
        if (expand) expand.textContent = "[\u2013]";
      }
      delete thing.dataset.siftState;
    }
  };

  // src/content/presenters/youtube.ts
  var ROW2 = "sift-yt-row";
  var handlers4 = /* @__PURE__ */ new WeakMap();
  function build5() {
    const row = document.createElement("div");
    row.className = ROW2;
    row.setAttribute("role", "group");
    const text = document.createElement("span");
    text.className = `${ROW2}__text`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `${ROW2}__btn`;
    ownClicks(btn, () => handlers4.get(row)?.toggle());
    row.append(text, btn, wrongButton(`${ROW2}__btn ${ROW2}__wrong`, () => handlers4.get(row)?.wrong()));
    return row;
  }
  var youtubePresenter = {
    render(node, h, on) {
      let row = node.querySelector(`:scope > .${ROW2}`);
      if (!row) {
        row = build5();
        node.prepend(row);
      }
      handlers4.set(row, on);
      const veil = !h.revealed && h.action === "blur";
      setText(row.firstElementChild, `${h.revealed ? "Filtered" : veil ? "Comment blurred" : "Comment hidden"} \xB7 ${h.label}`);
      const btn = row.querySelector(`button:not(.${ROW2}__wrong)`);
      setText(btn, h.revealed ? "Hide" : "Show");
      btn.setAttribute("aria-expanded", String(h.revealed));
      syncWrong(row.querySelector(`.${ROW2}__wrong`), h.label, h.revealed);
      row.setAttribute("aria-label", `Hidden by Sift: ${h.label}`);
      row.classList.toggle(`${ROW2}--open`, h.revealed);
      node.classList.toggle("sift-yt-hid", !h.revealed && !veil);
      node.classList.toggle("sift-yt-blur", veil);
    },
    clear(node) {
      node.querySelector(`:scope > .${ROW2}`)?.remove();
      node.classList.remove("sift-yt-hid", "sift-yt-blur");
    }
  };

  // src/adapters/hackernews.ts
  var hackernews = {
    id: "hackernews",
    label: "Hacker News",
    hosts: ["https://news.ycombinator.com/*"],
    matches: (url) => url.hostname === "news.ycombinator.com",
    postNodes: (root) => [...root.querySelectorAll("tr.athing")],
    extractText: (node) => visibleText(node, [".titleline", ".commtext"]),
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

  // src/content/presenters/hackernews.ts
  var toggles2 = /* @__PURE__ */ new WeakMap();
  var wrongs2 = /* @__PURE__ */ new WeakMap();
  window.addEventListener(
    "click",
    (e) => {
      const row = e.target?.closest?.("a.togg")?.closest("tr.sift-coll");
      if (!row) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      toggles2.get(row)?.();
    },
    true
  );
  function link(text, onClick, mark) {
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = text;
    ownClicks(a, onClick, mark);
    return a;
  }
  function story(row, h, on) {
    const hidden = !h.revealed;
    let cell = row.querySelector(":scope > .sift-hn-cell");
    if (!cell) {
      cell = document.createElement("td");
      cell.className = "sift-hn-cell";
      const line = document.createElement("span");
      line.className = "sift-hn-line";
      const cat = document.createElement("span");
      cat.className = "sift-hn-cat";
      const c = cell;
      line.append("hidden \xB7 ", cat, " \xB7 ", link("show", () => toggles2.get(c)?.()));
      cell.append(line);
      row.append(cell);
    }
    toggles2.set(cell, on.toggle);
    wrongs2.set(cell, on.wrong);
    setText(cell.querySelector(".sift-hn-cat"), h.label);
    row.classList.toggle("sift-hn-story", hidden);
    const rows = hackernews.companions?.(row) ?? [];
    for (const r of rows) if (!r.classList.contains("spacer")) r.classList.toggle("sift-gone", hidden);
    const sub = rows.map((r) => r.querySelector(".subline, .subtext")).find(Boolean);
    let again = sub?.querySelector(":scope > .sift-hn-again");
    if (sub && !hidden && !again) {
      again = document.createElement("span");
      again.className = "sift-hn-again";
      const c = cell;
      again.append(" | ", link("re-hide", () => toggles2.get(c)?.()), " | ", link("", () => wrongs2.get(c)?.(), WRONG_ATTR));
      sub.append(again);
    }
    again?.setAttribute("title", `Sift: ${h.label}`);
    setText(again?.querySelector(`[${WRONG_ATTR}]`) ?? null, `not about ${h.label}`);
    if (hidden) again?.remove();
  }
  var indent = (row) => Number(row.querySelector("td.ind")?.getAttribute("indent") ?? 0);
  function kids(row) {
    const own2 = indent(row);
    const out = [];
    for (let el = row.nextElementSibling; el?.classList.contains("comtr"); el = el.nextElementSibling) {
      if (indent(el) <= own2) break;
      out.push(el);
    }
    return out;
  }
  function own(kid, id, on) {
    const set = new Set((kid.getAttribute("data-sift-kid") ?? "").split(" ").filter(Boolean));
    if (on) set.add(id);
    else set.delete(id);
    if (set.size) kid.setAttribute("data-sift-kid", [...set].join(" "));
    else kid.removeAttribute("data-sift-kid");
  }
  function comment(row, h, on) {
    const togg = row.querySelector("a.togg");
    const head = row.querySelector(".comhead");
    if (!togg || !head) return;
    toggles2.set(row, on.toggle);
    let reason = head.querySelector(".sift-reason");
    if (!reason) {
      reason = document.createElement("span");
      reason.className = "sift-reason";
      const unv = head.querySelector('span[id^="unv_"]');
      if (unv) unv.after(reason);
      else head.querySelector(".navs")?.before(reason) ?? togg.before(reason);
    }
    setText(reason, h.revealed ? "" : ` [${h.label}]`);
    if (row.dataset.siftState === void 0 && row.classList.contains("coll")) row.dataset.siftState = "native";
    if (row.dataset.siftState === "native") return;
    const want = h.revealed ? "shown" : "hid";
    if (row.dataset.siftState === want) return;
    row.dataset.siftState = want;
    const hidden = want === "hid";
    if (hidden) togg.setAttribute("data-sift-text", togg.textContent ?? "");
    row.classList.toggle("coll", hidden);
    row.classList.toggle("sift-coll", hidden);
    row.querySelector("td.votelinks")?.classList.toggle("nosee", hidden);
    row.querySelector("div.comment")?.classList.toggle("noshow", hidden);
    const below = kids(row);
    for (const k of below) own(k, row.id, hidden);
    togg.toggleAttribute(TOGGLE_ATTR, hidden);
    togg.textContent = hidden ? `[${togg.getAttribute("n") ?? below.length + 1} more]` : "[\u2013]";
  }
  var hackernewsPresenter = {
    render(node, h, on) {
      if (node.classList.contains("comtr")) comment(node, h, on);
      else story(node, h, on);
    },
    clear(node) {
      const row = node;
      row.querySelector(":scope > .sift-hn-cell")?.remove();
      row.classList.remove("sift-hn-story");
      for (const r of hackernews.companions?.(row) ?? []) {
        r.classList.remove("sift-gone");
        r.querySelector(".sift-hn-again")?.remove();
      }
      row.querySelector(".sift-reason")?.remove();
      if (row.dataset.siftState === "hid") {
        row.classList.remove("coll", "sift-coll");
        row.querySelector("td.votelinks")?.classList.remove("nosee");
        row.querySelector("div.comment")?.classList.remove("noshow");
        for (const k of kids(row)) own(k, row.id, false);
        const togg = row.querySelector("a.togg");
        togg?.removeAttribute(TOGGLE_ATTR);
        if (togg) togg.textContent = "[\u2013]";
      }
      delete row.dataset.siftState;
    }
  };

  // src/content/presenters/index.ts
  var NATIVE = {
    bluesky: blueskyPresenter,
    mastodon: mastodonPresenter,
    twitter: twitterPresenter,
    reddit: redditPresenter,
    youtube: youtubePresenter,
    hackernews: hackernewsPresenter
  };
  function presenterFor(adapter) {
    return NATIVE[adapter.id] ?? generic(adapter);
  }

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
  window.siftDemo = (host, label, action, revealed = false) => {
    const a = adapterFor(new URL(`https://${host}/`));
    if (!a) return;
    const p = presenterFor(a);
    for (const node of document.querySelectorAll("[data-sift-demo]")) {
      let open = revealed;
      const draw = () => {
        node.toggleAttribute("data-sift-hidden", !open);
        p.render(node, { label, action, revealed: open }, { toggle: () => {
          open = !open;
          draw();
        }, wrong: () => {
          node.removeAttribute("data-sift-hidden");
          p.clear(node);
          node.setAttribute("data-sift-cleared", "");
        } });
      };
      draw();
    }
  };
  window.siftLive = (label, action, picks, open, host) => {
    const a = adapterFor(new URL(host ? `https://${host}/` : location.href));
    if (!a) return 0;
    const p = presenterFor(a);
    const nodes = a.postNodes(document);
    for (const i of [...picks, ...open]) {
      const node = nodes[i];
      if (!node) continue;
      node.setAttribute("data-sift-shot", String(i));
      let revealed = open.includes(i);
      const draw = () => p.render(node, { label, action, revealed }, { toggle: () => {
        revealed = !revealed;
        draw();
      }, wrong: () => p.clear(node) });
      draw();
    }
    return nodes.length;
  };
})();
