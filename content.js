// Content script: Pure 1-to-N hover & highlight tooltip, zero DOM mutation on page content

(() => {
  if (window.__SCC_INITIALIZED__) return;
  window.__SCC_INITIALIZED__ = true;

  const { CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA || {};
  const { t, currencyName } = globalThis.SCC_I18N || {};
  const { PRICE_REGEX, QUICK_PRICE_HINT, resolveMatch, extractPriceFromText: sharedExtractPrice } =
    globalThis.SCC_SHARED || {};
  if (!CURRENCY_MAP || !PRICE_REGEX) return;

  const TOOLTIP_ID = "scc-hover-tooltip";
  const STYLE_ID = "scc-tooltip-style";

  const JP_DOMAINS = [
    ".jp",
    "amazon.co.jp",
    "rakuten.co.jp",
    "yahoo.co.jp",
    "jp.mercari.com",
    "booth.pm",
    "zozo.jp",
    "yodobashi.com",
    "biccamera.com",
    "uniqlo.com/jp",
    "dmm.com",
    "melonbooks.co.jp",
    "toranoana.jp",
    "suruga-ya.jp",
    "animate-onlineshop.jp"
  ];

  const CN_DOMAINS = [
    ".cn",
    "taobao.com",
    "tmall.com",
    "jd.com",
    "pinduoduo.com",
    "yangkeduo.com",
    "suning.com",
    "dangdang.com",
    "vip.com",
    "bilibili.com",
    "meituan.com",
    "dianping.com",
    "xiaohongshu.com",
    "1688.com"
  ];

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
    "CODE", "PRE", "KBD", "SAMP", "SVG", "MATH"
  ]);

  let currentSettings = null;
  let currentRates = null;
  let hoverTimer = null;
  let tooltipEl = null;
  let pinnedBySelection = false;
  let ambigCache = null; // { key, ts, value }
  const AMBIG_CACHE_TTL_MS = 10000;

  function isContextValid() {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${TOOLTIP_ID} {
        position: fixed;
        z-index: 2147483647;
        pointer-events: none;
        display: none;
        min-width: 210px;
        max-width: 300px;
        padding: 10px 12px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.96);
        color: #18181b;
        border: 1px solid rgba(15, 23, 42, 0.1);
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "SF Pro Text", "Segoe UI", sans-serif;
        font-size: 12px;
        line-height: 1.4;
        font-variant-numeric: tabular-nums;
        box-sizing: border-box;
        direction: ltr;
        text-align: left;
      }
      #${TOOLTIP_ID} * {
        box-sizing: border-box;
      }
      #${TOOLTIP_ID} .scc-tt-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-bottom: 6px;
        margin-bottom: 6px;
        border-bottom: 1px solid rgba(15, 23, 42, 0.08);
        font-size: 11px;
        color: #64748b;
      }
      #${TOOLTIP_ID} .scc-tt-src {
        font-weight: 600;
        color: #0f172a;
      }
      #${TOOLTIP_ID} .scc-tt-list {
        display: flex;
        flex-direction: column;
        gap: 5px;
        max-height: min(55vh, 320px);
        overflow-y: auto;
      }
      #${TOOLTIP_ID} .scc-tt-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 14px;
      }
      #${TOOLTIP_ID} .scc-tt-cur {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #475569;
        font-size: 12px;
        font-weight: 500;
        white-space: nowrap;
      }
      #${TOOLTIP_ID} .scc-tt-val {
        font-size: 14px;
        font-weight: 600;
        color: #1d4ed8;
        white-space: nowrap;
      }
      #${TOOLTIP_ID} .scc-tt-row:first-child .scc-tt-val {
        font-size: 15px;
      }
      #${TOOLTIP_ID}.scc-interactive {
        pointer-events: auto;
      }
      #${TOOLTIP_ID}.scc-interactive .scc-tt-row {
        padding: 3px 6px;
        margin: 0 -6px;
        border-radius: 6px;
        cursor: pointer;
        transition: background 0.12s;
      }
      #${TOOLTIP_ID}.scc-interactive .scc-tt-row:hover {
        background: rgba(37, 99, 235, 0.08);
      }
      @media (prefers-color-scheme: dark) {
        #${TOOLTIP_ID}.scc-interactive .scc-tt-row:hover {
          background: rgba(96, 165, 250, 0.16);
        }
        #${TOOLTIP_ID} {
          background: rgba(24, 24, 27, 0.94);
          color: #f4f4f5;
          border-color: rgba(255, 255, 255, 0.12);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        }
        #${TOOLTIP_ID} .scc-tt-head {
          border-bottom-color: rgba(255, 255, 255, 0.1);
          color: #a1a1aa;
        }
        #${TOOLTIP_ID} .scc-tt-src {
          color: #fafafa;
        }
        #${TOOLTIP_ID} .scc-tt-cur {
          color: #d4d4d8;
        }
        #${TOOLTIP_ID} .scc-tt-val {
          color: #60a5fa;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function detectHostMode() {
    const hostname = location.hostname.toLowerCase();
    return currentSettings?.siteRules?.[hostname]?.mode || "auto";
  }

  const YEN_CURRENCIES = new Set(["CNY", "JPY"]);
  const DOLLAR_CURRENCIES = new Set(["USD", "HKD", "TWD", "CAD", "AUD", "NZD", "SGD", "MXN", "MOP"]);
  const KRONE_CURRENCIES = new Set(["SEK", "NOK", "DKK"]);

  function matchDomainRule(host, path, rule) {
    if (rule.startsWith(".")) return host.endsWith(rule);
    const slashIdx = rule.indexOf("/");
    if (slashIdx > 0) {
      const ruleHost = rule.slice(0, slashIdx);
      const rulePath = rule.slice(slashIdx);
      const hostMatch = host === ruleHost || host.endsWith(`.${ruleHost}`);
      return hostMatch && (path === rulePath || path.startsWith(`${rulePath}/`));
    }
    return host === rule || host.endsWith(`.${rule}`);
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    } catch {
      return false;
    }
  }

  function detectSiteCurrencyIndicator() {
    const selectors = [
      '[class*="currency" i]',
      '[id*="currency" i]',
      '[aria-label*="currency" i]',
      "[data-currency]",
      "header",
      "nav"
    ];
    const hits = new Set();

    for (const sel of selectors) {
      let nodes;
      try {
        nodes = document.querySelectorAll(sel);
      } catch {
        continue;
      }
      for (const el of nodes) {
        if (!isElementVisible(el)) continue;

        const attrCur = (el.getAttribute?.("data-currency") || "").toUpperCase();
        if (attrCur && CURRENCY_MAP[attrCur]) {
          const isActive =
            el.getAttribute?.("aria-selected") === "true" ||
            el.getAttribute?.("aria-current") === "true" ||
            /\b(?:active|selected|current)\b/i.test(el.className || "");
          if (isActive) return attrCur;
          hits.add(attrCur);
          continue;
        }

        const txt = (el.textContent || "").trim();
        if (!txt || txt.length > 180) continue;
        const m = txt.match(/\b(JPY|CNY|RMB|USD|HKD|TWD|CAD|AUD|NZD|SGD|MXN|SEK|NOK|DKK|EUR|GBP)\b/g);
        if (m) m.forEach((c) => hits.add(c === "RMB" ? "CNY" : c));
        if (/JP¥|日本円/.test(txt)) hits.add("JPY");
        if (/CN¥|人民币/.test(txt)) hits.add("CNY");
      }
      if (hits.size === 1) return [...hits][0];
    }
    return null;
  }

  function detectAmbiguousCurrencies(forceRefresh = false) {
    const mode = detectHostMode();
    const defaults = currentSettings?.symbolDefaults || {
      yen: currentSettings?.defaultYenCurrency || "CNY",
      dollar: "USD",
      krone: "SEK"
    };

    const cacheKey = `${location.href}|${mode}|${defaults.yen}|${defaults.dollar}|${defaults.krone}`;
    const now = Date.now();
    if (!forceRefresh && ambigCache && ambigCache.key === cacheKey && now - ambigCache.ts < AMBIG_CACHE_TTL_MS) {
      return ambigCache.value;
    }

    const host = location.hostname.toLowerCase();
    const path = location.pathname.toLowerCase();
    const lang = (document.documentElement.lang || "").toLowerCase();
    const indicator = detectSiteCurrencyIndicator();

    // 1. Resolve ¥ / ￥
    let yen = defaults.yen || "CNY";
    if (JP_DOMAINS.some((d) => matchDomainRule(host, path, d))) {
      yen = "JPY";
    } else if (CN_DOMAINS.some((d) => matchDomainRule(host, path, d))) {
      yen = "CNY";
    } else if (indicator === "JPY" || indicator === "CNY") {
      yen = indicator;
    } else if (lang.startsWith("ja")) {
      yen = "JPY";
    } else if (lang.startsWith("zh")) {
      yen = "CNY";
    } else {
      const sample = `${document.title} ${(document.body?.textContent || "").slice(0, 3000)}`;
      const kanaMatches = sample.match(/[\u3040-\u30ff]/g);
      if (kanaMatches && kanaMatches.length >= 6) yen = "JPY";
    }

    // 2. Resolve $
    let dollar = defaults.dollar || "USD";
    if (indicator && DOLLAR_CURRENCIES.has(indicator)) {
      dollar = indicator;
    } else if (host.endsWith(".hk") || /\/(?:hk|zh-hk)(?:\/|$)/.test(path) || (lang.startsWith("zh") && lang.includes("hk"))) {
      dollar = "HKD";
    } else if (host.endsWith(".tw") || /\/(?:tw|zh-tw)(?:\/|$)/.test(path) || (lang.startsWith("zh") && lang.includes("tw"))) {
      dollar = "TWD";
    } else if (host.endsWith(".au") || /\/(?:au|en-au)(?:\/|$)/.test(path) || lang === "en-au") {
      dollar = "AUD";
    } else if (host.endsWith(".ca") || /\/(?:ca|en-ca|fr-ca)(?:\/|$)/.test(path) || lang === "en-ca" || lang === "fr-ca") {
      dollar = "CAD";
    } else if (host.endsWith(".sg") || /\/(?:sg|en-sg)(?:\/|$)/.test(path) || lang === "en-sg") {
      dollar = "SGD";
    } else if (host.endsWith(".nz") || /\/(?:nz|en-nz)(?:\/|$)/.test(path) || lang === "en-nz") {
      dollar = "NZD";
    } else if (host.endsWith(".mx") || /\/(?:mx|es-mx)(?:\/|$)/.test(path) || lang === "es-mx") {
      dollar = "MXN";
    }

    // 3. Resolve kr
    let krone = defaults.krone || "SEK";
    if (indicator && KRONE_CURRENCIES.has(indicator)) {
      krone = indicator;
    } else if (host.endsWith(".se") || lang.startsWith("sv")) {
      krone = "SEK";
    } else if (host.endsWith(".no") || lang.startsWith("nb") || lang.startsWith("nn") || lang.startsWith("no")) {
      krone = "NOK";
    } else if (host.endsWith(".dk") || lang.startsWith("da")) {
      krone = "DKK";
    }

    // Apply per-site currency override ONLY to its own ambiguous symbol family (never hijack $ when fixing ¥)
    let forced = null;
    if (mode && mode !== "auto" && mode !== "ignore" && CURRENCY_MAP[mode]) {
      forced = mode;
      if (YEN_CURRENCIES.has(mode)) yen = mode;
      else if (DOLLAR_CURRENCIES.has(mode)) dollar = mode;
      else if (KRONE_CURRENCIES.has(mode)) krone = mode;
    }

    const result = { yen, dollar, krone, forced };
    ambigCache = { key: cacheKey, ts: now, value: result };
    return result;
  }

  function convert(amount, fromCode, toCode) {
    if (!currentRates || fromCode === toCode) return null;
    const fromRate = currentRates[fromCode];
    const toRate = currentRates[toCode];
    if (!fromRate || !toRate) return null;
    return (amount / fromRate) * toRate;
  }

  function shouldSkipElement(node) {
    if (!node) return true;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.id === TOOLTIP_ID || el.closest?.(`#${TOOLTIP_ID}`)) return true;
    if (el.closest?.("input,textarea,select,code,pre,kbd,samp,svg,math,[contenteditable='true'],[contenteditable='']")) {
      return true;
    }
    return false;
  }

  async function copyTextSafe(text) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0;";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function ensureTooltip() {
    if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
    injectStyle();
    tooltipEl = document.createElement("div");
    tooltipEl.id = TOOLTIP_ID;
    document.documentElement.appendChild(tooltipEl);
    return tooltipEl;
  }

  function hideTooltip() {
    if (!pinnedBySelection && (!tooltipEl || tooltipEl.style.display === "none")) return;
    pinnedBySelection = false;
    if (tooltipEl) {
      tooltipEl.classList.remove("scc-interactive");
      tooltipEl.style.display = "none";
    }
  }

  function getTargetCurrencies() {
    const list = currentSettings?.targetCurrencies;
    if (Array.isArray(list) && list.length > 0) return list;
    return DEFAULT_TARGETS;
  }

  function showTooltip(clientX, clientY, sourceItem, interactive = false, anchorRect = null) {
    const targets = getTargetCurrencies().filter((code) => code !== sourceItem.code);
    const rows = [];
    for (const toCode of targets) {
      const converted = convert(sourceItem.amount, sourceItem.code, toCode);
      if (converted === null || !Number.isFinite(converted)) continue;
      rows.push({ code: toCode, converted });
    }
    if (!rows.length) {
      hideTooltip();
      return;
    }

    const tt = ensureTooltip();
    tt.classList.toggle("scc-interactive", interactive);
    const langPref = currentSettings?.language || "auto";
    const srcMeta = CURRENCY_MAP[sourceItem.code];
    const srcFlag = srcMeta?.flag || "";
    const srcName = currencyName ? currencyName(sourceItem.code, langPref) : (srcMeta?.name || sourceItem.code);
    const copyTitle = interactive && t ? t("clickToCopy", langPref) : "";

    tt.innerHTML = `
      <div class="scc-tt-head">
        <span class="scc-tt-src">${srcFlag} ${sourceItem.amount.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${sourceItem.code}</span>
        <span>${srcName}</span>
      </div>
      <div class="scc-tt-list">
        ${rows
          .map((r) => {
            const meta = CURRENCY_MAP[r.code];
            const moneyStr = formatMoney(r.converted, r.code);
            return `
              <div class="scc-tt-row" data-copy="${moneyStr}" title="${copyTitle}">
                <span class="scc-tt-cur">${meta?.flag || ""} ${r.code}</span>
                <span class="scc-tt-val">${moneyStr}</span>
              </div>
            `;
          })
          .join("")}
      </div>
    `;

    if (interactive) {
      tt.querySelectorAll(".scc-tt-row").forEach((row) => {
        row.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
        });
        row.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          const copied = await copyTextSafe(row.dataset.copy);
          if (!copied) return;
          const valEl = row.querySelector(".scc-tt-val");
          valEl.textContent = t ? t("copied", langPref) : "Copied";
          clearTimeout(row._copyTimer);
          row._copyTimer = setTimeout(() => {
            if (valEl.isConnected) valEl.textContent = row.dataset.copy;
          }, 900);
        });
      });
    }

    tt.style.left = "0px";
    tt.style.top = "0px";
    tt.style.display = "block";
    const pad = 12;
    const rect = tt.getBoundingClientRect();
    let left = clientX + pad;
    let top = (anchorRect ? anchorRect.bottom : clientY) + pad;
    if (left + rect.width > window.innerWidth - 10) {
      left = Math.max(10, (anchorRect ? anchorRect.left : clientX) - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - 10) {
      const flipBase = anchorRect ? anchorRect.top : clientY;
      top = Math.max(10, flipBase - rect.height - pad);
    }
    tt.style.left = `${left}px`;
    tt.style.top = `${top}px`;
  }

  function extractPriceFromText(str, cursorPos = -1) {
    return sharedExtractPrice(str, () => detectAmbiguousCurrencies(), cursorPos);
  }

  function isPointInRect(x, y, rect, pad = 6) {
    if (!rect || (rect.width === 0 && rect.height === 0)) return false;
    return (
      x >= rect.left - pad &&
      x <= rect.right + pad &&
      y >= rect.top - pad &&
      y <= rect.bottom + pad
    );
  }

  function isPointOverTextSlice(textNode, start, end, x, y) {
    try {
      const r = document.createRange();
      r.setStart(textNode, Math.max(0, start));
      r.setEnd(textNode, Math.min(textNode.nodeValue.length, end));
      const rects = r.getClientRects();
      for (const rect of rects) {
        if (isPointInRect(x, y, rect, 6)) return true;
      }
      return isPointInRect(x, y, r.getBoundingClientRect(), 6);
    } catch {
      return false;
    }
  }

  function extractPriceFromHover(target, clientX, clientY) {
    const range = document.caretRangeFromPoint?.(clientX, clientY);
    const textNode = range?.startContainer?.nodeType === Node.TEXT_NODE ? range.startContainer : null;
    if (!textNode) return null;

    const text = textNode.nodeValue || "";
    const trimmed = text.trim();
    if (!trimmed) return null;

    // 1. Direct text-node hit: cursor MUST physically lie on the matched price substring (prevents empty-space false triggers)
    if (QUICK_PRICE_HINT.test(text)) {
      PRICE_REGEX.lastIndex = 0;
      for (const m of text.matchAll(PRICE_REGEX)) {
        if (!isPointOverTextSlice(textNode, m.index, m.index + m[0].length, clientX, clientY)) {
          continue;
        }
        const resolved = resolveMatch(m, () => detectAmbiguousCurrencies());
        if (resolved && Number.isFinite(resolved.amount) && resolved.amount > 0) {
          return resolved;
        }
      }
    }

    // 2. Split-tag price fallback (e.g. <span>¥</span><span>3,980</span>, flex prices, Amazon .a-price-decimal):
    // Only trigger when cursor is physically over a short numeric/currency-symbol text node
    if (trimmed.length <= 24 && /[\d.,¥￥$€£₩円원฿₫₱₹₽₺]/.test(trimmed)) {
      if (!isPointOverTextSlice(textNode, 0, text.length, clientX, clientY)) {
        return null;
      }
      const STOP_BOUNDARY = new Set(["TR", "TBODY", "THEAD", "TABLE", "UL", "OL", "SECTION", "ARTICLE", "MAIN", "BODY"]);
      let node = target;
      for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
        if (shouldSkipElement(node) || STOP_BOUNDARY.has(node.tagName)) break;
        // Collapse flex/inline child whitespace (without inserting newlines via innerText)
        const containerText = (node.textContent || "").replace(/\s+/g, " ").trim();
        if (containerText.length > 0 && containerText.length <= 60) {
          const compact = containerText.replace(/\s*\.\s*/g, ".");
          const hit = extractPriceFromText(compact, -1) || extractPriceFromText(containerText, -1);
          if (hit) return hit;
        } else if (containerText.length > 60) {
          break;
        }
      }
    }

    return null;
  }

  function handleMouseLeave() {
    if (!pinnedBySelection) hideTooltip();
  }

  function cleanupListeners() {
    clearTimeout(hoverTimer);
    hideTooltip();
    document.removeEventListener("mousemove", handleMouseMove);
    document.removeEventListener("mouseup", handleMouseUp);
    document.removeEventListener("mousedown", handleMouseDown);
    document.removeEventListener("keydown", handleKeyDown);
    document.removeEventListener("scroll", hideTooltip, true);
    document.removeEventListener("mouseleave", handleMouseLeave);
  }

  function handleMouseMove(e) {
    if (!isContextValid()) {
      cleanupListeners();
      return;
    }
    if (pinnedBySelection) return;
    if (
      !currentSettings?.enabled ||
      currentSettings?.hoverEnabled === false ||
      !currentRates ||
      detectHostMode() === "ignore"
    ) {
      hideTooltip();
      return;
    }
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      if (pinnedBySelection) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || shouldSkipElement(el)) {
        hideTooltip();
        return;
      }
      const item = extractPriceFromHover(el, e.clientX, e.clientY);
      if (item) {
        showTooltip(e.clientX, e.clientY, item);
      } else {
        hideTooltip();
      }
    }, 55);
  }

  // Highlight-to-convert: show tooltip immediately when selecting text containing a price
  function handleMouseUp(e) {
    if (!isContextValid()) {
      cleanupListeners();
      return;
    }
    if (tooltipEl && (e.target === tooltipEl || tooltipEl.contains(e.target))) return;
    if (shouldSkipElement(e.target)) return;
    if (
      !currentSettings?.enabled ||
      currentSettings?.selectionEnabled === false ||
      !currentRates ||
      detectHostMode() === "ignore"
    ) {
      return;
    }
    setTimeout(() => {
      const sel = window.getSelection();
      if (shouldSkipElement(sel?.anchorNode) || shouldSkipElement(sel?.focusNode)) {
        if (pinnedBySelection) hideTooltip();
        return;
      }
      const raw = (sel?.toString() || "").trim();
      if (!raw || raw.length > 80) {
        if (pinnedBySelection) hideTooltip();
        return;
      }
      const item = extractPriceFromText(raw, -1);
      if (item) {
        let x = e.clientX;
        let y = e.clientY;
        let anchorRect = null;
        try {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (rect && (rect.width > 0 || rect.height > 0)) {
            x = rect.right;
            y = rect.bottom;
            anchorRect = rect;
          }
        } catch {}
        pinnedBySelection = true;
        showTooltip(x, y, item, true, anchorRect);
      } else if (pinnedBySelection) {
        hideTooltip();
      }
    }, 10);
  }

  function handleMouseDown(e) {
    if (!pinnedBySelection) return;
    if (tooltipEl && (e.target === tooltipEl || tooltipEl.contains(e.target))) return;
    hideTooltip();
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") hideTooltip();
  }

  document.addEventListener("mousemove", handleMouseMove, { passive: true });
  document.addEventListener("mouseup", handleMouseUp, { passive: true });
  document.addEventListener("mousedown", handleMouseDown, { passive: true });
  document.addEventListener("keydown", handleKeyDown, { passive: true });
  document.addEventListener("scroll", hideTooltip, { passive: true, capture: true });
  document.addEventListener("mouseleave", handleMouseLeave);

  function applySettingsIfNewer(nextSettings) {
    if (!nextSettings) return;
    const curTs = currentSettings?._updatedAt || 0;
    const nextTs = nextSettings._updatedAt || 0;
    if (!currentSettings || nextTs >= curTs) {
      currentSettings = nextSettings;
      ambigCache = null;
      if (!currentSettings?.enabled || detectHostMode() === "ignore") hideTooltip();
    }
  }

  // Bootstrap from background (authoritative merged state) with local rates cache fallback
  try {
    if (isContextValid()) {
      chrome.storage.local.get(["ratesCache", "settingsFallback"], (localRes) => {
        if (chrome.runtime.lastError) return;
        if (localRes?.ratesCache?.rates && !currentRates) {
          currentRates = localRes.ratesCache.rates;
        }
        if (localRes?.settingsFallback) {
          applySettingsIfNewer(localRes.settingsFallback);
        }
      });

      chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        applySettingsIfNewer(res.settings);
        currentRates = res.ratesCache?.rates || currentRates;
      });
    }
  } catch {}

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.settings) {
      currentSettings = changes.settings.newValue;
      ambigCache = null;
      if (!currentSettings?.enabled || detectHostMode() === "ignore") hideTooltip();
    }
    if (area === "local" && changes.settingsFallback?.newValue) {
      currentSettings = changes.settingsFallback.newValue;
      ambigCache = null;
      if (!currentSettings?.enabled || detectHostMode() === "ignore") hideTooltip();
    }
    if (area === "local" && changes.ratesCache) {
      currentRates = changes.ratesCache.newValue?.rates || currentRates;
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_PAGE_INFO") {
      const ambig = detectAmbiguousCurrencies(true);
      sendResponse({
        hostname: location.hostname.toLowerCase(),
        detected: ambig,
        siteMode: detectHostMode()
      });
    }
  });
})();
