// Templo do Trovão (Portões do Trovão) no servidor.
// A lógica (PTLogic) e o registo do bónus (PTBonus) são os do jogo original
// (Jardim-Magico/templo-do-trovao/index.html). Aqui corre a jogada completa,
// incluindo cascatas e Free Spins; o cliente recebe as peças pela ordem em que
// as pediria ao gerador e anima-as com o código original.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { runGame } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

export const id = 'templo-do-trovao';
const ctx = { window: {}, module: { exports: {} }, Math, Number, Array, Set, WeakSet, Object, JSON };
ctx.globalThis = ctx; ctx.window = ctx;
runInNewContext(readFileSync(new URL('./templo/ptlogic.js', import.meta.url), 'utf8'), ctx);
runInNewContext(readFileSync(new URL('./templo/ptbonus.js', import.meta.url), 'utf8'), ctx);
export const L = ctx.module.exports.evaluate ? ctx.module.exports : ctx.PTLogic;
export const B = ctx.PTBonus;

const fresh = () => ({ betIndex: 4, freeSpins: 0, bonus: { active: false, total: 0, played: 0, awarded: 0, multiplierTotal: 0 }, bonusBetIndex: null });
const restore = r => ({ ...fresh(), ...r, bonus: B.read(r.bonus, r.freeSpins || 0) });

// Uma jogada (base ou Free Spin), igual a Phaser startSpin + resolveCascades.
export function playOne(st, betIndex, rng = cryptoFloat) {
  const free = st.freeSpins > 0;
  if (!free) st.betIndex = betIndex;
  const bi = free && Number.isInteger(st.bonusBetIndex) ? st.bonusBetIndex : st.betIndex;
  const bet = L.BETS[bi];
  if (free) st.freeSpins--;
  const round = L.beginRound(bet);
  const previousMulti = free ? (st.bonus.multiplierTotal || 0) : 0;
  L.setFreeMode(free);
  const pieces = [];
  const make = () => { const p = L.newPiece(rng); pieces.push({ type: p.type, multiplier: p.multiplier }); return p; };
  let grid = Array.from({ length: L.COLS }, () => Array.from({ length: L.ROWS }, make));
  L.collectMultipliers(round, grid);
  let bonusThisSpin = false, cascade = 0;
  for (;;) {
    const result = L.evaluate(grid, bet);
    const needed = free ? 3 : 4, award = free ? 5 : 15;
    if (result.scatters >= needed && !bonusThisSpin) {
      bonusThisSpin = true;
      const space = free ? Math.max(0, L.MAX_BONUS_SPINS - ((st.bonus.played || 0) + 1 + st.freeSpins)) : L.MAX_BONUS_SPINS;
      const granted = Math.min(award, space);
      if (granted > 0) { st.freeSpins += granted; B.trigger(st.bonus, granted); if (!free) st.bonusBetIndex = bi; }
    }
    if (!result.wins.length || cascade >= L.MAX_CASCADES) break;
    cascade++;
    L.addCascade(round, result);
    grid = L.gravity(grid, result.winning, make).grid;
    L.collectMultipliers(round, grid);
  }
  const settled = L.settleRound(round, previousMulti, free ? st.bonus.total : 0);
  if (free && settled.baseTotal > 0) B.addMultiplier(st.bonus, round.multiplierSum);
  if (free) B.record(st.bonus, settled.total);
  if (free && st.freeSpins === 0 && st.bonus.active) { B.finish(st.bonus); st.bonusBetIndex = null; }
  L.setFreeMode(false);
  return { free, bet, total: settled.total, pieces };
}

const opts = play => ({ game: id, upc: 1, fresh, restore, play });
// Estatísticas do jogo (RTP medido ~94–95% com a matemática original; sem calibração).
const loadGov = db => { const r = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id); return r ? JSON.parse(r.data) : { bets: 0, paid: 0 }; };
const saveGov = (db, g) => db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data').run(id, JSON.stringify(g));

export function state(db, userId) {
  return runGame(db, userId, opts(false), st => ({ state: { betIndex: st.betIndex, freeSpins: st.freeSpins, bonus: st.bonus } }));
}

export function spin(db, userId, { betIndex }) {
  return runGame(db, userId, opts(true), (st, mark) => {
    if (!Number.isInteger(betIndex) || betIndex < 0 || betIndex >= L.BETS.length) throw new WalletError('bet', 'Aposta inválida.');
    const free = st.freeSpins > 0;
    const betCents = Math.round(L.BETS[betIndex] * 100);
    if (!free && st.balanceU < betCents) throw new WalletError('funds', 'Saldo insuficiente.');
    const out = playOne(st, betIndex);
    if (!free) { st.balanceU -= betCents; mark('Templo · aposta'); }
    const winCents = Math.round(out.total * 100);
    st.balanceU += winCents; mark(free ? 'Templo · free spin' : 'Templo · prémio');
    const g = loadGov(db); if (!free) g.bets += betCents; g.paid += winCents; saveGov(db, g);
    return { pieces: out.pieces, total: out.total, free: out.free, state: { betIndex: st.betIndex, freeSpins: st.freeSpins, bonus: st.bonus } };
  });
}
