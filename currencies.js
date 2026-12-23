// Shared currency metadata & fallback rates (base: 1 CNY)
(() => {
  const CURRENCIES = [
    { code: "CNY", name: "人民币", symbol: "¥", flag: "🇨🇳", zeroDecimal: false, fallbackRate: 1 },
    { code: "USD", name: "美元", symbol: "$", flag: "🇺🇸", zeroDecimal: false, fallbackRate: 0.138 },
    { code: "JPY", name: "日元", symbol: "JP¥", flag: "🇯🇵", zeroDecimal: true, fallbackRate: 21.0 },
    { code: "EUR", name: "欧元", symbol: "€", flag: "🇪🇺", zeroDecimal: false, fallbackRate: 0.128 },
    { code: "HKD", name: "港币", symbol: "HK$", flag: "🇭🇰", zeroDecimal: false, fallbackRate: 1.07 },
    { code: "GBP", name: "英镑", symbol: "£", flag: "🇬🇧", zeroDecimal: false, fallbackRate: 0.109 },
    { code: "TWD", name: "新台币", symbol: "NT$", flag: "🇹🇼", zeroDecimal: true, fallbackRate: 4.45 },
    { code: "KRW", name: "韩元", symbol: "₩", flag: "🇰🇷", zeroDecimal: true, fallbackRate: 190.0 },
    { code: "SGD", name: "新加坡元", symbol: "S$", flag: "🇸🇬", zeroDecimal: false, fallbackRate: 0.186 },
    { code: "AUD", name: "澳元", symbol: "A$", flag: "🇦🇺", zeroDecimal: false, fallbackRate: 0.212 },
    { code: "CAD", name: "加拿大元", symbol: "C$", flag: "🇨🇦", zeroDecimal: false, fallbackRate: 0.191 },
    { code: "NZD", name: "新西兰元", symbol: "NZ$", flag: "🇳🇿", zeroDecimal: false, fallbackRate: 0.231 },
    { code: "CHF", name: "瑞士法郎", symbol: "CHF ", flag: "🇨🇭", zeroDecimal: false, fallbackRate: 0.122 },
    { code: "MOP", name: "澳门元", symbol: "MOP$", flag: "🇲🇴", zeroDecimal: false, fallbackRate: 1.11 },
    { code: "THB", name: "泰铢", symbol: "฿", flag: "🇹🇭", zeroDecimal: false, fallbackRate: 4.8 },
    { code: "MYR", name: "马币", symbol: "RM", flag: "🇲🇾", zeroDecimal: false, fallbackRate: 0.62 },
    { code: "VND", name: "越南盾", symbol: "₫", flag: "🇻🇳", zeroDecimal: true, fallbackRate: 3500.0 },
    { code: "PHP", name: "菲律宾比索", symbol: "₱", flag: "🇵🇭", zeroDecimal: false, fallbackRate: 7.9 },
    { code: "IDR", name: "印尼盾", symbol: "Rp ", flag: "🇮🇩", zeroDecimal: true, fallbackRate: 2200.0 },
    { code: "INR", name: "印度卢比", symbol: "₹", flag: "🇮🇳", zeroDecimal: false, fallbackRate: 11.6 },
    { code: "RUB", name: "俄罗斯卢布", symbol: "₽", flag: "🇷🇺", zeroDecimal: false, fallbackRate: 13.5 },
    { code: "TRY", name: "土耳其里拉", symbol: "₺", flag: "🇹🇷", zeroDecimal: false, fallbackRate: 4.7 },
    { code: "BRL", name: "巴西雷亚尔", symbol: "R$", flag: "🇧🇷", zeroDecimal: false, fallbackRate: 0.8 },
    { code: "MXN", name: "墨西哥比索", symbol: "MX$", flag: "🇲🇽", zeroDecimal: false, fallbackRate: 2.75 },
    { code: "AED", name: "阿联酋迪拉姆", symbol: "AED ", flag: "🇦🇪", zeroDecimal: false, fallbackRate: 0.507 },
    { code: "SAR", name: "沙特里亚尔", symbol: "SAR ", flag: "🇸🇦", zeroDecimal: false, fallbackRate: 0.518 },
    { code: "SEK", name: "瑞典克朗", symbol: "kr ", flag: "🇸🇪", zeroDecimal: false, fallbackRate: 1.48 },
    { code: "NOK", name: "挪威克朗", symbol: "kr ", flag: "🇳🇴", zeroDecimal: false, fallbackRate: 1.52 },
    { code: "DKK", name: "丹麦克朗", symbol: "kr ", flag: "🇩🇰", zeroDecimal: false, fallbackRate: 0.95 }
  ];

  const CURRENCY_MAP = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));
  const FALLBACK_RATES = Object.fromEntries(CURRENCIES.map((c) => [c.code, c.fallbackRate]));

  function formatMoney(value, code) {
    const meta = CURRENCY_MAP[code];
    const decimals = meta?.zeroDecimal || Math.abs(value) >= 10000 ? 0 : 2;
    const symbol = meta?.symbol ?? `${code} `;
    const num = value.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    return `${symbol}${num}`;
  }

  function formatNumberOnly(value, code) {
    const meta = CURRENCY_MAP[code];
    const decimals = meta?.zeroDecimal || Math.abs(value) >= 10000 ? 0 : 2;
    return value.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  globalThis.SCC_DATA = {
    CURRENCIES,
    CURRENCY_MAP,
    FALLBACK_RATES,
    DEFAULT_TARGETS: ["CNY", "USD", "EUR"],
    formatMoney,
    formatNumberOnly
  };
})();
