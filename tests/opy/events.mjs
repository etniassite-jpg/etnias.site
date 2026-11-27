// Suíte automatizada OPY Eventos (§§1–17):
// Cobre migração automática de page.events[], criação pessoal e vinculada a Página do OPY,
// aprovação obrigatória na Maloca dos Caciques, destaque exclusivo admin, capacidade máxima,
// inscrição formal com código QR + check-in único, privacidade showAttendees, Maracá,
// bate-papo do evento com isolamento de bloqueio 1:1, Memória/comentários/compartilhamento,
// Minha Agenda, Conexão, busca global e fluxo HTTP completo via /api/community.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initialState } from '../../preview/server/store.mjs';
import {
  eventAction,
  eventsHomeView,
  eventDetailView,
  myAgendaView,
  ensureEvents,
  searchEvents,
  eventsMaracaItems,
  activeEventsForConexao
} from '../../preview/server/events.mjs';
import { eventsAdminAction, eventsAdminView } from '../../preview/server/events-admin.mjs';
import { pageAction, pageView, allPageEvents } from '../../preview/server/pages.mjs';
import { opyPagesAdminAction } from '../../preview/server/opy-pages-admin.mjs';
import { chatAction, chatSnapshot } from '../../preview/server/chat.mjs';
import { rbacAction } from '../../preview/server/rbac.mjs';
import { startServer } from './helpers-server.mjs';

const env = { OPY_ADMIN_USERNAMES: 'cacique' };
const keyOf = a => `id:${a.id}`;
const mkAcc = (id, username, name, extra = {}) => ({
  id,
  username,
  name,
  belonging: 'indigena',
  povo: 'Guarani Mbya',
  createdAt: 1000,
  verified: true,
  ...extra
});

const adminAcc = mkAcc('10000000-0000-4000-8000-000000000001', 'cacique', 'Cacique Admin');
const modAcc = mkAcc('10000000-0000-4000-8000-000000000002', 'modera', 'Moderadora Yara');
const orgAcc = mkAcc('10000000-0000-4000-8000-000000000003', 'organizador', 'Tainá Organizadora');
const partA = mkAcc('10000000-0000-4000-8000-000000000004', 'participantea', 'Kauê Participante');
const partB = mkAcc('10000000-0000-4000-8000-000000000005', 'participanteb', 'Potira Visitante');

function mkBaseState() {
  const state = initialState();
  state.accounts = [adminAcc, modAcc, orgAcc, partA, partB];
  state.pages = [];
  state.events = [];
  rbacAction(state, adminAcc, { action: 'admin_team_add', accountId: modAcc.id, level: 'moderator', roleTitle: 'Moderação Eventos' }, env);
  return state;
}

test('eventos: migração automática de page.events[] legado preserva compatibilidade e integra vitrine/agenda', () => {
  const now = Date.now();
  const state = mkBaseState();
  state.pages.push({
    id: 'pg-legado-1',
    name: 'Aldeia Cultural',
    category: 'Arte & Cultura',
    ownerId: orgAcc.id,
    status: 'aprovada',
    admins: [keyOf(orgAcc)],
    followers: [keyOf(partA)],
    events: [
      {
        id: 'legacy-ev-1',
        title: 'Mutirão da Casa de Reza',
        startsAt: now + 86400e3,
        place: 'Tekoa Tenondé',
        description: 'Encontro comunitário tradicional.',
        going: [partA.id],
        createdAt: now - 5000
      }
    ],
    createdAt: now - 10000
  });

  ensureEvents(state);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].id, 'legacy-ev-1');
  assert.equal(state.events[0].pageId, 'pg-legado-1');
  assert.equal(state.events[0].status, 'aprovado');

  const pgView = pageView(state, partA, 'pg-legado-1');
  assert.equal(pgView.events.length, 1);
  assert.equal(pgView.events[0].iGo, true);

  const legacyList = allPageEvents(state);
  assert.ok(legacyList.some(x => x.id === 'legacy-ev-1'));

  const home = eventsHomeView(state, partA, new URLSearchParams({ scope: 'all' }), now);
  assert.ok(home.sections.upcoming.some(x => x.id === 'legacy-ev-1'));
});

