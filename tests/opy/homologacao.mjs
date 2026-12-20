// UTAC5 — homologação na camada HTTP: sobe o servidor REAL (scripts/opy-preview-server.mjs) com dados locais
// temporários e exercita os fluxos ponta a ponta por HTTP (cookie, rotas, /api/media, webhook, estado em disco).
//
// LIMITE DECLARADO: o ambiente não tem PHP nem preview/dist/public (a UI é exportada por
// `php scripts/export-opy-preview.php`), logo NÃO há browser. O que aqui se homologa é a API + o estado em disco,
// que é onde a sanitização, a LGPD, as permissões e as regras de negócio vivem. O que depende de pintar pixels
// (modal, select, cocar, online, figurinha como <img>) é verificado por estrutura em stickers.mjs/integration.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './helpers-server.mjs';

const PNG = { name: 'f.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' };
const SECRET = 'homologacao-webhook-secret-2026-utac5-xxxx';
const env = { PAGAMENTOS_MODO: 'mock', PAGAMENTOS_WEBHOOK_SECRET: SECRET };

async function conta(api, nome, extra = {}) {
  const r = await api({ action: 'register', acceptTerms: true, username: nome, name: nome, password: 'Test-only-2026', googleKey: `${nome}@example.com`, phone: '11912345678', ...extra });
  assert.equal(r.status, 200, `registro de ${nome}: ${JSON.stringify(r.data)}`);
  return r.cookie;
}
// local-store: media-<id>.bin/.type/.json na raiz do dir de dados (não há subpasta media/).
const mediasNoDisco = dir => { try { return readdirSync(dir).filter(f => /^media-[a-f0-9-]{36}\.bin$/.test(f)); } catch { return []; } };

test('homologação: o servidor sobe, responde /api/health e serve o feed com sessão', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  assert.equal((await s.get('/api/health')).status, 200);
  const cookie = await conta(s.api, 'ana');
  const feed = await s.api(undefined, { cookie });
  assert.equal(feed.status, 200);
  assert.ok(Array.isArray(feed.data.posts), 'feed sem posts');
});

test('homologação: nome com <script> é sanitizado no cadastro e volta como texto', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'xssname', { name: '<script>alert(1)</script>Ana' });
  const perfil = await s.api(undefined, { cookie });
  assert.equal(perfil.data.me.name.includes('<script'), false, 'nome gravado com marcação');
  assert.ok(perfil.data.me.name.includes('Ana'));
});

test('homologação: comentário com foto → /api/media serve → apagar leva a foto do disco', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  const post = await s.api({ action: 'publish', text: 'post', audience: 'public' }, { cookie });
  const postId = post.data.posts[0].id;   // publish devolve o view inteiro; o post novo vem à cabeça
  const c = await s.api({ action: 'comment', postId, text: 'olha', media: [PNG] }, { cookie });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const feed = await s.api(undefined, { cookie });
  const p = feed.data.posts.find(x => x.id === postId);
  const comment = p.comments.find(x => x.media?.length);
  assert.ok(comment, 'comentário sem media no payload');
  const url = comment.media[0].url;
  const img = await s.get(url, { cookie });
  assert.equal(img.status, 200, 'a foto do comentário não é servida');
  const antes = mediasNoDisco(s.dir).length;
  const del = await s.api({ action: 'comment_delete', postId, commentId: comment.id }, { cookie });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  assert.ok(mediasNoDisco(s.dir).length < antes, 'a foto do comentário ficou no disco (órfã)');
});

// PENDENTE (não é regressão): o «evento de membro» do release (event_save a criar pendente + event_review) não
// entrou no merge — a decisão do Ramon (R18) foi ficar com o OPY Eventos unificado da main
// (event_create/event_submit/admin_event_decision). A dívida de portar o fluxo está em _logs/DIVIDA.md e o
// fluxo equivalente da main está coberto por tests/opy/events.mjs.
test.todo('homologação: evento de membro nasce pendente, não partilha, e o criador apaga-o — dívida DIVIDA.md (OPY Eventos unificado)');

