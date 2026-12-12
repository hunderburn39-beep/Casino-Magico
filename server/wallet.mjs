// Carteira: depósitos, levantamentos, apostas e prémios.
// Créditos fictícios — nenhum pagamento real é processado.
import { tx } from './db.mjs';
import { onBet } from './social.mjs';

export const LIMITS = {
  minDeposit: 500,          // 5,00
  maxDeposit: 100000,       // 1000,00 por depósito
  siteDailyDeposit: 200000, // 2000,00 por dia (teto do site)
  minWithdrawal: 1000,      // 10,00
};
export const DEPOSIT_METHODS = ['mbway', 'multibanco', 'cartao'];
export const WITHDRAW_METHODS = ['transferencia', 'mbway'];

export class WalletError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const cents = v => {
  if (!Number.isSafeInteger(v) || v <= 0) throw new WalletError('amount', 'Montante inválido.');
  return v;
};

function user(db, id) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) throw new WalletError('user', 'Conta não encontrada.');
  return u;
}

export function isExcluded(u) {
  return u.excluded_until && new Date(u.excluded_until) > new Date();
}

// Sessão de jogo (RGS) em curso: cada movimento feito dentro de withContext
// fica marcado com a sessão no livro-razão. Os jogos correm de forma síncrona,
// por isso o contexto nunca se mistura entre pedidos.
let context = null;
export function withContext(ctx, fn) {
  const prev = context;
  context = ctx;
  try { return fn(); } finally { context = prev; }
}

export function move(db, userId, kind, amount, ref = null, note = null) {
  const u = user(db, userId);
  const after = u.balance + amount;
  if (after < 0) throw new WalletError('funds', 'Saldo insuficiente.');
  db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(after, userId);
  db.prepare('INSERT INTO transactions (user_id, kind, amount, balance_after, ref, note, session_id) VALUES (?,?,?,?,?,?,?)')
    .run(userId, kind, amount, after, ref, note, context?.userId === userId ? context.sessionId : null);
  // Lobby social: XP, missões e Jackpot Mágico (não mexe no saldo).
  if (kind === 'bet' && amount < 0) onBet(db, userId, -amount, /^R\d+$/.test(ref || '') ? note : ref);
  return after;
}

export function depositedToday(db, userId) {
  return db.prepare(`SELECT COALESCE(SUM(amount),0) AS s FROM transactions
    WHERE user_id = ? AND kind = 'deposit' AND created_at >= datetime('now','-1 day')`).get(userId).s;
}

export function deposit(db, userId, amount, method) {
  cents(amount);
  if (!DEPOSIT_METHODS.includes(method)) throw new WalletError('method', 'Método inválido.');
  if (amount < LIMITS.minDeposit || amount > LIMITS.maxDeposit)
    throw new WalletError('range', `Depósito entre ${LIMITS.minDeposit / 100} e ${LIMITS.maxDeposit / 100} créditos.`);
  return tx(db, () => {
    const u = user(db, userId);
    if (isExcluded(u)) throw new WalletError('excluded', 'Conta em autoexclusão.');
    const used = depositedToday(db, userId);
    const cap = Math.min(LIMITS.siteDailyDeposit, u.daily_deposit_limit ?? Infinity);
    if (used + amount > cap)
      throw new WalletError('limit', `Limite de depósito de 24 h atingido (restam ${((cap - used) / 100).toFixed(2)}).`);
    return move(db, userId, 'deposit', amount, null, `Simulado · ${method}`);
  });
}

export function requestWithdrawal(db, userId, amount, method) {
  cents(amount);
  if (!WITHDRAW_METHODS.includes(method)) throw new WalletError('method', 'Método inválido.');
  if (amount < LIMITS.minWithdrawal) throw new WalletError('range', `Levantamento mínimo: ${LIMITS.minWithdrawal / 100} créditos.`);
  return tx(db, () => {
    const r = db.prepare('INSERT INTO withdrawals (user_id, amount, method) VALUES (?,?,?)').run(userId, amount, method);
    const id = Number(r.lastInsertRowid);
    // O montante sai logo do saldo (fica reservado) até ser aprovado ou recusado.
    const balance = move(db, userId, 'withdrawal', -amount, `W${id}`, `Pedido · ${method}`);
    return { id, balance };
  });
}

