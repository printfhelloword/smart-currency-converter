const { CURRENCIES, CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA;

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
const refreshBtn = document.getElementById("refreshBtn");

let state = null;

// Safe arithmetic expression parser (+ - * / parentheses)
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
  const numMatch = text.match(/\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?/);
  if (!numMatch) return null;
  const amount = numMatch[0].replace(/,/g, "");
  let code = null;
  if (/JPY|JP¥|円/i.test(text)) code = "JPY";
  else if (/CNY|RMB|CN¥/i.test(text)) code = "CNY";
  else if (/HK\$|HKD/i.test(text)) code = "HKD";
  else if (/NT\$|TWD/i.test(text)) code = "TWD";
  else if (/US\$|USD|\$/i.test(text)) code = "USD";
  else if (/EUR|€/i.test(text)) code = "EUR";
  else if (/GBP|£/i.test(text)) code = "GBP";
  else if (/KRW|₩/i.test(text)) code = "KRW";
  else if (/THB|฿/i.test(text)) code = "THB";
  else if (/[¥￥]/.test(text)) code = "JPY";
  return { amount, code };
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

async function saveTargets(nextTargets) {
  const next = { ...state.settings, targetCurrencies: nextTargets };
  state.settings = next;
  await chrome.storage.local.set({ settings: next });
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
    resultList.innerHTML = `<div class="muted">请输入有效数字或算式（支持 + - * / 括号）</div>`;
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
          <div class="res-left" data-set-base="${to}" title="点击将 ${to} 设为基准货币">
            <span class="res-flag">${m?.flag || ""}</span>
            <div>
              <div class="res-code">${to}</div>
              <div class="res-name">${m?.name || ""}</div>
            </div>
          </div>
          <div class="res-right" data-copy="${moneyStr}" title="点击复制金额">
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
        valNode.textContent = "已复制";
        setTimeout(() => (valNode.textContent = orig), 900);
      } catch {}
    });
  });
}

function renderPicker() {
  const targets = getTargets();
  selectedCount.textContent = `已选 ${targets.length} 种`;
  const q = filterInput.value.trim().toLowerCase();
  const filtered = CURRENCIES.filter(
    (c) => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
  );

  pickerGrid.innerHTML = filtered
    .map((c) => {
      const active = targets.includes(c.code) ? "active" : "";
      return `
        <button type="button" class="pick-btn ${active}" data-code="${c.code}" title="${c.code} ${c.name}">
          <span>${c.flag}</span>
          <span>${c.code}</span>
          <span class="muted">${c.name}</span>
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
      await saveTargets(next);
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
  baseCurrency.innerHTML = CURRENCIES.map(
    (c) => `<option value="${c.code}">${c.flag} ${c.code} · ${c.name}</option>`
  ).join("");
  baseCurrency.value = "JPY";

  state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);

  const { pendingCalc } = await chrome.storage.local.get("pendingCalc");
  if (pendingCalc && Date.now() - pendingCalc.ts < 60000) {
    applyPendingCalc(pendingCalc);
    await chrome.storage.local.remove("pendingCalc");
  }

  renderPicker();
  renderResults();
}

baseCurrency.addEventListener("change", renderResults);
exprInput.addEventListener("input", renderResults);
filterInput.addEventListener("input", renderPicker);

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
  rateStatus.textContent = "刷新中...";
  const res = await chrome.runtime.sendMessage({ type: "REFRESH_RATES" });
  state.ratesCache = res.ratesCache;
  rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
  renderResults();
  refreshBtn.disabled = false;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.settings?.newValue) {
    state.settings = changes.settings.newValue;
    renderPicker();
    renderResults();
  }
  if (changes.ratesCache?.newValue) {
    state.ratesCache = changes.ratesCache.newValue;
    rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
    renderResults();
  }
  if (changes.pendingCalc?.newValue) {
    applyPendingCalc(changes.pendingCalc.newValue);
    chrome.storage.local.remove("pendingCalc");
  }
});

init();
