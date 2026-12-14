import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/server.mjs';
import * as rainha from '../server/games/rainha.mjs';

const seeded = seed => { let s = seed >>> 0 || 1; return n => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return Math.floor(s / 4294967296 * n); }; };

test('Rainha do Nilo: Wild dobra, Esfinges pagam e o multiplicador dos Free Spins é o nº do giro', () => {
  const g = [['EYE', 'A', 'K'], ['WILD', 'A', 'K'], ['EYE', 'Q', 'J'], ['T', 'N', 'SCAT'], ['SCAT', 'J', 'SCAT']];
  const r = rainha.evaluate(g, 200, 1);
  const eye = r.wins.find(w => w.sym === 'EYE');
  assert.equal(eye.count, 3); assert.equal(eye.amount, 25 * 10 * 2); // 3 Olhos com Wild: 25 × aposta/linha × 2
  assert.equal(r.scatWin, 5 * 200); assert.equal(r.fs, 3);
  const r4 = rainha.evaluate(g, 200, 4);
  assert.equal(r4.win, r.win * 4);
});

test('Rainha do Nilo: bónus coerente (caixas, retrigger, máximo 50 giros, multiplicador)', () => {
  const rand = seeded(42); let bonus = 0;
  for (let i = 0; i < 40000 && bonus < 60; i++) {
    const r = rainha.resolve(200, rand);
    if (!r.free.length) { assert.equal(r.picks.length, 0); continue; }
    bonus++;
    const total = r.picks.reduce((s, p) => s + p.spins, 0);
    assert.equal(r.free.length, total); assert.ok(total <= rainha.FS_MAX);
    const [a, b] = rainha.FS_RANGE[Math.min(5, r.picks[0].esfinges)];
    assert.ok(r.picks[0].spins >= a && r.picks[0].spins <= b);
    r.free.forEach((f, i) => assert.equal(f.k, i + 1));
    assert.equal(r.win, Math.min(r.baseWin + r.free.reduce((s, f) => s + f.win, 0), 200 * rainha.MAX_WIN_X));
  }
  assert.ok(bonus >= 60);
});

test('Rainha do Nilo: RTP simulado perto dos 94%', () => {
  const rand = seeded(7); let bet = 0, win = 0;
  for (let i = 0; i < 400000; i++) { const r = rainha.resolve(100, rand); bet += 100; win += r.win; }
  assert.ok(Math.abs(win / bet - 0.94) < 0.05, `simulado ${win / bet}`);
});

test('Rainha do Nilo: giro pela API = saldo da conta = livro-razão', async () => {
  const { server, db } = createApp({ dbFile: ':memory:' });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const p = async (path, data) => { const r = await fetch(base + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Casino': '1', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json().catch(() => null) }; };
  try {
    await p('/api/register', { email: 'nilo@x.pt', name: 'Nilo', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 5000, method: 'mbway' });
    assert.equal((await p('/api/games/rainha-do-nilo/spin', { bet: 150, roundId: 'nilo-ronda-0000' })).status, 400, 'aposta fora da lista');
    let bal = 5000;
    for (let i = 0; i < 30; i++) {
      const s = await p('/api/games/rainha-do-nilo/spin', { bet: 100, roundId: `nilo-ronda-${String(i).padStart(4, '0')}x` });
      assert.equal(s.status, 200); assert.equal(s.body.balance, bal - 100 + s.body.win); bal = s.body.balance;
    }
    const again = await p('/api/games/rainha-do-nilo/spin', { bet: 100, roundId: 'nilo-ronda-0000x' });
    assert.equal(again.body.replay, true); assert.equal(again.body.balance, bal);
    const u = db.prepare("SELECT balance FROM users WHERE email = 'nilo@x.pt'").get();
    const sum = db.prepare('SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE user_id = (SELECT id FROM users WHERE email = ?)').get('nilo@x.pt').s;
    assert.equal(u.balance, bal); assert.equal(sum, bal);
    const { body } = await p('/api/games');
    assert.ok(body.games.some(g => g.id === 'rainha-do-nilo' && g.mode === 'wallet'));
    const html = await (await fetch(base + '/games/rainha-do-nilo/')).text();
    assert.match(html, /rgs-client\.js/);
    assert.equal((await fetch(base + '/games/rainha-do-nilo/graficos/bg_base.jpg')).headers.get('content-type'), 'image/jpeg');
  } finally { server.close(); }
});