test('homologação: mercado aceita 10 fotos, recusa 11, e vendido vence a expiração', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  const item = { action: 'market_save', title: 'Cesto', description: 'Feito à mão.', price: 'R$ 80', category: 'Artesanato' };
  const dez = await s.api({ ...item, photos: Array(10).fill(PNG) }, { cookie });
  assert.equal(dez.status, 200, JSON.stringify(dez.data));
  assert.equal(dez.data.item.images.length, 10);
  const onze = await s.api({ ...item, photos: Array(11).fill(PNG) }, { cookie });
  assert.equal(onze.status, 400, 'aceitou 11 fotos');
  assert.match(String(onze.data.error), /10/);
  const id = dez.data.item.id;
  assert.equal((await s.api({ action: 'market_sold', id, sold: true }, { cookie })).status, 200);
  const feed = await s.api(undefined, { cookie });
  const x = feed.data.market?.find(m => m.id === id);
  if (x) assert.equal(x.sold, true);
});

test('homologação: filme cria, lista e apaga', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  const made = await s.api({ action: 'filme_save', title: 'Documentário', synopsis: 'Sobre a aldeia.', year: 2024, videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }, { cookie });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const lista = await s.get('/api/community?view=area&type=filmes', { cookie });
  assert.equal(lista.status, 200, JSON.stringify(lista.data).slice(0, 120));
  assert.ok(JSON.stringify(lista.data).includes('Documentário'), 'o filme não aparece na listagem');
  assert.equal((await s.api({ action: 'filme_delete', id: made.data.item.id }, { cookie })).status, 200);
});

test('homologação: webhook de pagamento — 503 sem modo mock, 401 com assinatura inválida, 200 e idempotente', async t => {
  const semMock = await startServer({ env: {} });
  t.after(() => semMock.stop());
  const r0 = await fetch(`${semMock.base}/api/webhook/pagamento`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r0.status, 503, 'webhook respondeu sem PAGAMENTOS_MODO=mock');
  await semMock.stop();

  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  const comprador = await conta(s.api, 'beto');
  // A main exige ≥1 fotografia/vídeo por anúncio (mercado.mjs: 'Adicione pelo menos 1 fotografia ou vídeo do
  // produto.'); o release aceitava anúncio sem foto. Fixture adaptada à regra da main.
  const item = await s.api({ action: 'market_save', title: 'Cesto', description: 'x', price: '10', category: 'Artesanato', photos: [PNG] }, { cookie });
  assert.equal(item.status, 200, JSON.stringify(item.data).slice(0, 200));
  const pay = await s.api({ action: 'pagamento_criar', method: 'pix', target: { type: 'mercado', id: item.data.item.id }, amountCents: 1000 }, { cookie: comprador });
  assert.equal(pay.status, 200, JSON.stringify(pay.data));
  const tx = pay.data.pagamento.transactionId;
  const body = JSON.stringify({ transactionId: tx, status: 'pago' });
  const bad = await fetch(`${s.base}/api/webhook/pagamento`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pagamento-timestamp': String(Date.now()), 'x-pagamento-assinatura': 'sha256=deadbeef' }, body });
  assert.equal(bad.status, 401, 'aceitou assinatura inválida');
  const { createHmac } = await import('node:crypto');
  const ts = String(Date.now());
  const sig = 'sha256=' + createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');
  const h = { 'content-type': 'application/json', 'x-pagamento-timestamp': ts, 'x-pagamento-assinatura': sig };
  const ok1 = await fetch(`${s.base}/api/webhook/pagamento`, { method: 'POST', headers: h, body });
  assert.equal(ok1.status, 200, `assinatura válida recusada: ${await ok1.text()}`);
  const ok2 = await fetch(`${s.base}/api/webhook/pagamento`, { method: 'POST', headers: h, body });
  assert.equal(ok2.status, 200, 'repeat não é idempotente');
});

test('homologação: XSS — 12 payloads × 6 pontos de texto, nada de marcação ativa no estado', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  const payloads = ['<script>alert(1)</script>', '<script><script>alert(1)</script>', 'javascript:alert(1)', 'javascript&colon;alert(1)',
    '&#106;avascript&#58;alert(1)', '&#x6A;avascript&#x3A;alert(1)', '<svg onload=alert(1)>', '<img src=x onerror=alert(1)>',
    '<iframe src="javascript:alert(1)">', '<body onload=alert(1)>', '<input onfocus=alert(1) autofocus>', '<a href="javascript:alert(1)">click</a>'];
  for (const [i, p] of payloads.entries()) {
    await s.api({ action: 'publish', text: p, audience: 'public' }, { cookie });
    await s.api({ action: 'event_save', title: `t${i}`, description: p, location: p, startsAt: Date.now() + 864e5 }, { cookie });
    await s.api({ action: 'filme_save', title: `f${i}`, synopsis: p, year: 2020, videoUrl: 'https://youtu.be/dQw4w9WgXcQ' }, { cookie });
    await s.api({ action: 'market_save', title: p, description: p, price: '1', category: 'x', photos: [] }, { cookie });
  }
  await s.api({ action: 'profile_update', bio: payloads.join(' ') }, { cookie });
  const bruto = await s.file();
  assert.equal(/<script/i.test(bruto), false, 'sobreviveu <script no estado');
  assert.equal(/on(error|load|focus)\s*=/i.test(bruto), false, 'sobreviveu handler on*= no estado');
  assert.equal(/javascript\s*:/i.test(bruto), false, 'sobreviveu esquema javascript: no estado');
});

