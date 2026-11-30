-- Esqueleto relacional do Opy (MEGA-UTAC1 Frente E; estendido no UTAC1.1 Frente C). NÃO é aplicado em produção por este commit.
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

-- ---------------------------------------------------------------------------------------------------------------------
-- UTAC1.1 (Frente C): as coleções que os MEGA-UTAC3/4 acrescentaram ao state. Os nomes das colunas seguem o CÓDIGO, não o
-- envelope do UTAC: eventos usam starts_at/ends_at (events.mjs), os estados são os do domínio em português
-- (pendente/aprovado/recusado; pendente/pago/recusado/expirado/estornado) e a capa de filme é cover {id,kind,name}.
-- Nada aqui roda em produção: é o destino do docs/PLANO-SQLITE.md.
-- ---------------------------------------------------------------------------------------------------------------------

-- Mercado: anúncio de pessoa física. photos é o JSON [{id,kind,name}] (até 10), como no state.market.
CREATE TABLE IF NOT EXISTS market (
  id          TEXT PRIMARY KEY,                  -- market[].id
  seller_id   TEXT REFERENCES users(id) ON DELETE CASCADE,   -- market[].sellerId
  title       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price       TEXT NOT NULL DEFAULT '',          -- preço como o código grava: TEXTO livre ("120", "A combinar") — SEG4
  price_cents INTEGER,                           -- quando o anúncio trouxer valor numérico (ordenação futura)
  category    TEXT NOT NULL DEFAULT '',
  location    TEXT NOT NULL DEFAULT '',
  photos      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(photos)),
  status      TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'vendido', 'expirado')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT 0,
  expires_at  INTEGER NOT NULL DEFAULT 0,        -- expiração do anúncio (UTAC4)
  sold_at     INTEGER NOT NULL DEFAULT 0,
  expired_at  INTEGER NOT NULL DEFAULT 0,
  extra_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- reviews, condição, trocas…
);
CREATE INDEX IF NOT EXISTS market_seller  ON market(seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS market_status  ON market(status, expires_at);

-- Eventos de membro (events.mjs). Sem capa: o modelo é título, descrição, local e datas.
CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,                  -- events[].id
  creator_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  location    TEXT NOT NULL DEFAULT '',
  starts_at   INTEGER NOT NULL,                  -- events[].startsAt
  ends_at     INTEGER NOT NULL DEFAULT 0,        -- events[].endsAt (0 = sem término)
  status      TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovado', 'recusado')),
  review_note TEXT NOT NULL DEFAULT '',          -- motivo da recusa, visível a quem criou
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT 0,
  extra_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))
);
CREATE INDEX IF NOT EXISTS events_creator ON events(creator_id, starts_at);
CREATE INDEX IF NOT EXISTS events_status  ON events(status, starts_at);

-- Filmes de membro (filmes.mjs). A capa é cover {id,kind,name}: guarda-se o id da mídia.
CREATE TABLE IF NOT EXISTS films (
  id         TEXT PRIMARY KEY,
  creator_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT '',
  synopsis   TEXT NOT NULL DEFAULT '',
  year       INTEGER NOT NULL,
  cover_id   TEXT,                               -- films[].cover.id (mídia opcional)
  video_url  TEXT NOT NULL DEFAULT '',           -- só https, sem credenciais (videoLink)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))
);
CREATE INDEX IF NOT EXISTS films_creator ON films(creator_id, created_at DESC);

