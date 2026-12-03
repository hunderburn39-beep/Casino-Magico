// Raspadinha 100X no servidor: a emissão dos bilhetes (Jardim-Magico/Raspadinha-100X/index3.html, buy())
// passa a ser feita aqui, com tiragens e fundos de prémios partilhados por todos os jogadores.
// O prémio é decidido e pago na compra; o cliente só mostra a raspagem.
import { readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { runGame } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

export const id = 'raspadinha-100x';
const sandbox = { window: {} };
runInNewContext(readFileSync(new URL('./raspadinha/santa-plans.js', import.meta.url), 'utf8'), sandbox);
export const PLANS = sandbox.window.SANTA_PLANS;
export const CARD_MODES = [{ mult: 10, bet: 100 }, { mult: 20, bet: 200 }, { mult: 50, bet: 500 }, { mult: 100, bet: 1000 }];
export const PRIZE_FUND_PERCENT = 60;
const rInt = n => randomInt(n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function freshGlobal() {
  const stock = {}, pools = {};
  for (const [key, plan] of Object.entries(PLANS)) {
    const left = { 0: plan.emission - plan.winningTickets };
    for (const [euros, count] of plan.prizes) left[String(euros)] = count;
    stock[key] = { remaining: left, issued: 0, series: 1 };
  }
  for (const m of CARD_MODES) pools[String(m.mult)] = { sold: 0, stakes: 0, funded: 0, awarded: 0 };
  return { stock, pools };
}
const loadGlobal = db => { const r = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id); return r ? JSON.parse(r.data) : freshGlobal(); };
const saveGlobal = (db, g) => db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data').run(id, JSON.stringify(g));

function pickOfficialPrize(st, maxPrizeCents) {
  const entries = Object.entries(st.remaining).filter(([e, c]) => c > 0 && Number(e) * 100 <= maxPrizeCents);
  const total = entries.reduce((s, [, c]) => s + c, 0);
  if (total <= 0) return null;
  let draw = cryptoFloat() * total, picked = entries[entries.length - 1][0];
  for (const [e, c] of entries) { draw -= c; if (draw < 0) { picked = e; break; } }
  st.remaining[picked]--; st.issued++;
  return Number(picked) * 100;
}
function makeOfficialWinnings(prizeCents, plan) {
  if (!prizeCents) return [];
  const totalEuros = prizeCents / 100;
  let parts = [prizeCents];
  if (totalEuros <= 100 && totalEuros >= 4 && cryptoFloat() < .38) {
    const option = [2, 3, 4].filter(n => totalEuros % n === 0 && n <= plan.playCount);
    if (option.length) { const n = option[rInt(option.length)]; parts = Array(n).fill(prizeCents / n); }
  }
  return parts.map(amount => {
    const multipliers = plan.multipliers.filter(m => amount % (m * 100) === 0);
    const useMultiplier = multipliers.length && cryptoFloat() < .48;
    const mult = useMultiplier ? multipliers[rInt(multipliers.length)] : 1;
    return { amount, mult, type: useMultiplier ? 'instant' : 'match', baseAmount: amount / mult };
  });
}

export function issueTicket(g, bet, number) {
  const mode = CARD_MODES.find(m => m.bet === bet);
  if (!mode) throw new WalletError('bet', 'Raspadinha inválida.');
  const key = String(mode.mult), plan = PLANS[key], pool = g.pools[key], st = g.stock[key];
  const contribution = Math.floor(bet * PRIZE_FUND_PERCENT / 100);
  const fundAfter = Math.max(0, pool.funded + contribution - pool.awarded);
  const prize = pickOfficialPrize(st, fundAfter);
  if (prize === null) throw new WalletError('stock', 'Esta tiragem não tem bilhetes disponíveis. Escolhe outra raspadinha.');
  const awards = makeOfficialWinnings(prize, plan);
  pool.sold++; pool.stakes += bet; pool.funded += contribution; pool.awarded += prize;
  const nums = shuffle(Array.from({ length: 80 }, (_, i) => i + 1));
  const lucky = nums.slice(0, plan.luckyCount);
  const play = nums.slice(plan.luckyCount, plan.luckyCount + plan.playCount);
  const positions = shuffle(Array.from({ length: plan.playCount }, (_, i) => i)).slice(0, awards.length);
  const wins = awards.map((item, i) => ({ ...item, pos: positions[i] }));
  for (const w of wins) { if (w.type === 'instant') play[w.pos] = null; else play[w.pos] = lucky[rInt(lucky.length)]; }
  const examples = plan.prizes.filter(([v]) => v <= Math.min(100, plan.maxPrize)).map(([v]) => v * 100);
  const cellPrizes = play.map((_, i) => { const a = wins.find(w => w.pos === i); return a ? (a.type === 'instant' ? a.baseAmount : a.amount) : examples[rInt(examples.length)]; });
  return {
    id: number, uid: `${key}-${st.series}-${st.issued}`, lucky, play, prize, bet, maxMult: mode.mult, capMult: mode.mult, poolVersion: 1,
    officialVersion: 1, officialGame: plan.game, ticketSeries: st.series, simulatedTicketNumber: st.issued,
    colorVariant: st.issued % 2 === 0 ? 'b' : 'a', wins, cellPrizes, paidWins: [], revealed: [], completed: false,
  };
}

const opts = play => ({ game: id, upc: 1, fresh: () => ({ cards: 0, tickets: {} }), restore: r => r, play });

export function state(db, userId) {
  return runGame(db, userId, opts(false), s => ({ tickets: s.tickets || {}, cards: s.cards }));
}

export function buy(db, userId, { bet }) {
  return runGame(db, userId, opts(true), (s, mark) => {
    if (s.balanceU < bet) throw new WalletError('funds', 'Saldo insuficiente para comprar outro bilhete.');
    const g = loadGlobal(db);
    s.cards++;
    const ticket = issueTicket(g, bet, s.cards);
    s.balanceU -= bet; mark('Raspadinha · compra');
    s.balanceU += ticket.prize; mark('Raspadinha · prémio');
    s.tickets = s.tickets || {}; s.tickets[String(bet)] = ticket; // último bilhete de cada modalidade
    saveGlobal(db, g);
    return { ticket };
  });
}