test('eventos: criação pessoal e por Página do OPY exige aprovação na Maloca; destaque é exclusivo de admin', () => {
  const now = Date.now();
  const state = mkBaseState();

  // Cria e aprova Página para o organizador
  const pgRes = pageAction(state, orgAcc, {
    action: 'page_create',
    name: 'Coletivo Audiovisual Tukano',
    tagline: 'Cinema indígena e oficinas culturais',
    activityType: 'Coletivo cultural',
    category: 'Educação & Saberes',
    about: 'Página oficial de oficinas, cinema indígena e eventos culturais.'
  }, env, now);
  opyPagesAdminAction(state, adminAcc, { action: 'opy_page_approve', pageId: pgRes.pageId }, env, now);

  // Evento vinculado à página começa aguardando aprovação (§9.1)
  const evPageRes = eventAction(state, orgAcc, {
    action: 'event_create',
    pageId: pgRes.pageId,
    title: 'Mostra de Cinema Indígena',
    description: 'Exibição de curtas realizados por jovens realizadores.',
    category: 'Artístico',
    theme: 'Cinema e mostra',
    modality: 'presencial',
    startsAt: now + 3 * 86400e3,
    endsAt: now + 3 * 86400e3 + 3 * 3600e3,
    uf: 'AM',
    city: 'Manaus',
    address: 'Centro Cultural Povos da Amazônia'
  }, null, env, now);
  assert.equal(evPageRes.status, 'aguardando_aprovacao');

  // Ainda não aparece na vitrine pública nem em searchEvents
  assert.equal(eventsHomeView(state, partA, new URLSearchParams(), now).sections.upcoming.length, 0);
  assert.equal(searchEvents(state, partA, 'Cinema', now).length, 0);

  // Visível na fila da Maloca dos Caciques
  const admBefore = eventsAdminView(state, modAcc, env, now);
  assert.equal(admBefore.overview.pendingApproval, 1);

  // Moderador aprova, mas não pode destacar -> 403 (§9.3 só admin/superadmin)
  eventsAdminAction(state, modAcc, {
    action: 'admin_event_decision',
    eventId: evPageRes.eventId,
    decision: 'aprovar'
  }, env, now);
  assert.throws(
    () => eventsAdminAction(state, modAcc, { action: 'admin_event_decision', eventId: evPageRes.eventId, decision: 'destacar' }, env, now),
    e => e.status === 403
  );

  // Admin destaca
  eventsAdminAction(state, adminAcc, {
    action: 'admin_event_decision',
    eventId: evPageRes.eventId,
    decision: 'destacar'
  }, env, now);

  const home = eventsHomeView(state, partA, new URLSearchParams(), now);
  assert.equal(home.sections.featured.length, 1);
  assert.equal(home.sections.featured[0].id, evPageRes.eventId);
  assert.equal(home.sections.featured[0].organizer.name, 'Coletivo Audiovisual Tukano');
  assert.equal(searchEvents(state, partA, 'Cinema', now).length, 1);

  // Conexão enxerga evento ativo para cidade/tema
  const cx = activeEventsForConexao(state, now);
  assert.equal(cx.length, 1);
  assert.equal(cx[0].id, evPageRes.eventId);
  assert.equal(cx[0].pageName, 'Coletivo Audiovisual Tukano');
  assert.ok(cx[0].place.includes('Centro Cultural'));

  // Página enxerga o evento unificado
  const pv = pageView(state, partA, pgRes.pageId);
  assert.equal(pv.events.length, 1);
  assert.equal(pv.events[0].id, evPageRes.eventId);
});

