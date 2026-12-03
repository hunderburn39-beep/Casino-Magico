// Execução de jogos com estado guardado no servidor.
// O saldo do jogo é sempre o saldo da conta: cada operação corre numa
// transação, e cada variação de saldo vira uma linha no livro-razão.
import { tx } from '../db.mjs';
import { move, isExcluded, WalletError } from '../wallet.mjs';

/**
 * @param game     id do jogo
 * @param upc      unidades internas do jogo por cêntimo de saldo
 * @param fresh    () => estado novo
 * @param restore  (raw) => estado validado
 * @param fn       (s, mark, user) => resposta; mark(note) regista no livro-razão a variação desde a última marca
 * @param shared   { load(db), save(db, s) } dados partilhados opcionais (ex.: cofre)
 */
export function runGame(db, userId, { game, upc, fresh, restore, shared, play = true }, fn) {
  return tx(db, () => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new WalletError('user', 'Conta não encontrada.');
    if (play && isExcluded(user)) throw new WalletError('excluded', 'Conta em autoexclusão.');
    const row = db.prepare('SELECT state, frac FROM game_states WHERE user_id = ? AND game = ?').get(userId, game);
    let s;
    try { s = row ? restore(JSON.parse(row.state)) : fresh(); } catch { s = fresh(); }
    const frac = row ? row.frac : 0;
    shared?.load(db, s);
    s.balanceU = user.balance * upc + frac;
    let lastCents = user.balance;
    const mark = (note = game) => {
      if (!Number.isSafeInteger(s.balanceU) || s.balanceU < 0) throw new WalletError('state', 'Estado de jogo inválido.');
      const cents = Math.floor(s.balanceU / upc);
      const delta = cents - lastCents;
      if (delta) move(db, userId, delta < 0 ? 'bet' : 'win', delta, game, note);
      lastCents = cents;
    };
    const out = fn(s, mark, user);
    mark();
    const newFrac = s.balanceU - lastCents * upc;
    shared?.save(db, s);
    const stored = { ...s };
    shared?.strip?.(stored);
    db.prepare(`INSERT INTO game_states (user_id, game, state, frac, updated_at) VALUES (?,?,?,?,datetime('now'))
      ON CONFLICT(user_id, game) DO UPDATE SET state = excluded.state, frac = excluded.frac, updated_at = excluded.updated_at`)
      .run(userId, game, JSON.stringify(stored), newFrac);
    return { ...out, balance: lastCents };
  });
}

export const clone = x => JSON.parse(JSON.stringify(x));
