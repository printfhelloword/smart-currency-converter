const { CURRENCIES, CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA;
const { SUPPORTED_LANGS, resolveLang, t, currencyName } = globalThis.SCC_I18N;

const versionBadge = document.getElementById("versionBadge");
const baseCurrency = document.getElementById("baseCurrency");
const clearBtn = document.getElementById("clearBtn");
const exprInput = document.getElementById("exprInput");
const exprPreview = document.getElementById("exprPreview");
const resultList = document.getElementById("resultList");
const selectedCount = document.getElementById("selectedCount");
const filterInput = document.getElementById("filterInput");
const pickerGrid = document.getElementById("pickerGrid");
const rateStatus = document.getElementById("rateStatus");
const langSelect = document.getElementById("langSelect");
const refreshBtn = document.getElementById("refreshBtn");

let state = null;

function getLangPref() {
  return state?.settings?.language || "auto";
}

function tr(key, vars) {
  return t(key, getLangPref(), vars);
}

function cName(code) {
  return currencyName(code, getLangPref());
}

function evalSafeExpression(input) {
  const cleaned = String(input || "").replace(/,/g, "").replace(/\s+/g, "");
  if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) return NaN;
  const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens) return NaN;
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
      if (tokens[pos] === ")") pos++;
      return val;
    }
    const num = parseFloat(tokens[pos++]);
    return Number.isFinite(num) ? num : NaN;
  }

  const result = parseExpr();
  return pos === tokens.length && Number.isFinite(result) ? result : NaN;
}

function parseSelectedText(raw) {
  if (!raw) return null;
  const text = raw.trim();
  const numMatch = text.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/);
  if (!numMatch) return null;
  const amount = numMatch[0].replace(/,/g, "");
  let code = null;
  const isoMatch = text.match(/\b(CNY|RMB|JPY|USD|EUR|GBP|HKD|TWD|MOP|KRW|SGD|AUD|NZD|CAD|CHF|THB|MYR|VND|PHP|IDR|INR|RUB|TRY|BRL|MXN|AED|SAR|SEK|NOK|DKK)\b/i);
  if (isoMatch) {
    const up = isoMatch[1].toUpperCase();
    code = up === "RMB" ? "CNY" : up;
  } else if (/JP¥|円/i.test(text)) code = "JPY";
  else if (/CN¥/i.test(text)) code = "CNY";
  else if (/HK\$/i.test(text)) code = "HKD";
  else if (/NT\$/i.test(text)) code = "TWD";
  else if (/US\$|\$/i.test(text)) code = "USD";
  else if (/€/.test(text)) code = "EUR";
  else if (/£/.test(text)) code = "GBP";
  else if (/₩/.test(text)) code = "KRW";
  else if (/฿/.test(text)) code = "THB";
  else if (/₹/.test(text)) code = "INR";
  else if (/[¥￥]/.test(text)) code = state?.settings?.symbolDefaults?.yen || "JPY";
  return { amount, code };
}

function formatTime(ts, source) {
  if (!ts || source === "fallback") return tr("ratesFallback");
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return tr("ratesUpdated", { time: `${hh}:${mm}` });
}

function getTargets() {
  const list = state?.settings?.targetCurrencies;
  return Array.isArray(list) && list.length ? list : DEFAULT_TARGETS;
}

async function saveSettings(patch) {
  const next = { ...state.settings, ...patch };
  state.settings = next;
  await chrome.storage.sync.set({ settings: next });
}

function populateBaseCurrency() {
  const prev = baseCurrency.value || "JPY";
  baseCurrency.innerHTML = CURRENCIES.map(
    (c) => `<option value="${c.code}">${c.flag} ${c.code} · ${cName(c.code)}</option>`
  ).join("");
  baseCurrency.value = prev;
}

function applyI18n() {
  document.documentElement.lang = resolveLang(getLangPref());
  document.title = `${tr("calcTitle")} - ${tr("appName")}`;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = tr(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = tr(el.dataset.i18nPlaceholder);
  });
  langSelect.innerHTML = SUPPORTED_LANGS.map((l) => {
    const label = l.code === "auto" ? tr("langAuto") : l.label;
    return `<option value="${l.code}">${label}</option>`;
  }).join("");
  langSelect.value = getLangPref();
  populateBaseCurrency();
  renderPicker();
  renderResults();
  rateStatus.textContent = formatTime(state?.ratesCache?.updatedAt, state?.ratesCache?.source);
}

