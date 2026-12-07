import { monthOffset, monthly, periodFor, periodStart } from "./model.js";

export const billFrequencies = [
  ["once", "একবার"],
  ["weekly", "প্রতি সপ্তাহে"],
  ["monthly", "প্রতি মাসে"]
];

const dayMs = 86_400_000;
const timestamp = date => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date, days) => new Date(timestamp(date) + days * dayMs).toISOString().slice(0, 10);

function nextOccurrence(bill, current) {
  if (bill.frequency === "once") return null;
  if (bill.frequency === "weekly") return addDays(current, 7);

  const month = monthOffset(current.slice(0, 7), 1);
  const lastDay = Number(addDays(`${monthOffset(month, 1)}-01`, -1).slice(8));
  const day = Math.min(Number(bill.start.slice(8)), lastDay);
  return periodStart(month, day);
}

export function indexBillPayments(rows) {
  const payments = new Map();
  for (const row of rows) {
    if (!row.billId) continue;
    if (!payments.has(row.billId)) payments.set(row.billId, new Set());
    payments.get(row.billId).add(row.billDue);
  }
  return payments;
}

export function nextBillDue(bill, paid) {
  let date = bill.start;
  const skipped = new Set(bill.skipped);
  while (date && (paid?.has(date) || skipped.has(date))) {
    date = nextOccurrence(bill, date);
  }
  return date;
}

export function billCalendar(state) {
  const paid = indexBillPayments(state.transactions);
  return state.planning.bills.map(bill => ({
    bill,
    payments: paid.get(bill.id)?.size ?? 0,
    due: nextBillDue(bill, paid.get(bill.id))
  })).sort((left, right) => {
    const a = left.bill.paused ? "" : left.due;
    const b = right.bill.paused ? "" : right.due;
    return (a || "9999").localeCompare(b || "9999");
  });
}

export function goalSaved(goal, from = "", before = "") {
  return goal.entries.reduce((total, entry) => (
    (from && entry.date < from) || (before && entry.date >= before) ? total : total + entry.amount
  ), 0);
}

export function totalReserved(state, from = "", before = "") {
  return state.planning.goals.reduce((total, goal) => total + goalSaved(goal, from, before), 0);
}

export function compareBudgetMonths(state, selected, today) {
  const day = state.profile.startDay;
  const currentMonth = periodFor(today, day);
  if (selected > currentMonth) return null;

  const selectedStart = periodStart(selected, day);
  const previous = monthOffset(selected, -1);
  const previousStart = periodStart(previous, day);
  const isPartial = selected === currentMonth;
  const previousLength = Math.round((timestamp(selectedStart) - timestamp(previousStart)) / dayMs);
  const elapsed = Math.min(previousLength, Math.round((timestamp(addDays(today, 1)) - timestamp(selectedStart)) / dayMs));
  const selectedUntil = isPartial ? addDays(selectedStart, elapsed) : undefined;
  const previousUntil = isPartial ? addDays(previousStart, elapsed) : undefined;

  return {
    previous,
    isPartial,
    selectedReport: monthly(state, selected, selectedUntil),
    previousReport: monthly(state, previous, previousUntil)
  };
}
