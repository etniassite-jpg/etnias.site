// Suíte automatizada OPY Páginas v1.2 (Parte I e Parte II):
// Valida fluxo de aprovação, RBAC 5 níveis + permissões individuais + travas de segurança,
// categorias/temas dinâmicos, controles de participação, integração Eventos/Mercado, denúncias e estatísticas.
import assert from 'node:assert/strict';
import { rbacAction, effectiveLevel, hasPerm, teamView } from '../../preview/server/rbac.mjs';
import { opyPagesAdminAction, opyPagesAdminView, isPagePublic } from '../../preview/server/opy-pages-admin.mjs';
import { pageAction, pagesList, pageView, allPageEvents } from '../../preview/server/pages.mjs';
import { marketAction, marketList } from '../../preview/server/mercado.mjs';
import { marketAdminAction } from '../../preview/server/market-admin.mjs';
import { areaView } from '../../preview/server/areas.mjs';
import { adminView, adminAction } from '../../preview/server/admin.mjs';

const env = { OPY_ADMIN_USERNAMES: 'superchefe' };
const now = Date.now();
const state = {
  accounts: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Super Chefe', username: 'superchefe', createdAt: now - 10e6 },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Ana Analista', username: 'ana_analista', createdAt: now - 8e6 },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Carlos Criador', username: 'carlos_criador', createdAt: now - 5e6 },
    { id: '44444444-4444-4444-8444-444444444444', name: 'Vera Visitante', username: 'vera_visitante', createdAt: now - 2e6 },
    { id: '55555555-5555-4555-8555-555555555555', name: 'Suporte Etnias', username: 'suporte_etnias', createdAt: now - 1e6 }
  ],
  posts: [],
  pages: [],
  market: [],
  adminLog: []
};

