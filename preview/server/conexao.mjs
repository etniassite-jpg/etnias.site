// Módulo Conexão (Evolução do Perfil + Sistema de Descoberta de Pessoas §§1–19 + §14.1 Mobile Swipe / Web Grid / Web Cartões).
// Diretriz arquitetural (§1 e §19): O Perfil é a origem. O Conexão consulta, organiza e interage sem duplicar cadastros,
// seguidores, amizades, chat ou notificações no Maracá.
import { randomUUID } from 'node:crypto';
import { isBlockedPair, isInactive, profileAccess, canMessage, areFriends } from './account.mjs';
import { isSuspended } from './admin.mjs';
import { chatAction, relationOf } from './chat.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';

const DAY = 864e5;
const VISIT_DEDUPE_MS = 6 * 3600e3;
const PASS_COOLDOWN_MS = 24 * 3600e3;
const UUID_RE = /^[a-f0-9-]{36}$/;

export const CONEXAO_INTERESTS = [
  'Tecnologia',
  'Arte e cultura',
  'Música',
  'Esportes',
  'Educação e conhecimentos',
  'Trabalho e negócios',
  'Viagens',
  'Eventos e atividades',
  'Projetos e iniciativas',
  'Natureza e meio ambiente',
  'Empreendedorismo',
  'Comunicação e mídia'
];

export const CONEXAO_GOALS = [
  'Fazer novas amizades',
  'Conhecer pessoas com interesses semelhantes',
  'Estabelecer contatos profissionais',
  'Encontrar parceiros para projetos',
  'Compartilhar conhecimentos',
  'Conhecer pessoas durante viagens',
  'Participar de atividades e encontros',
  'Ampliar sua rede de relacionamentos'
];

export const conexaoActions = [
  'conexao_prefs_save',
  'conexao_geo_set',
  'conexao_like',
  'conexao_pass',
  'conexao_reset_passes',
  'conexao_favorite',
  'conexao_chat_request',
  'conexao_group_chat',
  'profile_photo_add',
  'profile_photo_set_primary',
  'profile_photo_remove',
  'profile_visit'
];

export const conexaoUploadActions = ['profile_photo_add'];

// Tabela aproximada de centróides municipais/capitais para estimativa de distância (nunca expõe coordenadas ao cliente).
const CITY_COORDS = {
  'sao paulo': [-23.55, -46.63],
  'campinas': [-22.90, -47.06],
  'santos': [-23.96, -46.33],
  'rio de janeiro': [-22.90, -43.17],
  'niteroi': [-22.88, -43.10],
  'belo horizonte': [-19.92, -43.93],
  'brasilia': [-15.79, -47.88],
  'salvador': [-12.97, -38.50],
  'recife': [-8.05, -34.88],
  'olinda': [-8.00, -34.85],
  'fortaleza': [-3.73, -38.52],
  'manaus': [-3.11, -60.02],
  'belem': [-1.45, -48.50],
  'ananindeua': [-1.36, -48.37],
  'curitiba': [-25.43, -49.27],
  'porto alegre': [-30.03, -51.23],
  'florianopolis': [-27.59, -48.54],
  'goiania': [-16.68, -49.26],
  'cuiaba': [-15.60, -56.09],
  'campo grande': [-20.46, -54.62],
  'dourados': [-22.22, -54.81],
  'palmas': [-10.24, -48.32],
  'rio branco': [-9.97, -67.81],
  'porto velho': [-8.76, -63.90],
  'boa vista': [2.82, -60.67],
  'macapa': [0.03, -51.06],
  'sao luis': [-2.53, -44.30],
  'teresina': [-5.09, -42.80],
  'natal': [-5.79, -35.21],
  'joao pessoa': [-7.11, -34.86],
  'maceio': [-9.66, -35.73],
  'aracaju': [-10.94, -37.07],
  'vitoria': [-20.31, -40.31],
  'alter do chao': [-2.50, -54.95],
  'santarem': [-2.44, -54.70],
  'sao gabriel da cachoeira': [-0.13, -67.08],
  'tabatinga': [-4.25, -69.93],
  'maraba': [-5.36, -49.11]
};

