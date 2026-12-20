// MEGA-UTAC4: Mercado (10 fotos, expiração, vendido, sem teto global), Eventos (pendente, exclusão pelo criador,
// compartilhar só aprovado), Coletas (busca/tags com 0 resultados), Filmes e Pagamentos (contrato + webhook mock).
// Mesmo arnês de saberes-mercado.mjs: handler real, estado e mídia em memória.
// Uso: node --test tests/opy/mega-utac4.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialState } from '../../preview/server/store.mjs';

let state = initialState();
const media = new Map();
globalThis.opyModulesStore = {
  readState: async () => ({ data: structuredClone(state) }),
  transact: async update => { const draft = structuredClone(state); const result = update(draft); state = draft; return { data: structuredClone(state), result }; },
  saveMedia: async (id, bytes, type) => media.set(id, { bytes, type }),
  readMedia: async id => { const v = media.get(id); return v && { statusCode: 200, stream: new Blob([v.bytes]).stream(), blob: { contentType: v.type } }; },
  deleteMedia: async id => media.delete(id),
  archiveAvatar: () => ''
};
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:modules-store', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:modules-store') return { format: 'module', source: 'export const {readState,transact,saveMedia,readMedia,deleteMedia,archiveAvatar}=globalThis.opyModulesStore; export const mediaFile = (globalThis.globalThis.opyModulesStore?.mediaFile) || (async () => null); export const localDataDir = (globalThis.globalThis.opyModulesStore?.localDataDir) || (() => ""); export const getStateVersion = (globalThis.globalThis.opyModulesStore?.getStateVersion) || (() => 0); export const flushState = (globalThis.globalThis.opyModulesStore?.flushState) || (async () => {});', shortCircuit: true };
    return next(url, context);
  }
});
// Legado pequeno de exemplo: 2 campanhas de Coletas em categorias diferentes.
const legacyDir = mkdtempSync(join(tmpdir(), 'mega4-'));
process.env.OPY_LEGADO_AREAS = join(legacyDir, 'legado.json');
writeFileSync(process.env.OPY_LEGADO_AREAS, JSON.stringify({ coletas: [
  { id: 1, title: 'Casa de reza', description: 'Reforma.', category: 'Cultura', goal: 5000, raised: 100, authorLegacyId: 0 },
  { id: 2, title: 'Poço artesiano', description: 'Água.', category: 'Saúde', goal: 8000, raised: 0, authorLegacyId: 0 }
] }));
process.env.OPY_SESSION_SECRET = 'mega4-test-secret-isolated-2026-only';
// UTAC1: 'equipe' é @ reservado (extras.mjs RESERVED) e o admin é decidido pelo ID (OPY_ADMIN_IDS), não pelo @ —
// OPY_ADMIN_USERNAMES deixou de existir. A conta de equipa usa 'curadoria' e o ID é fixado depois do cadastro.
delete process.env.OPY_ADMIN_USERNAMES;
const { default: handler } = await import('../../preview/server/community.mjs');
const { paymentWebhook, signWebhook } = await import('../../preview/server/pagamentos.mjs');
const { MARKET_TTL_MS } = await import('../../preview/server/mercado.mjs');
const host = '127.0.0.1:8199', origin = 'http://' + host;
async function call(method, url, body, cookie = '') {
  const headers = {};
  const res = { statusCode: 200, setHeader: (n, v) => { headers[n.toLowerCase()] = v; }, end(v) { this.output = v; } };
  await handler({ method, url, headers: { cookie, origin, host }, body }, res);
  return { status: res.statusCode, raw: res.output };
}
const json = r => ({ ...r, data: r.raw ? JSON.parse(r.raw) : null });
const post = async (body, cookie) => json(await call('POST', '/api/community', body, cookie));
const get = async (params, cookie) => json(await call('GET', '/api/community?' + new URLSearchParams(params), null, cookie));
async function register(name) {
  const h = {};
  const res = { statusCode: 200, setHeader: (n, v) => { h[n.toLowerCase()] = v; }, end() {} };
  await handler({ method: 'POST', url: '/api/community', headers: { origin, host }, body: { acceptTerms: true, action: 'register', username: name, name, password: 'Test-only-2026', googleKey: name + '@example.com', phone: '11912345678' } }, res);
  return h['set-cookie']?.split(';')[0] || '';
}
const png = { name: 'f.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' };
// O limite de 30 ações por minuto é por conta: zera entre blocos para os testes não dependerem do relógio.
const fresh = () => { state.limits = {}; };

