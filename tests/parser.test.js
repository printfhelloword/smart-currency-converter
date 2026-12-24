const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Load currencies.js and shared.js in a clean VM context (just like Chrome extension scripts)
const root = path.join(__dirname, "..");
const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
for (const file of ["currencies.js", "shared.js"]) {
  const code = fs.readFileSync(path.join(root, file), "utf8");
  vm.runInNewContext(code, sandbox, { filename: file });
}

const { formatMoney } = sandbox.SCC_DATA;
const { parseNumber, extractPriceFromText, evalSafeExpression } = sandbox.SCC_SHARED;
const DEFAULT_AMBIG = { yen: "CNY", dollar: "USD", krone: "SEK" };

test("parseNumber: CJK Wan/Yi compound, colloquial and full-width tails", () => {
  assert.equal(parseNumber("1万2000"), 12000);
  assert.equal(parseNumber("3万5"), 35000);
  assert.equal(parseNumber("3万55"), 35500);
  assert.equal(parseNumber("1万0500"), 10500);
  assert.equal(parseNumber("1万05"), 10005);
  assert.equal(parseNumber("2.5万"), 25000);
  assert.equal(parseNumber("1.2億"), 120000000);
  assert.equal(parseNumber("1亿2"), 120000000);
  assert.equal(parseNumber("1亿2000"), 120000000);
  assert.equal(parseNumber("1亿5000万"), 150000000);
  assert.equal(parseNumber("2億300萬"), 203000000);
});

test("parseNumber: prevents 1000x decimal-vs-thousands misparsing (P0 #1)", () => {
  assert.equal(parseNumber("0.500"), 0.5);
  assert.equal(parseNumber("0.005"), 0.005);
  assert.equal(parseNumber("0.125", { dotThousands: true }), 0.125);
  assert.equal(parseNumber("1.255k", { dotThousands: true }), 1255);
  assert.equal(parseNumber("1.125M"), 1125000);
  assert.equal(parseNumber("150.000", { dotThousands: true }), 150000);
  assert.equal(parseNumber("1.299.000"), 1299000);
  assert.equal(parseNumber("1.500", { dotThousands: false }), 1.5);
  assert.equal(parseNumber("1.299,99", { dotThousands: true }), 1299.99);
  assert.equal(parseNumber("1299,50", { dotThousands: true }), 1299.5);
  assert.equal(parseNumber("1'299.00"), 1299);
  assert.equal(parseNumber("1,49,999"), 149999);
  assert.equal(parseNumber("1\u00A0500"), 1500);
});

test("extractPriceFromText: P0 #1 small decimals & scaled prices never truncated", () => {
  const cases = [
    ["0.500 USD", "USD", 0.5],
    ["0.005 USD", "USD", 0.005],
    ["€0.125", "EUR", 0.125],
    ["€1.255k", "EUR", 1255],
    ["JPY 0.500", "JPY", 0.5],
    ["$1.125M", "USD", 1125000],
    ["$1.255k", "USD", 1255],
    ["$0.015", "USD", 0.015],
    ["$0.005", "USD", 0.005],
    ["1亿5000万元", "CNY", 150000000]
  ];
  for (const [text, code, amount] of cases) {
    const res = extractPriceFromText(text, DEFAULT_AMBIG);
    assert.ok(res, `Should match: ${text}`);
    assert.equal(res.code, code, `Code mismatch for ${text}`);
    assert.equal(res.amount, amount, `Amount mismatch for ${text}`);
  }
});