const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

const haversineKm = (a, b) => {
  if (!a || !b) return null;
  const R = 6371;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
};

const mediaUrl = id => id ? `/api/media?id=${id}` : '';
const clampRadius = v => {
  const n = Math.round(Number(v) || 50);
  return Math.min(200, Math.max(20, n));
};

export function profilePhotosOf(account) {
  if (!account) return [];
  const out = [];
  const primaryId = UUID_RE.test(String(account.avatarId || '')) ? String(account.avatarId) : '';
  if (primaryId) {
    out.push({ id: primaryId, url: mediaUrl(primaryId), primary: true });
  } else if (account.avatarUrl) {
    out.push({ id: 'external', url: account.avatarUrl, primary: true });
  }
  const extra = Array.isArray(account.profilePhotos) ? account.profilePhotos : [];
  for (const pid of extra) {
    if (out.length >= 3) break;
    if (!UUID_RE.test(String(pid || '')) || pid === primaryId) continue;
    out.push({ id: pid, url: mediaUrl(pid), primary: false });
  }
  return out;
}

export function conexaoMedia(state, id) {
  if (!UUID_RE.test(String(id || ''))) return null;
  const hit = (state.accounts || []).some(a =>
    a.avatarId === id ||
    a.coverId === id ||
    (Array.isArray(a.profilePhotos) && a.profilePhotos.includes(id))
  );
  return hit ? { kind: 'image', name: 'perfil.jpg' } : null;
}

export async function conexaoPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar imagens do perfil.');
  const upload = mediaInput(body.media);
  if (!upload || upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(upload.type)) {
    fail(400, 'Escolha uma fotografia PNG, JPG ou WebP de até 2 MB.');
  }
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

export function conexaoPrefsOf(account, now = Date.now()) {
  const raw = account?.conexao || {};
  const priv = raw.privacy || {};
  const travel = raw.travelMode || {};
  const todayIso = new Date(now).toISOString().slice(0, 10);
  const travelExpired = !!(travel.endDate && /^\d{4}-\d{2}-\d{2}$/.test(travel.endDate) && travel.endDate < todayIso);
  const travelActive = !!(travel.active && travel.city && !travelExpired && priv.allowTravelDiscovery !== false);

  return {
    participate: raw.participate !== false,
    interests: Array.isArray(raw.interests) ? raw.interests.filter(x => typeof x === 'string').slice(0, 12) : [],
    goals: Array.isArray(raw.goals) ? raw.goals.filter(x => typeof x === 'string').slice(0, 8) : [],
    availableForEvents: raw.availableForEvents !== false,
    defaultRadiusKm: clampRadius(raw.defaultRadiusKm ?? 50),
    travelMode: {
      active: travelActive,
      configuredActive: !!travel.active,
      city: String(travel.city || ''),
      uf: String(travel.uf || ''),
      startDate: String(travel.startDate || ''),
      endDate: String(travel.endDate || ''),
      visible: travel.visible !== false
    },
    privacy: {
      allowGeolocation: priv.allowGeolocation !== false,
      showCity: priv.showCity !== false,
      useProfileCity: priv.useProfileCity !== false,
      allowTravelDiscovery: priv.allowTravelDiscovery !== false
    }
  };
}

export function recordProfileVisit(state, viewerAccount, targetAccount, now = Date.now()) {
  if (!viewerAccount || !targetAccount || viewerAccount.id === targetAccount.id) return false;
  if (isBlockedPair(state, `id:${viewerAccount.id}`, `id:${targetAccount.id}`)) return false;
  targetAccount.profileVisits ||= { total: 0, recentBy: {} };
  const last = Number(targetAccount.profileVisits.recentBy?.[viewerAccount.id] || 0);
  if (now - last < VISIT_DEDUPE_MS) return false;
  targetAccount.profileVisits.recentBy[viewerAccount.id] = now;
  // Mantém mapa enxuto descartando entradas expiradas quando passa de 400 chaves.
  const entries = Object.entries(targetAccount.profileVisits.recentBy);
  if (entries.length > 400) {
    targetAccount.profileVisits.recentBy = Object.fromEntries(entries.filter(([, ts]) => now - Number(ts) < VISIT_DEDUPE_MS));
  }
  targetAccount.profileVisits.total = Number(targetAccount.profileVisits.total || 0) + 1;
  return true;
}

