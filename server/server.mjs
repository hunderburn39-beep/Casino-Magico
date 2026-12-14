// Casino — servidor HTTP sem dependências (Node 22.13+).
// Créditos fictícios: não processa pagamentos reais.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import * as auth from './auth.mjs';
import * as wallet from './wallet.mjs';
import * as classic from './games/classic-slot.mjs';
import * as farao from './games/farao.mjs';
import * as reactor from './games/reactor.mjs';
import * as halloween from './games/halloween.mjs';
import * as sugar from './games/sugar.mjs';
import * as raspadinha from './games/raspadinha.mjs';
import * as templo from './games/templo.mjs';
import * as pantanal from './games/pantanal.mjs';
import * as jardim from './games/jardim.mjs';
import * as coral from './games/coral.mjs';
import * as rainha from './games/rainha.mjs';
import { GAMES } from './games/catalog.mjs';
import * as social from './social.mjs';
import * as rgs from './rgs.mjs';
import { createPersistence } from './persist.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, '..', 'public');
const COOKIE = 'casino_sid';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };

export const DEFAULT_DB = process.env.CASINO_DB || join(ROOT, '..', 'data', 'casino.db');

export function createApp({ dbFile = DEFAULT_DB, adminEmail = process.env.CASINO_ADMIN_EMAIL, secureCookie = process.env.NODE_ENV === 'production', persistence = null,
  walletSecret = process.env.RGS_WALLET_SECRET || null, requireGameToken = process.env.RGS_REQUIRE_TOKEN === '1' } = {}) {
  const db = openDb(dbFile);
  // A conta com o email de CASINO_ADMIN_EMAIL é sempre administradora, mesmo que já existisse.
  const promoteAdmin = () => { if (adminEmail) db.prepare('UPDATE users SET is_admin = 1 WHERE lower(email) = lower(?)').run(String(adminEmail).trim()); };
  promoteAdmin();
  persistence?.attach?.(db);
  const attempts = new Map(); // limitador simples de tentativas de login por IP

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p.length === 2));
  const setCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookie ? '; Secure' : ''}`;

  async function body(req) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 16384) throw new wallet.WalletError('size', 'Pedido demasiado grande.'); chunks.push(c); }
    try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; }
    catch { throw new wallet.WalletError('json', 'JSON inválido.'); }
  }

  const publicUser = u => u && ({ id: u.id, name: u.name, email: u.email, balance: u.balance, isAdmin: !!u.is_admin, dailyDepositLimit: u.daily_deposit_limit, excludedUntil: wallet.isExcluded(u) ? u.excluded_until : null });

  // Rotas dos jogos (síncronas): (userId, body) => resposta.
  const GAME_ROUTES = {
    'POST /api/games/classic-slot/spin': (uid, b) => wallet.playRound(db, uid, classic.id, b.roundId, b.bet, bet => classic.play(bet)),
    'POST /api/games/coral-dourado/spin': (uid, b) => coral.spin(db, uid, b),
    'POST /api/games/rainha-do-nilo/spin': (uid, b) => rainha.spin(db, uid, b),
    'POST /api/games/reactor-rush/spin': (uid, b) => reactor.spin(db, uid, b),
    'POST /api/games/sugar-rush-1000/spin': (uid, b) => sugar.spin(db, uid, b),
    'GET /api/games/raspadinha-100x/state': uid => raspadinha.state(db, uid),
    'POST /api/games/raspadinha-100x/buy': (uid, b) => raspadinha.buy(db, uid, b),
    'GET /api/games/templo-do-trovao/state': uid => templo.state(db, uid),
    'POST /api/games/templo-do-trovao/spin': (uid, b) => templo.spin(db, uid, b),
    'GET /api/games/pantanal/state': uid => pantanal.state(db, uid),
    'POST /api/games/pantanal/spin': (uid, b) => pantanal.spin(db, uid, b),
    'POST /api/games/pantanal/double': uid => pantanal.double(db, uid),
    'GET /api/games/jardim-magico/state': uid => jardim.state(db, uid),
    'POST /api/games/jardim-magico/op': (uid, b) => jardim.op(db, uid, b),
    'GET /api/games/halloween/state': uid => halloween.state(db, uid),
    'POST /api/games/halloween/op': (uid, b) => halloween.op(db, uid, b),
    'GET /api/games/farao-eterno/state': uid => farao.state(db, uid),
    'POST /api/games/farao-eterno/action': (uid, b) => farao.action(db, uid, b),
  };

  // API de carteira para um RGS externo: só ativa com RGS_WALLET_SECRET.
  const sha = s => createHash('sha256').update(String(s)).digest();
  const walletAuthorized = req => walletSecret && timingSafeEqual(sha(req.headers.authorization || ''), sha(`Bearer ${walletSecret}`));
  const WALLET_OPS = { balance: rgs.walletBalance, debit: rgs.debit, credit: rgs.credit, rollback: rgs.rollback };

  async function api(req, res, path) {
    let m;
    if (req.method === 'POST' && (m = path.match(/^\/api\/rgs\/wallet\/(\w+)$/))) {
      if (!walletAuthorized(req) || !Object.hasOwn(WALLET_OPS, m[1])) return send(res, 404, { error: 'Não encontrado.' });
      return send(res, 200, WALLET_OPS[m[1]](db, await body(req)));
    }
    // Proteção CSRF: todos os POST precisam do cabeçalho próprio (um site
    // externo não o consegue enviar sem CORS, que não está ativo).
    if (req.method === 'POST' && req.headers['x-casino'] !== '1' && !req.headers['x-rgs-token']) return send(res, 403, { error: 'Pedido recusado.' });
    const token = cookies(req)[COOKIE];
    const me = auth.sessionUser(db, token);
    const need = () => { if (!me) throw new wallet.WalletError('auth', 'Inicia sessão primeiro.'); return me; };
    const route = `${req.method} ${path}`;

    if (route === 'GET /api/status') return send(res, 200, { ok: true, ...(persistence ? persistence.status() : { persistence: 'off' }) });
    if (route === 'GET /api/me') return send(res, 200, { user: publicUser(me) });
    if (route === 'GET /api/games') return send(res, 200, { games: GAMES.map(g => g.mode === 'wallet' ? { ...g, enabled: rgs.isEnabled(db, g.id) } : g) });
    if (route === 'GET /api/jackpot') return send(res, 200, { ...social.jackpotPublic(db), winners: social.winners(db) });
    if (route === 'GET /api/social') { const u = need(); return send(res, 200, social.state(db, u.id)); }
    if (route === 'POST /api/social/wheel') { const u = need(); return send(res, 200, social.spinWheel(db, u.id)); }
    if (route === 'POST /api/social/favorites') { const u = need(); return send(res, 200, social.setFavorite(db, u.id, await body(req))); }
    if (route === 'POST /api/social/daily') { const u = need(); return send(res, 200, social.claimDaily(db, u.id)); }
    if (req.method === 'POST' && (m = path.match(/^\/api\/social\/missions\/(\d+)\/claim$/))) { const u = need(); return send(res, 200, social.claimMission(db, u.id, Number(m[1]))); }
    if (req.method === 'POST' && (m = path.match(/^\/api\/social\/rewards\/(\d+)\/claim$/))) { const u = need(); return send(res, 200, social.claimReward(db, u.id, Number(m[1]))); }

    if (route === 'POST /api/register' || route === 'POST /api/login') {
      const ip = req.socket.remoteAddress;
      const a = attempts.get(ip) || { n: 0, t: Date.now() };
      if (Date.now() - a.t > 15 * 60e3) { a.n = 0; a.t = Date.now(); }
      if (++a.n > 20) return send(res, 429, { error: 'Demasiadas tentativas. Tenta daqui a 15 minutos.' });
      attempts.set(ip, a);
      const b = await body(req);
      const id = route.endsWith('register') ? auth.register(db, b, adminEmail) : auth.login(db, b.email, b.password);
      promoteAdmin();
      const s = auth.createSession(db, id);
      return send(res, 200, { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) }, { 'Set-Cookie': setCookie(s.token, s.maxAge) });
    }
    if (route === 'POST /api/logout') { if (me) rgs.endAllForUser(db, me.id); auth.destroySession(db, token); return send(res, 200, { ok: true }, { 'Set-Cookie': setCookie('', 0) }); }

    if (route === 'GET /api/wallet') {
      const u = need();
      return send(res, 200, {
        user: publicUser(u),
        history: wallet.history(db, u.id, 100),
        withdrawals: db.prepare('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(u.id),
        depositedToday: wallet.depositedToday(db, u.id),
        limits: wallet.LIMITS,
      });
    }
    if (route === 'POST /api/deposit') { const u = need(); const b = await body(req); return send(res, 200, { balance: wallet.deposit(db, u.id, b.amount, b.method) }); }
    if (route === 'POST /api/withdraw') { const u = need(); const b = await body(req); return send(res, 200, wallet.requestWithdrawal(db, u.id, b.amount, b.method)); }
    if (req.method === 'POST' && (m = path.match(/^\/api\/withdraw\/(\d+)\/cancel$/))) { const u = need(); wallet.cancelWithdrawal(db, u.id, Number(m[1])); return send(res, 200, { ok: true }); }
    if (route === 'POST /api/limits') { const u = need(); wallet.setLimits(db, u.id, await body(req)); return send(res, 200, { ok: true }); }

    // Jogos: cada pedido vem com o token da sessão de jogo (X-RGS-Token),
    // aberto pelo lançamento. O cookie do casino só serve se RGS_REQUIRE_TOKEN não estiver ativo.
    if ((m = path.match(/^\/api\/games\/([\w-]+)\/[\w-]+$/)) && GAME_ROUTES[route]) {
      const gameToken = req.headers['x-rgs-token'];
      let u, sessionId = null;
      if (gameToken) ({ user: u, session: { id: sessionId } } = rgs.resolve(db, gameToken, m[1]));
      else if (requireGameToken) throw new wallet.WalletError('auth', 'Abre o jogo a partir do casino.');
      else u = need();
      rgs.assertEnabled(db, m[1]);
      const b = req.method === 'POST' ? await body(req) : {};
      // A partir daqui tudo é síncrono: o contexto marca os movimentos com a sessão.
      return send(res, 200, wallet.withContext({ userId: u.id, sessionId }, () => GAME_ROUTES[route](u.id, b)));
    }

    // ---------- RGS ----------
    if (route === 'POST /api/rgs/launch') { const u = need(); const b = await body(req); return send(res, 200, rgs.launch(db, u.id, b.game)); }
    if (route === 'GET /api/rgs/session') return send(res, 200, rgs.sessionInfo(db, rgs.resolve(db, req.headers['x-rgs-token'])));
    if (route === 'POST /api/rgs/end') { rgs.end(db, req.headers['x-rgs-token']); return send(res, 200, { ok: true }); }
    if (route === 'GET /api/rgs/history') {
      const u = need(); const q = new URL(req.url, 'http://x').searchParams;
      return send(res, 200, { history: rgs.history(db, u.id, { game: q.get('game'), limit: q.get('limit') }) });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/rgs\/rounds\/(\d+)$/))) { const u = need(); return send(res, 200, rgs.round(db, u.id, Number(m[1]))); }


    if (path.startsWith('/api/admin/')) {
      const u = need();
      if (!u.is_admin) return send(res, 403, { error: 'Só para administradores.' });
      if (route === 'GET /api/admin/overview') {
        const sum = k => db.prepare('SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE kind = ?').get(k).s;
        return send(res, 200, {
          users: db.prepare('SELECT id, name, email, balance, created_at FROM users ORDER BY id DESC LIMIT 200').all(),
          pending: db.prepare(`SELECT w.*, u.name, u.email FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.status = 'pending' ORDER BY w.id`).all(),
          totals: { deposits: sum('deposit'), bets: -sum('bet'), wins: sum('win'), balances: db.prepare('SELECT COALESCE(SUM(balance),0) s FROM users').get().s, bonuses: sum('bonus') },
          games: db.prepare(`SELECT CASE WHEN ref GLOB 'R[0-9]*' THEN note ELSE ref END AS game,
              SUM(kind = 'bet') rounds, -SUM(CASE WHEN kind = 'bet' THEN amount ELSE 0 END) bet, SUM(CASE WHEN kind = 'win' THEN amount ELSE 0 END) win
            FROM transactions WHERE kind IN ('bet','win') GROUP BY 1`).all(),
          farao: farao.economy(db),
          social: social.economy(db),
          rgs: rgs.stats(db),
          gameStates: rgs.gameStates(db),
        });
      }
      if (route === 'POST /api/admin/games/farao-eterno') return send(res, 200, farao.adminEconomy(db, await body(req)));
      if (req.method === 'POST' && (m = path.match(/^\/api\/admin\/games\/([\w-]+)\/settings$/))) {
        const b = await body(req);
        return send(res, 200, rgs.setEnabled(db, m[1], b.enabled));
      }
      if (req.method === 'POST' && (m = path.match(/^\/api\/admin\/withdrawals\/(\d+)$/))) {
        const b = await body(req);
        return send(res, 200, { status: wallet.decideWithdrawal(db, Number(m[1]), b.approve === true) });
      }
    }
    return send(res, 404, { error: 'Não encontrado.' });
  }

  async function serveStatic(req, res, path) {
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(PUBLIC, decodeURIComponent(path)));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    try {
      if (!(await stat(file)).isFile()) throw 0;
      res.writeHead(200, {
        'Content-Type': MIME[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' https://hunderburn39-beep.github.io; frame-ancestors 'self'",
      });
      let data = await readFile(file);
      // Páginas dos jogos: o cliente RGS junta o token da sessão a cada pedido.
      if (extname(file) === '.html' && path.startsWith('/games/'))
        data = data.toString('utf8').replace(/<head[^>]*>/i, h => `${h}<script src="/js/rgs-client.js"></script>`);
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Página não encontrada');
    }
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      if (path.startsWith('/api/')) {
        // Qualquer POST pode ter mudado a base: agendar uma cópia para o Neon.
        if (req.method === 'POST') res.on('finish', () => { if (res.statusCode < 400) persistence?.markDirty(); });
        return await api(req, res, path);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      // Lançamento (como o openGame dos fornecedores): abre uma sessão de jogo
      // e redireciona para o jogo com o token. Sem sessão no casino, volta à página do jogo.
      if (path === '/rgs/open') {
        const gameId = new URL(req.url, 'http://x').searchParams.get('game') || '';
        const me = auth.sessionUser(db, cookies(req)[COOKIE]);
        let msg = 'Inicia sessão no casino para jogar.';
        if (me) {
          try {
            res.writeHead(302, { Location: rgs.launch(db, me.id, gameId).url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
            return res.end();
          } catch (e) { if (!(e instanceof wallet.WalletError)) throw e; msg = e.message; }
        }
        const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(`<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;color:#eee;background:#111;display:grid;place-items:center;height:100vh;margin:0"><p>${esc(msg)}</p>`);
      }
      return await serveStatic(req, res, path);
    } catch (e) {
      if (e instanceof wallet.WalletError || e.code === 'bet') return send(res, e.code === 'auth' ? 401 : 400, { error: e.message, code: e.code });
      console.error(e);
      return send(res, 500, { error: 'Erro interno.' });
    }
  });
  return { server, db };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const persistence = createPersistence();
  if (persistence.enabled) {
    try { await persistence.restore(DEFAULT_DB); }
    catch (e) { console.error('[persistência] Não foi possível ler o Neon:', e.message); process.exit(1); }
  } else console.warn('[persistência] DATABASE_URL não definida: a base fica só neste disco.');
  const { server } = createApp({ persistence });
  server.listen(port, () => console.log(`Casino em http://localhost:${port}`));
  const stop = async sig => { console.log(`[${sig}] a guardar…`); await persistence.flush(); server.close(); process.exit(0); };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
