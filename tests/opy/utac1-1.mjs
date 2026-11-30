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
    accounts: [{ id: A, name: 'Ana <b>', bio: 'x<y', username: '<script>nao-tocar</script>' }]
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