// Coordenada privada server-side (nunca retornada na API) usada exclusivamente para distância aproximada.
function effectiveGeoCoords(account, prefs, now) {
  if (prefs.travelMode.active && prefs.travelMode.visible) {
    const tKey = norm(prefs.travelMode.city);
    if (CITY_COORDS[tKey]) return CITY_COORDS[tKey];
  }
  if (prefs.privacy.allowGeolocation && account.conexaoGeo && Number.isFinite(account.conexaoGeo.lat) && Number.isFinite(account.conexaoGeo.lon)) {
    return [account.conexaoGeo.lat, account.conexaoGeo.lon];
  }
  if (prefs.privacy.useProfileCity && account.location?.city) {
    const cKey = norm(account.location.city);
    if (CITY_COORDS[cKey]) return CITY_COORDS[cKey];
  }
  return null;
}

function displayCityFor(account, prefs) {
  if (prefs.privacy.showCity === false) return { city: '', uf: '', label: '', traveling: false };
  if (prefs.travelMode.active && prefs.travelMode.visible && prefs.travelMode.city) {
    const label = [prefs.travelMode.city, prefs.travelMode.uf].filter(Boolean).join(', ');
    return { city: prefs.travelMode.city, uf: prefs.travelMode.uf, label, traveling: true };
  }
  if (prefs.privacy.useProfileCity !== false && account.location?.city) {
    const label = [account.location.city, account.location.uf].filter(Boolean).join(', ');
    return { city: account.location.city, uf: account.location.uf || '', label, traveling: false };
  }
  return { city: '', uf: '', label: '', traveling: false };
}

export function conexaoFavoritesFor(state, account) {
  if (!account) return [];
  const ids = Array.isArray(state.conexaoFavorites?.[account.id]) ? state.conexaoFavorites[account.id] : [];
  const byId = new Map((state.accounts || []).map(a => [a.id, a]));
  return ids.map(tid => byId.get(tid)).filter(a => a && !isInactive(state, a.id) && !isBlockedPair(state, `id:${account.id}`, `id:${a.id}`))
    .map(a => {
      const photos = profilePhotosOf(a);
      const prefs = conexaoPrefsOf(a);
      const city = displayCityFor(a, prefs);
      return {
        id: a.id,
        key: `id:${a.id}`,
        name: a.name,
        username: a.username || '',
        avatar: photos[0]?.url || '',
        city: city.label
      };
    });
}

export function conexaoMaracaItems(state, me, ctx) {
  const likes = Array.isArray(state.conexaoLikes) ? state.conexaoLikes : [];
  const out = [];
  for (const l of likes) {
    if (l.toId !== me.id) continue;
    const fromKey = `id:${l.fromId}`;
    if (isBlockedPair(state, ctx.myKey, fromKey) || isInactive(state, l.fromId)) continue;
    const acc = ctx.accountsById.get(l.fromId);
    if (!acc) continue;
    const photos = profilePhotosOf(acc);
    out.push({
      id: `conexao-like:${l.id}`,
      kind: 'conexao_like',
      key: fromKey,
      text: `${acc.name} curtiu seu perfil no Conexão.`,
      avatar: photos[0]?.url || '',
      href: `/perfil/?u=${encodeURIComponent(fromKey)}`,
      createdAt: l.at || Date.now()
    });
  }
  return out;
}

