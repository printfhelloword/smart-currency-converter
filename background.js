// Background service worker: dual-source live exchange rates + storage.sync settings + side panel & context menu
importScripts("currencies.js", "i18n.js");

const { FALLBACK_RATES, DEFAULT_TARGETS } = globalThis.SCC_DATA;
const { t } = globalThis.SCC_I18N;

const PRIMARY_API_URL = "https://open.er-api.com/v6/latest/CNY";
const BACKUP_API_URL = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MENU_CALC_ID = "scc-convert-in-sidepanel";

const DEFAULT_SETTINGS = {
  enabled: true,
  hoverEnabled: true,
  selectionEnabled: true,
  language: "auto", // "auto" | "zh-CN" | "zh-TW" | "en" | "ja"
  targetCurrencies: [...DEFAULT_TARGETS],
  symbolDefaults: {
    yen: "CNY",
    dollar: "USD",
    krone: "SEK"
  },
  siteRules: {} // { [hostname]: { mode: "auto" | "ignore" | "<CURRENCY_CODE>" } }
};

function normalizeSettings(raw) {
  const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  if (!Array.isArray(merged.targetCurrencies) || merged.targetCurrencies.length === 0) {
    const legacy = raw?.targetCurrency;
    merged.targetCurrencies = legacy ? Array.from(new Set([legacy, ...DEFAULT_TARGETS])).slice(0, 4) : [...DEFAULT_TARGETS];
  }
  merged.symbolDefaults = {
    ...DEFAULT_SETTINGS.symbolDefaults,
    ...(raw?.symbolDefaults || {}),
    ...(raw?.defaultYenCurrency && !raw?.symbolDefaults?.yen ? { yen: raw.defaultYenCurrency } : {})
  };
  return merged;
}

async function initDefaults() {
  const [syncData, localData] = await Promise.all([
    chrome.storage.sync.get("settings"),
    chrome.storage.local.get(["settings", "ratesCache"])
  ]);

  // One-time seamless migration from local.settings -> sync.settings
  let rawSettings = syncData.settings;
  let needSyncWrite = false;
  if (!rawSettings && localData.settings) {
    rawSettings = localData.settings;
    needSyncWrite = true;
  } else if (!rawSettings || !Array.isArray(rawSettings.targetCurrencies)) {
    needSyncWrite = true;
  }

  const normalized = normalizeSettings(rawSettings);
  if (needSyncWrite) {
    await chrome.storage.sync.set({ settings: normalized });
  }
  if (!localData.ratesCache) {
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

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveRates() {
  // 1. Primary source: open.er-api.com
  try {
    const json = await fetchJsonWithTimeout(PRIMARY_API_URL, 8000);
    if (json && json.result === "success" && json.rates) {
      return { rates: json.rates, provider: "er-api" };
    }
  } catch (err) {
    console.warn("[SCC] Primary rate API failed, switching to backup:", err);
  }

  // 2. Backup source: jsdelivr currency-api
  const backup = await fetchJsonWithTimeout(BACKUP_API_URL, 8000);
  if (backup && backup.cny && typeof backup.cny === "object") {
    const upperRates = { CNY: 1 };
    for (const [k, v] of Object.entries(backup.cny)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        upperRates[k.toUpperCase()] = v;
      }
    }
    if (upperRates.USD && upperRates.JPY) {
      return { rates: upperRates, provider: "jsdelivr" };
    }
  }
  throw new Error("All exchange rate APIs failed");
}

async function fetchRates(force = false) {
  const { ratesCache } = await chrome.storage.local.get("ratesCache");
  const now = Date.now();
  if (!force && ratesCache && ratesCache.source === "live" && now - ratesCache.updatedAt < CACHE_TTL_MS) {
    return ratesCache;
  }

  try {
    const { rates, provider } = await fetchLiveRates();
    const nextCache = {
      base: "CNY",
      rates,
      updatedAt: now,
      source: "live",
      provider
    };
    await chrome.storage.local.set({ ratesCache: nextCache });
    return nextCache;
  } catch (err) {
    console.warn("[SCC] Failed to refresh rates from all sources:", err);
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
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: MENU_CALC_ID,
        title: t("contextMenuConvert", langPref),
        contexts: ["selection"]
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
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
  if (area !== "sync" || !changes.settings?.newValue) return;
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
