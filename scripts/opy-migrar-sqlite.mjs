#!/usr/bin/env node
// S-05: ensaio (dry-run) da migração do community.json para SQLite. NÃO altera o banco de produção: lê um community.json (de preferência uma
// CÓPIA), grava um arquivo .sqlite à parte e confere que dá para reconstruir exatamente o mesmo JSON a partir dele.
//
// Uso:  node scripts/opy-migrar-sqlite.mjs <community.json> [saida.sqlite]
// Desenho (um passo seguro, sem reescrever o app): coleções grandes (contas, publicações, mensagens, ligações) viram uma tabela com
// uma linha por item (JSON do item + colunas de busca); o resto fica em kv(chave, json). Ordem dos itens e das chaves é preservada,
// então reconstruir = ler as tabelas na ordem. Um app futuro pode então gravar só as linhas que mudaram, em vez de 11 MB por ação.
import { pathToFileURL } from 'node:url';
import { readFile, stat, rm } from 'node:fs/promises';

let DatabaseSync;
try { ({ DatabaseSync } = await import('node:sqlite')); }
catch { console.error('Este Node não tem node:sqlite (precisa do Node 22.13 ou mais novo, ou 22.5+ com --experimental-sqlite).'); process.exit(2); }

export const COLLECTIONS = {
  accounts: { table: 'accounts', cols: { id: i => i.id, username: i => i.username ?? null } },
  posts: { table: 'posts', cols: { id: i => i.id, author_id: i => i.authorId ?? null, created_at: i => i.createdAt ?? null } },
  dms: { table: 'dms', cols: { id: i => i.id, from_key: i => i.fromKey ?? null, to_key: i => i.toKey ?? null, created_at: i => i.createdAt ?? null } },
  stories: { table: 'stories', cols: { id: i => i.id, author_id: i => i.authorId ?? null } },
  communities: { table: 'communities', cols: { id: i => i.id } },
  market: { table: 'market', cols: { id: i => i.id, seller_id: i => i.sellerId ?? null } }
};

export function migrate(data, db) {
  db.exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;');
  db.exec('CREATE TABLE kv (key TEXT PRIMARY KEY, json TEXT NOT NULL, pos INTEGER NOT NULL)');
  for (const { table, cols } of Object.values(COLLECTIONS)) {
    db.exec(`CREATE TABLE ${table} (pos INTEGER PRIMARY KEY, ${Object.keys(cols).map(c => c + ' TEXT').join(', ')}, json TEXT NOT NULL)`);
    db.exec(`CREATE INDEX ${table}_id ON ${table}(id)`);
  }
  db.exec('BEGIN');
  let keyPos = 0;
  const counts = {};
  const putKv = db.prepare('INSERT INTO kv (key, json, pos) VALUES (?, ?, ?)');
  for (const [key, value] of Object.entries(data)) {
    const spec = COLLECTIONS[key];
    if (spec && Array.isArray(value)) {
      const names = Object.keys(spec.cols);
      const insert = db.prepare(`INSERT INTO ${spec.table} (pos, ${names.join(', ')}, json) VALUES (?, ${names.map(() => '?').join(', ')}, ?)`);
      value.forEach((item, pos) => insert.run(pos, ...names.map(n => { const v = spec.cols[n](item); return v == null ? null : String(v); }), JSON.stringify(item)));
      putKv.run(`__collection:${key}`, JSON.stringify({ n: value.length }), keyPos++);
      counts[key] = value.length;
    } else { putKv.run(key, JSON.stringify(value), keyPos++); counts[key] = Array.isArray(value) ? value.length : typeof value === 'object' && value ? Object.keys(value).length : 1; }
  }
  db.exec('COMMIT');
  return counts;
}

export function rebuild(db) {
  const out = {};
  for (const row of db.prepare('SELECT key, json FROM kv ORDER BY pos').all()) {
    const m = /^__collection:(.+)$/.exec(row.key);
    if (m) out[m[1]] = db.prepare(`SELECT json FROM ${COLLECTIONS[m[1]].table} ORDER BY pos`).all().map(r => JSON.parse(r.json));
    else out[row.key] = JSON.parse(row.json);
  }
  return out;
}

