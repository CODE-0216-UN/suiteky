import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("PostgreSQL limits reads and writes to each verified account and rejects stale saves", async () => {
  const db = new PGlite();
  const a = "00000000-0000-4000-8000-000000000001";
  const b = "00000000-0000-4000-8000-000000000002";
  const c = "00000000-0000-4000-8000-000000000003";
  const payload = '{"ledger":{"transactions":[]},"previous":null}';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon;
      insert into auth.users values
        ('${a}', 'a@example.test', now()),
        ('${b}', 'b@example.test', now()),
        ('${c}', 'c@example.test', null);
    `);
    await db.exec(await readFile(new URL("../supabase/001_suiteky.sql", import.meta.url), "utf8"));

    const who = async id => {
      await db.exec("set role authenticated");
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    };
    const add = id => db.query("insert into public.suiteky_ledgers values ($1, 1, $2)", [id, payload]);
    const ids = async () => (await db.query("select owner_id from public.suiteky_ledgers")).rows.map(row => row.owner_id);
    const update = (id, expected) => db.query(
      "update public.suiteky_ledgers set revision = revision + 1 where owner_id = $1 and revision = $2 returning revision", [id, expected]
    );

    await who(a);
    await add(a);
    assert.deepEqual(await ids(), [a]);
    await assert.rejects(add(b), { code: "42501" });
    assert.deepEqual((await update(a, 1)).rows, [{ revision: 2 }]);
    assert.deepEqual((await update(a, 1)).rows, []);

    await who(b);
    assert.deepEqual(await ids(), []);
    assert.deepEqual((await update(a, 2)).rows, []);
    await add(b);
    assert.deepEqual(await ids(), [b]);
    await assert.rejects(db.query("update public.suiteky_ledgers set owner_id = $1", [a]), { code: "42501" });
    await assert.rejects(db.query("delete from public.suiteky_ledgers"), { code: "42501" });

    await who(c);
    assert.deepEqual(await ids(), []);
    await assert.rejects(add(c), { code: "42501" });

    await db.exec("set role anon");
    await assert.rejects(ids(), { code: "42501" });
    await assert.rejects(add(c), { code: "42501" });
  } finally {
    await db.close();
  }
});
