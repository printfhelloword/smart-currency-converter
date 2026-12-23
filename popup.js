const { CURRENCIES, CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA;

const versionBadge = document.getElementById("versionBadge");
const hostLabel = document.getElementById("hostLabel");
const enabledToggle = document.getElementById("enabledToggle");
const targetCount = document.getElementById("targetCount");
const selectedChips = document.getElementById("selectedChips");
const currencySearch = document.getElementById("currencySearch");
const currencyGrid = document.getElementById("currencyGrid");
const detectBadge = document.getElementById("detectBadge");
const siteCurrencySelect = document.getElementById("siteCurrencySelect");
const ignoreSiteBtn = document.getElementById("ignoreSiteBtn");
const toggleSymbolPrefs = document.getElementById("toggleSymbolPrefs");
const symbolChevron = document.getElementById("symbolChevron");
const symbolPrefsBody = document.getElementById("symbolPrefsBody");
const defaultYen = document.getElementById("defaultYen");
const defaultDollar = document.getElementById("defaultDollar");
const defaultKrone = document.getElementById("defaultKrone");
const toggleInlineCalc = document.getElementById("toggleInlineCalc");
const toggleCalcText = document.getElementById("toggleCalcText");
const openSidePanelBtn = document.getElementById("openSidePanelBtn");
const inlineCalcBody = document.getElementById("inlineCalcBody");
const calcFrom = document.getElementById("calcFrom");
const calcExpr = document.getElementById("calcExpr");
const calcList = document.getElementById("calcList");
const rateStatus = document.getElementById("rateStatus");
const refreshBtn = document.getElementById("refreshBtn");

let state = null;
let activeTab = null;
let activeHostname = "";

// Safe arithmetic expression parser (+ - * / parentheses), MV3 CSP safe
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

function formatTime(ts, source) {
  if (!ts || source === "fallback") return "离线兜底汇率";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `实时汇率 · ${hh}:${mm} 更新`;
}

function getTargets() {
  const list = state?.settings?.targetCurrencies;
  return Array.isArray(list) && list.length ? list : DEFAULT_TARGETS;
}

async function saveSettings(patch) {
  const next = { ...state.settings, ...patch };
  state.settings = next;
  await chrome.storage.local.set({ settings: next });
}

function renderTargets() {
  const targets = getTargets();
  targetCount.textContent = `已选 ${targets.length} 种`;

  selectedChips.innerHTML = targets
    .map((code) => {
      const m = CURRENCY_MAP[code];
      return `
        <span class="chip-selected">
          ${m?.flag || ""} ${code}
          <button type="button" data-remove="${code}" title="移除">×</button>
        </span>
      `;
    })
    .join("");

  selectedChips.querySelectorAll("button[data-remove]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = btn.dataset.remove;
      const cur = getTargets();
      if (cur.length <= 1) return; // keep at least 1 target
      await saveSettings({ targetCurrencies: cur.filter((c) => c !== code) });
      renderTargets();
      renderInlineCalc();
    });
  });

  const q = currencySearch.value.trim().toLowerCase();
  const filtered = CURRENCIES.filter(
    (c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
  );

  currencyGrid.innerHTML = filtered
    .map((c) => {
      const active = targets.includes(c.code) ? "active" : "";
      return `
        <button type="button" class="cur-option ${active}" data-code="${c.code}" title="${c.code} ${c.name}">
          <span>${c.flag}</span>
          <span>${c.code}</span>
          <span class="muted">${c.name}</span>
        </button>
      `;
    })
    .join("");

  currencyGrid.querySelectorAll(".cur-option").forEach((btn) => {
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
      renderTargets();
      renderInlineCalc();
    });
  });
}

function renderSiteControls(mode) {
  const isIgnored = mode === "ignore";
  ignoreSiteBtn.classList.toggle("active", isIgnored);
  ignoreSiteBtn.textContent = isIgnored ? "已忽略" : "忽略本站";
  siteCurrencySelect.disabled = !activeHostname || isIgnored;
  if (!isIgnored) {
    siteCurrencySelect.value = mode || "auto";
  }
}

function renderInlineCalc() {
  const rates = state?.ratesCache?.rates;
  if (!rates) return;
  const val = evalSafeExpression(calcExpr.value);
  const from = calcFrom.value;
  const targets = getTargets().filter((c) => c !== from);
  const displayList = targets.length ? targets : getTargets();

  if (!Number.isFinite(val)) {
    calcList.innerHTML = `<div class="muted">请输入有效数字或算式（如 780*12）</div>`;
    return;
  }

  calcList.innerHTML = displayList
    .map((to) => {
      const fromR = rates[from];
      const toR = rates[to];
      if (!fromR || !toR) return "";
      const converted = (val / fromR) * toR;
      const m = CURRENCY_MAP[to];
      const text = formatMoney(converted, to);
      return `
        <div class="calc-row-item" data-copy="${text}" title="点击复制">
          <span>${m?.flag || ""} ${to} <span class="muted">${m?.name || ""}</span></span>
          <span class="calc-row-val">${text}</span>
        </div>
      `;
    })
    .join("");

  calcList.querySelectorAll(".calc-row-item").forEach((row) => {
    row.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(row.dataset.copy);
        const valEl = row.querySelector(".calc-row-val");
        const orig = valEl.textContent;
        valEl.textContent = "已复制";
        setTimeout(() => (valEl.textContent = orig), 900);
      } catch {}
    });
  });
}

