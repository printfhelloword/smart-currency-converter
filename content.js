// Content script (v2.0): Pure 1-to-N hover tooltip, zero DOM mutation on page content

(() => {
  if (window.__SCC_INITIALIZED__) return;
  window.__SCC_INITIALIZED__ = true;

  const { CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA || {};
  const { t, currencyName } = globalThis.SCC_I18N || {};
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
  // Optional Western scale suffix (k/K, M/m, B/b) & East Asian compound Wan/Yi (e.g. 1万2000, 2.5万, 1.2億)
  const SCALE_EN = String.raw`(?:\s*[kKmMbB]\b)?`;
  const NUM_CJK = String.raw`(?:\d+(?:\.\d+)?[万萬億亿](?:\d{1,4})?|${NUM_DEC})`;
  // Inline horizontal space only (never cross newlines when pairing a currency code with a number)
  const HS = String.raw`[ \t\u00A0]*`;
  const ISO_CODES = "CNY|RMB|JPY|USD|EUR|GBP|HKD|TWD|MOP|KRW|SGD|AUD|NZD|CAD|CHF|THB|MYR|VND|PHP|IDR|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK";
  const NL_CURRENCY_MAP = {
    "元": "CNY", "块": "CNY", "塊": "CNY", "人民币": "CNY", "人民幣": "CNY", "人民元": "CNY",
    "日元": "JPY", "日圆": "JPY", "日圓": "JPY", "日币": "JPY", "日幣": "JPY", "円": "JPY",
    "美元": "USD", "美金": "USD", "美刀": "USD", "米ドル": "USD", "ドル": "USD",
    "欧元": "EUR", "歐元": "EUR", "ユーロ": "EUR",
    "英镑": "GBP", "英鎊": "GBP", "ポンド": "GBP",
    "港币": "HKD", "港幣": "HKD", "港元": "HKD", "香港ドル": "HKD",
    "新台币": "TWD", "新台幣": "TWD", "台币": "TWD", "台幣": "TWD", "台湾ドル": "TWD",
    "韩元": "KRW", "韓元": "KRW", "韩币": "KRW", "韓幣": "KRW", "ウォン": "KRW",
    "新加坡元": "SGD", "新币": "SGD", "新幣": "SGD", "新元": "SGD",
    "澳元": "AUD", "澳币": "AUD", "澳幣": "AUD", "豪ドル": "AUD",
    "加元": "CAD", "加币": "CAD", "加幣": "CAD", "加拿大元": "CAD",
    "泰铢": "THB", "泰銖": "THB", "バーツ": "THB",
    "马币": "MYR", "馬幣": "MYR", "林吉特": "MYR",
    "越南盾": "VND", "印尼盾": "IDR", "印度卢比": "INR", "卢比": "INR", "盧比": "INR",
    "卢布": "RUB", "盧布": "RUB", "瑞郎": "CHF", "瑞士法郎": "CHF"
  };
  const NL_UNITS_PATTERN = Object.keys(NL_CURRENCY_MAP)
    .sort((a, b) => b.length - a.length)
    .join("|");

  const PRICE_REGEX = new RegExp(
    [
      // Universal suffix: "<number>[k/M/B] <ISO_CODE>" (e.g. "496.08 INR", "1.5k USD", "2.5M VND")
      `(?<iso_suf_num>${NUM_DEC}${SCALE_EN})${HS}(?<iso_suf>\\b(?:${ISO_CODES})\\b)`,
      // Natural-language East Asian amounts (e.g. "1万2000円", "2.5万円", "350美元", "1.5万元", "500港币")
      `(?<nl_num>${NUM_CJK})${HS}(?<nl_unit>${NL_UNITS_PATTERN})`,
      // Explicit JP¥ / JPY
      `(?<jpy_pre>(?:JPY|JP¥|JP￥)${HS})(?<jpy_pre_num>${NUM_DEC}${SCALE_EN})`,
      // Explicit CN¥ / CNY / RMB
      `(?<cny_pre>(?:CNY|RMB|CN¥|CN￥)${HS})(?<cny_pre_num>${NUM_DEC}${SCALE_EN})`,
      // Ambiguous ¥ / ￥ (supports 1.5万 / 2k)
      `(?<yen_sym>[¥￥]${HS})(?<yen_num>${NUM_CJK}${SCALE_EN})`,
      // Symbol & prefix currencies (with optional k/M/B scale)
      `(?<hkd_sym>(?:HK\\$|HKD${HS})${HS})(?<hkd_num>${NUM_STD}${SCALE_EN})`,
      `(?<twd_sym>(?:NT\\$|TWD${HS})${HS})(?<twd_num>${NUM_STD}${SCALE_EN})`,
      `(?<mop_sym>(?:MOP\\$|MOP${HS})${HS})(?<mop_num>${NUM_STD}${SCALE_EN})`,
      `(?<sgd_sym>(?:S\\$|SGD${HS})${HS})(?<sgd_num>${NUM_STD}${SCALE_EN})`,
      `(?<aud_sym>(?:A\\$|AUD${HS})${HS})(?<aud_num>${NUM_STD}${SCALE_EN})`,
      `(?<nzd_sym>(?:NZ\\$|NZD${HS})${HS})(?<nzd_num>${NUM_STD}${SCALE_EN})`,
      `(?<cad_sym>(?:C\\$|CAD${HS})${HS})(?<cad_num>${NUM_STD}${SCALE_EN})`,
      `(?<brl_sym>(?:R\\$|BRL${HS})${HS})(?<brl_num>${NUM_EU}${SCALE_EN})`,
      `(?<mxn_sym>(?:MX\\$|MXN${HS})${HS})(?<mxn_num>${NUM_STD}${SCALE_EN})`,
      `(?<usd_sym>(?:US\\$|USD${HS})${HS})(?<usd_num>${NUM_STD}${SCALE_EN})`,
      `(?<dollar_sym>\\$${HS})(?<dollar_num>${NUM_STD}${SCALE_EN})`,
      `(?<eur_sym>(?:EUR${HS}|€)${HS})(?<eur_num>${NUM_EU}${SCALE_EN})`,
      `(?<gbp_sym>(?:GBP${HS}|£)${HS})(?<gbp_num>${NUM_STD}${SCALE_EN})`,
      `(?<chf_sym>CHF${HS})(?<chf_num>${NUM_CHF}${SCALE_EN})`,
      `(?<krw_sym>(?:KRW${HS}|₩)${HS})(?<krw_num>${NUM_INT}${SCALE_EN})`,
      `(?<thb_sym>(?:THB${HS}|฿)${HS})(?<thb_num>${NUM_STD}${SCALE_EN})`,
      `(?<myr_sym>(?:MYR${HS}|\\bRM${HS}))${HS}(?<myr_num>${NUM_STD}${SCALE_EN})`,
      `(?<vnd_sym>(?:VND${HS}|₫)${HS})(?<vnd_num>${NUM_INT_EU}${SCALE_EN})`,
      `(?<vnd_suf_num>${NUM_INT_EU}${SCALE_EN})${HS}(?<vnd_suf>₫)`,
      `(?<php_sym>(?:PHP${HS}|₱)${HS})(?<php_num>${NUM_STD}${SCALE_EN})`,
      `(?<idr_sym>(?:IDR${HS}|\\bRp\\.?${HS}))${HS}(?<idr_num>${NUM_INT_EU}${SCALE_EN})`,
      `(?<inr_sym>(?:INR${HS}|₹)${HS})(?<inr_num>${NUM_INR}${SCALE_EN})`,
      `(?<rub_sym>(?:RUB${HS}|₽)${HS})(?<rub_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<try_sym>(?:TRY${HS}|₺)${HS})(?<try_num>${NUM_EU}${SCALE_EN})`,
      `(?<aed_sym>AED${HS})(?<aed_num>${NUM_STD}${SCALE_EN})`,
      `(?<sar_sym>SAR${HS})(?<sar_num>${NUM_STD}${SCALE_EN})`,
      `(?<sek_sym>SEK${HS})(?<sek_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<nok_sym>NOK${HS})(?<nok_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<dkk_sym>DKK${HS})(?<dkk_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<kr_pre>\\bkr\\.?${HS})(?<kr_pre_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<kr_suf_num>${NUM_EU_SPACE}${SCALE_EN})${HS}(?<kr_suf>kr\\b\\.?)`
    ].join("|"),
    "g"
  );

  const QUICK_PRICE_HINT = /[¥￥$€£₩円元块塊镑鎊铢銖盾卢盧币幣ドルユーロポンドウォンバーツ฿₫₱₹₽₺]|\bkr\b|JPY|CNY|RMB|USD|EUR|GBP|HKD|TWD|MOP|SGD|AUD|NZD|CAD|CHF|KRW|THB|MYR|RM\s*\d|VND|PHP|IDR|Rp\.?\s*\d|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK/i;

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
    "CODE", "PRE", "KBD", "SAMP", "SVG", "MATH"
  ]);

  let currentSettings = null;
  let currentRates = null;
  let hoverTimer = null;
  let tooltipEl = null;
  let pinnedBySelection = false;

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
    let cleaned = raw.trim().replace(/[\s']/g, "");

    // Handle East Asian compound units: e.g. "1万2000" -> 12000, "2.5万" -> 25000, "1.2億" -> 120000000
    const cjkMatch = cleaned.match(/^(\d+(?:\.\d+)?)([万萬億亿])(\d{1,4})?$/);
    if (cjkMatch) {
      const major = parseFloat(cjkMatch[1]);
      const unitMult = cjkMatch[2] === "億" || cjkMatch[2] === "亿" ? 1e8 : 1e4;
      const tail = cjkMatch[3] ? parseFloat(cjkMatch[3]) : 0;
      return major * unitMult + tail;
    }

    // Handle Western scale suffix: k/K (1e3), M/m (1e6), B/b (1e9)
    let mult = 1;
    const scaleMatch = cleaned.match(/^(.+?)([kKmMbB])$/);
    if (scaleMatch) {
      cleaned = scaleMatch[1];
      const s = scaleMatch[2].toLowerCase();
      mult = s === "k" ? 1e3 : s === "m" ? 1e6 : 1e9;
    }

    // European decimal comma (e.g. 25,50 or 1299,50 or 1.299,99)
    if (/^\d+(?:\.\d{3})*,\d{1,2}$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "").replace(",", ".")) * mult;
    }
    // Dot-grouped integer without decimals (e.g. Rp 150.000 or 1.299.000 VND)
    if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "")) * mult;
    }
    return parseFloat(cleaned.replace(/,/g, "")) * mult;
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
    if (g.nl_num && g.nl_unit) {
      const code = NL_CURRENCY_MAP[g.nl_unit];
      if (code) return { code, amount: parseNumber(g.nl_num) };
    }
    if (g.jpy_pre_num) return { code: "JPY", amount: parseNumber(g.jpy_pre_num) };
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

  function showTooltip(clientX, clientY, sourceItem, interactive = false) {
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
        <span class="scc-tt-src">${srcFlag} ${sourceItem.amount.toLocaleString("en-US")} ${sourceItem.code}</span>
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
          try {
            await navigator.clipboard.writeText(row.dataset.copy);
            const valEl = row.querySelector(".scc-tt-val");
            const orig = valEl.textContent;
            valEl.textContent = t ? t("copied", langPref) : "Copied";
            setTimeout(() => {
              if (valEl.isConnected) valEl.textContent = orig;
            }, 900);
          } catch {}
        });
      });
    }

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

  function extractPriceFromText(str, cursorPos = -1) {
    if (!str || !QUICK_PRICE_HINT.test(str)) return null;
    const ambig = detectAmbiguousCurrencies();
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
      const ambig = detectAmbiguousCurrencies();
      PRICE_REGEX.lastIndex = 0;
      for (const m of text.matchAll(PRICE_REGEX)) {
        const resolved = resolveMatch(m, ambig);
        if (!resolved || !Number.isFinite(resolved.amount) || resolved.amount <= 0) continue;
        if (isPointOverTextSlice(textNode, m.index, m.index + m[0].length, clientX, clientY)) {
          return resolved;
        }
      }
    }

    // 2. Split-tag price fallback (e.g. <span>¥</span><span>3,980</span>):
    // Only trigger when cursor is physically over a short numeric/currency-symbol text node
    if (trimmed.length <= 24 && /[\d¥￥$€£₩円฿₫₱₹₽₺]/.test(trimmed)) {
      if (!isPointOverTextSlice(textNode, 0, text.length, clientX, clientY)) {
        return null;
      }
      const STOP_BOUNDARY = new Set(["TR", "TBODY", "THEAD", "TABLE", "UL", "OL", "SECTION", "ARTICLE", "MAIN", "BODY"]);
      let node = target;
      for (let depth = 0; node && depth < 2; depth++, node = node.parentElement) {
        if (shouldSkipElement(node) || STOP_BOUNDARY.has(node.tagName)) break;
        const containerText = (node.innerText || node.textContent || "").trim();
        if (containerText.length > 0 && containerText.length <= 60) {
          const hit = extractPriceFromText(containerText, -1);
          if (hit) return hit;
        } else if (containerText.length > 60) {
          break;
        }
      }
    }

    return null;
  }

  function handleMouseMove(e) {
    if (!isContextValid()) {
      hideTooltip();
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
      hideTooltip();
      return;
    }
    if (tooltipEl && (e.target === tooltipEl || tooltipEl.contains(e.target))) return;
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
      const raw = (sel?.toString() || "").trim();
      if (!raw || raw.length > 80) {
        if (pinnedBySelection) hideTooltip();
        return;
      }
      const item = extractPriceFromText(raw, -1);
      if (item) {
        let x = e.clientX;
        let y = e.clientY;
        try {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (rect && (rect.width > 0 || rect.height > 0)) {
            x = rect.right;
            y = rect.bottom;
          }
        } catch {}
        pinnedBySelection = true;
        showTooltip(x, y, item, true);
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
  document.addEventListener("scroll", hideTooltip, { passive: true });
  document.addEventListener("mouseleave", () => {
    if (!pinnedBySelection) hideTooltip();
  });

  // Instant bootstrap from sync + local storage
  try {
    if (isContextValid()) {
      chrome.storage.sync.get("settings", (syncRes) => {
        if (!chrome.runtime.lastError && syncRes?.settings) {
          currentSettings = syncRes.settings;
        }
      });
      chrome.storage.local.get("ratesCache", (localRes) => {
        if (!chrome.runtime.lastError && localRes?.ratesCache?.rates) {
          currentRates = localRes.ratesCache.rates;
        }
      });

      chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        currentSettings = res.settings;
        currentRates = res.ratesCache?.rates || currentRates;
      });
    }
  } catch {}

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.settings) {
      currentSettings = changes.settings.newValue;
      if (!currentSettings?.enabled || detectHostMode() === "ignore") hideTooltip();
    }
    if (area === "local" && changes.ratesCache) {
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