const equipe = await register('curadoria');
process.env.OPY_ADMIN_IDS = state.accounts.find(a => a.username === 'curadoria').id; // admin por ID (UTAC1)
const ana = await register('ana'), beto = await register('beto');
const idOf = name => state.accounts.find(a => a.username === name).id;

test('mercado: 10 fotos, categoria, expiração em 30 dias, vendido e teto global de 2.000 da main', async () => {
  fresh();
  const item = { action: 'market_save', title: 'Cesto', description: 'Feito à mão.', price: 'R$ 80', category: 'Artesanato', photos: Array(10).fill(png) };
  assert.equal((await post({ ...item, photos: Array(11).fill(png) }, ana)).status, 400, '11 fotos recusadas');
  assert.equal((await post({ ...item, category: 'Carros' }, ana)).status, 400, 'categoria fora da lista');
  // Teto global: o release queria o Mercado sem teto; a main mantém MAX_LISTINGS = 2.000 por servidor e é a
  // versão completa do módulo (variações, estoque, Páginas) — fica a regra da main e o teste prova-a.
  const other = idOf('beto'), now = Date.now();
  state.market ||= [];
  for (let i = 0; i < 2000; i++) state.market.push({ id: 'seed-' + i, sellerId: other, title: 't', description: 'd', price: '1', category: 'Outros', location: '', photos: [], reviews: {}, createdAt: now, updatedAt: now, expiresAt: now + MARKET_TTL_MS, soldAt: i < 1990 ? now : undefined });
  const cheio = await post(item, ana);
  assert.equal(cheio.status, 409, 'teto global de 2.000 anúncios do servidor (main)');
  assert.match(String(cheio.data.error), /limite de anúncios deste servidor/i);
  state.market = state.market.filter(l => !l.id.startsWith('seed-'));

  // Sem o servidor cheio, a mesma conta anuncia: o teto é do servidor, não da conta de quem já tem 2.000.
  const made = await post(item, ana);
  assert.equal(made.status, 200, 'anuncia depois de o servidor deixar de estar cheio');
  const x = made.data.item;
  assert.equal(x.images.length, 10);
  assert.equal(x.status, 'ativo');
  assert.ok(Math.abs(x.expiresAt - (Date.now() + MARKET_TTL_MS)) < 5000, 'expira em 30 dias');
  // Limite por conta (guardados): 100 anúncios do beto (vendidos) já não o deixam guardar mais um.
  for (let i = 0; i < 100; i++) state.market.push({ id: 'seed2-' + i, sellerId: other, title: 't', description: 'd', price: '1', category: 'Outros', location: '', photos: [], reviews: {}, createdAt: now, updatedAt: now, expiresAt: now + MARKET_TTL_MS, soldAt: now });
  assert.equal((await post({ ...item, photos: [png] }, beto)).status, 409, 'limite por conta');
  state.market = state.market.filter(l => !l.id.startsWith('seed2-'));

  // Vendido: só quem anunciou; desfazer volta a ativo.
  fresh();
  assert.equal((await post({ action: 'market_sold', id: x.id }, beto)).status, 403);
  const sold = await post({ action: 'market_sold', id: x.id }, ana);
  assert.equal(sold.data.item.status, 'vendido');
  assert.equal((await get({ view: 'area', type: 'mercado' }, beto)).data.items.find(i => i.id === x.id).sold, true, 'vendido aparece com selo');
  assert.equal((await post({ action: 'market_sold', id: x.id, sold: false }, ana)).data.item.status, 'ativo');

  // Expiração: vencido some para os outros, fica para quem anunciou; a próxima escrita grava "expirado"; editar republica.
  state.market.find(l => l.id === x.id).expiresAt = Date.now() - 1000;
  assert.equal((await get({ view: 'area', type: 'mercado' }, beto)).data.items.some(i => i.id === x.id), false, 'expirado escondido de terceiros');
  assert.equal((await get({ view: 'area', type: 'mercado', id: x.id }, beto)).status, 404);
  const mine = await get({ view: 'area', type: 'mercado' }, ana);
  assert.equal(mine.data.items.find(i => i.id === x.id).status, 'expirado', 'quem anunciou vê como expirado');
  assert.equal((await post({ ...item, photos: [png] }, beto)).status, 200, 'escrita de outra conta no Mercado');
  assert.equal(state.market.find(l => l.id === x.id).status, 'expirado', 'rotina grava o status na escrita');
  assert.equal((await post({ action: 'market_sold', id: x.id }, ana)).status, 200, 'expirado ainda pode ser marcado vendido');
  await post({ action: 'market_sold', id: x.id, sold: false }, ana);
  const again = await post({ ...item, id: x.id, keepPhotos: x.images.map(u => u.split('=')[1]), photos: [] }, ana);
  assert.equal(again.data.item.status, 'ativo', 'editar republica por 30 dias');
});

