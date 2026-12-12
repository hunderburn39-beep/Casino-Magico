import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/server.mjs';

const SECRET = 'segredo-da-carteira-123';

async function boot(opts = {}) {
  const { server, db } = createApp({ dbFile: ':memory:', walletSecret: SECRET, ...opts });
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const raw = (path, init = {}) => fetch(base + path, { redirect: 'manual', ...init });
  const client = () => {
    let cookie = '';
    const call = async (path, data, headers = { 'X-Casino': '1' }) => {
      const r = await raw(path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: data ? JSON.stringify(data) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
    };
    call.open = async game => raw(`/rgs/open?game=${game}`, { headers: { Cookie: cookie } });
    return call;
  };
  // Pedido "de dentro do jogo": só com o token, sem cookie do casino.
  const game = (token) => async (path, data, extra = {}) => {
    const r = await raw(path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-RGS-Token': token, ...extra }, body: data ? JSON.stringify(data) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const wallet = (op, data, secret = SECRET) => raw(`/api/rgs/wallet/${op}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` }, body: JSON.stringify(data) })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
  return { server, db, client, game, raw, wallet, close: () => server.close() };
}

async function player(t, email = 'rui@x.pt') {
  const p = t.client();
  await p('/api/register', { email, name: 'Rui', password: 'segredo123', adult: true });
  await p('/api/deposit', { amount: 5000, method: 'mbway' });
  return p;
}

test('lançamento: /rgs/open cria sessão e redireciona para o jogo com token', async () => {
  const t = await boot();
  try {
    // Sem sessão no casino: não abre.
    assert.equal((await t.raw('/rgs/open?game=coral-dourado')).status, 403);
    const p = await player(t);
    const r = await p.open('coral-dourado');
    assert.equal(r.status, 302);
    const loc = r.headers.get('location');
    assert.match(loc, /^\/games\/coral-dourado\/\?t=[\w-]{40,}$/);
    assert.equal((await p.open('nao-existe')).status, 403);

    // A página do jogo recebe o cliente RGS.
    const html = await (await t.raw('/games/coral-dourado/index.html')).text();
    assert.match(html, /<head[^>]*><script src="\/js\/rgs-client\.js"><\/script>/i);
    assert.equal((await t.raw('/js/rgs-client.js')).status, 200);

    // Info da sessão a partir do token.
    const token = new URL(loc, 'http://x').searchParams.get('t');
    const info = await t.game(token)('/api/rgs/session');
    assert.equal(info.status, 200);
    assert.equal(info.body.game, 'coral-dourado');
    assert.equal(info.body.balance, 5000);
  } finally { t.close(); }
});

test('giro só com token; token preso ao jogo; terminar sessão e logout fecham o token', async () => {
  const t = await boot();
  try {
    const p = await player(t);
    const { body: L } = await p('/api/rgs/launch', { game: 'coral-dourado' });
    const g = t.game(L.token);

    const s = await g('/api/games/coral-dourado/spin', { bet: 100, roundId: 'rgs-ronda-0001' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.balance, 5000 - 100 + s.body.win);

    // O livro-razão marca os movimentos com a sessão de jogo.
    const rows = t.db.prepare("SELECT session_id FROM transactions WHERE kind IN ('bet','win')").all();
    assert.ok(rows.length >= 1 && rows.every(r => r.session_id === L.sessionId));

    // Histórico e detalhe da ronda.
    const h = await p('/api/rgs/history?game=coral-dourado');
    assert.equal(h.body.history.at(-1).kind, 'bet');
    assert.equal(h.body.history.at(-1).game, 'coral-dourado');
    const rd = await p(`/api/rgs/rounds/${h.body.history.at(-1).roundId}`);
    assert.equal(rd.body.bet, 100);
    assert.equal(rd.body.result.grid.length > 0, true);

    // O token do Coral não serve para outro jogo.
    assert.equal((await g('/api/games/reactor-rush/spin', { bet: 100, roundId: 'rgs-ronda-0002' })).status, 401);
    // Token inventado.
    assert.equal((await t.game('x'.repeat(43))('/api/games/coral-dourado/spin', { bet: 100, roundId: 'rgs-ronda-0003' })).status, 401);

    // Abrir de novo fecha a sessão anterior.
    const { body: L2 } = await p('/api/rgs/launch', { game: 'coral-dourado' });
    assert.equal((await g('/api/rgs/session')).status, 401);
    const g2 = t.game(L2.token);
    assert.equal((await g2('/api/rgs/session')).status, 200);

    // Terminar a sessão.
    assert.equal((await g2('/api/rgs/end', {})).status, 200);
    assert.equal((await g2('/api/rgs/session')).status, 401);

    // Logout fecha todas as sessões de jogo.
    const { body: L3 } = await p('/api/rgs/launch', { game: 'pantanal' });
    await p('/api/logout', {});
    assert.equal((await t.game(L3.token)('/api/games/pantanal/state')).status, 401);
  } finally { t.close(); }
});

test('jogos com estado funcionam com token (Pantanal, Faraó)', async () => {
  const t = await boot();
  try {
    const p = await player(t);
    for (const id of ['pantanal', 'farao-eterno', 'halloween', 'jardim-magico', 'templo-do-trovao', 'raspadinha-100x']) {
      const { body: L } = await p('/api/rgs/launch', { game: id });
      const r = await t.game(L.token)(`/api/games/${id}/state`);
      assert.equal(r.status, 200, `${id}: ${JSON.stringify(r.body)}`);
    }
  } finally { t.close(); }
});

test('sessão expirada é recusada', async () => {
  const t = await boot();
  try {
    const p = await player(t);
    const { body: L } = await p('/api/rgs/launch', { game: 'coral-dourado' });
    t.db.prepare('UPDATE game_sessions SET expires_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), L.sessionId);
    assert.equal((await t.game(L.token)('/api/games/coral-dourado/spin', { bet: 100, roundId: 'rgs-ronda-0009' })).status, 401);
  } finally { t.close(); }
});

test('RGS_REQUIRE_TOKEN: o cookie do casino deixa de chegar para jogar', async () => {
  const t = await boot({ requireGameToken: true });
  try {
    const p = await player(t);
    assert.equal((await p('/api/games/coral-dourado/spin', { bet: 100, roundId: 'rgs-ronda-0010' })).status, 401);
    const { body: L } = await p('/api/rgs/launch', { game: 'coral-dourado' });
    assert.equal((await t.game(L.token)('/api/games/coral-dourado/spin', { bet: 100, roundId: 'rgs-ronda-0010' })).status, 200);
  } finally { t.close(); }
});

test('autoexclusão impede o lançamento', async () => {
  const t = await boot();
  try {
    const p = await player(t);
    await p('/api/limits', { excludeDays: 1 });
    assert.equal((await p('/api/rgs/launch', { game: 'coral-dourado' })).status, 400);
    assert.equal((await p.open('coral-dourado')).status, 403);
  } finally { t.close(); }
});

test('API de carteira: débito, crédito e anulação idempotentes', async () => {
  const t = await boot();
  try {
    const p = await player(t);
    const userId = (await p('/api/me')).body.user.id;
    const w = t.wallet;

    // Sem segredo (ou errado): não existe.
    assert.equal((await w('balance', { userId }, 'errado')).status, 404);
    const off = await boot({ walletSecret: null });
    try { assert.equal((await off.wallet('balance', { userId: 1 })).status, 404); } finally { off.close(); }

    assert.equal((await w('balance', { userId })).body.balance, 5000);
    const base = { userId, game: 'coral-dourado' };

    // Débito e repetição do mesmo pedido.
    const d1 = await w('debit', { ...base, txId: 'deb-0001', roundId: 'ronda-0001', amount: 300 });
    assert.equal(d1.body.balance, 4700);
    const d1b = await w('debit', { ...base, txId: 'deb-0001', roundId: 'ronda-0001', amount: 300 });
    assert.equal(d1b.body.balance, 4700); assert.equal(d1b.body.duplicate, true);
    assert.equal((await w('debit', { ...base, txId: 'deb-0001', roundId: 'ronda-0001', amount: 999 })).status, 400, 'mesmo tx_id, outros dados');
    assert.equal((await w('debit', { ...base, txId: 'deb-0002', roundId: 'ronda-0002', amount: 999999 })).status, 400, 'saldo insuficiente');
    assert.equal((await w('debit', { ...base, game: 'gates-of-olympus', txId: 'deb-0003', roundId: 'ronda-0003', amount: 1 })).status, 400, 'jogo desconhecido');

    // Crédito: só com débito; repetível.
    assert.equal((await w('credit', { ...base, txId: 'cre-0009', roundId: 'ronda-0009', amount: 100 })).status, 400);
    const c1 = await w('credit', { ...base, txId: 'cre-0001', roundId: 'ronda-0001', amount: 750 });
    assert.equal(c1.body.balance, 5450);
    assert.equal((await w('credit', { ...base, txId: 'cre-0001', roundId: 'ronda-0001', amount: 750 })).body.balance, 5450);
    // Ronda paga não se anula.
    assert.equal((await w('rollback', { userId, txId: 'rb-0001', refTxId: 'deb-0001' })).status, 400);

    // Anulação de um débito sem crédito devolve a aposta (uma só vez).
    await w('debit', { ...base, txId: 'deb-0004', roundId: 'ronda-0004', amount: 200 });
    const rb = await w('rollback', { userId, txId: 'rb-0002', refTxId: 'deb-0004' });
    assert.equal(rb.body.balance, 5450); assert.equal(rb.body.refunded, 200);
    assert.equal((await w('rollback', { userId, txId: 'rb-0002', refTxId: 'deb-0004' })).body.duplicate, true);
    assert.equal((await w('rollback', { userId, txId: 'rb-0003', refTxId: 'deb-0004' })).status, 400, 'já anulado');
    assert.equal((await w('credit', { ...base, txId: 'cre-0004', roundId: 'ronda-0004', amount: 100 })).status, 400, 'ronda anulada não se paga');

    // Anulação que chega antes do débito: o débito depois é recusado.
    assert.equal((await w('rollback', { userId, txId: 'rb-0005', refTxId: 'deb-0005' })).body.refunded, 0);
    assert.equal((await w('debit', { ...base, txId: 'deb-0005', roundId: 'ronda-0005', amount: 100 })).status, 400);

    // Saldo final bate com o livro-razão.
    const sum = t.db.prepare('SELECT SUM(amount) s FROM transactions WHERE user_id = ?').get(userId).s;
    assert.equal(sum, 5450);
    assert.equal((await w('balance', { userId })).body.balance, 5450);
  } finally { t.close(); }
});

test('admin do site: pôr um jogo em manutenção bloqueia lançamento e giros', async () => {
  const t = await boot({ adminEmail: 'admin@x.pt' });
  try {
    const admin = await player(t, 'admin@x.pt');
    const p = await player(t, 'ana@x.pt');
    const { body: L } = await p('/api/rgs/launch', { game: 'coral-dourado' });

    // Só o administrador pode mudar.
    assert.equal((await p('/api/admin/games/coral-dourado/settings', { enabled: false })).status, 403);
    assert.equal((await admin('/api/admin/games/coral-dourado/settings', { enabled: 'nao' })).status, 400);
    assert.equal((await admin('/api/admin/games/nao-existe/settings', { enabled: false })).status, 400);
    assert.equal((await admin('/api/admin/games/coral-dourado/settings', { enabled: false })).status, 200);

    const ov = (await admin('/api/admin/overview')).body;
    assert.equal(ov.gameStates.find(g => g.id === 'coral-dourado').enabled, false);
    assert.equal(ov.gameStates.find(g => g.id === 'pantanal').enabled, true);
    assert.equal((await p('/api/games')).body.games.find(g => g.id === 'coral-dourado').enabled, false);

    // A sessão aberta foi fechada e não se abre outra.
    assert.equal((await t.game(L.token)('/api/games/coral-dourado/spin', { bet: 100, roundId: 'manut-0001' })).status, 401);
    const r = await p('/api/rgs/launch', { game: 'coral-dourado' });
    assert.equal(r.status, 400); assert.equal(r.body.code, 'maintenance');
    assert.equal((await p.open('coral-dourado')).status, 403);
    assert.equal((await p('/api/games/coral-dourado/spin', { bet: 100, roundId: 'manut-0002' })).status, 400);
    // Os outros jogos continuam.
    assert.equal((await p('/api/rgs/launch', { game: 'pantanal' })).status, 200);

    // Reativar.
    await admin('/api/admin/games/coral-dourado/settings', { enabled: true });
    const { body: L2 } = await p('/api/rgs/launch', { game: 'coral-dourado' });
    assert.equal((await t.game(L2.token)('/api/games/coral-dourado/spin', { bet: 100, roundId: 'manut-0003' })).status, 200);
    assert.equal(ov.gameStates.find(g => g.id === 'coral-dourado').activeSessions, 0);
  } finally { t.close(); }
});

test('CASINO_ADMIN_EMAIL promove uma conta que já existia', async () => {
  const { createApp: make } = await import('../server/server.mjs');
  const { mkdtempSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const file = join(mkdtempSync(join(tmpdir(), 'casino-')), 'c.db');
  const a = make({ dbFile: file });
  a.db.prepare("INSERT INTO users (email, name, pass_hash) VALUES ('Dono@Gmail.com', 'Dono', 'x')").run();
  assert.equal(a.db.prepare('SELECT is_admin FROM users').get().is_admin, 0);
  a.db.close?.();
  const b = make({ dbFile: file, adminEmail: 'dono@gmail.com' });
  assert.equal(b.db.prepare('SELECT is_admin FROM users').get().is_admin, 1);
});
