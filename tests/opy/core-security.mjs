// MEGA-UTAC1 — fundação e segurança: sanitização XSS, admin por ID, @ reservado, exclusão LGPD completa e esqueleto SQLite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeText, sanitizeBody } from '../../preview/server/sanitize.mjs';
import { roleOf, log } from '../../preview/server/admin.mjs';
import { usernameCheck } from '../../preview/server/extras.mjs';
import { purgeAccount } from '../../preview/server/lgpd.mjs';

test('XSS: <script>, on*= e javascript: são neutralizados (inclusive codificados e aninhados)', () => {
  const ataques = [
    '<script>alert(1)</script>oi',
    '<img src=x onerror=alert(1)>oi',
    '<a href="javascript:alert(1)">oi</a>',
    '&lt;script&gt;alert(1)&lt;/script&gt;oi',
    '<scr<script>ipt>alert(1)</script>oi',
    'javajavascript:script:alert(1)',
    '" onclick="alert(1)',
    '<svg onload=alert(1)>',
    '<iframe src="data:text/html,<script>alert(1)</script>"></iframe>oi',
    'JaVaScRiPt :alert(1)',
    '<script>alert(1)',
    'javascript&colon;alert(1)',
    '&#106;avascript&#58;alert(1)',
    '&#x6A;avascript&#x3A;alert(1)'
  ];
  // Decodificador independente do sanitize.mjs (o navegador decodifica entidades dentro de href="…").
  const browserDecode = s => s.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&colon;/gi, ':').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
  for (const a of ataques) {
    const s0 = sanitizeText(a);
    for (const s of [s0, browserDecode(s0)]) {
    // Tokenizer HTML: só abre tag "<" seguido IMEDIATAMENTE de letra, "/", "!" ou "?".
    assert.doesNotMatch(s, /<[a-z!/?]/i, `sobrou tag em ${JSON.stringify(a)} → ${JSON.stringify(s)}`);
    assert.doesNotMatch(s, /(?:java|vb)\s*script\s*:/i, `sobrou esquema em ${JSON.stringify(a)} → ${JSON.stringify(s)}`);
    assert.doesNotMatch(s, /\bon[a-z]{3,}\s*=/i, `sobrou handler em ${JSON.stringify(a)} → ${JSON.stringify(s)}`);
    }
  }
});

test('XSS: texto comum passa intacto (controle positivo)', () => {
  for (const ok of ['a < b e c > d', 'te amo <3', 'Tom &amp; Jerry', 'Tom & Jerry', 'Olá, povo Guarani! 🌱', 'linha 1\nlinha 2', 'one=1, only=2', 'https://etnias.site/p/1', '']) {
    assert.equal(sanitizeText(ok), ok);
  }
  assert.equal(sanitizeText(42), 42);
});

test('XSS: o corpo da ação é limpo em profundidade, mas senhas, sinalização e mídia não são tocadas', () => {
  const body = { action: 'post', text: '<script>x()</script>Oi', poll: { options: ['<b>a</b>', 'b'] }, location: { city: '<img src=x onerror=1>SP' },
    password: 'a<b>c javascript:1', newPassword: '<x>', sdp: 'v=0 <tag>', offer: { sdp: '<o>' }, media: { data: 'data:image/png;base64,AAAA', name: '<b>f</b>.png' }, svg: '<svg/>' };
  sanitizeBody(body);
  assert.equal(body.text, 'Oi');
  assert.deepEqual(body.poll.options, ['a', 'b']);
  assert.equal(body.location.city, 'SP');
  assert.equal(body.media.name, 'f.png');
  assert.equal(body.password, 'a<b>c javascript:1');
  assert.equal(body.newPassword, '<x>');
  assert.equal(body.sdp, 'v=0 <tag>');
  assert.equal(body.offer.sdp, '<o>');
  assert.equal(body.media.data, 'data:image/png;base64,AAAA');
  assert.equal(body.svg, '<svg/>');
  assert.equal(Object.getPrototypeOf({}).polluted, undefined);
});

