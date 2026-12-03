// Pantanal no servidor: motor do APK 2.06 reconstruído (Jardim-Magico/Pantanal/apk_engine.js)
// e a sequência de spin() + bónus (index.html / bonus_ui.js) sem interface.
// Os bónus de escolha (morangos, caldeirão, abóboras) são sorteados aqui: a escolha do
// jogador no ecrã revela o resultado seguinte, o que dá exatamente a mesma distribuição.
import { createRequire } from 'node:module';
import { runGame } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

const require = createRequire(import.meta.url);
export const apk = require('./pantanal/apk_engine.cjs');
export const id = 'pantanal';
export const BET_LEVELS = [1, 2, 5, 10, 20, 40];
const LINES = 25;

export const fresh = () => ({ totalSpins: 0, generatorCalls: 0, blocked: 50, jackpots: null, medEnabled: false, maxEnabled: false,
  apjSorteio: 0, apjNumSorteio: 200, apkAccumPercent: 5, accum: { min: 1000, med: 1200, max: 2000 }, board: null, betIndex: 0 });

// Uma jogada completa: tambores, acumulados e todos os bónus que ela desencadear.
export function playOne(st, betIndex, credits, rng = cryptoFloat) {
  const bpl = BET_LEVELS[betIndex];
  const stake = apk.betTotal(bpl, LINES);
  credits -= stake; st.totalSpins++; st.betIndex = betIndex;
  const nextDifficulty = () => { const d = apk.difficulty(credits, st.generatorCalls || 0, st.blocked, rng); st.generatorCalls = d.nextSpins; return d; };
  const d = nextDifficulty();
  const g = apk.generateRound(st.board, d.active, rng, { lines: LINES, betPerLine: bpl, generatorCount: st.generatorCalls, canPay: st.totalSpins >= 239,
    medEnabled: !!st.medEnabled, maxEnabled: !!st.maxEnabled, lastSorteio: st.apjSorteio || 0, numSorteio: st.apjNumSorteio || 200 });
  const board = g.board;
  st.apjSorteio = g.meta.sorteio;
  if (g.meta.medTriggered) st.medEnabled = false;
  if (g.meta.maxTriggered) st.maxEnabled = false;
  let { total, bonus, jackpots } = apk.resultBoard(board, LINES, bpl);
  st.jackpots = st.jackpots || apk.defaultJackpots();
  const jackpotsBefore = { ...st.jackpots };
  if (jackpots.length && bpl >= 2 && st.totalSpins >= 239) {
    for (const type of new Set(jackpots.map(w => w.type))) {
      const award = apk.awardJackpot(st.jackpots, type);
      total += award.amount; st.jackpots[type] = award.reset;
      if (type === 'med') st.medEnabled = false;
      if (type === 'max') st.maxEnabled = false;
    }
  }
  credits += total;
  let lastWin = total;
  st.jackpots = apk.advanceJackpots(st.jackpots, stake, total, st.apkAccumPercent, st.accum);
  st.board = board;
  // Bónus pela ordem de PantanalBonusUI.launch.
  const out = { strawberry: null, cauldron: null, wheel: [], dice: [] };
  const n = k => Math.max(0, Math.min(100, Math.floor(Number(bonus[k]) || 0)));
  if (n('strawberry') > 0) {
    const units = n('strawberry'), pm = nextDifficulty().active;
    const deck = apk.strawberryDeck(rng, { paymentMode: pm, triggerCount: units, existingBonus: 0 });
    const reveal = []; let accum = 0;
    for (const category of deck) { reveal.push(category); if (category === 6) break; accum += apk.strawberryPay(category, bpl, units); }
    out.strawberry = { units, reveal, prize: accum };
    lastWin += accum; credits += accum;
  }
  if (n('cauldron') > 0) {
    const units = n('cauldron');
    const deck = apk.cauldronDeck(rng);
    let category = deck[0];
    const restriction = nextDifficulty().active === false;
    if (restriction && category > 2) { const low = deck.findIndex((v, i) => i !== 0 && v < 3); if (low >= 0) category = deck[low]; }
    let prize, pumpkin = null;
    if (category === 8) { const pd = apk.pumpkinDeck(rng); pumpkin = pd[0]; prize = apk.pumpkinPay(pumpkin, bpl, units); }
    else prize = apk.cauldronPay(category, bpl, units);
    prize = Math.max(0, Math.round(prize));
    out.cauldron = { units, category, pumpkin, prize };
    lastWin += prize; credits += prize;
  }
  for (let i = 0; i < n('wheel'); i++) {
    const roll = apk.wheelRoll(rng, nextDifficulty().active, lastWin);
    const add = Math.max(0, Math.round(lastWin * roll.multiplier - lastWin));
    out.wheel.push(roll); lastWin += add; credits += add;
  }
  for (let i = 0; i < n('dice'); i++) {
    const roll = apk.diceRoll(rng, nextDifficulty().active);
    const add = Math.max(0, Math.round(lastWin * roll.multiplier - lastWin));
    out.dice.push(roll); lastWin += add; credits += add;
  }
  return { stake, board, baseTotal: total, win: lastWin, bonus, bonusOut: out, jackpotsBefore, credits };
}

const opts = play => ({ game: id, upc: 1, fresh, restore: r => ({ ...fresh(), ...r }), play });
const view = st => ({ jackpots: st.jackpots || apk.defaultJackpots(), medEnabled: st.medEnabled, maxEnabled: st.maxEnabled, totalSpins: st.totalSpins,
  generatorCalls: st.generatorCalls, apjSorteio: st.apjSorteio, board: st.board, betIndex: st.betIndex });

export function state(db, userId) { return runGame(db, userId, opts(false), st => ({ state: view(st) })); }

export function spin(db, userId, { betIndex }) {
  return runGame(db, userId, opts(true), (st, mark) => {
    if (!Number.isInteger(betIndex) || betIndex < 0 || betIndex >= BET_LEVELS.length) throw new WalletError('bet', 'Aposta inválida.');
    const stake = apk.betTotal(BET_LEVELS[betIndex], LINES);
    if (st.balanceU < stake) throw new WalletError('funds', 'Créditos insuficientes.');
    const r = playOne(st, betIndex, st.balanceU);
    st.balanceU -= stake; mark('Pantanal · aposta');
    st.balanceU += r.win; mark('Pantanal · prémio');
    st.lastWin = r.win;
    return { board: r.board, baseTotal: r.baseTotal, win: r.win, bonus: r.bonus, bonusOut: r.bonusOut, state: view(st) };
  });
}

// DOBRAR (colmeias): 50% de dobrar o último prémio, 50% de o perder.
export function double(db, userId) {
  return runGame(db, userId, opts(true), (st, mark) => {
    const stake = Math.floor(st.lastWin || 0);
    if (stake <= 0 || st.balanceU < stake) throw new WalletError('double', 'Sem prémio para dobrar.');
    const good = cryptoFloat() < .5;
    if (good) { st.balanceU += stake; st.lastWin = stake * 2; } else { st.balanceU -= stake; st.lastWin = 0; }
    mark('Pantanal · dobrar');
    return { good, lastWin: st.lastWin };
  });
}
