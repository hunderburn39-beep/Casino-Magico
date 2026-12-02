// Funções comuns às páginas do casino.
const $ = s => document.querySelector(s);
const fmt = c => (c / 100).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' cr';
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

async function api(url, data) {
  const r = await fetch(url, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Casino': '1' },
    credentials: 'same-origin',
    body: data ? JSON.stringify(data) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Erro de ligação.'), { status: r.status });
  return j;
}

function toast(msg, err) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.append(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3500);
}

// Barra superior: logótipo, saldo e botões de conta.
async function renderTop(el = $('#top')) {
  const { user } = await api('/api/me');
  el.className = 'top';
  el.innerHTML = `<a class="logo" href="/">Casino <span>Mágico</span></a><div class="spacer"></div>` + (user
    ? `<div class="balance"><small>Saldo</small><b id="bal">${fmt(user.balance)}</b></div>
       <a class="btn gold small" href="/conta.html#depositar">Depositar</a>
       <a class="btn ghost small hide-sm" href="/conta.html">Conta</a>
       ${user.isAdmin ? '<a class="btn ghost small hide-sm" href="/admin.html">Admin</a>' : ''}`
    : `<button class="btn ghost small" data-auth="login">Entrar</button><button class="btn gold small" data-auth="register">Registar</button>`);
  el.querySelectorAll('[data-auth]').forEach(b => b.onclick = () => openAuth(b.dataset.auth));
  return user;
}

function openAuth(mode = 'login') {
  let m = $('#auth');
  if (!m) {
    m = document.createElement('div'); m.id = 'auth'; m.className = 'modal';
    m.innerHTML = `<form class="panel" novalidate>
      <div class="tabs"><button type="button" class="btn" data-m="login">Entrar</button><button type="button" class="btn" data-m="register">Criar conta</button></div>
      <div data-only="register"><label>Nome</label><input name="name" autocomplete="name"></div>
      <label>Email</label><input name="email" type="email" autocomplete="email" required>
      <label>Palavra-passe</label><input name="password" type="password" autocomplete="current-password" minlength="8" required>
      <div data-only="register"><label class="check"><input type="checkbox" name="adult"> Confirmo que tenho 18 anos ou mais e que os créditos são fictícios, sem valor monetário.</label></div>
      <p class="muted" id="authErr" style="color:var(--red);min-height:1em"></p>
      <button class="btn gold" style="width:100%">Continuar</button>
      <button type="button" class="btn ghost" style="width:100%;margin-top:8px" data-close>Fechar</button></form>`;
    document.body.append(m);
    m.onclick = e => { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('open'); };
    m.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setMode(b.dataset.m));
    m.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target), reg = m.dataset.mode === 'register';
      try {
        await api(reg ? '/api/register' : '/api/login', { email: f.get('email'), password: f.get('password'), name: f.get('name'), adult: f.get('adult') === 'on' });
        location.reload();
      } catch (err) { $('#authErr').textContent = err.message; }
    };
  }
  function setMode(md) {
    m.dataset.mode = md;
    m.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === md));
    m.querySelectorAll('[data-only]').forEach(d => d.hidden = d.dataset.only !== md);
    $('#authErr').textContent = '';
  }
  setMode(mode); m.classList.add('open');
}