test("extractPriceFromText: P0 #2 left word boundaries prevent prefix hijacking", () => {
  // Full-uppercase English words must NOT trigger ISO prefixes
  const shouldIgnore = [
    "COUNTRY 50",
    "ENTRY 5",
    "AMATEUR 5",
    "ENTREPRENEUR 100",
    "GRUB 2",
    "AutoCAD 2025",
    "CAESAR 3",
    "FRAUD 2024"
  ];
  for (const text of shouldIgnore) {
    assert.equal(extractPriceFromText(text, DEFAULT_AMBIG), null, `Should NOT match: ${text}`);
  }

  // Words glued to $ must NOT hijack into S$/NT$/A$/C$/R$
  assert.equal(extractPriceFromText("COSTS$100", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("DISCOUNT$50", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("AMOUNT$100", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("RENT$1200", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("EXTRA$10", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("MAC$999", DEFAULT_AMBIG).code, "USD");
  assert.equal(extractPriceFromText("FOR$10", DEFAULT_AMBIG).code, "USD");

  // Explicit AUS$/CAD$ prefixes resolve cleanly
  const aus = extractPriceFromText("AUS$50", DEFAULT_AMBIG);
  assert.equal(aus.code, "AUD");
  assert.equal(aus.amount, 50);
  const cad = extractPriceFromText("CAD$50", DEFAULT_AMBIG);
  assert.equal(cad.code, "CAD");
  assert.equal(cad.amount, 50);
});

test("extractPriceFromText: prevents Chinese single-char false positives while supporting e-commerce phrases", () => {
  const falsePositives = [
    "3元组",
    "这是一个 5元器件 列表",
    "2024元旦快乐",
    "2024元年",
    "搬了 2块砖",
    "100元首会议",
    "3元方程"
  ];
  for (const text of falsePositives) {
    assert.equal(extractPriceFromText(text, DEFAULT_AMBIG), null, `Should NOT match: ${text}`);
  }

  const validPhrases = [
    ["100元", "CNY", 100],
    ["售价 100元起", "CNY", 100],
    ["共计 100元整", "CNY", 100],
    ["大约 100元左右", "CNY", 100],
    ["满 100元以上 包邮", "CNY", 100],
    ["100元/月", "CNY", 100],
    ["100块钱", "CNY", 100],
    ["领 50元券", "CNY", 50],
    ["20元优惠券", "CNY", 20],
    ["100元红包", "CNY", 100],
    ["10元包邮", "CNY", 10],
    ["199元到手", "CNY", 199],
    ["5元一斤", "CNY", 5],
    ["100元一天", "CNY", 100],
    ["3万5元", "CNY", 35000],
    ["1.5万元", "CNY", 15000],
    ["约 350 美元", "USD", 350],
    ["1万2000円", "JPY", 12000],
    ["2.5万円", "JPY", 25000],
    ["500港币", "HKD", 500],
    ["100元人民币", "CNY", 100]
  ];
  for (const [text, code, amount] of validPhrases) {
    const res = extractPriceFromText(text, DEFAULT_AMBIG);
    assert.ok(res, `Should match: ${text}`);
    assert.equal(res.code, code, `Code mismatch for ${text}`);
    assert.equal(res.amount, amount, `Amount mismatch for ${text}`);
  }

  // Explicit trailing 元/円 overrides ambiguous ¥
  const jpAmbig = { yen: "JPY", dollar: "USD", krone: "SEK" };
  assert.equal(extractPriceFromText("¥100元", jpAmbig).code, "CNY");
  assert.equal(extractPriceFromText("¥100円", DEFAULT_AMBIG).code, "JPY");
});

test("extractPriceFromText: European/Russian/Turkish/Korean suffixes, NBSP & multi-currency", () => {
  const cases = [
    ["29,99 €", "EUR", 29.99],
    ["1 299,99 €", "EUR", 1299.99],
    ["19,90€", "EUR", 19.9],
    ["1 500 ₽", "RUB", 1500],
    ["2990₽", "RUB", 2990],
    ["299,90 ₺", "TRY", 299.9],
    ["15,000원", "KRW", 15000],
    ["15,000₩", "KRW", 15000],
    ["1\u00A0500 kr", "SEK", 1500],
    ["KR 299", "SEK", 299],
    ["Kr 299", "SEK", 299],
    ["RP 150.000", "IDR", 150000],
    ["S$100", "SGD", 100],
    ["A$50", "AUD", 50],
    ["C$20", "CAD", 20],
    ["R$10,50", "BRL", 10.5],
    ["HK$280", "HKD", 280],
    ["NT$1,200", "TWD", 1200],
    ["$2899", "USD", 2899],
    ["€1.299,99", "EUR", 1299.99],
    ["CHF 1'299.00", "CHF", 1299],
    ["Rp 150.000", "IDR", 150000],
    ["₹1,49,999", "INR", 149999],
    ["496.08 INR", "INR", 496.08],
    ["1.5k USD", "USD", 1500],
    ["2.5M VND", "VND", 2500000],
    ["kr 299", "SEK", 299],
    ["299 kr", "SEK", 299],
    ["¥780", "CNY", 780]
  ];
  for (const [text, code, amount] of cases) {
    const res = extractPriceFromText(text, DEFAULT_AMBIG);
    assert.ok(res, `Should match: ${text}`);
    assert.equal(res.code, code, `Code mismatch for ${text}`);
    assert.equal(res.amount, amount, `Amount mismatch for ${text}`);
  }
});

test("extractPriceFromText: lazy ambiguous detection skips DOM check for unambiguous currencies", () => {
  let calls = 0;
  const getter = () => {
    calls++;
    return { yen: "JPY", dollar: "AUD", krone: "NOK" };
  };

  assert.equal(extractPriceFromText("€99.50", getter).code, "EUR");
  assert.equal(extractPriceFromText("S$120", getter).code, "SGD");
  assert.equal(extractPriceFromText("100元", getter).code, "CNY");
  assert.equal(extractPriceFromText("500 JPY", getter).code, "JPY");
  assert.equal(calls, 0, "Unambiguous currencies must not invoke ambig getter");

  assert.equal(extractPriceFromText("¥780", getter).code, "JPY");
  assert.equal(calls, 1, "Ambiguous ¥ should invoke ambig getter once");
});

test("evalSafeExpression: leading decimals, full-width operators, parens & safety (P0 #1)", () => {
  assert.equal(evalSafeExpression(".5"), 0.5);
  assert.equal(evalSafeExpression("100 * .5"), 50);
  assert.equal(evalSafeExpression("100 + .25"), 100.25);
  assert.equal(evalSafeExpression("780×12"), 9360);
  assert.equal(evalSafeExpression("1000÷4"), 250);
  assert.equal(evalSafeExpression("（100+200）×2"), 600);
  assert.equal(evalSafeExpression("1,000 + 250 * 2"), 1500);
  assert.equal(evalSafeExpression("(1500 + 300) * 0.9"), 1620);
  assert.equal(evalSafeExpression("-50 + 120"), 70);
  assert.ok(Number.isNaN(evalSafeExpression("(100+200")));
  assert.ok(Number.isNaN(evalSafeExpression("1..5")));
  assert.ok(Number.isNaN(evalSafeExpression("alert(1)")));
  assert.ok(Number.isNaN(evalSafeExpression("")));
});

test("formatMoney: negative sign placement and calculator precision", () => {
  assert.equal(formatMoney(-50, "USD"), "-$50.00");
  assert.equal(formatMoney(-1200.5, "CNY"), "-¥1,200.50");
  assert.equal(formatMoney(10000.5, "USD"), "$10,001");
  assert.equal(formatMoney(10000.5, "USD", { keepDecimals: true }), "$10,000.50");
  assert.equal(formatMoney(10000.5, "JPY", { keepDecimals: true }), "JP¥10,001");
});
