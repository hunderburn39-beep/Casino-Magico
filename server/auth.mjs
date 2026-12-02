// Contas e sessões: palavras-passe com scrypt, tokens aleatórios guardados em hash.
import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { WalletError } from './wallet.mjs';

const SESSION_DAYS = 7;
const sha = s => createHash('sha256').update(s).digest('hex');

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export function checkPassword(pw, stored) {
  const [, saltHex, keyHex] = stored.split('$');
  const key = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

export function register(db, { email, name, password, adult }, adminEmail) {
  email = String(email || '').trim();
  name = String(name || '').trim().slice(0, 60);
  if (!EMAIL.test(email)) throw new WalletError('email', 'Email inválido.');
  if (name.length < 2) throw new WalletError('name', 'Indica o teu nome.');
  if (typeof password !== 'string' || password.length < 8) throw new WalletError('password', 'A palavra-passe precisa de pelo menos 8 caracteres.');
  if (adult !== true) throw new WalletError('adult', 'Tens de confirmar que tens 18 anos ou mais.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new WalletError('exists', 'Já existe uma conta com este email.');
  const isAdmin = adminEmail && email.toLowerCase() === adminEmail.toLowerCase() ? 1 : 0;
  const r = db.prepare('INSERT INTO users (email, name, pass_hash, is_admin) VALUES (?,?,?,?)')
    .run(email, name, hashPassword(password), isAdmin);
  return Number(r.lastInsertRowid);
}

export function login(db, email, password) {
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').trim());
  // Mesmo custo de cálculo quando a conta não existe (não revelar emails).
  const ok = u ? checkPassword(String(password || ''), u.pass_hash) : (hashPassword('x'), false);
  if (!ok) throw new WalletError('login', 'Email ou palavra-passe incorretos.');
  return u.id;
}

export function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha(token), userId, expires);
  return { token, maxAge: SESSION_DAYS * 86400 };
}

export function sessionUser(db, token) {
  if (!token) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(token), new Date().toISOString());
  return row || null;
}

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
}