-- Pagamentos (pagamentos.mjs): compra no Mercado e contribuição em Coletas. O estado é o do domínio, não o inglês.
CREATE TABLE IF NOT EXISTS payments (
  id             TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL UNIQUE,           -- payments[].transactionId (idempotência do webhook)
  payer_id       TEXT REFERENCES users(id) ON DELETE CASCADE,
  target_type    TEXT NOT NULL CHECK (target_type IN ('mercado', 'coletas')),
  target_id      TEXT NOT NULL,                  -- market[].id ou campanha de Coletas
  amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
  method         TEXT NOT NULL CHECK (method IN ('pix', 'cartao')),
  status         TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'recusado', 'expirado', 'estornado')),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL DEFAULT 0,
  paid_at        INTEGER NOT NULL DEFAULT 0,
  extra_json     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- histórico de estados, pix, cartão
);
CREATE INDEX IF NOT EXISTS payments_payer  ON payments(payer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_target ON payments(target_type, target_id);
CREATE INDEX IF NOT EXISTS payments_status ON payments(status);

-- Páginas (pages.mjs): perfil institucional com dono, papéis, seguidores e eventos próprios.
CREATE TABLE IF NOT EXISTS pages (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  avatar_id   TEXT,
  cover_id    TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT 0,
  extra_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- roles, followers, events, telefone, site, cidade
);
CREATE INDEX IF NOT EXISTS pages_owner ON pages(owner_id);

-- Registros de homologação (submissions): data é o formulário inteiro, em JSON.
CREATE TABLE IF NOT EXISTS submissions (
  id         TEXT PRIMARY KEY,
  author_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL DEFAULT '',
  data       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  status     TEXT NOT NULL DEFAULT 'pendente',
  created_at INTEGER NOT NULL,
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))
);
CREATE INDEX IF NOT EXISTS submissions_author ON submissions(author_id, created_at DESC);

-- Pedidos à IARA (iara.mjs): cada pedido aberto por uma pessoa. Colunas iguais às do código (description/protocol/
-- 'aguardando_equipe'): o SEG4 apanhou subject/body/'aberto' que não existem em lado nenhum do servidor.
CREATE TABLE IF NOT EXISTS iara_tickets (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT REFERENCES users(id) ON DELETE CASCADE,
  protocol   TEXT UNIQUE,                       -- NULL repetido e permitido; '' nao seria (SEG4-2)    -- "IARA-<uuid em maiúsculas>"
  description TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'aguardando_equipe',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- triagem automática
);
CREATE INDEX IF NOT EXISTS iara_owner ON iara_tickets(owner_id, created_at DESC);

-- Histórico de @ (usernameHistory): quem usou qual nome e quando. A PK inclui changed_at (SEG4): sem ela, voltar a um @
-- antigo depois do período de retenção rebentava com UNIQUE constraint — o código grava uma linha por troca.
CREATE TABLE IF NOT EXISTS username_history (
  account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username   TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, username, changed_at)
);

-- Registro de transparência (adminLog): autor como "id:<uuid>", alvo como nome. Sobrevive à exclusão da conta, sem nome.
CREATE TABLE IF NOT EXISTS admin_log (
  id         TEXT PRIMARY KEY,
  by_key     TEXT NOT NULL DEFAULT '',           -- adminLog[].by ("id:<uuid>")
  by_name    TEXT NOT NULL DEFAULT '',
  target     TEXT NOT NULL DEFAULT '',
  action     TEXT NOT NULL DEFAULT '',
  reason     TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,                   -- adminLog[].at
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))   -- excerpt…
);
CREATE INDEX IF NOT EXISTS admin_log_at ON admin_log(created_at DESC);

-- Comentários (UTAC3: cada um pode trazer fotos e figurinha). media e sticker são JSON, como no state.
CREATE TABLE IF NOT EXISTS comments (
  id         TEXT PRIMARY KEY,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id  TEXT REFERENCES users(id) ON DELETE CASCADE,   -- comments[].authorKey sem o prefixo "id:"
  author_key TEXT NOT NULL DEFAULT '',                      -- comments[].authorKey como está no JSON
  author     TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL DEFAULT '',
  media      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(media)),      -- [{id,kind,name}]
  sticker    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(sticker)),    -- {id,mediaId,name}
  parent_id  TEXT,
  created_at INTEGER NOT NULL,
  extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json))  -- likes, mentions, editedAt
);
CREATE INDEX IF NOT EXISTS comments_post   ON comments(post_id, created_at);
CREATE INDEX IF NOT EXISTS comments_author ON comments(author_id);

-- Catálogo de mídia: uma linha por arquivo. bytes é REFERÊNCIA (o conteúdo vive no blob), não o binário.
CREATE TABLE IF NOT EXISTS media (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL DEFAULT '',        -- image | video | audio | file
  name         TEXT NOT NULL DEFAULT '',        -- nome original; aparece em alt text e no download
  content_type TEXT NOT NULL DEFAULT '',
  bytes        INTEGER NOT NULL DEFAULT 0,      -- tamanho do arquivo, não o arquivo
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS media_created ON media(created_at DESC);
