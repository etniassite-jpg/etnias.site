-- UTAC 038.3 (Fase 1): tabelas relacionais do núcleo, ao lado do JSON em list_items. Leva o user_version de 1 para 2.
-- Corre dentro da transação de migrations.mjs: não pôr BEGIN, COMMIT nem PRAGMA aqui.
--
-- O list_items continua a ser a fonte da verdade. Os triggers abaixo mantêm estas tabelas iguais a ele na MESMA
-- transação de cada escrita, também quando quem escreve é o código antigo (volta de um deploy sobre o banco já migrado).
--
-- Regra desta fase: nada aqui pode fazer falhar uma escrita que o list_items aceita. Por isso as chaves são as do
-- list_items (item_id) ou a posição, e não há UNIQUE, NOT NULL nem REFERENCES sobre valores que vêm do JSON.
-- Dentro dos triggers é DELETE + INSERT, e não ON CONFLICT: o INSERT OR REPLACE de fora impõe a política de conflito dele.
-- Contas: só colunas públicas. Senha, e-mail, telefone e sessões ficam apenas no JSON.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY, pos INTEGER, username TEXT, name TEXT, status TEXT, created_at INTEGER
);
CREATE INDEX idx_accounts_username ON accounts (username);

CREATE TABLE posts (
  id TEXT PRIMARY KEY, pos INTEGER, author_id TEXT, author TEXT, text TEXT, audience TEXT, community_id TEXT, page_id TEXT,
  created_at INTEGER
);
CREATE INDEX idx_posts_author ON posts (author_id, created_at);
CREATE INDEX idx_posts_community ON posts (community_id, created_at);

-- Comentários vivem dentro do post: a chave é (post, posição), porque o id vem do JSON e pode faltar ou repetir.
CREATE TABLE comments (
  post_id TEXT, pos INTEGER, id TEXT, parent_id TEXT, author_key TEXT, author TEXT, text TEXT, created_at INTEGER,
  PRIMARY KEY (post_id, pos)
);
CREATE INDEX idx_comments_author ON comments (author_key, created_at);

CREATE TABLE dms (
  id TEXT PRIMARY KEY, pos INTEGER, from_key TEXT, to_key TEXT, text TEXT, reply_to TEXT, deleted INTEGER, created_at INTEGER
);
CREATE INDEX idx_dms_from ON dms (from_key, created_at);
CREATE INDEX idx_dms_to ON dms (to_key, created_at);

CREATE TABLE chat_groups (
  id TEXT PRIMARY KEY, pos INTEGER, name TEXT, description TEXT, created_by TEXT, community_id TEXT, event_id TEXT, page_id TEXT
);
CREATE INDEX idx_chat_groups_community ON chat_groups (community_id);

-- Carga inicial.
INSERT INTO accounts SELECT item_id, pos, json_extract(json, '$.username'), json_extract(json, '$.name'),
  json_extract(json, '$.status'), json_extract(json, '$.createdAt') FROM list_items WHERE collection = 'accounts';
INSERT INTO posts SELECT item_id, pos, json_extract(json, '$.authorId'), json_extract(json, '$.author'), json_extract(json, '$.text'),
  json_extract(json, '$.audience'), json_extract(json, '$.communityId'), json_extract(json, '$.pageId'), json_extract(json, '$.createdAt')
  FROM list_items WHERE collection = 'posts';
INSERT INTO comments SELECT l.item_id, c.key, json_extract(c.value, '$.id'), json_extract(c.value, '$.parentId'),
  json_extract(c.value, '$.authorKey'), json_extract(c.value, '$.author'), json_extract(c.value, '$.text'), json_extract(c.value, '$.createdAt')
  FROM list_items l, json_each(l.json, '$.comments') c
  WHERE l.collection = 'posts' AND json_type(l.json, '$.comments') = 'array' AND c.type = 'object';
INSERT INTO dms SELECT item_id, pos, json_extract(json, '$.fromKey'), json_extract(json, '$.toKey'), json_extract(json, '$.text'),
  json_extract(json, '$.replyTo'), json_extract(json, '$.deleted'), json_extract(json, '$.createdAt') FROM list_items WHERE collection = 'dms';
INSERT INTO chat_groups SELECT item_id, pos, json_extract(json, '$.name'), json_extract(json, '$.description'), json_extract(json, '$.createdBy'),
  json_extract(json, '$.communityId'), json_extract(json, '$.eventId'), json_extract(json, '$.pageId') FROM list_items WHERE collection = 'chatGroups';

