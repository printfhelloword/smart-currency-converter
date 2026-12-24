// Shared price parser, safe expression evaluator, and settings storage helper
(() => {
  // Standard number: require at least one separator (+) for grouped branch so 4+ digit ungrouped numbers (e.g. $2899) are never truncated
  // Allow up to 6 fractional digits so small prices ($0.005) and scaled prices ($1.125M) are never truncated
  const NUM_STD = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?`;
  const NUM_DEC = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?`;
  const NUM_INT = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)`;
  const NUM_EU = String.raw`(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{1,6})?`;
  const NUM_EU_SPACE = String.raw`(?:\d{1,3}(?:[., \u00A0\u202F]\d{3})+|\d+)(?:[.,]\d{1,6})?`;
  const NUM_CHF = String.raw`(?:\d{1,3}(?:[',. \u00A0\u202F]\d{3})+|\d+)(?:[.,]\d{1,6})?`;
  const NUM_INT_EU = String.raw`(?:\d{1,3}(?:[., \u00A0\u202F]\d{3})+|\d+)`;
  const NUM_INR = String.raw`(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,6})?`;
  // Optional Western scale suffix (k/K, M/m, B/b) & East Asian compound Wan/Yi (e.g. 1亿5000万, 1万2000, 3万5, 2.5万, 1.2億)
  const SCALE_EN = String.raw`(?:\s*[kKmMbB]\b)?`;
  const NUM_CJK = String.raw`(?:\d+[億亿]\d+(?:\.\d+)?[万萬]|\d+[万萬億亿]\d{1,4}|\d+(?:\.\d+)?[万萬億亿]|${NUM_DEC})`;
  // Inline horizontal space only (never cross newlines when pairing a currency code with a number)
  const HS = String.raw`[ \t\u00A0\u202F]*`;
  // Left boundary for letter-based prefixes/symbols so words like COSTS$100, DISCOUNT$50, COUNTRY 50, AutoCAD 2025 never false-match
  const LB = String.raw`(?<![A-Za-z])`;
  const ISO_CODES =
    "CNY|RMB|JPY|USD|EUR|GBP|HKD|TWD|MOP|KRW|SGD|AUD|NZD|CAD|CHF|THB|MYR|VND|PHP|IDR|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK";

  const NL_CURRENCY_MAP = {
    "元": "CNY", "块": "CNY", "塊": "CNY", "人民币": "CNY", "人民幣": "CNY", "人民元": "CNY",
    "日元": "JPY", "日圆": "JPY", "日圓": "JPY", "日币": "JPY", "日幣": "JPY", "円": "JPY",
    "美元": "USD", "美金": "USD", "美刀": "USD", "米ドル": "USD", "ドル": "USD",
    "欧元": "EUR", "歐元": "EUR", "ユーロ": "EUR",
    "英镑": "GBP", "英鎊": "GBP", "ポンド": "GBP",
    "港币": "HKD", "港幣": "HKD", "港元": "HKD", "香港ドル": "HKD",
    "新台币": "TWD", "新台幣": "TWD", "台币": "TWD", "台幣": "TWD", "台湾ドル": "TWD",
    "韩元": "KRW", "韓元": "KRW", "韩币": "KRW", "韓幣": "KRW", "ウォン": "KRW", "원": "KRW",
    "新加坡元": "SGD", "新币": "SGD", "新幣": "SGD", "新元": "SGD",
    "澳元": "AUD", "澳币": "AUD", "澳幣": "AUD", "豪ドル": "AUD",
    "加元": "CAD", "加币": "CAD", "加幣": "CAD", "加拿大元": "CAD",
    "泰铢": "THB", "泰銖": "THB", "バーツ": "THB",
    "马币": "MYR", "馬幣": "MYR", "林吉特": "MYR",
    "越南盾": "VND", "印尼盾": "IDR", "印度卢比": "INR", "卢比": "INR", "盧比": "INR",
    "卢布": "RUB", "盧布": "RUB", "瑞郎": "CHF", "瑞士法郎": "CHF"
  };

  // Single-character Chinese currency words ("元", "块", "塊") frequently appear inside non-currency words
  // (e.g. "3元组", "5元器件", "2024元旦", "2块砖"). Require they are not immediately followed by a Han character
  // unless it starts a common price qualifier or e-commerce phrase.
  const SINGLE_CN_UNITS = new Set(["元", "块", "塊"]);
  const CN_UNIT_BOUNDARY = String.raw`(?!(?!(?:整|起|左右|以上|以下|以内|以內|每人|每份|每月|每年|人民|钱|錢|券|优惠|優惠|红包|紅包|包邮|包郵|到手|立减|立減|代金|抵扣|运费|運費|一[斤个個份天月年次张張件盒箱瓶杯碗]))[\u4e00-\u9fff])`;

  const NL_MULTI_UNITS_PATTERN = Object.keys(NL_CURRENCY_MAP)
    .filter((k) => !SINGLE_CN_UNITS.has(k))
    .sort((a, b) => b.length - a.length)
    .join("|");
  const NL_SINGLE_CN_PATTERN = `(?:元|块|塊)${CN_UNIT_BOUNDARY}`;
  const NL_UNITS_PATTERN = `${NL_MULTI_UNITS_PATTERN}|${NL_SINGLE_CN_PATTERN}`;

  const PRICE_REGEX = new RegExp(
    [
      // Universal suffix: "<number>[k/M/B] <ISO_CODE>" (e.g. "496.08 INR", "1.5k USD", "2.5M VND")
      `(?<iso_suf_num>${NUM_DEC}${SCALE_EN})${HS}(?<iso_suf>\\b(?:${ISO_CODES})\\b)`,
      // Natural-language East Asian amounts (e.g. "1亿5000万元", "1万2000円", "3万5元", "15,000원", "100块钱")
      `(?<nl_num>${NUM_CJK})${HS}(?<nl_unit>${NL_UNITS_PATTERN})`,
      // Explicit JP¥ / JPY
      `(?<jpy_pre>${LB}(?:JPY|JP¥|JP￥)${HS})(?<jpy_pre_num>${NUM_DEC}${SCALE_EN})`,
      // Explicit CN¥ / CNY / RMB
      `(?<cny_pre>${LB}(?:CNY|RMB|CN¥|CN￥)${HS})(?<cny_pre_num>${NUM_DEC}${SCALE_EN})`,
      // Ambiguous ¥ / ￥ (supports 1.5万 / 2k and optional explicit trailing 元/块/円)
      `(?<yen_sym>[¥￥]${HS})(?<yen_num>${NUM_CJK}${SCALE_EN})(?<yen_unit>(?:元|块|塊)${CN_UNIT_BOUNDARY}|円)?`,
      // Symbol & prefix currencies (all letter prefixes protected by left word boundary LB)
      `(?<hkd_sym>${LB}(?:HK\\$|HKD${HS})${HS})(?<hkd_num>${NUM_STD}${SCALE_EN})`,
      `(?<twd_sym>${LB}(?:NT\\$|TWD${HS})${HS})(?<twd_num>${NUM_STD}${SCALE_EN})`,
      `(?<mop_sym>${LB}(?:MOP\\$|MOP${HS})${HS})(?<mop_num>${NUM_STD}${SCALE_EN})`,
      `(?<sgd_sym>${LB}(?:SG?\\$|SGD${HS})${HS})(?<sgd_num>${NUM_STD}${SCALE_EN})`,
      `(?<aud_sym>${LB}(?:AUS?\\$|A\\$|AUD${HS})${HS})(?<aud_num>${NUM_STD}${SCALE_EN})`,
      `(?<nzd_sym>${LB}(?:NZ\\$|NZD${HS})${HS})(?<nzd_num>${NUM_STD}${SCALE_EN})`,
      `(?<cad_sym>${LB}(?:CAD?\\$|C\\$|CAD${HS})${HS})(?<cad_num>${NUM_STD}${SCALE_EN})`,
      `(?<brl_sym>${LB}(?:R\\$|BRL${HS})${HS})(?<brl_num>${NUM_EU}${SCALE_EN})`,
      `(?<mxn_sym>${LB}(?:MX\\$|MXN${HS})${HS})(?<mxn_num>${NUM_STD}${SCALE_EN})`,
      `(?<usd_sym>${LB}(?:US\\$|USD${HS})${HS})(?<usd_num>${NUM_STD}${SCALE_EN})`,
      `(?<dollar_sym>\\$${HS})(?<dollar_num>${NUM_STD}${SCALE_EN})`,
      `(?<eur_sym>(?:${LB}EUR${HS}|€)${HS})(?<eur_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<eur_suf_num>${NUM_EU_SPACE}${SCALE_EN})${HS}(?<eur_suf>€)`,
      `(?<gbp_sym>(?:${LB}GBP${HS}|£)${HS})(?<gbp_num>${NUM_STD}${SCALE_EN})`,
      `(?<chf_sym>${LB}CHF${HS})(?<chf_num>${NUM_CHF}${SCALE_EN})`,
      `(?<krw_sym>(?:${LB}KRW${HS}|₩)${HS})(?<krw_num>${NUM_INT}${SCALE_EN})`,
      `(?<krw_suf_num>${NUM_INT}${SCALE_EN})${HS}(?<krw_suf>₩)`,
      `(?<thb_sym>(?:${LB}THB${HS}|฿)${HS})(?<thb_num>${NUM_STD}${SCALE_EN})`,
      `(?<myr_sym>${LB}(?:MYR${HS}|RM${HS}))${HS}(?<myr_num>${NUM_STD}${SCALE_EN})`,
      `(?<vnd_sym>(?:${LB}VND${HS}|₫)${HS})(?<vnd_num>${NUM_INT_EU}${SCALE_EN})`,
      `(?<vnd_suf_num>${NUM_INT_EU}${SCALE_EN})${HS}(?<vnd_suf>₫)`,
      `(?<php_sym>(?:${LB}PHP${HS}|₱)${HS})(?<php_num>${NUM_STD}${SCALE_EN})`,
      `(?<idr_sym>${LB}(?:IDR${HS}|[rR][pP]\\.?${HS}))${HS}(?<idr_num>${NUM_INT_EU}${SCALE_EN})`,
      `(?<inr_sym>(?:${LB}INR${HS}|₹)${HS})(?<inr_num>${NUM_INR}${SCALE_EN})`,
      `(?<rub_sym>(?:${LB}RUB${HS}|₽)${HS})(?<rub_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<rub_suf_num>${NUM_EU_SPACE}${SCALE_EN})${HS}(?<rub_suf>₽)`,
      `(?<try_sym>(?:${LB}TRY${HS}|₺)${HS})(?<try_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<try_suf_num>${NUM_EU_SPACE}${SCALE_EN})${HS}(?<try_suf>₺)`,
      `(?<aed_sym>${LB}AED${HS})(?<aed_num>${NUM_STD}${SCALE_EN})`,
      `(?<sar_sym>${LB}SAR${HS})(?<sar_num>${NUM_STD}${SCALE_EN})`,
      `(?<sek_sym>${LB}SEK${HS})(?<sek_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<nok_sym>${LB}NOK${HS})(?<nok_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<dkk_sym>${LB}DKK${HS})(?<dkk_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<kr_pre>${LB}[kK][rR]\\.?${HS})(?<kr_pre_num>${NUM_EU_SPACE}${SCALE_EN})`,
      `(?<kr_suf_num>${NUM_EU_SPACE}${SCALE_EN})${HS}(?<kr_suf>[kK][rR]\\b\\.?)`
    ].join("|"),
    "g"
  );

  const QUICK_PRICE_HINT =
    /[¥￥$€£₩円元块塊镑鎊铢銖盾卢盧币幣원ドルユーロポンドウォンバーツ฿₫₱₹₽₺]|\bkr\b|JPY|CNY|RMB|USD|EUR|GBP|HKD|TWD|MOP|SGD|AUD|NZD|CAD|CHF|KRW|THB|MYR|RM\s*\d|VND|PHP|IDR|Rp\.?\s*\d|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK/i;

  // Currencies where a single dot followed by 3 digits (e.g. "Rp 150.000", "1.500 €", "150.000 ₫")
  // commonly denotes a thousands separator (never applied to "0.xxx" or scaled numbers like "1.255k").
  const DOT_THOUSANDS_CODES = new Set(["IDR", "VND", "EUR", "BRL", "TRY", "RUB", "SEK", "NOK", "DKK"]);

  function parseNumber(raw, opts = {}) {
    if (!raw) return NaN;
    let cleaned = String(raw).trim().replace(/[\s\u00A0\u202F']/g, "");

    // Handle nested East Asian compound units: e.g. "1亿5000万" -> 150000000
    const yiWanMatch = cleaned.match(/^(\d+)[億亿](\d+(?:\.\d+)?)[万萬]$/);
    if (yiWanMatch) {
      return parseInt(yiWanMatch[1], 10) * 1e8 + parseFloat(yiWanMatch[2]) * 1e4;
    }

    // Handle East Asian compound units:
    // - "1万2000" -> 12000, "1万0500" -> 10500
    // - "3万5" -> 35000, "3万55" -> 35500
    // - "2.5万" -> 25000, "1.2億" -> 120000000, "1亿2" -> 120000000
    const cjkMatch = cleaned.match(/^(\d+(?:\.\d+)?)([万萬億亿])(\d{1,4})?$/);
    if (cjkMatch) {
      const major = parseFloat(cjkMatch[1]);
      const isYi = cjkMatch[2] === "億" || cjkMatch[2] === "亿";
      const unitMult = isYi ? 1e8 : 1e4;
      const unitDigits = isYi ? 8 : 4;
      const tailStr = cjkMatch[3] || "";
      let tail = 0;
      if (tailStr) {
        const tailVal = parseInt(tailStr, 10);
        if (tailStr.startsWith("0") || tailStr.length === unitDigits) {
          tail = tailVal;
        } else {
          tail = tailVal * Math.pow(10, unitDigits - tailStr.length);
        }
      }
      return major * unitMult + tail;
    }

    // Handle Western scale suffix: k/K (1e3), M/m (1e6), B/b (1e9)
    let mult = 1;
    let hasScale = false;
    const scaleMatch = cleaned.match(/^(.+?)([kKmMbB])$/);
    if (scaleMatch) {
      cleaned = scaleMatch[1];
      const s = scaleMatch[2].toLowerCase();
      mult = s === "k" ? 1e3 : s === "m" ? 1e6 : 1e9;
      hasScale = true;
    }

    // European decimal comma (e.g. 25,50 or 1299,50 or 1.299,99)
    if (/^\d+(?:\.\d{3})*,\d{1,2}$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "").replace(",", ".")) * mult;
    }
    // Multiple dot groups (e.g. "1.299.000") are unambiguously thousands separators
    if (/^[1-9]\d{0,2}(?:\.\d{3}){2,}$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "")) * mult;
    }
    // Single dot group (e.g. "150.000"): ONLY treat as thousands separator for dot-grouped currencies
    // and NEVER for leading-zero decimals ("0.500") or scaled numbers ("1.255k")
    if (!hasScale && opts.dotThousands && /^[1-9]\d{0,2}\.\d{3}$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, "")) * mult;
    }
    return parseFloat(cleaned.replace(/,/g, "")) * mult;
  }

  function resolveMatch(match, ambigOrGetter) {
    const g = match?.groups;
    if (!g) return null;
    const getAmbig = () =>
      (typeof ambigOrGetter === "function" ? ambigOrGetter() : ambigOrGetter) || {
        yen: "CNY",
        dollar: "USD",
        krone: "SEK"
      };
    const p = (numStr, code) => ({
      code,
      amount: parseNumber(numStr, { dotThousands: DOT_THOUSANDS_CODES.has(code) })
    });

    if (g.iso_suf_num && g.iso_suf) {
      const code = g.iso_suf.toUpperCase() === "RMB" ? "CNY" : g.iso_suf.toUpperCase();
      return p(g.iso_suf_num, code);
    }
    if (g.nl_num && g.nl_unit) {
      const code = NL_CURRENCY_MAP[g.nl_unit];
      if (code) return p(g.nl_num, code);
    }
    if (g.jpy_pre_num) return p(g.jpy_pre_num, "JPY");
    if (g.cny_pre_num) return p(g.cny_pre_num, "CNY");
    if (g.yen_num) {
      if (g.yen_unit === "円") return p(g.yen_num, "JPY");
      if (g.yen_unit) return p(g.yen_num, "CNY");
      return p(g.yen_num, getAmbig().yen || "CNY");
    }
    if (g.hkd_num) return p(g.hkd_num, "HKD");
    if (g.twd_num) return p(g.twd_num, "TWD");
    if (g.mop_num) return p(g.mop_num, "MOP");
    if (g.sgd_num) return p(g.sgd_num, "SGD");
    if (g.aud_num) return p(g.aud_num, "AUD");
    if (g.nzd_num) return p(g.nzd_num, "NZD");
    if (g.cad_num) return p(g.cad_num, "CAD");
    if (g.brl_num) return p(g.brl_num, "BRL");
    if (g.mxn_num) return p(g.mxn_num, "MXN");
    if (g.usd_num) return p(g.usd_num, "USD");
    if (g.dollar_num) return p(g.dollar_num, getAmbig().dollar || "USD");
    if (g.eur_num) return p(g.eur_num, "EUR");
    if (g.eur_suf_num) return p(g.eur_suf_num, "EUR");
    if (g.gbp_num) return p(g.gbp_num, "GBP");
    if (g.chf_num) return p(g.chf_num, "CHF");
    if (g.krw_num) return p(g.krw_num, "KRW");
    if (g.krw_suf_num) return p(g.krw_suf_num, "KRW");
    if (g.thb_num) return p(g.thb_num, "THB");
    if (g.myr_num) return p(g.myr_num, "MYR");
    if (g.vnd_num) return p(g.vnd_num, "VND");
    if (g.vnd_suf_num) return p(g.vnd_suf_num, "VND");
    if (g.php_num) return p(g.php_num, "PHP");
    if (g.idr_num) return p(g.idr_num, "IDR");
    if (g.inr_num) return p(g.inr_num, "INR");
    if (g.rub_num) return p(g.rub_num, "RUB");
    if (g.rub_suf_num) return p(g.rub_suf_num, "RUB");
    if (g.try_num) return p(g.try_num, "TRY");
    if (g.try_suf_num) return p(g.try_suf_num, "TRY");
    if (g.aed_num) return p(g.aed_num, "AED");
    if (g.sar_num) return p(g.sar_num, "SAR");
    if (g.sek_num) return p(g.sek_num, "SEK");
    if (g.nok_num) return p(g.nok_num, "NOK");
    if (g.dkk_num) return p(g.dkk_num, "DKK");
    if (g.kr_pre_num) return p(g.kr_pre_num, getAmbig().krone || "SEK");
    if (g.kr_suf_num) return p(g.kr_suf_num, getAmbig().krone || "SEK");
    return null;
  }

  function extractPriceFromText(str, ambigOrGetter, cursorPos = -1) {
    if (!str || !QUICK_PRICE_HINT.test(str)) return null;
    let cachedAmbig = null;
    const lazyAmbig = () => {
      if (!cachedAmbig) {
        cachedAmbig = typeof ambigOrGetter === "function" ? ambigOrGetter() : ambigOrGetter;
      }
      return cachedAmbig;
    };

    PRICE_REGEX.lastIndex = 0;
    const matches = [];
    for (const m of str.matchAll(PRICE_REGEX)) {
      const resolved = resolveMatch(m, lazyAmbig);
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

  function evalSafeExpression(input) {
    const cleaned = String(input || "")
      .replace(/[×✕]/g, "*")
      .replace(/÷/g, "/")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/＋/g, "+")
      .replace(/[－—]/g, "-")
      .replace(/,/g, "")
      .replace(/\s+/g, "");
    if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) return NaN;
    const tokens = cleaned.match(/\d+(?:\.\d+)?|\.\d+|[+\-*/()]/g);
    if (!tokens || tokens.join("") !== cleaned) return NaN;
    let pos = 0;

    function parseExpr() {
      let val = parseTerm();
      while (tokens[pos] === "+" || tokens[pos] === "-") {
        const op = tokens[pos++];
        const rhs = parseTerm();
        val = op === "+" ? val + rhs : val - rhs;
      }
      return val;
    }

    function parseTerm() {
      let val = parseFactor();
      while (tokens[pos] === "*" || tokens[pos] === "/") {
        const op = tokens[pos++];
        const rhs = parseFactor();
        val = op === "*" ? val * rhs : val / rhs;
      }
      return val;
    }

    function parseFactor() {
      if (tokens[pos] === "+") { pos++; return parseFactor(); }
      if (tokens[pos] === "-") { pos++; return -parseFactor(); }
      if (tokens[pos] === "(") {
        pos++;
        const val = parseExpr();
        if (tokens[pos] !== ")") return NaN;
        pos++;
        return val;
      }
      if (pos >= tokens.length) return NaN;
      const num = parseFloat(tokens[pos++]);
      return Number.isFinite(num) ? num : NaN;
    }

    const result = parseExpr();
    return pos === tokens.length && Number.isFinite(result) ? result : NaN;
  }

  function formatRateTime(ts, source, tr) {
    if (!ts || source === "fallback") return tr("ratesFallback");
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return tr("ratesUpdated", { time: `${hh}:${mm}` });
  }

  async function saveSettingsSafe(nextSettings) {
    const payload = { ...nextSettings, _updatedAt: Date.now() };
    try {
      await chrome.storage.sync.set({ settings: payload });
      try {
        await chrome.storage.local.remove("settingsFallback");
      } catch {}
      return { ok: true, area: "sync" };
    } catch (err) {
      console.warn("[SCC] storage.sync.set failed, falling back to local:", err);
      try {
        await chrome.storage.local.set({ settingsFallback: payload });
        return { ok: true, area: "local", error: err };
      } catch (localErr) {
        console.warn("[SCC] storage.local.set fallback also failed:", localErr);
        return { ok: false, area: "none", error: localErr };
      }
    }
  }

  globalThis.SCC_SHARED = {
    NL_CURRENCY_MAP,
    PRICE_REGEX,
    QUICK_PRICE_HINT,
    parseNumber,
    resolveMatch,
    extractPriceFromText,
    evalSafeExpression,
    formatRateTime,
    saveSettingsSafe
  };
})();