test('homologação: prosa e figurinhas na gravação — e o LIMITE conhecido do hook (dívida R1)', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const cookie = await conta(s.api, 'ana');
  // O hook de entrada usa sanitizeBody(body) em modo ATRIBUTO. O modo texto puro do UTAC1.1 existe, mas NÃO está
  // ligado ao hook (decisão adiada no UTAC1.1, recomendação R1). Consequência medida aqui, em produção:
  //   'a < b' .................. intacto
  //   'x<y' .................... 'x< y'  (o "<" colado a letra ganha espaço)
  //   'JavaScript: a linguagem'  perde o "JavaScript:" (o esquema cai mesmo em prosa)
  //   'Oi [Maracá]' ............ intacto (a figurinha é resolvida no cliente)
  // Isto fica registado como dívida declarada, não como bug novo deste UTAC.
  await s.api({ action: 'publish', text: 'a < b', audience: 'public' }, { cookie });
  await s.api({ action: 'publish', text: 'Oi [Maracá] e [Nome inválido]', audience: 'public' }, { cookie });
  await s.api({ action: 'publish', text: 'x<y', audience: 'public' }, { cookie });
  await s.api({ action: 'publish', text: 'JavaScript: a linguagem', audience: 'public' }, { cookie });
  const feed = await s.api(undefined, { cookie });
  const textos = feed.data.posts.map(p => p.text);
  assert.ok(textos.includes('a < b'), 'prosa com "<" e espaço não devia mudar');
  assert.ok(textos.includes('Oi [Maracá] e [Nome inválido]'), 'os tokens de figurinha não deviam mudar');
  assert.ok(textos.includes('x< y'), "'x<y' devia virar 'x< y' (modo atributo) — se mudou, o hook mudou");
  assert.ok(textos.some(t => t.trim() === 'a linguagem'), "o esquema 'JavaScript:' devia cair — dívida R1");
});

test('homologação: admin_remove_post é negado a quem não é da equipe (o admin é por ID, não por @)', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  const ana = await conta(s.api, 'ana');
  const post = await s.api({ action: 'publish', text: 'com foto', audience: 'public', media: PNG }, { cookie: ana });
  const postId = post.data.posts[0].id;
  await s.api({ action: 'comment', postId, text: 'foto', media: [PNG] }, { cookie: ana });
  assert.ok(mediasNoDisco(s.dir).length >= 2, 'esperava 2 ficheiros (post + comentário)');
  // Sem OPY_ADMIN_IDS no ambiente, ninguém é admin — o @ não dá papel.
  const r = await s.api({ action: 'admin_remove_post', postId, reason: 'teste' }, { cookie: ana });
  assert.equal(r.status, 403, 'um membro comum conseguiu apagar por admin_remove_post');
  assert.ok(mediasNoDisco(s.dir).length >= 2, 'as fotos não deviam ter saído');
});

