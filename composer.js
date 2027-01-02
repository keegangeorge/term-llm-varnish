// Composer extras: a context-usage ring and Claude Code-style "ultrathink"
// rainbow highlighting (only when the provider is claude-bin).

import { el, formatTokens, isRunning, currentProviderSync, loadProviders } from "./util.js";

const ULTRA = /\bultrathink\b/gi;

/* ---------------------------------------------------------- context ring */

const COMPACT_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/></svg>';

// Set the composer text the way typing would, so the app's own input
// handler updates its state.
function setPrompt(ta, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  setter.call(ta, value);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function createContextRing(root, api) {
  let ring = null;
  let compact = null;
  let compacting = false;
  let usage = api.getContextUsage?.() ?? null;
  const R = 7;
  const C = 2 * Math.PI * R;

  function build() {
    ring = el("button", { type: "button", class: "vn-context", "aria-label": "Context usage" });
    ring.innerHTML = `
      <svg class="vn-context-ring" viewBox="0 0 18 18" aria-hidden="true">
        <circle class="vn-context-track" cx="9" cy="9" r="${R}"/>
        <circle class="vn-context-fill" cx="9" cy="9" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C}"/>
      </svg>
      <span class="vn-context-label"></span>
      <span class="vn-context-tip" role="tooltip"></span>`;
    // Hover/focus shows the tip; a click opens the app's own context card
    // (Compact now, Session stats). Without that card, a tap pins the tip.
    ring.addEventListener("click", openCard);
    ring.addEventListener("blur", () => ring.removeAttribute("data-pinned"));
    ring.addEventListener("focus", resetTip);
    ring.addEventListener("pointerenter", resetTip);
    // Hover details must also dismiss when keyboard focus is elsewhere.
    document.addEventListener("keydown", dismissTip);

    // Near the limit: one click runs the app's own /compact command.
    compact = el("button", {
      type: "button",
      class: "vn-compact",
      title: "Compact the conversation to free up context",
      "aria-label": "Compact conversation now",
      hidden: true,
    });
    compact.innerHTML = `${COMPACT_ICON}<span class="vn-compact-label">Compact</span>`;
    compact.addEventListener("click", compactNow);
  }

  // The host meter owns the card. Older hosts mount it in the header.
  const contextMeter = () => root.querySelector(".composer-actions .context-meter, .main-header .context-meter");

  function resetTip() {
    ring.removeAttribute("data-tip-dismissed");
  }

  function dismissTip(event) {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented ||
        !ring?.isConnected || ring.hidden || ring.hasAttribute("data-tip-dismissed") ||
        contextMeter()?.getAttribute("aria-expanded") === "true" ||
        !ring.matches(":hover, :focus-visible, [data-pinned]")) return;
    event.preventDefault();
    event.stopPropagation();
    ring.removeAttribute("data-pinned");
    // Focus/hover still match after Escape; suppress until a new interaction.
    ring.setAttribute("data-tip-dismissed", "");
  }

  function openCard() {
    resetTip();
    const meter = contextMeter();
    if (!meter || !document.documentElement.hasAttribute("data-vn-composer-bar")) {
      ring.toggleAttribute("data-pinned");
      return;
    }
    ring.removeAttribute("data-pinned");
    const box = ring.closest(".composer-box") || ring;
    const ringRect = ring.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - ringRect.right - 4);
    const style = document.documentElement.style;
    style.setProperty("--vn-ctx-right", `${Math.round(right)}px`);
    style.setProperty("--vn-ctx-bottom", `${Math.round(window.innerHeight - boxRect.top + 8)}px`);
    meter.click();
  }

  // Runs /compact through the composer's own command path, then restores
  // whatever the user had typed. Attachments are never touched.
  async function compactNow() {
    const ta = root.querySelector(".composer .prompt");
    if (!ta || compacting || attachmentBlocksCompact()) return;
    compacting = true;
    compact.disabled = true;
    const draft = ta.value;
    const selection = [ta.selectionStart, ta.selectionEnd, ta.selectionDirection];
    try {
      setPrompt(ta, "/compact");
      await nextFrame();
      const send = root.querySelector("#sendBtn");
      if (send && !send.disabled && !send.classList.contains("live") && canCompact()) send.click();
      await nextFrame();
      if (ta.value !== draft) {
        setPrompt(ta, draft);
        ta.setSelectionRange(...selection);
      }
    } finally {
      compacting = false;
      compact.disabled = false;
      render();
    }
  }

  function attachmentBlocksCompact() {
    // Native Send is disabled for preparing and errored attachments.
    return !!root.querySelector(".composer #attachmentsStrip .att-status, .composer #attachmentsStrip .att-error");
  }

  // Compaction cannot start while a reply runs or another compaction is
  // in progress (the app ignores it), so only offer it when it will work.
  function canCompact() {
    return !isRunning(root) && !root.querySelector(".composer .compaction-status") && !attachmentBlocksCompact();
  }

  function render() {
    const bar = root.querySelector(".composer .vn-composer-bar");
    if (!bar) return;
    if (!ring) build();
    if (ring.parentElement !== bar) bar.append(ring);
    if (compact.nextElementSibling !== ring) ring.before(compact);

    const used = usage?.usedTokens ?? 0;
    const limit = usage?.inputLimit ?? 0;
    if (!usage || (!used && !limit)) {
      ring.hidden = true;
      compact.hidden = true;
      return;
    }
    ring.hidden = false;
    const pct = limit ? Math.min(100, (used / limit) * 100) : null;
    // Same bands as the app's meter: red at term-llm's auto-compaction
    // point (90% without one), amber from 70% (pulled down with it).
    const compactAt = limit && usage.autoCompactAt > 0 && usage.autoCompactAt <= limit
      ? usage.autoCompactAt : null;
    const hotAt = compactAt ?? limit * 0.9;
    const warmAt = Math.min(limit * 0.7, hotAt * (0.7 / 0.9));
    const level = pct == null ? "unknown" : used >= hotAt ? "critical" : used >= warmAt ? "warn" : "ok";
    ring.dataset.level = level;
    const meter = contextMeter();
    const expanded = meter?.getAttribute("aria-expanded") === "true" ? "true" : "false";
    if (meter) ring.setAttribute("aria-haspopup", "dialog");
    else ring.removeAttribute("aria-haspopup");
    if (ring.getAttribute("aria-expanded") !== expanded) {
      // The app returns focus to its (hidden) meter on close; land on the ring.
      const active = document.activeElement;
      const closed = ring.getAttribute("aria-expanded") === "true" && expanded === "false";
      if (closed && (active === meter || active === document.body))
        ring.focus({ preventScroll: true });
      ring.setAttribute("aria-expanded", expanded);
    }
    const fill = ring.querySelector(".vn-context-fill");
    fill.setAttribute("stroke-dashoffset", String(pct == null ? C : C * (1 - pct / 100)));
    const label = pct == null ? formatTokens(used) : `${Math.round(pct)}%`;
    const labelNode = ring.querySelector(".vn-context-label");
    if (labelNode.textContent !== label) labelNode.textContent = label;

    const lines = [
      pct == null
        ? `${formatTokens(used)} tokens in context`
        : `${formatTokens(used)} of ${formatTokens(limit)} tokens (${Math.round(pct)}%)`,
    ];
    if (usage.cachedInputTokens) lines.push(`${formatTokens(usage.cachedInputTokens)} cached`);
    if (compactAt && used < compactAt) lines.push(`Auto-compacts at ${formatTokens(compactAt)}`);
    if (usage.estimated) lines.push("Estimated");
    const offerCompact = level === "critical" && (compacting || canCompact());
    compact.hidden = !offerCompact;
    if (level === "critical") lines.push(offerCompact ? "Near the limit" : "Near the limit: consider /compact");
    // The body observer schedules a whole-UI pass for child-list changes.
    // Replacing identical text nodes here would keep that pass running at idle.
    const tip = ring.querySelector(".vn-context-tip");
    const tipText = lines.join(" · ");
    if (tip.textContent !== tipText) tip.textContent = tipText;
    ring.setAttribute("aria-label", `Context usage: ${lines.join(", ")}`);
  }

  const off = api.onContextUsageChanged?.((u) => {
    usage = u;
    render();
  });

  return {
    sync: render,
    dispose() {
      if (typeof off === "function") off();
      document.removeEventListener("keydown", dismissTip);
      ring?.remove();
      compact?.remove();
    },
  };
}

