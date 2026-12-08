// Guardião da Floresta — Monitoramento Territorial, Denúncias, Coleta de Campo, Vegetação & Terras Indígenas
// 100% soberano no Etnias.site (armazenamento local + mídia autenticada + curadoria integrada à Maloca dos Caciques).
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { activeTeamEntry, isEnvAdmin } from './rbac.mjs';

export const DENUNCIA_TIPOS = {
  invasao: { label: 'Invasão de território', emoji: '⚔', color: '#c43e22' },
  queimada: { label: 'Queimada', emoji: '🔥', color: '#ef6c00' },
  poluicao_rio: { label: 'Poluição de rio', emoji: '💧', color: '#1e88e5' },
  fauna_flora: { label: 'Fauna / Flora', emoji: '🌿', color: '#2e7d32' },
  desmatamento: { label: 'Desmatamento', emoji: '🪓', color: '#6d4c41' },
  conflito_armado: { label: 'Conflito armado', emoji: '⚠', color: '#1f1f1f' }
};

export const DENUNCIA_STATUSES = ['pendente', 'aprovado', 'verificado', 'rejeitado'];

export const PONTO_CATEGORIAS = {
  nascente: { label: 'Nascente / Água', emoji: '💧' },
  roca: { label: 'Roça', emoji: '🌽' },
  aldeia: { label: 'Aldeia / Moradia', emoji: '🏠' },
  cemiterio: { label: 'Cemitério', emoji: '🪦' },
  sitio_sagrado: { label: 'Sítio sagrado', emoji: '✨' },
  marco_territorial: { label: 'Marco territorial', emoji: '📍' },
  caca_pesca: { label: 'Caça / Pesca', emoji: '🏹' },
  recurso_natural: { label: 'Recurso natural', emoji: '🌿' },
  infraestrutura: { label: 'Infraestrutura', emoji: '🛠' },
  outro: { label: 'Outro', emoji: '•' }
};

export const DEMARCACAO_STATUSES = {
  demarcada: { label: 'Demarcada', color: '#16a34a', emoji: '✓' },
  homologada: { label: 'Homologada', color: '#eab308', emoji: '★' },
  nao_demarcada: { label: 'Não demarcada', color: '#dc2626', emoji: '⚠' }
};

export const guardiaoActions = [
  'guardiao_denuncia_create',
  'guardiao_ponto_create',
  'guardiao_ponto_delete',
  'guardiao_trilha_create',
  'guardiao_trilha_delete',
  'guardiao_vegetacao_create',
  'guardiao_vegetacao_delete',
  'guardiao_vegetacao_comment',
  'guardiao_vegetacao_comment_delete'
];

export const guardiaoUploadActions = [
  'guardiao_denuncia_create',
  'guardiao_ponto_create',
  'guardiao_vegetacao_create'
];

export const guardiaoAdminActions = [
  'guardiao_admin_denuncia_status',
  'guardiao_admin_denuncia_delete',
  'guardiao_admin_terra_save',
  'guardiao_admin_terra_delete',
  'guardiao_admin_povo_save',
  'guardiao_admin_povo_delete'
];

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

const cleanMultiline = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, '').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

// Arredondamento de ~1 km (2 casas decimais) para proteger a localização exata da comunidade nas denúncias.
export const roundSafeCoord = v => Math.round(Number(v) * 100) / 100;

function validCoord(lat, lng) {
  const la = Number(lat), ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
    fail(400, 'Coordenadas geográficas inválidas.');
  }
  return [la, ln];
}

function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function isGuardiaoAdmin(state, account, env = process.env) {
  if (!account) return false;
  if (isEnvAdmin(account, env) || account.role === 'admin' || account.role === 'moderator') return true;
  const entry = activeTeamEntry(state, account, env);
  return !!entry && ['superadmin', 'admin', 'moderator'].includes(entry.level);
}

