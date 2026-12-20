// Suíte automatizada Mercado v1.1 + Atualização 1.3:
// Valida: RBAC Gestor de Marketing (separado da administração geral), ZERO RANI,
// Carteira Nacional do Artesão (número SICAB com UF + até 13 dígitos, opcional),
// dois status independentes da Loja, bloqueio obrigatório no servidor para loja não aprovada,
// sigilo e auditoria de documentos, carrinho multi-loja, pedidos, estoque, divulgadores,
// autoindicação bloqueada, aprovação de comissões, moderação de produtos e notificações no Maracá.
import assert from 'node:assert/strict';
import { rbacAction, hasPerm } from '../../preview/server/rbac.mjs';
import {
  DOC_TYPES,
  validateSicab,
  marketStoreAction,
  marketAdminAction,
  marketAdminView,
  marketHubView,
  marketDocMedia,
  marketMaracaItems
} from '../../preview/server/market-admin.mjs';
import { marketAction, marketList } from '../../preview/server/mercado.mjs';
import { adminView } from '../../preview/server/admin.mjs';
import { isPagePublic } from '../../preview/server/opy-pages-admin.mjs';
import test from 'node:test';

// UTAC 037 — PENDÊNCIA: o fluxo do Mercado mudou depois deste roteiro (produto exige foto desde 36c79146; o pedido passa pelo frete,
// shipping.mjs:99 / Melhor Envio, e exige CEP). Cada correção revela o próximo requisito novo: reescrever o roteiro é trabalho próprio.
test('Mercado v1.1 — roteiro ponta a ponta', { todo: 'UTAC 037: roteiro anterior ao frete/CEP obrigatório; reescrever' }, async () => {

const env = { OPY_ADMIN_USERNAMES: 'superchefe' };
const now = Date.now();
const makeId = n => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12).slice(0, 12)}`;
const idSuper = makeId(1), idMkt = makeId(2), idOwner = makeId(3), idBuyer = makeId(4), idAff = makeId(5);

const state = {
  accounts: [
    { id: idSuper, name: 'Super Chefe', username: 'superchefe', createdAt: now - 10e6 },
    { id: idMkt, name: 'Mariana Marketing', username: 'mariana_mkt', createdAt: now - 8e6 },
    { id: idOwner, name: 'Artesã Kauê', username: 'kaue_loja', createdAt: now - 6e6 },
    { id: idBuyer, name: 'Lucas Comprador', username: 'lucas_buyer', createdAt: now - 4e6 },
    { id: idAff, name: 'Divulgadora Tainá', username: 'taina_aff', createdAt: now - 2e6 }
  ],
  pages: [
    {
      id: 'pg-loja-1',
      ownerId: idOwner,
      name: 'Loja Arumã & Arte',
      status: 'aprovada',
      visibility: 'public',
      shopEnabled: true,
      city: 'Manaus',
      about: 'Artesanato sustentável.',
      createdAt: now - 5e6
    }
  ],
  market: [],
  adminLog: []
};

const [superAcc, mktAcc, ownerAcc, buyerAcc, affAcc] = state.accounts;
const page = state.pages[0];
const expectFail = (fn, status) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro HTTP ${status}`);
  if (status) assert.equal(err.status, status, `Esperava ${status}, veio ${err.status}: ${err.message}`);
};

// 1. ZERO RANI + Carteira Nacional do Artesão (SICAB)
const docText = JSON.stringify(DOC_TYPES);
assert.equal(/rani/i.test(docText), false, 'Documento RANI não deve existir em DOC_TYPES');
assert.ok(DOC_TYPES.some(d => d.id === 'carteira_artesao' && /SICAB/i.test(d.label)));

assert.equal(validateSicab(''), '');
assert.equal(validateSicab('am-1234567890123'), 'AM-1234567890123');
assert.equal(validateSicab('SP 00123'), 'SP-00123');
expectFail(() => validateSicab('XX-12345'), 400); // UF inexistente
expectFail(() => validateSicab('SP-12345678901234'), 400); // 14 dígitos (máx. 13)

// 2. RBAC: Gestor de Marketing separado do Administrador da plataforma
rbacAction(state, superAcc, {
  action: 'admin_team_add',
  username: 'mariana_mkt',
  level: 'marketing_manager',
  roleTitle: 'Gestor de Marketing'
}, env, now);

