// Jardim Mágico (jardim-phaser) no servidor: a classe DemoBank original
// (Jardim-Magico/jardim-phaser/js/engine.js) com o cofre (reserve) partilhado
// por todos os jogadores. Giros, Free Spins e Hold & Win são decididos aqui.
import { DemoBank } from './jardim/engine.mjs';
import { runGame } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

export const id = 'jardim-magico';
const FIELDS = ['stake', 'spins', 'lastWin', 'freeSpins', 'freeTotal', 'freeMultiplier', 'freeAwarded', 'freePlayed', 'mode', 'hold', 'status'];
const STAKES = [0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.5, 2, 3, 5, 7.5, 10]; // como em app.js

const loadReserve = db => { const r = db.prepare('SELECT data FROM game_globals WHERE game = ?').get(id); return r ? JSON.parse(r.data).reserve : new DemoBank().reserve; };
const saveReserve = (db, v) => db.prepare('INSERT INTO game_globals (game, data) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET data = excluded.data').run(id, JSON.stringify({ reserve: v }));

const fresh = () => { const b = new DemoBank(); return Object.fromEntries(FIELDS.map(k => [k, b[k]])); };
const restore = r => ({ ...fresh(), ...r });
const snap = (bank, cents) => ({ ...Object.fromEntries(FIELDS.map(k => [k, bank[k]])), balance: cents / 100, reserve: bank.reserve, profile: 'normal' });

function withBank(db, userId, play, fn) {
  return runGame(db, userId, { game: id, upc: 1, fresh, restore, play }, (st, mark) => {
    const bank = new DemoBank();
    for (const k of FIELDS) bank[k] = st[k];
    bank.profile = 'normal';
    bank.balance = st.balanceU / 100;
    bank.reserve = loadReserve(db);
    const out = fn(bank, mark, st);
    for (const k of FIELDS) st[k] = bank[k];
    st.balanceU = Math.round(bank.balance * 100);
    saveReserve(db, bank.reserve);
    return { ...out, bank: snap(bank, st.balanceU) };
  });
}

export function state(db, userId) { return withBank(db, userId, false, () => ({})); }

export function op(db, userId, b = {}) {
  return withBank(db, userId, true, (bank, mark, st) => {
    if (['spin', 'buyFree', 'buyHold'].includes(b.op) && bank.mode === 'base' && b.stake !== undefined) {
      if (!STAKES.includes(b.stake)) throw new WalletError('bet', 'Aposta inválida.');
      bank.setStake(b.stake);
    }
    const label = { spin: 'Jardim · giro', buyFree: 'Jardim · compra Free Spins', buyHold: 'Jardim · compra Hold & Win', holdTurn: 'Jardim · Hold & Win' }[b.op];
    if (!label) throw new WalletError('op', 'Operação desconhecida.');
    const before = st.balanceU, wasBase = bank.mode === 'base', stakeC = Math.round(bank.stake * 100);
    let result;
    try {
      result = b.op === 'spin' ? bank.spin(cryptoFloat) : b.op === 'buyFree' ? bank.buyFree() : b.op === 'buyHold' ? bank.buyHold() : bank.holdTurn(cryptoFloat);
    } catch (e) { throw new WalletError('game', e.message); }
    const after = Math.round(bank.balance * 100);
    if (b.op === 'spin' && wasBase && result.ok) {            // aposta e prémio em linhas separadas
      st.balanceU = before - stakeC; mark('Jardim · aposta');
    }
    st.balanceU = after; mark(label);
    return { result };
  });
}
