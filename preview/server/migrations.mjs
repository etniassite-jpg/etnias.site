// UTAC 038.3: migrações do community.sqlite, guiadas pelo PRAGMA user_version (que é transacional: o ROLLBACK repõe-o).
//   0 = banco de antes deste arquivo (o código nunca gravava o user_version)
//   1 = kv_root / list_items / map_entries / meta, criadas no ensureDb do sqlite-store
//   2 = tabelas relacionais do núcleo (0001_normalize_core.sql)
// Os .sql ficam em preview/server porque é essa a pasta que o publicar.sh envia e que o Dockerfile copia.
import { readFileSync } from 'node:fs';

export const SCHEMA_VERSION = 2;
const MIGRATIONS = [{ to: 2, file: '0001_normalize_core.sql' }];

export const userVersion = db => db.prepare('PRAGMA user_version').get().user_version;

// Linhas de cada tabela e as que o JSON diz que devia ter. Não leva dados de pessoas: só contagens.
export function coreCounts(db) {
  const n = sql => db.prepare(sql).get().n;
  const list = (table, collection) => ({ rows: n(`SELECT COUNT(*) AS n FROM ${table}`), json: n(`SELECT COUNT(*) AS n FROM list_items WHERE collection = '${collection}'`) });
  return {
    accounts: list('accounts', 'accounts'),
    posts: list('posts', 'posts'),
    comments: { rows: n('SELECT COUNT(*) AS n FROM comments'), json: n(`SELECT COUNT(*) AS n FROM list_items l, json_each(l.json, '$.comments') c
      WHERE l.collection = 'posts' AND json_type(l.json, '$.comments') = 'array' AND c.type = 'object'`) },
    dms: list('dms', 'dms'),
    chatGroups: list('chat_groups', 'chatGroups')
  };
}
export const countsMatch = counts => Object.values(counts).every(c => c.rows === c.json);
export const countsText = counts => Object.entries(counts).map(([k, c]) => `${k}=${c.rows}/${c.json}`).join(' ');

// Aplica o que falta numa única transação. Falha em qualquer passo: ROLLBACK, o user_version não sobe, e o erro segue.
export function migrate(db, { migrations = MIGRATIONS, readSql = file => readFileSync(new URL(`./migrations/${file}`, import.meta.url), 'utf8') } = {}) {
  const target = migrations.reduce((max, m) => Math.max(max, m.to), 1);
  if (userVersion(db) >= target) return { from: userVersion(db), to: userVersion(db), counts: null };
  db.exec('BEGIN IMMEDIATE');
  try {
    // Relido já com o bloqueio de escrita: outro processo pode ter migrado entretanto.
    const from = userVersion(db);
    for (const m of migrations) if (m.to > from) db.exec(readSql(m.file));
    const counts = coreCounts(db);
    if (!countsMatch(counts)) throw new Error(`contagens não conferem (tabela/JSON): ${countsText(counts)}`);
    if (from < target) db.exec(`PRAGMA user_version = ${target}`);
    db.exec('COMMIT');
    return { from, to: Math.max(from, target), counts };
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}