export function conexaoAction(state, account, body, upload = null, now = Date.now()) {
  if (!account) fail(401, 'Entre para usar o Conexão.');
  const myId = account.id;
  const myKey = `id:${myId}`;

  switch (body.action) {
    case 'profile_photo_add': {
      if (!upload) fail(400, 'Selecione uma fotografia.');
      account.profilePhotos ||= [];
      const current = profilePhotosOf(account);
      if (current.length >= 3) fail(409, 'Seu perfil já possui 3 fotografias. Remova uma antes de adicionar outra.');
      if (!account.avatarId && !account.avatarUrl) {
        account.avatarId = upload.id;
      } else {
        account.profilePhotos.push(upload.id);
      }
      return { silent: false, profilePhotos: profilePhotosOf(account) };
    }

    case 'profile_photo_set_primary': {
      const pid = String(body.photoId || '');
      if (!UUID_RE.test(pid)) fail(400, 'Fotografia inválida.');
      const photos = profilePhotosOf(account);
      if (!photos.some(p => p.id === pid)) fail(404, 'Fotografia não encontrada no seu perfil.');
      const extras = (account.profilePhotos || []).filter(x => x !== pid);
      if (account.avatarId && account.avatarId !== pid && UUID_RE.test(account.avatarId)) {
        extras.unshift(account.avatarId);
      }
      account.avatarId = pid;
      account.profilePhotos = [...new Set(extras)].slice(0, 2);
      return { profilePhotos: profilePhotosOf(account) };
    }

    case 'profile_photo_remove': {
      const pid = String(body.photoId || '');
      const removedIds = [];
      if (pid === 'external' && account.avatarUrl) {
        delete account.avatarUrl;
        const next = (account.profilePhotos || []).shift();
        if (next) account.avatarId = next;
      } else if (account.avatarId === pid) {
        removedIds.push(pid);
        delete account.avatarId;
        const next = (account.profilePhotos || []).shift();
        if (next) account.avatarId = next;
      } else if (Array.isArray(account.profilePhotos) && account.profilePhotos.includes(pid)) {
        removedIds.push(pid);
        account.profilePhotos = account.profilePhotos.filter(x => x !== pid);
      } else {
        fail(404, 'Fotografia não encontrada.');
      }
      return { removedIds, profilePhotos: profilePhotosOf(account) };
    }

    case 'profile_visit': {
      const targetKey = String(body.key || '');
      if (!targetKey.startsWith('id:')) return { silent: true };
      const target = (state.accounts || []).find(a => `id:${a.id}` === targetKey);
      if (!target) return { silent: true };
      recordProfileVisit(state, account, target, now);
      return { silent: true };
    }

    case 'conexao_prefs_save': {
      const cur = conexaoPrefsOf(account, now);
      const next = { ...cur };
      if (body.participate !== undefined) next.participate = !!body.participate;
      if (Array.isArray(body.interests)) {
        next.interests = [...new Set(body.interests.map(v => clean(v, 60)).filter(Boolean))].slice(0, 12);
      }
      if (Array.isArray(body.goals)) {
        next.goals = [...new Set(body.goals.map(v => clean(v, 80)).filter(Boolean))].slice(0, 8);
      }
      if (body.availableForEvents !== undefined) next.availableForEvents = !!body.availableForEvents;
      if (body.defaultRadiusKm !== undefined) next.defaultRadiusKm = clampRadius(body.defaultRadiusKm);

      if (body.travelMode && typeof body.travelMode === 'object') {
        const tm = body.travelMode;
        next.travelMode = {
          active: !!tm.active,
          city: clean(String(tm.city ?? cur.travelMode.city), 80, !!tm.active, 'a cidade de destino'),
          uf: clean(String(tm.uf ?? cur.travelMode.uf), 3, false, 'UF').toUpperCase(),
          startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(tm.startDate || '')) ? String(tm.startDate) : '',
          endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(tm.endDate || '')) ? String(tm.endDate) : '',
          visible: tm.visible !== false
        };
      }
      if (body.privacy && typeof body.privacy === 'object') {
        const pv = body.privacy;
        next.privacy = {
          allowGeolocation: pv.allowGeolocation !== undefined ? !!pv.allowGeolocation : cur.privacy.allowGeolocation,
          showCity: pv.showCity !== undefined ? !!pv.showCity : cur.privacy.showCity,
          useProfileCity: pv.useProfileCity !== undefined ? !!pv.useProfileCity : cur.privacy.useProfileCity,
          allowTravelDiscovery: pv.allowTravelDiscovery !== undefined ? !!pv.allowTravelDiscovery : cur.privacy.allowTravelDiscovery
        };
        if (!next.privacy.allowGeolocation) delete account.conexaoGeo;
      }

      // Cidade principal do perfil nunca é sobrescrita pelo Modo Viagem (§6.3), só por edição explícita da cidade principal.
      if (body.city !== undefined) {
        const city = clean(String(body.city || ''), 80, false, 'a cidade');
        const uf = clean(String(body.uf || ''), 3, false, 'UF').toUpperCase();
        if (uf && !/^[A-Z]{2,3}$/.test(uf)) fail(400, 'UF inválida.');
        if (city) account.location = { city, uf, setAt: now };
        else delete account.location;
      }

      account.conexao = next;
      return { conexao: conexaoPrefsOf(account, now) };
    }

    case 'conexao_geo_set': {
      const prefs = conexaoPrefsOf(account, now);
      if (!prefs.privacy.allowGeolocation) fail(403, 'Ative a permissão de geolocalização nas configurações do Conexão.');
      const lat = Number(body.lat), lon = Number(body.lon);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        fail(400, 'Coordenadas inválidas.');
      }
      // Guarda apenas coordenada arredondada (~1 km) no servidor; nunca retorna ao cliente (§3.3 e §16).
      account.conexaoGeo = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, updatedAt: now };
      if (body.city) {
        const city = clean(String(body.city), 80, false, 'cidade');
        const uf = clean(String(body.uf || ''), 3, false, 'UF').toUpperCase();
        if (city) account.location = { city, uf, setAt: now };
      }
      return { geoUpdated: true };
    }

    case 'conexao_like': {
      const targetKey = String(body.targetKey || '');
      const targetId = targetKey.replace(/^id:/, '');
      const target = (state.accounts || []).find(a => a.id === targetId);
      if (!target || isInactive(state, targetId)) fail(404, 'Perfil não encontrado.');
      if (targetId === myId) fail(400, 'Não é possível curtir o próprio perfil.');
      if (isBlockedPair(state, myKey, `id:${targetId}`)) fail(403, 'Interação indisponível.');
      state.conexaoLikes ||= [];
      const idx = state.conexaoLikes.findIndex(l => l.fromId === myId && l.toId === targetId);
      let liked = false;
      if (idx >= 0) {
        if (body.like === true) liked = true;
        else state.conexaoLikes.splice(idx, 1);
      } else if (body.like !== false) {
        state.conexaoLikes.push({ id: randomUUID(), fromId: myId, toId: targetId, at: now });
        if (state.conexaoLikes.length > 20000) state.conexaoLikes = state.conexaoLikes.slice(-20000);
        liked = true;
      }
      return { liked };
    }

    case 'conexao_pass': {
      const targetId = String(body.targetKey || '').replace(/^id:/, '');
      if (!targetId || targetId === myId) fail(400, 'Perfil inválido.');
      // Passar é silencioso: nunca gera notificação (§14.1 D).
      state.conexaoPasses ||= {};
      state.conexaoPasses[myId] ||= {};
      state.conexaoPasses[myId][targetId] = now;
      return { passed: true };
    }

    case 'conexao_reset_passes': {
      if (state.conexaoPasses) delete state.conexaoPasses[myId];
      return { reset: true };
    }

    case 'conexao_favorite': {
      const targetId = String(body.targetKey || '').replace(/^id:/, '');
      const target = (state.accounts || []).find(a => a.id === targetId);
      if (!target || isInactive(state, targetId)) fail(404, 'Perfil não encontrado.');
      if (targetId === myId) fail(400, 'Escolha outro perfil para favoritar.');
      if (isBlockedPair(state, myKey, `id:${targetId}`)) fail(403, 'Interação indisponível.');
      // Lista de favoritos é estritamente privada: não cria seguir, curtida ou notificação (§8).
      state.conexaoFavorites ||= {};
      const list = Array.isArray(state.conexaoFavorites[myId]) ? state.conexaoFavorites[myId] : [];
      const has = list.includes(targetId);
      const want = body.favorited !== undefined ? !!body.favorited : !has;
      state.conexaoFavorites[myId] = want
        ? [...new Set([...list, targetId])].slice(-300)
        : list.filter(x => x !== targetId);
      return { favorited: want };
    }

    case 'conexao_chat_request': {
      const targetKey = String(body.targetKey || '');
      if (!targetKey.startsWith('id:')) fail(400, 'Escolha uma pessoa para conversar.');
      const msg = clean(String(body.message || 'Olá! Vi seu perfil no Conexão e gostaria de conversar.'), 500, true, 'mensagem inicial');
      return chatAction(state, { id: myId, name: account.name }, {
        action: 'dm',
        toKey: targetKey,
        text: msg,
        clientId: randomUUID()
      });
    }

    case 'conexao_group_chat': {
      state.chatGroups ||= [];
      let g = state.chatGroups.find(item => item.conexaoRoom === true);
      if (!g) {
        g = {
          id: randomUUID(),
          conexaoRoom: true,
          name: 'Bate-papo do Conexão',
          description: 'Sala coletiva de interação do Conexão Etnias.',
          members: [],
          admins: [],
          invited: [],
          joinedAt: {}
        };
        state.chatGroups.push(g);
      }
      g.members ||= [];
      g.admins ||= [];
      g.joinedAt ||= {};
      if (!g.members.includes(myKey)) {
        g.members.push(myKey);
        if (g.joinedAt[myKey] === undefined) g.joinedAt[myKey] = 0;
      }
      return { chatKey: `group:${g.id}` };
    }

    default:
      fail(400, 'Ação de Conexão desconhecida.');
  }
}

