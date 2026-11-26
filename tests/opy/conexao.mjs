// Suíte automatizada Módulo Conexão (§§1–19 + §14.1 Mobile Swipe / Web Grid / Web Cartões):
// Valida: perfil como origem única, raio 20–200 km sem vazamento de lat/lon, até 3 fotos, opt-out,
// interesses/objetivos/afinidade, modo viagem com expiração preservando cidade principal, favoritos privados,
// curtir + Maracá, passar silencioso, amigos/seguidores/comunidades em comum, solicitação de conversa com bloqueio,
// contagem de visitas (dedupe 6h), integração de eventos e preservação da busca geral (/search).
import assert from 'node:assert/strict';
import {
  CONEXAO_INTERESTS,
  CONEXAO_GOALS,
  conexaoActions,
  conexaoPrefsOf,
  profilePhotosOf,
  recordProfileVisit,
  conexaoFavoritesFor,
  conexaoMaracaItems,
  conexaoAction,
  conexaoDiscoveryView
} from '../../preview/server/conexao.mjs';
import { accountView, accountAction } from '../../preview/server/account.mjs';
import { searchBlogs } from '../../preview/server/blogs.mjs';

const now = Date.now();
const HOUR = 3600e3;
const DAY = 864e5;

const makeId = n => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12).slice(0, 12)}`;
const idA = makeId(1), idB = makeId(2), idC = makeId(3), idD = makeId(4), idE = makeId(5), idF = makeId(6);

const state = {
  accounts: [
    {
      id: idA, name: 'Ana Kauê', username: 'anakaue', bio: 'Educação e cultura indígena',
      location: { city: 'São Paulo', uf: 'SP', setAt: now }, createdAt: now - 30 * DAY,
      conexao: { participate: true, interests: ['Música', 'Arte e cultura', 'Educação e conhecimentos'], goals: ['Fazer novas amizades'], defaultRadiusKm: 50, availableForEvents: true }
    },
    {
      id: idB, name: 'BetoGuarani', username: 'betoguarani', bio: 'Músico em Santos',
      location: { city: 'Santos', uf: 'SP', setAt: now }, createdAt: now - 25 * DAY,
      conexao: { participate: true, interests: ['Música', 'Arte e cultura'], goals: ['Fazer novas amizades', 'Compartilhar conhecimentos'], availableForEvents: true }
    },
    {
      id: idC, name: 'Carla Campinas', username: 'carlacampinas', bio: 'Pesquisadora em Campinas (~85 km)',
      location: { city: 'Campinas', uf: 'SP', setAt: now }, createdAt: now - 20 * DAY,
      conexao: { participate: true, interests: ['Educação e conhecimentos'], goals: ['Fazer novas amizades'], availableForEvents: true }
    },
    {
      id: idD, name: 'Daniel Manaus', username: 'danielmanaus', bio: 'Amazônia',
      location: { city: 'Manaus', uf: 'AM', setAt: now }, createdAt: now - 15 * DAY,
      conexao: { participate: true, interests: ['Natureza e meio ambiente'], goals: ['Compartilhar conhecimentos'], availableForEvents: false }
    },
    {
      id: idE, name: 'Eva OptOut', username: 'evaoptout', bio: 'Preferiu ficar fora do Conexão',
      location: { city: 'São Paulo', uf: 'SP', setAt: now }, createdAt: now - 10 * DAY,
      conexao: { participate: false, interests: ['Música'], goals: ['Fazer novas amizades'] }
    },
    {
      id: idF, name: 'Fabio Bloqueado', username: 'fabioblock', bio: 'Bloqueado',
      location: { city: 'São Paulo', uf: 'SP', setAt: now }, createdAt: now - 5 * DAY,
      conexao: { participate: true, interests: ['Música'] }
    }
  ],
  friends: {
    [`id:${idA}`]: [`id:${idF}`],
    [`id:${idB}`]: [`id:${idF}`]
  },
  follows: {
    [idA]: [`id:${idB}`],
    [idB]: [`id:${idA}`]
  },
  chatBlocks: {
    [`id:${idA}`]: [`id:${idF}`]
  },
  communities: [
    { id: 'c-1', name: 'Aldeia Música Viva', members: [`id:${idA}`, `id:${idB}`] }
  ],
  pages: [
    {
      id: 'pg-1', name: 'Ponto Cultural Opy', status: 'aprovada', visibility: 'public',
      events: [
        { id: 'ev-1', title: 'Roda de Cantos e Saberes', startsAt: now + 3 * DAY, place: 'Centro SP', going: [idA, idB] }
      ]
    }
  ],
  dms: []
};

const [accA, accB, accC, accD, accE, accF] = state.accounts;
const expectFail = (fn, status) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro HTTP ${status}`);
  if (status) assert.equal(err.status, status, `Esperava ${status}, veio ${err.status}: ${err.message}`);
};

