// Persistência em Postgres — sem dependências: Render Postgres (protocolo Postgres,
// server/pg.mjs) ou Neon (API HTTP do Neon).
// O servidor trabalha com SQLite local (rápido e síncrono); uma cópia comprimida
// da base é enviada para o Neon alguns segundos depois de cada alteração e ao
// desligar. No arranque, a última cópia é reposta antes de abrir a base.
// Ativa-se com a variável DATABASE_URL (postgres://utilizador:senha@host/base).
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pgQuery, quote } from './pg.mjs';

export function createPersistence({ url = process.env.DATABASE_URL, endpoint = process.env.NEON_HTTP_ENDPOINT, delayMs = 3000, log = console } = {}) {
  if (!url) return { enabled: false, async restore() { return false; }, markDirty() {}, async flush() {}, status: () => ({ persistence: 'off' }) };
  const host = new URL(url).hostname;
  const useHttp = !!endpoint || /\.neon\.tech$/.test(host);
  const sqlUrl = endpoint || `https://${host}/sql`;
  const backend = useHttp ? 'neon' : 'postgres';
  let db = null, dirty = false, timer = null, saving = null, lastSave = null, lastError = null, version = 0;

  async function sql(query, params = []) {
    if (!useHttp) return pgQuery(url, query.replace(/\$(\d+)/g, (_, n) => quote(params[Number(n) - 1])));
    const r = await fetch(sqlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': url, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'false' },
      body: JSON.stringify({ query, params }),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`Neon ${r.status}: ${text.slice(0, 200)}`);
    return JSON.parse(text);
  }

  async function ensureTable() {
    await sql('CREATE TABLE IF NOT EXISTS casino_snapshot (id INTEGER PRIMARY KEY, version BIGINT NOT NULL, data TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  }

  // Repõe o ficheiro SQLite a partir do Neon (antes de a base ser aberta).
  async function restore(dbFile) {
    await ensureTable();
    const res = await sql('SELECT version, data FROM casino_snapshot WHERE id = 1');
    const row = res.rows?.[0];
    if (!row) { log.log(`[persistência] ${backend} ligado; ainda sem cópia guardada.`); return false; }
    mkdirSync(dirname(dbFile), { recursive: true });
    for (const f of [dbFile, dbFile + '-wal', dbFile + '-shm']) if (existsSync(f)) unlinkSync(f);
    writeFileSync(dbFile, gunzipSync(Buffer.from(row.data, 'base64')));
    version = Number(row.version) || 0;
    lastSave = new Date().toISOString();
    log.log(`[persistência] Base reposta de ${backend} (versão ${version}).`);
    return true;
  }

  async function save() {
    if (!db) return;
    const tmp = `/tmp/casino-snapshot-${process.pid}.db`;
    if (existsSync(tmp)) unlinkSync(tmp);
    db.exec(`VACUUM INTO '${tmp}'`);
    const data = gzipSync(readFileSync(tmp)).toString('base64');
    unlinkSync(tmp);
    version++;
    await sql(`INSERT INTO casino_snapshot (id, version, data, updated_at) VALUES (1, $1, $2, now())
      ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()`, [String(version), data]);
    lastSave = new Date().toISOString(); lastError = null;
  }

  async function flush() {
    clearTimeout(timer); timer = null;
    if (!db) return;
    if (saving) await saving.catch(() => {});
    if (!dirty) return;
    dirty = false;
    saving = save().catch(e => { dirty = true; lastError = e.message; log.error('[persistência]', e.message); });
    await saving; saving = null;
    if (dirty && !timer && db) { timer = setTimeout(flush, delayMs * 3); timer.unref?.(); } // tentar de novo mais tarde
  }

  return {
    enabled: true,
    restore,
    attach(database) { db = database; },
    markDirty() { dirty = true; if (!timer && db) { timer = setTimeout(flush, delayMs); timer.unref?.(); } },
    stop() { clearTimeout(timer); timer = null; db = null; },
    flush,
    status: () => ({ persistence: backend, lastSave, lastError, pending: dirty }),
  };
}
