// Background service worker: live exchange rates cache + settings migration + side panel & context menu
importScripts("currencies.js", "i18n.js");

const { FALLBACK_RATES, DEFAULT_TARGETS } = globalThis.SCC_DATA;
const { t } = globalThis.SCC_I18N;
const API_URL = "https://open.er-api.com/v6/latest/CNY";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MENU_CALC_ID = "scc-convert-in-sidepanel";

const DEFAULT_SETTINGS = {
  enabled: true,
  language: "auto", // "auto" | "zh-CN" | "zh-TW" | "en" | "ja"
  targetCurrencies: [...DEFAULT_TARGETS], // 1-to-N target list
  symbolDefaults: {
    yen: "CNY",    // ¥ / ￥ fallback
    dollar: "USD", // $ fallback
    krone: "SEK"   // kr fallback
  },
  siteRules: {} // { [hostname]: { mode: "auto" | "ignore" | "<CURRENCY_CODE>" } }
};

function normalizeSettings(raw) {
  const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  if (!Array.isArray(merged.targetCurrencies) || merged.targetCurrencies.length === 0) {
    const legacy = raw?.targetCurrency;
    merged.targetCurrencies = legacy ? Array.from(new Set([legacy, ...DEFAULT_TARGETS])).slice(0, 4) : [...DEFAULT_TARGETS];
  }
  // Migrate v2.0 defaultYenCurrency -> symbolDefaults
  merged.symbolDefaults = {
    ...DEFAULT_SETTINGS.symbolDefaults,
    ...(raw?.symbolDefaults || {}),
    ...(raw?.defaultYenCurrency && !raw?.symbolDefaults?.yen ? { yen: raw.defaultYenCurrency } : {})
  };
  return merged;
}

async function initDefaults() {
  const data = await chrome.storage.local.get(["settings", "ratesCache"]);
  const normalized = normalizeSettings(data.settings);
  if (!data.settings || !Array.isArray(data.settings.targetCurrencies)) {
    await chrome.storage.local.set({ settings: normalized });
  }
  if (!data.ratesCache) {
    await chrome.storage.local.set({
      ratesCache: {
        base: "CNY",
        rates: FALLBACK_RATES,
        updatedAt: 0,
        source: "fallback"
      }
    });
  }
  return normalized;
}

async function fetchRates(force = false) {
  const { ratesCache } = await chrome.storage.local.get("ratesCache");
  const now = Date.now();
  if (!force && ratesCache && ratesCache.source === "live" && now - ratesCache.updatedAt < CACHE_TTL_MS) {
    return ratesCache;
  }

  try {
    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json && json.result === "success" && json.rates) {
      const nextCache = {
        base: "CNY",
        rates: json.rates,
        updatedAt: now,
        source: "live"
      };
      await chrome.storage.local.set({ ratesCache: nextCache });
      return nextCache;
    }
    throw new Error("Invalid API payload");
  } catch (err) {
    console.warn("[SCC] Failed to refresh rates:", err);
    return ratesCache || {
      base: "CNY",
      rates: FALLBACK_RATES,
      updatedAt: 0,
      source: "fallback"
    };
  }
}

function setupContextMenu(langPref = "auto") {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_CALC_ID,
      title: t("contextMenuConvert", langPref),
      contexts: ["selection"]
    });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await initDefaults();
  setupContextMenu(settings.language);
  await fetchRates(true);
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await initDefaults();
  setupContextMenu(settings.language);
  await fetchRates(false);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.settings?.newValue) return;
  const oldLang = changes.settings.oldValue?.language;
  const newLang = changes.settings.newValue?.language;
  if (oldLang !== newLang) {
    setupContextMenu(newLang);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_CALC_ID) return;
  const text = (info.selectionText || "").trim();
  await chrome.storage.local.set({
    pendingCalc: {
      rawText: text,
      ts: Date.now()
    }
  });
  if (tab?.windowId && chrome.sidePanel?.open) {
    try {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } catch (err) {
      console.warn("[SCC] Failed to open sidePanel:", err);
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_STATE") {
    (async () => {
      const settings = await initDefaults();
      const ratesCache = await fetchRates(false);
      sendResponse({ settings, ratesCache });
    })();
    return true;
  }

  if (message?.type === "REFRESH_RATES") {
    (async () => {
      const ratesCache = await fetchRates(true);
      sendResponse({ ratesCache });
    })();
    return true;
  }
});
