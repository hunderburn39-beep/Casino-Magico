/* Halloween — ligação ao Casino Mágico.
 * Todos os sorteios (giro e bónus) são feitos no servidor; este ficheiro
 * troca as funções do motor por pedidos ao casino e devolve o resultado
 * ao jogo original tal como o motor local o devolveria.
 */
(function () {
  'use strict';
  const local = globalThis.HalloweenEngine, KEY = 'halloween-classico-v02';
  function call(url, data) {
    const x = new XMLHttpRequest();
    x.open(data ? 'POST' : 'GET', url, false); // síncrono: o jogo espera o resultado como esperava o motor
    x.setRequestHeader('Content-Type', 'application/json');
    x.setRequestHeader('X-Casino', '1');
    x.send(data ? JSON.stringify(data) : null);
    let j = {}; try { j = JSON.parse(x.responseText); } catch (_) {}
    if (x.status !== 200) throw Object.assign(new Error(j.error || 'Sem ligação ao casino'), { status: x.status });
    return j;
  }
  function say(text) { try { window.__casinoMessage = text; const s = globalThis.__halloweenScene; s?.message?.setText(text.toUpperCase()); } catch (_) {} }
  function op(data, current) {
    try { const r = call('/api/games/halloween/op', data); return r.outcome; }
    catch (e) {
      say(e.status === 401 ? 'Inicia sessão no casino' : e.message);
      return { ok: false, reason: 'casino', state: current };
    }
  }
  // Estado inicial: o saldo e os bónus pendentes vêm da conta.
  try {
    const r = call('/api/games/halloween/state');
    localStorage.setItem(KEY, JSON.stringify(r.state));
  } catch (e) { try { localStorage.removeItem(KEY); } catch (_) {} }

  const engine = Object.assign({}, local, {
    spin(state, _rng, _previous, held) {
      return op({ op: 'spin', bet: state.bet, lines: state.lines, held: held ? [...held] : null }, state);
    },
    choosePot(state, index) { return op({ op: 'pot', index }, state); },
    chooseStrawberry(state, index) { return op({ op: 'strawberry', index }, state); },
    chooseDice(state, index) { return op({ op: 'dice', index }, state); },
    resolveWheel(state) { return op({ op: 'wheel' }, state); },
  });
  globalThis.HalloweenEngine = Object.freeze(engine);

  // Saldo na barra do casino: o jogo guarda o estado depois de cada jogada.
  let sent = null;
  setInterval(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && s.balance !== sent && window.parent !== window) {
        sent = s.balance; window.parent.postMessage({ type: 'casino:balance', balance: s.balance }, location.origin);
      }
    } catch (_) {}
  }, 500);
})();