// PENDENTE (não é regressão): o módulo «eventos de membro» do release (event_save a criar pendente,
// event_review) não entrou no merge — a decisão do Ramon (R18) foi ficar com o OPY Eventos unificado da main
// (event_create/event_submit/admin_event_decision). Dívida em _logs/DIVIDA.md; o fluxo da main está coberto
// por tests/opy/events.mjs.
test.todo('eventos: membro cria pendente, criador apaga pendente, compartilhar só aprovado, equipe aprova — dívida DIVIDA.md (OPY Eventos unificado)');

test('coletas: busca ou categoria sem resultado mantém as tags (categorias de todos os itens)', async () => {
  const none = await get({ view: 'area', type: 'coletas', q: 'xyz-nada' }, ana);
  assert.equal(none.status, 200);
  assert.equal(none.data.items.length, 0);
  assert.deepEqual(none.data.categories, ['Cultura', 'Saúde'], 'tags continuam com 0 resultados');
  const cat = await get({ view: 'area', type: 'coletas', category: 'Saúde', q: 'reza' }, ana);
  assert.equal(cat.data.items.length, 0);
  assert.equal(cat.data.categories.length, 2);
  // Controlo positivo: a mesma busca acha quando existe.
  assert.equal((await get({ view: 'area', type: 'coletas', q: 'reza' }, ana)).data.items.length, 1);
});