export function conexaoDiscoveryView(state, me, params = new URLSearchParams(), ctx, now = Date.now()) {
  const viewerAcc = (state.accounts || []).find(a => a.id === me.id);
  const myPrefs = conexaoPrefsOf(viewerAcc, now);
  const myKey = `id:${me.id}`;
  const radiusKm = clampRadius(params.get('radiusKm') || myPrefs.defaultRadiusKm || 50);
  const interestFilter = String(params.get('interest') || '').trim();
  const goalFilter = String(params.get('goal') || '').trim();
  const cityFilter = norm(params.get('city') || '');
  const eventFilter = String(params.get('eventId') || '').trim();
  const availableOnly = params.get('availableOnly') === '1';
  const favoritesOnly = params.get('favoritesOnly') === '1';
  const whoLikedMeOnly = params.get('whoLikedMe') === '1';
  const includePassed = params.get('includePassed') === '1' || favoritesOnly || whoLikedMeOnly;
  const sort = ['affinity', 'distance', 'mutual', 'recent'].includes(params.get('sort')) ? params.get('sort') : 'affinity';

  const myCoords = effectiveGeoCoords(viewerAcc, myPrefs, now);
  const myFriends = new Set(state.friends?.[myKey] || []);
  const myFollowing = new Set(Array.isArray(state.follows?.[me.id]) ? state.follows[me.id] : []);
  const myCommunities = (state.communities || []).filter(c => !c.suspended && (c.members || []).includes(myKey));
  const myFavs = new Set(Array.isArray(state.conexaoFavorites?.[me.id]) ? state.conexaoFavorites[me.id] : []);
  const myPasses = state.conexaoPasses?.[me.id] || {};
  const likesArr = Array.isArray(state.conexaoLikes) ? state.conexaoLikes : [];
  const likedIds = new Set(likesArr.filter(l => l.fromId === me.id).map(l => l.toId));
  const likedMeIds = new Set(likesArr.filter(l => l.toId === me.id).map(l => l.fromId));

  // Eventos públicos ativos para filtro e afinidade de encontros (§13).
  const activeEvents = [];
  for (const p of state.pages || []) {
    if (!isPagePublic(p, now)) continue;
    for (const ev of p.events || []) {
      if (ev.startsAt > now - DAY) {
        activeEvents.push({ id: ev.id, title: ev.title, startsAt: ev.startsAt, place: ev.place || '', pageName: p.name, going: new Set(ev.going || []) });
      }
    }
  }
  const myEventIds = new Set(activeEvents.filter(ev => ev.going.has(me.id)).map(ev => ev.id));

  // Contagem de seguidores e contagem de passados recentes.
  const followerCounts = new Map();
  for (const list of Object.values(state.follows || {})) if (Array.isArray(list)) for (const k of list) followerCounts.set(k, (followerCounts.get(k) || 0) + 1);
  const passedCount = Object.values(myPasses).filter(ts => now - Number(ts) < PASS_COOLDOWN_MS).length;

  const myInterestSet = new Set(myPrefs.interests.map(norm));
  const myGoalSet = new Set(myPrefs.goals.map(norm));

  const cards = [];
  for (const acc of state.accounts || []) {
    if (acc.id === me.id) continue;
    if (isSuspended(acc, now) || isInactive(state, acc.id)) continue;
    const otherKey = `id:${acc.id}`;
    if (isBlockedPair(state, myKey, otherKey)) continue;

    const prefs = conexaoPrefsOf(acc, now);
    if (!prefs.participate) continue;

    const access = profileAccess(state, me.id, acc.id);
    if (access === 'none') continue;

    if (favoritesOnly && !myFavs.has(acc.id)) continue;
    if (whoLikedMeOnly && !likedMeIds.has(acc.id)) continue;
    if (!includePassed && myPasses[acc.id] && (now - Number(myPasses[acc.id]) < PASS_COOLDOWN_MS)) continue;

    const cityInfo = displayCityFor(acc, prefs);
    const otherCoords = effectiveGeoCoords(acc, prefs, now);
    let distanceKm = null;
    if (myCoords && otherCoords) {
      distanceKm = haversineKm(myCoords, otherCoords);
    } else if (cityInfo.city && (viewerAcc.location?.city || myPrefs.travelMode.active)) {
      const myActiveCity = norm(myPrefs.travelMode.active ? myPrefs.travelMode.city : viewerAcc.location?.city);
      if (myActiveCity && norm(cityInfo.city) === myActiveCity) distanceKm = 0;
    }

    // Filtro de distância quando há coordenada ou cidade selecionada explicitamente (20–200 km).
    if (!favoritesOnly && !whoLikedMeOnly && distanceKm !== null && distanceKm > radiusKm) continue;
    if (cityFilter && !norm(cityInfo.label).includes(cityFilter)) continue;
    if (interestFilter && !prefs.interests.some(i => norm(i) === norm(interestFilter))) continue;
    if (goalFilter && !prefs.goals.some(g => norm(g) === norm(goalFilter))) continue;
    if (availableOnly && !prefs.availableForEvents) continue;

    const userEvents = prefs.availableForEvents
      ? activeEvents.filter(ev => ev.going.has(acc.id)).map(ev => ({ id: ev.id, title: ev.title, startsAt: ev.startsAt, place: ev.place, pageName: ev.pageName, shared: myEventIds.has(ev.id) }))
      : [];
    if (eventFilter && (!prefs.availableForEvents || !userEvents.some(ev => ev.id === eventFilter))) continue;

    const photos = profilePhotosOf(acc);
    const commonInterests = prefs.interests.filter(i => myInterestSet.has(norm(i)));
    const commonGoals = prefs.goals.filter(g => myGoalSet.has(norm(g)));
    const theirFriends = state.friends?.[otherKey] || [];
    const mutualFriendsCount = theirFriends.filter(k => myFriends.has(k)).length;
    const mutualCommunitiesCount = myCommunities.filter(c => (c.members || []).includes(otherKey)).length;
    const isFollowing = myFollowing.has(otherKey);
    const followsMe = Array.isArray(state.follows?.[acc.id]) && state.follows[acc.id].includes(myKey);
    const friendStatus = areFriends(state, myKey, otherKey) ? 'friends' : (state.friendRequests?.[myKey]?.includes(otherKey) ? 'incoming' : state.friendRequests?.[otherKey]?.includes(myKey) ? 'outgoing' : 'none');

    let affinityScore = 25;
    affinityScore += Math.min(35, commonInterests.length * 12);
    affinityScore += Math.min(20, commonGoals.length * 10);
    if (distanceKm !== null && distanceKm <= 25) affinityScore += 12;
    else if (distanceKm !== null && distanceKm <= 80) affinityScore += 6;
    affinityScore += Math.min(8, (mutualFriendsCount + mutualCommunitiesCount) * 3);
    if (userEvents.some(e => e.shared)) affinityScore += 8;
    affinityScore = Math.min(99, affinityScore);

    cards.push({
      id: acc.id,
      key: otherKey,
      name: acc.name,
      username: acc.username || '',
      verified: !!acc.verified,
      locked: access === 'limited',
      photos,
      avatar: photos[0]?.url || '',
      bio: acc.bio || '',
      affiliation: access === 'limited' ? '' : (acc.affiliation || ''),
      city: cityInfo.label,
      cityName: cityInfo.city,
      traveling: cityInfo.traveling,
      distanceKm,
      joinedAt: acc.createdAt || 0,
      profileVisits: acc.profileVisits?.total || 0,
      interests: access === 'limited' ? [] : prefs.interests,
      goals: access === 'limited' ? [] : prefs.goals,
      availableForEvents: prefs.availableForEvents,
      commonInterests,
      commonGoals,
      affinityScore,
      following: isFollowing,
      followedBy: followsMe,
      friendStatus,
      mutualFriendsCount,
      mutualCommunitiesCount,
      sharedEvents: userEvents,
      followersCount: followerCounts.get(otherKey) || 0,
      liked: likedIds.has(acc.id),
      likedMe: likedMeIds.has(acc.id),
      favorited: myFavs.has(acc.id),
      canMessage: canMessage(state, me.id, otherKey),
      chatRelation: relationOf(state, myKey, otherKey)
    });
  }

  cards.sort((a, b) => {
    if (sort === 'distance') {
      const da = a.distanceKm === null ? 99999 : a.distanceKm;
      const db = b.distanceKm === null ? 99999 : b.distanceKm;
      return da - db || b.affinityScore - a.affinityScore;
    }
    if (sort === 'mutual') {
      return (b.mutualFriendsCount + b.mutualCommunitiesCount) - (a.mutualFriendsCount + a.mutualCommunitiesCount) || b.affinityScore - a.affinityScore;
    }
    if (sort === 'recent') {
      return (b.joinedAt || 0) - (a.joinedAt || 0);
    }
    return b.affinityScore - a.affinityScore || (a.distanceKm ?? 999) - (b.distanceKm ?? 999) || (b.photos.length > 0 ? 1 : 0) - (a.photos.length > 0 ? 1 : 0);
  });

  const favorites = conexaoFavoritesFor(state, viewerAcc);
  return {
    profiles: cards.slice(0, 80),
    totalAvailable: cards.length,
    events: activeEvents.map(e => ({ id: e.id, title: e.title, startsAt: e.startsAt, place: e.place, pageName: e.pageName, participantsCount: e.going.size })),
    myPrefs,
    myLocation: viewerAcc?.location ? [viewerAcc.location.city, viewerAcc.location.uf].filter(Boolean).join(', ') : '',
    myPhotos: profilePhotosOf(viewerAcc),
    favorites,
    likesReceivedCount: [...likedMeIds].filter(id => !isBlockedPair(state, myKey, `id:${id}`) && !isInactive(state, id)).length,
    passedCount,
    catalog: {
      interests: CONEXAO_INTERESTS,
      goals: CONEXAO_GOALS
    }
  };
}
