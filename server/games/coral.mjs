// Coral Dourado — slot original do Casino Mágico (5×3, 20 linhas).
// Wild (tridente) substitui tudo menos o Scatter e só aparece nos tambores 2–4.
// 3+ Scatters (estrela) em qualquer posição pagam e dão 10 Free Spins com
// prémios ×2 e mais Wilds; 3+ Scatters durante o bónus dão +5 giros.
// O bónus inteiro é sorteado no mesmo pedido (uma só ronda no livro-razão).
import { randomInt } from 'node:crypto';
import { playRound } from '../wallet.mjs';

export const id = 'coral-dourado';
export const BETS = [20, 40, 100, 200, 400, 1000, 2000]; // cêntimos (20 linhas)
export const MAX_WIN_X = 5000;                             // teto: 5000× a aposta
export const SYMBOLS = ['shell', 'crab', 'fish', 'squid', 'octopus', 'turtle', 'dolphin', 'crown', 'wild', 'scatter'];
// Pagamento por linha, em múltiplos da aposta por linha (aposta/20), para 3, 4 e 5 iguais.
export const PAYS = {
  shell: [11, 25, 100], crab: [10, 25, 100], fish: [13, 40, 150], squid: [24, 60, 200],
  octopus: [30, 100, 300], turtle: [40, 150, 500], dolphin: [60, 200, 750], crown: [100, 400, 2000], wild: [150, 600, 4000],
};
export const SCATTER_PAY = { 3: 2, 4: 10, 5: 50 };         // × aposta total
export const FREE_SPINS = { start: 10, retrigger: 5, max: 50, mult: 3 };

// Pesos por tambor (cada célula é sorteada de forma independente).
const W = (wild, scatter) => ({ shell: 30, crab: 30, fish: 26, squid: 22, octopus: 16, turtle: 12, dolphin: 8, crown: 5, wild, scatter });
export const REELS = {
  base: [W(0, 4), W(4, 4), W(4, 4), W(4, 4), W(0, 4)],
  free: [W(0, 3), W(9, 3), W(9, 3), W(9, 3), W(0, 3)],
};
const STRIPS = Object.fromEntries(Object.entries(REELS).map(([k, reels]) => [k, reels.map(w => Object.entries(w).flatMap(([s, n]) => Array(n).fill(s)))]));

// 20 linhas (índice da linha 0–2 em cada tambor).
export const LINES = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2], [1, 0, 1, 2, 1], [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
];

export function randomGrid(mode = 'base', rand = n => randomInt(n)) {
  return STRIPS[mode].map(strip => [0, 1, 2].map(() => strip[rand(strip.length)]));
}

// Melhor prémio de uma linha, da esquerda para a direita, com Wild.
function lineWin(symbols) {
  let best = null;
  // Só Wilds no início
  let w = 0; while (w < 5 && symbols[w] === 'wild') w++;
  if (w >= 3) best = { sym: 'wild', count: w, x: PAYS.wild[w - 3] };
  const base = symbols.find(s => s !== 'wild');
  if (base && base !== 'scatter') {
    let n = 0; while (n < 5 && (symbols[n] === base || symbols[n] === 'wild')) n++;
    if (n >= 3 && (!best || PAYS[base][n - 3] > best.x)) best = { sym: base, count: n, x: PAYS[base][n - 3] };
  }
  return best;
}

export function evaluate(grid, bet, mult = 1) {
  const lineBet = bet / 20, wins = [];
  LINES.forEach((path, index) => {
    const w = lineWin(path.map((r, c) => grid[c][r]));
    if (w) wins.push({ index, sym: w.sym, count: w.count, amount: Math.round(lineBet * w.x * mult) });
  });
  const scatters = grid.flat().filter(s => s === 'scatter').length;
  const sc = SCATTER_PAY[Math.min(5, scatters)] ? Math.round(bet * SCATTER_PAY[Math.min(5, scatters)] * mult) : 0;
  return { grid, wins, scatters, scatterWin: sc, win: wins.reduce((s, x) => s + x.amount, 0) + sc };
}

export function resolve(bet, rand) {
  const base = evaluate(randomGrid('base', rand), bet);
  let total = base.win;
  const free = [];
  if (base.scatters >= 3) {
    let left = FREE_SPINS.start, awarded = left;
    while (left > 0) {
      left--;
      const s = evaluate(randomGrid('free', rand), bet, FREE_SPINS.mult);
      let extra = 0;
      if (s.scatters >= 3 && awarded < FREE_SPINS.max) { extra = Math.min(FREE_SPINS.retrigger, FREE_SPINS.max - awarded); left += extra; awarded += extra; }
      total += s.win;
      free.push({ grid: s.grid, wins: s.wins, scatterWin: s.scatterWin, win: s.win, extra });
    }
  }
  const capped = Math.min(total, bet * MAX_WIN_X);
  return { grid: base.grid, wins: base.wins, scatterWin: base.scatterWin, baseWin: base.win, free, win: capped, capped: capped < total };
}

export function spin(db, userId, { bet, roundId } = {}) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return playRound(db, userId, id, roundId, bet, b => {
    const r = resolve(b);
    // No histórico guarda-se só o resumo (o bónus pode ter muitos giros).
    return { ...r, store: { grid: r.grid, baseWin: r.baseWin, freeSpins: r.free.length, win: r.win } };
  });
}