const DEFAULT_POVOS = [
  { id: 'povo-yanomami', nome: 'Yanomami', populacao: 31000, regiao: 'Roraima / Amazonas', observacoes: 'Floresta Amazônica — proteção contínua contra garimpo ilegal.' },
  { id: 'povo-macuxi', nome: 'Macuxi / Wapichana', populacao: 52000, regiao: 'Roraima (Lavrado e Serras)', observacoes: 'Povos da Terra Indígena Raposa Serra do Sol.' },
  { id: 'povo-xingu', nome: 'Povos do Xingu', populacao: 7500, regiao: 'Mato Grosso (Alto e Baixo Xingu)', observacoes: '16 etnias guardiãs das nascentes e rios do Xingu.' },
  { id: 'povo-javari', nome: 'Marubo / Matis / Matsés / Kanamari', populacao: 7000, regiao: 'Amazonas (Vale do Javari)', observacoes: 'Maior concentração de povos em isolamento voluntário do mundo.' },
  { id: 'povo-kayapo', nome: 'Mẽbêngôkre (Kayapó)', populacao: 14500, regiao: 'Pará / Mato Grosso', observacoes: 'Guardiões do corredor de floresta no sudeste amazônico.' },
  { id: 'povo-munduruku', nome: 'Munduruku', populacao: 14000, regiao: 'Pará / Amazonas (Rio Tapajós)', observacoes: 'Defesa da bacia do Tapajós contra mercúrio e desmatamento.' },
  { id: 'povo-guajajara', nome: 'Guajajara (Tenetehara)', populacao: 29000, regiao: 'Maranhão (Amazônia Maranhense)', observacoes: 'Atuação histórica dos Guardiões da Floresta na TI Araribóia.' }
];

const DEFAULT_TERRAS = [
  {
    id: 'ti-yanomami',
    nome: 'TI Yanomami',
    povo: 'Yanomami',
    povo_id: 'povo-yanomami',
    status_demarcacao: 'homologada',
    demarcada: true,
    observacoes: 'Maior terra indígena do Brasil (9,6 milhões ha) em RR e AM.',
    coordenadas: [[3.95, -64.45], [4.35, -62.50], [2.45, -61.85], [0.55, -62.95], [0.40, -65.25], [2.25, -66.15]]
  },
  {
    id: 'ti-raposa',
    nome: 'TI Raposa Serra do Sol',
    povo: 'Macuxi / Wapichana',
    povo_id: 'povo-macuxi',
    status_demarcacao: 'homologada',
    demarcada: true,
    observacoes: 'Homologada em área contínua no nordeste de Roraima.',
    coordenadas: [[5.15, -60.85], [4.90, -59.75], [3.65, -59.95], [3.75, -60.95]]
  },
  {
    id: 'ti-xingu',
    nome: 'Parque Indígena do Xingu',
    povo: 'Povos do Xingu',
    povo_id: 'povo-xingu',
    status_demarcacao: 'homologada',
    demarcada: true,
    observacoes: 'Referência de conservação florestal no norte de Mato Grosso.',
    coordenadas: [[-10.15, -53.65], [-10.25, -52.55], [-12.85, -52.65], [-12.95, -53.75]]
  },
  {
    id: 'ti-javari',
    nome: 'TI Vale do Javari',
    povo: 'Marubo / Matis / Matsés / Kanamari',
    povo_id: 'povo-javari',
    status_demarcacao: 'homologada',
    demarcada: true,
    observacoes: '8,5 milhões de hectares no extremo oeste do Amazonas.',
    coordenadas: [[-4.35, -73.45], [-4.50, -70.65], [-6.95, -70.85], [-7.25, -73.35]]
  },
  {
    id: 'ti-kayapo',
    nome: 'TI Kayapó',
    povo: 'Mẽbêngôkre (Kayapó)',
    povo_id: 'povo-kayapo',
    status_demarcacao: 'demarcada',
    demarcada: true,
    observacoes: 'Barreira viva contra o avanço do desmatamento no sul do Pará.',
    coordenadas: [[-7.05, -52.95], [-7.20, -51.05], [-9.25, -51.15], [-9.15, -53.05]]
  },
  {
    id: 'ti-munduruku',
    nome: 'TI Munduruku',
    povo: 'Munduruku',
    povo_id: 'povo-munduruku',
    status_demarcacao: 'demarcada',
    demarcada: true,
    observacoes: 'Bacia do rio Tapajós, sudoeste do Pará.',
    coordenadas: [[-6.25, -58.35], [-6.35, -56.65], [-7.95, -56.80], [-7.85, -58.45]]
  },
  {
    id: 'ti-arariboia',
    nome: 'TI Araribóia',
    povo: 'Guajajara (Tenetehara)',
    povo_id: 'povo-guajajara',
    status_demarcacao: 'demarcada',
    demarcada: true,
    observacoes: 'Território protegido pelos Guardiões da Floresta no Maranhão.',
    coordenadas: [[-4.65, -46.85], [-4.70, -45.85], [-5.65, -45.95], [-5.55, -46.90]]
  }
];

