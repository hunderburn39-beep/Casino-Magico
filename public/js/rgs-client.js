/* Cliente RGS — corre dentro de cada jogo, antes do código do jogo.
 * O lançamento abre o jogo com ?t=<token>. Este ficheiro guarda o token,
 * tira-o da barra de endereço e junta-o (cabeçalho X-RGS-Token) a todos os
 * pedidos do jogo à API do casino, sem ser preciso mudar os jogos.
 */
(function () {
  'use strict';
  var game = location.pathname.split('/')[2] || '';
  var KEY = 'rgs-token:' + game;
  var token = null;
  try { token = new URLSearchParams(location.search).get('t'); } catch (e) {}
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else token = sessionStorage.getItem(KEY);
  } catch (e) {}
  if (!token) return; // aberto sem lançamento: usa a sessão do casino

  try {
    var u = new URL(location.href);
    if (u.searchParams.has('t')) { u.searchParams.delete('t'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  } catch (e) {}

  function isApi(url) {
    try { var x = new URL(url, location.href); return x.origin === location.origin && x.pathname.indexOf('/api/') === 0; }
    catch (e) { return false; }
  }

  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input);
      if (isApi(url)) {
        init = Object.assign({}, init);
        var headers = new Headers(init.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));
        headers.set('X-RGS-Token', token);
        init.headers = headers;
      }
      return origFetch.call(this, input, init);
    };
  }

  var XHR = window.XMLHttpRequest && XMLHttpRequest.prototype;
  if (XHR) {
    var open = XHR.open, send = XHR.send;
    XHR.open = function (method, url) { this.__rgs = isApi(url); return open.apply(this, arguments); };
    XHR.send = function () { if (this.__rgs) this.setRequestHeader('X-RGS-Token', token); return send.apply(this, arguments); };
  }

  window.__rgs = { game: game };
})();
