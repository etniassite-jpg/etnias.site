// UTAC 038.3 (Fase 1): tabelas relacionais do núcleo no community.sqlite. O que tem de ser verdade:
// a migração é atómica, repetível e não toca no JSON; cada escrita chega às tabelas na mesma transação, também a do código
// antigo; nenhuma escrita que o list_items aceita passa a falhar; e a leitura dupla devolve o mesmo pelos dois caminhos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteStore } from '../../preview/server/sqlite-store.mjs';
import { migrate, userVersion, coreCounts, countsMatch, SCHEMA_VERSION } from '../../preview/server/migrations.mjs';
import { coreRowsFromDb, coreRowsFromState } from '../../preview/server/core-tables.mjs';

const TABLES = ['accounts', 'posts', 'comments', 'dms', 'chatGroups'];
const seed = () => ({
  version: 2,
  accounts: [
    { id: 'a1', username: 'ana', name: 'Ana', password: 'SEGREDO-HASH', googleKey: 'ana@exemplo.test', phone: '+5511999990000', sessions: [{ id: 'SEGREDO-SESSAO' }], createdAt: 10 },
    { id: 'a2', username: 'beto', name: 'Beto', status: 'approved', createdAt: 20 }
  ],
  posts: [
    { id: 'p1', authorId: 'a1', author: 'Ana', text: 'Olá "aspas" \' e 🪶', audience: 'public', communityId: 'c9', pageId: 'pg1', createdAt: 100, comments: [
      { id: 'k1', authorKey: 'id:a2', author: 'Beto', text: 'um', createdAt: 101 }, { id: 'k2', parentId: 'k1', authorKey: 'id:a1', author: 'Ana', text: 'dois', createdAt: 102 }] },
    { id: 'p2', author: 'Acervo', text: 'sem authorId nem comments', createdAt: 90 }
  ],
  dms: [{ id: 'm1', fromKey: 'id:a1', toKey: 'id:a2', text: 'oi', replyTo: 'm0', createdAt: 200 }, { id: 'm2', fromKey: 'id:a2', toKey: 'group:g1', text: '', deleted: true, createdAt: 201 }],
  chatGroups: [{ id: 'g1', name: 'Roda', description: 'd', createdBy: 'id:a1', members: ['id:a1', 'id:a2'], communityId: 'c9', eventId: 'ev1', pageId: 'pg2' }],
  follows: { a1: ['id:a2'] }, calls: [{ id: 'x' }]
});
async function withDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'opy-0383-'));
  const stores = [];
  try { await fn(dir, init => { const s = createSqliteStore(dir, init || seed); stores.push(s); return s; }); }
  finally { for (const s of stores) s.close(); await rm(dir, { recursive: true, force: true }); }
}
const open = dir => new DatabaseSync(join(dir, 'community.sqlite'));
const CORE_SQL = ['accounts', 'posts', 'comments', 'dms', 'chat_groups'];
// Volta ao banco de antes do 038.3: sem tabelas nem triggers, com o user_version pedido.
function downgrade(db, version) {
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'core_%'").all()) db.exec(`DROP TRIGGER ${t.name}`);
  for (const t of CORE_SQL) db.exec(`DROP TABLE ${t}`);
  db.exec(`PRAGMA user_version = ${version}`);
}
const coreObjects = db => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'core_%' OR name IN ('accounts','posts','comments','dms','chat_groups')").all().length;
const dump = db => JSON.stringify(['kv_root', 'list_items', 'map_entries', 'meta'].map(t => db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()));
function same(db, state, msg = '') {
  for (const t of TABLES) assert.deepEqual(coreRowsFromDb(db, t), coreRowsFromState(state, t), `${t} ${msg}`);
  assert.ok(countsMatch(coreCounts(db)), `contagens ${msg}`);
}

