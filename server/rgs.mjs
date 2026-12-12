// RGS Mágico — servidor de jogos remoto (Remote Game Server).
//
// Funciona como os servidores dos fornecedores:
//  1. Lançamento: o casino pede uma sessão para um jogo e recebe um link com
//     um token temporário (como o mgckey da Pragmatic). O jogo abre num iframe.
//  2. Cada pedido do jogo leva o token (cabeçalho X-RGS-Token). O token só
//     serve para esse jogo, expira por inatividade e acaba ao terminar sessão.
//  3. API de carteira: débito, crédito e anulação idempotentes por tx_id,
//     para quando o RGS e o casino estão separados (ou para outros operadores).
//  4. Histórico: cada movimento de jogo fica no livro-razão com a sessão.
// Créditos fictícios — nenhum pagamento real é processado.
import { randomBytes, createHash } from 'node:crypto';
import { tx } from './db.mjs';
import { move, isExcluded, WalletError } from './wallet.mjs';
import { GAMES } from './games/catalog.mjs';

export const SESSION = {
  idleMinutes: 120,   // expira após 2 h sem pedidos
  maxHours: 12,       // nunca dura mais de 12 h desde o lançamento
};

const sha = s => createHash('sha256').update(s).digest('hex');
const iso = ms => new Date(ms).toISOString();
const authError = msg => new WalletError('auth', msg);

export function findGame(gameId) {
  const g = GAMES.find(x => x.id === gameId);
  if (!g || g.mode !== 'wallet') throw new WalletError('game', 'Jogo desconhecido.');
  return g;
}

// ---------- Gestão dos jogos (painel do site) ----------

export function isEnabled(db, gameId) {
  const r = db.prepare('SELECT enabled FROM game_settings WHERE game = ?').get(gameId);
  return !r || r.enabled === 1;
}
export function assertEnabled(db, gameId) {
  if (!isEnabled(db, gameId)) throw new WalletError('maintenance', 'Este jogo está em manutenção. Volta mais tarde.');
}
export function setEnabled(db, gameId, enabled) {
  const g = findGame(gameId);
  if (typeof enabled !== 'boolean') throw new WalletError('input', 'Indica se o jogo fica ativo.');
  return tx(db, () => {
    db.prepare(`INSERT INTO game_settings (game, enabled, updated_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(game) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`).run(g.id, enabled ? 1 : 0);
    // Desligar um jogo fecha as sessões abertas: os jogadores deixam de poder girar.
    if (!enabled) db.prepare('UPDATE game_sessions SET ended_at = ? WHERE game = ? AND ended_at IS NULL').run(iso(Date.now()), g.id);
    return { game: g.id, enabled };
  });
}
// Estado de cada jogo para o painel: ativo, sessões abertas agora.
export function gameStates(db) {
  const now = iso(Date.now());
  const active = Object.fromEntries(db.prepare('SELECT game, COUNT(*) n FROM game_sessions WHERE ended_at IS NULL AND expires_at > ? GROUP BY game').all(now).map(r => [r.game, r.n]));
  return GAMES.filter(g => g.mode === 'wallet').map(g => ({ id: g.id, name: g.name, enabled: isEnabled(db, g.id), activeSessions: active[g.id] || 0 }));
}

// ---------- Sessões de jogo ----------

export function launch(db, userId, gameId) {
  const g = findGame(gameId);
  assertEnabled(db, g.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u) throw new WalletError('user', 'Conta não encontrada.');
  if (isExcluded(u)) throw new WalletError('excluded', 'Conta em autoexclusão.');
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  const expiresAt = iso(now + SESSION.idleMinutes * 60e3);
  const r = tx(db, () => {
    db.prepare('DELETE FROM game_sessions WHERE created_at < ?').run(iso(now - 30 * 864e5)); // limpeza
    // Uma sessão ativa por jogador e jogo: abrir de novo fecha a anterior.
    db.prepare("UPDATE game_sessions SET ended_at = ? WHERE user_id = ? AND game = ? AND ended_at IS NULL").run(iso(now), userId, g.id);
    return db.prepare('INSERT INTO game_sessions (token_hash, user_id, game, created_at, expires_at) VALUES (?,?,?,?,?)')
      .run(sha(token), userId, g.id, iso(now), expiresAt);
  });
  const sep = g.url.includes('?') ? '&' : '?';
  return { sessionId: Number(r.lastInsertRowid), token, game: g.id, url: `${g.url}${sep}t=${token}`, expiresAt };
}

