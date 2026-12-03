// Reactor Rush no servidor: o motor original (Umbrella/Reactor-Rush/engine/engine.js)
// com a reserva da casa (governador, 94%) partilhada por todos os jogadores.
import { createRequire } from 'node:module';
import { randomInt } from 'node:crypto';
import { playRound } from '../wallet.mjs';

const require = createRequire(import.meta.url);
export const E = require('./reactor/engine.cjs');
export const id = 'reactor-rush';
export const BETS = [5, 10, 20, 40, 60, 100, 200, 500, 1000]; // cêntimos (0,05 … 10)

function loadGov(db) {
  const row = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id);
  return row ? JSON.parse(row.data) : E.createGovernor({ rtpCap: 0.94, slack: 0.005 });
}
function saveGov(db, g) {
  db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data').run(id, JSON.stringify(g));
}

export function spin(db, userId, { bet, roundId }) {
  if (!BETS.includes(bet)) throw Object.assign(new Error('Aposta inválida.'), { code: 'bet' });
  return playRound(db, userId, id, roundId, bet, betCents => {
    const gov = loadGov(db);
    const rng = E.createRng(randomInt(2 ** 32));
    const betCr = betCents / 100;
    const res = E.playGovernedRound(rng, gov, betCr, E.DEFAULTS, true);
    const win = Math.round(res.win * betCents);       // cêntimos pagos
    E.governorSettle(gov, win / 100);
    saveGov(db, gov);
    return { res, win, store: { cascades: res.cascades, mult: res.win } };
  });
}

export function governor(db) { const g = loadGov(db); return { rtpCap: g.rtpCap, bets: g.bets, paid: g.paid, rounds: g.rounds }; }
