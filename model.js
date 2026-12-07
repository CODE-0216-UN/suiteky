export const wallets = [
  { id: "cash", name: "ক্যাশ", icon: "cash" },
  { id: "bkash", name: "বিকাশ", icon: "mobile", color: "purple" },
  { id: "nagad", name: "নগদ", icon: "mobile", color: "gold" },
  { id: "bank", name: "ব্যাংক", icon: "bank" },
];
export const categories = ["খাবার", "যাতায়াত", "কেনাকাটা", "শিক্ষা", "বিল", "বাসা", "অন্যান্য"];
export const kinds = {
  income: { label: "আয়", direction: 1, icon: "wallet" },
  expense: { label: "নিজের খরচ", direction: -1, icon: "transactions" },
  transfer: { label: "ট্রান্সফার", direction: -1, icon: "transactions" },
  lend: { label: "ধার দিয়েছি", direction: -1, icon: "loan", color: "gold" },
  "loan-back": { label: "ধার ফেরত পেয়েছি", direction: 1, icon: "loan", color: "gold" },
  borrow: { label: "ধার নিয়েছি", direction: 1, icon: "loan", color: "gold" },
  "loan-pay": { label: "ধার ফেরত দিয়েছি", direction: -1, icon: "loan", color: "gold" },
  "market-pay": { label: "বাজার করেছি", direction: -1, icon: "market", color: "gold" },
  "market-in": { label: "বাজারের অগ্রিম", direction: 1, icon: "market", color: "gold" },
  "market-back": { label: "বাজারের টাকা পেয়েছি", direction: 1, icon: "market", color: "gold" },
  "market-return": { label: "বাজারের টাকা ফেরত দিয়েছি", direction: -1, icon: "market", color: "gold" },
  invest: { label: "বিনিয়োগ করেছি", direction: -1, icon: "invest", color: "purple" },
  "invest-back": { label: "বিনিয়োগ থেকে তুলেছি", direction: 1, icon: "invest", color: "purple" },
};
export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const asCents = value => Math.round(Number(String(value).replace(/[০-৯]/g, digit => "০১২৩৪৫৬৭৮৯".indexOf(digit)).replaceAll(",", "").trim()) * 100);
export function monthOffset(month, offset) {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
export function periodFor(date, start) {
  const month = date.slice(0, 7);
  return Number(date.slice(8)) < start ? monthOffset(month, -1) : month;
}
export const periodStart = (month, start) => `${month}-${String(start).padStart(2, "0")}`;
export function emptyState() {
  return { profile: { name: "", startDay: 1, savings: 0 }, wallets: Object.fromEntries(wallets.map(wallet => [wallet.id, 0])), budget: {}, transactions: [], groups: [], planning: { bills: [], goals: [] } };
}
export function sampleState() {
  const state = emptyState();
  state.profile = { name: "", startDay: 1, savings: 300000 };
  state.wallets = { cash: 735000, bkash: 846000, nagad: 302000, bank: 1867000 };
  state.budget = { খাবার: 650000, যাতায়াত: 300000, কেনাকাটা: 350000, শিক্ষা: 250000 };
  const current = today().slice(0, 7);
  const currentDay = Number(today().slice(8));
  state.planning.bills = [
    { id: "demo-internet", name: "ইন্টারনেট বিল", amount: 117000, wallet: "bkash", category: "বিল", start: new Date(Date.parse(today() + "T00:00:00Z") + 3 * 86400000).toISOString().slice(0, 10), frequency: "monthly", paused: false, skipped: [] },
    { id: "demo-room", name: "বাসা ভাড়া", amount: 500000, wallet: "bank", category: "বাসা", start: monthOffset(current, 1) + "-01", frequency: "monthly", paused: false, skipped: [] }
  ];
  state.planning.goals = [
    { id: "demo-emergency", name: "জরুরি তহবিল", target: 1500000, targetDate: "", entries: [{ id: "demo-emergency-1", amount: 450000, date: today() }] },
    { id: "demo-study", name: "নতুন ল্যাপটপ", target: 4000000, targetDate: monthOffset(current, 6) + "-01", entries: [] }
  ];
  const date = (offset, day) => `${monthOffset(current, offset)}-${String(offset === 0 ? Math.min(day, currentDay) : day).padStart(2, "0")}`;
  function add(type, taka, wallet, label, day, extra = {}) {
    state.transactions.push({ id: uid(), type, amount: taka * 100, wallet, label, date: day, ...extra });
  }
  const income = [15500, 18200, 16400, 20900, 19000, 18000];
  const expense = [9600, 11300, 12100, 11700, 12700];
  income.forEach((value, index) => add("income", value, "bank", "মাসিক আয়", date(index - 5, 1)));
  expense.forEach((value, index) => add("expense", value, "bank", "মাসের খরচ", date(index - 5, 17), { category: categories[index] }));
  add("expense", 1170, "bkash", "ইন্টারনেট বিল", date(0, 2), { category: "বিল" });
  add("expense", 1250, "cash", "রিকশা ও বাস", date(0, 3), { category: "যাতায়াত" });
  add("expense", 4250, "bkash", "খাবার ও নাশতা", date(0, 4), { category: "খাবার" });
  add("expense", 2400, "bank", "কোর্স ফি", date(0, 4), { category: "শিক্ষা" });
  add("expense", 1530, "nagad", "দরকারি কেনাকাটা", date(0, 5), { category: "কেনাকাটা" });
  state.groups = [
    { id: "demo-loan", type: "loan", name: "রাফি", date: date(0, 3) },
    { id: "demo-borrowed", type: "loan", borrowed: true, name: "তানভীর", date: date(0, 4) },
    { id: "demo-market", type: "market", name: "বাসার বাজার", date: date(0, 5) },
    { id: "demo-invest", type: "invest", name: "দীর্ঘমেয়াদি বিনিয়োগ", date: date(-2, 15), values: [{ date: date(0, 5), amount: 2260000 }] },
  ];
  add("invest", 21000, "bank", "দীর্ঘমেয়াদি বিনিয়োগ", date(-2, 15), { group: "demo-invest" });
  add("lend", 3000, "cash", "রাফি", date(0, 3), { group: "demo-loan" });
  add("loan-back", 500, "cash", "রাফি", date(0, 4), { group: "demo-loan" });
  add("borrow", 1200, "bkash", "তানভীর", date(0, 4), { group: "demo-borrowed" });
  add("loan-pay", 300, "bkash", "তানভীর", date(0, 6), { group: "demo-borrowed" });
  add("market-in", 1000, "cash", "বাসার বাজার", date(0, 5), { group: "demo-market" });
  add("market-pay", 1250, "cash", "বাসার বাজার", date(0, 5), { group: "demo-market" });
  add("market-back", 100, "bkash", "বাসার বাজার", date(0, 6), { group: "demo-market" });
  return state;
}
export const sums = (rows, type) => rows.reduce((total, row) => total + (row.type === type ? row.amount : 0), 0);
export function balances(state, before) {
  const result = { ...state.wallets };
  for (const row of state.transactions) {
    if (before && row.date >= before) continue;
    result[row.wallet] += row.amount * kinds[row.type].direction;
    if (row.type === "transfer") result[row.toWallet] += row.amount;
  }
  return result;
}
export const sumObject = object => Object.values(object).reduce((total, value) => total + value, 0);
export function groupRecords(state, id, before) {
  return state.transactions.filter(row => row.group === id && (!before || row.date < before));
}
export function indexGroupRecords(state, before) {
  const index = new Map();
  for (const row of state.transactions) {
    if (!row.group || (before && row.date >= before)) continue;
    const records = index.get(row.group);
    if (records) records.push(row);
    else index.set(row.group, [row]);
  }
  return index;
}
export function groupTotals(group, rows, before) {
  if (group.type === "loan") {
    if (group.borrowed) {
      const principal = sums(rows, "borrow");
      const repaid = sums(rows, "loan-pay");
      return { principal, repaid, due: repaid - principal };
    }
    const given = sums(rows, "lend");
    const received = sums(rows, "loan-back");
    return { given, received, due: given - received };
  }
  if (group.type === "market") {
    const paid = sums(rows, "market-pay");
    const advance = sums(rows, "market-in");
    const returned = sums(rows, "market-return");
    const received = sums(rows, "market-back");
    return { paid, advance, returned, received, due: paid + returned - advance - received };
  }
  const given = sums(rows, "invest");
  const received = sums(rows, "invest-back");
  const value = (group.values ?? []).filter(point => !before || point.date < before).slice().reverse()
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return { given, received, value };
}

export function validBorrowedRepayments(rows) {
  let due = 0;
  const sorted = rows.slice().sort((a, b) => a.date.localeCompare(b.date) || kinds[b.type].direction - kinds[a.type].direction);
  return sorted.every(row => {
    due += row.amount * kinds[row.type].direction;
    return due >= 0;
  });
}
export function snapshot(state, before) {
  const totals = { cash: sumObject(balances(state, before)), invested: 0, investedValue: 0, receivables: 0, payables: 0 };
  const records = indexGroupRecords(state, before);
  for (const group of state.groups) {
    if (before && group.date >= before) continue;
    const record = groupTotals(group, records.get(group.id) ?? [], before);
    if (group.type === "invest") {
      totals.invested += record.given;
      totals.investedValue += record.value?.amount ?? Math.max(0, record.given - record.received);
    } else {
      totals.receivables += Math.max(0, record.due);
      totals.payables += Math.max(0, -record.due);
    }
  }
  return totals;
}
export function monthly(state, month, until) {
  const start = state.profile.startDay;
  const first = periodStart(month, start);
  const end = periodStart(monthOffset(month, 1), start);
  const next = until && until < end ? until : end;
  const rows = state.transactions.filter(row => row.date >= first && row.date < next);
  const breakdown = Object.fromEntries(categories.map(name => [name, rows.reduce((total, row) => total + (row.type === "expense" && row.category === name ? row.amount : 0), 0)]));
  const income = sums(rows, "income");
  const expense = sums(rows, "expense");
  return {
    breakdown, income, expense, surplus: income - expense,
    received: sums(rows, "loan-back") + sums(rows, "market-back"),
    borrowed: sums(rows, "borrow"),
    repaid: sums(rows, "loan-pay"),
    ...snapshot(state, next), investedTotal: sums(rows, "invest"), rows
  };
}
