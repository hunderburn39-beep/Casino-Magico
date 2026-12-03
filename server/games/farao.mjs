// Faraó Eterno no servidor: o mesmo motor, sessão e cofre do jogo original
// (Jardim-Magico/Farao-Eterno/js), agora executados aqui.
// O cofre de prémios é partilhado por todos os jogadores do casino.
import { createRequire } from 'node:module';
import { runGame, clone } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';

const require = createRequire(import.meta.url);
export const E = require('./farao/engine.cjs');
export const S = require('./farao/session.cjs');
export const ECO = require('./farao/economy.cjs'); // instala o cofre por cima de S
export const id = 'farao-eterno';
const UPC = S.UNIT / 100; // 2520 unidades internas = 1 cêntimo

const shared = {
  load(db, s) {
    const row = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id);
    s.economy = row ? JSON.parse(row.data) : ECO.freshEco();
  },
  save(db, s) {
    db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data')
      .run(id, JSON.stringify(s.economy));
  },
  strip(stored) { delete stored.economy; },
};

// O cliente recebe o estado para animar, sem os códigos do cofre.
function forClient(s) {
  const c = clone(s);
  if (c.economy) c.economy.pin = { admin: '0000', deposit: '0000', withdraw: '0000' };
  return c;
}

function applyBet(s, b = {}) {
  if (s.feature) return; // aposta fixa durante as Free Spins
  if (!Number.isInteger(b.betIndex) || b.betIndex < 0 || b.betIndex >= S.BETS.length) throw new WalletError('bet', 'Aposta inválida.');
  if (!Number.isInteger(b.lines) || b.lines < 1 || b.lines > 10) throw new WalletError('bet', 'Linhas inválidas.');
  const m = b.betMultiplier ?? 1;
  if (!Number.isInteger(m) || m < 1 || m > 5) throw new WalletError('bet', 'Multiplicador inválido.');
  s.betIndex = b.betIndex; s.lines = b.lines; s.betMultiplier = m;
  if (S.stake(s) > 10) throw new WalletError('bet', 'Aposta máxima de 10 por jogada.');
}

// Com o cofre quase vazio, uma Free Spin pode não ter nenhuma grelha pagável
// (o símbolo expansivo paga mesmo numa grelha "vazia"). Para o bónus nunca
// ficar preso, a casa reforça o cofre o mínimo necessário (fica registado).
function beginWithBonusCover(s) {
  for (let i = 0; ; i++) {
    try { return S.begin(s); }
    catch (e) {
      if (!s.feature || i >= 40 || !/Fundo de prémios insuficiente/.test(e.message)) throw e;
      const topUp = S.units(S.stake(s)) * 25;
      s.economy.prizeU += topUp; s.economy.totals.prizeAddedU += topUp;
      s.economy.log.unshift({ at: new Date().toISOString(), kind: 'fund-add', amountU: topUp, detail: 'Reforço automático para terminar Free Spins' });
      s.economy.log = s.economy.log.slice(0, 150);
    }
  }
}

const fail = e => { throw e instanceof WalletError ? e : new WalletError('game', e.message || 'Jogada recusada.'); };

const opts = (play = true) => ({ game: id, upc: UPC, fresh: () => S.fresh(), restore: raw => S.restore(raw), shared, play });

export function state(db, userId) {
  return runGame(db, userId, opts(false), s => {
    // Nunca deixar uma jogada a meio (não deve acontecer: begin liquida logo).
    if (s.pending) S.settle(s);
    if (s.payout) S.finishPayout(s);
    return { state: forClient(s) };
  });
}

export function action(db, userId, b = {}) {
  return runGame(db, userId, opts(true), (s, mark) => {
    try {
      if (s.pending) S.settle(s);
      if (s.payout) S.finishPayout(s);
      mark('Faraó · liquidação');
      if (s.feature) {
        s.feature.purchaseRevealPending = false;
        if (b.introSeen) s.feature.introSeen = true;
      }
      if (b.op === 'begin') {
        applyBet(s, b);
        const begun = beginWithBonusCover(s);
        mark(begun.pending.free ? 'Faraó · free spin' : 'Faraó · aposta');
        const snapshot = forClient(s);          // estado com a jogada pendente, para animar
        S.settle(s); S.finishPayout(s);          // o prémio é creditado já, no servidor
        mark('Faraó · prémio');
        return { state: snapshot, result: begun.result };
      }
      if (b.op === 'buyBonus') {
        applyBet(s, b);
        const purchase = S.buyBonus(s, undefined, undefined, b.mode === 'super' ? 'super' : 'regular');
        mark('Faraó · compra de bónus');
        return { state: forClient(s), purchase };
      }
      if (b.op === 'gamble') {
        const outcome = S.gamble(s, String(b.guess));
        mark('Faraó · arriscar');
        return { state: forClient(s), outcome };
      }
      throw new WalletError('op', 'Operação desconhecida.');
    } catch (e) { fail(e); }
  });
}

// Administração do cofre partilhado.
export function economy(db) {
  const row = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id);
  const e = row ? JSON.parse(row.data) : ECO.freshEco();
  return { level: e.level, prizeU: e.prizeU, prize: Math.floor(e.prizeU / UPC), houseProfit: Math.floor((e.techDueU + e.merchantDueU) / UPC), totals: e.totals };
}

export function adminEconomy(db, { level, fundAdd }) {
  const s = S.fresh();
  shared.load(db, s);
  if (level !== undefined) ECO.setLevel(s, level);
  if (fundAdd !== undefined) ECO.adjustFund(s, fundAdd >= 0 ? 'add' : 'remove', Math.abs(fundAdd) / 100);
  shared.save(db, s);
  return economy(db);
}