-- accounts
CREATE TRIGGER core_accounts_ins AFTER INSERT ON list_items WHEN NEW.collection = 'accounts' AND json_valid(NEW.json) BEGIN
  DELETE FROM accounts WHERE id = NEW.item_id;
  INSERT INTO accounts VALUES (NEW.item_id, NEW.pos, json_extract(NEW.json, '$.username'), json_extract(NEW.json, '$.name'),
    json_extract(NEW.json, '$.status'), json_extract(NEW.json, '$.createdAt'));
END;
CREATE TRIGGER core_accounts_upd AFTER UPDATE OF json ON list_items WHEN NEW.collection = 'accounts' AND json_valid(NEW.json) BEGIN
  INSERT OR IGNORE INTO accounts (id, pos) VALUES (NEW.item_id, NEW.pos);
  UPDATE accounts SET username = json_extract(NEW.json, '$.username'), name = json_extract(NEW.json, '$.name'),
    status = json_extract(NEW.json, '$.status'), created_at = json_extract(NEW.json, '$.createdAt') WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_accounts_pos AFTER UPDATE OF pos ON list_items WHEN NEW.collection = 'accounts' BEGIN
  UPDATE accounts SET pos = NEW.pos WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_accounts_del AFTER DELETE ON list_items WHEN OLD.collection = 'accounts' BEGIN
  DELETE FROM accounts WHERE id = OLD.item_id;
END;

-- posts e os seus comentários
CREATE TRIGGER core_posts_ins AFTER INSERT ON list_items WHEN NEW.collection = 'posts' AND json_valid(NEW.json) BEGIN
  DELETE FROM posts WHERE id = NEW.item_id;
  DELETE FROM comments WHERE post_id = NEW.item_id;
  INSERT INTO posts VALUES (NEW.item_id, NEW.pos, json_extract(NEW.json, '$.authorId'), json_extract(NEW.json, '$.author'),
    json_extract(NEW.json, '$.text'), json_extract(NEW.json, '$.audience'), json_extract(NEW.json, '$.communityId'),
    json_extract(NEW.json, '$.pageId'), json_extract(NEW.json, '$.createdAt'));
  INSERT INTO comments SELECT NEW.item_id, c.key, json_extract(c.value, '$.id'), json_extract(c.value, '$.parentId'),
    json_extract(c.value, '$.authorKey'), json_extract(c.value, '$.author'), json_extract(c.value, '$.text'), json_extract(c.value, '$.createdAt')
    FROM json_each(NEW.json, '$.comments') c WHERE json_type(NEW.json, '$.comments') = 'array' AND c.type = 'object';
END;
CREATE TRIGGER core_posts_upd AFTER UPDATE OF json ON list_items WHEN NEW.collection = 'posts' AND json_valid(NEW.json) BEGIN
  INSERT OR IGNORE INTO posts (id, pos) VALUES (NEW.item_id, NEW.pos);
  UPDATE posts SET author_id = json_extract(NEW.json, '$.authorId'), author = json_extract(NEW.json, '$.author'),
    text = json_extract(NEW.json, '$.text'), audience = json_extract(NEW.json, '$.audience'),
    community_id = json_extract(NEW.json, '$.communityId'), page_id = json_extract(NEW.json, '$.pageId'),
    created_at = json_extract(NEW.json, '$.createdAt') WHERE id = NEW.item_id;
  DELETE FROM comments WHERE post_id = NEW.item_id;
  INSERT INTO comments SELECT NEW.item_id, c.key, json_extract(c.value, '$.id'), json_extract(c.value, '$.parentId'),
    json_extract(c.value, '$.authorKey'), json_extract(c.value, '$.author'), json_extract(c.value, '$.text'), json_extract(c.value, '$.createdAt')
    FROM json_each(NEW.json, '$.comments') c WHERE json_type(NEW.json, '$.comments') = 'array' AND c.type = 'object';
END;
CREATE TRIGGER core_posts_pos AFTER UPDATE OF pos ON list_items WHEN NEW.collection = 'posts' BEGIN
  UPDATE posts SET pos = NEW.pos WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_posts_del AFTER DELETE ON list_items WHEN OLD.collection = 'posts' BEGIN
  DELETE FROM posts WHERE id = OLD.item_id;
  DELETE FROM comments WHERE post_id = OLD.item_id;
END;

-- dms
CREATE TRIGGER core_dms_ins AFTER INSERT ON list_items WHEN NEW.collection = 'dms' AND json_valid(NEW.json) BEGIN
  DELETE FROM dms WHERE id = NEW.item_id;
  INSERT INTO dms VALUES (NEW.item_id, NEW.pos, json_extract(NEW.json, '$.fromKey'), json_extract(NEW.json, '$.toKey'),
    json_extract(NEW.json, '$.text'), json_extract(NEW.json, '$.replyTo'), json_extract(NEW.json, '$.deleted'), json_extract(NEW.json, '$.createdAt'));
