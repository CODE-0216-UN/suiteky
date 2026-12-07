import assert from "node:assert/strict";
import { test } from "node:test";
import { createLedgerStorage, ledgerKey, previousKey } from "../ledger-storage.js";
import { emptyState } from "../model.js";
import { parseLedgerBackup } from "../ledger-io.js";

function ledger(name) {
  return { ...emptyState(), profile: { name, startDay: 1, savings: 0 } };
}

test("restore keeps the ledger and its previous copy in one write", async () => {
  const saves = [];
  const storage = createLedgerStorage({
    initial: { ledger: ledger("Old"), previous: null },
    revision: 2,
    save: async (payload, revision) => {
      saves.push({ ...payload, revision });
      return { revision: revision + 1 };
    }
  });
  storage.setItem(previousKey, storage.getItem(ledgerKey));
  storage.setItem(ledgerKey, JSON.stringify(ledger("Restored")));
  assert.equal(await storage.flush(), "saved");
  assert.deepEqual(saves, [{ ledger: ledger("Restored"), previous: ledger("Old"), revision: 2 }]);
});

test("network failure keeps an exportable draft and retry sends the latest version", async () => {
  let calls = 0;
  const storage = createLedgerStorage({
    save: async (payload, revision) => {
      assert.equal(revision, null);
      if (++calls === 1) throw new Error("offline");
      assert.equal(payload.ledger.profile.name, "Updated");
      return { revision: 1 };
    }
  });
  storage.setItem(ledgerKey, JSON.stringify(ledger("First")));
  assert.equal(await storage.flush(), "error");
  assert.equal(storage.isDirty(), true);
  assert.equal(parseLedgerBackup(storage.backup()).profile.name, "First");
  storage.setItem(ledgerKey, JSON.stringify(ledger("Updated")));
  assert.equal(await storage.flush(), "saved");
  assert.equal(storage.isDirty(), false);
});

test("edits arriving during an upload use the revision returned by that upload", async () => {
  const writes = [];
  let finish;
  const storage = createLedgerStorage({
    save: async (payload, revision) => {
      writes.push([payload.ledger.profile.name, revision]);
      if (revision === null) return new Promise(resolve => { finish = resolve; });
      return { revision: revision + 1 };
    }
  });
  storage.setItem(ledgerKey, JSON.stringify(ledger("First")));
  await Promise.resolve();
  storage.setItem(ledgerKey, JSON.stringify(ledger("Second")));
  finish({ revision: 1 });
  assert.equal(await storage.flush(), "saved");
  assert.deepEqual(writes, [["First", null], ["Second", 1]]);
});

test("a stale revision stops writes and preserves the local ledger for export", async () => {
  let calls = 0;
  const storage = createLedgerStorage({
    revision: 4,
    initial: { ledger: ledger("From database") },
    save: async () => { calls += 1; return { conflict: true }; }
  });
  storage.setItem(ledgerKey, JSON.stringify(ledger("Draft")));
  assert.equal(await storage.flush(), "conflict");
  storage.setItem(ledgerKey, JSON.stringify(ledger("Latest draft")));
  assert.equal(await storage.flush(), "conflict");
  assert.equal(calls, 1);
  assert.equal(parseLedgerBackup(storage.backup()).profile.name, "Latest draft");
  storage.dispose();
  assert.equal(storage.backup(), null);
  assert.equal(storage.isDirty(), false);
});
