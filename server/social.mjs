// Camada social do lobby: níveis (XP), bónus diário, missões diárias e
// Jackpot Mágico progressivo. Tudo em créditos fictícios.
//
// Cada aposta registada no livro-razão (wallet.move com kind 'bet') chama
// onBet() dentro da mesma transação: soma XP, avança as missões do dia,
// alimenta o jackpot e sorteia-o. Os prémios (jackpot, subida de nível)
// ficam pendentes e o jogador recolhe-os no lobby, para não mexer no saldo
// a meio de uma ronda de outro jogo.
import { tx } from './db.mjs';
import { move, isExcluded, WalletError } from './wallet.mjs';
import { cryptoFloat } from './games/rng.mjs';
import { GAMES } from './games/catalog.mjs';

export const CONFIG = {
  xpPerCredit: 1,                        // 1 XP por crédito apostado
  daily: [200, 300, 400, 500, 600, 800, 1200], // cêntimos, dia 1..7 da sequência
  dailyLevelBoost: 0.02,                 // +2% por nível, até ao nível 50
  levelReward: lvl => Math.min(5000, lvl * 100), // cêntimos ao subir de nível (máx. 50 cr)
  wheel: { every: 8 * 3600e3, prizes: [100, 600, 200, 300, 100, 1500, 200, 400] }, // cêntimos, fatias com a mesma probabilidade
  jackpot: {
    seed: 10000,                         // 100 cr ao recomeçar
    contribution: 0.005,                 // 0,5% de cada aposta vai para o pote
    oddsCents: 4_000_000,                // 1 hipótese em 40 000 cr apostados
  },
};

const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (d = new Date()) => DAY_FMT.format(d);
const prevDay = day => dayOf(new Date(new Date(day + 'T12:00:00Z').getTime() - 864e5));

// ---------- níveis ----------
// XP necessária para passar do nível n para n+1.
export const xpStep = n => Math.round(100 * Math.pow(n, 1.4));
export function levelFor(xp) {
  let lvl = 1, start = 0;
  while (lvl < 999 && xp >= start + xpStep(lvl)) { start += xpStep(lvl); lvl++; }
  return { level: lvl, start, next: start + xpStep(lvl) };
}

function profile(db, userId) {
  let p = db.prepare('SELECT * FROM social_profiles WHERE user_id = ?').get(userId);
  if (!p) {
    db.prepare('INSERT INTO social_profiles (user_id) VALUES (?)').run(userId);
    p = db.prepare('SELECT * FROM social_profiles WHERE user_id = ?').get(userId);
  }
  return p;
}

function addXp(db, userId, xp) {
  if (xp <= 0) return;
  const p = profile(db, userId);
  const before = levelFor(p.xp).level;
  const total = p.xp + xp;
  const after = levelFor(total).level;
  db.prepare('UPDATE social_profiles SET xp = ? WHERE user_id = ?').run(total, userId);
  for (let l = before + 1; l <= after; l++)
    db.prepare("INSERT INTO social_rewards (user_id, kind, amount, note) VALUES (?, 'level', ?, ?)").run(userId, CONFIG.levelReward(l), `Nível ${l}`);
}

// Escalões pelo nível.
export const TIERS = [[1, 'Bronze'], [10, 'Prata'], [25, 'Ouro'], [50, 'Diamante']];
export const tierOf = lvl => { let t = TIERS[0]; for (const x of TIERS) if (lvl >= x[0]) t = x; const i = TIERS.indexOf(t); return { name: t[1], index: i, nextAt: TIERS[i + 1]?.[0] ?? null, nextName: TIERS[i + 1]?.[1] ?? null }; };

// ---------- missões ----------
// Três missões por dia, iguais para o mesmo jogador no mesmo dia.
const MISSIONS = [
  { type: 'spins', targets: [20, 30, 50], reward: [200, 300, 500], text: n => `Faz ${n} rondas` },
  { type: 'wager', targets: [2000, 5000, 10000], reward: [200, 400, 700], text: n => `Aposta ${n / 100} créditos no total` },
  { type: 'games', targets: [2, 3, 4], reward: [200, 300, 500], text: n => `Joga ${n} jogos diferentes` },
];
const MISSION_XP = 25;
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function missionsFor(userId, day) {
  return MISSIONS.map((m, i) => {
    const k = hash(`${userId}:${day}:${m.type}`) % m.targets.length;
    return { id: i, type: m.type, title: m.text(m.targets[k]), target: m.targets[k], reward: m.reward[k], xp: MISSION_XP };
  });
}

function dailyRow(db, userId, day) {
  let r = db.prepare('SELECT * FROM social_daily WHERE user_id = ? AND day = ?').get(userId, day);
  if (!r) {
    db.prepare('INSERT INTO social_daily (user_id, day) VALUES (?, ?)').run(userId, day);
    r = db.prepare('SELECT * FROM social_daily WHERE user_id = ? AND day = ?').get(userId, day);
  }
  return { ...r, games: JSON.parse(r.games), claimed: JSON.parse(r.claimed) };
}
const progressOf = (row, type) => type === 'spins' ? row.spins : type === 'wager' ? row.wagered : row.games.length;

