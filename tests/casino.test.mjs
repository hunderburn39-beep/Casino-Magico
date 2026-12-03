import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/server.mjs';
import * as classic from '../server/games/classic-slot.mjs';

async function boot() {
  const { server, db } = createApp({ dbFile: ':memory:', adminEmail: 'admin@casino.test' });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (path, data, headers = { 'X-Casino': '1' }) => {
      const r = await fetch(base + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: data ? JSON.stringify(data) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null) };
    };
  };
  return { server, db, client };
}

test('registo, depósito, ronda, levantamento e administração', async () => {
  const { server, client } = await boot();
  try {
    const p = client(), admin = client();
    assert.equal((await p('/api/register', { email: 'ana@x.pt', name: 'Ana', password: 'curta', adult: true })).status, 400);
    assert.equal((await p('/api/register', { email: 'ana@x.pt', name: 'Ana', password: 'segredo123' })).status, 400, 'sem +18');
    const reg = await p('/api/register', { email: 'ana@x.pt', name: 'Ana', password: 'segredo123', adult: true });
    assert.equal(reg.status, 200); assert.equal(reg.body.user.balance, 0); assert.equal(reg.body.user.isAdmin, false);
    assert.equal((await p('/api/register', { email: 'ANA@x.pt', name: 'Ana', password: 'segredo123', adult: true })).status, 400, 'email repetido');

    // CSRF: sem cabeçalho próprio, recusado.
    assert.equal((await p('/api/deposit', { amount: 2000, method: 'mbway' }, {})).status, 403);
    assert.equal((await p('/api/deposit', { amount: 100, method: 'mbway' })).status, 400, 'abaixo do mínimo');
    assert.equal((await p('/api/deposit', { amount: 2000.5, method: 'mbway' })).status, 400, 'não inteiro');
    assert.equal((await p('/api/deposit', { amount: 2000, method: 'mbway' })).body.balance, 2000);

    // Ronda idempotente: o mesmo roundId não cobra duas vezes.
    const s1 = await p('/api/games/classic-slot/spin', { bet: 100, roundId: 'teste-ronda-001' });
    assert.equal(s1.status, 200);
    assert.equal(s1.body.balance, 2000 - 100 + s1.body.win);
    const s2 = await p('/api/games/classic-slot/spin', { bet: 100, roundId: 'teste-ronda-001' });
    assert.equal(s2.body.balance, s1.body.balance); assert.equal(s2.body.replay, true);
    assert.equal((await p('/api/games/classic-slot/spin', { bet: 123, roundId: 'teste-ronda-002' })).status, 400, 'aposta fora da tabela');
    assert.equal((await p('/api/games/classic-slot/spin', { bet: 1000000, roundId: 'teste-ronda-003' })).status, 400);

    const before = (await p('/api/wallet')).body.user.balance;
    assert.equal((await p('/api/withdraw', { amount: before + 1, method: 'mbway' })).status, 400, 'mais do que o saldo');
    const w = await p('/api/withdraw', { amount: 1000, method: 'mbway' });
    assert.equal(w.body.balance, before - 1000);
    assert.equal((await p(`/api/admin/overview`)).status, 403);

    await admin('/api/register', { email: 'admin@casino.test', name: 'Admin', password: 'segredo123', adult: true });
    const ov = await admin('/api/admin/overview');
    assert.equal(ov.body.pending.length, 1);
    assert.equal((await admin(`/api/admin/withdrawals/${w.body.id}`, { approve: false })).body.status, 'rejected');
    assert.equal((await p('/api/wallet')).body.user.balance, before, 'recusado volta ao saldo');
    assert.equal((await admin(`/api/admin/withdrawals/${w.body.id}`, { approve: true })).status, 400, 'não decide duas vezes');

    // Autoexclusão bloqueia depósitos e jogo.
    await p('/api/limits', { excludeDays: 1 });
    assert.equal((await p('/api/deposit', { amount: 1000, method: 'mbway' })).status, 400);
    assert.equal((await p('/api/games/classic-slot/spin', { bet: 10, roundId: 'teste-ronda-004' })).status, 400);

    await p('/api/logout', {});
    assert.equal((await p('/api/wallet')).status, 401);
    assert.equal((await p('/api/login', { email: 'ana@x.pt', password: 'errada123' })).status, 400);
    assert.equal((await p('/api/login', { email: 'ana@x.pt', password: 'segredo123' })).status, 200);
  } finally { server.close(); }
});

