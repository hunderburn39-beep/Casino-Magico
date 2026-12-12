// Base de dados SQLite (node:sqlite, sem dependências externas).
// Todos os montantes são inteiros em cêntimos de crédito fictício.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
      daily_deposit_limit INTEGER,           -- NULL = sem limite pessoal
      excluded_until TEXT,                   -- autoexclusão (ISO)
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    -- Livro-razão: cada movimento de saldo fica registado aqui.
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL CHECK (kind IN ('deposit','withdrawal','withdrawal_refund','bet','win','bonus','adjust')),
      amount INTEGER NOT NULL,               -- positivo entra, negativo sai
      balance_after INTEGER NOT NULL,
      ref TEXT,                              -- ronda, pedido de levantamento, etc.
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS tx_user ON transactions(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS withdrawals (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      amount INTEGER NOT NULL CHECK (amount > 0),
      method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      decided_at TEXT
    );

    -- Rondas de jogo calculadas no servidor.
    CREATE TABLE IF NOT EXISTS rounds (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      game TEXT NOT NULL,
      client_round_id TEXT NOT NULL,
      bet INTEGER NOT NULL,
      win INTEGER NOT NULL,
      result TEXT NOT NULL,                  -- JSON com grelha e linhas
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, client_round_id)
    );

    -- Estado de jogo por cliente (free spins em curso, aposta escolhida, etc.).
    CREATE TABLE IF NOT EXISTS game_states (
      user_id INTEGER NOT NULL REFERENCES users(id),
      game TEXT NOT NULL,
      state TEXT NOT NULL,
      frac INTEGER NOT NULL DEFAULT 0,      -- resto abaixo de 1 cêntimo, nas unidades do jogo
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, game)
    );

    -- Dados partilhados por todos os jogadores de um jogo (ex.: cofre do Faraó).
    CREATE TABLE IF NOT EXISTS game_globals (
      game TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );

    -- Lobby social: nível, sequência do bónus diário, missões e prémios pendentes.
    CREATE TABLE IF NOT EXISTS social_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      xp INTEGER NOT NULL DEFAULT 0,
      xp_rem INTEGER NOT NULL DEFAULT 0,     -- cêntimos apostados que ainda não somam 1 XP
      streak INTEGER NOT NULL DEFAULT 0,
      last_daily TEXT                        -- dia (Lisboa) do último bónus diário
    );
    CREATE TABLE IF NOT EXISTS social_daily (
      user_id INTEGER NOT NULL REFERENCES users(id),
      day TEXT NOT NULL,
      spins INTEGER NOT NULL DEFAULT 0,
      wagered INTEGER NOT NULL DEFAULT 0,
      games TEXT NOT NULL DEFAULT '[]',
      claimed TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (user_id, day)
    );
    CREATE TABLE IF NOT EXISTS social_rewards (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL CHECK (kind IN ('jackpot','level')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      claimed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS social_rewards_user ON social_rewards(user_id, claimed_at);

    -- RGS: sessões de jogo abertas pelo lançamento (token temporário por jogo).
    CREATE TABLE IF NOT EXISTS game_sessions (
      id INTEGER PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      game TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_used TEXT,
      ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS game_sessions_user ON game_sessions(user_id, game);

    -- RGS: API de carteira (débito/crédito/anulação) idempotente por tx_id.
    CREATE TABLE IF NOT EXISTS wallet_ops (
      tx_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      op TEXT NOT NULL CHECK (op IN ('debit','credit','rollback')),
      amount INTEGER NOT NULL,
      round_id TEXT,
      game TEXT,
      ref_tx_id TEXT,                        -- débito anulado (rollback)
      balance_after INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS wallet_ops_round ON wallet_ops(user_id, round_id);
    CREATE INDEX IF NOT EXISTS wallet_ops_ref ON wallet_ops(ref_tx_id);

    -- Gestão dos jogos pelo site (painel de administração).
    CREATE TABLE IF NOT EXISTS game_settings (
      game TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // Colunas acrescentadas depois: bases antigas recebem-nas aqui.
  for (const [t, c] of [['social_profiles', 'last_wheel TEXT'], ['social_profiles', "favorites TEXT NOT NULL DEFAULT '[]'"], ['transactions', 'session_id INTEGER']]) {
    try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch { /* já existe */ }
  }
  return db;
}

// Executa fn dentro de uma transação exclusiva (evita corridas no saldo).
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
