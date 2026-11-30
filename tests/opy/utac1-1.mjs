// UTAC1.1 — Fundação consolidada: LGPD cobre o que UTAC3/UTAC4 criaram, admin limpa foto de comentário, schema estendido,
// SKIP_KEYS auditado, sanitizeText com contexto de texto puro e script de migração histórica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { purgeAccount } from '../../preview/server/lgpd.mjs';
import { ownMediaIds, postMediaIds, orphanMediaIds, findPostMedia, commentMediaIds } from '../../preview/server/post-media.mjs';
import { adminAction } from '../../preview/server/admin.mjs';
import { sanitizeText, sanitizeBody, SKIP_KEYS, SIM_SANITIZE, isBinaryBlob } from '../../preview/server/sanitize.mjs';
import { plan, renderReport } from '../../scripts/opy-sanitize-historico.mjs';

const A = 'a0000000-0000-4000-8000-00000000000a', B = 'b0000000-0000-4000-8000-00000000000b';
const M = n => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const POST_PHOTO = M(1), COMMENT_PHOTO = M(2), OTHER_COMMENT_PHOTO = M(3), FILM_COVER = M(4), SHARED = M(5);

// Estado no formato que o UTAC3/UTAC4 deixam: comentário com foto, evento, filme com capa, pagamento.
const baseState = () => ({
  accounts: [{ id: A, name: 'Ana', username: 'ana', avatarId: M(10) }, { id: B, name: 'Beto', username: 'beto' }],
  posts: [
    { id: 'p1', authorId: A, text: 'post da Ana', media: { id: POST_PHOTO }, comments: [{ id: 'c1', authorKey: `id:${B}`, text: 'oi', media: [{ id: OTHER_COMMENT_PHOTO, kind: 'image', name: 'b.jpg' }] }] },
    { id: 'p2', authorId: B, text: 'post do Beto', comments: [
      { id: 'c2', authorKey: `id:${A}`, text: 'comentário com foto da Ana', media: [{ id: COMMENT_PHOTO, kind: 'image', name: 'a.jpg' }] },
      { id: 'c3', authorKey: `id:${B}`, text: 'meu', media: [{ id: SHARED, kind: 'image', name: 's.jpg' }] }
    ] }
  ],
  events: [{ id: 'e1', creatorId: A, title: 'evento da Ana', startsAt: 1, status: 'pendente' }, { id: 'e2', creatorId: B, title: 'do Beto', startsAt: 2, going: [A, B] }],
  films: [{ id: 'f1', creatorId: A, title: 'filme da Ana', year: 2020, cover: { id: FILM_COVER, kind: 'image', name: 'capa.jpg' } }, { id: 'f2', creatorId: B, title: 'do Beto' }],
  payments: [{ id: 'pay1', payerId: A, amountCents: 1000, status: 'pago', target: { type: 'mercado', id: 'm1' } }, { id: 'pay2', payerId: B, amountCents: 500, status: 'pendente' }],
  pages: [{ id: 'pg', ownerId: B, name: 'Página', events: [{ id: 'pe1', createdBy: A, going: [A] }] }],
  market: [{ id: 'm1', sellerId: A, title: 'Cesto', photos: [M(11)] }]
});

test('LGPD: apagar a conta leva a foto do comentário dela (dentro do post de outra pessoa)', () => {
  const s = baseState();
  const { mediaIds } = purgeAccount(s, A);
  assert.ok(mediaIds.includes(COMMENT_PHOTO), 'a foto do comentário da Ana tem de ir para a lista de remoção');
  const p2 = s.posts.find(p => p.id === 'p2');
  assert.deepEqual(p2.comments.map(c => c.id), ['c3'], 'o comentário dela sai, o do Beto fica');
  assert.equal(mediaIds.includes(SHARED), false, 'a foto do comentário do Beto não é dela');
});

test('LGPD: apagar a conta leva as fotos dos comentários da publicação dela (o post inteiro sai)', () => {
  const s = baseState();
  const { mediaIds } = purgeAccount(s, A);
  assert.ok(mediaIds.includes(POST_PHOTO) && mediaIds.includes(OTHER_COMMENT_PHOTO), 'sem o post não há a quem servir as fotos dos comentários');
  assert.equal(s.posts.some(p => p.id === 'p1'), false);
});