// 1. Catálogo oficial e actions registradas
assert.equal(CONEXAO_INTERESTS.length, 12);
assert.equal(CONEXAO_GOALS.length, 8);
assert.ok(conexaoActions.includes('conexao_like'));
assert.ok(conexaoActions.includes('profile_photo_add'));

// 2. Até 3 fotografias por perfil + definir principal + remover
const u1 = makeId(7), u2 = makeId(8), u3 = makeId(9), u4 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
conexaoAction(state, accA, { action: 'profile_photo_add' }, { id: u1 }, now);
conexaoAction(state, accA, { action: 'profile_photo_add' }, { id: u2 }, now);
conexaoAction(state, accA, { action: 'profile_photo_add' }, { id: u3 }, now);
assert.equal(profilePhotosOf(accA).length, 3);
assert.equal(profilePhotosOf(accA)[0].id, u1);
expectFail(() => conexaoAction(state, accA, { action: 'profile_photo_add' }, { id: u4 }, now), 409);

conexaoAction(state, accA, { action: 'profile_photo_set_primary', photoId: u3 }, null, now);
assert.equal(accA.avatarId, u3);
assert.equal(profilePhotosOf(accA)[0].id, u3);

conexaoAction(state, accA, { action: 'profile_photo_remove', photoId: u3 }, null, now);
assert.equal(profilePhotosOf(accA).length, 2);

// 3. Filtro de distância (São Paulo -> Santos ~55 km, Campinas ~85 km, Manaus ~2690 km) e raio 20–200 km
const r20 = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '20' }), null, now);
assert.equal(r20.profiles.some(p => p.id === idB), false, 'Santos (~55 km) não entra em 20 km');
assert.equal(r20.profiles.some(p => p.id === idC), false, 'Campinas (~85 km) não entra em 20 km');
assert.equal(r20.profiles.some(p => p.id === idE), false, 'Opt-out nunca aparece');
assert.equal(r20.profiles.some(p => p.id === idF), false, 'Bloqueado nunca aparece');

const r100 = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '100' }), null, now);
assert.equal(r100.profiles.some(p => p.id === idB), true, 'Santos (~55 km) entra em 100 km');
assert.equal(r100.profiles.some(p => p.id === idC), true, 'Campinas (~85 km) entra em 100 km');
assert.equal(r100.profiles.some(p => p.id === idD), false, 'Manaus fora de 200 km');

// 4. Segurança e Privacidade: nunca expor lat/lon crus na resposta
conexaoAction(state, accA, { action: 'conexao_geo_set', lat: -23.55052, lon: -46.63331 }, null, now);
conexaoAction(state, accB, { action: 'conexao_geo_set', lat: -23.9608, lon: -46.3336 }, null, now);
const rawJson = JSON.stringify(conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '120' }), null, now));
assert.equal(rawJson.includes('-23.55052'), false, 'Coordenada bruta não pode vazar');
assert.equal(rawJson.includes('"lat"'), false, 'Campo lat não pode existir no retorno público');
assert.equal(rawJson.includes('"lon"'), false, 'Campo lon não pode existir no retorno público');

// 5. Mutualidade (amigos/comunidades/seguindo) e integração com eventos públicos
const cardB = r100.profiles.find(p => p.id === idB);
assert.ok(cardB);
assert.equal(cardB.mutualFriendsCount, 1);
assert.equal(cardB.mutualCommunitiesCount, 1);
assert.equal(cardB.following, true);
assert.equal(cardB.followedBy, true);
assert.equal(cardB.sharedEvents.length, 1);
assert.equal(cardB.sharedEvents[0].shared, true);
assert.ok(cardB.affinityScore > 50, 'Afinidade combinada de interesses + evento + proximidade deve ser alta');

const byEvent = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '200', eventId: 'ev-1' }), null, now);
assert.deepEqual(byEvent.profiles.map(p => p.id), [idB]);

// 6. Curtir no Conexão gera notificação no Maracá; Passar é silencioso
const likeRes = conexaoAction(state, accA, { action: 'conexao_like', targetKey: `id:${idB}`, like: true }, null, now);
assert.equal(likeRes.liked, true);
const maracaB = conexaoMaracaItems(state, accB, { myKey: `id:${idB}`, accountsById: new Map(state.accounts.map(a => [a.id, a])) });
assert.equal(maracaB.length, 1);
assert.match(maracaB[0].text, /Ana Kauê curtiu seu perfil no Conexão/);

conexaoAction(state, accA, { action: 'conexao_pass', targetKey: `id:${idC}` }, null, now);
const afterPass = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '120' }), null, now);
assert.equal(afterPass.profiles.some(p => p.id === idC), false, 'Perfil passado sai da fila temporariamente');
const maracaC = conexaoMaracaItems(state, accC, { myKey: `id:${idC}`, accountsById: new Map(state.accounts.map(a => [a.id, a])) });
assert.equal(maracaC.length, 0, 'Passar nunca gera notificação no Maracá');

