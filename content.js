// Content script (v2.0): Pure 1-to-N hover tooltip, zero DOM mutation on page content

(() => {
  if (window.__SCC_INITIALIZED__) return;
  window.__SCC_INITIALIZED__ = true;

  const { CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA || {};
  const { currencyName } = globalThis.SCC_I18N || {};
  if (!CURRENCY_MAP) return;

  const TOOLTIP_ID = "scc-hover-tooltip";
  const STYLE_ID = "scc-tooltip-style";

  const JP_DOMAINS = [
    ".jp",
    "amazon.co.jp",
    "rakuten.co.jp",
    "yahoo.co.jp",
    "mercari.com",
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

  // Standard number: require at least one separator (+) for grouped branch so 4+ digit ungrouped numbers (e.g. $2899) are never truncated to 3 digits
  const NUM_STD = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?`;
  const NUM_DEC = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
  const NUM_INT = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)`;
  const NUM_EU = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{1,2})?`;
  const NUM_EU_SPACE = String.raw`(?:\d{1,3}(?:[., ]\d{3})+|\d+)(?:[.,]\d{1,2})?`;
  const NUM_CHF = String.raw`(?:\d{1,3}(?:[',. ]\d{3})+|\d+)(?:[.,]\d{1,2})?`;
  const NUM_INT_EU = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d+)`;
  const NUM_INR = String.raw`(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?`;
  // Inline horizontal space only (never cross newlines when pairing a currency code with a number)
  const HS = String.raw`[ \t\u00A0]*`;
  const ISO_CODES = "CNY|RMB|JPY|USD|EUR|GBP|HKD|TWD|MOP|KRW|SGD|AUD|NZD|CAD|CHF|THB|MYR|VND|PHP|IDR|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK";

  const PRICE_REGEX = new RegExp(
    [
      // Universal suffix: "<number> <ISO_CODE>" (e.g. "496.08 INR", "5 EUR", "1,200 USD")
      `(?<iso_suf_num>${NUM_DEC})${HS}(?<iso_suf>\\b(?:${ISO_CODES})\\b)`,
      // Explicit JP¥ / JPY / 円
      `(?<jpy_pre>(?:JPY|JP¥|JP￥)${HS})(?<jpy_pre_num>${NUM_DEC})`,
      `(?<jpy_suf_num>${NUM_DEC})${HS}(?<jpy_suf>円)`,
      // Explicit CN¥ / CNY / RMB
      `(?<cny_pre>(?:CNY|RMB|CN¥|CN￥)${HS})(?<cny_pre_num>${NUM_DEC})`,
      // Ambiguous ¥ / ￥
      `(?<yen_sym>[¥￥]${HS})(?<yen_num>${NUM_STD})`,
      // Symbol & prefix currencies
      `(?<hkd_sym>(?:HK\\$|HKD${HS})${HS})(?<hkd_num>${NUM_STD})`,
      `(?<twd_sym>(?:NT\\$|TWD${HS})${HS})(?<twd_num>${NUM_STD})`,
      `(?<mop_sym>(?:MOP\\$|MOP${HS})${HS})(?<mop_num>${NUM_STD})`,
      `(?<sgd_sym>(?:S\\$|SGD${HS})${HS})(?<sgd_num>${NUM_STD})`,
      `(?<aud_sym>(?:A\\$|AUD${HS})${HS})(?<aud_num>${NUM_STD})`,
      `(?<nzd_sym>(?:NZ\\$|NZD${HS})${HS})(?<nzd_num>${NUM_STD})`,
      `(?<cad_sym>(?:C\\$|CAD${HS})${HS})(?<cad_num>${NUM_STD})`,
      `(?<brl_sym>(?:R\\$|BRL${HS})${HS})(?<brl_num>${NUM_EU})`,
      `(?<mxn_sym>(?:MX\\$|MXN${HS})${HS})(?<mxn_num>${NUM_STD})`,
      `(?<usd_sym>(?:US\\$|USD${HS})${HS})(?<usd_num>${NUM_STD})`,
      `(?<dollar_sym>\\$${HS})(?<dollar_num>${NUM_STD})`,
      `(?<eur_sym>(?:EUR${HS}|€)${HS})(?<eur_num>${NUM_EU})`,
      `(?<gbp_sym>(?:GBP${HS}|£)${HS})(?<gbp_num>${NUM_STD})`,
      `(?<chf_sym>CHF${HS})(?<chf_num>${NUM_CHF})`,
      `(?<krw_sym>(?:KRW${HS}|₩)${HS})(?<krw_num>${NUM_INT})`,
      `(?<thb_sym>(?:THB${HS}|฿)${HS})(?<thb_num>${NUM_STD})`,
      `(?<myr_sym>(?:MYR${HS}|\\bRM${HS}))${HS}(?<myr_num>${NUM_STD})`,
      `(?<vnd_sym>(?:VND${HS}|₫)${HS})(?<vnd_num>${NUM_INT_EU})`,
      `(?<vnd_suf_num>${NUM_INT_EU})${HS}(?<vnd_suf>₫)`,
      `(?<php_sym>(?:PHP${HS}|₱)${HS})(?<php_num>${NUM_STD})`,
      `(?<idr_sym>(?:IDR${HS}|\\bRp\\.?${HS}))${HS}(?<idr_num>${NUM_INT_EU})`,
      `(?<inr_sym>(?:INR${HS}|₹)${HS})(?<inr_num>${NUM_INR})`,
      `(?<rub_sym>(?:RUB${HS}|₽)${HS})(?<rub_num>${NUM_EU_SPACE})`,
      `(?<try_sym>(?:TRY${HS}|₺)${HS})(?<try_num>${NUM_EU})`,
      `(?<aed_sym>AED${HS})(?<aed_num>${NUM_STD})`,
      `(?<sar_sym>SAR${HS})(?<sar_num>${NUM_STD})`,
      `(?<sek_sym>SEK${HS})(?<sek_num>${NUM_EU_SPACE})`,
      `(?<nok_sym>NOK${HS})(?<nok_num>${NUM_EU_SPACE})`,
      `(?<dkk_sym>DKK${HS})(?<dkk_num>${NUM_EU_SPACE})`,
      `(?<kr_pre>\\bkr\\.?${HS})(?<kr_pre_num>${NUM_EU_SPACE})`,
      `(?<kr_suf_num>${NUM_EU_SPACE})${HS}(?<kr_suf>kr\\b\\.?)`
    ].join("|"),
    "g"
  );

  const QUICK_PRICE_HINT = /[¥￥$€£₩円฿₫₱₹₽₺]|\bkr\b|JPY|CNY|RMB|USD|EUR|GBP|HKD|TWD|MOP|SGD|AUD|NZD|CAD|CHF|KRW|THB|MYR|RM\s*\d|VND|PHP|IDR|Rp\.?\s*\d|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK/i;

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
    "CODE", "PRE", "KBD", "SAMP", "SVG", "MATH"
  ]);

  let currentSettings = null;
  let currentRates = null;
  let hoverTimer = null;
  let tooltipEl = null;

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
      @media (prefers-color-scheme: dark) {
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

  const DOLLAR_CURRENCIES = new Set(["USD", "HKD", "TWD", "CAD", "AUD", "NZD", "SGD", "MXN", "MOP"]);
  const KRONE_CURRENCIES = new Set(["SEK", "NOK", "DKK"]);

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
        const attrCur = (el.getAttribute?.("data-currency") || "").toUpperCase();
        if (attrCur && CURRENCY_MAP[attrCur]) return attrCur;

        const txt = (el.innerText || el.textContent || "").trim();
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

  function detectAmbiguousCurrencies() {
    const mode = detectHostMode();
    const defaults = currentSettings?.symbolDefaults || {
      yen: currentSettings?.defaultYenCurrency || "CNY",
      dollar: "USD",
      krone: "SEK"
    };

    // If user explicitly forced a currency for this site, apply it to all ambiguous symbols
    if (mode && mode !== "auto" && mode !== "ignore" && CURRENCY_MAP[mode]) {
      return { yen: mode, dollar: mode, krone: mode, forced: mode };
    }

    const host = location.hostname.toLowerCase();
    const path = location.pathname.toLowerCase();
    const full = `${host}${path}`;
    const lang = (document.documentElement.lang || "").toLowerCase();
    const indicator = detectSiteCurrencyIndicator();

    // 1. Resolve ¥ / ￥
    let yen = defaults.yen || "CNY";
    if (JP_DOMAINS.some((d) => (d.startsWith(".") ? host.endsWith(d) : full.includes(d)))) {
      yen = "JPY";
    } else if (CN_DOMAINS.some((d) => (d.startsWith(".") ? host.endsWith(d) : host.includes(d)))) {
      yen = "CNY";
    } else if (indicator === "JPY" || indicator === "CNY") {
      yen = indicator;
    } else if (lang.startsWith("ja")) {
      yen = "JPY";
    } else if (lang.startsWith("zh")) {
      yen = "CNY";
    } else {
      const sample = `${document.title} ${(document.body?.innerText || "").slice(0, 3000)}`;
      const kanaMatches = sample.match(/[\u3040-\u30ff]/g);
      if (kanaMatches && kanaMatches.length >= 6) yen = "JPY";
    }

    // 2. Resolve $
    let dollar = defaults.dollar || "USD";
    if (indicator && DOLLAR_CURRENCIES.has(indicator)) {
      dollar = indicator;
    } else if (host.endsWith(".hk") || /\/(?:hk|zh-hk)(?:\/|$)/.test(path) || lang === "zh-hk") {
      dollar = "HKD";
    } else if (host.endsWith(".tw") || /\/(?:tw|zh-tw)(?:\/|$)/.test(path) || lang === "zh-tw") {
      dollar = "TWD";
    } else if (host.endsWith(".au") || /\/(?:au|en-au)(?:\/|$)/.test(path) || lang === "en-au") {
      dollar = "AUD";
    } else if (host.endsWith(".ca") || /\/(?:ca|en-ca|fr-ca)(?:\/|$)/.test(path) || lang === "en-ca") {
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

    return { yen, dollar, krone, forced: null };
  }

  function parseNumber(raw) {
    if (!raw) return NaN;
    // Normalize whitespace & Swiss apostrophe thousand separators
    const cleaned = raw.trim().replace(/[\s']/g, "");
    // European decimal comma (e.g. 25,50 or 1299,50 or 1.299,99)
    if (/^\d+(?:\.\d{3})*,\d{1,2}$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
    }
    // Dot-grouped integer without decimals (e.g. Rp 150.000 or 1.299.000 VND)
    if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, ""));
    }
    return parseFloat(cleaned.replace(/,/g, ""));
  }

  function convert(amount, fromCode, toCode) {
    if (!currentRates || fromCode === toCode) return null;
    const fromRate = currentRates[fromCode];
    const toRate = currentRates[toCode];
    if (!fromRate || !toRate) return null;
    return (amount / fromRate) * toRate;
  }

  function resolveMatch(match, ambig) {
    const g = match.groups;
    if (!g) return null;
    if (g.iso_suf_num && g.iso_suf) {
      const code = g.iso_suf.toUpperCase() === "RMB" ? "CNY" : g.iso_suf.toUpperCase();
      return { code, amount: parseNumber(g.iso_suf_num) };
    }
    if (g.jpy_pre_num) return { code: "JPY", amount: parseNumber(g.jpy_pre_num) };
    if (g.jpy_suf_num) return { code: "JPY", amount: parseNumber(g.jpy_suf_num) };
    if (g.cny_pre_num) return { code: "CNY", amount: parseNumber(g.cny_pre_num) };
    if (g.yen_num) return { code: ambig.yen, amount: parseNumber(g.yen_num) };
    if (g.hkd_num) return { code: "HKD", amount: parseNumber(g.hkd_num) };
    if (g.twd_num) return { code: "TWD", amount: parseNumber(g.twd_num) };
    if (g.mop_num) return { code: "MOP", amount: parseNumber(g.mop_num) };
    if (g.sgd_num) return { code: "SGD", amount: parseNumber(g.sgd_num) };
    if (g.aud_num) return { code: "AUD", amount: parseNumber(g.aud_num) };
    if (g.nzd_num) return { code: "NZD", amount: parseNumber(g.nzd_num) };
    if (g.cad_num) return { code: "CAD", amount: parseNumber(g.cad_num) };
    if (g.brl_num) return { code: "BRL", amount: parseNumber(g.brl_num) };
    if (g.mxn_num) return { code: "MXN", amount: parseNumber(g.mxn_num) };
    if (g.usd_num) return { code: "USD", amount: parseNumber(g.usd_num) };
    if (g.dollar_num) return { code: ambig.dollar, amount: parseNumber(g.dollar_num) };
    if (g.eur_num) return { code: "EUR", amount: parseNumber(g.eur_num) };
    if (g.gbp_num) return { code: "GBP", amount: parseNumber(g.gbp_num) };
    if (g.chf_num) return { code: "CHF", amount: parseNumber(g.chf_num) };
    if (g.krw_num) return { code: "KRW", amount: parseNumber(g.krw_num) };
    if (g.thb_num) return { code: "THB", amount: parseNumber(g.thb_num) };
    if (g.myr_num) return { code: "MYR", amount: parseNumber(g.myr_num) };
    if (g.vnd_num) return { code: "VND", amount: parseNumber(g.vnd_num) };
    if (g.vnd_suf_num) return { code: "VND", amount: parseNumber(g.vnd_suf_num) };
    if (g.php_num) return { code: "PHP", amount: parseNumber(g.php_num) };
    if (g.idr_num) return { code: "IDR", amount: parseNumber(g.idr_num) };
    if (g.inr_num) return { code: "INR", amount: parseNumber(g.inr_num) };
    if (g.rub_num) return { code: "RUB", amount: parseNumber(g.rub_num) };
    if (g.try_num) return { code: "TRY", amount: parseNumber(g.try_num) };
    if (g.aed_num) return { code: "AED", amount: parseNumber(g.aed_num) };
    if (g.sar_num) return { code: "SAR", amount: parseNumber(g.sar_num) };
    if (g.sek_num) return { code: "SEK", amount: parseNumber(g.sek_num) };
    if (g.nok_num) return { code: "NOK", amount: parseNumber(g.nok_num) };
    if (g.dkk_num) return { code: "DKK", amount: parseNumber(g.dkk_num) };
    if (g.kr_pre_num) return { code: ambig.krone, amount: parseNumber(g.kr_pre_num) };
    if (g.kr_suf_num) return { code: ambig.krone, amount: parseNumber(g.kr_suf_num) };
    return null;
  }

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.id === TOOLTIP_ID || el.closest?.(`#${TOOLTIP_ID}`)) return true;
    return false;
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
    if (tooltipEl) tooltipEl.style.display = "none";
  }

  function getTargetCurrencies() {
    const list = currentSettings?.targetCurrencies;
    if (Array.isArray(list) && list.length > 0) return list;
    return DEFAULT_TARGETS;
  }

  function showTooltip(clientX, clientY, sourceItem) {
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
    const srcMeta = CURRENCY_MAP[sourceItem.code];
    const srcFlag = srcMeta?.flag || "";
    const srcName = currencyName ? currencyName(sourceItem.code, currentSettings?.language) : (srcMeta?.name || sourceItem.code);

    tt.innerHTML = `
      <div class="scc-tt-head">
        <span class="scc-tt-src">${srcFlag} ${sourceItem.amount.toLocaleString("en-US")} ${sourceItem.code}</span>
        <span>${srcName}</span>
      </div>
      <div class="scc-tt-list">
        ${rows
          .map((r) => {
            const meta = CURRENCY_MAP[r.code];
            return `
              <div class="scc-tt-row">
                <span class="scc-tt-cur">${meta?.flag || ""} ${r.code}</span>
                <span class="scc-tt-val">${formatMoney(r.converted, r.code)}</span>
              </div>
            `;
          })
          .join("")}
      </div>
    `;

    tt.style.display = "block";
    const pad = 14;
    const rect = tt.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY + pad;
    if (left + rect.width > window.innerWidth - 10) {
      left = Math.max(10, clientX - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - 10) {
      top = Math.max(10, clientY - rect.height - pad);
    }
    tt.style.left = `${left}px`;
    tt.style.top = `${top}px`;
  }

  function extractPriceFromHover(target, clientX, clientY) {
    const ambig = detectAmbiguousCurrencies();

    let text = "";
    let caretOffset = -1;
    const range = document.caretRangeFromPoint?.(clientX, clientY);
    if (range?.startContainer?.nodeType === Node.TEXT_NODE) {
      text = range.startContainer.nodeValue || "";
      caretOffset = range.startOffset;
    }

    const pickClosest = (str, cursorPos = -1) => {
      if (!str || !QUICK_PRICE_HINT.test(str)) return null;
      PRICE_REGEX.lastIndex = 0;
      const matches = [];
      for (const m of str.matchAll(PRICE_REGEX)) {
        const resolved = resolveMatch(m, ambig);
        if (!resolved || !Number.isFinite(resolved.amount) || resolved.amount <= 0) continue;
        const start = m.index;
        const end = start + m[0].length;
        const dist =
          cursorPos < 0
            ? 0
            : cursorPos >= start && cursorPos <= end
              ? 0
              : Math.min(Math.abs(cursorPos - start), Math.abs(cursorPos - end));
        matches.push({ ...resolved, dist });
      }
      if (!matches.length) return null;
      if (cursorPos >= 0 && matches.length > 1) {
        matches.sort((a, b) => a.dist - b.dist);
      }
      return matches[0];
    };

    let found = pickClosest(text, caretOffset);
    // 2. Fallback walking up to 3 parent elements (handles split tags like <span>¥</span><span>1,500</span>)
    // Never cross table-row or section boundaries so sibling cells (e.g. "5 EUR" | "496.08 INR") never merge
    const STOP_BOUNDARY = new Set(["TR", "TBODY", "THEAD", "TABLE", "UL", "OL", "SECTION", "ARTICLE", "MAIN", "BODY"]);
    let node = target;
    for (let depth = 0; !found && node && depth < 3; depth++, node = node.parentElement) {
      if (shouldSkipElement(node) || STOP_BOUNDARY.has(node.tagName)) break;
      const containerText = (node.innerText || node.textContent || "").trim();
      if (containerText.length > 0 && containerText.length <= 120) {
        found = pickClosest(containerText, -1);
      } else if (containerText.length > 120) {
        break;
      }
    }
    return found;
  }

  function handleMouseMove(e) {
    if (!currentSettings?.enabled || !currentRates || detectHostMode() === "ignore") {
      hideTooltip();
      return;
    }
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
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

  document.addEventListener("mousemove", handleMouseMove, { passive: true });
  document.addEventListener("scroll", hideTooltip, { passive: true });
  document.addEventListener("mouseleave", hideTooltip);

  // Instant bootstrap from local storage
  chrome.storage.local.get(["settings", "ratesCache"], (local) => {
    if (local?.settings) currentSettings = local.settings;
    if (local?.ratesCache?.rates) currentRates = local.ratesCache.rates;
  });

  // Ensure defaults & refresh stale rates
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    currentSettings = res.settings;
    currentRates = res.ratesCache?.rates || currentRates;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.settings) {
      currentSettings = changes.settings.newValue;
      if (!currentSettings?.enabled || detectHostMode() === "ignore") hideTooltip();
    }
    if (changes.ratesCache) {
      currentRates = changes.ratesCache.newValue?.rates || currentRates;
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GET_PAGE_INFO") {
      const ambig = detectAmbiguousCurrencies();
      sendResponse({
        hostname: location.hostname.toLowerCase(),
        detected: ambig,
        siteMode: detectHostMode()
      });
    }
  });
})();