// ---------- jackpot ----------
function loadJackpot(db) {
  const r = db.prepare("SELECT data FROM game_globals WHERE game = 'social-jackpot'").get();
  const j = r ? JSON.parse(r.data) : {};
  return { pot: CONFIG.jackpot.seed, rem: 0, hits: 0, last: null, paid: 0, contributed: 0, ...j };
}
function saveJackpot(db, j) {
  db.prepare(`INSERT INTO game_globals (game, data) VALUES ('social-jackpot', ?)
    ON CONFLICT(game) DO UPDATE SET data = excluded.data`).run(JSON.stringify(j));
}
export function jackpotPublic(db) {
  const j = loadJackpot(db);
  return { pot: j.pot, last: j.last, hits: j.hits };
}

// ---------- gancho das apostas ----------
// Chamado por wallet.move dentro da transação em curso. Não mexe em saldos.
export function onBet(db, userId, betCents, game, rnd = cryptoFloat) {
  if (!(betCents > 0)) return;
  game = String(game || '').slice(0, 40);
  // XP por crédito inteiro apostado; o resto abaixo de 1 crédito fica em xp_rem (cêntimos).
  const total = profile(db, userId).xp_rem + betCents;
  db.prepare('UPDATE social_profiles SET xp_rem = ? WHERE user_id = ?').run(total % 100, userId);
  addXp(db, userId, Math.floor(total / 100) * CONFIG.xpPerCredit);

  const day = dayOf();
  const row = dailyRow(db, userId, day);
  if (game && !row.games.includes(game) && row.games.length < 20) row.games.push(game);
  db.prepare('UPDATE social_daily SET spins = spins + 1, wagered = wagered + ?, games = ? WHERE user_id = ? AND day = ?')
    .run(betCents, JSON.stringify(row.games), userId, day);

  const J = CONFIG.jackpot, j = loadJackpot(db);
  const add = betCents * J.contribution * 1000 + j.rem; // milésimos de cêntimo
  j.pot += Math.floor(add / 1000); j.rem = Math.round(add % 1000);
  j.contributed += betCents * J.contribution;
  if (rnd() < Math.min(1, betCents / J.oddsCents)) {
    const u = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    db.prepare("INSERT INTO social_rewards (user_id, kind, amount, note) VALUES (?, 'jackpot', ?, ?)").run(userId, j.pot, `Jackpot Mágico · ${game}`);
    j.hits++; j.paid += j.pot;
    j.last = { name: (u?.name || 'Jogador').split(/\s+/)[0].slice(0, 20), amount: j.pot, game, at: new Date().toISOString() };
    j.pot = J.seed;
  }
  saveJackpot(db, j);
}

// ---------- leitura e recolhas ----------
function dailyOffer(p, today) {
  const claimedToday = p.last_daily === today;
  const continues = p.last_daily === prevDay(today);
  const streak = claimedToday ? p.streak : continues ? p.streak + 1 : 1;
  const idx = (Math.max(1, streak) - 1) % CONFIG.daily.length;
  const boost = 1 + Math.min(levelFor(p.xp).level, 50) * CONFIG.dailyLevelBoost;
  return { available: !claimedToday, streak, amount: Math.round(CONFIG.daily[idx] * boost / 10) * 10, week: CONFIG.daily.map(c => Math.round(c * boost / 10) * 10) };
}

export function state(db, userId) {
  return tx(db, () => {
    const p = profile(db, userId), day = dayOf(), row = dailyRow(db, userId, day);
    const lv = levelFor(p.xp);
    return {
      profile: { level: lv.level, xp: p.xp, levelStart: lv.start, levelNext: lv.next, tier: tierOf(lv.level) },
      wheel: wheelOffer(p),
      favorites: JSON.parse(p.favorites || '[]'),
      daily: dailyOffer(p, day),
      missions: missionsFor(userId, day).map(m => {
        const progress = Math.min(m.target, progressOf(row, m.type));
        return { ...m, progress, done: progress >= m.target, claimed: row.claimed.includes(m.id) };
      }),
      rewards: db.prepare('SELECT id, kind, amount, note, created_at FROM social_rewards WHERE user_id = ? AND claimed_at IS NULL ORDER BY id').all(userId),
      jackpot: jackpotPublic(db),
      recent: db.prepare(`SELECT g FROM (SELECT CASE WHEN ref GLOB 'R[0-9]*' THEN note ELSE ref END AS g, MAX(id) last
          FROM transactions WHERE user_id = ? AND kind = 'bet' AND created_at >= datetime('now','-14 days') GROUP BY 1)
          ORDER BY last DESC LIMIT 6`).all(userId).map(r => r.g),
    };
  });
}

