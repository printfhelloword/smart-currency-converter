const { CURRENCIES, CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA;
const { SUPPORTED_LANGS, resolveLang, t, currencyName } = globalThis.SCC_I18N;
const { evalSafeExpression, extractPriceFromText, parseNumber, formatRateTime, saveSettingsSafe } =
  globalThis.SCC_SHARED;

const versionBadge = document.getElementById("versionBadge");
const baseCurrency = document.getElementById("baseCurrency");
const clearBtn = document.getElementById("clearBtn");
const exprInput = document.getElementById("exprInput");
const exprPreview = document.getElementById("exprPreview");
const resultList = document.getElementById("resultList");
const selectedCount = document.getElementById("selectedCount");
const togglePickerBtn = document.getElementById("togglePickerBtn");
const selectedChips = document.getElementById("selectedChips");
const pickerDrawer = document.getElementById("pickerDrawer");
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

function parseSelectedText(raw, detected = null) {
  if (!raw) return null;
  const text = raw.trim();
  const sym = state?.settings?.symbolDefaults || {};
  const ambig = {
    yen: detected?.yen || sym.yen || "CNY",
    dollar: detected?.dollar || sym.dollar || "USD",
    krone: detected?.krone || sym.krone || "SEK"
  };

  // Reuse the full price parser (supports all 29 currencies, S$/A$/C$/R$, kr, Rp, natural language, k/M/B, Wan/Yi)
  const hit = extractPriceFromText(text, ambig, -1);
  if (hit && Number.isFinite(hit.amount) && hit.amount > 0) {
    return { amount: String(hit.amount), code: hit.code };
  }

  // Fallback for plain numbers without currency symbol (supports EU decimals, k/M/B, Wan/Yi)
  const numMatch = text.match(
    /\d+[億亿]\d+(?:\.\d+)?[万萬]|\d+[万萬億亿]\d{1,4}|\d+(?:\.\d+)?[万萬億亿]|(?:\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{1,6})?(?:\s*[kKmMbB]\b)?/
  );
  if (!numMatch) return null;
  const parsed = parseNumber(numMatch[0]);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return { amount: String(parsed), code: null };
}

function formatUnitRate(from, to, unitRate) {
  if (unitRate < 0.001) {
    return `1,000 ${from} ≈ ${(unitRate * 1000).toFixed(4)} ${to}`;
  }
  if (unitRate < 0.01) {
    return `100 ${from} ≈ ${(unitRate * 100).toFixed(4)} ${to}`;
  }
  return `1 ${from} ≈ ${unitRate.toFixed(4)} ${to}`;
}

function formatTime(ts, source) {
  return formatRateTime(ts, source, tr);
}

function getTargets() {
  const list = state?.settings?.targetCurrencies;
  return Array.isArray(list) && list.length ? list : DEFAULT_TARGETS;
}

async function saveSettings(patch) {
  const next = { ...state.settings, ...patch };
  state.settings = next;
  await saveSettingsSafe(next);
}

let savedBaseCurrency = "JPY";

function populateBaseCurrency() {
  const prev = baseCurrency.value || savedBaseCurrency || "JPY";
  baseCurrency.innerHTML = CURRENCIES.map(
    (c) => `<option value="${c.code}">${c.flag} ${c.code} · ${cName(c.code)}</option>`
  ).join("");
  baseCurrency.value = CURRENCY_MAP[prev] ? prev : "JPY";
}

function updatePickerButtonText() {
  const isHidden = pickerDrawer.classList.contains("hidden");
  togglePickerBtn.textContent = isHidden ? tr("addCurrency") : tr("doneAdding");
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
  updatePickerButtonText();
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
      const moneyStr = formatMoney(converted, to, { keepDecimals: true });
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
            <div class="res-rate">${formatUnitRate(from, to, unitRate)}</div>
          </div>
        </div>
      `;
    })
    .join("");

  resultList.querySelectorAll("[data-set-base]").forEach((el) => {
    el.addEventListener("click", () => {
      baseCurrency.value = el.dataset.setBase;
      savedBaseCurrency = baseCurrency.value;
      chrome.storage.local.set({ lastCalcBase: savedBaseCurrency }).catch(() => {});
      renderResults();
    });
  });

  resultList.querySelectorAll("[data-copy]").forEach((el) => {
    el.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(el.dataset.copy);
        const valNode = el.querySelector(".res-val");
        valNode.textContent = tr("copied");
        clearTimeout(el._copyTimer);
        el._copyTimer = setTimeout(() => {
          if (valNode.isConnected) valNode.textContent = el.dataset.copy;
        }, 900);
      } catch {}
    });
  });
}

function renderPicker() {
  const targets = getTargets();
  selectedCount.textContent = tr("selectedCount", { count: targets.length });
  selectedChips.title = tr("dragToReorder");

  const canRemove = targets.length > 1;
  selectedChips.innerHTML = targets
    .map((code) => {
      const m = CURRENCY_MAP[code];
      const removeBtn = canRemove
        ? `<button type="button" data-remove="${code}" title="${tr("remove")}">×</button>`
        : "";
      return `
        <span class="chip-selected" draggable="true" data-code="${code}" title="${tr("dragToReorder")}">
          ${m?.flag || ""} ${code}
          ${removeBtn}
        </span>
      `;
    })
    .join("");

  let draggedCode = null;
  selectedChips.querySelectorAll(".chip-selected").forEach((chip) => {
    chip.addEventListener("dragstart", (e) => {
      draggedCode = chip.dataset.code;
      chip.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", draggedCode);
    });
    chip.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (draggedCode && draggedCode !== chip.dataset.code) {
        chip.classList.add("drag-over");
      }
    });
    chip.addEventListener("dragleave", () => {
      chip.classList.remove("drag-over");
    });
    chip.addEventListener("drop", async (e) => {
      e.preventDefault();
      chip.classList.remove("drag-over");
      const targetCode = chip.dataset.code;
      if (!draggedCode || draggedCode === targetCode) return;
      const cur = [...getTargets()];
      const fromIdx = cur.indexOf(draggedCode);
      const toIdx = cur.indexOf(targetCode);
      if (fromIdx < 0 || toIdx < 0) return;
      cur.splice(fromIdx, 1);
      cur.splice(toIdx, 0, draggedCode);
      await saveSettings({ targetCurrencies: cur });
      renderPicker();
      renderResults();
    });
    chip.addEventListener("dragend", () => {
      draggedCode = null;
      selectedChips.querySelectorAll(".chip-selected").forEach((c) => {
        c.classList.remove("dragging", "drag-over");
      });
    });
  });

  selectedChips.querySelectorAll("button[data-remove]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const code = btn.dataset.remove;
      const cur = getTargets();
      if (cur.length <= 1) return;
      await saveSettings({ targetCurrencies: cur.filter((c) => c !== code) });
      renderPicker();
      renderResults();
    });
  });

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
  const parsed = parseSelectedText(pending.rawText, pending.detected || null);
  if (!parsed) return;
  if (parsed.code && CURRENCY_MAP[parsed.code]) {
    baseCurrency.value = parsed.code;
    savedBaseCurrency = parsed.code;
    chrome.storage.local.set({ lastCalcBase: savedBaseCurrency }).catch(() => {});
  }
  exprInput.value = parsed.amount;
  renderResults();
}

async function init() {
  versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
  langSelect.innerHTML = SUPPORTED_LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");

  const [res, localData] = await Promise.all([
    chrome.runtime.sendMessage({ type: "GET_STATE" }),
    chrome.storage.local.get(["pendingCalc", "lastCalcBase"])
  ]);
  state = res;
  if (localData?.lastCalcBase && CURRENCY_MAP[localData.lastCalcBase]) {
    savedBaseCurrency = localData.lastCalcBase;
  }
  applyI18n();

  const pendingCalc = localData?.pendingCalc;
  if (pendingCalc && Date.now() - pendingCalc.ts < 60000) {
    applyPendingCalc(pendingCalc);
    await chrome.storage.local.remove("pendingCalc");
  }
}

baseCurrency.addEventListener("change", () => {
  savedBaseCurrency = baseCurrency.value;
  chrome.storage.local.set({ lastCalcBase: savedBaseCurrency }).catch(() => {});
  renderResults();
});
exprInput.addEventListener("input", renderResults);
filterInput.addEventListener("input", renderPicker);

togglePickerBtn.addEventListener("click", () => {
  const isHidden = pickerDrawer.classList.toggle("hidden");
  updatePickerButtonText();
  if (!isHidden) {
    filterInput.focus();
  }
});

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
    // Wrap expressions containing top-level + / - in parentheses so "100+200" * 12 becomes "(100+200)*12"
    const needsParens = /[+\-＋－]/.test(cur.slice(1)) && !(cur.startsWith("(") && cur.endsWith(")"));
    exprInput.value = needsParens ? `(${cur})${btn.dataset.op}` : `${cur}${btn.dataset.op}`;
    renderResults();
  });
});

refreshBtn.addEventListener("click", async () => {
  refreshBtn.disabled = true;
  rateStatus.textContent = tr("ratesRefreshing");
  try {
    const res = await chrome.runtime.sendMessage({ type: "REFRESH_RATES" });
    if (res?.ratesCache) state.ratesCache = res.ratesCache;
  } catch (err) {
    console.warn("[SCC] Failed to refresh rates:", err);
  } finally {
    rateStatus.textContent = formatTime(state?.ratesCache?.updatedAt, state?.ratesCache?.source);
    renderResults();
    refreshBtn.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.settings?.newValue) {
    state.settings = changes.settings.newValue;
    applyI18n();
  }
  if (area === "local") {
    if (changes.settingsFallback?.newValue) {
      state.settings = changes.settingsFallback.newValue;
      applyI18n();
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
  }
});

init();
