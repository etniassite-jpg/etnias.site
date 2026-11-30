-- Esqueleto relacional do Opy (MEGA-UTAC1, Frente E). NÃO é aplicado em produção por este commit.
-- Destino da próxima fase do docs/PLANO-SQLITE.md: sair do community.json único para tabelas com uma linha por item.
-- Convenções:
--  * IDs continuam os UUID atuais (TEXT), para a migração ser 1:1 com o community.json.
--  * Datas em milissegundos desde 1970 (INTEGER), como no JSON (createdAt = Date.now()).
--  * extra_json guarda os campos do item que ainda não viraram coluna: nada se perde na ida e volta.
--  * Excluir uma conta (LGPD) apaga em cascata as publicações e as mensagens dela (ON DELETE CASCADE).
-- Aplicar num arquivo vazio para conferir: node scripts/opy-migrar-sqlite.mjs --schema [saida.sqlite]

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,                -- account.id (UUID)
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT,                            -- account.password (bcrypt); nulo em conta só-Google
  google_key    TEXT UNIQUE,                     -- account.googleKey (HMAC do e-mail), nunca o e-mail em claro
  role          TEXT NOT NULL DEFAULT '' CHECK (role IN ('', 'admin', 'moderator')),
  created_at    INTEGER NOT NULL,
  extra_json    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))
);

CREATE TABLE IF NOT EXISTS posts (
  id           TEXT PRIMARY KEY,                 -- post.id
  author_id    TEXT REFERENCES users(id) ON DELETE CASCADE,  -- nulo em publicações importadas sem conta
  text         TEXT NOT NULL DEFAULT '',
  audience     TEXT NOT NULL DEFAULT 'public',
  community_id TEXT,
  created_at   INTEGER NOT NULL,
  extra_json   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- reações, comentários, mídia…
);
CREATE INDEX IF NOT EXISTS posts_author  ON posts(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_created ON posts(created_at DESC);

CREATE TABLE IF NOT EXISTS dms (
  id         TEXT PRIMARY KEY,                   -- dm.id
  from_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- dm.fromKey sem o prefixo "id:"
  to_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- dm.toKey sem o prefixo "id:"
  client_id  TEXT,
  text       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- mídia, figurinha, resposta…
);
CREATE INDEX IF NOT EXISTS dms_pair    ON dms(from_id, to_id, created_at);
CREATE INDEX IF NOT EXISTS dms_inbox   ON dms(to_id, created_at);
