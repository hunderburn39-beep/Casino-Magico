// Rainha do Nilo — slot original do Casino Mágico (5×3, 20 linhas), regras ao estilo Cleopatra II.
// Wild (Rainha) substitui tudo menos a Esfinge e dobra os prémios em que entra.
// 3, 4 ou 5 Esfinges em qualquer posição pagam e dão o Bónus da Esfinge: escolhe-se uma caixa
// que revela 5–15, 8–18 ou 10–20 Free Spins. Nos Free Spins o multiplicador é o número do giro
// (×1, ×2, ×3…); o bónus pode voltar a sair, até 50 giros (×50).
// O bónus inteiro é sorteado no mesmo pedido (uma só ronda no livro-razão).
// A caixa escolhida não muda nada: o número de giros já está sorteado; as outras caixas
// mostram valores possíveis só para efeito visual.
import { randomInt } from 'node:crypto';
import { playRound } from '../wallet.mjs';

export const id = 'rainha-do-nilo';
export const BETS = [20, 40, 100, 200, 400, 1000, 2000]; // cêntimos (20 linhas)
export const MAX_WIN_X = 10000;                           // teto: 10 000× a aposta
export const SYMS = ['WILD', 'SCAT', 'EYE', 'ANKH', 'LOTUS', 'A', 'K', 'Q', 'J', 'T', 'N'];
// Pesos ×1000 (cada célula é sorteada de forma independente).
export const WEIGHTS = { WILD: 2000, SCAT: 2215, EYE: 5000, ANKH: 6000, LOTUS: 7000, A: 9000, K: 10000, Q: 11000, J: 12000, T: 13000, N: 14000 };
// Prémio por linha, em múltiplos da aposta por linha (aposta/20), por nº de símbolos.
export const PAYS = {
  WILD: { 2: 10, 3: 200, 4: 2000, 5: 5000 },
  EYE: { 2: 2, 3: 25, 4: 100, 5: 750 },
  ANKH: { 3: 20, 4: 80, 5: 400 },
  LOTUS: { 3: 15, 4: 75, 5: 300 },
  A: { 3: 15, 4: 50, 5: 150 }, K: { 3: 15, 4: 50, 5: 150 },
  Q: { 3: 7, 4: 25, 5: 100 }, J: { 3: 7, 4: 25, 5: 100 },
  T: { 3: 7, 4: 20, 5: 100 }, N: { 2: 2, 3: 7, 4: 20, 5: 100 },
};
export const SCAT_PAYS = { 2: 2, 3: 5, 4: 20, 5: 100 };   // × aposta total
export const FS_MAX = 50;
export const FS_RANGE = { 3: [5, 15], 4: [8, 18], 5: [10, 20] };
export const LINES = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 0, 1],
  [1, 2, 1, 2, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 0, 2, 0],
];
const TOTAL = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
const defRand = n => randomInt(n);

function sym(rand) {
  let r = rand(TOTAL);
  for (const s of SYMS) { r -= WEIGHTS[s]; if (r < 0) return s; }
  return 'N';
}
export function randomGrid(rand = defRand) {
  return [0, 1, 2, 3, 4].map(() => [sym(rand), sym(rand), sym(rand)]);
}

function lineWin(syms) {
  let w = 0; while (w < 5 && syms[w] === 'WILD') w++;
  const wildPay = PAYS.WILD[w] || 0;
  const base = syms.find(s => s !== 'WILD');
  let symPay = 0, cnt = 0, usedWild = false;
  if (base && base !== 'SCAT') {
    for (let i = 0; i < 5; i++) { if (syms[i] === base || syms[i] === 'WILD') { cnt++; if (syms[i] === 'WILD') usedWild = true; } else break; }
    symPay = (PAYS[base][cnt] || 0) * (usedWild ? 2 : 1);
  }
  if (wildPay >= symPay && wildPay > 0) return { pay: wildPay, count: w, sym: 'WILD' };
  if (symPay > 0) return { pay: symPay, count: cnt, sym: base };
  return null;
}

// Valores em cêntimos. mult = multiplicador do giro (1 no jogo base).
export function evaluate(grid, bet, mult = 1) {
  const lineBet = bet / LINES.length, wins = [];
  LINES.forEach((ln, line) => {
    const r = lineWin(ln.map((row, c) => grid[c][row]));
    if (r) wins.push({ line, count: r.count, sym: r.sym, amount: Math.round(r.pay * lineBet * mult), cells: ln.slice(0, r.count).map((row, c) => [c, row]) });
  });
  const scat = [];
  grid.forEach((col, c) => col.forEach((s, r) => { if (s === 'SCAT') scat.push([c, r]); }));
  const scatWin = SCAT_PAYS[scat.length] ? Math.round(SCAT_PAYS[scat.length] * bet * mult) : 0;
  const win = wins.reduce((s, w) => s + w.amount, 0) + scatWin;
  return { grid, wins, scat, scatWin, win, fs: scat.length >= 3 ? scat.length : 0 };
}

function pick(n, rand) {
  const [a, b] = FS_RANGE[Math.min(5, n)];
  const spins = a + rand(b - a + 1);
  const others = Array.from({ length: 4 }, () => a + rand(b - a + 1)); // só para mostrar nas outras caixas
  return { esfinges: n, spins, others };
}

export function resolve(bet, rand = defRand) {
  const base = evaluate(randomGrid(rand), bet, 1);
  let total = base.win;
  const picks = [], free = [];
  if (base.fs) {
    const p = pick(base.fs, rand); picks.push({ ...p, at: 0 });
    let left = Math.min(FS_MAX, p.spins), k = 0;
    while (k < left) {
      k++;
      const s = evaluate(randomGrid(rand), bet, k);
      total += s.win;
      let extra = 0;
      if (s.fs && left < FS_MAX) {
        const q = pick(s.fs, rand); extra = Math.min(q.spins, FS_MAX - left); left += extra;
        picks.push({ ...q, spins: extra, at: k });
      }
      free.push({ k, grid: s.grid, wins: s.wins, scat: s.scat, scatWin: s.scatWin, win: s.win, extra });
    }
  }
  const capped = Math.min(total, bet * MAX_WIN_X);
  return { grid: base.grid, wins: base.wins, scat: base.scat, scatWin: base.scatWin, baseWin: base.win, picks, free, win: capped, capped: capped < total };
}

export function spin(db, userId, { bet, roundId } = {}) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return playRound(db, userId, id, roundId, bet, b => {
    const r = resolve(b);
    // No histórico guarda-se só o resumo (o bónus pode ter muitos giros).
    return { ...r, store: { grid: r.grid, baseWin: r.baseWin, freeSpins: r.free.length, win: r.win } };
  });
}
