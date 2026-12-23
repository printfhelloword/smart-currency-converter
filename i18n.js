// Shared i18n module for popup, sidepanel, content script, and background service worker
(() => {
  const SUPPORTED_LANGS = [
    { code: "auto", label: "Auto / 自动" },
    { code: "zh-CN", label: "简体中文" },
    { code: "zh-TW", label: "繁體中文" },
    { code: "en", label: "English" },
    { code: "ja", label: "日本語" }
  ];

  const MESSAGES = {
    "zh-CN": {
      appName: "智能货币转换器",
      calcTitle: "多币种计算器",
      calcSub: "输入金额或算式（如 780*12），实时一对多换算",
      toggleTitle: "开启或关闭网页悬停识别",
      hoverSwitch: "悬停显示",
      selectionSwitch: "划词显示",
      currentSite: "当前网站",
      notWebPage: "非普通网页",
      targetTitle: "悬停转换目标（可多选）",
      selectedCount: "已选 {count} 种",
      addCurrency: "+ 添加",
      doneAdding: "完成",
      dragToReorder: "拖拽可调整排序",
      remove: "移除",
      searchPlaceholder: "搜索货币，如 USD / 欧元 / 日元...",
      siteRuleTitle: "当前网站规则",
      autoDetect: "自动识别",
      autoDetectOption: "自动识别歧义符号（推荐）",
      forceSiteOption: "固定本站为 {flag} {code} {name}",
      ignoreSite: "忽略本站",
      ignoredSite: "已忽略",
      ignoredBadge: "已忽略本站",
      forcedBadge: "已固定为 {code}",
      autoBadge: "自动 (¥={yen} · $={dollar})",
      refreshPageHint: "刷新页后生效",
      symbolPrefsBtn: "自定义歧义符号默认归属（¥ / $ / kr）",
      yenDefaultLabel: "¥ / ￥ 默认为",
      dollarDefaultLabel: "$ 默认为",
      kroneDefaultLabel: "kr 默认为",
      expandCalc: "展开快速计算",
      collapseCalc: "收起快速计算",
      openSidePanel: "侧边栏计算器 →",
      exprPlaceholder: "输入金额或算式，如 780*12",
      invalidExpr: "请输入有效数字或算式（支持 + - * / 括号）",
      copied: "已复制",
      clickToCopy: "点击复制金额",
      clickToSetBase: "点击将 {code} 设为基准货币",
      clear: "清空",
      resultsHeader: "换算结果（点击金额复制 · 点击币种设为基准）",
      manageCurrencies: "管理显示币种",
      filterPlaceholder: "搜索添加或取消币种...",
      ratesLoading: "汇率加载中...",
      ratesRefreshing: "刷新中...",
      ratesFallback: "离线兜底汇率",
      ratesUpdated: "实时汇率 · {time} 更新",
      refreshRates: "刷新汇率",
      languageLabel: "语言",
      langAuto: "自动语言",
      contextMenuConvert: "在侧边栏换算 “%s”"
    },
    "zh-TW": {
      appName: "智慧貨幣轉換器",
      calcTitle: "多幣種計算機",
      calcSub: "輸入金額或算式（如 780*12），即時一對多換算",
      toggleTitle: "開啟或關閉網頁懸停辨識",
      hoverSwitch: "懸停顯示",
      selectionSwitch: "劃詞顯示",
      currentSite: "目前網站",
      notWebPage: "非一般網頁",
      targetTitle: "懸停轉換目標（可多選）",
      selectedCount: "已選 {count} 種",
      addCurrency: "+ 新增",
      doneAdding: "完成",
      dragToReorder: "拖曳可調整排序",
      remove: "移除",
      searchPlaceholder: "搜尋貨幣，如 USD / 歐元 / 日圓...",
      siteRuleTitle: "目前網站規則",
      autoDetect: "自動辨識",
      autoDetectOption: "自動辨識歧義符號（推薦）",
      forceSiteOption: "固定本站為 {flag} {code} {name}",
      ignoreSite: "忽略本站",
      ignoredSite: "已忽略",
      ignoredBadge: "已忽略本站",
      forcedBadge: "已固定為 {code}",
      autoBadge: "自動 (¥={yen} · $={dollar})",
      refreshPageHint: "重新整理後生效",
      symbolPrefsBtn: "自訂歧義符號預設歸屬（¥ / $ / kr）",
      yenDefaultLabel: "¥ / ￥ 預設為",
      dollarDefaultLabel: "$ 預設為",
      kroneDefaultLabel: "kr 預設為",
      expandCalc: "展開快速計算",
      collapseCalc: "收起快速計算",
      openSidePanel: "側邊欄計算機 →",
      exprPlaceholder: "輸入金額或算式，如 780*12",
      invalidExpr: "請輸入有效數字或算式（支援 + - * / 括號）",
      copied: "已複製",
      clickToCopy: "點擊複製金額",
      clickToSetBase: "點擊將 {code} 設為基準貨幣",
      clear: "清空",
      resultsHeader: "換算結果（點擊金額複製 · 點擊幣種設為基準）",
      manageCurrencies: "管理顯示幣種",
      filterPlaceholder: "搜尋新增或取消幣種...",
      ratesLoading: "匯率載入中...",
      ratesRefreshing: "更新中...",
      ratesFallback: "離線備用匯率",
      ratesUpdated: "即時匯率 · {time} 更新",
      refreshRates: "更新匯率",
      languageLabel: "語言",
      langAuto: "自動語言",
      contextMenuConvert: "在側邊欄換算「%s」"
    },
    en: {
      appName: "Smart Currency Converter",
      calcTitle: "Multi-Currency Calculator",
      calcSub: "Enter an amount or expression (e.g. 780*12) for 1-to-N conversion",
      toggleTitle: "Enable or disable hover conversion",
      hoverSwitch: "Hover",
      selectionSwitch: "Select text",
      currentSite: "Current site",
      notWebPage: "Not a regular webpage",
      targetTitle: "Hover Targets (Multi-select)",
      selectedCount: "{count} selected",
      addCurrency: "+ Add",
      doneAdding: "Done",
      dragToReorder: "Drag to reorder",
      remove: "Remove",
      searchPlaceholder: "Search currencies, e.g. USD / EUR / JPY...",
      siteRuleTitle: "Current Site Rule",
      autoDetect: "Auto",
      autoDetectOption: "Auto-detect symbols (Recommended)",
      forceSiteOption: "Force site: {flag} {code} {name}",
      ignoreSite: "Ignore",
      ignoredSite: "Ignored",
      ignoredBadge: "Ignored",
      forcedBadge: "Fixed: {code}",
      autoBadge: "Auto (¥={yen} · $={dollar})",
      refreshPageHint: "Reload to apply",
      symbolPrefsBtn: "Ambiguous symbol defaults (¥ / $ / kr)",
      yenDefaultLabel: "¥ / ￥ default",
      dollarDefaultLabel: "$ default",
      kroneDefaultLabel: "kr default",
      expandCalc: "Quick Calc",
      collapseCalc: "Hide Calc",
      openSidePanel: "Side Panel →",
      exprPlaceholder: "Amount or math, e.g. 780*12",
      invalidExpr: "Enter a valid number or math (+ - * /)",
      copied: "Copied",
      clickToCopy: "Click to copy amount",
      clickToSetBase: "Click to set {code} as base",
      clear: "Clear",
      resultsHeader: "Click amount to copy · currency to set base",
      manageCurrencies: "Manage Currencies",
      filterPlaceholder: "Search to add or remove currencies...",
      ratesLoading: "Loading rates...",
      ratesRefreshing: "Refreshing...",
      ratesFallback: "Offline fallback rates",
      ratesUpdated: "Live rates · {time}",
      refreshRates: "Refresh",
      languageLabel: "Lang",
      langAuto: "Auto Lang",
      contextMenuConvert: "Convert \"%s\" in Side Panel"
    },
    ja: {
      appName: "スマート通貨コンバーター",
      calcTitle: "マルチ通貨電卓",
      calcSub: "金額や計算式（例: 780*12）を入力して複数通貨に同時換算",
      toggleTitle: "ホバー換算のオン／オフ",
      hoverSwitch: "ホバー表示",
      selectionSwitch: "選択表示",
      currentSite: "現在のサイト",
      notWebPage: "通常のウェブページではありません",
      targetTitle: "ホバー換算先（複数選択可）",
      selectedCount: "{count} 件選択中",
      addCurrency: "+ 追加",
      doneAdding: "完了",
      dragToReorder: "ドラッグで並び替え",
      remove: "削除",
      searchPlaceholder: "通貨を検索（例: USD / ユーロ / 円）...",
      siteRuleTitle: "現在のサイト設定",
      autoDetect: "自動判別",
      autoDetectOption: "記号を自動判別（推奨）",
      forceSiteOption: "固定: {flag} {code} {name}",
      ignoreSite: "除外",
      ignoredSite: "除外中",
      ignoredBadge: "除外中",
      forcedBadge: "固定: {code}",
      autoBadge: "自動 (¥={yen} · $={dollar})",
      refreshPageHint: "再読込で反映",
      symbolPrefsBtn: "曖昧な記号の既定設定（¥ / $ / kr）",
      yenDefaultLabel: "¥ / ￥ の既定",
      dollarDefaultLabel: "$ の既定",
      kroneDefaultLabel: "kr の既定",
      expandCalc: "クイック計算",
      collapseCalc: "計算を閉じる",
      openSidePanel: "サイドパネル →",
      exprPlaceholder: "金額または計算式（例: 780*12）",
      invalidExpr: "有効な数値または式を入力（+ - * /）",
      copied: "コピー済",
      clickToCopy: "クリックしてコピー",
      clickToSetBase: "クリックで {code} を基準に設定",
      clear: "クリア",
      resultsHeader: "金額クリックでコピー・通貨クリックで基準変更",
      manageCurrencies: "表示通貨を管理",
      filterPlaceholder: "通貨を検索して追加／解除...",
      ratesLoading: "レート読込中...",
      ratesRefreshing: "更新中...",
      ratesFallback: "オフライン予備レート",
      ratesUpdated: "最新レート · {time} 更新",
      refreshRates: "レート更新",
      languageLabel: "言語",
      langAuto: "言語: 自動",
      contextMenuConvert: "サイドパネルで「%s」を換算"
    }
  };

  const CURRENCY_NAMES = {
    "zh-CN": {
      CNY: "人民币", USD: "美元", JPY: "日元", EUR: "欧元", HKD: "港币", GBP: "英镑",
      TWD: "新台币", KRW: "韩元", SGD: "新加坡元", AUD: "澳元", CAD: "加拿大元",
      NZD: "新西兰元", CHF: "瑞士法郎", MOP: "澳门元", THB: "泰铢", MYR: "马币",
      VND: "越南盾", PHP: "菲律宾比索", IDR: "印尼盾", INR: "印度卢比", RUB: "俄罗斯卢布",
      TRY: "土耳其里拉", BRL: "巴西雷亚尔", MXN: "墨西哥比索", AED: "阿联酋迪拉姆",
      SAR: "沙特里亚尔", SEK: "瑞典克朗", NOK: "挪威克朗", DKK: "丹麦克朗"
    },
    "zh-TW": {
      CNY: "人民幣", USD: "美元", JPY: "日圓", EUR: "歐元", HKD: "港幣", GBP: "英鎊",
      TWD: "新台幣", KRW: "韓元", SGD: "新加坡幣", AUD: "澳幣", CAD: "加幣",
      NZD: "紐西蘭幣", CHF: "瑞士法郎", MOP: "澳門幣", THB: "泰銖", MYR: "馬幣",
      VND: "越南盾", PHP: "菲律賓披索", IDR: "印尼盾", INR: "印度盧比", RUB: "俄羅斯盧布",
      TRY: "土耳其里拉", BRL: "巴西雷亞爾", MXN: "墨西哥披索", AED: "阿聯酋迪拉姆",
      SAR: "沙烏地里亞爾", SEK: "瑞典克朗", NOK: "挪威克朗", DKK: "丹麥克朗"
    },
    en: {
      CNY: "Chinese Yuan", USD: "US Dollar", JPY: "Japanese Yen", EUR: "Euro",
      HKD: "Hong Kong Dollar", GBP: "British Pound", TWD: "New Taiwan Dollar",
      KRW: "South Korean Won", SGD: "Singapore Dollar", AUD: "Australian Dollar",
      CAD: "Canadian Dollar", NZD: "New Zealand Dollar", CHF: "Swiss Franc",
      MOP: "Macanese Pataca", THB: "Thai Baht", MYR: "Malaysian Ringgit",
      VND: "Vietnamese Dong", PHP: "Philippine Peso", IDR: "Indonesian Rupiah",
      INR: "Indian Rupee", RUB: "Russian Ruble", TRY: "Turkish Lira",
      BRL: "Brazilian Real", MXN: "Mexican Peso", AED: "UAE Dirham",
      SAR: "Saudi Riyal", SEK: "Swedish Krona", NOK: "Norwegian Krone", DKK: "Danish Krone"
    },
    ja: {
      CNY: "人民元", USD: "米ドル", JPY: "日本円", EUR: "ユーロ", HKD: "香港ドル",
      GBP: "英ポンド", TWD: "新台湾ドル", KRW: "韓国ウォン", SGD: "シンガポールドル",
      AUD: "豪ドル", CAD: "カナダドル", NZD: "NZドル", CHF: "スイスフラン",
      MOP: "マカオ・パタカ", THB: "タイバーツ", MYR: "マレーシアリンギット",
      VND: "ベトナムドン", PHP: "フィリピンペソ", IDR: "インドネシアルピア",
      INR: "インドルピー", RUB: "ロシアルーブル", TRY: "トルコリラ",
      BRL: "ブラジルレアル", MXN: "メキシコペソ", AED: "UAEディルハム",
      SAR: "サウジリヤル", SEK: "スウェーデンクローナ", NOK: "ノルウェークローネ",
      DKK: "デンマーククローネ"
    }
  };

  function detectBrowserLang() {
    let uiLang = "";
    try {
      if (typeof chrome !== "undefined" && chrome.runtime?.id && chrome.i18n?.getUILanguage) {
        uiLang = chrome.i18n.getUILanguage();
      }
    } catch {}
    const raw = (
      uiLang ||
      (typeof navigator !== "undefined" && (navigator.language || navigator.languages?.[0])) ||
      "en"
    ).toLowerCase();

    if (raw.startsWith("zh")) {
      if (raw.includes("tw") || raw.includes("hk") || raw.includes("mo") || raw.includes("hant")) {
        return "zh-TW";
      }
      return "zh-CN";
    }
    if (raw.startsWith("ja")) return "ja";
    return "en";
  }

  function resolveLang(pref) {
    if (!pref || pref === "auto") return detectBrowserLang();
    if (MESSAGES[pref]) return pref;
    return detectBrowserLang();
  }

  function t(key, pref, vars = null) {
    const lang = resolveLang(pref);
    let str = MESSAGES[lang]?.[key] ?? MESSAGES.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v));
      }
    }
    return str;
  }

  function currencyName(code, pref) {
    const lang = resolveLang(pref);
    return CURRENCY_NAMES[lang]?.[code] || CURRENCY_NAMES.en[code] || code;
  }

  globalThis.SCC_I18N = {
    SUPPORTED_LANGS,
    detectBrowserLang,
    resolveLang,
    t,
    currencyName
  };
})();
