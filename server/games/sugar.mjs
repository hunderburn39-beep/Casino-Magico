// Sugar Rush 1000 no servidor: motor original (Jardim-Magico/Sugar-Rush-1000/standalone/engine.js).
// Um pedido = giro base + todas as Free Spins que ele der, pagos de uma vez.
import { createRequire } from 'node:module';
import { cryptoFloat } from './rng.mjs';
import { playRound } from '../wallet.mjs';

const require = createRequire(import.meta.url);
export const E = require('./sugar/engine.cjs');
export const id = 'sugar-rush-1000';
export const BETS = [20, 40, 60, 80, 100, 200, 300, 500, 1000];
const rng = cryptoFloat;

export function complete(bet, r = rng) {
  const cap = bet * E.MAX_WIN_MULT;
  const rounds = [];
  let round = E.calculateRound({ betCents: bet, capCents: cap, rng: r });
  rounds.push(round);
  let total = round.winCents, remaining = round.freeAward, freePlayed = 0, spots = E.blank();
  while (remaining > 0 && freePlayed < E.MAX_SESSION_SPINS && total < cap) {
    remaining--; freePlayed++;
    round = E.calculateRound({ betCents: bet, capCents: cap - total, spots, rng: r });
    spots = round.spots;
    rounds.push(round);
    total += round.winCents; remaining += round.freeAward;
  }
  return { rounds, win: total, freePlayed };
}

export function spin(db, userId, { bet, roundId }) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return playRound(db, userId, id, roundId, bet, b => {
    const out = complete(b);
    return { ...out, store: { free: out.freePlayed } };
  });
}
