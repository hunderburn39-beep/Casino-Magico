// Classic Slot (Jardim Mágico) — matemática original, agora no servidor.
// Pesos, linhas e multiplicadores copiados de Jardim-Magico/Classic-Slot/index.html.
import { randomInt } from 'node:crypto';

export const id = 'classic-slot';
export const BETS = [10, 20, 50, 100, 200, 500, 1000]; // cêntimos
export const MULTIPLIER = { cherry: 12, lemon: 14, orange: 20, bell: 30, seven: 75, jackpot: 200 };
export const WEIGHTS = { cherry: 10, lemon: 9, orange: 7, bell: 5, seven: 3, jackpot: 1 };
export const LINES = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
const STRIP = Object.entries(WEIGHTS).flatMap(([s, w]) => Array(w).fill(s));

export function randomGrid(rand = n => randomInt(n)) {
  return [0, 1, 2].map(() => [0, 1, 2].map(() => STRIP[rand(STRIP.length)]));
}

export function evaluate(grid, bet) {
  const stake = bet / 5;
  const wins = [];
  LINES.forEach((path, index) => {
    const a = grid[0][path[0]], b = grid[1][path[1]], c = grid[2][path[2]];
    let factor = 0;
    if (a === b && b === c) factor = MULTIPLIER[a];
    else if (a === 'cherry' && b === 'cherry') factor = 1.5;
    if (factor) wins.push({ index, amount: Math.round(stake * factor), what: a });
  });
  return { grid, wins, win: wins.reduce((s, w) => s + w.amount, 0) };
}

export function play(bet, rand) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return evaluate(randomGrid(rand), bet);
}

// RTP teórico exato (enumeração de todas as 35^9 grelhas é inviável;
// as linhas são independentes por célula, por isso basta somar por linha).
export function theoreticalRtp() {
  const total = STRIP.length;
  const p = s => WEIGHTS[s] / total;
  let perLine = 0;
  for (const s of Object.keys(WEIGHTS)) perLine += p(s) ** 3 * MULTIPLIER[s];
  perLine += p('cherry') ** 2 * (1 - p('cherry')) * 1.5;
  return perLine; // retorno por unidade de aposta (5 linhas × 1/5 da aposta)
}
