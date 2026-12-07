import { formatLedgerBackup, maxBackupBytes, parseLedgerBackup } from "./ledger-io.js";

export const ledgerKey = "takar-khata-v1";
export const previousKey = `${ledgerKey}-previous`;
export const preferencesKey = "takar-khata-ui-v1";
const modeKey = "takar-khata-mode-v1";

export function readPreferencesString() {
  try { return localStorage.getItem(preferencesKey); } catch { return null; }
}

export function createLedgerStorage({ initial, revision = null, save, onStatus = () => {} }) {
  const values = new Map([[modeKey, "personal"]]);
  if (initial) {
    values.set(ledgerKey, JSON.stringify(parseLedgerBackup(JSON.stringify(initial.ledger))));
    if (initial.previous) {
      values.set(previousKey, JSON.stringify(parseLedgerBackup(JSON.stringify(initial.previous))));
    }
  }

  let status = "saved";
  let draftVersion = 0;
  let savedVersion = 0;
  let pending;
  let disposed = false;
  function setStatus(next) {
    status = next;
    onStatus(status);
  }
  function getItem(key) {
    if (key === preferencesKey) return readPreferencesString() ?? values.get(key) ?? null;
    return values.get(key) ?? null;
  }
  function readLedger(key) {
    return JSON.parse(getItem(key));
  }

  function flush() {
    if (pending) return pending;
    if (disposed || status === "conflict" || savedVersion === draftVersion) return Promise.resolve(status);
    setStatus("saving");
    // Wait one microtask so a restore's ledger and restore point go up together.
    pending = Promise.resolve().then(async () => {
      try {
        while (!disposed && savedVersion !== draftVersion) {
          const sendingVersion = draftVersion;
          const ledger = readLedger(ledgerKey);
          const previous = readLedger(previousKey);
          if ([ledger, previous].some(value => value && new Blob([JSON.stringify(value)]).size > maxBackupBytes)) {
            setStatus("tooLarge");
            return status;
          }
          const result = await save({ ledger, previous }, revision);
          if (disposed) return status;
          if (result.conflict) {
            setStatus("conflict");
            return status;
          }
          revision = result.revision;
          savedVersion = sendingVersion;
        }
        if (!disposed) setStatus("saved");
      } catch {
        if (!disposed) setStatus("error");
      } finally {
        pending = null;
      }
      return status;
    });
    return pending;
  }

  function changed(key) {
    if (key !== ledgerKey && key !== previousKey) return;
    draftVersion += 1;
    void flush();
  }
  return {
    getItem,
    setItem(key, value) {
      if (disposed) throw new Error("Ledger is closed");
      if (key === preferencesKey) {
        try { localStorage.setItem(key, value); } catch {}
      }
      if (values.get(key) === value) return;
      values.set(key, value);
      changed(key);
    },
    removeItem(key) {
      if (disposed) throw new Error("Ledger is closed");
      if (values.delete(key)) changed(key);
    },
    flush,
    status: () => status,
    isDirty: () => !disposed && draftVersion !== savedVersion,
    backup: () => {
      const ledger = readLedger(ledgerKey);
      return ledger ? formatLedgerBackup(ledger) : null;
    },
    dispose() {
      disposed = true;
      values.clear();
    }
  };
}

let storage;
export function setLedgerStorage(next) { storage = next; }
export const ledgerStorage = {
  getItem: key => storage.getItem(key),
  setItem: (key, value) => storage.setItem(key, value),
  removeItem: key => storage.removeItem(key)
};

export function ledgerDatabase(client, ownerId) {
  const table = () => client.from("suiteky_ledgers");
  return {
    async read() {
      const { data, error } = await table().select("payload,revision").eq("owner_id", ownerId).maybeSingle();
      if (error) throw error;
      return data ? { initial: data.payload, revision: data.revision } : {};
    },
    async save(payload, revision) {
      if (revision === null) {
        const { error } = await table().insert({ owner_id: ownerId, payload, revision: 1 });
        if (error?.code === "23505") return { conflict: true };
        if (error) throw error;
        return { revision: 1 };
      }
      const { data, error } = await table().update({ payload, revision: revision + 1 })
        .eq("owner_id", ownerId).eq("revision", revision).select("revision").maybeSingle();
      if (error) throw error;
      return data ?? { conflict: true };
    }
  };
}