test('LGPD: eventos, filmes e pagamentos da pessoa saem; os dos outros ficam', () => {
  const s = baseState();
  const { mediaIds } = purgeAccount(s, A);
  assert.deepEqual(s.events.map(e => e.id), ['e2']);
  assert.deepEqual(s.events[0].going, [B], 'ela deixa de constar na lista de presença do evento do outro');
  assert.deepEqual(s.films.map(f => f.id), ['f2']);
  assert.ok(mediaIds.includes(FILM_COVER), 'a capa do filme dela vai para a remoção');
  assert.deepEqual(s.payments.map(p => p.id), ['pay2']);
});

test('LGPD: pages[].events[].createdBy é anonimizado (não fica o ID da pessoa excluída)', () => {
  const s = baseState();
  purgeAccount(s, A);
  assert.equal(s.pages[0].events[0].createdBy, '');
  assert.deepEqual(s.pages[0].events[0].going, []);
});

test('post-media: commentMediaIds é defensivo e orphanMediaIds reconhece comments.media', () => {
  assert.deepEqual(commentMediaIds(undefined), []);
  assert.deepEqual(commentMediaIds(null), []);
  assert.deepEqual(commentMediaIds([{ text: 'sem foto' }]), []);
  assert.deepEqual(commentMediaIds([{ media: [{ id: 'x' }, { id: 'y' }] }, { media: 'z' }, { media: { id: 'w' } }]), ['x', 'y'], 'só media[] conta; string/objeto solto não é o shape do UTAC3');
  const post = { id: 'p', media: { id: 'a' }, comments: [{ media: [{ id: 'b' }] }] };
  assert.deepEqual(postMediaIds(post).sort(), ['a', 'b']);
  assert.deepEqual(orphanMediaIds(post, []).sort(), ['a', 'b'], 'foto de comentário não pode ficar órfã ao apagar o post');
  assert.deepEqual(orphanMediaIds(post, [{ id: 'q', comments: [{ media: [{ id: 'b' }] }] }]), ['a'], 'foto usada no comentário de outro post fica');
  assert.equal(findPostMedia(post, 'b')?.id, 'b', '/api/media tem de servir a foto do comentário');
});

test('admin: apagar publicação devolve as fotos dos comentários para remoção', () => {
  const s = baseState();
  const admin = { id: 'z0000000-0000-4000-8000-00000000000z', name: 'Admin' };
  const env = { OPY_ADMIN_IDS: admin.id };
  const r = adminAction(s, admin, { action: 'admin_remove_post', postId: 'p1', reason: 'teste' }, env);
  assert.equal(s.posts.some(p => p.id === 'p1'), false);
  assert.ok(r.removedIds.includes(POST_PHOTO), 'a foto do post sai');
  assert.ok(r.removedIds.includes(OTHER_COMMENT_PHOTO), 'a foto do comentário do post sai também');
  assert.equal(r.removedIds.includes(SHARED), false, 'foto de outro post não é tocada');
});

test('sanitizeText(text): prosa legítima passa INTACTA', () => {
  for (const s of ['x<y', 'a < b', 'x<3', '2 < 3 < 4', 'Tom & Jerry', 'JavaScript: a linguagem', 'custo: R$ 5 < R$ 10']) {
    assert.equal(sanitizeText(s, 'text'), s, `não podia mexer em ${JSON.stringify(s)}`);
  }
});

test('sanitizeText(text): marcação ativa é neutralizada', () => {
  assert.equal(sanitizeText('<script>alert(1)</script>', 'text'), '');
  assert.equal(sanitizeText('<img src=x onerror=alert(1)>', 'text'), '');
  assert.equal(sanitizeText('javascript:alert(1)', 'text').includes('javascript:'), false);
  assert.equal(sanitizeText('javascript:', 'text'), '');
  assert.equal(sanitizeText('data:text/html,<b>x</b>', 'text').includes('data:text/html'), false);
  assert.equal(sanitizeText('<scr<script>ipt>alert(1)', 'text').includes('<script'), false);
  assert.equal(sanitizeText('&lt;script&gt;alert(1)&lt;/script&gt;', 'text').includes('<script'), false);
  assert.equal(sanitizeText('oi onclick=alert(1)', 'text').includes('onclick='), false);
  assert.equal(sanitizeText('JaVaScRiPt :alert(1)', 'text').toLowerCase().includes('script'), false);
});