/* ------------------------------------------------------------- ultrathink */

const MIRROR_PROPS = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch",
  "fontFeatureSettings", "fontVariationSettings", "fontKerning", "fontVariantLigatures",
  "letterSpacing", "wordSpacing", "lineHeight", "textTransform", "textIndent",
  "textAlign", "direction", "tabSize", "whiteSpace", "wordBreak", "overflowWrap",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
  "boxSizing", "textRendering", "unicodeBidi",
];

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function createUltrathink(root) {
  let ta = null;
  let mirror = null;
  let inner = null;
  let active = false;
  let ro = null;
  let poll = 0;
  let lastValue = null;

  const supported = () => currentProviderSync()?.type === "claude-bin";

  function ensureMirror() {
    const box = ta.closest(".composer-box");
    if (!mirror) {
      mirror = el("div", { class: "vn-ultra-mirror", "aria-hidden": "true" });
      inner = el("div", { class: "vn-ultra-inner" });
      mirror.append(inner);
    }
    if (mirror.parentElement !== box) box.prepend(mirror);
  }

  function layout() {
    if (!active || !ta || !mirror) return;
    const cs = getComputedStyle(ta);
    for (const p of MIRROR_PROPS) mirror.style[p] = cs[p];
    mirror.style.borderStyle = "solid";
    mirror.style.borderColor = "transparent";
    const borderX = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
    const scrollbar = ta.offsetWidth - ta.clientWidth - borderX;
    mirror.style.paddingRight = `${parseFloat(cs.paddingRight) + Math.max(0, scrollbar)}px`;
    mirror.style.width = `${ta.offsetWidth}px`;
    mirror.style.height = `${ta.offsetHeight}px`;
    mirror.style.left = `${ta.offsetLeft}px`;
    mirror.style.top = `${ta.offsetTop}px`;
    inner.style.transform = `translateY(${-ta.scrollTop}px)`;
  }

  function render() {
    if (!ta) return;
    const value = ta.value;
    ULTRA.lastIndex = 0;
    const hit = ULTRA.test(value);
    const want = hit && supported();
    if (want !== active) {
      active = want;
      ta.toggleAttribute("data-vn-ultra", active);
      ta.closest(".composer-box")?.toggleAttribute("data-vn-ultra", active);
      if (active) ensureMirror();
      if (mirror) mirror.hidden = !active;
      clearInterval(poll);
      // The app can change the value without an input event (send, /undo).
      if (active) poll = setInterval(render, 400);
    }
    if (!active) {
      lastValue = null;
      return;
    }
    if (value === lastValue) {
      layout();
      return;
    }
    lastValue = value;
    ULTRA.lastIndex = 0;
    const htmlText = escapeHtml(value).replace(ULTRA, (m) => `<span class="vn-ultra">${m}</span>`);
    // Trailing newline needs a glyph to keep the same height as the textarea.
    inner.innerHTML = `${htmlText}​`;
    layout();
  }

  function attach() {
    const next = root.querySelector(".composer .prompt");
    if (next === ta) return;
    if (ta) {
      ta.removeEventListener("input", render);
      ta.removeEventListener("scroll", layout);
      ro?.disconnect();
      ta.removeAttribute("data-vn-ultra");
    }
    ta = next;
    active = false;
    if (!ta) return;
    ta.addEventListener("input", render);
    ta.addEventListener("scroll", layout, { passive: true });
    ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(layout);
    ro?.observe(ta);
    render();
  }

  // Provider list loads once; re-evaluate when it arrives.
  loadProviders().then(render);
  document.fonts?.ready.then(layout);

  return {
    sync() {
      attach();
      render();
    },
    dispose() {
      clearInterval(poll);
      ro?.disconnect();
      ta?.removeAttribute("data-vn-ultra");
      ta?.closest(".composer-box")?.removeAttribute("data-vn-ultra");
      mirror?.remove();
    },
  };
}

export function createComposerExtras(root, api) {
  const ring = createContextRing(root, api);
  const ultra = createUltrathink(root);
  return {
    sync() {
      ring.sync();
      ultra.sync();
    },
    dispose() {
      ring.dispose();
      ultra.dispose();
    },
  };
}