function renderResults() {
  const rates = state?.ratesCache?.rates;
  if (!rates) return;

  const raw = exprInput.value.trim();
  const val = evalSafeExpression(raw);
  const hasOp = /[+\-*/()]/.test(raw);
  exprPreview.textContent =
    hasOp && Number.isFinite(val) ? `= ${val.toLocaleString("en-US", { maximumFractionDigits: 4 })}` : "";

  const from = baseCurrency.value;
  const targets = getTargets().filter((c) => c !== from);
  const list = targets.length ? targets : getTargets();

  if (!Number.isFinite(val)) {
    resultList.innerHTML = `<div class="muted">${tr("invalidExpr")}</div>`;
    return;
  }

  resultList.innerHTML = list
    .map((to) => {
      const fromR = rates[from];
      const toR = rates[to];
      if (!fromR || !toR) return "";
      const converted = (val / fromR) * toR;
      const unitRate = toR / fromR;
      const m = CURRENCY_MAP[to];
      const moneyStr = formatMoney(converted, to);
      return `
        <div class="result-row">
          <div class="res-left" data-set-base="${to}" title="${tr("clickToSetBase", { code: to })}">
            <span class="res-flag">${m?.flag || ""}</span>
            <div>
              <div class="res-code">${to}</div>
              <div class="res-name">${cName(to)}</div>
            </div>
          </div>
          <div class="res-right" data-copy="${moneyStr}" title="${tr("clickToCopy")}">
            <div class="res-val">${moneyStr}</div>
            <div class="res-rate">1 ${from} ≈ ${unitRate.toFixed(4)} ${to}</div>
          </div>
        </div>
      `;
    })
    .join("");

  resultList.querySelectorAll("[data-set-base]").forEach((el) => {
    el.addEventListener("click", () => {
      baseCurrency.value = el.dataset.setBase;
      renderResults();
    });
  });

  resultList.querySelectorAll("[data-copy]").forEach((el) => {
    el.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(el.dataset.copy);
        const valNode = el.querySelector(".res-val");
        const orig = valNode.textContent;
        valNode.textContent = tr("copied");
        setTimeout(() => (valNode.textContent = orig), 900);
      } catch {}
    });
  });
}

function renderPicker() {
  const targets = getTargets();
  selectedCount.textContent = tr("selectedCount", { count: targets.length });
  const q = filterInput.value.trim().toLowerCase();
  const filtered = CURRENCIES.filter((c) => {
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      cName(c.code).toLowerCase().includes(q)
    );
  });

  pickerGrid.innerHTML = filtered
    .map((c) => {
      const active = targets.includes(c.code) ? "active" : "";
      const localized = cName(c.code);
      return `
        <button type="button" class="pick-btn ${active}" data-code="${c.code}" title="${c.code} ${localized}">
          <span>${c.flag}</span>
          <span>${c.code}</span>
          <span class="muted">${localized}</span>
        </button>
      `;
    })
    .join("");

  pickerGrid.querySelectorAll(".pick-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.dataset.code;
      const cur = getTargets();
      let next;
      if (cur.includes(code)) {
        if (cur.length <= 1) return;
        next = cur.filter((c) => c !== code);
      } else {
        next = [...cur, code];
      }
      await saveSettings({ targetCurrencies: next });
      renderPicker();
      renderResults();
    });
  });
}

function applyPendingCalc(pending) {
  if (!pending?.rawText) return;
  const parsed = parseSelectedText(pending.rawText);
  if (!parsed) return;
  if (parsed.code && CURRENCY_MAP[parsed.code]) {
    baseCurrency.value = parsed.code;
  }
  exprInput.value = parsed.amount;
  renderResults();
}

async function init() {
  versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
  langSelect.innerHTML = SUPPORTED_LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");

  state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  applyI18n();

  const { pendingCalc } = await chrome.storage.local.get("pendingCalc");
  if (pendingCalc && Date.now() - pendingCalc.ts < 60000) {
    applyPendingCalc(pendingCalc);
    await chrome.storage.local.remove("pendingCalc");
  }
}

baseCurrency.addEventListener("change", renderResults);
exprInput.addEventListener("input", renderResults);
filterInput.addEventListener("input", renderPicker);

langSelect.addEventListener("change", async () => {
  await saveSettings({ language: langSelect.value });
  applyI18n();
});

clearBtn.addEventListener("click", () => {
  exprInput.value = "";
  exprInput.focus();
  renderResults();
});

document.querySelectorAll("[data-quick]").forEach((btn) => {
  btn.addEventListener("click", () => {
    exprInput.value = btn.dataset.quick;
    renderResults();
  });
});

document.querySelectorAll("[data-op]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const cur = exprInput.value.trim() || "0";
    exprInput.value = `${cur}${btn.dataset.op}`;
    renderResults();
  });
});

refreshBtn.addEventListener("click", async () => {
  refreshBtn.disabled = true;
  rateStatus.textContent = tr("ratesRefreshing");
  const res = await chrome.runtime.sendMessage({ type: "REFRESH_RATES" });
  state.ratesCache = res.ratesCache;
  rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
  renderResults();
  refreshBtn.disabled = false;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.settings?.newValue) {
    state.settings = changes.settings.newValue;
    applyI18n();
  }
  if (area === "local") {
    if (changes.ratesCache?.newValue) {
      state.ratesCache = changes.ratesCache.newValue;
      rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
      renderResults();
    }
    if (changes.pendingCalc?.newValue) {
      applyPendingCalc(changes.pendingCalc.newValue);
      chrome.storage.local.remove("pendingCalc");
    }
  }
});

init();