function refreshPageInfo() {
  if (!activeTab?.id) return;
  chrome.tabs.sendMessage(activeTab.id, { type: "GET_PAGE_INFO" }, (info) => {
    if (chrome.runtime.lastError || !info) {
      detectBadge.textContent = "刷新页后生效";
      return;
    }
    if (info.siteMode === "ignore") {
      detectBadge.textContent = "已忽略本站";
    } else if (info.detected?.forced) {
      detectBadge.textContent = `已固定为 ${info.detected.forced}`;
    } else {
      detectBadge.textContent = `自动 (¥=${info.detected?.yen || "CNY"} · $=${info.detected?.dollar || "USD"})`;
    }
  });
}

async function init() {
  versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
  calcFrom.innerHTML = CURRENCIES.map((c) => `<option value="${c.code}">${c.flag} ${c.code}</option>`).join("");
  calcFrom.value = "JPY";

  siteCurrencySelect.innerHTML =
    `<option value="auto">自动识别歧义符号（推荐）</option>` +
    CURRENCIES.map((c) => `<option value="${c.code}">固定本站为 ${c.flag} ${c.code} ${c.name}</option>`).join("");

  state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  enabledToggle.checked = state.settings.enabled !== false;
  const sym = state.settings.symbolDefaults || {};
  defaultYen.value = sym.yen || "CNY";
  defaultDollar.value = sym.dollar || "USD";
  defaultKrone.value = sym.krone || "SEK";
  rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);

  renderTargets();
  renderInlineCalc();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;
  if (tab?.url && /^https?:/i.test(tab.url)) {
    activeHostname = new URL(tab.url).hostname.toLowerCase();
    hostLabel.textContent = activeHostname;
    const saved = state.settings.siteRules?.[activeHostname]?.mode || "auto";
    renderSiteControls(saved);
    refreshPageInfo();
  } else {
    hostLabel.textContent = "非普通网页";
    detectBadge.textContent = "-";
    siteCurrencySelect.disabled = true;
    ignoreSiteBtn.disabled = true;
  }
}

async function updateSymbolDefault(key, val) {
  const symbolDefaults = {
    ...(state.settings.symbolDefaults || { yen: "CNY", dollar: "USD", krone: "SEK" }),
    [key]: val
  };
  await saveSettings({ symbolDefaults });
  refreshPageInfo();
}

enabledToggle.addEventListener("change", () => saveSettings({ enabled: enabledToggle.checked }));
defaultYen.addEventListener("change", () => updateSymbolDefault("yen", defaultYen.value));
defaultDollar.addEventListener("change", () => updateSymbolDefault("dollar", defaultDollar.value));
defaultKrone.addEventListener("change", () => updateSymbolDefault("krone", defaultKrone.value));
currencySearch.addEventListener("input", renderTargets);

toggleSymbolPrefs.addEventListener("click", () => {
  const isHidden = symbolPrefsBody.classList.toggle("hidden");
  symbolChevron.textContent = isHidden ? "▾" : "▴";
});

siteCurrencySelect.addEventListener("change", async () => {
  if (!activeHostname) return;
  const mode = siteCurrencySelect.value;
  const siteRules = { ...(state.settings.siteRules || {}) };
  if (mode === "auto") delete siteRules[activeHostname];
  else siteRules[activeHostname] = { mode };
  await saveSettings({ siteRules });
  renderSiteControls(mode);
  refreshPageInfo();
});

ignoreSiteBtn.addEventListener("click", async () => {
  if (!activeHostname) return;
  const current = state.settings.siteRules?.[activeHostname]?.mode || "auto";
  const nextMode = current === "ignore" ? "auto" : "ignore";
  const siteRules = { ...(state.settings.siteRules || {}) };
  if (nextMode === "auto") delete siteRules[activeHostname];
  else siteRules[activeHostname] = { mode: "ignore" };
  await saveSettings({ siteRules });
  renderSiteControls(nextMode);
  refreshPageInfo();
});

toggleInlineCalc.addEventListener("click", () => {
  const isHidden = inlineCalcBody.classList.toggle("hidden");
  toggleCalcText.textContent = isHidden ? "展开快速计算" : "收起快速计算";
  if (!isHidden) {
    renderInlineCalc();
    calcExpr.focus();
  }
});

openSidePanelBtn.addEventListener("click", async () => {
  if (activeTab?.windowId && chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: activeTab.windowId });
    window.close();
  }
});

calcFrom.addEventListener("change", renderInlineCalc);
calcExpr.addEventListener("input", renderInlineCalc);

refreshBtn.addEventListener("click", async () => {
  refreshBtn.disabled = true;
  rateStatus.textContent = "刷新中...";
  const res = await chrome.runtime.sendMessage({ type: "REFRESH_RATES" });
  state.ratesCache = res.ratesCache;
  rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
  renderInlineCalc();
  refreshBtn.disabled = false;
});

init();
