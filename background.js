// Background service worker: dual-source live exchange rates + storage.sync settings + side panel & context menu
importScripts("currencies.js", "i18n.js");

const { FALLBACK_RATES, DEFAULT_TARGETS } = globalThis.SCC_DATA;
const { t } = globalThis.SCC_I18N;

const PRIMARY_API_URL = "https://open.er-api.com/v6/latest/CNY";
const BACKUP_API_URL = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const FAIL_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes negative cache after dual-source failure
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
  let syncData = {};
  try {
    syncData = await chrome.storage.sync.get("settings");
  } catch (err) {
    console.warn("[SCC] Failed to read storage.sync:", err);
  }
  const localData = await chrome.storage.local.get(["settings", "settingsFallback", "ratesCache"]);

  // Pick the newest settings across sync, local fallback (if sync quota failed), and legacy local.settings
  let rawSettings = syncData.settings;
  let needSyncWrite = false;
  if (localData.settingsFallback) {
    const syncTs = rawSettings?._updatedAt || 0;
    const fbTs = localData.settingsFallback._updatedAt || 0;
    if (!rawSettings || fbTs > syncTs) {
      rawSettings = localData.settingsFallback;
    }
  } else if (!rawSettings && localData.settings) {
    rawSettings = localData.settings;
    needSyncWrite = true;
  } else if (!rawSettings || !Array.isArray(rawSettings.targetCurrencies)) {
    needSyncWrite = true;
  }

  const normalized = normalizeSettings(rawSettings);
  if (needSyncWrite) {
    try {
      await chrome.storage.sync.set({ settings: normalized });
    } catch (err) {
      console.warn("[SCC] Initial storage.sync.set failed, using local fallback:", err);
      await chrome.storage.local.set({ settingsFallback: normalized });
    }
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

let inflightRatesPromise = null;

async function fetchRates(force = false) {
  const { ratesCache } = await chrome.storage.local.get("ratesCache");
  const now = Date.now();
  if (!force && ratesCache) {
    if (ratesCache.source === "live" && now - ratesCache.updatedAt < CACHE_TTL_MS) {
      return ratesCache;
    }
    if (ratesCache.lastFailedAt && now - ratesCache.lastFailedAt < FAIL_COOLDOWN_MS) {
      return ratesCache;
    }
  }

  // Deduplicate concurrent cold-start/multi-tab rate requests
  if (inflightRatesPromise) return inflightRatesPromise;

  inflightRatesPromise = (async () => {
    try {
      const { rates, provider } = await fetchLiveRates();
      const mergedRates = { ...FALLBACK_RATES, ...rates, CNY: 1 };
      const nextCache = {
        base: "CNY",
        rates: mergedRates,
        updatedAt: Date.now(),
        source: "live",
        provider
      };
      await chrome.storage.local.set({ ratesCache: nextCache });
      return nextCache;
    } catch (err) {
      console.warn("[SCC] Failed to refresh rates from all sources:", err);
      const failedCache = {
        ...(ratesCache || {
          base: "CNY",
          rates: FALLBACK_RATES,
          updatedAt: 0,
          source: "fallback"
        }),
        lastFailedAt: Date.now()
      };
      await chrome.storage.local.set({ ratesCache: failedCache });
      return failedCache;
    } finally {
      inflightRatesPromise = null;
    }
  })();

  return inflightRatesPromise;
}

function setupContextMenu(langPref = "auto") {
  const title = t("contextMenuConvert", langPref);
  chrome.contextMenus.update(MENU_CALC_ID, { title }, () => {
    if (chrome.runtime.lastError) {
      chrome.contextMenus.create(
        {
          id: MENU_CALC_ID,
          title,
          contexts: ["selection"]
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    }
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
  const changed = area === "sync" ? changes.settings : area === "local" ? changes.settingsFallback : null;
  if (!changed?.newValue) return;
  const oldLang = changed.oldValue?.language;
  const newLang = changed.newValue?.language;
  if (oldLang !== newLang) {
    setupContextMenu(newLang);
  }
});

function queryTabPageInfo(tabId) {
  if (!tabId) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 500);
    try {
      chrome.tabs.sendMessage(tabId, { type: "GET_PAGE_INFO" }, (info) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError || !info) resolve(null);
        else resolve(info);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_CALC_ID) return;
  const text = (info.selectionText || "").trim();

  // MV3 requires chrome.sidePanel.open() to be called synchronously within the user gesture stack
  if (tab?.windowId && chrome.sidePanel?.open) {
    Promise.resolve(chrome.sidePanel.open({ windowId: tab.windowId })).catch((err) => {
      console.warn("[SCC] Failed to open sidePanel:", err);
    });
  }

  // Pass selection along with the current page's detected ambiguous currency context
  (async () => {
    const pageInfo = await queryTabPageInfo(tab?.id);
    await chrome.storage.local.set({
      pendingCalc: {
        rawText: text,
        detected: pageInfo?.detected || null,
        ts: Date.now()
      }
    });
  })();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_STATE") {
    (async () => {
      try {
        const settings = await initDefaults();
        const ratesCache = await fetchRates(false);
        sendResponse({ settings, ratesCache });
      } catch (err) {
        console.warn("[SCC] GET_STATE failed:", err);
        sendResponse({
          settings: normalizeSettings(null),
          ratesCache: { base: "CNY", rates: FALLBACK_RATES, updatedAt: 0, source: "fallback" }
        });
      }
    })();
    return true;
  }

  if (message?.type === "REFRESH_RATES") {
    (async () => {
      try {
        const ratesCache = await fetchRates(true);
        sendResponse({ ratesCache });
      } catch (err) {
        console.warn("[SCC] REFRESH_RATES failed:", err);
        sendResponse({
          ratesCache: { base: "CNY", rates: FALLBACK_RATES, updatedAt: 0, source: "fallback" }
        });
      }
    })();
    return true;
  }
});
