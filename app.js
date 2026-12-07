import { ledgerKey, ledgerStorage, preferencesKey } from "./ledger-storage.js";
import { wallets, categories, kinds, today, uid, asCents, monthOffset, periodFor, periodStart, emptyState, sampleState, sums, balances, sumObject, groupRecords, indexGroupRecords, groupTotals, validBorrowedRepayments, snapshot, monthly } from "./model.js";
import { translate } from "./i18n.js";
import { addDays, billCalendar, billFrequencies, compareBudgetMonths, goalSaved, indexBillPayments, nextBillDue, totalReserved } from "./planning.js";
import { encodeLedgerCsv, filterLedgerRows, formatLedgerBackup, maxBackupBytes, parseLedgerBackup } from "./ledger-io.js";

const main = document.querySelector("#main");
const nav = document.querySelector("#nav");
const mobileNavElement = document.querySelector("#mobile-nav");
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const editor = document.querySelector("#editor");
const form = document.querySelector("#entry-form");
const body = document.querySelector("#dialog-body");
const error = document.querySelector("#form-error");
const saveButton = document.querySelector("#save-button");
const toast = document.querySelector("#toast");
const brandName = "SUITEKY";
const dataKey = ledgerKey;
const demoKey = "takar-khata-demo-v1";
const activeLedgerKey = () => demo ? demoKey : dataKey;
const restorePointKey = key => `${key}-previous`;
const modeKey = "takar-khata-mode-v1";
const t = text => translate(text, preferences.language);
const ledgerText = text => demo ? t(text) : text;
const pages = {
  home: ["আজকের হিসাব", "হোম", "home"],
  transactions: ["লেনদেন", "লেনদেন", "transactions"],
  loan: ["ধারের খাতা", "ধার", "loan"],
  market: ["বাজারের খাতা", "বাজার", "market"],
  invest: ["বিনিয়োগ", "বিনিয়োগ", "invest"],
  bills: ["বিলের তালিকা", "বিলের তালিকা", "bill"],
  goals: ["সঞ্চয়ের লক্ষ্যসমূহ", "সঞ্চয়ের লক্ষ্যসমূহ", "goal"],
  report: ["মাসিক রিপোর্ট", "রিপোর্ট", "report"],
  books: ["খাতা", "খাতা", "books"],
  settings: ["সেটিংস", "সেটিংস", "settings"]
};
const ledgerPages = ["loan", "market", "invest", "bills", "goals"];
const ledgerDetails = {
  loan: "কাকে ধার দিয়েছ, কার কাছ থেকে নিয়েছ, আর কত ফেরত বাকি।",
  market: "অগ্রিম, বাজারের খরচ ও ফেরতের হিসাব।",
  invest: "কোথায় কত দিয়েছ আর এখন কত মূল্য দেখাচ্ছে।",
  bills: "নিয়মিত বিল, একবারের বিল আর পরের তারিখ দেখে রাখো।",
  goals: "আলাদা লক্ষ্য বানিয়ে কত টাকা জমা রেখেছ দেখো।"
};
const desktopNavKeys = ["home", "transactions", ...ledgerPages, "report"];
const mobileNavLabels = {
  home: "হোম", transactions: "কার্যক্রম", books: "খাতা", report: "রিপোর্ট", settings: "সেটিংস"
};
const walletNames = Object.fromEntries(wallets.map(wallet => [wallet.id, wallet.name]));
let number, months, dates, fullDates, reportMonths;
const money = cents => `${cents < 0 ? "−" : ""}৳${number.format(Math.abs(cents) / 100)}`;
const compactNumber = cents => Math.abs(cents) >= 100000
  ? `${number.format(cents / 100000)}${t("হা.")}`
  : number.format(cents / 100);
const monthName = month => months.format(new Date(`${month}-01T12:00:00Z`));
const fullDatesMonth = month => reportMonths.format(new Date(`${month}-01T12:00:00Z`));
const banglaChartMonths = ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুল", "আগ", "সেপ", "অক্ট", "নভ", "ডিস"];
const chartMonth = month => preferences.language === "bn" ? banglaChartMonths[Number(month.slice(5)) - 1] : monthName(month);
const dateName = date => dates.format(new Date(`${date}T12:00:00Z`));
const planDate = date => date.slice(0, 4) === today().slice(0, 4)
  ? dateName(date)
  : fullDates.format(new Date(`${date}T12:00:00Z`));
const html = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const icon = id => `<img alt="" src="/icons/${id}.svg" width="20" height="20">`;
const glyph = (id, color = "") => `<span class="glyph ${color}" aria-hidden="true">${icon(id)}</span>`;
const pageNow = () => {
  const key = location.hash.slice(1);
  if (key === "profile") return "settings";
  return Object.hasOwn(pages, key) ? key : "home";
};
function storageRead(key) {
  try { return ledgerStorage.getItem(key); } catch { return null; }
}
function getState(demo) {
  try {
    const data = JSON.parse(storageRead(demo ? demoKey : dataKey));
    return data?.profile && Array.isArray(data.transactions) && Array.isArray(data.groups)
      ? { ...data, planning: data.planning ?? { bills: [], goals: [] } }
      : (demo ? sampleState() : emptyState());
  } catch {
    return demo ? sampleState() : emptyState();
  }
}
function readPreferences() {
  try {
    const data = JSON.parse(storageRead(preferencesKey));
    return { language: data?.language === "bn" ? "bn" : "en", theme: ["light", "dark", "system"].includes(data?.theme) ? data.theme : "light" };
  } catch {
    return { language: "en", theme: "light" };
  }
}
let preferences = readPreferences();
let demo = storageRead(modeKey) !== "personal";
let state = getState(demo);
let month = periodFor(today(), state.profile.startDay);
let action = null;
let toastTimer;
const initialFilters = { query: "", type: "all", wallet: "all", period: "all", from: "", to: "" };
let txFilters = { ...initialFilters };
const timeFilters = [["all", "সব তারিখ"], ["current", "চলতি বাজেট মাস"], ["previous", "আগের বাজেট মাস"], ["custom", "তারিখ বেছে নাও"]];