test('filmes: cadastrar com capa, listar (filme_list), validar link e ano, apagar', async () => {
  fresh();
  const f = { action: 'filme_save', title: 'Guardiões da Floresta', synopsis: 'Documentário.', year: 2024, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', cover: png };
  assert.equal((await post({ ...f, videoUrl: 'http://exemplo.com/v' }, ana)).status, 400, 'só https');
  assert.equal((await post({ ...f, videoUrl: 'javascript:alert(1)' }, ana)).status, 400);
  assert.equal((await post({ ...f, year: 1800 }, ana)).status, 400, 'ano fora da faixa');
  const before = media.size;
  const made = await post(f, ana);
  assert.equal(made.status, 200);
  assert.equal(made.data.item.youtube, 'dQw4w9WgXcQ');
  assert.match(made.data.item.cover, /^\/api\/media\?id=/);
  assert.equal(media.size, before + 1);
  assert.equal((await call('GET', made.data.item.cover, null, beto)).status, 200, 'capa visível');
  const list = await get({ view: 'filme_list' }, beto);
  assert.equal(list.data.items.length, 1);
  assert.equal((await get({ view: 'area', type: 'filmes' }, beto)).data.items[0].memberFilm, true, 'aparece na área Filmes');
  assert.equal((await post({ action: 'filme_delete', id: made.data.item.id }, beto)).status, 403);
  assert.equal((await post({ action: 'filme_delete', id: made.data.item.id }, ana)).status, 200);
  assert.equal(media.size, before, 'capa apagada com o filme');
});

test('pagamentos: desligado por padrão; Pix/cartão (contrato); webhook assinado atualiza o pedido', async () => {
  fresh();
  // A main exige ≥1 foto por anúncio (mercado.mjs); o release aceitava sem foto — fixture adaptada.
  const listing = (await post({ action: 'market_save', title: 'Colar', description: 'Sementes.', price: 'R$ 50', category: 'Artesanato', photos: [png] }, ana)).data.item;
  assert.ok(listing?.id, 'anúncio do teste de pagamentos não foi criado');
  const pix = { action: 'pagamento_criar', method: 'pix', amountCents: 5000, target: { type: 'mercado', id: listing.id } };
  assert.equal((await post(pix, beto)).status, 503, 'sem PAGAMENTOS_MODO=mock fica desligado');
  process.env.PAGAMENTOS_MODO = 'mock';
  process.env.PAGAMENTOS_WEBHOOK_SECRET = 'segredo-de-teste-webhook';
  try {
    assert.equal((await post(pix, ana)).status, 400, 'vendedor não paga o próprio anúncio');
    assert.equal((await post({ ...pix, amountCents: 50 }, beto)).status, 400, 'valor mínimo');
    assert.equal((await post({ ...pix, target: { type: 'coletas', id: 99 } }, beto)).status, 404, 'campanha inexistente');
    const p = (await post(pix, beto)).data.pagamento;
    assert.equal(p.status, 'pendente');
    assert.match(p.pix.copiaECola, /^MOCK-PIX\|txid=/);
    const card = { action: 'pagamento_criar', method: 'cartao', amountCents: 2500, target: { type: 'coletas', id: 1 } };
    assert.equal((await post({ ...card, card: { number: '4111111111111111', cvv: '123' } }, beto)).status, 400, 'número do cartão recusado');
    const c = (await post({ ...card, card: { token: 'tok_teste_123456', installments: 3, last4: '1111' } }, beto)).data.pagamento;
    assert.equal(c.card.installments, 3);
    assert.equal(JSON.stringify(state.payments).includes('tok_teste'), false, 'token não é guardado');
    assert.equal((await post({ action: 'pagamento_status', id: p.id }, ana)).status, 404, 'só quem pagou consulta');

    const hook = async (event, { secret = 'segredo-de-teste-webhook', ts = Date.now(), sig } = {}) => {
      const raw = JSON.stringify(event);
      const req = { method: 'POST', headers: { 'x-pagamento-timestamp': String(ts), 'x-pagamento-assinatura': sig ?? signWebhook(secret, ts, raw) }, async *[Symbol.asyncIterator]() { yield Buffer.from(raw); } };
      const res = { statusCode: 200, setHeader() {}, end(v) { this.out = v; } };
      await paymentWebhook(req, res, { store: globalThis.opyModulesStore });
      return { status: res.statusCode, data: JSON.parse(res.out) };
    };
    assert.equal((await hook({ transactionId: p.transactionId, status: 'pago' }, { secret: 'outro' })).status, 401, 'assinatura errada');
    assert.equal((await hook({ transactionId: p.transactionId, status: 'pago' }, { ts: Date.now() - 10 * 60_000 })).status, 401, 'reenvio antigo');
    assert.equal((await hook({ transactionId: 'mock_x', status: 'pago' })).status, 404);
    assert.equal((await hook({ transactionId: p.transactionId, status: 'pago', paidAmountCents: 1 })).status, 409, 'valor diferente');
    const paid = await hook({ transactionId: p.transactionId, status: 'pago', paidAmountCents: 5000 });
    assert.equal(paid.status, 200);
    assert.equal((await post({ action: 'pagamento_status', id: p.id }, beto)).data.pagamento.status, 'pago', 'pedido do Mercado atualizado');
    assert.equal(state.mercadoPago[listing.id], 5000);
    assert.equal((await hook({ transactionId: p.transactionId, status: 'pago' })).data.unchanged, true, 'idempotente');
    assert.equal((await hook({ transactionId: p.transactionId, status: 'recusado' })).status, 409, 'pago não volta a recusado');
    assert.equal((await hook({ transactionId: c.transactionId, status: 'pago' })).status, 200);
    assert.equal(state.coletasArrecadado['1'], 2500, 'campanha de Coletas atualizada');
  } finally { delete process.env.PAGAMENTOS_MODO; delete process.env.PAGAMENTOS_WEBHOOK_SECRET; }
});
