// Halloween no servidor: motor original (Jardim-Magico/Halloween/js/engine.js),
// com os pesos do Magic e do Caldeirão calibrados para a casa não perder.
import { createRequire } from 'node:module';
import { runGame } from './stateful.mjs';
import { WalletError } from '../wallet.mjs';
import { cryptoFloat } from './rng.mjs';

const require = createRequire(import.meta.url);
export const E = require('./halloween/engine.cjs');
export const id = 'halloween';

// Estado guardado: o do motor + o que o servidor precisa para validar "travar tambores".
const fresh = () => ({ st: E.createState(), canHold: false });
const restore = raw => ({ st: E.sanitize(raw.st), canHold: !!raw.canHold });

// O cliente não vê os valores escondidos dos bónus de escolha.
function forClient(st) {
  const c = JSON.parse(JSON.stringify(st));
  if (c.pendingPot) c.pendingPot.choices = c.pendingPot.choices.map(() => 0);
  if (c.pendingStrawberry?.choices) c.pendingStrawberry.choices = c.pendingStrawberry.choices.map(() => 0);
  if (c.pendingDice?.faces) c.pendingDice.faces = c.pendingDice.faces.map(() => 1);
  return c;
}
function clientOutcome(o) { return { ...o, state: forClient(o.state) }; }

const opts = play => ({ game: id, upc: 1, fresh, restore, play });

export function state(db, userId) {
  return runGame(db, userId, opts(false), w => {
    w.st.balance = w.balanceU;
    return { state: forClient(w.st), canHold: w.canHold };
  });
}

export function op(db, userId, b = {}) {
  return runGame(db, userId, opts(true), (w, mark) => {
    w.st.balance = w.balanceU;
    let out;
    if (b.op === 'spin') {
      const st = w.st;
      if (st.freeSpins === 0 && !st.pendingPot && !st.pendingStrawberry && !st.pendingDice && !st.pendingWheel) {
        const tier = E.BET_LEVELS.find(t => t.bet === b.bet && t.lines === b.lines);
        if (!tier) throw new WalletError('bet', 'Aposta inválida.');
        w.st = E.setLines(E.setBet(st, tier.bet), tier.lines);
      }
      // Travar tambores: só depois de uma jogada sem prémio, sempre com a grelha do servidor.
      const held = w.canHold && Array.isArray(b.held) ? b.held : null;
      const o = E.spin(w.st, cryptoFloat, held ? w.st.lastGrid : null, held);
      if (o.ok) {
        w.st = o.state;
        w.canHold = o.result.total === 0 && !o.free && !o.potTriggered && !o.strawberryTriggered && !o.diceTriggered && !o.wheelTriggered;
      }
      out = o;
    } else if (['pot', 'strawberry', 'dice'].includes(b.op)) {
      const fn = { pot: E.choosePot, strawberry: E.chooseStrawberry, dice: E.chooseDice }[b.op];
      out = fn(w.st, Number(b.index));
      if (out.ok) w.st = out.state;
    } else if (b.op === 'wheel') {
      out = E.resolveWheel(w.st);
      if (out.ok) w.st = out.state;
    } else throw new WalletError('op', 'Operação desconhecida.');
    w.balanceU = w.st.balance;
    mark('Halloween');
    return { outcome: clientOutcome(out), canHold: w.canHold };
  });
}