function applyTheme() {
  const dark = preferences.theme === "dark" || (preferences.theme === "system" && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0e151d" : "#f1f6f2";
}

function applyPreferences() {
  const locale = preferences.language === "bn" ? "bn-BD" : "en-GB";
  number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  months = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  reportMonths = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  dates = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  fullDates = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  document.documentElement.lang = preferences.language;
  applyTheme();
  document.title = brandName;
  document.querySelectorAll(".suiteky-brand").forEach(link => link.setAttribute("aria-label", t("SUITEKY হোম")));
  const description = t("নিজের আয়, খরচ, ধার, বাজার ও বিনিয়োগের হিসাব।");
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('meta[property="og:description"]').content = description;
  document.querySelectorAll("[data-text]").forEach(element => { element.textContent = t(element.dataset.text); });
  nav.setAttribute("aria-label", t("প্রধান মেনু"));
  document.querySelector("#global-add").setAttribute("aria-label", t("নতুন হিসাব"));
  mobileNavElement.setAttribute("aria-label", t("প্রধান মেনু"));
  document.querySelector("#dialog-close").setAttribute("aria-label", t("বন্ধ করো"));

}

function updatePreferences(changes, focusId) {
  const profileForm = document.querySelector("#profile-form");
  const draft = profileForm ? new FormData(profileForm) : null;
  preferences = { ...preferences, ...changes };
  try { ledgerStorage.setItem(preferencesKey, JSON.stringify(preferences)); } catch {}
  applyPreferences();
  render();
  if (draft) {
    const updatedForm = document.querySelector("#profile-form");
    for (const [name, value] of draft) updatedForm.elements.namedItem(name).value = value;
  }
  if (focusId) document.getElementById(focusId)?.focus();
}

function notify(message) {
  toast.textContent = t(message);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
}
function persist(message = "হিসাব সংরক্ষণ হয়েছে") {
  try {
    ledgerStorage.setItem(activeLedgerKey(), JSON.stringify(state));
    ledgerStorage.setItem(modeKey, demo ? "demo" : "personal");
    if (demo) notify(message);
  } catch {
    notify("ব্রাউজারে সংরক্ষণ করা যায়নি।");
  }
  render();
}
function changeMode(next) {
  demo = next;
  state = getState(demo);
  month = periodFor(today(), state.profile.startDay);
  persist(demo ? "নমুনা হিসাব চালু হয়েছে" : "নিজের হিসাব চালু হয়েছে");
}
function heading(title, detail = "", tools = "") {
  return `<header class="page-head"><div><h1>${t(title)}</h1>${detail ? `<p>${t(detail)}</p>` : ""}</div>${tools ? `<div class="heading-actions">${tools}</div>` : ""}</header>`;
}
function panelHead(title, detail = "", tools = "", translateTitle = true) {
  return `<div class="panel-head"><div><h2>${translateTitle ? t(title) : title}</h2>${detail ? `<p>${t(detail)}</p>` : ""}</div>${tools}</div>`;
}
const addButton = (label, kind = "") => `<button class="button quiet small" data-action="add" data-kind="${kind}"><b aria-hidden="true">＋</b> ${t(label)}</button>`;
const monthPicker = () => `<label class="date-field">${icon("calendar")} <span>${t("মাস")}</span><input type="month" value="${month}" aria-label="${t("রিপোর্টের মাস")}" id="month-picker"></label>`;
const empty = message => `<p class="empty">${t(message)}</p>`;
const pageLink = (page, label) => `<a href="#${page}">${t(label)}</a>`;
const actionButton = (type, label) => `<button class="button quiet small" data-action="${type}">${t(label)}</button>`;
const guideButton = () => `<button class="button quiet small" type="button" data-guide>${t("ব্যবহার গাইড")}</button>`;

function metric(label, value, detail, symbol, color = "", featured = false) {
  return `<article class="metric ${featured ? "featured" : ""}"><div class="metric-head">${glyph(symbol, color)}${t(label)}</div><strong>${money(value)}</strong><p class="metric-note">${t(detail)}</p></article>`;
}
function sortRows(rows) {
  return rows.slice().reverse().sort((a, b) => b.date.localeCompare(a.date));
}
function rowDescription(row) {
  const kind = kinds[row.type];
  return !row.label || row.label === kind.label ? t(kind.label) : ledgerText(row.label);
}
function rowHtml(row, controls) {
  const kind = kinds[row.type];
  const label = html(rowDescription(row));
  const description = [dateName(row.date), t(row.category || kind.label), t(walletNames[row.wallet]), row.toWallet && t(walletNames[row.toWallet])].filter(Boolean).map(html).join(" · ");
  const direction = row.type === "transfer" ? "" : kind.direction > 0 ? "+" : "−";
  return `<li class="item ${controls ? "editable" : ""}">${glyph(kind.icon, kind.color)}<div class="item-name"><strong>${label}</strong><small>${description}</small></div><span class="amount ${kind.direction > 0 ? "positive" : ""}">${direction}${money(row.amount)}</span>${controls ? `<div class="row-buttons"><button class="icon-button" data-action="edit" data-id="${html(row.id)}" aria-label="${t("সম্পাদনা")}: ${label}">${icon("edit")}</button><button class="icon-button" data-action="delete" data-id="${html(row.id)}" aria-label="${t("মুছুন")}: ${label}">${icon("trash")}</button></div>` : ""}</li>`;
}
function rowList(rows, controls = false, limit) {
  return rows.length ? `<ul class="item-list">${sortRows(rows).slice(0, limit).map(row => rowHtml(row, controls)).join("")}</ul>` : empty("এখনো কোনো লেনদেন নেই।");
}
function chartStep(range) {
  const target = Math.max(100, range / 3);
  const unit = 10 ** Math.floor(Math.log10(target));
  return [1, 2, 5, 10].find(multiplier => multiplier * unit >= target) * unit;
}
function bars(periods) {
  const max = Math.max(...periods.flatMap(item => [item.report.income, item.report.expense]), 0);
  const step = chartStep(max);
  const maximum = step * 3;
  const ticks = [maximum, step * 2, step, 0].map(value => `<span>${compactNumber(value)}</span>`).join("");
  const selected = periods.at(-1);
  const groups = periods.map(({ month: key, report }) => {
    const caption = fullDatesMonth(key);
    const income = money(report.income);
    const expense = money(report.expense);
    const label = `${caption}, ${t("আয়")} ${income}, ${t("খরচ")} ${expense}`;
    return `<button type="button" class="bar-group" data-action="chart-month" data-month="${key}"
      data-caption="${html(caption)}" data-income="${html(income)}" data-expense="${html(expense)}"
      aria-pressed="${key === selected.month}" aria-label="${html(label)}" title="${html(label)}">
      <span class="bar" style="height:${report.income / maximum * 100}%" aria-hidden="true"></span>
      <span class="bar alt" style="height:${report.expense / maximum * 100}%" aria-hidden="true"></span>
    </button>`;
  }).join("");
  return `<div class="bar-chart">
    <div class="chart-readout" aria-live="polite">
      <strong class="chart-readout-month" data-chart-caption>${fullDatesMonth(selected.month)}</strong>
      <div class="chart-reading"><i aria-hidden="true"></i><span>${t("আয়")}</span><strong data-chart-income>${money(selected.report.income)}</strong></div>
      <div class="chart-reading expense"><i aria-hidden="true"></i><span>${t("নিজের খরচ")}</span><strong data-chart-expense>${money(selected.report.expense)}</strong></div>
    </div>
    <div class="chart">
      <div class="chart-axes" aria-hidden="true">${ticks}</div>
      <div class="chart-plot">${groups}</div>
      <div class="chart-labels" aria-hidden="true">${periods.map(item =>
        `<span data-chart-label="${item.month}" class="${item.month === selected.month ? "selected" : ""}">${chartMonth(item.month)}</span>`
      ).join("")}</div>
    </div>
  </div>`;
}
function selectChartMonth(button) {
  const chart = button.closest(".bar-chart");
  const { month, caption, income, expense } = button.dataset;
  chart.querySelectorAll(".bar-group").forEach(item => {
    item.setAttribute("aria-pressed", String(item === button));
  });
  chart.querySelectorAll("[data-chart-label]").forEach(label => {
    label.classList.toggle("selected", label.dataset.chartLabel === month);
  });
  chart.querySelector("[data-chart-caption]").textContent = caption;
  chart.querySelector("[data-chart-income]").textContent = income;
  chart.querySelector("[data-chart-expense]").textContent = expense;
}
const lastPeriods = () => Array.from({ length: 6 }, (_, index) => {
  const key = monthOffset(month, index - 5);
  return { month: key, report: monthly(state, key) };
});
function balanceCard(cash, reserved) {
  const walletBalances = balances(state);
  return `<section class="balance-card">
    <div class="balance-head">
      <h2>${glyph("wallet", "dark")}${t("মোট ওয়ালেট ব্যালেন্স")}</h2>
      <button class="button balance-edit" data-action="wallets" type="button">${icon("edit")}${t("ব্যালেন্স ঠিক করো")}</button>
    </div>
    <strong class="balance-value">${money(cash)}</strong>
    ${reserved ? `<dl class="balance-reserved">
      <div><dt>${t("খরচের জন্য বাকি")}</dt><dd>${money(cash - reserved)}</dd></div>
      <div><dt>${t("সব লক্ষ্যে রাখা টাকা")}</dt><dd>${money(reserved)}</dd></div>
    </dl>` : ""}
    <dl class="balance-wallets">${wallets.map(wallet => `<div><dt>${t(wallet.name)}</dt><dd>${money(walletBalances[wallet.id])}</dd></div>`).join("")}</dl>
  </section>`;
}
function overviewStat(label, value, symbol, color = "", note = "") {
  return `<li class="overview-stat">
    ${glyph(symbol, color)}
    <div class="overview-stat-label"><span>${t(label)}</span>${note ? `<small>${note}</small>` : ""}</div>
    <strong class="overview-stat-amount">${money(value)}</strong>
  </li>`;
}
function budgetRows(report) {
  const active = categories.filter(name => state.budget[name] > 0);
  return active.length ? active.map(name => {
    const budget = state.budget[name];
    const spent = report.breakdown[name];
    const percent = Math.min(100, Math.round(spent / budget * 100));
    return `<div class="budget-row"><div class="budget-label"><strong>${t(name)}</strong><span>${money(spent)} / ${money(budget)}</span></div><div class="progress" role="progressbar" aria-label="${t(name)} · ${t("বাজেট")}" aria-valuenow="${percent}"><span class="${spent > budget ? "over" : ""}" style="width:${percent}%"></span></div></div>`;
  }).join("") : empty("খাত অনুযায়ী মাসিক বাজেট যোগ করো।");
}
function home() {
  const total = snapshot(state);
  const reserved = totalReserved(state);
  const report = monthly(state, month);
  const calendar = billCalendar(state);
  const dueNow = calendar.filter(({ bill, due }) => !bill.paused && due && due <= today()).length;
  return [
    heading(pages.home[0], "", monthPicker() + guideButton()),
    demo ? `<div class="demo-bar"><span>${t("নমুনা হিসাব দেখছ।")}</span><button data-action="personal">${t("নিজের হিসাব শুরু")}</button></div>` : "",
    dueNow ? `<div class="bill-alert">${glyph("bill", "gold")}<strong>${t("যেসব বিলের তারিখ এসেছে")}: ${number.format(dueNow)}</strong>
      ${pageLink("bills", "বিল দেখো")}</div>` : "",
    `<div class="overview-summary">
      ${balanceCard(total.cash, reserved)}
      <ul class="panel overview-stats">
        ${overviewStat("এই মাসের খরচ", report.expense, "transactions", "", fullDatesMonth(month))}
        ${overviewStat("বিনিয়োগে আছে", total.investedValue, "invest", "purple", `${t("দিয়েছ")} ${money(total.invested)}`)}
        ${overviewStat("আমার মোট পাওনা", total.receivables, "loan", "gold", t("ধার ও বাজারের হিসাব"))}
        ${overviewStat("আমার মোট দেনা", total.payables, "loan", "gold", t("ধার ও বাজারের হিসাব"))}
      </ul>
    </div>`,
    `<div class="dashboard-row overview-content">
      <section class="panel overview-chart">${panelHead("আয় ও খরচ", "গত ৬ মাস", pageLink("report", "রিপোর্ট দেখো"))}
        ${bars(lastPeriods())}</section><div class="overview-planning">${upcomingBills(calendar)}${savingsOverview(reserved)}</div>
    </div>`,
    `<div class="dashboard-row overview-content">
      <section class="panel">${panelHead("সাম্প্রতিক হিসাব", "", pageLink("transactions", "সব দেখো"))}
        ${rowList(state.transactions, false, 5)}</section>
      <section class="panel">${panelHead("মাসের বাজেট", "", actionButton("budget", "বাজেট ঠিক করো"))}${budgetRows(report)}</section>
    </div>`
  ].join("");
}
function filtersActive() {
  return Object.keys(initialFilters).some(key => txFilters[key] !== initialFilters[key]);
}
function filteredTransactions() {
  let { from, to } = txFilters;
  let before = "";
  if (txFilters.period === "current" || txFilters.period === "previous") {
    const budgetStart = state.profile.startDay;
    const activeMonth = periodFor(today(), budgetStart);
    const filterMonth = txFilters.period === "previous" ? monthOffset(activeMonth, -1) : activeMonth;
    from = periodStart(filterMonth, budgetStart);
    before = periodStart(monthOffset(filterMonth, 1), budgetStart);
    to = "";
  } else if (txFilters.period !== "custom") {
    from = "";
    to = "";
  }
  return filterLedgerRows(state.transactions, { ...txFilters, from, to, before }, row => [
    row.label, rowDescription(row), row.category, t(row.category), kinds[row.type].label, t(kinds[row.type].label),
    walletNames[row.wallet], t(walletNames[row.wallet]), walletNames[row.toWallet], t(walletNames[row.toWallet]),
    String(row.amount / 100), number.format(row.amount / 100)
  ]);
}
function renderTransactionRows(rows) {
  if (txFilters.period === "custom" && txFilters.from && txFilters.to && txFilters.from > txFilters.to) {
    return `<p class="form-error" role="alert">${t("শেষের তারিখ শুরুর তারিখের পরে বা একই দিন হতে হবে।")}</p>`;
  }
  return rows.length ? rowList(rows, true) : empty(filtersActive() ? "এই ফিল্টারে কোনো লেনদেন পাওয়া যায়নি।" : "এখনো কোনো লেনদেন নেই।");
}
function transactionCount(rows) {
  return `${t("মিলেছে")}: ${number.format(rows.length)} / ${number.format(state.transactions.length)}`;
}
function transactions() {
  const rows = filteredTransactions();
  return heading("লেনদেন", "সব আয়, খরচ ও টাকা আসা-যাওয়ার হিসাব।",
    `<button class="button quiet" data-action="export-csv" id="tx-export" ${rows.length ? "" : "disabled"}>${t("CSV ডাউনলোড")}</button>`) + `
    <section class="panel">
      <div class="form-grid tx-filters">
        ${input("খুঁজে দেখো", "query", txFilters.query, `id="tx-query" placeholder="${t("নাম, খাত বা ওয়ালেট")}"`, true)}
        ${select("ধরন", "type", [["all", "সব লেনদেন"], ...Object.entries(kinds).map(([key, value]) => [key, value.label])], txFilters.type, false, "tx-type")}
        ${select("ওয়ালেট", "wallet", [["all", "সব ওয়ালেট"], ...walletOptions], txFilters.wallet, false, "tx-wallet")}
        ${select("সময়", "period", timeFilters, txFilters.period, false, "tx-period")}
        <div class="form-grid tx-dates" id="tx-dates" ${txFilters.period === "custom" ? "" : "hidden"}>
          ${input("শুরুর তারিখ", "from", txFilters.from, 'type="date" id="tx-from"')}
          ${input("শেষের তারিখ", "to", txFilters.to, 'type="date" id="tx-to"')}
        </div>
      </div>
      <div class="tx-toolbar">
        <p id="tx-count" aria-live="polite">${transactionCount(rows)}</p>
        <button class="button quiet small" id="tx-clear" data-action="clear-filters" ${filtersActive() ? "" : "disabled"}>${t("ফিল্টার মুছো")}</button>
      </div>
      <div id="tx-results">${renderTransactionRows(rows)}</div>
    </section>`;
}
function refreshTransactionList() {
  const rows = filteredTransactions();
  document.querySelector("#tx-dates").hidden = txFilters.period !== "custom";
  document.querySelector("#tx-count").textContent = transactionCount(rows);
  document.querySelector("#tx-results").innerHTML = renderTransactionRows(rows);
  document.querySelector("#tx-export").disabled = !rows.length;
  document.querySelector("#tx-clear").disabled = !filtersActive();
}
const groupLabel = { loan: "ধার", market: "বাজার", invest: "বিনিয়োগ" };
const groupNew = { loan: "lend", market: "market-pay", invest: "invest" };
function groupButton(label, type, id) {
  return `<button class="button quiet small" data-action="linked" data-kind="${type}" data-id="${html(id)}">${t(label)}</button>`;
}
function groupCard(group, rows) {
  const record = groupTotals(group, rows);
  const button = (label, type) => groupButton(label, type, group.id);
  let data, actions, badge;
  if (group.type === "loan" && group.borrowed) {
    data = [["ধার নিয়েছ", record.principal], ["ধার শোধ করেছ", record.repaid], ["ফেরত দিতে বাকি", -record.due]];
    badge = record.due < 0 ? "ফেরত দিতে বাকি" : "মিটেছে";
    actions = button("আরও ধার নিলাম", "borrow") + (record.due < 0 ? button("ফেরত দিলাম", "loan-pay") : "");
  } else if (group.type === "loan") {
    data = [["ধার দিয়েছ", record.given], ["ফেরত পেয়েছ", record.received], ["পাওনা", record.due]];
    badge = record.due > 0 ? "পাওনা আছে" : "মিটেছে";
    actions = button("আরও ধার", "lend") + (record.due > 0 ? button("ফেরত পেয়েছি", "loan-back") : "");
  } else if (group.type === "market") {
    const fromPocket = Math.max(0, record.paid - record.advance);
    data = [["অগ্রিম পেয়েছ", record.advance], ["বাজারের মোট", record.paid], ["পকেট থেকে", fromPocket], ["ফেরত পেয়েছ", record.received], ["ফেরত দিয়েছ", record.returned], [record.due < 0 ? "ফেরত দিতে হবে" : "পাওনা", Math.abs(record.due)]];
    badge = record.due > 0 ? "পাওনা আছে" : record.due < 0 ? "ফেরত বাকি" : "মিটেছে";
    actions = button("আরও বাজার খরচ", "market-pay") + button("অগ্রিম যোগ", "market-in") +
      (record.due > 0 ? button("ফেরত পেয়েছি", "market-back") : record.due < 0 ? button("ফেরত দিয়েছি", "market-return") : "");
  } else {
    data = [["বিনিয়োগ দিয়েছ", record.given], ["ফেরত তুলেছ", record.received], ["সর্বশেষ জানা মূল্য", record.value?.amount]];
    badge = record.value ? dateName(record.value.date) : "";
    actions = button("আরও বিনিয়োগ", "invest") + button("টাকা তুলেছি", "invest-back") + button("মূল্য আপডেট", "valuation");
  }
  return `<article class="panel record-card">${panelHead(html(ledgerText(group.name)), dateName(group.date), badge ? `<span class="status ${record.due ? "owed" : ""}">${t(badge)}</span>` : "", false)}<div class="record-data">${data.map(([label, value]) => `<div><span>${t(label)}</span><strong>${value == null ? "—" : money(value)}</strong></div>`).join("")}</div><div class="action-row">${actions}</div><details><summary>${t("লেনদেন দেখো")}</summary>${rowList(rows, true)}</details></article>`;
}
function groups(kind) {
  const list = state.groups.filter(group => group.type === kind).slice().reverse();
  const records = indexGroupRecords(state);
  return `<a class="mobile-ledger-link" href="#books">${t("খাতায় ফেরত")}</a>` +
    heading(pages[kind][0], ledgerDetails[kind], addButton(`নতুন ${groupLabel[kind]}`, groupNew[kind]))
    + `<div class="stack">${list.length ? list.map(group => groupCard(group, records.get(group.id) ?? [])).join("") : `<section class="panel">${empty(`এখনো কোনো ${groupLabel[kind]} যোগ করোনি।`)}</section>`}</div>`;
}
function loansPage() {
  const records = indexGroupRecords(state);
  const loans = state.groups.filter(group => group.type === "loan").reverse();
  const sections = [
    { borrowed: false, title: "আমি ধার দিয়েছি", help: "কার কাছ থেকে টাকা পাবে, এখানে দেখো।",
      emptyCopy: "কাউকে ধার দিলে এখানে তার হিসাব যোগ করো।", button: "ধার দেওয়া যোগ করো", type: "lend" },
    { borrowed: true, title: "আমি ধার নিয়েছি", help: "কাকে কত ফেরত দিতে হবে, এখানে দেখো।",
      emptyCopy: "কারও কাছ থেকে ধার নিলে এখানে তার হিসাব যোগ করো।", button: "ধার নেওয়া যোগ করো", type: "borrow" }
  ];
  return `<a class="mobile-ledger-link" href="#books">${t("খাতায় ফেরত")}</a>` +
    heading(pages.loan[0], ledgerDetails.loan) +
    `<div class="stack">${sections.map(section => {
      const list = loans.filter(group => Boolean(group.borrowed) === section.borrowed);
      const outstanding = list.reduce((sum, group) => sum + Math.abs(groupTotals(group, records.get(group.id) ?? []).due), 0);
      const label = section.borrowed ? "ফেরত দিতে বাকি" : "পাওনা";
      return `<section class="loan-section stack" aria-label="${t(section.title)}">
        <div class="panel loan-section-head">
          ${panelHead(section.title, section.help, addButton(section.button, section.type))}
          ${list.length ? `<p class="loan-section-balance">${t(label)} <strong>${money(outstanding)}</strong></p>` : empty(section.emptyCopy)}
        </div>
        ${list.map(group => groupCard(group, records.get(group.id) ?? [])).join("")}
      </section>`;
    }).join("")}</div>`;
}
function reportComparison() {
  const data = compareBudgetMonths(state, month, today());
  if (!data) return "";
  const { selectedReport, previousReport, previous, isPartial } = data;
  const rows = [["মোট আয়", "income"], ["নিজের খরচ", "expense"], ["আয় থেকে নিজের খরচ বাদে", "surplus"]];
  const start = state.profile.startDay;
  const saved = totalReserved(state, periodStart(month, start), periodStart(monthOffset(month, 1), start));
  return `<section class="panel comparison-panel">
    ${panelHead("আগের মাসের সঙ্গে তুলনা", isPartial
      ? "চলতি মাসের যত দিন পেরিয়েছে, আগের বাজেট মাসের তত দিনের সঙ্গে তুলনা।"
      : "দুইটি সম্পূর্ণ বাজেট মাসের তুলনা।")}
    <table class="comparison-table">
      <thead><tr><th scope="col">${t("হিসাব")}</th><th scope="col">${monthName(month)}</th>
        <th scope="col">${monthName(previous)}</th><th scope="col">${t("পার্থক্য")}</th></tr></thead>
      <tbody>${rows.map(([label, key]) => {
        const difference = selectedReport[key] - previousReport[key];
        return `<tr><th scope="row">${t(label)}</th><td>${money(selectedReport[key])}</td>
          <td>${money(previousReport[key])}</td><td>${difference > 0 ? "+" : ""}${money(difference)}</td></tr>`;
      }).join("")}</tbody>
    </table>
    <p class="chart-caption">${t("এই বাজেট মাসে লক্ষ্যে রাখা টাকা")}: <strong>${money(saved)}</strong></p>
  </section>`;
}
function reportPage() {
  const report = monthly(state, month);
  const periods = lastPeriods();
  const ordered = Object.entries(report.breakdown).sort((a, b) => b[1] - a[1]).filter(([, value]) => value);
  const parts = ordered.length ? ordered.map(([label, value]) => {
    const percent = Math.round(value / report.expense * 100);
    return `<div class="budget-row"><div class="budget-label"><strong>${t(label)}</strong><span>${money(value)} · ${number.format(percent)}%</span></div><div class="progress" aria-hidden="true"><span style="width:${percent}%"></span></div></div>`;
  }).join("") : empty("এই মাসে কোনো নিজের খরচ যোগ করোনি।");
  const last = lastPeriods().at(-1).report;
  return heading("মাসিক রিপোর্ট", "আয়, খরচ আর টাকার পরিবর্তন দেখে নাও।",
    monthPicker() + `<button class="button quiet" data-action="export-report">${t("CSV ডাউনলোড")}</button>`) +
    `<div class="summary-grid">${metric("মোট আয়", report.income, "এই বাজেট মাসে", "wallet", "dark", true)}${metric("নিজের খরচ", report.expense, "এই বাজেট মাসে", "transactions")}${metric("এই মাসের নতুন বিনিয়োগ", report.investedTotal, "এই বাজেট মাসে", "invest", "purple")}${metric("ফেরত পেয়েছ", report.received, "ধার ও বাজার", "loan", "gold")}</div>
    <section class="panel report-loan-summary">${panelHead("ধার ও দেনা", "", pageLink("loan", "ধারের খাতা"))}
      <div class="record-data">${[["এই মাসে ধার নিয়েছ", report.borrowed], ["এই মাসে ধার শোধ করেছ", report.repaid], ["মাস শেষে মোট দেনা", report.payables]].map(([label, amount]) => `<div><span>${t(label)}</span><strong>${money(amount)}</strong></div>`).join("")}</div>
    </section>
    <div class="dashboard-row report-charts"><section class="panel">${panelHead("আয় ও খরচের তুলনা", "গত ৬ মাস")}${bars(periods)}</section><section class="panel">${panelHead("খাতভিত্তিক খরচ")}${parts}</section></div>
    ${reportComparison()}
    <div class="dashboard-row report-charts"><section class="panel">${panelHead("মাস শেষে টাকার পরিবর্তন")}<div class="legend"><span><i></i> ${t("ব্যবহারযোগ্য টাকা")}</span><span><i class="violet"></i> ${t("বিনিয়োগের মূল্য বা জমা")}</span></div><canvas class="line-chart" id="line-chart" role="img" aria-label="${html(periods.map(item => `${monthName(item.month)}: ${t("টাকা")} ${money(item.report.cash)}, ${t("বিনিয়োগ")} ${money(item.report.investedValue)}`).join("; "))}"></canvas><p class="chart-caption">${t("এই মাসে টাকা")}: ${money(last.cash)} · ${t("বিনিয়োগ")}: ${money(last.investedValue)}</p></section>
    <section class="panel">${panelHead("বাজেট ও উদ্বৃত্ত", "", actionButton("budget", "পরিবর্তন"))}<p class="chart-caption">${t("আয় থেকে নিজের খরচ বাদে")}: <strong>${money(report.surplus)}</strong> · ${t("সঞ্চয়ের লক্ষ্য")}: ${money(state.profile.savings)}</p>${budgetRows(report)}</section></div>`;
}
function drawLine() {
  const canvas = document.querySelector("#line-chart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);
  const periods = lastPeriods();
  const all = periods.flatMap(item => [item.report.cash, item.report.investedValue]);
  const low = Math.min(0, ...all);
  const high = Math.max(0, ...all);
  const step = chartStep(high - low);
  const minimum = Math.floor(low / step) * step;
  const maximum = Math.max(minimum + step * 3, Math.ceil(high / step) * step);
  const ticks = Array.from({ length: (maximum - minimum) / step + 1 }, (_, i) => maximum - i * step);
  const coordinate = value => 12 + (maximum - value) / (maximum - minimum) * (height - 37);
  const palette = getComputedStyle(document.documentElement);
  ctx.font = `12px ${palette.fontFamily}`;
  const axisWidth = Math.min(width / 3, Math.max(...ticks.map(value => ctx.measureText(compactNumber(value)).width)) + 11);
  const column = index => axisWidth + index * (width - axisWidth - 14) / 5;
  ctx.fillStyle = palette.getPropertyValue("--muted").trim();
  ctx.strokeStyle = palette.getPropertyValue("--chart-grid").trim();
  for (const value of ticks) {
    const y = coordinate(value);
    ctx.beginPath();
    ctx.moveTo(axisWidth, y);
    ctx.lineTo(width - 10, y);
    ctx.stroke();
    ctx.fillText(compactNumber(value), 0, y + 4, axisWidth - 6);
  }
  periods.forEach((item, index) => ctx.fillText(chartMonth(item.month), Math.min(width - 30, column(index) - 11), height - 4));
  for (const [key, color] of [["cash", palette.getPropertyValue("--chart-main").trim()], ["investedValue", palette.getPropertyValue("--chart-violet").trim()]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    periods.forEach((item, index) => {
      const x = column(index);
      const y = coordinate(item.report[key]);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = color;
    periods.forEach((item, index) => {
      ctx.beginPath();
      ctx.arc(column(index), coordinate(item.report[key]), 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}
function dueLabel(due, paused) {
  if (paused) return "এই বিল বন্ধ রাখা হয়েছে";
  if (!due) return "সব তারিখ মিটেছে";
  if (due < today()) return "বকেয়া বিল";
  if (due === today()) return "আজ দিতে হবে";
  return "পরবর্তী বিল";
}
function planButton(action, id, label, kind = "", primary = false) {
  return `<button class="button ${primary ? "primary" : "quiet"} small" data-action="${action}" data-id="${html(id)}" data-kind="${kind}">${t(label)}</button>`;
}
function planMenu(label, actions) {
  return `<details class="plan-menu">
    <summary class="button quiet small">${t(label)}</summary>
    <div class="plan-menu-actions">${actions}</div>
  </details>`;
}
function upcomingBills(calendar) {
  const cutoff = addDays(today(), 14);
  const pending = calendar.filter(({ bill, due }) => !bill.paused && due && due <= cutoff).slice(0, 4);
  return `<section class="panel">${panelHead("আসন্ন বিল", "আগামী ১৪ দিন ও বকেয়া বিল", pageLink("bills", "সব দেখো"))}
    ${pending.length ? `<ul class="item-list">${pending.map(({ bill, due }) => `<li class="item">
      ${glyph("bill", "gold")}<div class="item-name"><strong>${html(ledgerText(bill.name))}</strong>
      <small>${planDate(due)} · ${t(dueLabel(due, false))}</small></div><span class="amount">${money(bill.amount)}</span>
    </li>`).join("")}</ul>` : empty("কাছাকাছি কোনো বিলের তারিখ নেই।")}
  </section>`;
}
function savingsOverview(reserved) {
  const goals = state.planning.goals.filter(goal => !goal.archived);
  return `<section class="panel">${panelHead("সঞ্চয়ের লক্ষ্যসমূহ", "", pageLink("goals", "সব দেখো"))}
    ${goals.length ? `<p class="plan-total">${money(reserved)} <span>${t("সব লক্ষ্যে রাখা টাকা")}</span></p>
      ${goals.slice(0, 2).map(goal => goalProgress(goal)).join("")}` : empty("এখনো সঞ্চয়ের লক্ষ্য যোগ করোনি।")}
  </section>`;
}
function billsPage() {
  const calendar = billCalendar(state);
  const rows = calendar.map(({ bill, due, payments }) => {
    const repeat = billFrequencies.find(([frequency]) => frequency === bill.frequency)[1];
    const detail = [t(repeat), t(walletNames[bill.wallet]), t(bill.category)].join(" · ");
    const status = dueLabel(due, bill.paused);
    const canPay = due && !bill.paused;
    const statusTone = canPay && due <= today() ? "owed" : bill.paused || !due ? "inactive" : "";
    return `<article class="panel record-card planning-card bill-card">
      ${panelHead(html(ledgerText(bill.name)), detail, `<span class="status ${statusTone}">${t(status)}</span>`, false)}
      <dl class="bill-facts">
        <div><dt>${t("টাকা (৳)")}</dt><dd class="bill-amount">${money(bill.amount)}</dd></div>
        <div><dt>${t("নির্ধারিত তারিখ")}</dt><dd>${due ? planDate(due) : "—"}</dd></div>
        <div><dt>${t("পরিশোধ লেখা হয়েছে")}</dt><dd>${number.format(payments)}</dd></div>
      </dl>
      <div class="action-row planning-card-actions">
        ${canPay ? planButton("bill-pay", bill.id, "পরিশোধ লিখো", "", true) : ""}
        ${planMenu("বিল পরিচালনা",
          planButton("bill-edit", bill.id, "সম্পাদনা") +
          (canPay ? planButton("bill-skip", bill.id, "এই তারিখ বাদ দাও") : "") +
          (due ? planButton("bill-toggle", bill.id, bill.paused ? "চালু করো" : "বন্ধ রাখো") : ""))}
      </div>
    </article>`;
  });
  return `<a class="mobile-ledger-link" href="#books">${t("খাতায় ফেরত")}</a>` +
    heading("বিলের তালিকা", ledgerDetails.bills, actionButton("bill-new", "নতুন বিল")) +
    `<div class="planning-grid">${rows.length ? rows.join("") : `<section class="panel">${empty("এখনো কোনো বিল যোগ করোনি।")}</section>`}</div>`;
}
function goalProgress(goal, label = goal.name) {
  const saved = goalSaved(goal);
  const percent = Math.min(100, Math.round(saved / goal.target * 100));
  return `<div class="budget-row">
    <div class="budget-label"><strong>${html(ledgerText(label))}</strong><span>${money(saved)} / ${money(goal.target)}</span></div>
    <div class="progress" role="progressbar" aria-label="${html(ledgerText(goal.name))}" aria-valuenow="${percent}">
      <span style="width:${percent}%"></span>
    </div>
  </div>`;
}
function goalsPage() {
  const goals = state.planning.goals.filter(goal => !goal.archived);
  const archived = state.planning.goals.filter(goal => goal.archived);
  const reserved = totalReserved(state);
  const available = sumObject(balances(state)) - reserved;
  const intro = `<section class="panel savings-summary">
    <div><span>${t("সব লক্ষ্যে রাখা টাকা")}</span><strong>${money(reserved)}</strong></div>
    <div><span>${t("খরচের জন্য বাকি")}</span><strong>${money(available)}</strong></div>
    <p>${t("লক্ষ্যের টাকা ওয়ালেটের মধ্যেই থাকে। শুধু খরচের জন্য বাকি টাকার হিসাব বদলায়।")}</p>
  </section>`;
  const cards = goals.map(goal => {
    const saved = goalSaved(goal);
    const remaining = Math.max(0, goal.target - saved);
    const targetDate = goal.targetDate ? `${t("লক্ষ্যের তারিখ")}: ${planDate(goal.targetDate)}` : "";
    return `<article class="panel record-card planning-card goal-card">
      ${panelHead(html(ledgerText(goal.name)), targetDate, !remaining ? `<span class="status">${t("লক্ষ্য পূরণ")}</span>` : "", false)}
      ${goalProgress(goal, t("এই লক্ষ্যে রেখেছ"))}
      <p class="form-help">${t("লক্ষ্য পর্যন্ত বাকি")}: <strong>${money(remaining)}</strong></p>
      <div class="action-row plan-actions planning-card-actions">${planButton("goal-move", goal.id, "লক্ষ্যের জন্য আলাদা রাখো", "add", true)}
        ${saved > 0 ? planButton("goal-move", goal.id, "লক্ষ্য থেকে ছাড়ো", "release") : ""}
        ${planMenu("লক্ষ্য পরিচালনা", planButton("goal-edit", goal.id, "সম্পাদনা") +
          planButton("goal-archive", goal.id, "লক্ষ্য আর্কাইভ করো"))}</div>
      <details class="savings-history"><summary>${t("সঞ্চয়ের হিসাব দেখো")}</summary>${goal.entries.length ?
        `<ul class="item-list">${goal.entries.slice().reverse().map(entry => `<li class="item"><span class="item-name">${dateName(entry.date)}</span><strong class="amount">${entry.amount > 0 ? "+" : ""}${money(entry.amount)}</strong></li>`).join("")}</ul>` :
        empty("জমার ইতিহাস নেই।")}</details>
    </article>`;
  });
  const archive = archived.length ? `<section class="panel">
    ${panelHead("আর্কাইভে রাখা লক্ষ্য")}<ul class="item-list">${archived.map(goal => `<li class="item">
      <div class="item-name"><strong>${html(ledgerText(goal.name))}</strong><small>${money(goal.target)}</small></div>
      ${planButton("goal-reopen", goal.id, "লক্ষ্য আবার চালু করো")}
    </li>`).join("")}</ul>
  </section>` : "";
  return `<a class="mobile-ledger-link" href="#books">${t("খাতায় ফেরত")}</a>` +
    heading("সঞ্চয়ের লক্ষ্যসমূহ", ledgerDetails.goals, actionButton("goal-new", "নতুন সঞ্চয়ের লক্ষ্য")) +
    `<div class="stack">${intro}<div class="planning-grid">${cards.length ? cards.join("") :
      `<section class="panel">${empty("এখনো সঞ্চয়ের লক্ষ্য যোগ করোনি।")}</section>`}</div>${archive}</div>`;
}
function booksPage() {
  return heading("খাতা", "ধার, বাজার, বিনিয়োগ, বিল ও সঞ্চয়ের খাতা।") + `
    <div class="ledger-grid">${ledgerPages.map((key, index) => {
      const [title, , symbol] = pages[key];
      return `<a class="panel ledger-card" href="#${key}">${glyph(symbol, ["gold", "", "purple", "gold", ""][index])}<span><strong>${t(title)}</strong><small>${t(ledgerDetails[key])}</small></span></a>`;
    }).join("")}</div>`;
}
function appearanceSettings() {
  const themes = [["light", "হালকা", "sun"], ["dark", "ডার্ক", "moon"], ["system", "সিস্টেম", "settings"]];
  return `<section class="panel appearance-panel">
    ${panelHead("দেখার সেটিংস")}
    <label class="form-field language-field">${t("ভাষা")}
      <select id="settings-language">
        <option value="en" ${preferences.language === "en" ? "selected" : ""} lang="en">English</option>
        <option value="bn" ${preferences.language === "bn" ? "selected" : ""} lang="bn">বাংলা</option>
      </select>
    </label>
    <fieldset class="theme-field">
      <legend>${t("থিম")}</legend>
      <div class="theme-options">${themes.map(([value, label, symbol]) => `<label class="theme-option">
        <input type="radio" name="settings-theme" id="theme-${value}" value="${value}" ${preferences.theme === value ? "checked" : ""}>
        <span class="theme-choice"><span class="theme-swatch ${value}" aria-hidden="true"><i></i><i></i><i></i></span><span class="theme-label">${icon(symbol)}${t(label)}</span></span>
      </label>`).join("")}</div>
      ${preferences.theme === "system" ? `<p class="form-help">${t("ফোন বা কম্পিউটারের থিম অনুসরণ করবে।")}</p>` : ""}
    </fieldset>
    <button class="button quiet settings-install" type="button" data-pwa-install>${preferences.language === "bn" ? "SUITEKY ইনস্টল করো" : "Install SUITEKY"}</button>
  </section>`;
}
function securitySettings() {
  const account = document.querySelector("#ledger-app").dataset;
  const bn = preferences.language === "bn";
  const remembered = account.remembered === "true";
  return `<section class="panel security-panel">
    ${panelHead("নিরাপত্তা ও লগইন")}
    <div class="item">${glyph("shield")}<div class="item-name">
      <strong>${bn ? "যাচাইকৃত ইমেইল" : "Verified email"}</strong>
      <small>${html(account.email)}</small>
    </div></div>
    ${account.loginId ? `<div class="item suiteky-account-id"><div class="item-name">
      <strong>SUITEKY ID</strong><small><code>${html(account.loginId)}</code></small>
    </div><button class="button quiet small" id="account-copy-id" type="button">${bn ? "আইডি কপি করো" : "Copy ID"}</button></div>` : ""}
    <div class="item suiteky-account-id"><div class="item-name">
      <strong>${bn ? "এই ডিভাইসে লগইন" : "Sign-in on this device"}</strong>
      <small>${bn ? "সর্বোচ্চ ১৪ দিন" : "Up to 14 days"}</small>
    </div><button class="button quiet small" id="account-remember" type="button">${remembered
      ? (bn ? "লগইন রাখা বন্ধ করো" : "Forget this device")
      : (bn ? "লগইন রাখা হোক" : "Keep me signed in")}</button></div>
    <div class="action-row">
      <button class="button quiet small" id="account-reset" type="button">${bn ? "পাসওয়ার্ড সেট বা বদলাও" : "Set or change password"}</button>
      <button class="button quiet small" id="account-signout" type="button">${t("লগআউট")}</button>
    </div>
    <p id="account-message" class="form-help" role="status"></p>
  </section>`;
}
function settingsPage() {
  const projectOwner = document.querySelector('meta[name="author"]').content;
  return heading("সেটিংস", "অ্যাপের ভাষা, থিম, প্রোফাইল ও নিরাপত্তা।", guideButton()) + `
    <div class="settings-grid">
      ${appearanceSettings()}
      ${securitySettings()}
      <section class="panel">
        ${panelHead("আমার তথ্য")}
        <form id="profile-form">
          <div class="form-grid">
            ${input("দেখানোর নাম", "name", state.profile.name, `maxlength="60" placeholder="${t("তোমার নাম")}"`, true)}
            ${input("বাজেট মাসের শুরুর দিন", "startDay", state.profile.startDay, 'type="number" min="1" max="28" required')}
            ${input("মাসিক সঞ্চয়ের লক্ষ্য (৳)", "savings", state.profile.savings / 100, 'inputmode="decimal"')}
          </div>
          <p class="form-help">${t("হিসাবের মুদ্রা বাংলাদেশি টাকা (BDT)।")}</p>
          <button class="button primary settings-save" type="submit">${t("পরিবর্তন সংরক্ষণ")}</button>
        </form>
      </section>
      <section class="panel">
        ${panelHead("ডেটা ও ব্যাকআপ")}
        <p class="form-help">${preferences.language === "bn" ? "নিজের হিসাব অ্যাকাউন্টে সেভ হয়। নমুনার পরিবর্তন এই ট্যাবেই থাকে।" : "Your personal ledger is saved to your account. Sample changes stay in this tab."}</p>
        <ul class="item-list settings-list">
          <li class="item"><div class="item-name"><strong>${t("হিসাবের কপি")}</strong><small>${t("লেনদেন, ব্যালেন্স ও বাজেট")}</small></div>${actionButton("download", "JSON ব্যাকআপ")}</li>
          <li class="item"><div class="item-name"><strong>${t("ব্যাকআপ ফেরত আনো")}</strong><small>JSON</small></div>${actionButton("restore", "ফেরত আনো")}</li>
          ${storageRead(restorePointKey(activeLedgerKey())) ? `<li class="item"><div class="item-name"><strong>${t("আগের কপি")}</strong><small>${preferences.language === "bn" ? "সবশেষ রিস্টোরের আগের কপি।" : "Copy from before your last restore."}</small></div>${actionButton("restore-previous", "আগের কপিতে ফেরো")}</li>` : ""}
          <li class="item"><div class="item-name"><strong>${t("শুরুর ব্যালেন্স")}</strong><small>${t("ক্যাশ, বিকাশ, নগদ ও ব্যাংক")}</small></div>${actionButton("wallets", "সম্পাদনা")}</li>
          <li class="item"><div class="item-name"><strong>${t(demo ? "নিজের হিসাব" : "নমুনা হিসাব")}</strong></div>${actionButton(demo ? "personal" : "demo", "খোলো")}</li>
        </ul>
      </section>
    </div>
    <p class="project-credit">${preferences.language === "bn" ? "প্রকল্প" : "Project by"} <strong>${html(projectOwner)}</strong></p>`;
}
function navLink(key, current, label = pages[key][1], active = current === key) {
  return `<a href="#${key}" class="nav-link ${active ? "active" : ""}" ${active ? `aria-current="${current === key ? "page" : "location"}"` : ""}><span class="nav-icon">${icon(pages[key][2])}</span><span>${t(label)}</span></a>`;
}
function render() {
  const current = pageNow();
  nav.innerHTML = desktopNavKeys.map(key => navLink(key, current)).join("");
  document.querySelector("#desktop-settings").innerHTML = navLink("settings", current);
  mobileNavElement.innerHTML = Object.entries(mobileNavLabels).map(([key, label]) =>
    navLink(key, current, label, current === key || (key === "books" && ledgerPages.includes(current)))).join("");
  document.querySelector("#breadcrumb").innerHTML = `${t("আমার খাতা")} <span>/</span> ${t(pages[current][0])}`;
  if (current === "home") main.innerHTML = home();
  else if (current === "transactions") main.innerHTML = transactions();
  else if (current === "report") main.innerHTML = reportPage();
  else if (current === "books") main.innerHTML = booksPage();
  else if (current === "loan") main.innerHTML = loansPage();
  else if (current === "bills") main.innerHTML = billsPage();
  else if (current === "goals") main.innerHTML = goalsPage();
  else if (current === "settings") main.innerHTML = settingsPage();
  else main.innerHTML = groups(current);
  requestAnimationFrame(drawLine);
}

function options(list, selected) {
  return list.map(([value, caption]) => `<option value="${html(value)}" ${value === selected ? "selected" : ""}>${html(t(caption))}</option>`).join("");
}
const walletOptions = wallets.map(wallet => [wallet.id, wallet.name]);
const newTypes = ["expense", "income", "transfer", "lend", "borrow", "market-pay", "invest"];
function input(label, name, value = "", attrs = "", wide = false) {
  return `<label class="form-field ${wide ? "wide" : ""}">${t(label)}<input name="${name}" value="${html(value)}" ${attrs}></label>`;
}
function select(label, name, values, selected, wide = false, id = "") {
  return `<label class="form-field ${wide ? "wide" : ""}">${t(label)}<select name="${name}" ${id ? `id="${id}"` : ""}>${options(values, selected)}</select></label>`;
}
function fields(content) { return `<div class="form-grid">${content}</div>`; }
function startDialog(title, content, submit = "সংরক্ষণ করো") {
  document.querySelector("#dialog-title").textContent = t(title);
  body.innerHTML = content;
  saveButton.textContent = t(submit);
  saveButton.disabled = false;
  error.hidden = true;
  if (!editor.open) editor.showModal();
}
function editTransaction(type = "expense", groupId, existingId) {
  const row = state.transactions.find(item => item.id === existingId);
  const group = state.groups.find(item => item.id === groupId || (row?.group && item.id === row.group));
  if (row) type = row.type;
  if (type === "valuation") {
    action = { type, group };
    return startDialog("বিনিয়োগের মূল্য আপডেট", fields(
      input("বর্তমান মূল্য (৳)", "amount", "", 'inputmode="decimal" required') +
      input("দর জানার তারিখ", "date", today(), `type="date" max="${today()}" required`)));
  }
  action = { type: "entry", kind: type, row, group };
  let content = !row && !group ? select("হিসাবের ধরন", "kind", newTypes.map(key => [key, kinds[key].label]), type, true) : "";
  if (type === "expense") content += select("খরচের খাত", "category", categories.map(item => [item, item]), row?.category, true);
  if (type === "transfer") {
    content += select("যেখান থেকে", "wallet", walletOptions, row?.wallet ?? "cash") +
      select("যেখানে যাবে", "toWallet", walletOptions, row?.toWallet ?? "bkash");
  } else {
    const walletLabel = {
      borrow: "ধারের টাকা কোথায় পেয়েছ",
      "loan-pay": "যে ওয়ালেট থেকে ফেরত দিয়েছ"
    }[type] ?? (type === "market-pay" && !group ? "বাজারের টাকা যেখান থেকে দিয়েছ" : "কোন ওয়ালেট");
    content += select(walletLabel, "wallet", walletOptions, row?.wallet ?? "cash", true);
  }
  content += input(type === "market-pay" ? "বাজারে খরচ (৳)" : "টাকা (৳)", "amount", row ? row.amount / 100 : "", 'inputmode="decimal" required') +
    input("তারিখ", "date", row?.date ?? today(), `type="date" max="${today()}" required`);
  const requiredName = !group && ["lend", "borrow", "market-pay", "invest"].includes(type);
  const label = requiredName ? { lend: "কাকে ধার দিয়েছ", borrow: "কার কাছ থেকে ধার নিয়েছ", "market-pay": "কার জন্য / বাজারের নাম", invest: "বিনিয়োগের নাম" }[type] : "বিবরণ (ঐচ্ছিক)";
  content += input(label, "label", row?.label ?? "", `maxlength="80" ${requiredName ? "required" : ""}`, true);
  if (type === "market-pay" && !row && !group) {
    content += input("আগে পাওয়া অগ্রিম (৳)", "advance", "", `inputmode="decimal" placeholder="${number.format(0)}"`) +
      select("অগ্রিম যে ওয়ালেটে পেয়েছ", "advanceWallet", walletOptions, "cash");
  }
  startDialog(row ? "হিসাব সম্পাদনা" : group ? `${t(kinds[type].label)} · ${ledgerText(group.name)}` : "নতুন হিসাব", fields(content));
}
function settingsDialog(type) {
  action = { type };
  if (type === "wallets") {
    startDialog("শুরুর ব্যালেন্স", fields(wallets.map(wallet => input(`${t(wallet.name)} (৳)`, wallet.id, state.wallets[wallet.id] / 100, 'inputmode="decimal"')).join("")) +
      `<p class="form-help">${t("খাতা শুরুর সময় প্রতিটিতে যত টাকা ছিল, সেটা লিখো। পরের লেনদেনগুলো যোগ-বিয়োগ হয়ে বর্তমান ব্যালেন্স দেখাবে।")}</p>`);
  } else {
    startDialog("খাতভিত্তিক মাসিক বাজেট", fields(categories.map(name => input(`${t(name)} (৳)`, name, (state.budget[name] ?? 0) / 100, 'inputmode="decimal"')).join("")));
  }
}
function fail(message) {
  error.textContent = t(message);
  error.hidden = false;
}
function validAmount(amount, zero = false) {
  return Number.isSafeInteger(amount) && (zero ? amount >= 0 : amount > 0) && amount <= 100000000000;
}
function localDueValid(group, rows) {
  if (group.borrowed) {
    return validBorrowedRepayments(rows) ? "" : "ফেরতের দিনের বাকি ধারের মধ্যে টাকা লিখো।";
  }
  if (group.type === "loan" && groupTotals(group, rows).due < 0) return "ফেরতের টাকা মোট ধারের চেয়ে বেশি হচ্ছে।";
  return "";
}
function updateGroupDate(group) {
  const dates = groupRecords(state, group.id).map(row => row.date).sort();
  if (dates.length) group.date = dates[0];
}
function saveEntry(data) {
  const { kind, row, group } = action;
  const amount = asCents(data.get("amount"));
  const date = data.get("date");
  const label = data.get("label").trim().slice(0, 80);
  const wallet = data.get("wallet");
  const toWallet = data.get("toWallet");
  if (!validAmount(amount)) return fail("সঠিক টাকার অঙ্ক লিখো।");
  if (!date || date > today()) return fail("সঠিক তারিখ বেছে নাও।");
  if (kind === "transfer" && wallet === toWallet) return fail("দুইটি আলাদা ওয়ালেট বেছে নাও।");
  const groupType = { lend: "loan", borrow: "loan", "market-pay": "market", invest: "invest" }[kind];
  if (groupType && !group && !label) return fail("একটি নাম লিখো।");
  const linked = group ?? (groupType ? { id: uid(), type: groupType, name: label, date, ...(kind === "borrow" ? { borrowed: true } : {}) } : null);
  const entry = { id: row?.id ?? uid(), type: kind, amount, wallet, date, label: label || linked?.name || "", ...(kind === "expense" ? { category: data.get("category") } : {}), ...(kind === "transfer" ? { toWallet } : {}), ...(linked ? { group: linked.id } : {}) };
  let advance;
  if (data.has("advance")) {
    const advanceAmount = asCents(data.get("advance"));
    if (!validAmount(advanceAmount, true)) return fail("অগ্রিমের সঠিক টাকা লিখো।");
    if (advanceAmount) advance = { id: uid(), type: "market-in", amount: advanceAmount, wallet: data.get("advanceWallet"), date, label, group: linked.id };
  }
  if (linked) {
    const prior = groupRecords(state, linked.id).filter(item => item.id !== row?.id);
    const next = [...prior, entry];
    const reason = localDueValid(linked, next);
    if (reason) return fail(reason);
    if (kind === "market-back" || kind === "market-return") {
      const due = groupTotals(linked, prior).due;
      if (kind === "market-back" && amount > due) return fail("বাকি পাওনার মধ্যে ফেরতের অঙ্ক লিখো।");
      if (kind === "market-return" && amount > -due) return fail("যত টাকা ফেরত দিতে হবে, তার মধ্যে অঙ্ক লিখো।");
    }
  }
  if (row?.billId) Object.assign(entry, { billId: row.billId, billDue: row.billDue });
  if (linked && !group) state.groups.push(linked);
  if (advance) state.transactions.push(advance);
  if (row) state.transactions = state.transactions.map(item => item.id === row.id ? entry : item);
  else state.transactions.push(entry);
  if (linked) updateGroupDate(linked);
  editor.close();
  persist();
}
function findBill(id) {
  return state.planning.bills.find(bill => bill.id === id);
}
function findGoal(id) {
  return state.planning.goals.find(goal => goal.id === id);
}
function setPlanAction(type, values = {}) {
  action = { type, rawLedger: storageRead(activeLedgerKey()), ...values };
}
function finishPlan(draft, message) {
  const key = activeLedgerKey();
  const showError = editor.open ? fail : notify;
  try {
    if (action.rawLedger !== ledgerStorage.getItem(key)) {
      return showError("অন্য ট্যাবে হিসাব বদলেছে। আবার খুলো, তারপর সংরক্ষণ করো।");
    }
    ledgerStorage.setItem(key, JSON.stringify(draft));
  } catch {
    return showError("ব্রাউজারে সংরক্ষণ করা যায়নি।");
  }
  state = draft;
  if (editor.open) editor.close();
  if (demo) notify(message);
  render();
}
function billDue(bill) {
  return nextBillDue(bill, indexBillPayments(state.transactions).get(bill.id));
}
function openBillEditor(bill) {
  const due = bill ? billDue(bill) : today();
  setPlanAction("bill-editor", { id: bill?.id, due });
  startDialog(bill ? "বিল বদলাও" : "নতুন বিল", fields(
    input("বিলের নাম", "label", bill?.name ?? "", 'maxlength="80" required', true) +
    input("টাকা (৳)", "amount", bill ? bill.amount / 100 : "", 'inputmode="decimal" required') +
    input("পরের নির্ধারিত তারিখ", "date", due ?? bill.start, 'type="date" required') +
    select("কতবার", "frequency", billFrequencies, bill?.frequency ?? "monthly") +
    select("খরচের খাত", "category", categories.map(item => [item, item]), bill?.category ?? "বিল") +
    select("ওয়ালেট", "wallet", walletOptions, bill?.wallet ?? "cash", true)
  ) + `<p class="form-help">${t("মাসে ওই তারিখ না থাকলে শেষ দিনে বিল দেখাবে।")}</p>`);
}
function openBillPayment(bill) {
  if (!bill || bill.paused) return;
  const due = billDue(bill);
  if (!due) return;
  setPlanAction("bill-pay", { id: bill.id, due });
  const candidates = sortRows(state.transactions.filter(row => row.type === "expense" && !row.billId && row.category === bill.category))
    .slice(0, 20);
  const candidateOptions = candidates.map(row => [
    row.id, `${dateName(row.date)} · ${rowDescription(row)} · ${money(row.amount)}`
  ]);
  const existing = candidateOptions.length ? select("আগে লেখা খরচ যুক্ত করো", "existingExpense",
    [["", "নতুন খরচ লিখো"], ...candidateOptions], "", true) : "";
  startDialog("পরিশোধ লিখো", `<p><strong>${html(ledgerText(bill.name))}</strong> · ${t("নির্ধারিত তারিখ")}: ${planDate(due)}</p>
    <p class="form-help">${t("নতুন খরচ লিখবে অথবা আগে লেখা খরচ যুক্ত করবে।")}</p>
    ${existing ? fields(existing) : ""}
    <div id="bill-new-payment" class="bill-new-payment">${fields(
      input("টাকা (৳)", "amount", bill.amount / 100, 'inputmode="decimal" required') +
      input("পরিশোধের তারিখ", "date", today(), `type="date" max="${today()}" required`) +
      select("ওয়ালেট", "wallet", walletOptions, bill.wallet, true))}</div>
    ${existing ? `<p class="form-help">${t("আগের খরচ বাছলে সেটিই যুক্ত হবে, খরচের অঙ্ক আর তারিখ একই থাকবে।")}</p>` : ""}`);
}
function openBillSkip(bill) {
  if (!bill || bill.paused) return;
  const due = billDue(bill);
  if (!due) return;
  setPlanAction("bill-skip", { id: bill.id, due });
  startDialog("এই তারিখ বাদ দাও", `<p><strong>${html(ledgerText(bill.name))}</strong> · ${planDate(due)}</p>
    <p class="form-help">${t("বিলের এই তারিখ বাদ যাবে। খরচ যোগ হবে না।")}</p>`, "এই তারিখ বাদ দাও");
}
function toggleBill(bill) {
  if (!bill) return;
  setPlanAction("bill-toggle");
  const draft = structuredClone(state);
  draft.planning.bills.find(item => item.id === bill.id).paused = !bill.paused;
  finishPlan(draft, "বিলের হিসাব হালনাগাদ হয়েছে।");
}
function openGoalEditor(goal) {
  setPlanAction("goal-editor", { id: goal?.id });
  startDialog(goal ? "সঞ্চয়ের লক্ষ্য বদলাও" : "নতুন সঞ্চয়ের লক্ষ্য", fields(
    input("লক্ষ্যের নাম", "label", goal?.name ?? "", 'maxlength="80" required', true) +
    input("লক্ষ্যের অঙ্ক (৳)", "amount", goal ? goal.target / 100 : "", 'inputmode="decimal" required') +
    input("লক্ষ্যের তারিখ (ঐচ্ছিক)", "date", goal?.targetDate ?? "", 'type="date"')
  ));
}
function openGoalMove(goal, kind) {
  if (!goal) return;
  const release = kind === "release";
  const available = release ? goalSaved(goal) : sumObject(balances(state)) - totalReserved(state);
  const title = release ? "লক্ষ্য থেকে ছাড়ো" : "লক্ষ্যের জন্য আলাদা রাখো";
  setPlanAction("goal-move", { id: goal.id, release });
  startDialog(title, `<p><strong>${html(ledgerText(goal.name))}</strong> ·
    ${t(release ? "এই লক্ষ্যে রেখেছ" : "খরচের জন্য বাকি")}: ${money(available)}</p>` +
    fields(input("টাকা (৳)", "amount", "", 'inputmode="decimal" required', true)) +
    `<p class="form-help">${t("লক্ষ্যের টাকা ওয়ালেটের মধ্যেই থাকে। শুধু খরচের জন্য বাকি টাকার হিসাব বদলায়।")}</p>`, title);
}
function openGoalArchive(goal) {
  if (!goal || goal.archived) return;
  setPlanAction("goal-archive", { id: goal.id });
  startDialog("লক্ষ্য আর্কাইভ করো", `<p><strong>${html(ledgerText(goal.name))}</strong> · ${money(goalSaved(goal))}</p>
    <p class="form-help">${t("জমা টাকা খরচের জন্য ফেরত যাবে। আগের সঞ্চয়ের ইতিহাস থাকবে।")}</p>`,
    "লক্ষ্য আর্কাইভ করো");
}
function saveGoalArchive(id, archived) {
  const draft = structuredClone(state);
  const goal = draft.planning.goals.find(item => item.id === id);
  if (!goal || Boolean(goal.archived) === archived) return;
  const saved = goalSaved(goal);
  if (archived && saved) goal.entries.push({ id: uid(), date: today(), amount: -saved });
  if (archived) goal.archived = true;
  else delete goal.archived;
  finishPlan(draft, archived ? "সঞ্চয়ের লক্ষ্য আর্কাইভে গেছে।" : "সঞ্চয়ের লক্ষ্য আবার চালু হয়েছে।");
}
function savePlanEditor(data) {
  const name = data.get("label").trim().slice(0, 80);
  const amount = asCents(data.get("amount"));
  const date = data.get("date");
  if (!name) return fail("একটি নাম লিখো।");
  if (!validAmount(amount)) return fail("সঠিক টাকার অঙ্ক লিখো।");

  const draft = structuredClone(state);
  if (action.type === "bill-editor") {
    if (!date) return fail("সঠিক তারিখ বেছে নাও।");
    const bill = draft.planning.bills.find(item => item.id === action.id);
    const frequency = data.get("frequency");
    const unchangedSchedule = bill && frequency === bill.frequency && date === (action.due ?? bill.start);
    const updated = {
      id: bill?.id ?? uid(), name, amount, start: unchangedSchedule ? bill.start : date,
      category: data.get("category"), wallet: data.get("wallet"), frequency, paused: bill?.paused ?? false, skipped: bill?.skipped ?? []
    };
    if (bill) Object.assign(bill, updated);
    else draft.planning.bills.push(updated);
    return finishPlan(draft, "বিল সংরক্ষণ হয়েছে।");
  }
  const goal = draft.planning.goals.find(item => item.id === action.id);
  const update = { name, target: amount, targetDate: date };
  if (goal) Object.assign(goal, update);
  else draft.planning.goals.push({ id: uid(), ...update, entries: [] });
  finishPlan(draft, "সঞ্চয়ের লক্ষ্য সংরক্ষণ হয়েছে।");
}
function saveBillOccurrence(data) {
  const bill = findBill(action.id);
  const due = action.due;
  if (!bill || bill.paused || billDue(bill) !== due) return fail("এই তারিখ আর বাকি নেই।");

  const draft = structuredClone(state);
  if (action.type === "bill-skip") {
    draft.planning.bills.find(item => item.id === bill.id).skipped.push(due);
    return finishPlan(draft, "বিলের হিসাব হালনাগাদ হয়েছে।");
  }
  const meta = { billId: bill.id, billDue: due };
  const existingId = data.get("existingExpense");
  if (existingId) {
    const row = draft.transactions.find(item => item.id === existingId);
    if (!row || row.billId || row.type !== "expense") return fail("এই তারিখ আর বাকি নেই।");
    Object.assign(row, meta);
  } else {
    const amount = asCents(data.get("amount"));
    const date = data.get("date");
    if (!validAmount(amount)) return fail("সঠিক টাকার অঙ্ক লিখো।");
    if (!date || date > today()) return fail("সঠিক তারিখ বেছে নাও।");
    draft.transactions.push({
      id: uid(), type: "expense", amount, wallet: data.get("wallet"), date, label: bill.name, category: bill.category, ...meta
    });
  }
  finishPlan(draft, "বিলের পরিশোধ লেখা হয়েছে।");
}
function saveGoalMovement(data) {
  const goal = findGoal(action.id);
  const amount = asCents(data.get("amount"));
  if (!goal || !validAmount(amount)) return fail("সঠিক টাকার অঙ্ক লিখো।");

  const release = action.release;
  if (release && amount > goalSaved(goal)) return fail("এই লক্ষ্যে রাখা টাকার মধ্যে অঙ্ক লিখো।");
  if (!release && amount > sumObject(balances(state)) - totalReserved(state)) {
    return fail("এত টাকা আলাদা রাখার মতো ব্যালেন্স নেই।");
  }
  const draft = structuredClone(state);
  draft.planning.goals.find(item => item.id === goal.id).entries.push({
    id: uid(), amount: release ? -amount : amount, date: today()
  });
  finishPlan(draft, release ? "টাকা খরচের জন্য ফেরত এসেছে।" : "টাকা আলাদা রাখা হয়েছে।");
}
function saveDialog(event) {
  event.preventDefault();
  if (!action) return;
  if (action.type === "restore") return applyRestore();
  const data = new FormData(form);
  if (["bill-editor", "goal-editor"].includes(action.type)) return savePlanEditor(data);
  if (["bill-pay", "bill-skip"].includes(action.type)) return saveBillOccurrence(data);
  if (action.type === "goal-move") return saveGoalMovement(data);
  if (action.type === "goal-archive") return saveGoalArchive(action.id, true);
  if (action.type === "entry") return saveEntry(data);
  if (action.type === "delete") {
    const { row } = action;
    const group = state.groups.find(item => item.id === row.group);
    const remaining = group && groupRecords(state, group.id).filter(item => item.id !== row.id);
    const reason = group && localDueValid(group, remaining);
    if (reason) return fail(reason);
    state.transactions = state.transactions.filter(item => item.id !== row.id);
    if (group && !remaining.length && !group.values?.length) state.groups = state.groups.filter(item => item.id !== group.id);
    else if (group) updateGroupDate(group);
    editor.close();
    return persist("এন্ট্রি মুছে ফেলা হয়েছে");
  }
  if (action.type === "valuation") {
    const amount = asCents(data.get("amount"));
    if (!validAmount(amount, true)) return fail("সঠিক মূল্য লিখো।");
    const date = data.get("date");
    if (!date || date > today()) return fail("সঠিক তারিখ বেছে নাও।");
    if (date < action.group.date) return fail("বিনিয়োগ শুরুর তারিখ বা তার পরের দিন বেছে নাও।");
    action.group.values = [...(action.group.values ?? []).filter(point => point.date !== date), { date, amount }];
  } else {
    const keys = action.type === "wallets" ? wallets.map(wallet => wallet.id) : categories;
    const values = Object.fromEntries(keys.map(key => [key, asCents(data.get(key))]));
    if (!Object.values(values).every(value => validAmount(value, true))) return fail("সব অঙ্ক সঠিকভাবে লিখো।");
    if (action.type === "wallets") state.wallets = values;
    else state.budget = values;
  }
  editor.close();
  persist();
}
function downloadFile(contents, type, extension, label) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${brandName.toLowerCase()}-${label}-${demo ? "demo-" : ""}${today()}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadBackup() {
  downloadFile(formatLedgerBackup(state), "application/json", "json", "backup");
}
function downloadTransactions() {
  const rows = sortRows(filteredTransactions());
  if (!rows.length) return;
  const headings = ["তারিখ", "ধরন", "বিবরণ", "কোন খাতে", "যে ওয়ালেট থেকে বা যেখানে পেয়েছ", "যে ওয়ালেটে পাঠিয়েছ", "টাকার দিক", "টাকা (BDT)"].map(t);
  const contents = encodeLedgerCsv([headings, ...rows.map(row => [
    row.date, t(kinds[row.type].label), rowDescription(row), t(row.category), t(walletNames[row.wallet]), t(walletNames[row.toWallet]),
    t(row.type === "transfer" ? "ট্রান্সফার" : kinds[row.type].direction > 0 ? "টাকা এসেছে" : "টাকা গেছে"),
    row.amount / 100
  ])]);
  downloadFile(contents, "text/csv;charset=utf-8", "csv", "transactions");
}
function downloadReport() {
  const report = monthly(state, month);
  const start = state.profile.startDay;
  const reserved = totalReserved(state, periodStart(month, start), periodStart(monthOffset(month, 1), start));
  const summary = [
    ["এই বাজেট মাসে লক্ষ্যে রাখা টাকা", reserved], ["মোট আয়", report.income], ["নিজের খরচ", report.expense], ["আয় থেকে নিজের খরচ বাদে", report.surplus],
    ["এই মাসের নতুন বিনিয়োগ", report.investedTotal], ["ফেরত পেয়েছ", report.received],
    ["ব্যবহারযোগ্য টাকা", report.cash], ["মোট পাওনা", report.receivables],
    ["এই মাসে ধার নিয়েছ", report.borrowed], ["এই মাসে ধার শোধ করেছ", report.repaid], ["মাস শেষে মোট দেনা", report.payables]
  ];
  const lines = [
    [t("মাস"), t("বিভাগ"), t("হিসাব"), t("টাকা (BDT)")],
    ...summary.map(([label, cents]) => [month, t("সারাংশ"), t(label), cents / 100]),
    ...Object.entries(report.breakdown).map(([category, cents]) => [month, t("খাতভিত্তিক খরচ"), t(category), cents / 100])
  ];
  downloadFile(encodeLedgerCsv(lines), "text/csv;charset=utf-8", "csv", `report-${month}`);
}
function startRestore(previous) {
  action = { type: "restore", ledgerKey: activeLedgerKey(), candidate: null };
  const destination = t(demo ? "নমুনা হিসাব" : "নিজের হিসাব");
  const fileField = previous ? "" : `<p class="form-help">${t("SUITEKY বা আগের সংস্করণের JSON ব্যাকআপ বেছে নাও।")}</p>
    <label class="form-field wide restore-file">${t("ব্যাকআপ ফাইল")}<input id="restore-file" type="file" accept=".json,application/json" required></label>`;
  startDialog(previous ? "আগের কপিতে ফেরো" : "ব্যাকআপ ফেরত আনো",
    `<p><strong>${t("ফেরত আনা হবে")}:</strong> ${destination}</p>
    <p class="form-help">${preferences.language === "bn" ? "ফেরত আনার আগে বর্তমান হিসাবের একটি কপি রাখা হবে।" : "A copy of your current ledger will be kept before the restore."}</p>
    ${fileField}<section class="restore-preview" id="backup-preview" aria-live="polite" hidden></section>`, "ফেরত আনো");
  saveButton.disabled = true;
  if (previous) previewBackup(storageRead(restorePointKey(action.ledgerKey)) ?? "");
}
function previewBackup(contents) {
  try {
    const ledger = parseLedgerBackup(contents);
    action.candidate = ledger;
    const preview = document.querySelector("#backup-preview");
    preview.hidden = false;
    preview.innerHTML = `<h3>${t("ব্যাকআপের প্রিভিউ")}</h3>
      <div class="record-data">
        <div><span>${t("লেনদেন")}</span><strong>${number.format(ledger.transactions.length)}</strong></div>
        <div><span>${t("হিসাবের খাতা")}</span><strong>${number.format(ledger.groups.length)}</strong></div>
        <div><span>${t("ব্যবহারযোগ্য টাকা")}</span><strong>${money(sumObject(balances(ledger)))}</strong></div>
      </div>`;
    saveButton.disabled = false;
  } catch {
    fail("সঠিক SUITEKY JSON ব্যাকআপ বেছে নাও।");
  }
}
async function readBackup(picker) {
  if (action?.type !== "restore") return;
  const pending = action;
  const file = picker.files[0];
  const preview = document.querySelector("#backup-preview");
  pending.candidate = null;
  preview.hidden = true;
  error.hidden = true;
  saveButton.disabled = true;
  if (!file) return;
  if (file.size > maxBackupBytes) return fail("ব্যাকআপ ফাইল ৪ এমবির মধ্যে হতে হবে।");

  preview.hidden = false;
  preview.textContent = t("ফাইল পড়া হচ্ছে…");
  const stillSelected = () => editor.open && action === pending && picker.files[0] === file;
  try {
    const contents = await file.text();
    if (stillSelected()) {
      preview.hidden = true;
      previewBackup(contents);
    }
  } catch {
    if (stillSelected()) {
      preview.hidden = true;
      fail("সঠিক SUITEKY JSON ব্যাকআপ বেছে নাও।");
    }
  }
}
function applyRestore() {
  const { candidate, ledgerKey } = action;
  if (!candidate) return fail("প্রথমে একটি সঠিক ব্যাকআপ ফাইল বেছে নাও।");

  const previousKey = restorePointKey(ledgerKey);
  let oldPrevious;
  let copiedCurrent = false;
  try {
    oldPrevious = ledgerStorage.getItem(previousKey);
    const current = ledgerStorage.getItem(ledgerKey) ?? JSON.stringify(state);
    ledgerStorage.setItem(previousKey, current);
    copiedCurrent = true;
    ledgerStorage.setItem(ledgerKey, JSON.stringify(candidate));
  } catch {
    if (copiedCurrent) {
      try {
        if (oldPrevious === null) ledgerStorage.removeItem(previousKey);
        else ledgerStorage.setItem(previousKey, oldPrevious);
      } catch {}
    }
    return fail("জায়গা কম থাকায় ব্যাকআপ ফেরত আনা যায়নি। চালু হিসাব রাখা হয়েছে।");
  }
  state = candidate;
  month = periodFor(today(), state.profile.startDay);
  editor.close();
  notify("ব্যাকআপ থেকে হিসাব ফেরত এসেছে।");
  render();
}
function onAction(event) {
  const target = event.target.closest("button[data-action]");
  if (!target) return;
  const { action: key, kind, id } = target.dataset;
  if (key === "add") editTransaction(kind || "expense");
  else if (key === "linked") editTransaction(kind, id);
  else if (key === "edit") editTransaction(null, null, id);
  else if (key === "close") editor.close();
  else if (key === "wallets" || key === "budget") settingsDialog(key);
  else if (key === "personal" || key === "demo") changeMode(key === "demo");
  else if (key === "download") downloadBackup();
  else if (key === "export-csv") downloadTransactions();
  else if (key === "export-report") downloadReport();
  else if (key === "chart-month") selectChartMonth(target);
  else if (key === "bill-new" || key === "bill-edit") openBillEditor(findBill(id));
  else if (key === "bill-pay") openBillPayment(findBill(id));
  else if (key === "bill-skip") openBillSkip(findBill(id));
  else if (key === "bill-toggle") toggleBill(findBill(id));
  else if (key === "goal-new" || key === "goal-edit") openGoalEditor(findGoal(id));
  else if (key === "goal-move") openGoalMove(findGoal(id), kind);
  else if (key === "goal-archive") openGoalArchive(findGoal(id));
  else if (key === "goal-reopen") {
    setPlanAction("goal-reopen");
    saveGoalArchive(id, false);
  }
  else if (key === "restore" || key === "restore-previous") startRestore(key === "restore-previous");
  else if (key === "clear-filters") {
    txFilters = { ...initialFilters };
    render();
    document.querySelector("#tx-query").focus();
  } else if (key === "delete") {
    const row = state.transactions.find(item => item.id === id);
    if (!row) return;
    action = { type: "delete", row };
    startDialog("এন্ট্রি মুছে ফেলবে?", `<p>${html(row.label ? ledgerText(row.label) : t(kinds[row.type].label))} · ${money(row.amount)}</p><p class="form-help">${t("এন্ট্রি মুছলে ব্যালেন্স ও রিপোর্ট আবার হিসাব হবে।")}</p>`, "মুছে ফেলো");
  }
}
document.addEventListener("click", onAction);
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
document.addEventListener("input", event => {
  if (event.target.id !== "tx-query") return;
  txFilters.query = event.target.value;
  refreshTransactionList();
});
document.addEventListener("change", event => {
  const target = event.target;
  if (target.id === "settings-language") updatePreferences({ language: target.value }, target.id);
  else if (target.name === "settings-theme") updatePreferences({ theme: target.value }, target.id);
  else if (target.name === "existingExpense" && form.contains(target)) {
    const payment = document.querySelector("#bill-new-payment");
    payment.hidden = Boolean(target.value);
    payment.querySelectorAll("input, select").forEach(field => { field.disabled = payment.hidden; });
  }
  else if (target.name === "kind" && form.contains(target)) editTransaction(target.value);
  else if (target.id === "month-picker" && /^\d{4}-\d{2}$/.test(target.value)) {
    month = target.value;
    render();
    document.querySelector("#month-picker")?.focus({ preventScroll: true });
  } else if (target.id === "restore-file") {
    readBackup(target);
  } else if (["tx-type", "tx-wallet", "tx-period", "tx-from", "tx-to"].includes(target.id)) {
    txFilters[target.name] = target.value;
    refreshTransactionList();
  }
});
document.addEventListener("submit", event => {
  if (event.target.id !== "profile-form") return;
  event.preventDefault();
  const data = new FormData(event.target);
  const savings = asCents(data.get("savings"));
  const startDay = Number(data.get("startDay"));
  if (!validAmount(savings, true) || !Number.isInteger(startDay) || startDay < 1 || startDay > 28) {
    notify("সঠিক শুরুর দিন ও সঞ্চয়ের অঙ্ক লিখো।");
    return;
  }
  state.profile = { name: data.get("name").trim(), startDay, savings };
  month = periodFor(today(), startDay);
  persist("প্রোফাইল সংরক্ষণ হয়েছে");
});
form.addEventListener("submit", saveDialog);
window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
});
window.addEventListener("resize", drawLine);
systemDark.addEventListener("change", () => {
  if (preferences.theme === "system") {
    applyTheme();
    drawLine();
  }
});
document.fonts.ready.then(drawLine);
applyPreferences();
render();
