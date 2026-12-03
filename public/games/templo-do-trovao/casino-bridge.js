/* Templo do Trovão — ligação ao Casino Mágico.
 * O servidor joga a ronda completa e devolve as peças pela ordem em que o
 * jogo as pediria ao gerador; aqui o gerador do jogo é trocado por essa fila.
 * Pagamentos, cascatas e Free Spins continuam a ser calculados pelo código
 * original, que chega ao mesmo resultado que o servidor já pagou.
 */
(function () {
  'use strict';
  const L = window.PTLogic, KEY = 'portoes-phaser-demo';
  const localNew = L.newPiece.bind(L), localGrid = L.randomGrid.bind(L);
  let queue = [];
  function call(url, data) {
    const x = new XMLHttpRequest();
    x.open(data ? 'POST' : 'GET', url, false);
    x.setRequestHeader('Content-Type', 'application/json');
    x.setRequestHeader('X-Casino', '1');
    x.send(data ? JSON.stringify(data) : null);
    let j = {}; try { j = JSON.parse(x.responseText); } catch (_) {}
    if (x.status !== 200) throw Object.assign(new Error(j.error || 'Sem ligação ao casino'), { status: x.status });
    return j;
  }
  const take = () => { const p = queue.shift(); return p ? { type: p.type, multiplier: p.multiplier } : localNew(); };
  L.newPiece = function () { return queue.length ? take() : localNew(); };
  L.randomGrid = function () {
    if (!queue.length) return localGrid();
    return Array.from({ length: L.COLS }, () => Array.from({ length: L.ROWS }, take));
  };
  // Chamado pelo jogo depois de debitar a aposta (ou gastar uma Free Spin), antes da queda.
  window.CasinoTemplo = {
    arm(state) {
      const r = call('/api/games/templo-do-trovao/spin', { betIndex: state.betIndex });
      queue = r.pieces.slice();
      // Saldo antes do prémio desta jogada; o jogo soma o prémio no fim da animação.
      state.balance = Math.round(r.balance - r.total * 100) / 100;
    },
  };
  // Estado inicial a partir da conta (saldo, Free Spins em curso, aposta).
  try {
    const r = call('/api/games/templo-do-trovao/state');
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) {}
    Object.assign(saved, { balance: r.balance / 100, betIndex: r.state.betIndex, freeSpins: r.state.freeSpins, bonus: r.state.bonus, pendingSpin: null });
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (e) {
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.balance = 0; s.pendingSpin = null; localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {}
  }
  let sent = null;
  setInterval(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      const c = s && Math.round(s.balance * 100);
      if (s && c !== sent && window.parent !== window) { sent = c; window.parent.postMessage({ type: 'casino:balance', balance: c }, location.origin); }
    } catch (_) {}
  }, 500);
})();
