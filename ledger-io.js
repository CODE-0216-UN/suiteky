import { categories, indexGroupRecords, kinds, validBorrowedRepayments, wallets } from "./model.js";
import { billFrequencies } from "./planning.js";

const backupFormat = "suiteky-backup";
const compatibleBackupFormats = new Set([backupFormat, "suiteki-backup", "takar-khata-backup"]);
const backupVersion = 1;
const maxRecords = 20_000;
const maxAmount = 100_000_000_000;
const walletIds = wallets.map(wallet => wallet.id);
const groupForKind = {
  lend: "loan",
  "loan-back": "loan",
  borrow: "borrowed-loan",
  "loan-pay": "borrowed-loan",
  "market-pay": "market",
  "market-in": "market",
  "market-back": "market",
  "market-return": "market",
  invest: "invest",
  "invest-back": "invest"
};

export const maxBackupBytes = 4 * 1024 * 1024;

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max) => typeof value === "string" && value.length <= max;
const identifier = value => text(value, 100) && value.trim().length > 0;
const amount = (value, min = 0) => Number.isSafeInteger(value) && value >= min && value <= maxAmount;
function dateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function verify(condition) {
  if (!condition) throw new Error("Invalid ledger backup");
}

function parsePlanning(data) {
  if (data === undefined) return { bills: [], goals: [] };
  verify(object(data) && Array.isArray(data.bills) && data.bills.length <= maxRecords);
  verify(Array.isArray(data.goals) && data.goals.length <= maxRecords);

  const billIds = new Set();
  const bills = data.bills.map(bill => {
    verify(object(bill) && identifier(bill.id) && !billIds.has(bill.id) && text(bill.name, 80));
    verify(amount(bill.amount, 1) && walletIds.includes(bill.wallet) && categories.includes(bill.category));
    verify(dateOnly(bill.start) && billFrequencies.some(([value]) => value === bill.frequency));
    verify(typeof bill.paused === "boolean" && Array.isArray(bill.skipped) && bill.skipped.length <= maxRecords);
    verify(bill.skipped.every(dateOnly) && new Set(bill.skipped).size === bill.skipped.length);
    billIds.add(bill.id);
    const { id, name, frequency, start, amount: value, wallet, category, paused, skipped } = bill;
    return { id, name, amount: value, wallet, category, start, frequency, paused, skipped };
  });

  const goalIds = new Set();
  const goals = data.goals.map(goal => {
    verify(object(goal) && identifier(goal.id) && !goalIds.has(goal.id) && text(goal.name, 80));
    verify(amount(goal.target, 1) && (goal.targetDate === "" || dateOnly(goal.targetDate)));
    verify(goal.archived === undefined || typeof goal.archived === "boolean");
    verify(Array.isArray(goal.entries) && goal.entries.length <= maxRecords);
    goalIds.add(goal.id);
    const ids = new Set();
    let balance = 0;
    const entries = goal.entries.map(entry => {
      verify(object(entry) && identifier(entry.id) && !ids.has(entry.id) && dateOnly(entry.date));
      verify(amount(Math.abs(entry.amount), 1) && typeof entry.amount === "number");
      ids.add(entry.id);
      balance += entry.amount;
      verify(balance >= 0);
      return { id: entry.id, date: entry.date, amount: entry.amount };
    });
    verify(!goal.archived || balance === 0);
    const { id, name, target, targetDate } = goal;
    return { id, name, target, targetDate, entries, ...(goal.archived ? { archived: true } : {}) };
  });
  return { bills, goals };
}