export function cancelWithdrawal(db, userId, id) {
  return decide(db, id, 'cancelled', userId);
}

export function decideWithdrawal(db, id, approve) {
  return decide(db, id, approve ? 'approved' : 'rejected');
}

function decide(db, id, status, ownerId = null) {
  return tx(db, () => {
    const w = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(id);
    if (!w || (ownerId !== null && w.user_id !== ownerId)) throw new WalletError('notfound', 'Pedido não encontrado.');
    if (w.status !== 'pending') throw new WalletError('state', 'Este pedido já foi tratado.');
    db.prepare("UPDATE withdrawals SET status = ?, decided_at = datetime('now') WHERE id = ?").run(status, id);
    if (status !== 'approved') move(db, w.user_id, 'withdrawal_refund', w.amount, `W${id}`, status === 'cancelled' ? 'Cancelado pelo cliente' : 'Recusado');
    return status;
  });
}

// Uma ronda: debita a aposta e credita o prémio numa só transação.
// client_round_id torna o pedido idempotente (repetir não cobra duas vezes).
export function playRound(db, userId, game, clientRoundId, bet, resolve) {
  cents(bet);
  if (typeof clientRoundId !== 'string' || !/^[\w-]{8,64}$/.test(clientRoundId))
    throw new WalletError('round', 'Identificador de ronda inválido.');
  return tx(db, () => {
    const prev = db.prepare('SELECT * FROM rounds WHERE user_id = ? AND client_round_id = ?').get(userId, clientRoundId);
    if (prev) return { ...JSON.parse(prev.result), bet: prev.bet, win: prev.win, balance: user(db, userId).balance, replay: true };
    const u = user(db, userId);
    if (isExcluded(u)) throw new WalletError('excluded', 'Conta em autoexclusão.');
    if (u.balance < bet) throw new WalletError('funds', 'Saldo insuficiente.');
    const r = db.prepare('INSERT INTO rounds (user_id, game, client_round_id, bet, win, result) VALUES (?,?,?,?,0,?)')
      .run(userId, game, clientRoundId, bet, '{}');
    const roundId = Number(r.lastInsertRowid);
    move(db, userId, 'bet', -bet, `R${roundId}`, game);
    const result = resolve(bet);
    let balance = user(db, userId).balance;
    if (result.win > 0) balance = move(db, userId, 'win', result.win, `R${roundId}`, game);
    const { win, store, ...rest } = result;
    db.prepare('UPDATE rounds SET win = ?, result = ? WHERE id = ?').run(win, JSON.stringify(store ?? rest), roundId);
    return { ...rest, bet, win, balance, roundId };
  });
}

export function history(db, userId, limit = 50) {
  return db.prepare('SELECT id, kind, amount, balance_after, ref, note, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT ?')
    .all(userId, limit);
}

export function setLimits(db, userId, { dailyDepositLimit, excludeDays }) {
  return tx(db, () => {
    if (dailyDepositLimit !== undefined) {
      if (dailyDepositLimit !== null && (!Number.isSafeInteger(dailyDepositLimit) || dailyDepositLimit < LIMITS.minDeposit))
        throw new WalletError('limit', 'Limite inválido.');
      db.prepare('UPDATE users SET daily_deposit_limit = ? WHERE id = ?').run(dailyDepositLimit, userId);
    }
    if (excludeDays !== undefined) {
      if (![1, 7, 30, 180].includes(excludeDays)) throw new WalletError('exclude', 'Período inválido.');
      const u = user(db, userId);
      let until = new Date(Date.now() + excludeDays * 864e5).toISOString();
      // Uma pausa ativa nunca pode ser encurtada.
      if (isExcluded(u) && u.excluded_until > until) until = u.excluded_until;
      db.prepare('UPDATE users SET excluded_until = ? WHERE id = ?').run(until, userId);
    }
  });
}