test('limite pessoal de depósito', async () => {
  const { server, client } = await boot();
  try {
    const p = client();
    await p('/api/register', { email: 'rui@x.pt', name: 'Rui', password: 'segredo123', adult: true });
    await p('/api/limits', { dailyDepositLimit: 3000 });
    assert.equal((await p('/api/deposit', { amount: 2000, method: 'cartao' })).status, 200);
    assert.equal((await p('/api/deposit', { amount: 2000, method: 'cartao' })).status, 400);
    assert.equal((await p('/api/deposit', { amount: 1000, method: 'cartao' })).status, 200);
  } finally { server.close(); }
});

test('o saldo nunca fica negativo nem diverge do livro-razão', async () => {
  const { server, db, client } = await boot();
  try {
    const p = client();
    await p('/api/register', { email: 'z@x.pt', name: 'Zé', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 1000, method: 'mbway' });
    const runs = await Promise.all(Array.from({ length: 40 }, (_, i) => p('/api/games/classic-slot/spin', { bet: 200, roundId: `paralelo-${String(i).padStart(4, '0')}` })));
    assert.ok(runs.some(r => r.status === 200));
    const u = db.prepare('SELECT balance FROM users WHERE email = ?').get('z@x.pt');
    const sum = db.prepare('SELECT SUM(amount) s FROM transactions t JOIN users u ON u.id = t.user_id WHERE u.email = ?').get('z@x.pt').s;
    assert.ok(u.balance >= 0); assert.equal(u.balance, sum);
  } finally { server.close(); }
});

test('Classic Slot: RTP teórico e simulado coincidem (~90,5%)', () => {
  const rtp = classic.theoreticalRtp();
  assert.ok(Math.abs(rtp - 0.9047) < 0.001);
  let bet = 0, win = 0;
  for (let i = 0; i < 300000; i++) { win += classic.play(100).win; bet += 100; }
  assert.ok(Math.abs(win / bet - rtp) < 0.02, `simulado ${win / bet}`);
  const jackpot = classic.evaluate([['jackpot', 'jackpot', 'jackpot'], ['jackpot', 'jackpot', 'jackpot'], ['jackpot', 'jackpot', 'jackpot']], 1000);
  assert.equal(jackpot.win, 5 * 200 * 200); // 5 linhas × 200× × 2,00 por linha
});

test('Faraó Eterno: giros, free spins e compra de bónus no servidor batem certo com o livro-razão', async () => {
  const farao = await import('../server/games/farao.mjs');
  const { server, db, client } = await boot();
  try {
    const p = client();
    const reg = await p('/api/register', { email: 'f@x.pt', name: 'Fá', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    farao.adminEconomy(db, { fundAdd: 50000 });
    const uid = reg.body.user.id;
    assert.equal((await p('/api/games/farao-eterno/action', { op: 'begin', betIndex: 99, lines: 10 })).status, 400);
    for (let i = 0; i < 300; i++) farao.action(db, uid, { op: 'begin', betIndex: 4, lines: 10, betMultiplier: 1 });
    let st = farao.state(db, uid);
    while (st.state.feature) { farao.action(db, uid, { op: 'begin', betIndex: 4, lines: 10 }); st = farao.state(db, uid); }
    const buy = farao.action(db, uid, { op: 'buyBonus', betIndex: 4, lines: 10, mode: 'regular' });
    assert.equal(buy.state.feature.left, 8);
    let n = 0; st = farao.state(db, uid);
    while (st.state.feature && n++ < 500) { farao.action(db, uid, { op: 'begin', betIndex: 0, lines: 1 }); st = farao.state(db, uid); }
    assert.equal(st.state.feature, null);
    const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid);
    const sum = db.prepare('SELECT SUM(amount) s FROM transactions WHERE user_id = ?').get(uid).s;
    assert.equal(u.balance, sum);
    assert.equal(Math.floor(st.state.balanceU / 2520), u.balance);
    const r = await p('/api/games/farao-eterno/state');
    assert.equal(r.body.state.economy.pin.admin, '0000', 'códigos do cofre não chegam ao cliente');
  } finally { server.close(); }
});

test('Reactor Rush e Halloween: saldo do jogo = saldo da conta = livro-razão', async () => {
  const reactor = await import('../server/games/reactor.mjs');
  const halloween = await import('../server/games/halloween.mjs');
  const { server, db, client } = await boot();
  try {
    const p = client();
    const reg = await p('/api/register', { email: 'rh@x.pt', name: 'RH', password: 'segredo123', adult: true });
    const uid = reg.body.user.id;
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    assert.equal((await p('/api/games/reactor-rush/spin', { bet: 7, roundId: 'rr-invalido-01' })).status, 400);
    for (let i = 0; i < 300; i++) reactor.spin(db, uid, { bet: 100, roundId: `rr-teste-${String(i).padStart(4, '0')}` });
    assert.equal((await p('/api/games/halloween/op', { op: 'spin', bet: 3, lines: 2 })).status, 400);
    for (let i = 0; i < 1500; i++) {
      let r = halloween.op(db, uid, { op: 'spin', bet: 20, lines: 30, held: [0, 1] });
      for (let g = 0; g < 20; g++) {
        const s = r.outcome.state;
        if (s.pendingPot) r = halloween.op(db, uid, { op: 'pot', index: 0 });
        else if (s.pendingStrawberry) r = halloween.op(db, uid, { op: 'strawberry', index: 0 });
        else if (s.pendingDice) r = halloween.op(db, uid, { op: 'dice', index: 0 });
        else if (s.pendingWheel) r = halloween.op(db, uid, { op: 'wheel' });
        else break;
      }
    }
    const st = halloween.state(db, uid);
    if (st.state.pendingPot) assert.ok(st.state.pendingPot.choices.every(v => v === 0), 'valores escondidos');
    const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid);
    const sum = db.prepare('SELECT SUM(amount) s FROM transactions WHERE user_id = ?').get(uid).s;
    assert.equal(u.balance, sum);
    assert.equal(st.state.balance, u.balance);
  } finally { server.close(); }
});