export function ensureGuardiaoState(state) {
  if (!state.guardiao || typeof state.guardiao !== 'object') {
    const now = Date.now();
    state.guardiao = {
      seeded: true,
      denuncias: [],
      terras: DEFAULT_TERRAS.map(t => ({ ...t, createdAt: now, updatedAt: now })),
      povos: DEFAULT_POVOS.map(p => ({ ...p, createdAt: now, updatedAt: now })),
      pontos: [],
      trilhas: [],
      vegetacao: [],
      audit: []
    };
  } else {
    state.guardiao.denuncias ||= [];
    state.guardiao.terras ||= [];
    state.guardiao.povos ||= [];
    state.guardiao.pontos ||= [];
    state.guardiao.trilhas ||= [];
    state.guardiao.vegetacao ||= [];
    state.guardiao.audit ||= [];
    if (!state.guardiao.seeded && !state.guardiao.terras.length && !state.guardiao.povos.length) {
      const now = Date.now();
      state.guardiao.terras = DEFAULT_TERRAS.map(t => ({ ...t, createdAt: now, updatedAt: now }));
      state.guardiao.povos = DEFAULT_POVOS.map(p => ({ ...p, createdAt: now, updatedAt: now }));
      state.guardiao.seeded = true;
    }
  }
  return state.guardiao;
}

function appendAudit(state, actor, action, target, reason = '', now = Date.now()) {
  const g = ensureGuardiaoState(state);
  const entry = {
    id: randomUUID(),
    at: now,
    by: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    target: String(target || '').slice(0, 140),
    reason: String(reason || '').slice(0, 300)
  };
  g.audit.push(entry);
  if (g.audit.length > 500) g.audit = g.audit.slice(-500);
  state.adminLog ||= [];
  state.adminLog.push({ ...entry, action: `Guardião: ${action}`, scope: 'guardiao' });
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

function pushGuardiaoNotice(state, userId, title, body, href = '/guardiao/', now = Date.now()) {
  if (!userId) return;
  state.guardiaoNotices ||= [];
  state.guardiaoNotices.push({ id: randomUUID(), userId, title, body, href, createdAt: now });
  if (state.guardiaoNotices.length > 400) state.guardiaoNotices = state.guardiaoNotices.slice(-400);
}

export function guardiaoMaracaItems(state, userId) {
  return (state.guardiaoNotices || [])
    .filter(n => n.userId === userId)
    .slice(-25)
    .reverse()
    .map(n => ({
      id: 'guardiao:' + n.id,
      kind: 'guardiao',
      title: n.title,
      body: n.body,
      href: n.href || '/guardiao/',
      createdAt: n.createdAt
    }));
}

export async function guardiaoPrepareUpload(body, { mediaInput, saveMedia }) {
  const rawList = Array.isArray(body.images) ? body.images.slice(0, 6) : (body.media ? [body.media] : []);
  if (!rawList.length) return { ids: [] };
  const ids = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || !item.data) continue;
    const up = mediaInput(item);
    if (!up || up.kind !== 'image' || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(up.type)) {
      fail(400, 'Envie imagens válidas (JPG, PNG, WebP ou GIF).');
    }
    if (up.bytes.length > 6 * 1024 * 1024) fail(413, 'Cada imagem deve ter no máximo 6 MB.');
    await saveMedia(up.id, up.bytes, up.type);
    ids.push(up.id);
  }
  return { ids };
}

export function guardiaoMedia(state, account, id) {
  const g = state.guardiao;
  if (!g || !id) return null;
  const admin = isGuardiaoAdmin(state, account);
  for (const d of g.denuncias || []) {
    if ((d.imageIds || []).includes(id)) {
      if (d.status === 'aprovado' || d.status === 'verificado' || admin || (account && d.authorId === account.id)) {
        return { kind: 'image', name: 'guardiao-denuncia' };
      }
      return null;
    }
  }
  for (const p of g.pontos || []) {
    if ((p.imageIds || []).includes(id)) return { kind: 'image', name: 'guardiao-ponto' };
  }
  for (const v of g.vegetacao || []) {
    if ((v.imageIds || []).includes(id)) return { kind: 'image', name: 'guardiao-vegetacao' };
  }
  return null;
}

const imgUrls = ids => (Array.isArray(ids) ? ids.filter(Boolean).map(id => `/api/media?id=${id}`) : []);