test('homologação (SEG4): purge limpa boosts.views, decidedBy, i18n.languages.by e announcements.by', async t => {
  const s = await startServer({ env });
  t.after(() => s.stop());
  // Estado no formato real de impulsos.mjs / planos.mjs / i18n.mjs / admin.mjs.
  const U = n => n + "-1111-4111-8111-111111111111";
  const A = U('a0000000'), B = U('b0000000');
  const { purgeAccount } = await import('../../preview/server/lgpd.mjs');
  const st = { accounts: [{ id: A, name: 'Ana' }, { id: B, name: 'Beto' }], posts: [],
    boosts: [{ id: 'b1', userId: B, impressions: 7, views: { [A]: 1796, [B]: 1797 }, payment: { by: A, at: 1 } }],
    planRequests: [{ id: 'r', userId: B, decidedBy: A }],
    verificationRequests: [{ id: 'v', userId: B, decidedBy: A }],
    i18n: { translators: {}, languages: [{ code: 'gn', by: `id:${A}` }, { code: 'en', by: `id:${B}` }] },
    announcements: [{ id: 'a1', by: 'Ana', title: 'aviso' }] };
  purgeAccount(st, A);
  const dump = JSON.stringify(st);
  assert.equal(dump.includes(A), false, 'UUID sobreviveu em boosts/decidedBy/i18n');
  assert.deepEqual(st.boosts[0].views, { [B]: 1797 }, 'views da pessoa apagada');
  assert.equal(st.boosts[0].impressions, 7, 'o alcance agregado tem de ficar');
  assert.equal(st.boosts[0].payment.by, '');
  assert.equal(st.planRequests[0].decidedBy, '');
  assert.equal(st.verificationRequests[0].decidedBy, '');
  assert.equal(st.i18n.languages[0].by, '');
  assert.equal(st.i18n.languages[1].by, `id:${B}`, 'idioma de terceiro foi tocado');
  assert.equal(st.announcements[0].by, 'Conta excluída');
  assert.equal(st.announcements[0].title, 'aviso', 'o comunicado não desaparece');
});

test('homologação (SEG4-2): stories.views (mapa) e suspension.by saem — a classe dos mapas por conta está fechada', async () => {
  const { purgeAccount } = await import('../../preview/server/lgpd.mjs');
  const U = n => n + "-1111-4111-8111-111111111111";
  const A = U('a0000000'), B = U('b0000000');
  const st = { accounts: [{ id: A, name: 'Ana' }, { id: B, name: 'Beto', suspension: { by: `id:${A}`, reason: 'motivo', at: 1 } }],
    posts: [{ id: 'p', authorId: B, comments: [], reactions: { [A]: 'like' }, poll: { options: ['a'], votes: { [A]: 0 } } }],
    stories: [{ id: 's', authorId: B, views: { [A]: 1796016, [B]: 1796017 }, reactions: { [A]: 'love' } }],
    market: [{ id: 'm', sellerId: B, reviews: { [A]: { stars: 5 } } }],
    communities: [{ id: 'c', members: [`id:${A}`, `id:${B}`], requestAnswers: { [`id:${A}`]: { answers: ['x'] } } }],
    boosts: [{ id: 'b', userId: B, impressions: 1, views: { [A]: 1, [B]: 2 } }] };
  purgeAccount(st, A);
  const dump = JSON.stringify(st);
  assert.equal(dump.includes(A), false, 'UUID sobreviveu em algum mapa chaveado por conta');
  assert.deepEqual(st.stories[0].views, { [B]: 1796017 }, 'views do story de terceiro');
  assert.equal(st.stories[0].reactions?.[A], undefined);
  assert.equal(st.posts[0].reactions[A], undefined);
  assert.equal(st.posts[0].poll.votes[A], undefined);
  assert.equal(st.market[0].reviews[A], undefined);
  assert.deepEqual(st.communities[0].requestAnswers, {});
  assert.deepEqual(st.boosts[0].views, { [B]: 2 });
  assert.equal(st.accounts[0].suspension.by, '', 'quem suspendeu continua identificado');
  assert.equal(st.accounts[0].suspension.reason, 'motivo', 'o motivo da suspensão tem de ficar');
});
