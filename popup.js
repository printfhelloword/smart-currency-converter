const { CURRENCIES, CURRENCY_MAP, DEFAULT_TARGETS, formatMoney } = globalThis.SCC_DATA;
const { SUPPORTED_LANGS, resolveLang, t, currencyName } = globalThis.SCC_I18N;
const { evalSafeExpression, formatRateTime, saveSettingsSafe } = globalThis.SCC_SHARED;

const versionBadge = document.getElementById("versionBadge");
const hostLabel = document.getElementById("hostLabel");
const enabledSwitchLabel = document.getElementById("enabledSwitchLabel");
const enabledToggle = document.getElementById("enabledToggle");
const triggerCard = document.getElementById("triggerCard");
const hoverToggle = document.getElementById("hoverToggle");
const selectionToggle = document.getElementById("selectionToggle");
const targetCount = document.getElementById("targetCount");
const togglePickerBtn = document.getElementById("togglePickerBtn");
const selectedChips = document.getElementById("selectedChips");
const pickerDrawer = document.getElementById("pickerDrawer");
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
const langSelect = document.getElementById("langSelect");
const refreshBtn = document.getElementById("refreshBtn");

const YEN_CODES = ["CNY", "JPY"];
const DOLLAR_CODES = ["USD", "HKD", "TWD", "CAD", "AUD", "SGD", "NZD", "MXN"];
const KRONE_CODES = ["SEK", "NOK", "DKK"];

let state = null;
let activeTab = null;
let activeHostname = "";
let lastPageInfo = null;

function getLangPref() {
  return state?.settings?.language || "auto";
}

function tr(key, vars) {
  return t(key, getLangPref(), vars);
}

function cName(code) {
  return currencyName(code, getLangPref());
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

function syncTriggerCardState() {
  triggerCard.classList.toggle("disabled", !enabledToggle.checked);
}

function updatePickerButtonText() {
  const isHidden = pickerDrawer.classList.contains("hidden");
  togglePickerBtn.textContent = isHidden ? tr("addCurrency") : tr("doneAdding");
}

function populateDynamicSelects() {
  const savedSite = siteCurrencySelect.value || (activeHostname ? state?.settings?.siteRules?.[activeHostname]?.mode || "auto" : "auto");
  siteCurrencySelect.innerHTML =
    `<option value="auto">${tr("autoDetectOption")}</option>` +
    CURRENCIES.map(
      (c) => `<option value="${c.code}">${tr("forceSiteOption", { flag: c.flag, code: c.code, name: cName(c.code) })}</option>`
    ).join("");
  if (savedSite !== "ignore") siteCurrencySelect.value = savedSite || "auto";

  const sym = state?.settings?.symbolDefaults || {};
  defaultYen.innerHTML = YEN_CODES.map((c) => `<option value="${c}">${c} ${cName(c)}</option>`).join("");
  defaultYen.value = sym.yen || "CNY";

  defaultDollar.innerHTML = DOLLAR_CODES.map((c) => `<option value="${c}">${c} ${cName(c)}</option>`).join("");
  defaultDollar.value = sym.dollar || "USD";

  defaultKrone.innerHTML = KRONE_CODES.map((c) => `<option value="${c}">${c} ${cName(c)}</option>`).join("");
  defaultKrone.value = sym.krone || "SEK";

  const prevCalcFrom = calcFrom.value || savedBaseCurrency || "JPY";
  calcFrom.innerHTML = CURRENCIES.map((c) => `<option value="${c.code}">${c.flag} ${c.code}</option>`).join("");
  calcFrom.value = CURRENCY_MAP[prevCalcFrom] ? prevCalcFrom : "JPY";

  langSelect.innerHTML = SUPPORTED_LANGS.map((l) => {
    const label = l.code === "auto" ? tr("langAuto") : l.label;
    return `<option value="${l.code}">${label}</option>`;
  }).join("");
  langSelect.value = getLangPref();
}

function applyI18n() {
  document.documentElement.lang = resolveLang(getLangPref());
  document.title = tr("appName");
  enabledSwitchLabel.title = tr("toggleTitle");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = tr(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = tr(el.dataset.i18nPlaceholder);
  });

  hostLabel.textContent = activeHostname || tr("notWebPage");
  const isCalcHidden = inlineCalcBody.classList.contains("hidden");
  toggleCalcText.textContent = isCalcHidden ? tr("expandCalc") : tr("collapseCalc");
  updatePickerButtonText();

  populateDynamicSelects();
  renderTargets();
  renderInlineCalc();
  if (activeHostname) {
    renderSiteControls(state?.settings?.siteRules?.[activeHostname]?.mode || "auto");
    renderDetectBadge(lastPageInfo);
  }
  rateStatus.textContent = formatTime(state?.ratesCache?.updatedAt, state?.ratesCache?.source);
}