test('sanitizeText() (atributo) mantém o comportamento XSS de antes', () => {
  const ataques = ['<script>alert(1)</script>oi', '<img src=x onerror=alert(1)>oi', '<a href="javascript:alert(1)">oi</a>',
    '&lt;script&gt;alert(1)&lt;/script&gt;oi', 'javajavascript:script:alert(1)', '" onclick="alert(1)', '<svg onload=alert(1)>',
    '<script>alert(1)', 'javascript&colon;alert(1)', '&#106;avascript&#58;alert(1)'];
  for (const a of ataques) {
    const out = sanitizeText(a);
    assert.equal(/<script/i.test(out), false, `sobrou <script em ${a}`);
    assert.equal(/on\w+\s*=/i.test(out), false, `sobrou handler em ${a}`);
    assert.equal(/javascript\s*:/i.test(out), false, `sobrou esquema em ${a}`);
  }
  assert.equal(sanitizeText('a < b'), 'a < b');
  assert.equal(sanitizeText('Tom & Jerry'), 'Tom & Jerry');
});

test('sanitizeText(atributo) ainda neutraliza "<" solto colado a letra (o modo texto não)', () => {
  assert.equal(sanitizeText('<scr'), '< scr');
  assert.equal(sanitizeText('<scr', 'text'), '<scr');
});

test('SKIP_KEYS: cada chave tem motivo e nenhuma colide com SIM_SANITIZE', () => {
  const motivoNoCodigo = readFileSync(new URL('../../preview/server/sanitize.mjs', import.meta.url), 'utf8').split('\n');
  const bloco = motivoNoCodigo.slice(motivoNoCodigo.findIndex(l => l.includes('export const SKIP_KEYS')), motivoNoCodigo.findIndex(l => l.includes('export const isBinaryBlob')));
  for (const k of SKIP_KEYS) assert.ok(bloco.some(l => l.includes(`'${k}'`) && l.includes('//')), `a chave ${k} não tem justificativa no código`);
  for (const k of SIM_SANITIZE) assert.equal(SKIP_KEYS.has(k), false, `${k} não pode estar em SKIP_KEYS`);
  for (const k of ['name', 'caption', 'alt']) assert.ok(SIM_SANITIZE.has(k));
});

test('SKIP_KEYS: nome e legenda de mídia SÃO sanitizados; base64 NÃO é corrompido', () => {
  const nome = sanitizeBody({ media: { id: 'x', kind: 'image', name: '<script>x</script>foto.jpg', caption: '<b>oi</b> a < b' } });
  assert.equal(nome.media.name.includes('<script'), false, 'nome vira alt text: tem de ser limpo');
  assert.equal(nome.media.caption, 'oi a < b', 'legenda é texto de pessoa: a tag sai, a prosa fica');
  const b64 = 'data:image/png;base64,' + 'A'.repeat(400);
  const bin = sanitizeBody({ media: { id: 'y', data: b64 } });
  assert.equal(bin.media.data, b64, 'base64 não pode ser tocado');
  const texto = sanitizeBody({ data: '<script>alert(1)</script>' });
  assert.equal(texto.data.includes('<script'), false, "'data' como texto de pessoa tem de ser limpo");
  assert.equal(isBinaryBlob(b64), true);
  assert.equal(isBinaryBlob('curto'), false);
});

test('sanitizeBody(textKeys): contexto texto puro só quando pedido', () => {
  const b1 = sanitizeBody({ text: 'x<y' });
  assert.equal(b1.text, 'x< y', 'sem textKeys, comportamento de antes');
  const b2 = sanitizeBody({ text: 'x<y' }, 0, new Set(['text']));
  assert.equal(b2.text, 'x<y', 'com textKeys, prosa passa intacta');
});