// Valida o token; renova o prazo de inatividade. gameId (opcional) tem de bater certo.
export function resolve(db, token, gameId = null) {
  if (typeof token !== 'string' || !/^[\w-]{20,100}$/.test(token)) throw authError('Sessão de jogo inválida. Abre o jogo outra vez a partir do casino.');
  const now = Date.now();
  const s = db.prepare('SELECT * FROM game_sessions WHERE token_hash = ?').get(sha(token));
  if (!s || s.ended_at || s.expires_at <= iso(now)) throw authError('A sessão de jogo terminou. Abre o jogo outra vez a partir do casino.');
  if (gameId && s.game !== gameId) throw authError('Esta sessão é de outro jogo.');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  if (!user) throw authError('Conta não encontrada.');
  const cap = Date.parse(s.created_at) + SESSION.maxHours * 3600e3;
  const expiresAt = iso(Math.min(cap, now + SESSION.idleMinutes * 60e3));
  db.prepare('UPDATE game_sessions SET last_used = ?, expires_at = ? WHERE id = ?').run(iso(now), expiresAt, s.id);
  return { user, session: { ...s, expires_at: expiresAt } };
}

export function end(db, token) {
  if (typeof token === 'string') db.prepare('UPDATE game_sessions SET ended_at = ? WHERE token_hash = ? AND ended_at IS NULL').run(iso(Date.now()), sha(token));
}

export function endAllForUser(db, userId) {
  db.prepare('UPDATE game_sessions SET ended_at = ? WHERE user_id = ? AND ended_at IS NULL').run(iso(Date.now()), userId);
}

export function sessionInfo(db, { user, session }) {
  return { game: session.game, sessionId: session.id, expiresAt: session.expires_at, player: user.name, balance: user.balance };
}

export function stats(db) {
  const now = iso(Date.now());
  return {
    activeSessions: db.prepare('SELECT COUNT(*) n FROM game_sessions WHERE ended_at IS NULL AND expires_at > ?').get(now).n,
    sessions24h: db.prepare('SELECT COUNT(*) n FROM game_sessions WHERE created_at > ?').get(iso(Date.now() - 864e5)).n,
    walletOps: db.prepare('SELECT op, COUNT(*) n, COALESCE(SUM(amount),0) amount FROM wallet_ops GROUP BY op').all(),
  };
}

// ---------- Histórico ----------

const GAME_OF = "CASE WHEN ref GLOB 'R[0-9]*' THEN note ELSE ref END";

export function history(db, userId, { game = null, limit = 50 } = {}) {
  limit = Math.max(1, Math.min(200, Number(limit) || 50));
  const rows = db.prepare(`SELECT id, kind, amount, balance_after, ref, note, session_id, created_at, ${GAME_OF} AS game
    FROM transactions WHERE user_id = ? AND kind IN ('bet','win') ${game ? `AND ${GAME_OF} = ?` : ''}
    ORDER BY id DESC LIMIT ?`).all(...(game ? [userId, game, limit] : [userId, limit]));
  return rows.map(r => ({ ...r, roundId: /^R\d+$/.test(r.ref || '') ? Number(r.ref.slice(1)) : null }));
}

export function round(db, userId, roundId) {
  const r = db.prepare('SELECT id, game, client_round_id, bet, win, result, created_at FROM rounds WHERE id = ? AND user_id = ?').get(roundId, userId);
  if (!r) throw new WalletError('notfound', 'Ronda não encontrada.');
  return { ...r, result: JSON.parse(r.result) };
}

// ---------- API de carteira (seamless wallet) ----------
// Cada operação tem um tx_id único: repetir o mesmo pedido devolve a mesma
// resposta sem mexer no saldo outra vez.

const TX_ID = /^[\w.:-]{6,80}$/;
function amountOf(v, allowZero = false) {
  if (!Number.isSafeInteger(v) || v < (allowZero ? 0 : 1)) throw new WalletError('amount', 'Montante inválido.');
  return v;
}
function checkIds({ txId, userId, roundId }) {
  if (typeof txId !== 'string' || !TX_ID.test(txId)) throw new WalletError('tx', 'tx_id inválido.');
  if (!Number.isSafeInteger(userId)) throw new WalletError('user', 'Conta não encontrada.');
  if (roundId !== undefined && (typeof roundId !== 'string' || !TX_ID.test(roundId))) throw new WalletError('round', 'round_id inválido.');
}
const balanceOf = (db, userId) => {
  const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(userId);
  if (!u) throw new WalletError('user', 'Conta não encontrada.');
  return u.balance;
};
// Devolve a resposta guardada se o tx_id já existir (e confirma que é o mesmo pedido).
function replay(db, txId, expect) {
  const prev = db.prepare('SELECT * FROM wallet_ops WHERE tx_id = ?').get(txId);
  if (!prev) return null;
  for (const [k, v] of Object.entries(expect)) if (v !== undefined && prev[k] !== v)
    throw new WalletError('conflict', 'tx_id já usado com outros dados.');
  return { txId, balance: balanceOf(db, prev.user_id), duplicate: true };
}