test('Raspadinha: emissão no servidor, fundo de 60% e livro-razão', async () => {
  const rasp = await import('../server/games/raspadinha.mjs');
  const { server, db, client } = await boot();
  try {
    const p = client();
    const reg = await p('/api/register', { email: 'rp@x.pt', name: 'Rp', password: 'segredo123', adult: true });
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    assert.equal((await p('/api/games/raspadinha-100x/buy', { bet: 300 })).status, 400);
    let paid = 0;
    for (let i = 0; i < 400; i++) { const r = rasp.buy(db, reg.body.user.id, { bet: 100 }); paid += r.ticket.prize; }
    assert.ok(paid <= 400 * 60, 'nunca paga mais do que o fundo (60%)');
    const st = await p('/api/games/raspadinha-100x/state');
    assert.ok(st.body.tickets['100'].uid);
    const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(reg.body.user.id);
    assert.equal(u.balance, 100000 - 40000 + paid);
  } finally { server.close(); }
});

test('Templo do Trovão e Pantanal: saldo = livro-razão', async () => {
  const templo = await import('../server/games/templo.mjs');
  const pantanal = await import('../server/games/pantanal.mjs');
  const { server, db, client } = await boot();
  try {
    const p = client();
    const reg = await p('/api/register', { email: 'tp@x.pt', name: 'TP', password: 'segredo123', adult: true });
    const uid = reg.body.user.id;
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    for (let i = 0; i < 300; i++) templo.spin(db, uid, { betIndex: 2 });
    for (let i = 0; i < 300; i++) { const r = pantanal.spin(db, uid, { betIndex: 1 }); if (r.win > 0 && i % 7 === 0) pantanal.double(db, uid); }
    assert.equal((await p('/api/games/pantanal/spin', { betIndex: 9 })).status, 400);
    const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid);
    const sum = db.prepare('SELECT SUM(amount) s FROM transactions WHERE user_id = ?').get(uid).s;
    assert.equal(u.balance, sum);
  } finally { server.close(); }
});

test('Jardim Mágico: banco do jogo no servidor, cofre partilhado, livro-razão', async () => {
  const jardim = await import('../server/games/jardim.mjs');
  const { server, db, client } = await boot();
  try {
    const p = client();
    const reg = await p('/api/register', { email: 'jm@x.pt', name: 'JM', password: 'segredo123', adult: true });
    const uid = reg.body.user.id;
    await p('/api/deposit', { amount: 100000, method: 'mbway' });
    assert.equal((await p('/api/games/jardim-magico/op', { op: 'spin', stake: 0.33 })).status, 400);
    jardim.op(db, uid, { op: 'buyFree', stake: 1 });
    for (let i = 0; i < 400; i++) {
      let r = jardim.op(db, uid, { op: 'spin', stake: 0.6 });
      for (let g = 0; r.bank.mode === 'hold' && g < 300; g++) r = jardim.op(db, uid, { op: 'holdTurn' });
    }
    const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid);
    const sum = db.prepare('SELECT SUM(amount) s FROM transactions WHERE user_id = ?').get(uid).s;
    assert.equal(u.balance, sum);
    assert.equal(Math.round(jardim.state(db, uid).bank.balance * 100), u.balance);
  } finally { server.close(); }
});