END;
CREATE TRIGGER core_dms_upd AFTER UPDATE OF json ON list_items WHEN NEW.collection = 'dms' AND json_valid(NEW.json) BEGIN
  INSERT OR IGNORE INTO dms (id, pos) VALUES (NEW.item_id, NEW.pos);
  UPDATE dms SET from_key = json_extract(NEW.json, '$.fromKey'), to_key = json_extract(NEW.json, '$.toKey'),
    text = json_extract(NEW.json, '$.text'), reply_to = json_extract(NEW.json, '$.replyTo'),
    deleted = json_extract(NEW.json, '$.deleted'), created_at = json_extract(NEW.json, '$.createdAt') WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_dms_pos AFTER UPDATE OF pos ON list_items WHEN NEW.collection = 'dms' BEGIN
  UPDATE dms SET pos = NEW.pos WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_dms_del AFTER DELETE ON list_items WHEN OLD.collection = 'dms' BEGIN
  DELETE FROM dms WHERE id = OLD.item_id;
END;

-- chat_groups (os membros ficam no JSON; tabela própria só na Fase 2)
CREATE TRIGGER core_chat_groups_ins AFTER INSERT ON list_items WHEN NEW.collection = 'chatGroups' AND json_valid(NEW.json) BEGIN
  DELETE FROM chat_groups WHERE id = NEW.item_id;
  INSERT INTO chat_groups VALUES (NEW.item_id, NEW.pos, json_extract(NEW.json, '$.name'), json_extract(NEW.json, '$.description'),
    json_extract(NEW.json, '$.createdBy'), json_extract(NEW.json, '$.communityId'), json_extract(NEW.json, '$.eventId'), json_extract(NEW.json, '$.pageId'));
END;
CREATE TRIGGER core_chat_groups_upd AFTER UPDATE OF json ON list_items WHEN NEW.collection = 'chatGroups' AND json_valid(NEW.json) BEGIN
  INSERT OR IGNORE INTO chat_groups (id, pos) VALUES (NEW.item_id, NEW.pos);
  UPDATE chat_groups SET name = json_extract(NEW.json, '$.name'), description = json_extract(NEW.json, '$.description'),
    created_by = json_extract(NEW.json, '$.createdBy'), community_id = json_extract(NEW.json, '$.communityId'),
    event_id = json_extract(NEW.json, '$.eventId'), page_id = json_extract(NEW.json, '$.pageId') WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_chat_groups_pos AFTER UPDATE OF pos ON list_items WHEN NEW.collection = 'chatGroups' BEGIN
  UPDATE chat_groups SET pos = NEW.pos WHERE id = NEW.item_id;
END;
CREATE TRIGGER core_chat_groups_del AFTER DELETE ON list_items WHEN OLD.collection = 'chatGroups' BEGIN
  DELETE FROM chat_groups WHERE id = OLD.item_id;
END;

-- O SQLite só lê JSON até 1000 níveis; o JSON.stringify não tem esse limite. Uma linha dessas grava-se na mesma e sai das
-- tabelas; volta a entrar quando for legível (o INSERT OR IGNORE dos _upd). Até lá, no arranque seguinte a conferência falha
-- e a leitura fica no JSON.
CREATE TRIGGER core_ilegivel_ins AFTER INSERT ON list_items WHEN NOT json_valid(NEW.json) BEGIN
  DELETE FROM accounts WHERE NEW.collection = 'accounts' AND id = NEW.item_id;
  DELETE FROM posts WHERE NEW.collection = 'posts' AND id = NEW.item_id;
  DELETE FROM comments WHERE NEW.collection = 'posts' AND post_id = NEW.item_id;
  DELETE FROM dms WHERE NEW.collection = 'dms' AND id = NEW.item_id;
  DELETE FROM chat_groups WHERE NEW.collection = 'chatGroups' AND id = NEW.item_id;
END;
CREATE TRIGGER core_ilegivel_upd AFTER UPDATE OF json ON list_items WHEN NOT json_valid(NEW.json) BEGIN
  DELETE FROM accounts WHERE NEW.collection = 'accounts' AND id = NEW.item_id;
  DELETE FROM posts WHERE NEW.collection = 'posts' AND id = NEW.item_id;
  DELETE FROM comments WHERE NEW.collection = 'posts' AND post_id = NEW.item_id;
  DELETE FROM dms WHERE NEW.collection = 'dms' AND id = NEW.item_id;
  DELETE FROM chat_groups WHERE NEW.collection = 'chatGroups' AND id = NEW.item_id;
END;