const [superAcc, analystAcc, creatorAcc, visitorAcc, supportAcc] = state.accounts;
const expectFail = (fn, status, msg) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro (${msg})`);
  if (status) assert.equal(err.status, status, `Status esperado ${status}, obtido ${err.status}: ${err.message}`);
};

// 1. RBAC 5 níveis + permissões individuais + travas de segurança (§2.14–§2.15)
assert.equal(effectiveLevel(state, superAcc, env), 'superadmin');
assert.equal(hasPerm(state, superAcc, 'pages_approve', env), true);

rbacAction(state, superAcc, { action: 'admin_team_add', accountId: analystAcc.id, level: 'analyst', roleTitle: 'Analista de Páginas' }, env, now);
rbacAction(state, superAcc, { action: 'admin_team_add', accountId: supportAcc.id, level: 'support', status: 'convite', roleTitle: 'Atendimento' }, env, now);
assert.equal(state.adminTeam[supportAcc.id].status, 'convite');
assert.equal(effectiveLevel(state, analystAcc, env), 'analyst');
assert.equal(hasPerm(state, analystAcc, 'pages_request_correction', env), true);
assert.equal(hasPerm(state, analystAcc, 'pages_approve', env), false);
assert.equal(hasPerm(state, supportAcc, 'pages_approve', env), false);

// Proteção do último superadministrador ativo (§2.15.9 item 6): não se autobloqueia (400) e nível inferior com team_block não bloqueia superadmin (403)
const onlySuperState = { accounts: [{ id: '99999999-9999-4999-8999-999999999999', name: 'Sole Super', username: 'sole_super' }, analystAcc], adminTeam: { '99999999-9999-4999-8999-999999999999': { level: 'superadmin', status: 'ativo' }, [analystAcc.id]: { level: 'admin', status: 'ativo', overrides: { team_block: true } } } };
expectFail(() => rbacAction(onlySuperState, onlySuperState.accounts[0], { action: 'admin_team_block', accountId: '99999999-9999-4999-8999-999999999999', reason: 'Teste' }, { OPY_ADMIN_USERNAMES: '' }, now), 400, 'último superadmin não se bloqueia');
expectFail(() => rbacAction(onlySuperState, analystAcc, { action: 'admin_team_block', accountId: '99999999-9999-4999-8999-999999999999', reason: 'Teste' }, { OPY_ADMIN_USERNAMES: '' }, now), 403, 'admin inferior não bloqueia superadmin');

// Ninguém pode alterar as próprias permissões ou promover além do próprio nível
expectFail(() => rbacAction(state, analystAcc, { action: 'admin_team_update', accountId: analystAcc.id, level: 'superadmin' }, env, now), 400, 'auto-promoção');
expectFail(() => rbacAction(state, analystAcc, { action: 'admin_team_add', accountId: visitorAcc.id, level: 'admin' }, env, now), 403, 'analista sem team_add');

// Bloqueio administrativo não suspende conta pessoal, mas corta acesso imediato ao painel
rbacAction(state, superAcc, { action: 'admin_team_block', accountId: supportAcc.id, reason: 'Férias da equipe' }, env, now);
assert.equal(effectiveLevel(state, supportAcc, env), '');
assert.equal(supportAcc.suspension, undefined, 'Conta pessoal não pode ser suspensa pelo bloqueio administrativo');
expectFail(() => adminView(state, supportAcc, new URLSearchParams(), env, now), 403, 'suporte bloqueado');

// Reativação devolve acesso imediatamente
rbacAction(state, superAcc, { action: 'admin_team_reactivate', accountId: supportAcc.id, reason: 'Retorno de férias' }, env, now);
assert.equal(effectiveLevel(state, supportAcc, env), 'support');
assert.ok(adminView(state, supportAcc, new URLSearchParams(), env, now).opyPages, 'suporte reativado acessa OPY Páginas');

// 2. Categorias e temas dinâmicos (§2.5)
opyPagesAdminAction(state, superAcc, { action: 'opy_cat_save', name: 'Turismo de Base Comunitária', themes: 'Trilhas, Vivências' }, env, now);
const catsView = opyPagesAdminView(state, superAcc, env, now).categories;
const newCat = catsView.find(c => c.name === 'Turismo de Base Comunitária');
assert.ok(newCat && newCat.themes.length === 2, 'Categoria e temas criados');
opyPagesAdminAction(state, superAcc, { action: 'opy_theme_save', categoryId: newCat.id, name: 'Gastronomia Ancestral' }, env, now);
assert.equal(newCat.themes.length, 3, 'Tema adicional associado');

// 3. Fluxo oficial de criação, rascunho, correção, reenvio e aprovação (§2.12–§2.13)
const created = pageAction(state, creatorAcc, {
  action: 'page_create',
  name: 'Ateliê Arte da Floresta',
  tagline: 'Artesanato e grafismo autoral',
  activityType: 'Loja ou estabelecimento comercial',
  category: 'Turismo de Base Comunitária',
  theme: 'Trilhas',
  about: 'Coletivo de artesãos da aldeia.',
  email: 'contato@artefloresta.org',
  whatsapp: '+55 11 98888-7777',
  socials: { instagram: '@artefloresta', facebook: 'artefloresta', youtube: '@arteflorestacanal', tiktok: '@artetiktok', x: '@artex' },
  shopEnabled: true,
  asDraft: true
});
assert.equal(created.status, 'rascunho');

// Invisível publicamente enquanto rascunho
assert.equal(pagesList(state, visitorAcc, new URLSearchParams({ scope: 'all' })).pages.length, 0);
expectFail(() => pageView(state, visitorAcc, created.pageId), 404, 'visitante não vê rascunho');
// Visível para o dono em "Minhas"
assert.equal(pagesList(state, creatorAcc, new URLSearchParams({ scope: 'mine' })).pages.length, 1);

// Envia para análise -> aguardando_aprovacao
pageAction(state, creatorAcc, { action: 'page_submit', pageId: created.pageId });
assert.equal(state.pages[0].status, 'aguardando_aprovacao');
assert.equal(isPagePublic(state.pages[0]), false);

// Analista inicia análise e pede correção; analista NÃO pode aprovar
opyPagesAdminAction(state, analystAcc, { action: 'opy_page_start_review', pageId: created.pageId }, env, now);
assert.equal(state.pages[0].status, 'em_analise');
expectFail(() => opyPagesAdminAction(state, analystAcc, { action: 'opy_page_approve', pageId: created.pageId }, env, now), 403, 'analista não aprova');

opyPagesAdminAction(state, analystAcc, { action: 'opy_page_request_correction', pageId: created.pageId, message: 'Informe a cidade de atuação.' }, env, now);
assert.equal(state.pages[0].status, 'correcao_solicitada');
assert.ok((state.pageNotices || []).some(n => n.userId === creatorAcc.id && n.kind === 'page_correction'), 'notificação de correção gerada');

// Responsável corrige e reenvia
pageAction(state, creatorAcc, { action: 'page_update', pageId: created.pageId, city: 'Manaus, AM' });
pageAction(state, creatorAcc, { action: 'page_submit', pageId: created.pageId });
assert.equal(state.pages[0].status, 'aguardando_aprovacao');

// Superadministrador aprova e ativa
opyPagesAdminAction(state, superAcc, { action: 'opy_page_approve', pageId: created.pageId, reason: 'Cadastro completo' }, env, now);
assert.equal(state.pages[0].status, 'aprovada');
assert.equal(isPagePublic(state.pages[0]), true);
assert.equal(pagesList(state, visitorAcc, new URLSearchParams({ scope: 'all' })).pages.length, 1);
assert.ok(state.pages[0].history.length >= 5, 'histórico completo preservado');

// Rejeição exige justificativa obrigatória
const second = pageAction(state, creatorAcc, { action: 'page_create', name: 'Página Teste Rejeição', category: 'Outro' });
expectFail(() => opyPagesAdminAction(state, superAcc, { action: 'opy_page_reject', pageId: second.pageId, reason: '' }, env, now), 400, 'justificativa obrigatória na rejeição');
opyPagesAdminAction(state, superAcc, { action: 'opy_page_reject', pageId: second.pageId, reason: 'Duplicada' }, env, now);
assert.equal(state.pages[1].status, 'rejeitada');

// 4. Participação, todas as 5 redes sociais, visibilidade, Agenda → Eventos, Loja → Mercado, Denúncia e Estatísticas
pageAction(state, creatorAcc, { action: 'page_settings', pageId: created.pageId, allowComments: false, allowVisitorPosts: true, shopEnabled: true, visibility: 'followers' });
const pv = pageView(state, visitorAcc, created.pageId);
assert.equal(pv.allowComments, false);
assert.equal(pv.allowVisitorPosts, true);
assert.equal(pv.canPostVisitor, true);
assert.equal(pv.visibility, 'followers');
assert.equal(pv.socials.instagram, '@artefloresta');
assert.equal(pv.socials.facebook, 'artefloresta');
assert.equal(pv.socials.youtube, '@arteflorestacanal');
assert.equal(pv.socials.tiktok, '@artetiktok');
assert.equal(pv.socials.x, '@artex');

// Edição administrativa de categoria/tema com registro no histórico (§2.15.5 A)
opyPagesAdminAction(state, superAcc, { action: 'opy_page_admin_edit', pageId: created.pageId, category: 'Turismo de Base Comunitária', theme: 'Gastronomia Ancestral', reason: 'Ajuste de taxonomia' }, env, now);
assert.equal(state.pages[0].theme, 'Gastronomia Ancestral');

// Evento criado na página aparece na área geral de Eventos
pageAction(state, creatorAcc, { action: 'page_event_save', pageId: created.pageId, title: 'Feira Cultural na Aldeia', startsAt: now + 864e5, place: 'Praça Central', description: 'Exposição aberta' });
assert.equal(allPageEvents(state, now).length, 1);
const evArea = areaView(state, visitorAcc, new URLSearchParams({ type: 'eventos' }));
assert.ok(evArea.items.some(i => i.pageEvent && i.title === 'Feira Cultural na Aldeia'), 'evento da página integrado em /eventos/');

// Produto cadastrado na loja da página aparece no Mercado com vínculo da página (após aprovação comercial v1.1 §7.1)
marketAdminAction(state, superAcc, { action: 'market_admin_store_decide', pageId: created.pageId, decision: 'aprovar', reason: 'Autorização comercial aprovada para integração Loja → Mercado' }, env, now);
marketAction(state, creatorAcc, { action: 'market_save', pageId: created.pageId, title: 'Cesto Arumã', description: 'Feito à mão', price: 'R$ 150', category: 'Artesanato', location: 'Manaus' }, [{ id: '80000000-0000-4000-8000-000000000001', kind: 'image', name: 'cesto.jpg' }]);
const mkList = marketList(state, visitorAcc);
assert.equal(mkList.length, 1);
assert.equal(mkList[0].page?.id, created.pageId);
assert.equal(pageView(state, visitorAcc, created.pageId).products.length, 1);

// Estatísticas reais de visita
pageAction(state, visitorAcc, { action: 'page_visit', pageId: created.pageId });
const ownerView = pageView(state, creatorAcc, created.pageId);
assert.equal(ownerView.stats.viewsDay, 1);
assert.equal(ownerView.stats.viewsMonth, 1);

// Denúncia -> advertência -> suspensão oculta página e produtos -> reativação volta tudo
pageAction(state, visitorAcc, { action: 'page_report', pageId: created.pageId, reason: 'Teste de denúncia', details: 'Verificação de fluxo' });
const repId = state.pageReports[0].id;
opyPagesAdminAction(state, superAcc, { action: 'opy_page_report_decide', reportId: repId, decision: 'advertir', reason: 'Ajustar descrição' }, env, now);
assert.equal(state.pages[0].warnings.length, 1);

opyPagesAdminAction(state, superAcc, { action: 'opy_page_suspend', pageId: created.pageId, days: 7, reason: 'Suspensão temporária de teste' }, env, now);
assert.equal(isPagePublic(state.pages[0], now), false);
assert.equal(marketList(state, visitorAcc).length, 0, 'produtos da página suspensa somem do Mercado');

opyPagesAdminAction(state, superAcc, { action: 'opy_page_unsuspend', pageId: created.pageId, reason: 'Regularizada' }, env, now);
assert.equal(isPagePublic(state.pages[0], now), true);
assert.equal(marketList(state, visitorAcc).length, 1, 'produtos voltam ao Mercado após reativação');

// Valida integração completa no adminAction / adminView
const fullAdmin = adminView(state, superAcc, new URLSearchParams(), env, now);
assert.equal(fullAdmin.level, 'superadmin');
assert.equal(fullAdmin.opyPages.overview.approvedActive, 1);
assert.equal(fullAdmin.opyPages.overview.rejected, 1);
assert.ok(teamView(state, superAcc, env).members.length >= 3);

// 5. Exclusão administrativa de página (opy_page_delete): exige motivo, bloqueia com pedido ativo e limpa produtos/eventos/chats
state.marketOrders ||= [];
state.marketOrders.push({ id: 'ord-ativo-1', pageId: created.pageId, buyerId: visitorAcc.id, sellerId: creatorAcc.id, status: 'pago', totalCents: 15000, createdAt: now });
assert.throws(() => opyPagesAdminAction(state, superAcc, { action: 'opy_page_delete', pageId: created.pageId, reason: '' }, env, now), /justificativa da exclusão/i);
assert.throws(() => opyPagesAdminAction(state, superAcc, { action: 'opy_page_delete', pageId: created.pageId, reason: 'Teste bloqueio pedido' }, env, now), /pedido\(s\) em andamento/i);
state.marketOrders[0].status = 'entregue';
state.chatGroups ||= [];
state.chatGroups.push({ id: 'cg-page-1', pageId: created.pageId, name: 'Chat da Página' });
const delPageRes = opyPagesAdminAction(state, superAcc, { action: 'opy_page_delete', pageId: created.pageId, reason: 'Encerramento administrativo' }, env, now);
assert.equal(delPageRes.deleted, true);
assert.equal(state.pages.some(p => p.id === created.pageId), false, 'Página deve ser removida');
assert.equal(state.market.filter(m => m.pageId === created.pageId).length, 0, 'Produtos da loja da página devem ser removidos');
assert.equal(state.chatGroups.some(g => g.pageId === created.pageId), false, 'Chat da página deve ser removido');
assert.equal(allPageEvents(state, now).length, 0, 'Eventos da página devem ser removidos');
assert.equal(state.marketOrders.length, 1, 'Histórico de pedidos deve permanecer intacto');
assert.ok(state.adminLog.some(l => l.action === 'Página excluída pela administração' && l.pageId === created.pageId));
assert.ok(state.pageNotices.some(n => n.userId === creatorAcc.id && n.kind === 'page_deleted'));

console.log('OPY_PAGES_V12_ALL_TESTS_PASS');
