// UTAC 038.3: leitura dupla das tabelas do núcleo. Uma consulta sai das tabelas relacionais quando elas estão boas e do
// estado JSON quando não estão (migração falhada, motor json ou Vercel), com o MESMO formato de linha nos dois casos.
// Diferenças conhecidas, a resolver antes de uma rota depender delas (UTAC 038.3, SEG-4): pelo SQL o texto é cortado num \u0000,
// meio par Unicode vira U+FFFD, um createdAt em texto numérico vira número um item sem id traz a
// chave do list_items, um filtro {created_at:'10'} também casa com 10, e falta a linha com JSON de mais de 1000 níveis até reiniciar.
const text = v => v === undefined || v === null ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? String(+v) : String(v);
const int = v => v === undefined || v === null ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? +v : v;

const COLUMNS = {
  accounts: { username: ['username', text], name: ['name', text], status: ['status', text], created_at: ['createdAt', int] },
  posts: { author_id: ['authorId', text], author: ['author', text], text: ['text', text], audience: ['audience', text], community_id: ['communityId', text], page_id: ['pageId', text], created_at: ['createdAt', int] },
  comments: { id: ['id', text], parent_id: ['parentId', text], author_key: ['authorKey', text], author: ['author', text], text: ['text', text], created_at: ['createdAt', int] },
  dms: { from_key: ['fromKey', text], to_key: ['toKey', text], text: ['text', text], reply_to: ['replyTo', text], deleted: ['deleted', int], created_at: ['createdAt', int] },
  chatGroups: { name: ['name', text], description: ['description', text], created_by: ['createdBy', text], community_id: ['communityId', text], event_id: ['eventId', text], page_id: ['pageId', text] }
};
const SQL_TABLE = { accounts: 'accounts', posts: 'posts', comments: 'comments', dms: 'dms', chatGroups: 'chat_groups' };
const keyColumns = table => table === 'comments' ? ['post_id'] : ['id'];
const columnsOf = table => [...keyColumns(table), ...Object.keys(COLUMNS[table])];
const project = (table, item) => Object.fromEntries(Object.entries(COLUMNS[table]).map(([col, [key, cast]]) => [col, cast(item?.[key])]));

function check(table, where) {
  if (!Object.hasOwn(COLUMNS, table)) throw new Error(`Tabela desconhecida: ${table}`);
  for (const [col, v] of Object.entries(where)) {
    if (!columnsOf(table).includes(col)) throw new Error(`Coluna desconhecida em ${table}: ${col}`);
    if (v !== null && typeof v !== 'string' && !Number.isFinite(v)) throw new Error(`Filtro inválido em ${table}.${col}`);
  }
}

export function coreRowsFromState(state, table, where = {}) {
  check(table, where);
  const rows = table === 'comments'
    ? (state.posts || []).flatMap(p => (Array.isArray(p?.comments) ? p.comments : []).filter(c => c && typeof c === 'object' && !Array.isArray(c)).map(c => ({ post_id: text(p.id), ...project(table, c) })))
    : (state[table] || []).map(item => ({ id: text(item?.id), ...project(table, item) }));
  return rows.filter(row => Object.entries(where).every(([col, v]) => row[col] === v));
}

export function coreRowsFromDb(db, table, where = {}) {
  check(table, where);
  const cols = Object.keys(where), t = SQL_TABLE[table];
  const order = table === 'comments' ? '(SELECT p.pos FROM posts p WHERE p.id = comments.post_id), pos' : 'pos';
  return db.prepare(`SELECT ${columnsOf(table).join(', ')} FROM ${t}${cols.length ? ` WHERE ${cols.map(c => `${c} IS ?`).join(' AND ')}` : ''} ORDER BY ${order}`)
    .all(...cols.map(c => where[c])).map(row => ({ ...row }));
}