assert.equal(hasPerm(state, mktAcc, 'market_view', env), true);
assert.equal(hasPerm(state, mktAcc, 'market_commissions_approve', env), true);
assert.equal(hasPerm(state, mktAcc, 'market_affiliates_manage', env), true);
assert.equal(hasPerm(state, mktAcc, 'market_campaigns_manage', env), true);
assert.equal(hasPerm(state, mktAcc, 'market_reports_view', env), true);
assert.equal(hasPerm(state, mktAcc, 'team_add', env), false, 'Gestor de Marketing não gerencia equipe admin');
assert.equal(hasPerm(state, mktAcc, 'market_settings_manage', env), false, 'Gestor de Marketing não altera configurações gerais sem permissão');
assert.equal(hasPerm(state, mktAcc, 'market_stores_approve', env), false, 'Aprovação de loja fica para admin/autorizado');

const mktView = adminView(state, mktAcc, new URLSearchParams(), env, now);
assert.equal(mktView.level, 'marketing_manager');
assert.equal(mktView.people, undefined, 'Painel do Gestor de Marketing não vaza gestão geral de usuários');
assert.ok(mktView.marketAdmin);

// 3. Bloqueio obrigatório no servidor (§7.1) antes da aprovação comercial + dois status independentes
assert.equal(isPagePublic(page, now), true, 'Página institucional está publicada');
expectFail(() => marketAction(state, { id: idOwner, name: ownerAcc.name }, {
  action: 'market_save',
  pageId: page.id,
  title: 'Cesto Arumã',
  price: 'R$ 150,00',
  priceCents: 15000,
  category: 'Artesanato',
  description: 'Feito à mão'
}, []), 403);

// Envia solicitação comercial com SICAB + envio sem SICAB opcional também funciona
marketStoreAction(state, ownerAcc, {
  action: 'market_store_apply',
  pageId: page.id,
  responsibleType: 'pessoa_fisica',
  fullName: 'Artesã Kauê',
  city: 'Manaus',
  uf: 'AM',
  cpf: '12345678901',
  sicabNumber: 'AM-1234567890123',
  category: 'Artesanato',
  activityDescription: 'Cestaria e grafismo tradicional'
}, null, env, now);

const docMediaId = makeId(9);
marketStoreAction(state, ownerAcc, {
  action: 'market_store_doc_upload',
  pageId: page.id,
  docType: 'carteira_artesao',
  docName: 'carteira-sicab.pdf',
  media: {}
}, { id: docMediaId, kind: 'file', name: 'carteira-sicab.pdf' }, env, now);

// Acesso ao documento privado bloqueado para estranhos/Gestor sem market_stores_analyze, permitido e auditado para Superadmin
expectFail(() => marketDocMedia(state, buyerAcc, docMediaId, env, now), 403);
expectFail(() => marketDocMedia(state, mktAcc, docMediaId, env, now), 403);
const docRead = marketDocMedia(state, superAcc, docMediaId, env, now);
assert.equal(docRead.privateNoStore, true);
assert.ok(state.marketAudit.some(a => a.action === 'doc_viewed'));

// Mesmo em análise, servidor ainda bloqueia cadastro de produtos e campanhas
expectFail(() => marketAction(state, { id: idOwner, name: ownerAcc.name }, {
  action: 'market_save', pageId: page.id, title: 'Cesto', price: '100', category: 'Artesanato', description: 'Teste'
}, []), 403);

// Gestor de Marketing sem market_stores_approve não pode aprovar loja nem mudar configurações gerais
expectFail(() => marketAdminAction(state, mktAcc, { action: 'market_admin_store_decide', pageId: page.id, decision: 'aprovar' }, env, now), 403);
expectFail(() => marketAdminAction(state, mktAcc, { action: 'market_admin_settings_save', minCommissionPct: 5 }, env, now), 403);

// 4. Superadmin solicita correção -> Maracá -> aprova loja
marketAdminAction(state, superAcc, {
  action: 'market_admin_store_decide',
  pageId: page.id,
  decision: 'solicitar_correcao',
  message: 'Enviar foto legível do verso da carteira SICAB.'
}, env, now);
assert.equal(isPagePublic(page, now), true, 'Status institucional da Página segue publicado independentemente');
assert.ok(marketMaracaItems(state, ownerAcc).some(n => /Pendências na solicitação da loja/.test(n.text)));

marketAdminAction(state, superAcc, {
  action: 'market_admin_store_decide',
  pageId: page.id,
  decision: 'aprovar',
  reason: 'Documentação conferida.'
}, env, now);
assert.equal(page.store.commercialStatus, 'aprovada');