test('eventos: inscrição formal gera QR Code único, valida check-in sem duplicidade e respeita capacidade/privacidade', () => {
  const now = Date.now();
  const state = mkBaseState();

  const evRes = eventAction(state, orgAcc, {
    action: 'event_create',
    title: 'Oficina de Língua Guarani',
    description: 'Oficina prática com vagas limitadas e certificado.',
    category: 'Educacional',
    modality: 'hibrido',
    startsAt: now + 2 * 86400e3,
    endsAt: now + 2 * 86400e3 + 7200e3,
    city: 'São Paulo',
    address: 'Casa de Cultura',
    capacity: 1,
    registrationMode: 'formal',
    showAttendees: false
  }, null, env, now);
  eventsAdminAction(state, adminAcc, { action: 'admin_event_decision', eventId: evRes.eventId, decision: 'aprovar' }, env, now);

  // Participante A faz inscrição formal
  const regA = eventAction(state, partA, {
    action: 'event_register',
    eventId: evRes.eventId,
    name: 'Kauê Participante',
    contact: 'kaue@etnias.test',
    note: 'Vou levar material de apoio.'
  }, null, env, now);
  assert.ok(regA.registration.shortCode.startsWith('ETN-'));
  assert.ok(regA.registration.ticketCode);

  // Participante B esbarra no limite de vagas (capacity = 1) -> 409
  assert.throws(
    () => eventAction(state, partB, { action: 'event_register', eventId: evRes.eventId, name: 'Potira' }, null, env, now),
    e => e.status === 409
  );

  // Privacidade showAttendees = false: visitante não vê lista; organizador vê
  const detailVisitor = eventDetailView(state, partB, evRes.eventId, now);
  assert.equal(detailVisitor.attendees.length, 0);
  const detailOrg = eventDetailView(state, orgAcc, evRes.eventId, now);
  assert.equal(detailOrg.registrations.length, 1);

  // Terceiro tenta fazer check-in -> 403
  assert.throws(
    () => eventAction(state, partB, { action: 'event_checkin', eventId: evRes.eventId, code: regA.registration.shortCode }, null, env, now),
    e => e.status === 403
  );

  // Organizador valida check-in pelo shortCode
  const chk1 = eventAction(state, orgAcc, {
    action: 'event_checkin',
    eventId: evRes.eventId,
    code: regA.registration.shortCode.toLowerCase()
  }, null, env, now);
  assert.equal(chk1.checkin.kind, 'formal');
  assert.equal(chk1.checkin.shortCode, regA.registration.shortCode);

  // Check-in duplicado -> 409
  assert.throws(
    () => eventAction(state, orgAcc, { action: 'event_checkin', eventId: evRes.eventId, code: regA.registration.ticketCode }, null, env, now),
    e => e.status === 409
  );

  // Cancelar inscrição após check-in -> 409
  assert.throws(
    () => eventAction(state, partA, { action: 'event_register_cancel', eventId: evRes.eventId }, null, env, now),
    e => e.status === 409
  );

  // Minha Agenda do partA lista o ingresso/QR
  const ag = myAgendaView(state, partA, now);
  assert.equal(ag.registered.length, 1);
  assert.equal(ag.registered[0].ticket.shortCode, regA.registration.shortCode);
});

test('eventos: Maracá notifica reagendamento/aviso/cancelamento, chat do evento respeita chatEnabled e bloqueio 1:1', () => {
  const now = Date.now();
  const state = mkBaseState();

  const evRes = eventAction(state, adminAcc, {
    action: 'event_create',
    title: 'Assembleia Geral das Lideranças',
    description: 'Reunião com transmissão ao vivo e sala de bate-papo.',
    category: 'Político e Mobilização',
    modality: 'online',
    startsAt: now + 5 * 86400e3,
    endsAt: now + 5 * 86400e3 + 3600e3,
    streamUrl: 'https://etnias.site/live',
    chatEnabled: true
  }, null, env, now);
  // Admin possui autoApproveAdmins = true por padrão
  assert.equal(evRes.status, 'aprovado');

  eventAction(state, partA, { action: 'event_rsvp', eventId: evRes.eventId }, null, env, now);
  eventAction(state, partB, { action: 'event_rsvp', eventId: evRes.eventId }, null, env, now);

  // Entra no chat do evento
  const chatRes = eventAction(state, partA, { action: 'event_chat', eventId: evRes.eventId }, null, env, now);
  assert.ok(chatRes.chatKey.startsWith('group:'));
  eventAction(state, partB, { action: 'event_chat', eventId: evRes.eventId }, null, env, now);

  // Isolamento de bloqueio 1:1: sala coletiva de evento continua aberta para ambos mesmo com bloqueio 1:1
  state.chatBlocks = { [keyOf(partA)]: [keyOf(partB)] };
  chatAction(state, partB, { action: 'dm', toKey: chatRes.chatKey, text: 'Mensagem no chat do evento', clientId: randomUUID() }, null, env);
  const snapA = chatSnapshot(state, partA, new URLSearchParams({ key: chatRes.chatKey }));
  assert.equal(snapA.messages.some(m => m.text === 'Mensagem no chat do evento'), true);

  // Dono desativa bate-papo
  eventAction(state, adminAcc, { action: 'event_update', eventId: evRes.eventId, chatEnabled: false }, null, env, now);
  assert.throws(
    () => eventAction(state, partA, { action: 'event_chat', eventId: evRes.eventId }, null, env, now),
    e => e.status === 403
  );

  // Reagendamento + Aviso + Memória + Feed Share + Maracá
  eventAction(state, adminAcc, { action: 'event_update', eventId: evRes.eventId, startsAt: now + 6 * 86400e3, endsAt: now + 6 * 86400e3 + 7200e3 }, null, env, now);
  eventAction(state, adminAcc, { action: 'event_update_post', eventId: evRes.eventId, text: 'Horário ajustado para 15h.' }, null, env, now);
  eventAction(state, partA, { action: 'event_comment', eventId: evRes.eventId, text: 'Estaremos presentes!' }, null, env, now);
  const postsBefore = state.posts.length;
  eventAction(state, adminAcc, { action: 'event_memory_add', eventId: evRes.eventId, title: 'Ata inicial', text: 'Documento preparatório disponível.' }, null, env, now);
  eventAction(state, partA, { action: 'event_share', eventId: evRes.eventId, toFeed: true, text: 'Venham participar!' }, null, env, now);
  assert.equal(state.posts.length, postsBefore + 1);
  assert.ok(state.posts.some(p => p.eventId === evRes.eventId));

  const maracaA = eventsMaracaItems(state, partA);
  assert.ok(maracaA.some(n => /horário|Atualização/.test(n.text)));

  // Cancelamento notifica participantes e bloqueia novas inscrições
  eventAction(state, adminAcc, { action: 'event_cancel', eventId: evRes.eventId, reason: 'Chuva intensa na aldeia' }, null, env, now);
  assert.throws(
    () => eventAction(state, partB, { action: 'event_register', eventId: evRes.eventId, name: 'Potira' }, null, env, now),
    e => e.status === 404 || e.status === 400
  );
});

