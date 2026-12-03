/* Faraó Eterno — ligação ao Casino Mágico.
 * Os sorteios (giro, compra de bónus, arriscar) são feitos no servidor;
 * o cliente recebe o estado e anima-o com o código original.
 * O saldo é sempre o da conta do casino.
 */
(function () {
  'use strict';
  const g = window.__faraoGame, S = window.FaraoSession;
  if (!g || !S) return;
  const UPC = S.UNIT / 100;
  let prefetched = null, busy = false, online = false;

  async function api(url, data) {
    const r = await fetch(url, { method: data ? 'POST' : 'GET', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Casino': '1' }, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Sem ligação ao casino'), { status: r.status });
    return j;
  }

  // Substitui o estado local pelo do servidor, mantendo só preferências locais.
  function adopt(server) {
    const old = g.ledger, keep = { settings: old.settings, owner: old.owner, lastSummarySeenId: old.lastSummarySeenId };
    const introSeen = old.feature?.introSeen;
    for (const k of Object.keys(old)) delete old[k];
    Object.assign(old, server, keep);
    if (old.feature && introSeen) old.feature.introSeen = true;
    if (!old.settings) old.settings = { sound: true, music: true, soundMode: 'all', turbo: false };
    S.validate(old);
  }

  function betRequest(extra) {
    const s = g.ledger;
    return { betIndex: s.betIndex, lines: s.lines, betMultiplier: s.betMultiplier || 1, introSeen: !!s.feature?.introSeen, ...extra };
  }

  function say(text, ms = 1900) { g.notice?.(String(text).toUpperCase(), ms, 'red'); }

  // As três operações com sorteio só devolvem o que o servidor decidiu.
  S.begin = function () {
    if (prefetched?.op !== 'begin') throw Error('Sem jogada do servidor');
    const p = prefetched; prefetched = null;
    adopt(p.state);
    return { pending: g.ledger.pending, result: p.result };
  };
  S.buyBonus = function () {
    if (prefetched?.op !== 'buyBonus') throw Error('Sem compra do servidor');
    const p = prefetched; prefetched = null;
    adopt(p.state);
    return p.purchase;
  };
  S.gamble = function () {
    if (prefetched?.op !== 'gamble') throw Error('Sem resultado do servidor');
    const p = prefetched; prefetched = null;
    adopt(p.state);
    return p.outcome;
  };
  S.reset = () => { throw Error('Indisponível no casino'); };
  S.adjustCredits = () => { throw Error('Usa a tua conta do casino'); };

  async function ask(op, extra, then) {
    if (busy) return;
    busy = true;
    try {
      const r = await api('/api/games/farao-eterno/action', op === 'gamble' ? { op, ...extra } : betRequest({ op, ...extra }));
      prefetched = { op, ...r };
      then();
      // Se o jogo não chegou a usar o resultado, liquidar já no ecrã:
      // no servidor a jogada já foi paga.
      if (prefetched) {
        const p = prefetched; prefetched = null;
        adopt(p.state);
        if (g.ledger.pending) S.settle(g.ledger);
        if (g.ledger.payout) S.finishPayout(g.ledger);
        g.syncLedger(); g.save();
      }
    } catch (e) {
      prefetched = null; g.auto = 0;
      say(e.status === 401 ? 'Inicia sessão no casino' : e.message);
      if (e.status !== 401) refresh();
    } finally { busy = false; prefetched = null; }
  }

  const origStart = g.startSpin.bind(g);
  g.startSpin = function () {
    if (!online) { say('A ligar ao casino…', 900); return; }
    if (busy || this.spinning || this.superseded || !this.ready || this.ledger.payout) return origStart();
    if (performance.now() < this.nextActionAt) return;
    const modal = document.getElementById('modal');
    if (modal && !modal.classList.contains('hidden')) return;
    if (!this.feature && this.ledger.balanceU < S.units(this.bet)) {
      this.auto = 0; say('Saldo insuficiente · deposita no casino'); return;
    }
    ask('begin', {}, () => origStart());
  };

  const origBuy = g.confirmBuyBonus.bind(g);
  g.confirmBuyBonus = function (mode = 'regular') {
    if (!online || this.spinning || this.feature || this.ledger.pending || this.ledger.payout) return;
    ask('buyBonus', { mode }, () => origBuy(mode));
  };

  const origGamble = g.gamble.bind(g);
  g.gamble = function (guess) { ask('gamble', { guess }, () => origGamble(guess)); };

  // Depósitos e levantamentos passam pela conta do casino.
  const toAccount = hash => { (window.top || window).location.href = '/conta.html#' + hash; };
  g.showCreditMenu = function () { toAccount('depositar'); };
  g.showCreditAction = function (op) { toAccount(op === 'withdraw' ? 'levantar' : 'depositar'); };
  g.openReset = function () { say('O saldo é o da tua conta do casino'); };
  g.openAdminLogin = function () { say('A administração está no painel do casino'); };

  async function refresh() {
    try {
      const r = await api('/api/games/farao-eterno/state');
      if (!g.spinning && !g.ledger.payout) { adopt(r.state); g.syncLedger(); g.save(); }
      online = true;
    } catch (e) {
      online = false;
      say(e.status === 401 ? 'Inicia sessão no casino para jogar' : 'Sem ligação ao casino', 4000);
    }
  }

  // Mostrar o saldo na barra do casino (só o que o jogo já revelou).
  let lastSent = null;
  setInterval(() => {
    const cents = Math.floor(g.ledger.balanceU / UPC);
    if (cents !== lastSent && window.parent !== window) {
      lastSent = cents;
      window.parent.postMessage({ type: 'casino:balance', balance: cents }, location.origin);
    }
  }, 400);
  // Ao voltar ao jogo (por exemplo depois de depositar), atualizar o saldo.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  refresh();
})();