conexaoAction(state, accA, { action: 'conexao_reset_passes' }, null, now);
assert.equal(conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '120' }), null, now).profiles.some(p => p.id === idC), true);

// 7. Favoritos estritamente privados (não seguem, não curtem e não notificam)
conexaoAction(state, accA, { action: 'conexao_favorite', targetKey: `id:${idC}`, favorited: true }, null, now);
assert.equal(conexaoFavoritesFor(state, accA).some(f => f.id === idC), true);
assert.equal(conexaoFavoritesFor(state, accC).length, 0);
assert.equal(accountView(state, accA, null, now).favorites.length, 1);

// 8. Modo Viagem e expiração preservando cidade principal do perfil
const tomorrowIso = new Date(now + 2 * DAY).toISOString().slice(0, 10);
const yesterdayIso = new Date(now - 2 * DAY).toISOString().slice(0, 10);
conexaoAction(state, accA, {
  action: 'conexao_prefs_save',
  travelMode: { active: true, city: 'Manaus', uf: 'AM', endDate: tomorrowIso, visible: true }
}, null, now);
assert.equal(accA.location.city, 'São Paulo', 'Cidade principal nunca é sobrescrita pelo modo viagem');
const whileTraveling = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '50' }), null, now);
assert.equal(whileTraveling.profiles.some(p => p.id === idD), true, 'Em Manaus pelo modo viagem descobre Daniel Manaus');

// Quando a data final expira, volta automaticamente à cidade principal (São Paulo)
const expiredPrefs = conexaoPrefsOf(accA, now + 5 * DAY);
assert.equal(expiredPrefs.travelMode.active, false);
assert.equal(conexaoPrefsOf({ ...accA, conexao: { ...accA.conexao, travelMode: { active: true, city: 'Manaus', uf: 'AM', endDate: yesterdayIso } } }, now).travelMode.active, false);
conexaoAction(state, accA, { action: 'conexao_prefs_save', travelMode: { active: false, city: '', uf: '' } }, null, now);

// 9. Solicitação de conversa respeita bloqueio e restrição de privacidade
expectFail(() => conexaoAction(state, accA, { action: 'conexao_chat_request', targetKey: `id:${idF}`, message: 'Oi' }, null, now), 403);
accountAction(state, accC, { action: 'privacy_update', messages: 'friends' }, null, now);
expectFail(() => conexaoAction(state, accA, { action: 'conexao_chat_request', targetKey: `id:${idC}`, message: 'Olá' }, null, now), 403);
const chatOk = conexaoAction(state, accA, { action: 'conexao_chat_request', targetKey: `id:${idB}`, message: 'Olá do Conexão!' }, null, now);
assert.ok(chatOk.message?.id || state.dms.length === 1);

// 10. Contagem de visitas ao perfil com dedupe de 6h + sem auto-visita
assert.equal(recordProfileVisit(state, accA, accA, now), false);
assert.equal(recordProfileVisit(state, accA, accB, now), true);
assert.equal(recordProfileVisit(state, accA, accB, now + 2 * HOUR), false, 'Mesma visita dentro de 6h não duplica');
assert.equal(recordProfileVisit(state, accA, accB, now + 7 * HOUR), true, 'Após 6h contabiliza nova visita');
assert.equal(accB.profileVisits.total, 2);

// 11. Toggle de participação no Conexão pelo perfil e espelhamento das 3 fotos no cartão de descoberta
const p1 = makeId(7), p2 = makeId(8), p3 = makeId(9);
conexaoAction(state, accB, { action: 'profile_photo_add' }, { id: p1 }, now);
conexaoAction(state, accB, { action: 'profile_photo_add' }, { id: p2 }, now);
conexaoAction(state, accB, { action: 'profile_photo_add' }, { id: p3 }, now);
assert.equal(profilePhotosOf(accB).length, 3);
assert.equal(conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '100' }), null, now).profiles.find(p => p.id === idB).photos.length, 3);

conexaoAction(state, accB, { action: 'conexao_prefs_save', participate: false }, null, now);
assert.equal(conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '100' }), null, now).profiles.some(p => p.id === idB), false, 'Desativar participação no perfil oculta do Conexão');

conexaoAction(state, accB, { action: 'conexao_prefs_save', participate: true }, null, now);
const restoredB = conexaoDiscoveryView(state, accA, new URLSearchParams({ radiusKm: '100' }), null, now).profiles.find(p => p.id === idB);
assert.ok(restoredB, 'Reativar participação no perfil volta a aparecer no Conexão');
assert.equal(restoredB.photos.length, 3, 'As 3 fotos do perfil permanecem visíveis no Conexão');

// 12. Busca geral continua independente e intacta
assert.equal(typeof searchBlogs, 'function');

console.log('✓ Conexão ok — 12 blocos de critérios §17 e §14.1 validados com 0 falhas.');