function renderTargets() {
  const targets = getTargets();
  targetCount.textContent = tr("selectedCount", { count: targets.length });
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
      renderTargets();
      renderInlineCalc();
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
      renderTargets();
      renderInlineCalc();
    });
  });

  const q = currencySearch.value.trim().toLowerCase();
  const filtered = CURRENCIES.filter((c) => {
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      cName(c.code).toLowerCase().includes(q)
    );
  });

  currencyGrid.innerHTML = filtered
    .map((c) => {
      const active = targets.includes(c.code) ? "active" : "";
      const localized = cName(c.code);
      return `
        <button type="button" class="cur-option ${active}" data-code="${c.code}" title="${c.code} ${localized}">
          <span>${c.flag}</span>
          <span>${c.code}</span>
          <span class="muted">${localized}</span>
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
  ignoreSiteBtn.textContent = isIgnored ? tr("ignoredSite") : tr("ignoreSite");
  siteCurrencySelect.disabled = !activeHostname || isIgnored;
  if (!isIgnored) {
    siteCurrencySelect.value = mode || "auto";
  }
}

function renderDetectBadge(info) {
  if (!activeHostname) {
    detectBadge.textContent = "-";
    return;
  }
  if (!info) {
    detectBadge.textContent = tr("refreshPageHint");
    return;
  }
  if (info.siteMode === "ignore") {
    detectBadge.textContent = tr("ignoredBadge");
  } else if (info.detected?.forced) {
    detectBadge.textContent = tr("forcedBadge", { code: info.detected.forced });
  } else {
    detectBadge.textContent = tr("autoBadge", {
      yen: info.detected?.yen || "CNY",
      dollar: info.detected?.dollar || "USD"
    });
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
    calcList.innerHTML = `<div class="muted">${tr("invalidExpr")}</div>`;
    return;
  }

  calcList.innerHTML = displayList
    .map((to) => {
      const fromR = rates[from];
      const toR = rates[to];
      if (!fromR || !toR) return "";
      const converted = (val / fromR) * toR;
      const m = CURRENCY_MAP[to];
      const text = formatMoney(converted, to, { keepDecimals: true });
      return `
        <div class="calc-row-item" data-copy="${text}" title="${tr("clickToCopy")}">
          <span>${m?.flag || ""} ${to} <span class="muted">${cName(to)}</span></span>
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
        valEl.textContent = tr("copied");
        clearTimeout(row._copyTimer);
        row._copyTimer = setTimeout(() => {
          if (valEl.isConnected) valEl.textContent = row.dataset.copy;
        }, 900);
      } catch {}
    });
  });
}

function refreshPageInfo() {
  if (!activeTab?.id) return;
  chrome.tabs.sendMessage(activeTab.id, { type: "GET_PAGE_INFO" }, (info) => {
    lastPageInfo = chrome.runtime.lastError ? null : info;
    renderDetectBadge(lastPageInfo);
  });
}

let savedBaseCurrency = "JPY";

function closeOtherDrawers(keep) {
  if (keep !== "picker" && !pickerDrawer.classList.contains("hidden")) {
    pickerDrawer.classList.add("hidden");
    updatePickerButtonText();
  }
  if (keep !== "symbol" && !symbolPrefsBody.classList.contains("hidden")) {
    symbolPrefsBody.classList.add("hidden");
    symbolChevron.textContent = "▾";
  }
  if (keep !== "calc" && !inlineCalcBody.classList.contains("hidden")) {
    inlineCalcBody.classList.add("hidden");
    toggleCalcText.textContent = tr("expandCalc");
  }
}