test('schema.sql compila e tem as 11 tabelas novas', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../scripts/schema.sql', import.meta.url), 'utf8'));
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  for (const t of ['market', 'events', 'films', 'payments', 'pages', 'submissions', 'iara_tickets', 'username_history', 'admin_log', 'comments', 'media', 'users', 'posts', 'dms']) {
    assert.ok(tables.includes(t), `falta a tabela ${t}`);
  }
  assert.equal(new Set(tables).size, tables.length, 'nenhuma tabela duplicada');
  // As colunas têm de ser as do código: eventos usam starts_at/ends_at; filmes guardam cover_id; pagamentos têm payer_id.
  const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(r => r.name);
  assert.ok(cols('events').includes('starts_at') && cols('events').includes('ends_at'));
  assert.ok(cols('films').includes('cover_id') && cols('films').includes('video_url'));
  assert.ok(cols('payments').includes('payer_id') && cols('payments').includes('transaction_id') && cols('payments').includes('amount_cents'));
  assert.ok(cols('comments').includes('media') && cols('comments').includes('sticker'));
  db.close();
});

test('script histórico: dry-run mede sem escrever e preserva prosa legítima', () => {
  const dir = mkdtempSync(join(tmpdir(), 'utac11-'));
  const input = join(dir, 'in.json');
  const output = join(dir, 'out.json');
  const state = {
    posts: [{ id: 'p', text: '<script>alert(1)</script>oi', comments: [{ text: 'a < b' }, { text: '<img src=x onerror=alert(1)>' }] }],
    dms: [{ text: 'mensagem limpa' }],
    accounts: [{ id: A, name: 'Ana <script>x</script>', bio: 'x<y', username: '<script>nao-tocar</script>' }]
  };
  writeFileSync(input, JSON.stringify(state), 'utf8');
  const result = plan(state);
  assert.equal(result.changes.length, 3, 'dois posts/comentários e o nome; bio e dms ficam intactos');
  assert.equal(result.data.accounts[0].bio, 'x<y');
  assert.equal(result.data.accounts[0].username, '<script>nao-tocar</script>', 'username não é tocado (tem validação própria)');
  assert.equal(result.data.dms[0].text, 'mensagem limpa');
  assert.ok(renderReport(result, input, false).includes('DRY-RUN'));
  // CLI: sem --apply não cria saída nenhuma.
  execFileSync(process.execPath, [new URL('../../scripts/opy-sanitize-historico.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '--input', input, '--output', output], { encoding: 'utf8' });
  assert.equal(existsSync(output), false, 'dry-run não pode escrever');
  // CLI: com --apply escreve a saída sanitizada.
  execFileSync(process.execPath, [new URL('../../scripts/opy-sanitize-historico.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '--input', input, '--output', output, '--apply'], { encoding: 'utf8' });
  const written = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(written.posts[0].text, 'oi');
  assert.equal(written.posts[0].comments[0].text, 'a < b');
  assert.equal(JSON.parse(readFileSync(input, 'utf8')).posts[0].text, '<script>alert(1)</script>oi', 'a entrada nunca é sobrescrita');
});

// ---------------------------------------------------------------------------------------------------------------------
// SEG4 (2.ª ronda): achados do validador adversarial. Cada teste reproduz o caso mínimo que ele entregou.
// ---------------------------------------------------------------------------------------------------------------------

test('LGPD (SEG4): groupCalls tem members OBJETO (id:<uuid>) — sai o ID, o nome, startedBy e os sinais', () => {
  const s = { accounts: [{ id: A, name: 'Ana' }, { id: B, name: 'Beto' }], posts: [],
    groupCalls: [{ id: 'g1', groupKey: 'grupo', startedBy: `id:${A}`, endedAt: 0, seq: 3,
      members: { [`id:${A}`]: { name: 'Ana', seen: 1, joinedAt: 1 }, [`id:${B}`]: { name: 'Beto', seen: 2 } },
      signals: [{ from: `id:${A}`, to: `id:${B}`, at: 1 }, { from: `id:${B}`, to: `id:${A}`, at: 2 }, { from: `id:${B}`, to: 'id:c0000000-0000-4000-8000-00000000000c', at: 3 }] }] };
  purgeAccount(s, A);
  const c = s.groupCalls[0];
  assert.deepEqual(Object.keys(c.members), [`id:${B}`], 'sobrou a pessoa excluída na chamada de grupo');
  assert.equal(JSON.stringify(c).includes(A), false, 'ainda há UUID nos membros/sinais');
  assert.equal(JSON.stringify(c).includes('"Ana"'), false, 'ainda há o nome dela');
  assert.equal(c.startedBy, '');
  // Os dois primeiros sinais tocam na pessoa (de ou para ela) e saem; o sinal entre os outros dois fica.
  assert.deepEqual(c.signals.map(x => x.at), [3], 'sinal entre terceiros não pode ser apagado');
});

test('LGPD (SEG4): planRequests, trilhas (com capa) e listas de saberes por slug saem', () => {
  const TRILHA_COVER = M(21);
  const s = { accounts: [{ id: A }, { id: B }], posts: [],
    planRequests: [{ id: 'r1', userId: A, planId: 'p', status: 'aguardando_pagamento' }, { id: 'r2', userId: B }],
    trilhas: [{ id: 't1', authorId: A, author: 'Ana', cover: { id: TRILHA_COVER } }, { id: 't2', authorId: B, author: 'Beto' }],
    saberes: { 'semente-do-cedro': [A, B], 'outra': [B] } };
  const { mediaIds } = purgeAccount(s, A);
  assert.deepEqual(s.planRequests.map(r => r.id), ['r2']);
  assert.deepEqual(s.trilhas.map(t => t.id), ['t2']);
  assert.ok(mediaIds.includes(TRILHA_COVER), 'a capa da trilha ficou órfã no disco');
  assert.deepEqual(s.saberes['semente-do-cedro'], [B], 'state.saberes é chaveado por slug, não por conta');
  assert.deepEqual(s.saberes.outra, [B]);
});

test('LGPD (SEG4): live de outra pessoa não guarda a pessoa excluída em 6 sítios', () => {
  const s = { accounts: [{ id: A }, { id: B }], posts: [{ id: 'p', authorId: B, author: 'Beto', comments: [], live: {
    startedAt: 1, muted: [A], watchers: { [A]: 1, [B]: 1 }, invites: { [A]: { status: 'pending' } },
    guest: { userId: A, name: 'Ana' }, chat: [{ id: 'm1', authorId: A, authorKey: `id:${A}`, text: 'oi' }],
    quick: [{ authorId: A, text: 'pergunta' }] } }] };
  purgeAccount(s, A);
  const lv = s.posts[0].live;
  assert.equal(JSON.stringify(lv).includes(A), false, 'sobrou UUID dela na live de outra pessoa');
  assert.equal(lv.guest, null);
  assert.deepEqual(Object.keys(lv.watchers), [B]);
  assert.deepEqual(Object.keys(lv.invites), []);
  assert.deepEqual(lv.muted, []);
  assert.deepEqual(lv.chat, []);
  assert.deepEqual(lv.quick, []);
});

test('LGPD (SEG4): foto de comentário reutilizada por post de terceiro NÃO é mandada apagar', () => {
  const REUSED = M(22);
  const s = { accounts: [{ id: A }, { id: B }],
    posts: [
      { id: 'pA', authorId: A, comments: [], media: null },
      { id: 'pB', authorId: B, comments: [{ id: 'cA', authorKey: `id:${A}`, media: [{ id: REUSED, name: 'x.jpg' }] }] }
    ] };
  // O Beto reutiliza a mesma foto num post dele (ex.: salvou e republicou).
  s.posts[1].media = { id: REUSED, kind: 'image', name: 'x.jpg' };
  const { mediaIds } = purgeAccount(s, A);
  assert.equal(mediaIds.includes(REUSED), false, 'apagar este ficheiro quebraria a imagem de quem ficou');
});

test('sanitizeText(text): prosa com "<" e ">" na mesma frase passa INTACTA (SEG4)', () => {
  for (const s of ['se x<y e y>0 então', 'a<b e c>d', 'if (a<b && b>c) sai', 'use <Enter> para confirmar', 'preço <R$50> hoje']) {
    assert.equal(sanitizeText(s, 'text'), s, `modo texto destruiu prosa: ${JSON.stringify(s)}`);
  }
  // Mas o que traz atributo continua a cair.
  assert.equal(sanitizeText('<b onclick=x>a</b>', 'text'), 'a');
  assert.equal(sanitizeText('<svg/onload=alert(1)>', 'text'), '');
});

test('schema (SEG4): histórico de @ aceita voltar ao mesmo nome; iara_tickets tem as colunas do código', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../scripts/schema.sql', import.meta.url), 'utf8'));
  db.exec('PRAGMA foreign_keys = ON');
  db.exec("INSERT INTO users (id, username, created_at) VALUES ('u1', 'ana', 1)");
  const ins = db.prepare('INSERT INTO username_history (account_id, username, changed_at) VALUES (?, ?, ?)');
  ins.run('u1', 'ana-antiga', 10);
  ins.run('u1', 'ana', 20);          // trocou e voltou
  ins.run('u1', 'ana-antiga', 30);   // voltou outra vez: a PK antiga rebentava aqui
  assert.equal(db.prepare('SELECT count(*) n FROM username_history').get().n, 3);
  const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(r => r.name);
  assert.ok(cols('iara_tickets').includes('description') && cols('iara_tickets').includes('protocol'));
  assert.equal(cols('iara_tickets').includes('subject'), false, 'subject/body não existem no código');
  assert.equal(db.prepare("SELECT type FROM pragma_table_info('market') WHERE name='price'").get().type, 'TEXT');
  db.close();
});

test('script histórico (SEG4): recusa gravar por cima da entrada', () => {
  const dir = mkdtempSync(join(tmpdir(), 'utac11-guard-'));
  const input = join(dir, 'in.json');
  writeFileSync(input, JSON.stringify({ posts: [{ text: '<script>x</script>' }] }), 'utf8');
  const script = new URL('../../scripts/opy-sanitize-historico.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  assert.throws(() => execFileSync(process.execPath, [script, '--input', input, '--output', input, '--apply'], { stdio: 'pipe' }));
  assert.equal(JSON.parse(readFileSync(input, 'utf8')).posts[0].text, '<script>x</script>', 'a entrada foi alterada');
});

// ---------------------------------------------------------------------------------------------------------------------
// SEG4 (3.ª ronda): achados da 2.ª ronda de validação — incluindo uma regressão que a própria correção criou.
// ---------------------------------------------------------------------------------------------------------------------

test('LGPD (SEG4-2): homónimo NÃO é expulso da chamada de grupo (o filtro não pode ser por nome)', () => {
  const C = 'c1111111-1111-4111-8111-111111111111';
  const s = { accounts: [{ id: A, name: 'Ana' }, { id: C, name: 'Ana' }], posts: [],
    groupCalls: [{ id: 'g', startedBy: `id:${A}`, members: { [`id:${A}`]: { name: 'Ana' }, [`id:${C}`]: { name: 'Ana' } }, signals: [] }] };
  purgeAccount(s, A);
  assert.deepEqual(Object.keys(s.groupCalls[0].members), [`id:${C}`], 'a outra Ana foi expulsa só por ter o mesmo nome');
  assert.equal(s.groupCalls[0].members[`id:${C}`].name, 'Ana');
});

test('LGPD (SEG4-2): adminLog não guarda nome nem UUID em excerpt/reason/byName/target', () => {
  const s = { accounts: [{ id: A, name: 'Ana Souza Ribeiro' }, { id: B, name: 'Beto' }], posts: [],
    adminLog: [
      { id: 'l1', by: `id:${A}`, byName: 'Ana Souza Ribeiro', target: 'Beto', action: 'Suspensão', reason: 'Ana Souza Ribeiro ofendeu' },
      { id: 'l2', by: `id:${B}`, byName: 'Beto', target: 'Ana Souza Ribeiro', action: 'Publicação removida', reason: 'conteúdo', excerpt: `Ana Souza Ribeiro vende, pix ${A}` }] };
  purgeAccount(s, A);
  const dump = JSON.stringify(s.adminLog);
  assert.equal(dump.includes('Ana Souza Ribeiro'), false, 'o nome dela sobreviveu no registo de moderação');
  assert.equal(dump.includes(A), false, 'o UUID dela sobreviveu no registo de moderação');
  assert.equal(s.adminLog[1].action, 'Publicação removida', 'a ação de moderação tem de continuar registada');
  assert.equal(s.adminLog[1].byName, 'Beto', 'o nome de terceiro não é tocado');
  assert.equal(s.adminLog[0].byName, 'Conta excluída', 'quem foi excluído fica sem nome');
});

test('LGPD (SEG4-2): mídia partilhada em story/avatar/anúncio de terceiro não é apagada; a exclusiva é', () => {
  const NO_STORY = M(31), NO_AVATAR = M(32), NO_MARKET = M(33), EXCLUSIVA = M(34);
  const s = { accounts: [{ id: A }, { id: B, avatarId: NO_AVATAR }],
    posts: [{ id: 'pB', authorId: B, comments: [{ id: 'cA', authorKey: `id:${A}`, media: [
      { id: NO_STORY }, { id: NO_AVATAR }, { id: NO_MARKET }, { id: EXCLUSIVA }] }] }],
    stories: [{ id: 'sB', authorId: B, media: { id: NO_STORY } }],
    market: [{ id: 'mB', sellerId: B, photos: [{ id: NO_MARKET }] }] };
  const { mediaIds } = purgeAccount(s, A);
  for (const id of [NO_STORY, NO_AVATAR, NO_MARKET]) assert.equal(mediaIds.includes(id), false, `${id} está em uso por terceiro e foi mandada apagar`);
  assert.ok(mediaIds.includes(EXCLUSIVA), 'a foto que só ela usava tem de ser recolhida (senão fica órfã no disco)');
});

test('sanitizeText(text) (SEG4-2): <title>, comentário HTML e entidades não engolem nem reintroduzem marcação', () => {
  assert.equal(sanitizeText('<title>x</title>resto', 'text').includes('<title'), false, '<title> come o resto em RCDATA');
  assert.equal(sanitizeText('a <!-- b', 'text').includes('<!--'), false, 'comentário aberto engole o resto da página');
  assert.equal(sanitizeText('&lt;b&gt;ola&lt;/b&gt;', 'text'), '&lt;b&gt;ola&lt;/b&gt;', 'texto puro não decodifica entidades');
  assert.equal(sanitizeText('<b\\script>alert(1)</b>', 'text').includes('<script'), false);
  // prosa continua intacta
  assert.equal(sanitizeText('se x<y e y>0 então', 'text'), 'se x<y e y>0 então');
});

test('schema (SEG4-2): vários tickets sem protocolo não colidem no UNIQUE', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../../scripts/schema.sql', import.meta.url), 'utf8'));
  const ins = db.prepare('INSERT INTO iara_tickets (id, owner_id, created_at) VALUES (?, NULL, ?)');
  ins.run('t1', 1); ins.run('t2', 2);
  assert.equal(db.prepare('SELECT count(*) n FROM iara_tickets').get().n, 2);
  db.close();
});

test('script (SEG4-2): nome de foto de comentário também é sanitizado', () => {
  const r = plan({ posts: [{ text: 'oi', comments: [{ text: 'x', media: [{ id: 'm', name: '<script>a</script>f.jpg' }] }] }] });
  assert.equal(r.changes.length, 1);
  assert.equal(r.data.posts[0].comments[0].media[0].name.includes('<script'), false);
  assert.ok(renderReport(r, 'x.json', false).includes('Coleções com alteração'), 'o rótulo tem de dizer coleções, não registos');
});

test('LGPD (SEG4-2): snapshot repostado cuja origem já não existe tem a mídia recolhida', () => {
  const SNAP = M(41);
  const s = { accounts: [{ id: A }],
    posts: [{ id: 'rA', authorId: A, comments: [], repostOf: { id: 'origem-sumiu', text: 'x', media: { id: SNAP } } }] };
  const { mediaIds } = purgeAccount(s, A);
  assert.ok(mediaIds.includes(SNAP), 'o snapshot era a única cópia da imagem: sem recolher, fica no disco para sempre');
  // Se o original ainda existe, a mídia é dele e não se toca.
  const s2 = { accounts: [{ id: A }, { id: B }],
    posts: [{ id: 'origem', authorId: B, comments: [], media: { id: SNAP } },
            { id: 'rA', authorId: A, comments: [], repostOf: { id: 'origem', text: 'x', media: { id: SNAP } } }] };
  assert.equal(purgeAccount(s2, A).mediaIds.includes(SNAP), false, 'a foto é do post original, que fica');
});
