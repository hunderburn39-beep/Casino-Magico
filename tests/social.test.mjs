import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/server.mjs';
import * as social from '../server/social.mjs';

async function boot() {
  const { server, db } = createApp({ dbFile: ':memory:', adminEmail: 'admin@casino.test' });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const p = async (path, data) => {
    const r = await fetch(base + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Casino': '1', Cookie: cookie }, body: data ? JSON.stringify(data) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { server, db, p };
}
const ledgerOk = (db, id) => {
  const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(id);
  const s = db.prepare('SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE user_id = ?').get(id).s;
  assert.equal(u.balance, s);
};

test('curva de níveis', () => {
  assert.deepEqual(social.levelFor(0), { level: 1, start: 0, next: 100 });
  assert.equal(social.levelFor(99).level, 1);
  assert.equal(social.levelFor(100).level, 2);
  let prev = 0;
  for (let n = 1; n < 60; n++) { assert.ok(social.xpStep(n) > prev); prev = social.xpStep(n); }
});

test('bónus diário: uma vez por dia, sequência e livro-razão', async () => {
  const { server, db, p } = await boot();
  try {
    assert.equal((await p('/api/social')).status, 401);
    const reg = await p('/api/register', { email: 'b@x.pt', name: 'Bia Silva', password: 'segredo123', adult: true });
    const id = reg.body.user.id;
    const st = (await p('/api/social')).body;
    assert.equal(st.daily.available, true); assert.equal(st.daily.streak, 1); assert.equal(st.profile.level, 1);
    const c = await p('/api/social/daily', {});
    assert.equal(c.status, 200); assert.equal(c.body.balance, c.body.amount);
    assert.equal((await p('/api/social/daily', {})).status, 400, 'segunda vez no mesmo dia');
    // Simula ontem: a sequência continua para o dia 2.
    const yesterday = social.dayOf(new Date(Date.now() - 864e5));
    db.prepare('UPDATE social_profiles SET last_daily = ? WHERE user_id = ?').run(yesterday, id);
    const c2 = await p('/api/social/daily', {});
    assert.equal(c2.body.streak, 2); assert.ok(c2.body.amount > c.body.amount);
    // Falhou um dia: recomeça.
    db.prepare("UPDATE social_profiles SET last_daily = '2000-01-01' WHERE user_id = ?").run(id);
    assert.equal((await p('/api/social/daily', {})).body.streak, 1);
    ledgerOk(db, id);
    // Autoexclusão bloqueia recolhas.
    db.prepare("UPDATE social_profiles SET last_daily = '2000-01-01' WHERE user_id = ?").run(id);
    await p('/api/limits', { excludeDays: 1 });
    assert.equal((await p('/api/social/daily', {})).status, 400);
  } finally { server.close(); }
});

test('apostas dão XP, avançam missões e o prémio de nível fica pendente até recolher', async () => {
  const { server, db, p } = await boot();
  try {
    const reg = await p('/api/register', { email: 'm@x.pt', name: 'Mia', password: 'segredo123', adult: true });
    const id = reg.body.user.id;
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    for (let i = 0; i < 60; i++) await p('/api/games/classic-slot/spin', { bet: 200, roundId: `social-ronda-${String(i).padStart(3, '0')}` });
    let st = (await p('/api/social')).body;
    assert.equal(st.profile.xp, 120, '60 × 2 cr = 120 XP');
    assert.equal(st.profile.level, 2);
    const lvl = st.rewards.find(r => r.kind === 'level');
    assert.ok(lvl);
    const spins = st.missions.find(m => m.type === 'spins');
    assert.equal(spins.done, spins.target <= 60);
    const games = st.missions.find(m => m.type === 'games');
    assert.equal(games.progress, 1);
    assert.equal((await p(`/api/social/missions/${games.id}/claim`, {})).status, 400, 'por completar');

    const before = db.prepare('SELECT balance FROM users WHERE id = ?').get(id).balance;
    const r = await p(`/api/social/rewards/${lvl.id}/claim`, {});
    assert.equal(r.body.balance, before + lvl.amount);
    assert.equal((await p(`/api/social/rewards/${lvl.id}/claim`, {})).status, 400, 'não recolhe duas vezes');

    const wager = st.missions.find(m => m.type === 'wager');
    if (wager.done) {
      const x = await p(`/api/social/missions/${wager.id}/claim`, {});
      assert.equal(x.status, 200);
      assert.equal((await p(`/api/social/missions/${wager.id}/claim`, {})).status, 400);
      st = (await p('/api/social')).body;
      assert.equal(st.profile.xp, 120 + 25);
    }
    ledgerOk(db, id);
  } finally { server.close(); }
});

test('Jackpot Mágico: cresce com as apostas, sai para um prémio pendente e recomeça', async () => {
  const { server, db, p } = await boot();
  try {
    const reg = await p('/api/register', { email: 'j@x.pt', name: 'João Costa', password: 'segredo123', adult: true });
    const id = reg.body.user.id;
    const seed = social.CONFIG.jackpot.seed;
    assert.equal((await p('/api/jackpot')).body.pot, seed);
    social.onBet(db, id, 100000, 'classic-slot', () => 0.99);
    assert.equal(social.jackpotPublic(db).pot, seed + 500, '0,5% de 1000 cr');
    social.onBet(db, id, 100, 'classic-slot', () => 0); // acerta
    const j = social.jackpotPublic(db);
    assert.equal(j.pot, seed); assert.equal(j.hits, 1); assert.equal(j.last.name, 'João');
    const st = (await p('/api/social')).body;
    const win = st.rewards.find(r => r.kind === 'jackpot');
    assert.ok(win.amount >= seed + 500);
    const c = await p(`/api/social/rewards/${win.id}/claim`, {});
    assert.equal(c.body.balance, win.amount);
    ledgerOk(db, id);
  } finally { server.close(); }
});

test('jogos com estado (Faraó) também contam para o lobby social', async () => {
  const farao = await import('../server/games/farao.mjs');
  const { server, db, p } = await boot();
  try {
    const reg = await p('/api/register', { email: 'fa@x.pt', name: 'Fá', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    for (let i = 0; i < 20; i++) farao.action(db, reg.body.user.id, { op: 'begin', betIndex: 4, lines: 10, betMultiplier: 1 });
    const st = (await p('/api/social')).body;
    assert.ok(st.profile.xp > 0);
    assert.equal(st.missions.find(m => m.type === 'games').progress, 1);
  } finally { server.close(); }
});

test('jogos recentes e quadro de prémios', async () => {
  const { server, p } = await boot();
  try {
    await p('/api/register', { email: 'r@x.pt', name: 'Rita Gomes', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    let won = 0;
    for (let i = 0; i < 40; i++) won += (await p('/api/games/classic-slot/spin', { bet: 200, roundId: `recent-ronda-${String(i).padStart(3, '0')}` })).body.win;
    assert.deepEqual((await p('/api/social')).body.recent, ['classic-slot']);
    const j = (await p('/api/jackpot')).body;
    if (won > 0) { assert.equal(j.winners[0].name, 'Rita'); assert.equal(j.winners[0].game, 'classic-slot'); }
    assert.ok(!('email' in (j.winners[0] || {})));
  } finally { server.close(); }
});

test('Roda da Sorte, escalões e favoritos', async () => {
  const { server, db, p } = await boot();
  try {
    const reg = await p('/api/register', { email: 'w@x.pt', name: 'Wes', password: 'segredo123', adult: true });
    const id = reg.body.user.id;
    let st = (await p('/api/social')).body;
    assert.equal(st.wheel.available, true); assert.equal(st.profile.tier.name, 'Bronze');
    const w = await p('/api/social/wheel', {});
    assert.equal(w.status, 200); assert.equal(w.body.amount, social.CONFIG.wheel.prizes[w.body.index]);
    assert.equal(w.body.balance, w.body.amount);
    assert.equal((await p('/api/social/wheel', {})).status, 400, 'a recarregar');
    db.prepare('UPDATE social_profiles SET last_wheel = ? WHERE user_id = ?').run(new Date(Date.now() - 9 * 3600e3).toISOString(), id);
    assert.equal((await p('/api/social/wheel', {})).status, 200);
    assert.equal(social.tierOf(10).name, 'Prata'); assert.equal(social.tierOf(60).name, 'Diamante');

    assert.equal((await p('/api/social/favorites', { id: 'nao-existe', on: true })).status, 400);
    await p('/api/social/favorites', { id: 'pantanal', on: true });
    await p('/api/social/favorites', { id: 'halloween', on: true });
    await p('/api/social/favorites', { id: 'pantanal', on: false });
    st = (await p('/api/social')).body;
    assert.deepEqual(st.favorites, ['halloween']);
    ledgerOk(db, id);
  } finally { server.close(); }
});

test('Coral Dourado: ronda no servidor, bónus e RTP perto de 94%', async () => {
  const coral = await import('../server/games/coral.mjs');
  // linha de 5 Wilds paga o máximo da linha; Scatters pagam em qualquer lado
  const g = [['crown', 'scatter', 'shell'], ['wild', 'scatter', 'crab'], ['wild', 'scatter', 'fish'], ['wild', 'shell', 'fish'], ['crown', 'crab', 'fish']];
  const e = coral.evaluate(g, 2000);
  assert.equal(e.scatters, 3); assert.equal(e.scatterWin, 4000);
  assert.ok(e.wins.some(w => w.index === 1 && w.sym === 'crown' && w.count === 5 && w.amount === 100 * 2000));
  let bet = 0, win = 0;
  for (let i = 0; i < 400000; i++) { win += coral.resolve(100).win; bet += 100; }
  assert.ok(Math.abs(win / bet - 0.94) < 0.04, `RTP simulado ${win / bet}`);

  const { server, db, p } = await boot();
  try {
    const reg = await p('/api/register', { email: 'c@x.pt', name: 'Cora', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    assert.equal((await p('/api/games/coral-dourado/spin', { bet: 33, roundId: 'coral-ronda-000' })).status, 400);
    for (let i = 0; i < 200; i++) {
      const r = await p('/api/games/coral-dourado/spin', { bet: 200, roundId: `coral-ronda-${String(i + 1).padStart(3, '0')}` });
      assert.equal(r.status, 200); assert.equal(r.body.grid.length, 5);
    }
    ledgerOk(db, reg.body.user.id);
    assert.equal((await p('/api/social')).body.recent[0], 'coral-dourado');
  } finally { server.close(); }
});