for (const start of [0, 1]) test(`migração a partir do user_version ${start}: chega a 2, dados iguais, JSON intacto, repetir não muda nada`, () => withDir(async (dir, store) => {
  const s = store(); await s.readState(); s.close();
  const db = open(dir);
  try {
    downgrade(db, start);
    const before = dump(db);
    const r = migrate(db);
    assert.deepEqual([r.from, r.to, userVersion(db)], [start, 2, 2]);
    assert.equal(SCHEMA_VERSION, 2);
    assert.deepEqual(r.counts, { accounts: { rows: 2, json: 2 }, posts: { rows: 2, json: 2 }, comments: { rows: 2, json: 2 }, dms: { rows: 2, json: 2 }, chatGroups: { rows: 1, json: 1 } });
    assert.equal(dump(db), before, 'kv_root, list_items, map_entries e meta não mudam');
    same(db, seed());
    assert.deepEqual({ ...db.prepare("SELECT * FROM comments WHERE id = 'k2'").get() }, { post_id: 'p1', pos: 1, id: 'k2', parent_id: 'k1', author_key: 'id:a1', author: 'Ana', text: 'dois', created_at: 102 });
    assert.deepEqual({ ...db.prepare("SELECT * FROM dms WHERE id = 'm2'").get() }, { id: 'm2', pos: 1024, from_key: 'id:a2', to_key: 'group:g1', text: '', reply_to: null, deleted: 1, created_at: 201 });
    const rows = JSON.stringify(TABLES.map(t => coreRowsFromDb(db, t)));
    assert.deepEqual(migrate(db), { from: 2, to: 2, counts: null });
    assert.equal(JSON.stringify(TABLES.map(t => coreRowsFromDb(db, t))), rows);
  } finally { db.close(); }
}));

test('erro no meio da migração: tudo desfeito, o user_version não sobe; a migração boa entra depois', () => withDir(async (dir, store) => {
  const s = store(); await s.readState(); s.close();
  const db = open(dir);
  try {
    const good = readFileSync(new URL('../../preview/server/migrations/0001_normalize_core.sql', import.meta.url), 'utf8');
    const cases = { 'SQL inválido no fim': [`${good}\nINSERT INTO nao_existe VALUES (1);`, /nao_existe/], 'contagem que não confere': [`${good}\nDELETE FROM posts WHERE id = 'p2';`, /contagens não conferem/] };
    for (const [name, [sql, error]] of Object.entries(cases)) {
      if (userVersion(db) === 2) downgrade(db, 1);
      const before = dump(db);
      assert.throws(() => migrate(db, { readSql: () => sql }), error, name);
      assert.equal(userVersion(db), 1, name); assert.equal(coreObjects(db), 0, name); assert.equal(dump(db), before, name);
    }
    assert.equal(migrate(db).to, 2);
    same(db, seed());
  } finally { db.close(); }
}));

test('migração impossível não derruba o app: o estado lê e grava, e o readCore responde pelo JSON', async t => withDir(async (dir, store) => {
  const s1 = store(); await s1.readState(); s1.close();
  const db = open(dir); downgrade(db, 1); db.exec('CREATE TABLE posts (outra TEXT)'); db.close(); // choca com o CREATE TABLE posts
  const errors = []; t.mock.method(console, 'error', m => errors.push(String(m)));
  const s2 = store();
  await s2.transact(d => { d.posts.unshift({ id: 'p3', authorId: 'a2', text: 'novo', comments: [] }); });
  assert.equal(errors.length, 1); assert.match(errors[0], /ERRO migração do community\.sqlite desfeita \(user_version 1\)/);
  assert.deepEqual((await s2.readCore('posts', { author_id: 'a2' })).map(p => p.id), ['p3']);
}));

test('tabelas fora de sincronia no arranque: avisa e lê do JSON', async t => withDir(async (dir, store) => {
  const s1 = store(); await s1.readState(); s1.close();
  const db = open(dir); db.exec("DELETE FROM dms WHERE id = 'm1'"); db.close();
  const errors = []; t.mock.method(console, 'error', m => errors.push(String(m)));
  const s2 = store();
  assert.equal((await s2.readCore('dms')).length, 2);
  assert.match(errors.join(), /dms=1\/2.*fora de sincronia/);
}));

test('leitura dupla: filtros iguais pelos dois caminhos; sem dados privados nas tabelas; coluna ou tabela estranha é recusada', () => withDir(async (dir, store) => {
  const s = store(); const { data } = await s.readState();
  const db = open(dir);
  try {
    for (const [table, where] of [['posts', { author_id: 'a1' }], ['posts', { author_id: null }], ['comments', { post_id: 'p1' }], ['comments', { author_key: 'id:a2' }], ['dms', { from_key: 'id:a1', to_key: 'id:a2' }], ['accounts', { username: 'beto' }], ['chatGroups', { community_id: 'c9' }]]) {
      const rows = await s.readCore(table, where);
      assert.equal(rows.length, 1 + (where.post_id ? 1 : 0), `${table} ${JSON.stringify(where)}`);
      assert.deepEqual(rows, coreRowsFromState(data, table, where));
    }
    const all = JSON.stringify(CORE_SQL.map(t => db.prepare(`SELECT * FROM ${t}`).all()));
    for (const secret of ['SEGREDO-HASH', 'SEGREDO-SESSAO', 'ana@exemplo.test', '+5511999990000']) assert.ok(!all.includes(secret), secret);
    await assert.rejects(s.readCore('posts', { '1=1 --': 1 }), /Coluna desconhecida/);
    await assert.rejects(s.readCore('kv_root'), /Tabela desconhecida/);
  } finally { db.close(); }
}));