test('admin: decidido pelo ID (OPY_ADMIN_IDS), nunca pelo @', () => {
  const env = { OPY_ADMIN_IDS: 'id-chefe', OPY_ADMIN_USERNAMES: 'chefe' };
  assert.equal(roleOf({ id: 'id-chefe', username: 'qualquer' }, env), 'admin');
  // UTAC 038.1a (R18 A′): enquanto a VPS não tiver OPY_ADMIN_IDS, o @ de OPY_ADMIN_USERNAMES é fallback
  // aprovado — o painel não pode ficar trancado. Sem OPY_ADMIN_USERNAMES, quem pega o @ não vira admin.
  assert.equal(roleOf({ id: 'id-intruso', username: 'chefe' }, { OPY_ADMIN_IDS: 'id-chefe' }), '', 'sem USERNAMES, quem pega o @ do admin não vira admin');
  assert.equal(roleOf({ id: 'id-intruso', username: 'chefe' }, env), 'admin', 'fallback R18 A′ (AUD-04 fechado quando a VPS tiver OPY_ADMIN_IDS)');
  assert.equal(roleOf({ id: 'x', username: 'm', role: 'moderator' }, env), 'moderator');
  assert.equal(roleOf({ id: 'x', username: 'm', role: 'dono' }, env), '');
  assert.equal(roleOf({ username: 'chefe' }, { OPY_ADMIN_IDS: '' }), '');
  assert.equal(roleOf(null, env), '');
});

test('@ reservado: bloqueado no cadastro comum; a equipa do servidor pode usá-lo (main, 7006d08a)', () => {
  const prev = process.env.OPY_ADMIN_USERNAMES;
  process.env.OPY_ADMIN_USERNAMES = 'admin,suporte';
  try {
    const state = { accounts: [] };
    // UTAC 038.1a: extras.mjs fica byte-a-byte igual à main (`&& !staff.includes(username)`) —
    // por isso a equipa listada em OPY_ADMIN_USERNAMES pode registar o @ reservado; o resto, não.
    assert.equal(usernameCheck(state, null, 'suporte').ok, true, 'staff do servidor pode usar o @ reservado');
    assert.equal(usernameCheck(state, null, 'ana_nova').ok, true);
    delete process.env.OPY_ADMIN_USERNAMES;
    assert.equal(usernameCheck(state, null, 'admin').ok, false, 'fora da equipa, @ reservado é recusado');
  } finally { if (prev === undefined) delete process.env.OPY_ADMIN_USERNAMES; else process.env.OPY_ADMIN_USERNAMES = prev; }
});

test('LGPD: exclusão apaga páginas, registros, pedidos à IARA, histórico de @ e anonimiza o log pelo ID do moderador', () => {
  const A = 'a0000000-0000-4000-8000-0000000000a1', B = 'a0000000-0000-4000-8000-0000000000b2';
  const AV = 'c0000000-0000-4000-8000-000000000001', CV = 'c0000000-0000-4000-8000-000000000002';
  const state = {
    accounts: [{ id: A, name: 'Ana', username: 'ana' }, { id: B, name: 'Beto', username: 'beto' }],
    pages: [
      { id: 'pg1', ownerId: A, avatarId: AV, coverId: CV, followers: [], roles: {}, events: [] },
      { id: 'pg2', ownerId: B, followers: [{ id: A, at: 1 }, { id: B, at: 2 }], roles: { [A]: 'admin' }, events: [{ id: 'e', going: [A, B], createdBy: A }] }
    ],
    submissions: [{ id: 's1', authorId: A, author: 'Ana' }, { id: 's2', authorId: B, author: 'Beto' }],
    iaraTickets: [{ id: 't1', ownerId: A }, { id: 't2', ownerId: B }],
    usernameHistory: [{ username: 'ana_velha', accountId: A, changedAt: 1 }, { username: 'beto_velho', accountId: B, changedAt: 1 }],
    adminLog: []
  };
  log(state, state.accounts[0], 'Publicação removida', 'Beto', 'spam');
  log(state, state.accounts[1], 'Conta reativada', 'Ana', 'ok');
  const r = purgeAccount(state, A);
  assert.deepEqual(state.pages.map(p => p.id), ['pg2']);
  assert.deepEqual(state.pages[0].followers.map(f => f.id), [B]);
  assert.equal(state.pages[0].roles[A], undefined);
  assert.deepEqual(state.pages[0].events[0].going, [B]);
  assert.equal(state.pages[0].events[0].createdBy, '');
  assert.ok(r.mediaIds.includes(AV) && r.mediaIds.includes(CV), 'avatar e capa da página vão para apagar');
  assert.deepEqual(state.submissions.map(s => s.id), ['s2']);
  assert.deepEqual(state.iaraTickets.map(t => t.id), ['t2']);
  assert.deepEqual(state.usernameHistory.map(h => h.accountId), [B]);
  assert.equal(state.adminLog[0].by, '');
  assert.equal(state.adminLog[0].byName, 'Conta excluída');
  assert.equal(state.adminLog[1].by, 'id:' + B, 'o log de quem não foi excluído fica igual');
  assert.equal(state.adminLog[1].target, 'Conta excluída');
  assert.doesNotMatch(JSON.stringify(state), new RegExp(A), 'nenhum rastro do ID excluído');
});

