import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { createPersistence } from '../server/persist.mjs';
import { createApp } from '../server/server.mjs';

// Imitação mínima da API HTTP do Neon (só o que persist.mjs usa).
function fakeNeon() {
  let row = null; const seen = [];
  const server = createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const { query, params } = JSON.parse(body);
    seen.push({ conn: req.headers['neon-connection-string'], query });
    let rows = [];
    if (query.startsWith('SELECT')) rows = row ? [row] : [];
    if (query.startsWith('INSERT')) row = { version: String(params[0]), data: params[1] };
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ rows, command: query.split(' ')[0] }));
  });
  return { server, seen, get row() { return row; } };
}

for (const kind of ['neon', 'postgres']) test(`a base sobrevive a um reinício (${kind})`, { skip: kind === 'postgres' && !process.env.PG_TEST_URL && 'defina PG_TEST_URL' }, async () => {
  const neon = fakeNeon();
  await new Promise(r => neon.server.listen(0, r));
  const endpoint = kind === 'neon' ? `http://127.0.0.1:${neon.server.address().port}/sql` : undefined;
  const url = kind === 'neon' ? 'postgres://u:p@ep-teste.neon.tech/neondb' : process.env.PG_TEST_URL;
  if (kind === 'postgres') { const { pgQuery } = await import('../server/pg.mjs'); await pgQuery(url, 'DROP TABLE IF EXISTS casino_snapshot'); }
  const file = '/tmp/casino-persist-test.db';
  rmSync(file, { force: true });
  try {
    // 1.º arranque: sem cópia
    const p1 = createPersistence({ url, endpoint, delayMs: 10, log: { log() {}, error() {} } });
    assert.equal(await p1.restore(file), false);
    const a1 = createApp({ dbFile: file, persistence: p1 });
    await new Promise(r => a1.server.listen(0, r));
    const base = `http://127.0.0.1:${a1.server.address().port}`;
    const post = (path, body, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Casino': '1', Cookie: cookie }, body: JSON.stringify(body) });
    const reg = await post('/api/register', { email: 'p@x.pt', name: 'Pp', password: 'segredo123', adult: true });
    const cookie = reg.headers.get('set-cookie').split(';')[0];
    await post('/api/deposit', { amount: 4200, method: 'mbway' }, cookie);
    await new Promise(r => setTimeout(r, 150));
    await p1.flush();
    if (kind === 'neon') { assert.ok(neon.row, 'cópia enviada'); assert.equal(neon.seen[0].conn, url); }
    p1.stop(); a1.server.closeAllConnections(); a1.server.close(); a1.db.close();
    // Disco apagado (como no Render grátis) e novo arranque
    rmSync(file, { force: true }); rmSync(file + '-wal', { force: true }); rmSync(file + '-shm', { force: true });
    const p2 = createPersistence({ url, endpoint, delayMs: 10, log: { log() {}, error() {} } });
    assert.equal(await p2.restore(file), true);
    const a2 = createApp({ dbFile: file, persistence: p2 });
    await new Promise(r => a2.server.listen(0, r));
    const base2 = `http://127.0.0.1:${a2.server.address().port}`;
    const login = await fetch(base2 + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Casino': '1' }, body: JSON.stringify({ email: 'p@x.pt', password: 'segredo123' }) });
    const j = await login.json();
    assert.equal(login.status, 200);
    assert.equal(j.user.balance, 4200);
    const st = await (await fetch(base2 + '/api/status')).json();
    assert.equal(st.persistence, kind);
    p2.stop(); a2.server.closeAllConnections(); a2.server.close(); a2.db.close();
  } finally { neon.server.closeAllConnections(); neon.server.close(); rmSync(file, { force: true }); }
});
