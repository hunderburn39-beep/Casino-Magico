// Sugar Rush 1000 no servidor: motor original (Jardim-Magico/Sugar-Rush-1000/standalone/engine.js).
// Um pedido = giro base + todas as Free Spins que ele der, pagos de uma vez.
//
// Calibração do Casino Mágico (o motor original pagava ~3300% do apostado):
//  - probabilidade de foguete (scatter) no jogo base 0,017 → 0,007 (bónus ~1 em 180 giros)
//  - probabilidade de foguete nas Free Spins 0,017 → 0,0144 (menos reativações em cadeia)
//  - reserva da casa partilhada: um resultado só é aceite se o total pago
//    continuar ≤ 94% do total apostado no jogo (como no Reactor Rush).
import { createRequire } from 'node:module';
import { playRound } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

const require = createRequire(import.meta.url);
export const E = require('./sugar/engine.cjs');
export const id = 'sugar-rush-1000';
export const BETS = [20, 40, 60, 80, 100, 200, 300, 500, 1000];
export const RATES = { base: 0.007, free: 0.0144 };
export const RTP_CAP = 0.94;

export function complete(bet, r = cryptoFloat, rates = RATES) {
  const cap = bet * E.MAX_WIN_MULT;
  const rounds = [];
  let round = E.calculateRound({ betCents: bet, capCents: cap, rng: r, scatterRate: rates.base });
  rounds.push(round);
  let total = round.winCents, remaining = round.freeAward, freePlayed = 0, spots = E.blank();
  while (remaining > 0 && freePlayed < E.MAX_SESSION_SPINS && total < cap) {
    remaining--; freePlayed++;
    round = E.calculateRound({ betCents: bet, capCents: cap - total, spots, rng: r, scatterRate: rates.free });
    spots = round.spots;
    rounds.push(round);
    total += round.winCents; remaining += round.freeAward;
  }
  return { rounds, win: total, freePlayed };
}

function loadGov(db) {
  const row = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id);
  return row ? JSON.parse(row.data) : { bets: 0, paid: 0, rounds: 0, rerolls: 0 };
}
function saveGov(db, g) {
  db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data').run(id, JSON.stringify(g));
}

export function governed(g, bet, r = cryptoFloat) {
  const allowance = RTP_CAP * (g.bets + bet) - g.paid;
  let out, tries = 0;
  do { out = complete(bet, r); tries++; } while (out.win > 0 && out.win > allowance && tries < 5000);
  if (out.win > allowance) out = { rounds: [out.rounds[0]], win: 0, freePlayed: 0 }; // nunca acontece na prática
  g.bets += bet; g.paid += out.win; g.rounds++; g.rerolls += tries - 1;
  return out;
}

export function spin(db, userId, { bet, roundId }) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return playRound(db, userId, id, roundId, bet, b => {
    const g = loadGov(db);
    const out = governed(g, b);
    saveGov(db, g);
    return { ...out, store: { free: out.freePlayed } };
  });
}