test('SQLite: schema.sql cria users/posts/dms e migrateRelational leva os dados com FK e cascata', async t => {
  let DatabaseSync;
  try { ({ DatabaseSync } = await import('node:sqlite')); } catch { t.skip('node:sqlite indisponível'); return; }
  const { applySchema, migrateRelational } = await import('../../scripts/opy-migrar-sqlite.mjs');
  const db = new DatabaseSync(':memory:');
  await applySchema(db);
  const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r => r.name);
  // Lista exata virou "contém": o UTAC1.1 (Frente C) estendeu o schema com as 11 tabelas de UTAC3/UTAC4 — a lista completa é
  // verificada em tests/opy/utac1-1.mjs. Aqui basta garantir que o esqueleto original continua a ser criado.
  for (const t of ['dms', 'posts', 'users']) assert.ok(tabelas.includes(t), `falta a tabela ${t}`);
  const data = {
    accounts: [{ id: 'u1', username: 'ana', name: 'Ana', password: '$2b$hash', createdAt: 1, bio: 'oi' }, { id: 'u2', username: 'beto', name: 'Beto', role: 'admin', createdAt: 2 }],
    posts: [{ id: 'p1', authorId: 'u1', text: 'Olá', createdAt: 3, comments: [] }, { id: 'p2', authorId: 'sumiu', text: 'legado', createdAt: 4 }],
    dms: [{ id: 'd1', fromKey: 'id:u1', toKey: 'id:u2', text: 'oi', createdAt: 5 }, { id: 'd2', fromKey: 'id:u1', toKey: 'id:zz', text: 'órfã', createdAt: 6 }]
  };
  const out = migrateRelational(data, db);
  assert.deepEqual(out, { users: 2, posts: 2, dms: 1, ignorados: { posts: 0, dms: 1 } });
  assert.equal(JSON.parse(db.prepare("SELECT extra_json FROM users WHERE id='u1'").get().extra_json).bio, 'oi');
  assert.equal(db.prepare("SELECT author_id FROM posts WHERE id='p2'").get().author_id, null);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  db.exec("DELETE FROM users WHERE id='u1'");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM posts WHERE author_id='u1'").get().n, 0, 'cascata LGPD nas publicações');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM dms').get().n, 0, 'cascata LGPD nas DMs');
  assert.throws(() => db.exec("INSERT INTO users (id, username, created_at) VALUES ('u9', 'BETO', 1)"), /UNIQUE/, '@ único sem diferenciar maiúsculas');
  db.close();
});