// ---------- Esqueleto relacional (MEGA-UTAC1, Frente E): scripts/schema.sql com users, posts e dms ----------
// Não substitui o ensaio acima (que segue sendo a conferência de ida e volta); prepara a próxima fase, em que o app grava só as
// linhas que mudam. migrateRelational() leva contas, publicações e DMs do community.json para as tabelas do schema.sql;
// o que ainda não é coluna vai para extra_json. Nada aqui roda na produção.
export const SCHEMA_URL = new URL('./schema.sql', import.meta.url);
export async function applySchema(db) { db.exec(await readFile(SCHEMA_URL, 'utf8')); }
const stripKey = k => typeof k === 'string' && k.startsWith('id:') ? k.slice(3) : (k ?? null);
const rest = (item, used) => JSON.stringify(Object.fromEntries(Object.entries(item).filter(([k]) => !used.includes(k))));
export function migrateRelational(data, db) {
  const out = { users: 0, posts: 0, dms: 0, ignorados: { posts: 0, dms: 0 } };
  const ids = new Set();
  db.exec('BEGIN');
  try {
    const u = db.prepare('INSERT INTO users (id, username, name, password_hash, google_key, role, created_at, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const a of data.accounts || []) {
      const hash = typeof a.password === 'string' ? a.password : a.password?.hash ?? null;
      u.run(a.id, a.username, a.name ?? '', hash, a.googleKey || null, ['admin', 'moderator'].includes(a.role) ? a.role : '', a.createdAt ?? 0,
        rest(a, ['id', 'username', 'name', 'password', 'googleKey', 'role', 'createdAt']));
      ids.add(a.id); out.users++;
    }
    const p = db.prepare('INSERT INTO posts (id, author_id, text, audience, community_id, created_at, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const x of data.posts || []) {
      if (!x?.id) { out.ignorados.posts++; continue; }
      p.run(x.id, ids.has(x.authorId) ? x.authorId : null, x.text ?? '', x.audience || 'public', x.communityId || null, x.createdAt ?? 0,
        rest(x, ['id', 'authorId', 'text', 'audience', 'communityId', 'createdAt']));
      out.posts++;
    }
    const d = db.prepare('INSERT INTO dms (id, from_id, to_id, client_id, text, created_at, extra_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const m of data.dms || []) {
      const from = stripKey(m.fromKey), to = stripKey(m.toKey);
      if (!m?.id || !ids.has(from) || !ids.has(to)) { out.ignorados.dms++; continue; }   // DM órfã (conta já excluída) não entra
      d.run(m.id, from, to, m.clientId || null, m.text ?? '', m.createdAt ?? 0, rest(m, ['id', 'fromKey', 'toKey', 'clientId', 'text', 'createdAt']));
      out.dms++;
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return out;
}

if (process.argv[2] === '--schema') {
  // Confere o esqueleto: aplica o schema.sql num arquivo vazio e lista as tabelas. Opcional: um community.json de TESTE como 4.º argumento.
  const target = process.argv[3] || `${process.env.TMPDIR || process.env.TEMP || '/tmp'}/opy-schema-${Date.now()}.sqlite`;
  await rm(target, { force: true });
  const db = new DatabaseSync(target);
  await applySchema(db);
  const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(r => r.name);
  const itens = process.argv[4] ? migrateRelational(JSON.parse(await readFile(process.argv[4], 'utf8')), db) : null;
  const fk = db.prepare('PRAGMA foreign_key_check').all().length;
  db.close();
  console.log(JSON.stringify({ sqlite: target, tabelas, itens, violacoesFk: fk }, null, 2));
  process.exit(0);
}

// SEG4 do UTAC5: `file://${argv[1]}` nunca casa no Windows (C:\\... vs file:///C:/...), o que fazia o ensaio de
// migração sair com exit 0 e stdout vazio — verde vacuoso. pathToFileURL compara como deve.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [source, target = `${process.env.TMPDIR || '/tmp'}/opy-dryrun-${Date.now()}.sqlite`] = process.argv.slice(2);
  if (!source) { console.error('Uso: node scripts/opy-migrar-sqlite.mjs <community.json> [saida.sqlite]'); process.exit(2); }
  const t0 = Date.now();
  const raw = await readFile(source, 'utf8');
  const data = JSON.parse(raw);
  await rm(target, { force: true });
  const db = new DatabaseSync(target);
  const counts = migrate(data, db);
  const t1 = Date.now();
  const back = rebuild(db);
  const t2 = Date.now();
  const same = JSON.stringify(back) === JSON.stringify(data);
  const integrity = db.prepare('PRAGMA integrity_check').get();
  db.close();
  const size = (await stat(target)).size;
  console.log(JSON.stringify({ origem: source, bytesOrigem: raw.length, sqlite: target, bytesSqlite: size, migrarMs: t1 - t0, reconstruirMs: t2 - t1, idêntico: same, integrity: Object.values(integrity)[0], itens: counts }, null, 2));
  process.exit(same ? 0 : 1);
}