test('eventos HTTP E2E (/api/community): criação, aprovação Maloca, inscrição QR e check-in', async () => {
  const srv = await startServer({ env: { OPY_ADMIN_USERNAMES: 'admin_ev' } });
  try {
    const regAdmin = await srv.api({ action: 'register', name: 'Admin Eventos', username: 'admin_ev', googleKey: 'adminev@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    assert.equal(regAdmin.status, 200);

    const regOrg = await srv.api({ action: 'register', name: 'Org Eventos', username: 'org_ev', googleKey: 'orgev@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    assert.equal(regOrg.status, 200);

    const regUser = await srv.api({ action: 'register', name: 'User Eventos', username: 'user_ev', googleKey: 'userev@etnias.test', password: 'SenhaForte123!', acceptTerms: true });
    assert.equal(regUser.status, 200);

    const now = Date.now();
    // Organizador comum cria evento -> aguardando aprovação
    const cr = await srv.api({
      action: 'event_create',
      title: 'Festival das Águas HTTP',
      description: 'Encontro cultural e celebração das águas.',
      category: 'Cultural',
      modality: 'presencial',
      startsAt: now + 4 * 86400e3,
      endsAt: now + 4 * 86400e3 + 3600e3,
      uf: 'MS',
      city: 'Aquidauana',
      address: 'Aldeia Bananal'
    }, { cookie: regOrg.cookie });
    assert.equal(cr.status, 200);
    assert.equal(cr.data.status, 'aguardando_aprovacao');

    // Admin aprova na Maloca via POST /api/community
    const ap = await srv.api({
      action: 'admin_event_decision',
      eventId: cr.data.eventId,
      decision: 'aprovar'
    }, { cookie: regAdmin.cookie });
    assert.equal(ap.status, 200);

    // Usuário busca na vitrine e no detalhe
    const listRes = await srv.get('/api/community?view=events&q=Águas', { cookie: regUser.cookie });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.sections.upcoming.length, 1);

    // Inscrição formal via HTTP
    const joinRes = await srv.api({
      action: 'event_register',
      eventId: cr.data.eventId,
      name: 'User Eventos',
      contact: 'userev@etnias.test'
    }, { cookie: regUser.cookie });
    assert.equal(joinRes.status, 200);
    const code = joinRes.data.registration.shortCode;
    assert.ok(code.startsWith('ETN-'));

    // Check-in via HTTP
    const chk = await srv.api({
      action: 'event_checkin',
      eventId: cr.data.eventId,
      code
    }, { cookie: regOrg.cookie });
    assert.equal(chk.status, 200);
    assert.equal(chk.data.checkin.shortCode, code);

    // Duplicado -> 409
    const chkDup = await srv.api({
      action: 'event_checkin',
      eventId: cr.data.eventId,
      code
    }, { cookie: regOrg.cookie });
    assert.equal(chkDup.status, 409);

    // Minha Agenda HTTP
    const agRes = await srv.get('/api/community?view=my_agenda', { cookie: regUser.cookie });
    assert.equal(agRes.status, 200);
    assert.equal(agRes.data.registered.length, 1);
  } finally {
    await srv.stop();
  }
});
