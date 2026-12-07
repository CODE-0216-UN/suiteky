import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLedgerBackup, formatLedgerBackup } from "../ledger-io.js";
import { emptyState, groupTotals, monthly, snapshot, validBorrowedRepayments } from "../model.js";

function loanLedger() {
  const ledger = emptyState();
  const borrowed = { id: "borrowed", name: "Tanvir", date: "2026-11-02", type: "loan", borrowed: true };
  const lent = { id: "lent", name: "Rafi", date: "2026-11-03", type: "loan" };
  ledger.groups = [borrowed, lent];
  ledger.wallets.cash = 200000;
  ledger.transactions = [
    { id: "received", group: borrowed.id, type: "borrow", amount: 100000, date: borrowed.date, wallet: "cash", label: "" },
    { id: "repaid", group: borrowed.id, type: "loan-pay", amount: 30000, date: "2026-11-04", wallet: "cash", label: "" },
    { id: "lent", group: lent.id, type: "lend", amount: 40000, date: lent.date, wallet: "cash", label: "" }
  ];
  return ledger;
}

test("borrowed money and repayments affect wallet and debt without changing income or spending", () => {
  const ledger = loanLedger();
  assert.deepEqual(groupTotals(ledger.groups[0], ledger.transactions.slice(0, 2)), { principal: 100000, repaid: 30000, due: -70000 });
  const report = monthly(ledger, "2026-11");
  assert.equal(report.cash, 230000);
  assert.equal(report.income, 0);
  assert.equal(report.expense, 0);
  assert.equal(report.borrowed, 100000);
  assert.equal(report.repaid, 30000);
  assert.equal(report.payables, 70000);
  assert.equal(report.receivables, 40000);
  assert.equal(snapshot(ledger, "2026-11-04").payables, 100000);
});

test("backup retains both loan directions and rejects inconsistent borrowed payments", () => {
  const ledger = loanLedger();
  assert.deepEqual(parseLedgerBackup(formatLedgerBackup(ledger)), ledger);
  const [borrow, repayment] = ledger.transactions;
  assert.equal(validBorrowedRepayments([repayment, borrow]), true);
  assert.equal(validBorrowedRepayments([repayment, { ...borrow, date: repayment.date }]), true);
  assert.equal(validBorrowedRepayments([borrow, { ...repayment, amount: 100001 }]), false);
  assert.equal(validBorrowedRepayments([borrow, { ...repayment, date: "2026-11-01" }]), false);
  const badGroup = structuredClone(ledger);
  badGroup.transactions[1].group = "lent";
  assert.throws(() => parseLedgerBackup(formatLedgerBackup(badGroup)));
  const overpaid = structuredClone(ledger);
  overpaid.transactions[1].amount = 100001;
  assert.throws(() => parseLedgerBackup(formatLedgerBackup(overpaid)));
});