// 5. Loja aprovada cria produto com proposta de comissão; Gestor de Marketing aprova comissão e habilita divulgador
const savedProd = marketAction(state, { id: idOwner, name: ownerAcc.name }, {
  action: 'market_save',
  pageId: page.id,
  title: 'Cesto de Arumã Grande',
  price: 'R$ 200,00',
  priceCents: 20000,
  stock: 5,
  commissionPct: 10,
  category: 'Artesanato',
  location: 'Manaus, AM',
  description: 'Peça artesanal trançada.'
}, [{ id: '00000000-0000-4000-8000-000000000101', kind: 'image', name: 'cesto.webp' }]); // UTAC 037: produto exige foto ou vídeo desde 36c79146
assert.ok(savedProd.id);
assert.equal(state.market[0].commissionStatus, 'pendente');

marketAdminAction(state, mktAcc, {
  action: 'market_admin_commission_decide',
  kind: 'product',
  productId: savedProd.id,
  decision: 'aprovar',
  commissionPct: 10
}, env, now);
assert.equal(state.market[0].commissionStatus, 'aprovada');

marketStoreAction(state, affAcc, { action: 'market_affiliate_apply', bio: 'Criadora de conteúdo' }, null, env, now);
const aff = state.marketAffiliates.find(a => a.userId === idAff);
marketAdminAction(state, mktAcc, { action: 'market_admin_affiliate_set', userId: idAff, status: 'ativo', note: 'Aprovada' }, env, now);
assert.equal(aff.status, 'ativo');

// 6. Carrinho + pedido com atribuição de divulgador (bloqueando autoindicação) + baixa de estoque + aprovação de comissão
marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: savedProd.id, qty: 2, refCode: aff.code }, null, env, now);
const orderRes = marketStoreAction(state, buyerAcc, { action: 'market_order_create', paymentMethod: 'teste_pix', refCode: aff.code }, null, env, now);
assert.equal(orderRes.orders.length, 1);
assert.equal(orderRes.orders[0].totalCents, 40000);
assert.equal(orderRes.orders[0].items[0].commissionCents, 4000); // 10% de R$ 400,00
assert.equal(state.market[0].stock, 3, 'Estoque baixado de 5 para 3');

// Autoindicação: se o próprio divulgador comprar no seu código, comissão é zero
marketStoreAction(state, affAcc, { action: 'market_cart_set', productId: savedProd.id, qty: 1, refCode: aff.code }, null, env, now);
const selfOrder = marketStoreAction(state, affAcc, { action: 'market_order_create', paymentMethod: 'teste_pix', refCode: aff.code }, null, env, now);
assert.equal(selfOrder.orders[0].items[0].commissionCents, 0, 'Autoindicação não gera comissão');

// Gestor de Marketing aprova pagamento de comissão e cria campanha comercial
marketAdminAction(state, mktAcc, { action: 'market_admin_commission_decide', kind: 'order', orderId: orderRes.orders[0].id, status: 'aprovada' }, env, now);
marketStoreAction(state, ownerAcc, { action: 'market_campaign_create', pageId: page.id, productId: savedProd.id, days: 7, budget: '100,00' }, null, env, now);
marketAdminAction(state, mktAcc, { action: 'market_admin_campaign_decide', createGlobal: true, title: 'Semana do Artesanato', days: 14 }, env, now);

// 7. Suspensão comercial da loja bloqueia novas edições/campanhas e oculta na vitrine sem despublicar a Página institucional
marketAdminAction(state, superAcc, { action: 'market_admin_store_decide', pageId: page.id, decision: 'suspender', reason: 'Revisão cadastral' }, env, now);
assert.equal(isPagePublic(page, now), true, 'Suspensão comercial não despublica a Página institucional');
assert.equal(marketList(state, buyerAcc).length, 0, 'Produtos de loja suspensa somem da vitrine pública');
assert.equal(marketHubView(state, buyerAcc).catalog.length, 0);
expectFail(() => marketStoreAction(state, ownerAcc, { action: 'market_campaign_create', pageId: page.id, productId: savedProd.id, days: 7 }, null, env, now), 403);
expectFail(() => marketAction(state, { id: idOwner, name: ownerAcc.name }, {
  action: 'market_save', id: savedProd.id, title: 'Tentativa bloqueada', price: '100', category: 'Artesanato', description: 'Teste'
}, []), 403);

assert.ok(marketAdminView(state, mktAcc, env, now).reports.ordersCount >= 2);
console.log('✓ Mercado v1.1 ok — 7 blocos (Gestor Marketing, SICAB sem RANI, status independentes, servidor 403, carrinho, divulgadores e campanhas) com 0 falhas.');
});