async function init() {
  versionBadge.textContent = `v${chrome.runtime.getManifest().version}`;
  langSelect.innerHTML = SUPPORTED_LANGS.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");

  const [res, localPref] = await Promise.all([
    chrome.runtime.sendMessage({ type: "GET_STATE" }),
    chrome.storage.local.get("lastCalcBase")
  ]);
  state = res;
  if (localPref?.lastCalcBase && CURRENCY_MAP[localPref.lastCalcBase]) {
    savedBaseCurrency = localPref.lastCalcBase;
  }
  enabledToggle.checked = state.settings.enabled !== false;
  hoverToggle.checked = state.settings.hoverEnabled !== false;
  selectionToggle.checked = state.settings.selectionEnabled !== false;
  syncTriggerCardState();
  langSelect.value = state.settings.language || "auto";

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;
  if (tab?.url && /^https?:/i.test(tab.url)) {
    activeHostname = new URL(tab.url).hostname.toLowerCase();
  } else {
    siteCurrencySelect.disabled = true;
    ignoreSiteBtn.disabled = true;
  }

  applyI18n();
  if (activeHostname) refreshPageInfo();

  // Re-enable switch transitions only after initial state has painted
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.body.classList.remove("no-transitions");
    });
  });
}

async function updateSymbolDefault(key, val) {
  const symbolDefaults = {
    ...(state.settings.symbolDefaults || { yen: "CNY", dollar: "USD", krone: "SEK" }),
    [key]: val
  };
  await saveSettings({ symbolDefaults });
  refreshPageInfo();
}

enabledToggle.addEventListener("change", () => {
  syncTriggerCardState();
  saveSettings({ enabled: enabledToggle.checked });
});
hoverToggle.addEventListener("change", () => saveSettings({ hoverEnabled: hoverToggle.checked }));
selectionToggle.addEventListener("change", () => saveSettings({ selectionEnabled: selectionToggle.checked }));

togglePickerBtn.addEventListener("click", () => {
  const willOpen = pickerDrawer.classList.contains("hidden");
  if (willOpen) closeOtherDrawers("picker");
  const isHidden = pickerDrawer.classList.toggle("hidden");
  updatePickerButtonText();
  if (!isHidden) {
    currencySearch.focus();
  }
});
defaultYen.addEventListener("change", () => updateSymbolDefault("yen", defaultYen.value));
defaultDollar.addEventListener("change", () => updateSymbolDefault("dollar", defaultDollar.value));
defaultKrone.addEventListener("change", () => updateSymbolDefault("krone", defaultKrone.value));
currencySearch.addEventListener("input", renderTargets);

langSelect.addEventListener("change", async () => {
  await saveSettings({ language: langSelect.value });
  applyI18n();
});

toggleSymbolPrefs.addEventListener("click", () => {
  const willOpen = symbolPrefsBody.classList.contains("hidden");
  if (willOpen) closeOtherDrawers("symbol");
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
  const willOpen = inlineCalcBody.classList.contains("hidden");
  if (willOpen) closeOtherDrawers("calc");
  const isHidden = inlineCalcBody.classList.toggle("hidden");
  toggleCalcText.textContent = isHidden ? tr("expandCalc") : tr("collapseCalc");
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

calcFrom.addEventListener("change", () => {
  savedBaseCurrency = calcFrom.value;
  chrome.storage.local.set({ lastCalcBase: savedBaseCurrency }).catch(() => {});
  renderInlineCalc();
});
calcExpr.addEventListener("input", renderInlineCalc);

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
    renderInlineCalc();
    refreshBtn.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (!state) return;
  const settingsChange =
    area === "sync" ? changes.settings : area === "local" ? changes.settingsFallback : null;
  if (settingsChange?.newValue) {
    state.settings = settingsChange.newValue;
    enabledToggle.checked = state.settings.enabled !== false;
    hoverToggle.checked = state.settings.hoverEnabled !== false;
    selectionToggle.checked = state.settings.selectionEnabled !== false;
    syncTriggerCardState();
    applyI18n();
  }
  if (area === "local" && changes.ratesCache?.newValue) {
    state.ratesCache = changes.ratesCache.newValue;
    rateStatus.textContent = formatTime(state.ratesCache?.updatedAt, state.ratesCache?.source);
    renderInlineCalc();
  }
});

init();