// ---------- SEG4 (validador adversarial do MEGA-UTAC1): defeitos achados no 202086f0 ----------
import { readFileSync } from 'node:fs';
const repoFile = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('XSS (SEG4): a limpeza é linear — "<script" repetido sem fechar não congela o servidor (ReDoS)', () => {
  // No 202086f0, 224 KB de "<script" levavam ~21 s (quadrático); o corpo de quem não entrou aceita 64 KB e o de quem entrou ~55 MB.
  for (const ataque of ['<script'.repeat(20000), '<script>'.repeat(20000), '<style x'.repeat(20000), '<iframe src=a>'.repeat(10000)]) {
    const t0 = performance.now();
    const s = sanitizeText(ataque);
    const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${ataque.slice(0, 9)}… x${ataque.length} levou ${ms.toFixed(0)} ms`);
    assert.doesNotMatch(s, /<[a-z!/?]/i);
  }
  // O comportamento continua o mesmo: bloco fechado sai com o conteúdo; bloco aberto sem fim leva o resto; texto fora fica.
  assert.equal(sanitizeText('a<script>x()</script>b<style>p{}</style>c'), 'abc');
  assert.equal(sanitizeText('antes<script>alert(1)'), 'antes');
  assert.equal(sanitizeText('<SCRIPT >x</ script >ok'), 'ok');
  assert.equal(sanitizeText('<scriptx>oi'), 'oi');
});

test('XSS (SEG4): a senha nova da troca de senha (body.next) não é alterada — senão a pessoa não entra mais', () => {
  // Login lê body.password (não limpo); a troca gravava body.next limpo: "Nova<senha2026" virava "Nova< senha2026".
  const body = { action: 'password_change', current: 'Atual<senha1', next: 'Nova<senha2026 onabc=1' };
  sanitizeBody(body);
  assert.equal(body.next, 'Nova<senha2026 onabc=1');
  assert.equal(body.current, 'Atual<senha1');
});

test('admin (SEG4): o compose da VPS repassa OPY_ADMIN_IDS ao container (sem isso a gestão perde o papel no deploy)', () => {
  const compose = repoFile('deploy/opy/compose.yaml');
  assert.match(compose, /^\s+OPY_ADMIN_IDS: \$\{OPY_ADMIN_IDS:-\}\s*$/m);
});

test('PHP (SEG4): o gatilho e a carga do kill switch não sobrevivem em outras cópias (getUserProfileSessionID, autoload_real)', () => {
  const files = ['public_html/assets/includes/functions_two.php', 'public_html/assets/libraries/DB/vendor/composer/autoload_real.php',
    'public_html/assets/libraries/DB/vendor/joshcam/mysqli-database-class/MySQL-Maria.php', 'public_html/assets/includes/functions_general.php'];
  for (const f of files) {
    const src = repoFile(f);
    assert.doesNotMatch(src, /Li9zb3VyY2VzL3NlcnZlci5waHA|setSQLType|UEhOamNtbHdkRDVr|Wmw5MA==/, `${f} ainda lê/escreve sources/server.php`);
  }
  // As funções continuam definidas: app_start.php e a linha 3 do autoload_real.php as chamam (remover daria fatal error).
  assert.match(repoFile(files[0]), /function getUserProfileSessionID\(\) \{\s*return false;\s*\}/);
  assert.match(repoFile(files[1]), /function composerRequire60bcbf6306fdeb83c78ecf96a45a2c2f2\(\$fileName = '', \$file = ''\)\s*\{\s*\}/);
});

test('LGPD (SEG4): progresso de trilhas, silenciados, sugestões dispensadas, denúncias e resoluções não guardam o ID excluído', () => {
  const A = 'a0000000-0000-4000-8000-0000000000a1', B = 'a0000000-0000-4000-8000-0000000000b2';
  const state = {
    accounts: [{ id: A, name: 'Ana', username: 'ana' }, { id: B, name: 'Beto', username: 'beto' }],
    trilhaProgress: { [A]: { t1: ['l1'] }, [B]: { t1: [] } },
    dismissedSuggestions: { [A]: ['id:' + B], [B]: ['id:' + A, 'id:c'] },
    mutes: { ['id:' + A]: ['id:' + B], ['id:' + B]: ['id:' + A, 'id:c'] },
    chatReports: [{ id: 'r1', authorKey: 'id:' + A, messageId: 'm1', reason: 'x' }, { id: 'r2', authorKey: 'id:' + B, messageId: 'm2', reason: 'y' }],
    communityReports: [{ id: 'r3', authorKey: 'id:' + A, communityId: 'c1', reason: 'x' }],
    storyReports: [{ id: 'r4', authorKey: 'id:' + B, targetKey: 'id:' + A, excerpt: 'texto do story da Ana' }, { id: 'r5', authorKey: 'id:' + A, targetKey: 'id:' + B, excerpt: 'do Beto' }],
    adminResolutions: { 'chat:r2': { status: 'resolvido', by: 'id:' + A, byName: 'Ana', at: 1 }, ['blocks:id:' + A + ':3']: { status: 'resolvido', by: 'id:' + B, byName: 'Beto', at: 2 } }
  };
  purgeAccount(state, A);
  assert.deepEqual(Object.keys(state.trilhaProgress), [B]);
  assert.deepEqual(state.dismissedSuggestions, { [B]: ['id:c'] });
  assert.deepEqual(state.mutes, { ['id:' + B]: ['id:c'] });
  assert.deepEqual(state.chatReports.map(r => [r.id, r.authorKey]), [['r1', ''], ['r2', 'id:' + B]], 'a denúncia fica para a moderação, sem o autor');
  assert.equal(state.communityReports[0].authorKey, '');
  assert.deepEqual(state.storyReports.map(r => r.id), ['r5'], 'denúncia sobre story da pessoa excluída (com excerto) sai');
  assert.equal(state.storyReports[0].authorKey, '');
  assert.deepEqual(state.adminResolutions['chat:r2'], { status: 'resolvido', by: '', byName: 'Conta excluída', at: 1 });
  assert.equal(state.adminResolutions['blocks:id:' + A + ':3'], undefined);
  assert.doesNotMatch(JSON.stringify(state), new RegExp(A), 'nenhum rastro do ID excluído');
  assert.doesNotMatch(JSON.stringify(state), /Ana/, 'nenhum rastro do nome excluído');
});