test('cada escrita chega às tabelas; erro na transação não deixa rasto', () => withDir(async (dir, store) => {
  const s = store(); await s.readState();
  const db = open(dir);
  const step = async (name, fn) => { await s.transact(fn); same(db, (await s.readState()).data, name); };
  try {
    await step('editar post', d => { d.posts[0].text = 'editado'; d.posts[0].audience = 'friends'; });
    await step('mudar todas as colunas', d => {
      Object.assign(d.accounts[1], { username: 'x1', name: 'x2', status: 'x3', createdAt: 1 });
      Object.assign(d.posts[0], { authorId: 'y1', author: 'y2', text: 'y3', audience: 'y4', communityId: 'y5', pageId: 'y6', createdAt: 2 });
      Object.assign(d.posts[0].comments[1], { parentId: 'z1', authorKey: 'z2', author: 'z3', text: 'z4', createdAt: 3 });
      Object.assign(d.dms[0], { fromKey: 'id:a1', toKey: 'w1', text: 'w2', replyTo: 'w3', deleted: true, createdAt: 4 });
      Object.assign(d.chatGroups[0], { name: 'v1', description: 'v2', createdBy: 'v3', communityId: 'v4', eventId: 'v5', pageId: 'v6' });
    });
    await step('comentários estranhos por edição', d => { d.posts[1].comments = [null, 'texto', { id: 'k0', text: 'bom' }]; });
    await step('comentar', d => { d.posts[1].comments = [{ id: 'k3', authorKey: 'id:a1', text: 'x', createdAt: 5 }]; });
    await step('apagar o comentário do meio', d => { d.posts[0].comments = d.posts[0].comments.filter(c => c.id !== 'k1'); });
    await step('publicar no topo', d => { d.posts.unshift({ id: 'p0', authorId: 'a2', text: 'topo', comments: [{ id: 'k9', text: 'y' }] }); });
    await step('reordenar (renumera pos)', d => { d.posts.reverse(); });
    await step('trocar o nome da conta', d => { d.accounts[1].name = 'Roberto'; });
    await step('apagar a mensagem', d => { d.dms[0].text = ''; d.dms[0].deleted = true; });
    await step('sair um post com comentários', d => { d.posts = d.posts.filter(p => p.id !== 'p1'); });
    await step('grupo novo e grupo fora', d => { d.chatGroups.push({ id: 'g2', name: 'Outro' }); d.chatGroups = d.chatGroups.filter(g => g.id !== 'g1'); });
    await step('apagar a conta e o que é dela', d => { d.accounts = d.accounts.filter(a => a.id !== 'a1'); d.dms = d.dms.filter(m => m.fromKey !== 'id:a1'); });
    const before = JSON.stringify(TABLES.map(t => coreRowsFromDb(db, t)));
    await assert.rejects(s.transact(d => { d.posts[0].text = 'NÃO'; throw new Error('proposital'); }), /proposital/);
    assert.equal(JSON.stringify(TABLES.map(t => coreRowsFromDb(db, t))), before);
    await step('esvaziar a coleção', d => { delete d.dms; d.dms = []; });
  } finally { db.close(); }
}));

test('código antigo sobre o banco migrado (volta de deploy): os mesmos comandos SQL mantêm as tabelas certas', () => withDir(async (dir, store) => {
  const s = store(); await s.readState(); s.close();
  const db = open(dir);
  try {
    // Os comandos do sqlite-store de antes do 038.3, que não sabe que as tabelas existem.
    const up = db.prepare('INSERT OR REPLACE INTO list_items (collection, item_id, pos, json) VALUES (?, ?, ?, ?)');
    up.run('posts', 'p1', 5, JSON.stringify({ id: 'p1', authorId: 'a2', text: 'substituído', comments: [{ id: 'z', text: 'só este' }] }));
    up.run('accounts', 'a3', 4096, JSON.stringify({ id: 'a3', username: 'caio', name: 'Caio' }));
    up.run('followEvents', 'f1', 0, JSON.stringify({ id: 'f1' }));
    db.prepare('DELETE FROM list_items WHERE collection = ? AND item_id = ?').run('dms', 'm1');
    db.prepare('DELETE FROM list_items WHERE collection = ?').run('chatGroups');
  } finally { db.close(); }
  const s2 = store(); const { data } = await s2.readState();
  const db2 = open(dir); try { same(db2, data); assert.equal((await s2.readCore('comments')).length, 1); } finally { db2.close(); }
}));