export function parseLedgerBackup(contents) {
  const raw = JSON.parse(contents.replace(/^\uFEFF/, ""));
  const wrapped = object(raw) && Object.hasOwn(raw, "format");
  if (wrapped) verify(compatibleBackupFormats.has(raw.format) && raw.version === backupVersion);
  const data = wrapped ? raw.ledger : raw;

  verify(object(data) && object(data.profile) && object(data.wallets) && object(data.budget));
  verify(Array.isArray(data.transactions) && data.transactions.length <= maxRecords);
  verify(Array.isArray(data.groups) && data.groups.length <= maxRecords);
  const { name, startDay, savings } = data.profile;
  verify(text(name, 60) && Number.isInteger(startDay) && startDay >= 1 && startDay <= 28 && amount(savings));
  verify(walletIds.every(id => amount(data.wallets[id])));
  verify(Object.entries(data.budget).every(([name, limit]) => categories.includes(name) && amount(limit)));

  const groupTypes = new Map();
  const groups = data.groups.map(group => {
    verify(object(group) && identifier(group.id) && !groupTypes.has(group.id));
    verify(["loan", "market", "invest"].includes(group.type) && text(group.name, 80) && dateOnly(group.date));
    const { id, type, name, date } = group;
    verify(!Object.hasOwn(group, "borrowed") || (type === "loan" && group.borrowed === true));
    groupTypes.set(id, group.borrowed ? "borrowed-loan" : type);
    if (!Object.hasOwn(group, "values")) return { id, type, name, date, ...(group.borrowed ? { borrowed: true } : {}) };
    verify(type === "invest" && Array.isArray(group.values) && group.values.length <= maxRecords);
    const values = group.values.map(point => {
      verify(object(point) && dateOnly(point.date) && amount(point.amount));
      return { date: point.date, amount: point.amount };
    });
    return { id, type, name, date, values };
  });

  const planning = parsePlanning(data.planning);
  const billIds = new Set(planning.bills.map(bill => bill.id));
  const billPayments = new Set();
  const ids = new Set();
  const transactions = data.transactions.map(row => {
    verify(object(row) && identifier(row.id) && !ids.has(row.id) && Object.hasOwn(kinds, row.type));
    verify(amount(row.amount, 1) && walletIds.includes(row.wallet) && dateOnly(row.date) && text(row.label ?? "", 80));
    ids.add(row.id);
    const clean = { id: row.id, type: row.type, amount: row.amount, wallet: row.wallet, label: row.label ?? "", date: row.date };
    if (row.type === "expense") {
      verify(categories.includes(row.category));
      clean.category = row.category;
      if (row.billId || row.billDue) {
        verify(billIds.has(row.billId) && dateOnly(row.billDue));
        const payment = JSON.stringify([row.billId, row.billDue]);
        verify(!billPayments.has(payment));
        billPayments.add(payment);
        clean.billId = row.billId;
        clean.billDue = row.billDue;
      }
    }
    if (row.type === "transfer") {
      verify(walletIds.includes(row.toWallet) && row.wallet !== row.toWallet);
      clean.toWallet = row.toWallet;
    }
    if (Object.hasOwn(groupForKind, row.type)) {
      verify(groupTypes.get(row.group) === groupForKind[row.type]);
      clean.group = row.group;
    }
    return clean;
  });

  const records = indexGroupRecords({ transactions });
  for (const group of groups) {
    if (!group.borrowed) continue;
    const rows = records.get(group.id) ?? [];
    verify(rows.length > 0 && rows.some(row => row.date === group.date)
      && rows.every(row => row.date >= group.date) && validBorrowedRepayments(rows));
  }

  return {
    profile: { name, startDay, savings },
    wallets: Object.fromEntries(walletIds.map(id => [id, data.wallets[id]])),
    budget: Object.fromEntries(Object.entries(data.budget)),
    transactions,
    groups,
    planning
  };
}

export function formatLedgerBackup(ledger) {
  return JSON.stringify({
    format: backupFormat,
    version: backupVersion,
    exportedAt: new Date().toISOString(),
    ledger
  }, null, 2);
}

export function filterLedgerRows(rows, { query, type, wallet, from, to, before }, getLabels) {
  const term = query.trim().toLocaleLowerCase();
  return rows.filter(row => {
    if (type !== "all" && row.type !== type) return false;
    if (wallet !== "all" && row.wallet !== wallet && row.toWallet !== wallet) return false;
    if ((from && row.date < from) || (to && row.date > to) || (before && row.date >= before)) return false;
    return !term || getLabels(row).some(label => label?.toLocaleLowerCase().includes(term));
  });
}

function textCell(value) {
  const plain = String(value ?? "").replace(/[\r\n\t]+/g, " ");
  const normalizedStart = plain.normalize("NFKC").replace(/^[\s\p{Cf}]*/u, "");
  const safe = /^[=+@-]/.test(normalizedStart) ? `'${plain}` : plain;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function encodeLedgerCsv(rows) {
  const lines = rows.map(row => row.map(value =>
    typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : textCell(value)
  ).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