function projectDenuncia(d, includePrivate = false) {
  return {
    id: d.id,
    tipo: d.tipo,
    tipoLabel: DENUNCIA_TIPOS[d.tipo]?.label || d.tipo,
    tipoEmoji: DENUNCIA_TIPOS[d.tipo]?.emoji || '⚠',
    descricao: d.descricao,
    cosmovisao: d.cosmovisao || '',
    comunidade: d.comunidade || '',
    data_ocorrencia: d.data_ocorrencia,
    latitude: d.latitude,
    longitude: d.longitude,
    imagens: imgUrls(d.imageIds),
    anonimo: !!d.anonimo,
    autor_nome: d.anonimo ? '' : (d.autor_nome || ''),
    status: d.status,
    moderacaoNota: d.moderacaoNota || '',
    createdAt: d.createdAt,
    updatedAt: d.updatedAt || d.createdAt,
    ...(includePrivate ? { own: true } : {})
  };
}

export function guardiaoView(state, account, env = process.env) {
  const g = ensureGuardiaoState(state);
  const admin = isGuardiaoAdmin(state, account, env);
  const myId = account?.id || '';

  const publicDenuncias = g.denuncias
    .filter(d => d.status === 'aprovado' || d.status === 'verificado')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(d => projectDenuncia(d, !!myId && d.authorId === myId));

  const myPending = myId
    ? g.denuncias
      .filter(d => d.authorId === myId && d.status !== 'aprovado' && d.status !== 'verificado')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(d => projectDenuncia(d, true))
    : [];

  const allDenuncias = admin
    ? g.denuncias.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(d => projectDenuncia(d, d.authorId === myId))
    : null;

  const pontos = g.pontos
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(p => ({
      id: p.id,
      nome: p.nome,
      categoria: p.categoria,
      categoriaLabel: PONTO_CATEGORIAS[p.categoria]?.label || p.categoria,
      categoriaEmoji: PONTO_CATEGORIAS[p.categoria]?.emoji || '•',
      descricao: p.descricao || '',
      latitude: p.latitude,
      longitude: p.longitude,
      precisao_m: p.precisao_m ?? null,
      altitude_m: p.altitude_m ?? null,
      imagens: imgUrls(p.imageIds),
      povo_id: p.povo_id || '',
      terra_id: p.terra_id || '',
      autor_nome: p.autor_nome || '',
      canDelete: admin || (!!myId && p.authorId === myId),
      createdAt: p.createdAt
    }));

  const trilhas = g.trilhas
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(tr => ({
      id: tr.id,
      nome: tr.nome,
      descricao: tr.descricao || '',
      pontos: tr.pontos || [],
      distancia_m: tr.distancia_m || 0,
      duracao_s: tr.duracao_s || 0,
      povo_id: tr.povo_id || '',
      terra_id: tr.terra_id || '',
      autor_nome: tr.autor_nome || '',
      canDelete: admin || (!!myId && tr.authorId === myId),
      createdAt: tr.createdAt
    }));

  const vegetacao = g.vegetacao
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(v => ({
      id: v.id,
      tipo: v.tipo,
      nome: v.nome,
      especie: v.especie || '',
      descricao: v.descricao || '',
      latitude: v.latitude,
      longitude: v.longitude,
      imagens: imgUrls(v.imageIds),
      autor_nome: v.autor_nome || '',
      canDelete: admin || (!!myId && v.authorId === myId),
      createdAt: v.createdAt,
      comentarios: (v.comentarios || []).map(c => ({
        id: c.id,
        autor_nome: c.autor_nome || 'Membro',
        texto: c.texto,
        createdAt: c.createdAt,
        canDelete: admin || (!!myId && c.authorId === myId)
      }))
    }));

  const pendingCount = g.denuncias.filter(d => d.status === 'pendente').length;

  return {
    isAdmin: admin,
    me: account ? { id: account.id, name: account.name, username: account.username || '' } : null,
    tipos: DENUNCIA_TIPOS,
    categorias: PONTO_CATEGORIAS,
    demarcacaoStatuses: DEMARCACAO_STATUSES,
    denuncias: publicDenuncias,
    myPending,
    ...(admin ? { allDenuncias } : {}),
    terras: g.terras.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    povos: g.povos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    pontos,
    trilhas,
    vegetacao,
    stats: {
      denunciasPublicas: publicDenuncias.length,
      denunciasVerificadas: publicDenuncias.filter(d => d.status === 'verificado').length,
      denunciasPendentes: pendingCount,
      terrasTotal: g.terras.length,
      terrasDemarcadas: g.terras.filter(t => (t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada')) === 'demarcada').length,
      terrasHomologadas: g.terras.filter(t => t.status_demarcacao === 'homologada').length,
      terrasNaoDemarcadas: g.terras.filter(t => (t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada')) === 'nao_demarcada').length,
      povosTotal: g.povos.length,
      pontosTotal: pontos.length,
      trilhasTotal: trilhas.length,
      vegetacaoTotal: vegetacao.length
    }
  };
}

export function guardiaoAdminView(state, viewer, env = process.env) {
  if (!isGuardiaoAdmin(state, viewer, env)) return null;
  const base = guardiaoView(state, viewer, env);
  const g = ensureGuardiaoState(state);
  return {
    stats: base.stats,
    denuncias: base.allDenuncias || [],
    terras: base.terras,
    povos: base.povos,
    pontosCount: base.pontos.length,
    trilhasCount: base.trilhas.length,
    vegetacaoCount: base.vegetacao.length,
    audit: (g.audit || []).slice(-80).reverse()
  };
}

export function guardiaoAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre na sua conta para participar do Guardião da Floresta.');
  const g = ensureGuardiaoState(state);
  const admin = isGuardiaoAdmin(state, account, env);
  const imageIds = Array.isArray(upload?.ids) ? upload.ids : [];

  switch (body.action) {
    case 'guardiao_denuncia_create': {
      const tipo = String(body.tipo || '');
      if (!DENUNCIA_TIPOS[tipo]) fail(400, 'Escolha um tipo válido de denúncia.');
      const descricao = cleanMultiline(body.descricao, 5000, true, 'a descrição da ocorrência');
      if (descricao.length < 10) fail(400, 'Descreva a ocorrência com pelo menos 10 caracteres.');
      const cosmovisao = cleanMultiline(body.cosmovisao || '', 2000, false, 'a cosmovisão');
      const comunidade = clean(body.comunidade || '', 120, false, 'a comunidade/povo');
      const rawDate = String(body.data_ocorrencia || new Date(now).toISOString().slice(0, 10)).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) fail(400, 'Informe uma data válida.');
      const [lat, lng] = validCoord(body.latitude, body.longitude);
      const anonimo = body.anonimo !== false;
      const autor_nome = anonimo ? '' : clean(body.autor_nome || account.name || '', 120, true, 'seu nome');
      const status = (admin && body.publishNow === true) ? 'aprovado' : 'pendente';

      const item = {
        id: randomUUID(),
        tipo,
        descricao,
        cosmovisao,
        comunidade,
        data_ocorrencia: rawDate,
        latitude: roundSafeCoord(lat),
        longitude: roundSafeCoord(lng),
        imageIds,
        anonimo,
        autor_nome,
        authorId: account.id,
        status,
        moderacaoNota: '',
        createdAt: now,
        updatedAt: now
      };
      g.denuncias.push(item);
      if (g.denuncias.length > 2000) g.denuncias = g.denuncias.slice(-2000);
      // Notifica administradores ativos sobre nova denúncia pendente.
      if (status === 'pendente') {
        for (const acc of state.accounts || []) {
          if (acc.id !== account.id && isGuardiaoAdmin(state, acc, env)) {
            pushGuardiaoNotice(
              state,
              acc.id,
              'Nova denúncia no Guardião da Floresta',
              `${DENUNCIA_TIPOS[tipo].label}${comunidade ? ` · ${comunidade}` : ''} aguarda curadoria na Maloca.`,
              '/admin/#guardiao',
              now
            );
          }
        }
      }
      return { denuncia: projectDenuncia(item, true), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_ponto_create': {
      const nome = clean(body.nome, 200, true, 'o nome do ponto');
      const categoria = PONTO_CATEGORIAS[body.categoria] ? body.categoria : 'outro';
      const descricao = cleanMultiline(body.descricao || '', 2000, false, 'a descrição');
      const [lat, lng] = validCoord(body.latitude, body.longitude);
      const precisao_m = Number.isFinite(Number(body.precisao_m)) ? Math.max(0, Math.round(Number(body.precisao_m))) : null;
      const altitude_m = Number.isFinite(Number(body.altitude_m)) ? Math.round(Number(body.altitude_m)) : null;
      const povo_id = clean(body.povo_id || '', 80, false);
      const terra_id = clean(body.terra_id || '', 80, false);

      const item = {
        id: randomUUID(),
        nome,
        categoria,
        descricao,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        precisao_m,
        altitude_m,
        imageIds,
        povo_id,
        terra_id,
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        createdAt: now,
        updatedAt: now
      };
      g.pontos.push(item);
      return { pontoId: item.id, guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_ponto_delete': {
      const id = String(body.id || '');
      const idx = g.pontos.findIndex(p => p.id === id);
      if (idx < 0) fail(404, 'Ponto de interesse não encontrado.');
      const target = g.pontos[idx];
      if (!admin && target.authorId !== account.id) fail(403, 'Somente o autor ou a administração pode excluir este ponto.');
      g.pontos.splice(idx, 1);
      return { deleted: true, removedIds: target.imageIds || [], guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_create': {
      const nome = clean(body.nome, 200, true, 'o nome da trilha');
      const descricao = cleanMultiline(body.descricao || '', 2000, false, 'a descrição');
      const rawPts = Array.isArray(body.pontos) ? body.pontos : [];
      if (rawPts.length < 2) fail(400, 'A trilha precisa ter pelo menos 2 pontos GPS.');
      const pontos = rawPts.slice(0, 2500).map(pt => {
        const [lat, lng] = validCoord(pt?.lat, pt?.lng);
        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          t: Number(pt?.t || now),
          ...(Number.isFinite(Number(pt?.acc)) ? { acc: Math.round(Number(pt.acc)) } : {}),
          ...(Number.isFinite(Number(pt?.alt)) ? { alt: Math.round(Number(pt.alt)) } : {})
        };
      });
      let calcDist = 0;
      for (let i = 1; i < pontos.length; i++) calcDist += haversineMeters(pontos[i - 1], pontos[i]);
      const distancia_m = Math.max(0, Math.round(Number(body.distancia_m) || calcDist));
      const duracao_s = Math.max(0, Math.round(Number(body.duracao_s) || 0));
      const povo_id = clean(body.povo_id || '', 80, false);
      const terra_id = clean(body.terra_id || '', 80, false);

      const item = {
        id: randomUUID(),
        nome,
        descricao,
        pontos,
        distancia_m,
        duracao_s,
        povo_id,
        terra_id,
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        createdAt: now,
        updatedAt: now
      };
      g.trilhas.push(item);
      return { trilhaId: item.id, guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_delete': {
      const id = String(body.id || '');
      const idx = g.trilhas.findIndex(t => t.id === id);
      if (idx < 0) fail(404, 'Trilha não encontrada.');
      const target = g.trilhas[idx];
      if (!admin && target.authorId !== account.id) fail(403, 'Somente o autor ou a administração pode excluir esta trilha.');
      g.trilhas.splice(idx, 1);
      return { deleted: true, guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_create': {
      const tipo = body.tipo === 'vegetacao' ? 'vegetacao' : 'arvore';
      const nome = clean(body.nome, 200, true, 'o nome da árvore ou vegetação');
      const especie = clean(body.especie || '', 200, false, 'a espécie');
      const descricao = cleanMultiline(body.descricao || '', 2000, false, 'a descrição');
      const [lat, lng] = validCoord(body.latitude, body.longitude);
      const item = {
        id: randomUUID(),
        tipo,
        nome,
        especie,
        descricao,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        imageIds,
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        comentarios: [],
        createdAt: now
      };
      g.vegetacao.push(item);
      return { vegetacaoId: item.id, guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_delete': {
      const id = String(body.id || '');
      const idx = g.vegetacao.findIndex(v => v.id === id);
      if (idx < 0) fail(404, 'Marcação de vegetação não encontrada.');
      const target = g.vegetacao[idx];
      if (!admin && target.authorId !== account.id) fail(403, 'Somente o autor ou a administração pode excluir esta marcação.');
      g.vegetacao.splice(idx, 1);
      return { deleted: true, removedIds: target.imageIds || [], guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_comment': {
      const vid = String(body.vegetacaoId || '');
      const veg = g.vegetacao.find(v => v.id === vid);
      if (!veg) fail(404, 'Marcação de vegetação não encontrada.');
      const texto = cleanMultiline(body.texto, 2000, true, 'o comentário');
      veg.comentarios ||= [];
      const cmt = { id: randomUUID(), authorId: account.id, autor_nome: account.name || 'Membro', texto, createdAt: now };
      veg.comentarios.push(cmt);
      return { commentId: cmt.id, guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_comment_delete': {
      const vid = String(body.vegetacaoId || '');
      const cid = String(body.commentId || '');
      const veg = g.vegetacao.find(v => v.id === vid);
      if (!veg) fail(404, 'Marcação de vegetação não encontrada.');
      const idx = (veg.comentarios || []).findIndex(c => c.id === cid);
      if (idx < 0) fail(404, 'Comentário não encontrado.');
      const cmt = veg.comentarios[idx];
      if (!admin && cmt.authorId !== account.id) fail(403, 'Somente o autor ou a administração pode excluir este comentário.');
      veg.comentarios.splice(idx, 1);
      return { deleted: true, guardiao: guardiaoView(state, account, env) };
    }

    default:
      fail(400, 'Ação do Guardião da Floresta desconhecida.');
  }
}

export function guardiaoAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  if (!isGuardiaoAdmin(state, actor, env)) fail(403, 'Acesso restrito à equipe administrativa.');
  const g = ensureGuardiaoState(state);

  switch (body.action) {
    case 'guardiao_admin_denuncia_status': {
      const id = String(body.id || '');
      const status = String(body.status || '');
      if (!DENUNCIA_STATUSES.includes(status)) fail(400, 'Status de denúncia inválido.');
      const d = g.denuncias.find(x => x.id === id);
      if (!d) fail(404, 'Denúncia não encontrada.');
      const prev = d.status;
      d.status = status;
      d.moderacaoNota = clean(body.reason || '', 300, false);
      d.updatedAt = now;
      appendAudit(state, actor, `Denúncia marcada como ${status}`, `${DENUNCIA_TIPOS[d.tipo]?.label || d.tipo}${d.comunidade ? ` · ${d.comunidade}` : ''}`, `${prev} → ${status}${d.moderacaoNota ? ` · ${d.moderacaoNota}` : ''}`, now);
      if (!d.anonimo && d.authorId && d.authorId !== actor.id) {
        const msg = status === 'aprovado'
          ? 'Sua denúncia no Guardião da Floresta foi aprovada e já aparece no mapa.'
          : status === 'verificado'
            ? 'Sua denúncia no Guardião da Floresta recebeu selo de Verificada.'
            : status === 'rejeitado'
              ? `Sua denúncia não foi publicada no mapa.${d.moderacaoNota ? ` Motivo: ${d.moderacaoNota}` : ''}`
              : 'Status da denúncia atualizado pela curadoria.';
        pushGuardiaoNotice(state, d.authorId, 'Atualização no Guardião da Floresta', msg, '/guardiao/', now);
      }
      return { denuncia: projectDenuncia(d, true), guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_denuncia_delete': {
      const id = String(body.id || '');
      const idx = g.denuncias.findIndex(x => x.id === id);
      if (idx < 0) fail(404, 'Denúncia não encontrada.');
      const target = g.denuncias[idx];
      const reason = clean(body.reason || 'Removida pela curadoria', 300, false);
      g.denuncias.splice(idx, 1);
      appendAudit(state, actor, 'Denúncia excluída', `${DENUNCIA_TIPOS[target.tipo]?.label || target.tipo}${target.comunidade ? ` · ${target.comunidade}` : ''}`, reason, now);
      return { deleted: true, removedIds: target.imageIds || [], guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_terra_save': {
      const nome = clean(body.nome, 140, true, 'o nome da terra indígena');
      const povo = clean(body.povo, 120, true, 'o povo indígena');
      const povo_id = clean(body.povo_id || '', 80, false);
      const status_demarcacao = DEMARCACAO_STATUSES[body.status_demarcacao] ? body.status_demarcacao : 'nao_demarcada';
      const observacoes = cleanMultiline(body.observacoes || '', 1500, false, 'as observações');
      const rawCoords = Array.isArray(body.coordenadas) ? body.coordenadas : [];
      if (rawCoords.length < 3) fail(400, 'Marque pelo menos 3 pontos no mapa para formar o polígono da terra.');
      const coordenadas = rawCoords.slice(0, 500).map(pair => {
        if (!Array.isArray(pair) || pair.length < 2) fail(400, 'Coordenada inválida no polígono.');
        const [la, ln] = validCoord(pair[0], pair[1]);
        return [Number(la.toFixed(5)), Number(ln.toFixed(5))];
      });

      const id = String(body.id || '').trim();
      let terra = id ? g.terras.find(t => t.id === id) : null;
      if (terra) {
        terra.nome = nome;
        terra.povo = povo;
        terra.povo_id = povo_id;
        terra.status_demarcacao = status_demarcacao;
        terra.demarcada = status_demarcacao !== 'nao_demarcada';
        terra.observacoes = observacoes;
        terra.coordenadas = coordenadas;
        terra.updatedAt = now;
        appendAudit(state, actor, 'Terra indígena atualizada', nome, `${povo} · ${DEMARCACAO_STATUSES[status_demarcacao].label}`, now);
      } else {
        terra = {
          id: 'ti-' + randomUUID().slice(0, 10),
          nome,
          povo,
          povo_id,
          status_demarcacao,
          demarcada: status_demarcacao !== 'nao_demarcada',
          observacoes,
          coordenadas,
          createdAt: now,
          updatedAt: now
        };
        g.terras.unshift(terra);
        appendAudit(state, actor, 'Terra indígena cadastrada', nome, `${povo} · ${DEMARCACAO_STATUSES[status_demarcacao].label}`, now);
      }
      return { terra, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_terra_delete': {
      const id = String(body.id || '');
      const idx = g.terras.findIndex(t => t.id === id);
      if (idx < 0) fail(404, 'Terra indígena não encontrada.');
      const [removed] = g.terras.splice(idx, 1);
      appendAudit(state, actor, 'Terra indígena removida', removed.nome, clean(body.reason || '', 300, false), now);
      return { deleted: true, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_povo_save': {
      const nome = clean(body.nome, 120, true, 'o nome do povo');
      const regiao = clean(body.regiao, 160, true, 'a região');
      const populacao = Math.max(0, Math.min(10000000, Math.round(Number(body.populacao) || 0)));
      const observacoes = cleanMultiline(body.observacoes || '', 1500, false, 'as observações');
      const id = String(body.id || '').trim();
      let povo = id ? g.povos.find(p => p.id === id) : null;
      if (povo) {
        povo.nome = nome;
        povo.regiao = regiao;
        povo.populacao = populacao;
        povo.observacoes = observacoes;
        povo.updatedAt = now;
        appendAudit(state, actor, 'Povo indígena atualizado', nome, regiao, now);
      } else {
        povo = { id: 'povo-' + randomUUID().slice(0, 10), nome, regiao, populacao, observacoes, createdAt: now, updatedAt: now };
        g.povos.push(povo);
        appendAudit(state, actor, 'Povo indígena cadastrado', nome, regiao, now);
      }
      return { povo, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_povo_delete': {
      const id = String(body.id || '');
      const idx = g.povos.findIndex(p => p.id === id);
      if (idx < 0) fail(404, 'Povo indígena não encontrado.');
      const [removed] = g.povos.splice(idx, 1);
      appendAudit(state, actor, 'Povo indígena removido', removed.nome, clean(body.reason || '', 300, false), now);
      return { deleted: true, guardiao: guardiaoView(state, actor, env) };
    }

    default:
      fail(400, 'Ação administrativa do Guardião desconhecida.');
  }
}

// Cache local soberano de blocos cartográficos do OpenStreetMap restrito ao território brasileiro.
// O navegador só conversa com o próprio servidor do Etnias (zero requisições externas, CSP 'self', cache em disco).
const tileInFlight = new Map();

function tileBounds(z, x, y) {
  const n = Math.pow(2, z);
  const lngW = (x / n) * 360 - 180;
  const lngE = ((x + 1) / n) * 360 - 180;
  const latN = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * (180 / Math.PI);
  const latS = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * (180 / Math.PI);
  return { latN, latS, lngW, lngE };
}

export async function guardiaoMapTile(params, dataDir) {
  const z = Number(params.get('z'));
  const x = Number(params.get('x'));
  const y = Number(params.get('y'));
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) fail(400, 'Coordenadas de bloco inválidas.');
  if (z < 3 || z > 16) fail(400, 'Nível de zoom fora do intervalo suportado (3–16).');
  const maxIdx = Math.pow(2, z) - 1;
  if (x < 0 || x > maxIdx || y < 0 || y > maxIdx) fail(400, 'Índice de bloco inválido.');

  // Restrição estrita ao retângulo envolvente do Brasil
  const b = tileBounds(z, x, y);
  if (b.latN < -35.2 || b.latS > 6.8 || b.lngE < -75.2 || b.lngW > -31.8) {
    fail(404, 'Bloco fora do território brasileiro.');
  }

  const key = `osm/${z}/${x}/${y}`;
  const dir = join(dataDir, 'map-tiles', 'osm', String(z), String(x));
  const filePath = join(dir, `${y}.png`);

  try {
    const cached = await readFile(filePath);
    if (cached && cached.length > 100) return { buffer: cached, type: 'image/png', cached: true };
  } catch {}

  if (tileInFlight.has(key)) {
    const buf = await tileInFlight.get(key);
    return { buffer: buf, type: 'image/png', cached: false };
  }

  const work = (async () => {
    const url = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'EtniasSite-Guardiao/1.0 (+https://etnias.site)',
        'Accept': 'image/png,image/*;q=0.8'
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!r.ok) fail(502, 'Não foi possível obter o bloco cartográfico.');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 100 || buf.length > 1024 * 1024) fail(502, 'Bloco cartográfico inválido.');
    await mkdir(dir, { recursive: true });
    await writeFile(filePath, buf).catch(() => {});
    return buf;
  })();

  tileInFlight.set(key, work);
  try {
    const buffer = await work;
    return { buffer, type: 'image/png', cached: false };
  } finally {
    tileInFlight.delete(key);
  }
}