test('nenhum valor estranho no JSON faz falhar uma escrita que antes passava', () => withDir(async (dir, store) => {
  const s = store(); await s.readState();
  await s.transact(d => {
    d.posts.push({ id: 'e1', text: { objeto: 1 }, author: 5, createdAt: '2026-12-21T00:00:00Z', comments: 'não é lista' });
    d.posts.push({ id: 'e2', text: true, comments: { a: { id: 'x' } } }, { id: 'e3', comments: [null, 'texto', 7, [1], { text: 'sem id' }, { id: 'igual' }, { id: 'igual' }] });
    d.posts.push({ text: 'sem id' }, null, { id: 'e4', text: 'nulo \u0000 e meio par \ud83d', comments: null });
    d.accounts.push({ id: 'b1', username: 'ana' }, { id: 'b2' }, { id: 'a2', username: 'id repetido' });
    d.dms.push({ id: 'e5', deleted: false, createdAt: null });
  });
  s.close();
  const db = open(dir);
  try {
    assert.ok(countsMatch(coreCounts(db)), JSON.stringify(coreCounts(db)));
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM comments WHERE post_id = 'e3'").get().n, 3);
    downgrade(db, 1); assert.equal(migrate(db).to, 2, 'a carga inicial aceita os mesmos valores');
  } finally { db.close(); }
}));

test('300 escritas ao acaso: tabelas e JSON iguais em todas, e depois de reabrir', () => withDir(async (dir, store) => {
  let x = 20261221; const rnd = n => Math.floor((x = (x * 48271) % 2147483647) / 2147483647 * n); // bits altos: os baixos de um LCG repetem-se
  const s = store(); await s.readState();
  const db = open(dir); let id = 0;
  const keys = ['posts', 'accounts', 'dms', 'chatGroups'];
  try {
    for (let i = 0; i < 300; i++) {
      const col = keys[rnd(4)], op = rnd(8), n = ++id;
      await s.transact(d => {
        const list = d[col], at = list.length ? rnd(list.length) : 0, item = { id: `r${n}`, name: `n${n}`, text: `t${n}`, authorId: `a${rnd(3)}`, fromKey: `id:a${rnd(3)}`, createdAt: n };
        if (op === 0) list.push(item); else if (op === 1) list.unshift(item); else if (op === 2) list.splice(at, 0, item);
        else if (op === 3 && list.length) list.splice(at, 1); else if (op === 4) list.reverse();
        else if (op === 5 && list.length) list[at] = item; else if (op === 6 && list.length) { list[at].text = `u${n}`; list[at].name = `v${n}`; }
        else if (d.posts.length) { const p = d.posts[rnd(d.posts.length)]; p.comments ||= []; if (p.comments.length > 3) p.comments.shift(); p.comments.push({ id: `c${n}`, text: `c${n}`, authorKey: 'id:a1' }); }
      });
      same(db, (await s.readState()).data, `passo ${i} ${col} op ${op}`);
    }
  } finally { db.close(); }
  s.close();
  const s2 = store(); const { data } = await s2.readState(); const db2 = open(dir);
  try { same(db2, data, 'reaberto'); } finally { db2.close(); }
}));

test('a versão sobe dentro da transação, e quem perde a corrida não migra outra vez', () => withDir(async (dir, store) => {
  const s = store(); await s.readState(); s.close();
  const db = open(dir), other = open(dir), calls = [];
  // Entre a primeira leitura da versão e o bloqueio, outro processo migra.
  const race = other => ({ prepare: q => db.prepare(q), exec(q) { if (q.startsWith('BEGIN') && other) migrate(other); calls.push(q.slice(0, 24)); return db.exec(q); } });
  try {
    downgrade(db, 1);
    const lost = migrate(race(other));
    assert.deepEqual([lost.from, lost.to], [2, 2]); same(db, seed());
    downgrade(db, 1); calls.length = 0;
    migrate(race(null));
    assert.equal(calls[0], 'BEGIN IMMEDIATE'); assert.deepEqual(calls.slice(-2), ['PRAGMA user_version = 2', 'COMMIT']);
  } finally { db.close(); other.close(); }
}));