export function walletBalance(db, { userId }) {
  return { balance: balanceOf(db, userId) };
}

export function debit(db, { txId, userId, amount, roundId, game }) {
  checkIds({ txId, userId, roundId }); amountOf(amount);
  const g = findGame(game);
  return tx(db, () => {
    const dup = replay(db, txId, { op: 'debit', user_id: userId, amount, round_id: roundId });
    if (dup) return dup;
    if (db.prepare("SELECT 1 FROM wallet_ops WHERE op = 'rollback' AND ref_tx_id = ?").get(txId))
      throw new WalletError('rolledback', 'Este débito já foi anulado.');
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!u) throw new WalletError('user', 'Conta não encontrada.');
    if (isExcluded(u)) throw new WalletError('excluded', 'Conta em autoexclusão.');
    const balance = move(db, userId, 'bet', -amount, g.id, `RGS débito ${txId}`);
    db.prepare("INSERT INTO wallet_ops (tx_id, user_id, op, amount, round_id, game, balance_after) VALUES (?,?,'debit',?,?,?,?)")
      .run(txId, userId, amount, roundId, g.id, balance);
    return { txId, balance };
  });
}

export function credit(db, { txId, userId, amount, roundId, game }) {
  checkIds({ txId, userId, roundId }); amountOf(amount, true);
  const g = findGame(game);
  return tx(db, () => {
    const dup = replay(db, txId, { op: 'credit', user_id: userId, amount, round_id: roundId });
    if (dup) return dup;
    // Só se paga uma ronda que tenha um débito válido (não anulado).
    const bets = db.prepare(`SELECT d.tx_id FROM wallet_ops d WHERE d.op = 'debit' AND d.user_id = ? AND d.round_id = ?
      AND NOT EXISTS (SELECT 1 FROM wallet_ops r WHERE r.op = 'rollback' AND r.ref_tx_id = d.tx_id)`).all(userId, roundId);
    if (!bets.length) throw new WalletError('round', 'Ronda sem aposta válida.');
    const balance = amount > 0 ? move(db, userId, 'win', amount, g.id, `RGS crédito ${txId}`) : balanceOf(db, userId);
    db.prepare("INSERT INTO wallet_ops (tx_id, user_id, op, amount, round_id, game, balance_after) VALUES (?,?,'credit',?,?,?,?)")
      .run(txId, userId, amount, roundId, g.id, balance);
    return { txId, balance };
  });
}

// Anula um débito (ex.: o jogo falhou antes de mostrar o resultado).
// Se o débito ainda não chegou, fica registada a anulação e ele será recusado.
export function rollback(db, { txId, userId, refTxId }) {
  checkIds({ txId, userId });
  if (typeof refTxId !== 'string' || !TX_ID.test(refTxId)) throw new WalletError('tx', 'tx_id a anular inválido.');
  return tx(db, () => {
    const dup = replay(db, txId, { op: 'rollback', user_id: userId, ref_tx_id: refTxId });
    if (dup) return dup;
    if (db.prepare("SELECT 1 FROM wallet_ops WHERE op = 'rollback' AND ref_tx_id = ?").get(refTxId))
      throw new WalletError('rolledback', 'Este débito já foi anulado.');
    const d = db.prepare("SELECT * FROM wallet_ops WHERE tx_id = ?").get(refTxId);
    if (d && (d.op !== 'debit' || d.user_id !== userId)) throw new WalletError('tx', 'Só se pode anular um débito deste jogador.');
    let amount = 0, balance;
    if (d) {
      if (db.prepare("SELECT 1 FROM wallet_ops WHERE op = 'credit' AND user_id = ? AND round_id = ?").get(userId, d.round_id))
        throw new WalletError('state', 'A ronda já foi paga; não pode ser anulada.');
      amount = d.amount;
      balance = move(db, userId, 'bet', amount, d.game, `RGS anulação ${refTxId}`);
    } else balance = balanceOf(db, userId);
    db.prepare("INSERT INTO wallet_ops (tx_id, user_id, op, amount, round_id, game, ref_tx_id, balance_after) VALUES (?,?,'rollback',?,?,?,?,?)")
      .run(txId, userId, amount, d?.round_id ?? null, d?.game ?? null, refTxId, balance);
    return { txId, balance, refunded: amount };
  });
}