// Maiores prémios das últimas 24 h (só o primeiro nome) para o quadro do lobby.
export function winners(db, limit = 8) {
  return db.prepare(`SELECT u.name, t.amount, CASE WHEN t.ref GLOB 'R[0-9]*' THEN t.note ELSE t.ref END AS game
      FROM transactions t JOIN users u ON u.id = t.user_id
      WHERE t.kind = 'win' AND t.created_at >= datetime('now','-1 day')
      ORDER BY t.amount DESC LIMIT ?`).all(limit)
    .map(r => ({ name: String(r.name || 'Jogador').split(/\s+/)[0].slice(0, 20), amount: r.amount, game: r.game }));
}

function wheelOffer(p, now = Date.now()) {
  const next = p.last_wheel ? new Date(p.last_wheel).getTime() + CONFIG.wheel.every : 0;
  return { available: now >= next, nextAt: next > now ? new Date(next).toISOString() : null, prizes: CONFIG.wheel.prizes };
}

export function spinWheel(db, userId, rnd = cryptoFloat) {
  return tx(db, () => {
    assertCanClaim(db, userId);
    const p = profile(db, userId);
    if (!wheelOffer(p).available) throw new WalletError('wheel', 'A Roda da Sorte ainda está a recarregar.');
    const prizes = CONFIG.wheel.prizes, index = Math.floor(rnd() * prizes.length);
    db.prepare('UPDATE social_profiles SET last_wheel = ? WHERE user_id = ?').run(new Date().toISOString(), userId);
    const balance = move(db, userId, 'bonus', prizes[index], `RODA-${Date.now()}`, 'Roda da Sorte');
    return { index, amount: prizes[index], balance, wheel: wheelOffer(profile(db, userId)) };
  });
}

export function setFavorite(db, userId, { id, on }) {
  if (!GAMES.some(g => g.id === id)) throw new WalletError('game', 'Jogo desconhecido.');
  return tx(db, () => {
    const p = profile(db, userId);
    let fav = JSON.parse(p.favorites || '[]').filter(x => x !== id);
    if (on) fav = [id, ...fav].slice(0, 30);
    db.prepare('UPDATE social_profiles SET favorites = ? WHERE user_id = ?').run(JSON.stringify(fav), userId);
    return { favorites: fav };
  });
}

function assertCanClaim(db, userId) {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u) throw new WalletError('user', 'Conta não encontrada.');
  if (isExcluded(u)) throw new WalletError('excluded', 'Conta em autoexclusão.');
}

export function claimDaily(db, userId) {
  return tx(db, () => {
    assertCanClaim(db, userId);
    const p = profile(db, userId), day = dayOf(), offer = dailyOffer(p, day);
    if (!offer.available) throw new WalletError('daily', 'Já recolheste o bónus de hoje. Volta amanhã!');
    db.prepare('UPDATE social_profiles SET streak = ?, last_daily = ? WHERE user_id = ?').run(offer.streak, day, userId);
    const balance = move(db, userId, 'bonus', offer.amount, `D${day}`, `Bónus diário · dia ${offer.streak}`);
    return { amount: offer.amount, streak: offer.streak, balance };
  });
}

export function claimMission(db, userId, id) {
  return tx(db, () => {
    assertCanClaim(db, userId);
    const day = dayOf(), m = missionsFor(userId, day).find(x => x.id === id);
    if (!m) throw new WalletError('mission', 'Missão não encontrada.');
    const row = dailyRow(db, userId, day);
    if (row.claimed.includes(id)) throw new WalletError('mission', 'Esta missão já foi recolhida.');
    if (progressOf(row, m.type) < m.target) throw new WalletError('mission', 'Missão ainda por completar.');
    row.claimed.push(id);
    db.prepare('UPDATE social_daily SET claimed = ? WHERE user_id = ? AND day = ?').run(JSON.stringify(row.claimed), userId, day);
    const balance = move(db, userId, 'bonus', m.reward, `M${day}-${id}`, `Missão · ${m.title}`);
    addXp(db, userId, m.xp);
    return { amount: m.reward, balance };
  });
}

export function claimReward(db, userId, id) {
  return tx(db, () => {
    assertCanClaim(db, userId);
    const r = db.prepare('SELECT * FROM social_rewards WHERE id = ? AND user_id = ?').get(id, userId);
    if (!r) throw new WalletError('reward', 'Prémio não encontrado.');
    if (r.claimed_at) throw new WalletError('reward', 'Este prémio já foi recolhido.');
    db.prepare("UPDATE social_rewards SET claimed_at = datetime('now') WHERE id = ?").run(id);
    const balance = move(db, userId, 'bonus', r.amount, `S${id}`, r.note);
    return { amount: r.amount, kind: r.kind, balance };
  });
}

export function economy(db) {
  const j = loadJackpot(db);
  const sum = k => db.prepare("SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE kind = 'bonus' AND ref GLOB ?").get(k).s;
  return {
    wheel: { every: 8 * 3600e3, prizes: [100, 600, 200, 300, 100, 1500, 200, 400] }, // cêntimos, fatias com a mesma probabilidade
  jackpot: { pot: j.pot, hits: j.hits, paid: j.paid, contributed: Math.round(j.contributed) },
    bonuses: { daily: sum('D*'), missions: sum('M*'), rewards: sum('S*'), wheel: sum('RODA-*') },
  };
}