test('readCore lê mesmo do SQL, vê a escrita pendente, recua para o JSON se o SQL falhar e serve depois de close()', t => withDir(async (dir, store) => {
  const s1 = store(); await s1.readState(); s1.close();
  const db = open(dir); db.exec("UPDATE posts SET text = 'SÓ NO SQL' WHERE id = 'p2'"); db.close();
  const errors = []; t.mock.method(console, 'error', m => errors.push(String(m)));
  const s = store();
  assert.equal((await s.readCore('posts', { id: 'p2' }))[0].text, 'SÓ NO SQL');
  for (let i = 0; i < 5; i++) s.transact(d => { d.dms.push({ id: `q${i}`, fromKey: 'fila' }); });
  assert.equal((await s.readCore('dms', { from_key: 'fila' })).length, 5);
  await assert.rejects(s.readCore('posts', { id: undefined }), /Filtro inválido/);
  assert.equal(errors.length, 0);
  await s.transact(d => { d.accounts.push({ id: 'big', createdAt: 2 ** 53 + 2 }); }); // o node:sqlite recusa ler este inteiro
  assert.equal((await s.readCore('accounts')).length, 3); assert.match(errors[0], /respondido pelo JSON/);
  s.close();
  assert.equal((await s.readCore('posts')).length, 2);
}));

test('JSON com mais de 1000 níveis continua a gravar e sai das tabelas', async t => withDir(async (dir, store) => {
  const deep = () => { let v = 1; for (let i = 0; i < 1100; i++) v = [v]; return v; };
  const s = store(); await s.readState();
  await s.transact(d => { d.posts[0].x = deep(); d.dms.push({ id: 'f', x: deep() }); d.accounts[0].x = deep(); d.chatGroups[0].x = deep(); });
  s.close();
  const db = open(dir); try { assert.deepEqual(['accounts', 'posts', 'comments', 'dms', 'chat_groups'].map(x => db.prepare(`SELECT COUNT(*) AS n FROM ${x}`).get().n), [1, 1, 0, 2, 0]);
    db.prepare('INSERT OR REPLACE INTO list_items (collection, item_id, pos, json) VALUES (?, ?, ?, ?)').run('accounts', 'a2', 0, JSON.stringify({ id: 'a2', x: deep() }));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n, 0, 'substituída por uma ilegível: não fica a linha velha');
  } finally { db.close(); }
  const errors = []; t.mock.method(console, 'error', m => errors.push(String(m)));
  const s2 = store(); assert.equal((await s2.readCore('posts')).length, 2); assert.equal(errors.length, 1);
}));

test('linha ilegível, por escrita nova ou por edição, sai das tabelas e regressa quando volta a ser legível (4 coleções)', () => withDir(async (dir, store) => {
  const deep = () => { let v = 1; for (let i = 0; i < 1100; i++) v = [v]; return v; };
  const cols = ['accounts', 'posts', 'dms', 'chatGroups'];
  const s = store(); await s.readState();
  const db = open(dir), counts = () => coreCounts2(db);
  const coreCounts2 = d => CORE_SQL.map(t => d.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
  try {
    const before = counts();
    await s.transact(d => { for (const c of cols) d[c].push({ id: `novo-${c}`, x: deep() }); });
    assert.deepEqual(counts(), before, 'inserida ilegível: não entra');
    await s.transact(d => { for (const c of cols) for (const item of d[c]) item.x = deep(); });
    assert.deepEqual(counts(), [0, 0, 0, 0, 0], 'editada para ilegível: sai');
    await s.transact(d => { for (const c of cols) for (const item of d[c]) delete item.x; });
    same(db, (await s.readState()).data, 'legível outra vez');
    assert.deepEqual(counts(), [3, 3, 2, 3, 2]);
    // Mesmo id em duas coleções: tirar a linha de uma não pode tocar na outra.
    await s.transact(d => { d.dms.push({ id: 'a1', text: 'mesmo id da conta' }); });
    await s.transact(d => { d.dms.at(-1).x = deep(); });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE id = 'a1'").get().n, 1);
  } finally { db.close(); }
}));
