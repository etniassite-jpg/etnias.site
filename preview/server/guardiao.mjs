// Guardião da Floresta — Monitoramento Territorial, Denúncias, Coleta de Campo, Vegetação & Terras Indígenas
// 100% soberano no Etnias.site (armazenamento local + mídia autenticada + curadoria integrada à Maloca dos Caciques).
import { randomUUID } from 'node:crypto';
import { capAdminLog } from './caps.mjs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { activeTeamEntry, isEnvAdmin, registrosParaLeitor } from './rbac.mjs';
import { commentMediaIds, orphanMediaIds } from './post-media.mjs';

export const DENUNCIA_TIPOS = {
  invasao: { label: 'Invasão de território', emoji: '⚔', color: '#c43e22' },
  garimpo: { label: 'Garimpo ilegal', emoji: '⛏', color: '#b45309' },
  violencia: { label: 'Violência e ameaças', emoji: '🚨', color: '#991b1b' },
  desmatamento: { label: 'Desmatamento', emoji: '🪓', color: '#6d4c41' },
  contaminacao: { label: 'Contaminação (mercúrio/agrotóxicos)', emoji: '☣', color: '#0369a1' },
  demarcacao: { label: 'Demarcação / Conflito fundiário', emoji: '🗺', color: '#7c3aed' },
  queimada: { label: 'Queimada', emoji: '🔥', color: '#ef6c00' },
  poluicao_rio: { label: 'Poluição de rio', emoji: '💧', color: '#1e88e5' },
  fauna_flora: { label: 'Fauna / Flora', emoji: '🌿', color: '#2e7d32' },
  conflito_armado: { label: 'Conflito armado', emoji: '⚠', color: '#1f1f1f' }
};

export const DENUNCIA_STATUSES = [
  'pendente',
  'em_analise',
  'info_solicitada',
  'encaminhado',
  'aprovado',
  'verificado',
  'rejeitado'
];

export const PONTO_CATEGORIAS = {
  nascente: { label: 'Nascente / Água', emoji: '💧' },
  aldeia: { label: 'Aldeia / Comunidade', emoji: '🏠' },
  roca: { label: 'Roça / Alimento', emoji: '🌽' },
  sitio_sagrado: { label: 'Lugar Sagrado', emoji: '✨' },
  recurso_natural: { label: 'Árvores / Plantas', emoji: '🌿' },
  marco_territorial: { label: 'Trilha / Caminhada', emoji: '🥾' },
  mata: { label: 'Mata / Floresta', emoji: '🌲' },
  rio_igarape: { label: 'Rio / Igarapé', emoji: '🏞️' },
  caca_pesca: { label: 'Caça / Pesca', emoji: '🐟' },
  cemiterio: { label: 'Cemitério / Memória', emoji: '🪨' },
  infraestrutura: { label: 'Escola / Posto / Apoio', emoji: '🏫' },
  outro: { label: 'Outro Local', emoji: '📍' }
};

export const DEMARCACAO_STATUSES = {
  demarcada: { label: 'Demarcada', color: '#16a34a', emoji: '✓' },
  homologada: { label: 'Homologada', color: '#eab308', emoji: '★' },
  nao_demarcada: { label: 'Não demarcada', color: '#dc2626', emoji: '⚠' }
};

export const TRILHA_DIFICULDADES = {
  facil: { label: 'Fácil', color: '#16a34a' },
  moderada: { label: 'Moderada', color: '#d97706' },
  dificil: { label: 'Difícil', color: '#ea580c' },
  extrema: { label: 'Extrema', color: '#dc2626' }
};

export const TRILHA_MODALIDADES = {
  pe: { label: 'A pé', emoji: '🚶' },
  canoa: { label: 'Canoa / Barco', emoji: '🛶' },
  moto: { label: 'Moto', emoji: '🏍️' },
  carro: { label: 'Carro / 4×4', emoji: '🚙' },
  bike: { label: 'Bicicleta', emoji: '🚲' }
};

export const guardiaoActions = [
  'guardiao_denuncia_create',
  'guardiao_ponto_create',
  'guardiao_ponto_delete',
  'guardiao_ponto_comment',
  'guardiao_ponto_comment_delete',
  'guardiao_trilha_create',
  'guardiao_trilha_delete',
  'guardiao_trilha_comment',
  'guardiao_trilha_comment_delete',
  'guardiao_vegetacao_create',
  'guardiao_vegetacao_delete',
  'guardiao_vegetacao_comment',
  'guardiao_vegetacao_comment_delete'
];

export const guardiaoUploadActions = [
  'guardiao_denuncia_create',
  'guardiao_ponto_create',
  'guardiao_trilha_create',
  'guardiao_vegetacao_create'
];

export const guardiaoAdminActions = [
  'guardiao_admin_denuncia_status',
  'guardiao_admin_denuncia_rotear',
  'guardiao_admin_denuncia_delete',
  'guardiao_admin_reveal',
  'guardiao_admin_campo_status',
  'guardiao_admin_terra_save',
  'guardiao_admin_terra_aprovar',
  'guardiao_admin_terra_delete',
  'guardiao_admin_povo_save',
  'guardiao_admin_povo_delete',
  'guardiao_admin_gestor_save',
  'guardiao_admin_gestor_status'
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
// Trilhas: 3 casas (~110 m) — 2 casas colapsariam a geometria da trilha (todos os pontos no mesmo lugar).
export const roundTrailCoord = v => Math.round(Number(v) * 1000) / 1000;

// UTAC 038 — tetos e paginação do Guardião (R6/R5). Valores decididos no R18 (ver _logs/UTAC038_SEG-1.md).
export const GUARDIAO_LIMITES = Object.freeze({
  denuncias: 2000,
  denunciasPorConta: 200,
  audit: 1000,
  auditTetoDuro: 2000,
  pontosPorConta: 300,
  trilhasPorConta: 50,
  vegetacaoPorConta: 200,
  comentariosPorConta: 500,
  comentariosPorVegetacao: 500,
  trilhaPontosMax: 2500,
  view: Object.freeze({
    denunciasPorPagina: 10,
    denunciasPorPaginaMax: 15,
    minhasPendentesPorPagina: 10,
    minhasPendentesPorPaginaMax: 15,
    todasDenunciasPorPagina: 20,
    todasDenunciasPorPaginaMax: 30,
    trilhasPorPagina: 10,
    trilhasPorPaginaMax: 20,
    pontosPorPagina: 50,
    pontosPorPaginaMax: 50,
    vegetacaoPorPagina: 8,
    vegetacaoPorPaginaMax: 10,
    trilhaPontosResumo: 100,
    comentariosPorVegetacao: 5
  })
});

// Status de denúncia que nunca são descartados pelo teto de 2.000.
const DENUNCIA_STATUS_PROTEGIDOS = new Set(['verificado', 'aprovado']);

function auditTrimPreservandoVerificadas(g) {
  const cap = GUARDIAO_LIMITES.audit;
  let excess = g.audit.length - cap;
  if (excess <= 0) return 0;
  const verificadas = new Set((g.denuncias || []).filter(d => d.status === 'verificado').map(d => d.id));
  let removed = 0;
  for (let i = 0; i < g.audit.length && excess > 0;) {
    const entry = g.audit[i];
    if (entry.denunciaId && verificadas.has(entry.denunciaId)) { i++; continue; }
    g.audit.splice(i, 1);
    excess--;
    removed++;
  }
  // Teto duro: mesmo as entradas protegidas (de denúncias verificadas) não passam de auditTetoDuro.
  const duro = GUARDIAO_LIMITES.auditTetoDuro;
  if (g.audit.length > duro) {
    const extra = g.audit.length - duro;
    g.audit.splice(0, extra);
    removed += extra;
  }
  return removed;
}

// Descarta as denúncias mais antigas NÃO protegidas até abrir espaço para `incoming`; nunca remove verificada/aprovada.
function denunciasAplicarTeto(state, g, now = Date.now(), incoming = 0) {
  const cap = GUARDIAO_LIMITES.denuncias;
  let excess = g.denuncias.length + incoming - cap;
  if (excess <= 0) return { removed: 0, imageIds: [] };
  const removed = [];
  for (let i = 0; i < g.denuncias.length && excess > 0;) {
    const d = g.denuncias[i];
    if (DENUNCIA_STATUS_PROTEGIDOS.has(d.status)) { i++; continue; }
    removed.push(d);
    g.denuncias.splice(i, 1);
    excess--;
  }
  const imageIds = removed.flatMap(d => [
    ...(Array.isArray(d.imageIds) ? d.imageIds : []),
    ...(d.audioId ? [d.audioId] : [])
  ]);
  if (removed.length) {
    appendAudit(state, null, 'Teto de denúncias: descarte das mais antigas', `${removed.length} denúncia(s) não protegida(s)`, 'Limite de 2000 denúncias; verificadas e aprovadas preservadas.', now, {
      estadoAnterior: String(removed.length),
      estadoPosterior: `${g.denuncias.length} denúncias`
    });
    console.warn(`[guardiao] teto de ${cap} denúncias: ${removed.length} descartada(s) não protegida(s)`);
  } else {
    console.warn(`[guardiao] teto de ${cap} denúncias excedido sem candidato não protegido (${g.denuncias.length} protegidas).`);
  }
  return { removed: removed.length, imageIds };
}

function countByAuthor(list, accountId) {
  return (list || []).filter(x => x && x.authorId === accountId).length;
}

// Aplica o teto por conta por ação; regista no audit ao passar de 80% do limite.
function enforceAccountCap(state, list, account, max, label, now = Date.now()) {
  const used = countByAuthor(list, account.id);
  if (used >= max) {
    fail(429, `Limite de ${max} ${label} por conta atingido. Exclua algum registro antigo para continuar.`);
  }
  const aviso = Math.ceil(max * 0.8);
  if (used + 1 === aviso) {
    appendAudit(state, account, `Limite próximo: ${label}`, `${used + 1}/${max}`, 'Aviso automático do Guardião (80% do teto por conta).', now);
  }
}

// Decima a geometria de uma trilha na listagem (mantém primeiro e último ponto).
function decimarPontos(pontos, max) {
  const list = Array.isArray(pontos) ? pontos : [];
  if (list.length <= max || max < 2) return { pontos: list, resumido: false };
  const step = (list.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(list[Math.round(i * step)]);
  return { pontos: out, resumido: true };
}

function paginar(list, opts, prefixo, padrao, maximo) {
  const get = k => (opts && typeof opts.get === 'function' ? opts.get(k) : (opts ? opts[k] : undefined));
  const rawPagina = Number.parseInt(String(get(`${prefixo}Pagina`) ?? get('pagina') ?? ''), 10);
  const pagina = Number.isFinite(rawPagina) && rawPagina > 0 ? rawPagina : 1;
  const rawPor = Number.parseInt(String(get(`${prefixo}PorPagina`) ?? get('porPagina') ?? ''), 10);
  const porPagina = Number.isFinite(rawPor) && rawPor > 0 ? Math.min(rawPor, maximo) : padrao;
  const total = list.length;
  const start = (pagina - 1) * porPagina;
  const itens = list.slice(start, start + porPagina);
  return { itens, info: { pagina, porPagina, total, hasMore: start + itens.length < total } };
}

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

function isAccountSuspended(account, now = Date.now()) {
  const s = account?.suspension;
  return !!s && (!s.until || s.until > now);
}

export function isGeneralGuardiaoAdmin(state, account, env = process.env) {
  if (!account || isAccountSuspended(account)) return false;
  if (isEnvAdmin(account, env) || account.role === 'admin' || account.role === 'moderator') return true;
  const entry = activeTeamEntry(state, account, env);
  return !!entry && ['superadmin', 'admin', 'moderator'].includes(entry.level);
}

export function getGuardiaoGestor(state, account) {
  if (!account?.id) return null;
  const g = state.guardiao;
  if (!g || !Array.isArray(g.gestores)) return null;
  return g.gestores.find(m => m.userId === account.id) || null;
}

export function getGuardiaoRole(state, account, env = process.env) {
  if (!account || isAccountSuspended(account)) {
    return { role: null, isGeneralAdmin: false, isActive: false, gestor: null };
  }
  if (isGeneralGuardiaoAdmin(state, account, env)) {
    return { role: 'admin_geral', isGeneralAdmin: true, isActive: true, gestor: getGuardiaoGestor(state, account) };
  }
  const gestor = getGuardiaoGestor(state, account);
  if (!gestor) return { role: null, isGeneralAdmin: false, isActive: false, gestor: null };
  const isActive = gestor.status === 'ativo';
  return {
    role: gestor.funcao === 'lideranca' ? 'lideranca' : 'moderador',
    isGeneralAdmin: false,
    isActive,
    gestor
  };
}

function canDemarcateTerritorio(roleInfo) {
  if (!roleInfo?.isActive) return false;
  if (roleInfo.isGeneralAdmin) return true;
  if (roleInfo.role === 'lideranca') return roleInfo.gestor?.permissoes?.demarcacaoPropria !== false;
  return roleInfo.gestor?.permissoes?.demarcacaoPropria === true;
}

function isGuardiaoAdmin(state, account, env = process.env) {
  const info = getGuardiaoRole(state, account, env);
  return info.isGeneralAdmin || (info.isActive && (info.role === 'lideranca' || info.role === 'moderador'));
}

function canAccessDenuncia(info, d) {
  if (!info.isActive) return false;
  if (info.isGeneralAdmin) return true;
  const g = info.gestor;
  if (!g || d.povoId !== g.povoId) return false;
  if (d.roteamentoStatus && d.roteamentoStatus !== 'encaminhada_povo') return false;
  if (Array.isArray(g.territoriosIds) && g.territoriosIds.length > 0 && !g.territoriosIds.includes(d.terraId)) {
    return false;
  }
  return true;
}

function canManageTerra(info, terra) {
  if (!info.isActive) return false;
  if (info.isGeneralAdmin) return true;
  if (info.role !== 'lideranca' || !info.gestor) return false;
  if (!terra) return true; // Criação de nova terra pelo próprio povo
  if (terra.povo_id !== info.gestor.povoId) return false;
  if (Array.isArray(info.gestor.territoriosIds) && info.gestor.territoriosIds.length > 0 && !info.gestor.territoriosIds.includes(terra.id)) {
    return false;
  }
  return true;
}

export function pointInPolygon(point, vs) {
  if (!Array.isArray(point) || !Array.isArray(vs) || vs.length < 3) return false;
  const x = Number(point[0]), y = Number(point[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = Number(vs[i]?.[0]), yi = Number(vs[i]?.[1]);
    const xj = Number(vs[j]?.[0]), yj = Number(vs[j]?.[1]);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) continue;
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Demarcação pendente ou rejeitada é só um desenho: não encaminha ocorrências nem dá alcance de curadoria.
const territorioAprovado = t => !t.aprovacao_status || t.aprovacao_status === 'aprovada';

function scopedTerrasFor(g, roleInfo) {
  if (roleInfo.isGeneralAdmin) return g.terras || [];
  if (!roleInfo.isActive || !roleInfo.gestor?.povoId) return [];
  const tids = Array.isArray(roleInfo.gestor.territoriosIds) ? roleInfo.gestor.territoriosIds : [];
  return (g.terras || []).filter(t => territorioAprovado(t) && t.povo_id === roleInfo.gestor.povoId && (!tids.length || tids.includes(t.id)));
}

function canAccessCampoItem(roleInfo, scopedTerras, kind, item) {
  if (!roleInfo?.isActive || !item) return false;
  if (roleInfo.isGeneralAdmin) return true;
  if (!Array.isArray(scopedTerras) || scopedTerras.length === 0) return false;
  const terraIds = new Set(scopedTerras.map(t => t.id));
  if (item.terra_id && terraIds.has(item.terra_id)) return true;
  if (kind === 'trilha') {
    const pts = Array.isArray(item.pontos) ? item.pontos : [];
    return pts.some(pt => scopedTerras.some(t => pointInPolygon([Number(pt.lat), Number(pt.lng)], t.coordenadas)));
  }
  const lat = Number(item.latitude), lng = Number(item.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return scopedTerras.some(t => pointInPolygon([lat, lng], t.coordenadas));
}

// Registro de campo ainda não aprovado (ou rejeitado) só existe para quem o registrou e para quem modera aquele território.
function campoVisivel(roleInfo, scopedTerras, kind, item, myId) {
  return (item.status || 'aprovado') === 'aprovado' || (!!myId && item.authorId === myId) || canAccessCampoItem(roleInfo, scopedTerras, kind, item);
}

const CAMPO_LISTAS = { ponto: 'pontos', trilha: 'trilhas', vegetacao: 'vegetacao' };

// A publicação de um registro de campo segue o registro: só é pública enquanto ele existir e estiver aprovado.
export function guardiaoPostLiberado(state, post) {
  if (!post?.guardiaoOrigin) return true;
  const item = (state?.guardiao?.[CAMPO_LISTAS[post.guardiaoCard?.kind]] || []).find(x => x.id === post.guardiaoCard.id);
  return !!item && (item.status || 'aprovado') === 'aprovado';
}

// Excluir o registro leva a publicação e esvazia as partilhas dela (a nota de quem partilhou fica). Devolve os arquivos sem uso.
function retirarCampoDoFeed(state, kind, item) {
  retirarAvisoGeral(state, kind, item.id);
  const saem = (state.posts || []).filter(p => p.guardiaoOrigin && p.guardiaoCard?.kind === kind && p.guardiaoCard.id === item.id);
  if (saem.length) {
    const ids = new Set(saem.map(p => p.id));
    state.posts = state.posts.filter(p => !ids.has(p.id));
    for (const p of state.posts) if (p.repostOf && ids.has(p.repostOf.id)) p.repostOf = { id: p.repostOf.id, author: 'Publicação removida', authorKey: '', createdAt: p.repostOf.createdAt, text: '', removed: true };
  }
  return [...new Set([...(item.imageIds || []), item.audioId, ...saem.flatMap(p => [...orphanMediaIds(p, state.posts), ...commentMediaIds(p.comments)])].filter(Boolean))];
}

function resolveDenunciaRouting(g, lat, lng) {
  const matched = (g.terras || []).filter(t => territorioAprovado(t) && pointInPolygon([lat, lng], t.coordenadas));
  if (matched.length === 0) {
    return {
      roteamentoStatus: 'pendente_admin',
      roteamentoMotivo: 'Coordenadas fora de área territorial cadastrada.',
      terraId: '',
      terraNome: '',
      povoId: '',
      povoNome: '',
      conflitoTerritorios: [],
      notificarIds: []
    };
  }
  if (matched.length > 1) {
    return {
      roteamentoStatus: 'sobreposicao',
      roteamentoMotivo: `Sobreposição territorial detectada (${matched.map(t => t.nome).join(' × ')}). Aguardando encaminhamento administrativo.`,
      terraId: '',
      terraNome: '',
      povoId: '',
      povoNome: '',
      conflitoTerritorios: matched.map(t => ({ id: t.id, nome: t.nome, povo: t.povo || '', povo_id: t.povo_id || '' })),
      notificarIds: []
    };
  }
  const terra = matched[0];
  const povoId = terra.povo_id || '';
  const gestoresAtivos = (g.gestores || []).filter(m =>
    m.status === 'ativo' &&
    m.povoId === povoId &&
    (!Array.isArray(m.territoriosIds) || m.territoriosIds.length === 0 || m.territoriosIds.includes(terra.id))
  );
  const temLideranca = gestoresAtivos.some(m => m.funcao === 'lideranca');
  if (!povoId || !temLideranca) {
    return {
      roteamentoStatus: 'sem_lideranca',
      roteamentoMotivo: `Território identificado (${terra.nome}), porém sem liderança ativa cadastrada para encaminhamento automático.`,
      terraId: terra.id,
      terraNome: terra.nome,
      povoId,
      povoNome: terra.povo || '',
      conflitoTerritorios: [],
      notificarIds: []
    };
  }
  return {
    roteamentoStatus: 'encaminhada_povo',
    roteamentoMotivo: `Encaminhada automaticamente para ${terra.povo || povoId} (${terra.nome}).`,
    terraId: terra.id,
    terraNome: terra.nome,
    povoId,
    povoNome: terra.povo || '',
    conflitoTerritorios: [],
    notificarIds: gestoresAtivos.map(m => m.userId)
  };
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
      gestores: [],
      audit: []
    };
  } else {
    state.guardiao.denuncias ||= [];
    state.guardiao.terras ||= [];
    state.guardiao.povos ||= [];
    state.guardiao.pontos ||= [];
    state.guardiao.trilhas ||= [];
    state.guardiao.vegetacao ||= [];
    state.guardiao.gestores ||= [];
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

function appendAudit(state, actor, action, target, reason = '', now = Date.now(), meta = {}) {
  const g = ensureGuardiaoState(state);
  const entry = {
    id: randomUUID(),
    at: now,
    by: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    target: String(target || '').slice(0, 140),
    reason: String(reason || '').slice(0, 300),
    povoId: meta.povoId || '',
    povoNome: meta.povoNome || '',
    terraId: meta.terraId || '',
    terraNome: meta.terraNome || '',
    denunciaId: meta.denunciaId || '',
    estadoAnterior: meta.estadoAnterior ? String(meta.estadoAnterior).slice(0, 240) : '',
    estadoPosterior: meta.estadoPosterior ? String(meta.estadoPosterior).slice(0, 240) : ''
  };
  g.audit.push(entry);
  if (g.audit.length > GUARDIAO_LIMITES.audit) auditTrimPreservandoVerificadas(g);
  state.adminLog ||= [];
  state.adminLog.push({ ...entry, action: `Guardião: ${action}`, scope: 'guardiao' });
  capAdminLog(state);
}

function pushGuardiaoNotice(state, userId, title, body, href = '/guardiao/', now = Date.now()) {
  if (!userId) return;
  state.guardiaoNotices ||= [];
  state.guardiaoNotices.push({ id: randomUUID(), userId, title, body, href, createdAt: now });
  if (state.guardiaoNotices.length > 400) state.guardiaoNotices = state.guardiaoNotices.slice(-400);
}

function pushGuardiaoGlobalNotice(state, { dedupeKey = '', kind = 'guardiao', itemId = '', title = 'Guardião da Floresta', body = '', href = '/guardiao/', excludeUserId = '', authorId = '', now = Date.now() }) {
  state.guardiaoGlobalNotices ||= [];
  if (dedupeKey && state.guardiaoGlobalNotices.some(n => n.dedupeKey === dedupeKey)) return null;
  const notice = {
    id: randomUUID(),
    dedupeKey,
    kind,
    itemId,
    title: String(title || 'Guardião da Floresta').slice(0, 120),
    body: String(body || '').slice(0, 240),
    href: href || '/guardiao/',
    excludeUserId: excludeUserId || '',
    authorId: authorId || excludeUserId || '',
    createdAt: now
  };
  state.guardiaoGlobalNotices.push(notice);
  if (state.guardiaoGlobalNotices.length > 40) state.guardiaoGlobalNotices = state.guardiaoGlobalNotices.slice(-40);
  return {
    notice,
    broadcastPush: {
      title: notice.title,
      body: notice.body,
      url: notice.href,
      tag: dedupeKey || `guardiao-global-${notice.id}`,
      excludeUserId: notice.excludeUserId
    }
  };
}

function retirarAvisoGeral(state, kind, itemId) {
  state.guardiaoGlobalNotices = (state.guardiaoGlobalNotices || []).filter(n => n.kind !== kind || n.itemId !== itemId);
}

// O aviso de uma ocorrência é só para a curadoria dela e nunca leva dados do registro.
const AVISO_OCORRENCIA = { title: 'Nova ocorrência registrada no Guardião', body: '', href: '/guardiao/' };
const ocorrenciaLiberada = d => d?.status === 'aprovado' || d?.status === 'verificado';

function avisarOcorrencia(state, d, excludeUserId, env, now) {
  const aviso = pushGuardiaoGlobalNotice(state, { ...AVISO_OCORRENCIA, dedupeKey: `denuncia:${d.id}`, kind: 'denuncia', itemId: d.id, excludeUserId, authorId: d.authorId || '', now });
  if (!aviso) return null;
  const to = (state.accounts || []).filter(a => a.id !== excludeUserId && canAccessDenuncia(getGuardiaoRole(state, a, env), d)).map(a => a.id);
  return { ...aviso.broadcastPush, tag: `guardiao-global-${aviso.notice.id}`, to };
}

// Confere na leitura: vale também para avisos já gravados e para registros retirados por outra via.
function avisoGeralVisivel(state, n, userId, env) {
  if (n.kind === 'denuncia') {
    const d = (state.guardiao?.denuncias || []).find(x => x.id === n.itemId);
    return ocorrenciaLiberada(d) && canAccessDenuncia(getGuardiaoRole(state, (state.accounts || []).find(a => a.id === userId), env), d);
  }
  if (!CAMPO_LISTAS[n.kind]) return true;
  const item = (state.guardiao?.[CAMPO_LISTAS[n.kind]] || []).find(x => x.id === n.itemId);
  return !!item && (item.status || 'aprovado') === 'aprovado';
}

function findGuardiaoPost(state, kind, itemId) {
  return (state.posts || []).find(p => p.guardiaoCard?.kind === kind && (p.guardiaoCard?.id === itemId || p.guardiaoCard?.itemId === itemId)) || null;
}

function publishGuardiaoDenunciaToFeed(state, d, now = Date.now()) {
  if (!Array.isArray(state.posts) || !d?.id) return null;
  const existing = findGuardiaoPost(state, 'denuncia', d.id);
  if (existing) {
    if (d.status === 'verificado' && existing.guardiaoCard) {
      existing.guardiaoCard.status = 'verificado';
      existing.guardiaoCard.categoriaLabel = 'Denúncia verificada · Guardião';
    }
    return existing;
  }
  const meta = DENUNCIA_TIPOS[d.tipo] || { label: d.tipo || 'Alerta', emoji: '⚠️' };
  const localLabel = d.terraNome || d.comunidade || `${Number(d.latitude).toFixed(2)}°, ${Number(d.longitude).toFixed(2)}°`;
  const acc = !d.anonimo && d.authorId ? (state.accounts || []).find(a => a.id === d.authorId) : null;
  const authorId = !d.anonimo && acc ? acc.id : '';
  const author = !d.anonimo && acc ? (acc.name || d.autor_nome || 'Guardião da Floresta') : 'Guardião da Floresta';
  const post = {
    id: randomUUID(),
    authorId,
    author,
    text: `${meta.emoji} Alerta aprovado no Guardião da Floresta: ${meta.label} · Local: ${localLabel}${d.descricao ? `\n${String(d.descricao).slice(0, 260)}` : ''}`,
    location: d.terraNome ? `Guardião da Floresta · ${d.terraNome}` : `Guardião da Floresta · ${localLabel}`,
    locationOnly: true,
    guardiaoOrigin: true,
    guardiaoAnonymous: !!d.anonimo,
    guardiaoCard: {
      kind: 'denuncia',
      id: d.id,
      itemId: d.id,
      tipo: d.tipo,
      nome: `${meta.label}${d.terraNome ? ` · ${d.terraNome}` : d.comunidade ? ` · ${d.comunidade}` : ''}`,
      categoriaEmoji: meta.emoji,
      categoriaLabel: d.status === 'verificado' ? 'Denúncia verificada · Guardião' : 'Alerta aprovado · Guardião',
      local: localLabel,
      lat: d.latitude,
      lng: d.longitude,
      status: d.status,
      guardiaoUrl: `/guardiao/#denuncia=${d.id}`
    },
    audience: 'public',
    media: Array.isArray(d.imageIds) && d.imageIds[0] ? { id: d.imageIds[0], kind: 'image', type: 'image/jpeg' } : null,
    audio: d.audioId ? { id: d.audioId, kind: 'audio', type: 'audio/webm', name: `Áudio · ${meta.label}` } : null,
    reactions: {},
    comments: [],
    createdAt: now
  };
  state.posts.unshift(post);
  d.sharedToFeed = true;
  return post;
}

function publishGuardiaoCampoToFeed(state, g, kind, item, now = Date.now()) {
  if (!Array.isArray(state.posts) || !item?.id) return null;
  const existing = findGuardiaoPost(state, kind, item.id);
  if (existing) { item.sharedToFeed = true; return existing; }
  const acc = item.authorId ? (state.accounts || []).find(a => a.id === item.authorId) : null;
  const authorId = acc?.id || item.authorId || '';
  const author = acc?.name || item.autor_nome || 'Membro';
  const imageIds = Array.isArray(item.imageIds) ? item.imageIds : [];
  let post = null;
  if (kind === 'ponto') {
    const catMeta = PONTO_CATEGORIAS[item.categoria] || { emoji: '📍', label: item.categoria || 'Ponto' };
    const terraNome = g.terras.find(t => t.id === item.terra_id)?.nome || '';
    const localLabel = terraNome || `${Number(item.latitude).toFixed(3)}°, ${Number(item.longitude).toFixed(3)}°`;
    post = {
      id: randomUUID(),
      authorId,
      author,
      text: `${catMeta.emoji} Marcou um ponto no Guardião da Floresta: "${item.nome}" (${catMeta.label}) · Local: ${localLabel}${item.descricao ? `\n${String(item.descricao).slice(0, 220)}` : ''}`,
      location: terraNome ? `Guardião da Floresta · ${terraNome}` : `Guardião da Floresta · ${localLabel}`,
      locationOnly: true,
      guardiaoOrigin: true,
      guardiaoCard: {
        kind: 'ponto',
        id: item.id,
        itemId: item.id,
        nome: item.nome,
        categoriaEmoji: catMeta.emoji,
        categoriaLabel: catMeta.label,
        local: localLabel,
        lat: item.latitude,
        lng: item.longitude,
        guardiaoUrl: `/guardiao/#ponto=${item.id}`
      },
      audience: 'public',
      media: imageIds[0] ? { id: imageIds[0], kind: 'image', type: 'image/jpeg' } : null,
      audio: item.audioId ? { id: item.audioId, kind: 'audio', type: 'audio/webm', name: `Áudio · ${item.nome}` } : null,
      reactions: {},
      comments: [],
      createdAt: now
    };
  } else if (kind === 'trilha') {
    const mods = Array.isArray(item.modalidades) && item.modalidades.length ? item.modalidades : [item.modalidade || 'pe'];
    const modEmojis = mods.map(k => TRILHA_MODALIDADES[k]?.emoji || '🚶').join('');
    const modLabels = mods.map(k => TRILHA_MODALIDADES[k]?.label || 'A pé').join(' · ');
    const dif = TRILHA_DIFICULDADES[item.dificuldade] || TRILHA_DIFICULDADES.moderada;
    const distancia_m = Number(item.distancia_m || 0);
    const distTxt = distancia_m >= 1000 ? `${(distancia_m / 1000).toFixed(2)} km` : `${distancia_m} m`;
    const terraNome = g.terras.find(t => t.id === item.terra_id)?.nome || '';
    const startP = item.pontos?.[0] || { lat: 0, lng: 0 };
    const endP = item.pontos?.[item.pontos.length - 1] || startP;
    const localLabel = terraNome || `${Number(startP.lat).toFixed(3)}°, ${Number(startP.lng).toFixed(3)}°`;
    post = {
      id: randomUUID(),
      authorId,
      author,
      text: `${modEmojis} Registrou uma trilha GPS no Guardião da Floresta: "${item.nome}" · ${modLabels} · Dificuldade: ${dif.label} · ${distTxt} · Local: ${localLabel}${item.descricao ? `\n${String(item.descricao).slice(0, 220)}` : ''}`,
      location: terraNome ? `Guardião da Floresta · ${terraNome}` : `Guardião da Floresta · ${localLabel}`,
      locationOnly: true,
      guardiaoOrigin: true,
      guardiaoCard: {
        kind: 'trilha',
        id: item.id,
        itemId: item.id,
        nome: item.nome,
        modalidade: item.modalidade || mods[0],
        modalidades: mods,
        modalidadeEmoji: modEmojis,
        modalidadeLabel: modLabels,
        dificuldadeLabel: dif.label,
        dificuldadeColor: dif.color,
        distancia_m,
        duracao_s: Number(item.duracao_s || 0),
        local: localLabel,
        startLat: startP.lat,
        startLng: startP.lng,
        endLat: endP.lat,
        endLng: endP.lng,
        guardiaoUrl: `/guardiao/#trilha=${item.id}`
      },
      audience: 'public',
      media: imageIds[0] ? { id: imageIds[0], kind: 'image', type: 'image/jpeg' } : null,
      reactions: {},
      comments: [],
      createdAt: now
    };
  } else if (kind === 'vegetacao') {
    const vEmoji = item.tipo === 'arvore' ? '🌳' : '🌿';
    const vLabel = item.tipo === 'arvore' ? 'Árvore' : 'Vegetação / Planta';
    const localLabel = `${Number(item.latitude).toFixed(3)}°, ${Number(item.longitude).toFixed(3)}°`;
    post = {
      id: randomUUID(),
      authorId,
      author,
      text: `${vEmoji} Registrou em Vegetação & Árvores no Guardião: "${item.nome}"${item.especie ? ` (${item.especie})` : ''} · Local: ${localLabel}${item.descricao ? `\n${String(item.descricao).slice(0, 220)}` : ''}`,
      location: `Guardião da Floresta · ${localLabel}`,
      locationOnly: true,
      guardiaoOrigin: true,
      guardiaoCard: {
        kind: 'vegetacao',
        id: item.id,
        itemId: item.id,
        tipo: item.tipo,
        nome: item.nome,
        especie: item.especie || '',
        categoriaEmoji: vEmoji,
        categoriaLabel: item.especie ? `${vLabel} · ${item.especie}` : vLabel,
        local: localLabel,
        lat: item.latitude,
        lng: item.longitude,
        guardiaoUrl: `/guardiao/#vegetacao=${item.id}`
      },
      audience: 'public',
      media: imageIds[0] ? { id: imageIds[0], kind: 'image', type: 'image/jpeg' } : null,
      audio: item.audioId ? { id: item.audioId, kind: 'audio', type: 'audio/webm', name: `Áudio · ${item.nome}` } : null,
      reactions: {},
      comments: [],
      createdAt: now
    };
  }
  if (!post) return null;
  state.posts.unshift(post);
  item.sharedToFeed = true;
  return post;
}

export function guardiaoMaracaItems(state, userId, now = Date.now(), env = process.env) {
  const personal = (state.guardiaoNotices || [])
    .filter(n => n.userId === userId)
    .slice(-25)
    .reverse()
    .map(n => ({
      id: 'guardiao:' + n.id,
      kind: 'guardiao',
      title: n.title,
      body: n.body,
      text: n.title ? `${n.title} — ${n.body}` : n.body,
      preview: n.body || '',
      href: n.href || '/guardiao/',
      createdAt: n.createdAt
    }));
  const cutoff = now - 14 * 864e5;
  const global = (state.guardiaoGlobalNotices || [])
    .filter(n => n && (!n.excludeUserId || n.excludeUserId !== userId) && (n.createdAt || 0) >= cutoff && avisoGeralVisivel(state, n, userId, env))
    .slice(-20)
    .reverse()
    .map(n => n.kind === 'denuncia' ? { ...n, ...AVISO_OCORRENCIA } : n)
    .map(n => ({
      id: 'guardiao-global:' + n.id,
      kind: 'guardiao',
      title: n.title,
      body: n.body,
      text: [n.title, n.body].filter(Boolean).join(' — '),
      preview: n.body || '',
      href: n.href || '/guardiao/',
      createdAt: n.createdAt
    }));
  return [...personal, ...global];
}

// Remove metadados que carregam localização (EXIF/GPS/XMP/IPTC) dos bytes da imagem no SERVIDOR.
// Não depende de o navegador recomprimir a foto.
const JPEG_DROP_MARKERS = new Set([0xe1, 0xec, 0xed, 0xfe]);

export function stripImageMetadata(bytes, type = '') {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf.length >= 8 && buf.subarray(0, 4).toString('hex') === '89504e47';
  const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  if (type === 'image/jpeg' || isJpeg) return stripJpegMetadata(buf);
  if (type === 'image/png' || isPng) return stripPngMetadata(buf);
  if (type === 'image/webp' || isWebp) return stripWebpMetadata(buf);
  metaFail();
}

function metaFail() {
  fail(400, 'Imagem inválida ou corrompida — não foi possível limpar os metadados de localização.');
}

function stripJpegMetadata(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) metaFail();
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) metaFail();
    let j = i + 1;
    while (j < buf.length && buf[j] === 0xff) j++;
    const marker = buf[j];
    if (marker === undefined) metaFail();
    if (marker === 0xd9) { out.push(buf.subarray(i)); return Buffer.concat(out); }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(buf.subarray(i, j + 1)); i = j + 1; continue; }
    if (j + 2 >= buf.length) metaFail();
    const len = buf.readUInt16BE(j + 1);
    const end = j + 1 + len;
    if (len < 2 || end > buf.length) metaFail();
    if (!JPEG_DROP_MARKERS.has(marker)) out.push(buf.subarray(i, end));
    if (marker === 0xda) { out.push(buf.subarray(end)); return Buffer.concat(out); }
    i = end;
  }
  metaFail();
}

function stripPngMetadata(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) metaFail();
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf']);
  const out = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.subarray(i + 4, i + 8).toString('latin1');
    const end = i + 12 + len;
    if (end > buf.length) metaFail();
    if (!drop.has(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

function stripWebpMetadata(buf) {
  if (buf.length < 12) metaFail();
  const chunks = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const fourcc = buf.subarray(i, i + 4).toString('latin1');
    const size = buf.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    if (end > buf.length) metaFail();
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ' && fourcc !== 'exif' && fourcc !== 'xmp ') {
      const chunk = Buffer.from(buf.subarray(i, end));
      if (fourcc === 'VP8X' && size >= 1) chunk[8] &= ~(0x08 | 0x04);
      chunks.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

export async function guardiaoPrepareUpload(body, { mediaInput, saveMedia }) {
  const rawList = Array.isArray(body.images) ? body.images.slice(0, 6) : (body.media ? [body.media] : []);
  const ids = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || !item.data) continue;
    const up = mediaInput(item);
    if (!up || up.kind !== 'image' || !['image/jpeg', 'image/png', 'image/webp'].includes(up.type)) {
      fail(400, 'Envie imagens válidas (JPG, PNG ou WebP).');
    }
    if (up.bytes.length > 6 * 1024 * 1024) fail(413, 'Cada imagem deve ter no máximo 6 MB.');
    const sanitized = stripImageMetadata(up.bytes, up.type);
    await saveMedia(up.id, sanitized, up.type);
    ids.push(up.id);
  }
  let audioId = '';
  if (body.audio && typeof body.audio === 'object' && body.audio.data) {
    const up = mediaInput(body.audio);
    if (!up || up.kind !== 'audio') fail(400, 'Envie um áudio válido (WebM, OGG, MP4, MP3 ou WAV).');
    if (up.bytes.length > 6 * 1024 * 1024) fail(413, 'O áudio deve ter no máximo 6 MB.');
    await saveMedia(up.id, up.bytes, up.type);
    audioId = up.id;
  }
  return { ids, audioId };
}

export function guardiaoMedia(state, account, id) {
  const g = state.guardiao;
  if (!g || !id) return null;
  const roleInfo = getGuardiaoRole(state, account);
  for (const d of g.denuncias || []) {
    if ((d.imageIds || []).includes(id) || (d.audioId && d.audioId === id)) {
      if (d.status === 'aprovado' || d.status === 'verificado' || canAccessDenuncia(roleInfo, d) || (account && d.authorId === account.id)) {
        return d.audioId === id
          ? { kind: 'audio', name: 'guardiao-denuncia-audio' }
          : { kind: 'image', name: 'guardiao-denuncia' };
      }
      return null;
    }
  }
  const servir = (kind, item, tipo, name) => (campoVisivel(roleInfo, scopedTerrasFor(g, roleInfo), kind, item, account?.id) ? { kind: tipo, name } : null);
  for (const p of g.pontos || []) {
    if ((p.imageIds || []).includes(id)) return servir('ponto', p, 'image', 'guardiao-ponto');
    if (p.audioId && p.audioId === id) return servir('ponto', p, 'audio', 'guardiao-ponto-audio');
  }
  for (const tr of g.trilhas || []) {
    if ((tr.imageIds || []).includes(id)) return servir('trilha', tr, 'image', 'guardiao-trilha');
  }
  for (const v of g.vegetacao || []) {
    if ((v.imageIds || []).includes(id)) return servir('vegetacao', v, 'image', 'guardiao-vegetacao');
    if (v.audioId === id) return servir('vegetacao', v, 'audio', 'guardiao-vegetacao-audio');
  }
  return null;
}

const imgUrls = ids => (Array.isArray(ids) ? ids.filter(Boolean).map(id => `/api/media?id=${id}`) : []);

const truncarCampo = (v, max) => {
  const s = String(v || '');
  return s.length > max ? { texto: `${s.slice(0, max)}…`, truncado: true } : { texto: s, truncado: false };
};

// UTAC 058: projeção do histórico servido ao cliente.
function historicoServido(d, full) {
  const itens = Array.isArray(d.historico) ? (full ? d.historico : d.historico.slice(-10)) : [];
  return itens.map(({ byId, ...h }) => (d.anonimo && h.acao === 'registro' ? { ...h, byName: 'Relato anônimo' } : h));
}

// Quem gere o território vê a ficha inteira; o mapa de todos leva só os campos públicos.
function projectTerra(t, roleInfo) {
  if (roleInfo.isGeneralAdmin || (roleInfo.isActive && roleInfo.gestor?.povoId && t.povo_id === roleInfo.gestor.povoId)) return t;
  const { historico, responsavelId, responsavelNome, aprovadoPorId, aprovadoPorNome, aprovacao_nota, ...publica } = t;
  return publica;
}

function projectDenuncia(d, includePrivate = false, full = false, accountsById = null) {
  const desc = full ? { texto: d.descricao || '', truncado: false } : truncarCampo(d.descricao, 1200);
  const cosm = full ? { texto: d.cosmovisao || '', truncado: false } : truncarCampo(d.cosmovisao || '', 600);
  const acc = !d.anonimo && accountsById && d.authorId ? accountsById.get(d.authorId) : null;
  const autor_avatar = !d.anonimo && acc
    ? (acc.avatarUrl || (acc.avatarId ? `/api/media?id=${acc.avatarId}` : ''))
    : '';
  const autor_key = !d.anonimo && acc ? `id:${acc.id}` : '';
  return {
    id: d.id,
    tipo: d.tipo,
    tipoLabel: DENUNCIA_TIPOS[d.tipo]?.label || d.tipo,
    tipoEmoji: DENUNCIA_TIPOS[d.tipo]?.emoji || '⚠',
    classificacao: d.classificacao || d.tipo,
    descricao: desc.texto,
    descricaoTruncada: desc.truncado,
    cosmovisao: cosm.texto,
    cosmovisaoTruncada: cosm.truncado,
    comunidade: d.comunidade || '',
    data_ocorrencia: d.data_ocorrencia,
    latitude: d.latitude,
    longitude: d.longitude,
    imagens: imgUrls(d.imageIds),
    audio: d.audioId ? `/api/media?id=${d.audioId}` : '',
    anonimo: !!d.anonimo,
    autor_nome: d.anonimo ? '' : (acc?.name || d.autor_nome || ''),
    autor_avatar,
    autor_key,
    status: d.status,
    moderacaoNota: d.moderacaoNota || '',
    terraId: d.terraId || '',
    terraNome: d.terraNome || '',
    povoId: d.povoId || '',
    povoNome: d.povoNome || '',
    roteamentoStatus: d.roteamentoStatus || '',
    roteamentoMotivo: d.roteamentoMotivo || '',
    conflitoTerritorios: d.conflitoTerritorios || [],
    historico: historicoServido(d, full),
    historicoTotal: Array.isArray(d.historico) ? d.historico.length : 0,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt || d.createdAt,
    ...(includePrivate ? { own: true } : {})
  };
}

export function guardiaoView(state, account, env = process.env, opts = {}) {
  const g = ensureGuardiaoState(state);
  const roleInfo = getGuardiaoRole(state, account, env);
  const admin = roleInfo.isGeneralAdmin || (roleInfo.isActive && (roleInfo.role === 'lideranca' || roleInfo.role === 'moderador'));
  const terrasDeCampo = scopedTerrasFor(g, roleInfo);
  const myId = account?.id || '';
  const V = GUARDIAO_LIMITES.view;

  const accountsByIdTop = new Map((state.accounts || []).map(a => [a.id, a]));
  const publicDenunciasFull = g.denuncias
    .filter(d => d.status === 'aprovado' || d.status === 'verificado')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(d => projectDenuncia(d, !!myId && d.authorId === myId, false, accountsByIdTop));

  const myPendingFull = myId
    ? g.denuncias
      .filter(d => d.authorId === myId && d.status !== 'aprovado' && d.status !== 'verificado')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(d => projectDenuncia(d, true))
    : [];

  const allDenunciasFull = admin
    ? g.denuncias
      .filter(d => canAccessDenuncia(roleInfo, d))
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(d => projectDenuncia(d, d.authorId === myId))
    : null;

  const allDenunciasStatusCounts = allDenunciasFull
    ? allDenunciasFull.reduce((acc, d) => {
      acc.todas = (acc.todas || 0) + 1;
      acc[d.status] = (acc[d.status] || 0) + 1;
      return acc;
    }, { todas: 0 })
    : null;
  const reqStatus = typeof opts?.get === 'function' ? opts.get('todasDenunciasStatus') : opts?.todasDenunciasStatus;
  const allDenunciasFiltered = allDenunciasFull
    ? (reqStatus && reqStatus !== 'todas' && reqStatus !== 'todos'
      ? allDenunciasFull.filter(d => d.status === reqStatus)
      : allDenunciasFull)
    : null;

  // UTAC 038 (R6): denúncias também paginadas — 2.000 denúncias nunca viajam de uma vez numa resposta.
  const denunciasPage = paginar(publicDenunciasFull, opts, 'denuncias', V.denunciasPorPagina, V.denunciasPorPaginaMax);
  const myPendingPage = paginar(myPendingFull, opts, 'pendentes', V.minhasPendentesPorPagina, V.minhasPendentesPorPaginaMax);
  const allDenunciasPage = allDenunciasFiltered
    ? paginar(allDenunciasFiltered, opts, 'todasDenuncias', V.todasDenunciasPorPagina, V.todasDenunciasPorPaginaMax)
    : null;
  const publicDenuncias = denunciasPage.itens;
  const myPending = myPendingPage.itens;
  const allDenuncias = allDenunciasPage ? allDenunciasPage.itens : null;

  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const authorMeta = (authorId, fallbackName = '') => {
    const acc = authorId ? accountsById.get(authorId) : null;
    const avatar = acc?.avatarUrl || (acc?.avatarId ? `/api/media?id=${acc.avatarId}` : (acc?.avatar || ''));
    return {
      autor_nome: acc?.name || fallbackName || 'Membro',
      autor_avatar: avatar,
      autor_key: acc ? `id:${acc.id}` : '',
      autor_username: acc?.username || ''
    };
  };

  // UTAC 038 (R6): listas paginadas — a view não devolve TODAS as trilhas/pontos/vegetação de uma vez.
  const pontosVisiveis = g.pontos.filter(p => campoVisivel(roleInfo, terrasDeCampo, 'ponto', p, myId));
  const pontosPage = paginar(
    pontosVisiveis.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    opts, 'pontos', V.pontosPorPagina, V.pontosPorPaginaMax
  );
  const pontos = pontosPage.itens.map(p => {
    const cmts = Array.isArray(p.comentarios) ? p.comentarios : [];
    const modera = canAccessCampoItem(roleInfo, terrasDeCampo, 'ponto', p);
    return {
      id: p.id,
      nome: p.nome,
      categoria: p.categoria,
      categoriaLabel: PONTO_CATEGORIAS[p.categoria]?.label || p.categoria,
      categoriaEmoji: PONTO_CATEGORIAS[p.categoria]?.emoji || '•',
      descricao: p.descricao || '',
      status: p.status || 'aprovado',
      latitude: roundSafeCoord(p.latitude),
      longitude: roundSafeCoord(p.longitude),
      precisao_m: p.precisao_m ?? null,
      altitude_m: p.altitude_m ?? null,
      imagens: imgUrls(p.imageIds),
      audio: p.audioId ? `/api/media?id=${p.audioId}` : '',
      povo_id: p.povo_id || '',
      terra_id: p.terra_id || '',
      ...authorMeta(p.authorId, p.autor_nome),
      comentariosTotal: cmts.length,
      comentarios: cmts.slice(-15).map(c => ({
        id: c.id,
        ...authorMeta(c.authorId, c.autor_nome),
        texto: c.texto,
        createdAt: c.createdAt,
        canDelete: modera || (!!myId && c.authorId === myId)
      })),
      canDelete: modera || (!!myId && p.authorId === myId),
      createdAt: p.createdAt
    };
  });

  const trilhasVisiveis = g.trilhas.filter(tr => campoVisivel(roleInfo, terrasDeCampo, 'trilha', tr, myId));
  const trilhasPage = paginar(
    trilhasVisiveis.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    opts, 'trilhas', V.trilhasPorPagina, V.trilhasPorPaginaMax
  );
  const trilhas = trilhasPage.itens.map(tr => {
    const geo = decimarPontos(tr.pontos, V.trilhaPontosResumo);
    const difKey = TRILHA_DIFICULDADES[tr.dificuldade] ? tr.dificuldade : 'moderada';
    const modKey = TRILHA_MODALIDADES[tr.modalidade] ? tr.modalidade : 'pe';
    const rawMods = Array.isArray(tr.modalidades) && tr.modalidades.length
      ? tr.modalidades.filter(k => TRILHA_MODALIDADES[k])
      : [modKey];
    const mods = rawMods.length ? [...new Set(rawMods)] : [modKey];
    const cmts = Array.isArray(tr.comentarios) ? tr.comentarios : [];
    const modera = canAccessCampoItem(roleInfo, terrasDeCampo, 'trilha', tr);
    return {
      id: tr.id,
      nome: tr.nome,
      descricao: tr.descricao || '',
      status: tr.status || 'aprovado',
      dificuldade: difKey,
      dificuldadeLabel: TRILHA_DIFICULDADES[difKey].label,
      dificuldadeColor: TRILHA_DIFICULDADES[difKey].color,
      modalidade: mods[0],
      modalidades: mods,
      modalidadeLabel: mods.map(k => TRILHA_MODALIDADES[k].label).join(' · '),
      modalidadeEmoji: mods.map(k => TRILHA_MODALIDADES[k].emoji).join(''),
      pontos: geo.pontos.map(pt => ({ ...pt, lat: roundTrailCoord(pt.lat), lng: roundTrailCoord(pt.lng) })),
      pontosTotal: Array.isArray(tr.pontos) ? tr.pontos.length : 0,
      pontosResumo: geo.resumido,
      distancia_m: tr.distancia_m || 0,
      duracao_s: tr.duracao_s || 0,
      imagens: imgUrls(tr.imageIds),
      povo_id: tr.povo_id || '',
      terra_id: tr.terra_id || '',
      ...authorMeta(tr.authorId, tr.autor_nome),
      comentariosTotal: cmts.length,
      comentarios: cmts.slice(-15).map(c => ({
        id: c.id,
        ...authorMeta(c.authorId, c.autor_nome),
        texto: c.texto,
        createdAt: c.createdAt,
        canDelete: modera || (!!myId && c.authorId === myId)
      })),
      canDelete: modera || (!!myId && tr.authorId === myId),
      createdAt: tr.createdAt
    };
  });

  const vegVisiveis = g.vegetacao.filter(v => campoVisivel(roleInfo, terrasDeCampo, 'vegetacao', v, myId));
  const vegetacaoPage = paginar(
    vegVisiveis.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    opts, 'vegetacao', V.vegetacaoPorPagina, V.vegetacaoPorPaginaMax
  );
  const vegetacao = vegetacaoPage.itens.map(v => {
    const todos = Array.isArray(v.comentarios) ? v.comentarios : [];
    const modera = canAccessCampoItem(roleInfo, terrasDeCampo, 'vegetacao', v);
    return {
      id: v.id,
      tipo: v.tipo,
      nome: v.nome,
      especie: v.especie || '',
      descricao: v.descricao || '',
      status: v.status || 'aprovado',
      latitude: roundSafeCoord(v.latitude),
      longitude: roundSafeCoord(v.longitude),
      imagens: imgUrls(v.imageIds),
      audio: v.audioId ? `/api/media?id=${v.audioId}` : '',
      ...authorMeta(v.authorId, v.autor_nome),
      canDelete: modera || (!!myId && v.authorId === myId),
      createdAt: v.createdAt,
      comentariosTotal: todos.length,
      comentarios: todos.slice(-V.comentariosPorVegetacao).map(c => ({
        id: c.id,
        ...authorMeta(c.authorId, c.autor_nome),
        texto: c.texto,
        createdAt: c.createdAt,
        canDelete: modera || (!!myId && c.authorId === myId)
      }))
    };
  });

  const pendingCount = g.denuncias.filter(d => d.status === 'pendente').length;
  const denunciasPorTipo = publicDenunciasFull.reduce((acc, d) => {
    const k = d.tipo || 'outro';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

  return {
    isAdmin: admin,
    guardiaoRole: {
      role: roleInfo.role,
      isGeneralAdmin: roleInfo.isGeneralAdmin,
      isActive: roleInfo.isActive,
      blocked: !!roleInfo.gestor && !roleInfo.isActive,
      status: roleInfo.gestor?.status || (roleInfo.isGeneralAdmin ? 'ativo' : null),
      povoId: roleInfo.gestor?.povoId || '',
      povoNome: roleInfo.gestor?.povoNome || '',
      territoriosIds: roleInfo.gestor?.territoriosIds || [],
      permissoes: roleInfo.isGeneralAdmin
        ? { aceitarDenuncia: true, rejeitarDenuncia: true, solicitarInfo: true, analisarDenuncia: true, encaminharDenuncia: true, demarcacaoPropria: true }
        : (roleInfo.gestor?.permissoes || null)
    },
    me: account ? {
      id: account.id,
      name: account.name,
      username: account.username || '',
      avatar: account.avatarUrl || (account.avatarId ? `/api/media?id=${account.avatarId}` : '')
    } : null,
    tipos: DENUNCIA_TIPOS,
    categorias: PONTO_CATEGORIAS,
    demarcacaoStatuses: DEMARCACAO_STATUSES,
    denuncias: publicDenuncias,
    myPending,
    ...(admin ? { allDenuncias, allDenunciasStatusCounts } : {}),
    terras: g.terras
      .filter(t => (!t.aprovacao_status || t.aprovacao_status === 'aprovada') || roleInfo.isGeneralAdmin || (roleInfo.isActive && roleInfo.gestor?.povoId && t.povo_id === roleInfo.gestor.povoId))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map(t => projectTerra(t, roleInfo)),
    povos: g.povos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    pontos,
    trilhas,
    vegetacao,
    paginacao: {
      denuncias: denunciasPage.info,
      myPending: myPendingPage.info,
      ...(allDenunciasPage ? { allDenuncias: allDenunciasPage.info } : {}),
      pontos: pontosPage.info,
      trilhas: trilhasPage.info,
      vegetacao: vegetacaoPage.info
    },
    stats: {
      denunciasPublicas: publicDenunciasFull.length,
      denunciasPorTipo,
      denunciasVerificadas: publicDenunciasFull.filter(d => d.status === 'verificado').length,
      denunciasPendentes: pendingCount,
      ...(allDenunciasFull ? { denunciasPendentesAcessiveis: allDenunciasFull.filter(d => ['pendente', 'em_analise', 'info_solicitada'].includes(d.status)).length } : {}),
      terrasTotal: g.terras.length,
      terrasDemarcadas: g.terras.filter(t => (t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada')) === 'demarcada').length,
      terrasHomologadas: g.terras.filter(t => t.status_demarcacao === 'homologada').length,
      terrasNaoDemarcadas: g.terras.filter(t => (t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada')) === 'nao_demarcada').length,
      povosTotal: g.povos.length,
      pontosTotal: pontosVisiveis.length,
      trilhasTotal: trilhasVisiveis.length,
      vegetacaoTotal: vegVisiveis.length
    }
  };
}

// UTAC 038 (R6): texto completo de uma denúncia (a view de lista trunca descrição/cosmovisão/histórico).
export function guardiaoDenunciaDetalhe(state, account, params) {
  const g = ensureGuardiaoState(state);
  const get = k => (params && typeof params.get === 'function' ? params.get(k) : (params ? params[k] : undefined));
  const id = String(get('id') || '');
  const d = g.denuncias.find(x => x.id === id);
  if (!d) fail(404, 'Denúncia não encontrada.');
  const roleInfo = getGuardiaoRole(state, account);
  const myId = account?.id || '';
  const isPublic = d.status === 'aprovado' || d.status === 'verificado';
  if (!isPublic && !(myId && d.authorId === myId) && !canAccessDenuncia(roleInfo, d)) {
    fail(403, 'Sem permissão para ver esta denúncia.');
  }
  return { denuncia: projectDenuncia(d, !!myId && d.authorId === myId, true) };
}

// UTAC 038 (R6): comentários de uma marcação de vegetação em páginas (a view traz só os últimos N).
export function guardiaoVegetacaoComentarios(state, account, params) {
  const g = ensureGuardiaoState(state);
  const get = k => (params && typeof params.get === 'function' ? params.get(k) : (params ? params[k] : undefined));
  const vid = String(get('vegetacaoId') || '');
  const veg = g.vegetacao.find(v => v.id === vid);
  if (!veg) fail(404, 'Marcação de vegetação não encontrada.');
  const roleInfo = getGuardiaoRole(state, account);
  const modera = canAccessCampoItem(roleInfo, scopedTerrasFor(g, roleInfo), 'vegetacao', veg);
  const myId = account?.id || '';
  if (!campoVisivel(roleInfo, scopedTerrasFor(g, roleInfo), 'vegetacao', veg, myId)) fail(404, 'Marcação de vegetação não encontrada.');
  const todos = Array.isArray(veg.comentarios) ? veg.comentarios : [];
  // Páginas contadas a partir do fim (a página 1 são os N comentários mais recentes, em ordem cronológica).
  const rawPag = Number.parseInt(String(get('comentariosPagina') ?? get('pagina') ?? ''), 10);
  const pagina = Number.isFinite(rawPag) && rawPag > 0 ? rawPag : 1;
  const rawPor = Number.parseInt(String(get('comentariosPorPagina') ?? ''), 10);
  const porPagina = Number.isFinite(rawPor) && rawPor > 0 ? Math.min(rawPor, 50) : 20;
  const end = Math.max(0, todos.length - (pagina - 1) * porPagina);
  const start = Math.max(0, end - porPagina);
  return {
    vegetacaoId: veg.id,
    total: todos.length,
    pagina,
    porPagina,
    hasMore: start > 0,
    comentarios: todos.slice(start, end).map(c => ({
      id: c.id,
      autor_nome: c.autor_nome || 'Membro',
      texto: c.texto,
      createdAt: c.createdAt,
      canDelete: modera || (!!myId && c.authorId === myId)
    }))
  };
}

export function guardiaoAdminView(state, viewer, env = process.env, opts = {}) {
  const roleInfo = getGuardiaoRole(state, viewer, env);
  if (!roleInfo.isGeneralAdmin && !(roleInfo.isActive && (roleInfo.role === 'lideranca' || roleInfo.role === 'moderador'))) {
    return null;
  }
  const base = guardiaoView(state, viewer, env, opts);
  const g = ensureGuardiaoState(state);
  const scopedGestores = roleInfo.isGeneralAdmin
    ? (g.gestores || [])
    : roleInfo.role === 'lideranca'
      ? (g.gestores || []).filter(m => m.povoId === roleInfo.gestor?.povoId && (m.funcao === 'moderador' || m.userId === viewer.id))
      : (g.gestores || []).filter(m => m.userId === viewer.id);
  const scopedTerras = roleInfo.isGeneralAdmin
    ? base.terras
    : base.terras.filter(t => t.povo_id === roleInfo.gestor?.povoId && (!roleInfo.gestor?.territoriosIds?.length || roleInfo.gestor.territoriosIds.includes(t.id)));
  const terrasDeCampo = scopedTerras.filter(territorioAprovado);
  const scopedPontos = roleInfo.isGeneralAdmin
    ? (base.pontos || [])
    : (base.pontos || []).filter(p => canAccessCampoItem(roleInfo, terrasDeCampo, 'ponto', p));
  const scopedTrilhas = roleInfo.isGeneralAdmin
    ? (base.trilhas || [])
    : (base.trilhas || []).filter(tr => canAccessCampoItem(roleInfo, terrasDeCampo, 'trilha', tr));
  const scopedVegetacao = roleInfo.isGeneralAdmin
    ? (base.vegetacao || [])
    : (base.vegetacao || []).filter(v => canAccessCampoItem(roleInfo, terrasDeCampo, 'vegetacao', v));
  const scopedPovos = roleInfo.isGeneralAdmin
    ? base.povos
    : base.povos.filter(p => p.id === roleInfo.gestor?.povoId);
  const scopedAudit = (g.audit || []).filter(a => {
    if (roleInfo.isGeneralAdmin) return true;
    if (a.povoId && roleInfo.gestor?.povoId && a.povoId !== roleInfo.gestor.povoId) return false;
    if (a.terraId && roleInfo.gestor?.territoriosIds?.length && !roleInfo.gestor.territoriosIds.includes(a.terraId)) return false;
    return a.povoId === roleInfo.gestor?.povoId || a.by === `id:${viewer.id}`;
  });
  const candidateAccounts = (roleInfo.isGeneralAdmin || roleInfo.role === 'lideranca')
    ? (state.accounts || []).map(a => ({
      id: a.id,
      name: a.name || '',
      username: a.username || '',
      ...(roleInfo.isGeneralAdmin ? { povo: a.povo || '' } : {})
    }))
    : [];
  return {
    roleInfo: base.guardiaoRole,
    canManageLiderancas: roleInfo.isGeneralAdmin,
    canManageModeradores: roleInfo.isGeneralAdmin || (roleInfo.role === 'lideranca' && roleInfo.isActive),
    canManageTerras: canDemarcateTerritorio(roleInfo),
    stats: {
      ...base.stats,
      denunciasPendentes: base.stats.denunciasPendentesAcessiveis ?? (base.allDenuncias || []).filter(d => ['pendente', 'em_analise', 'info_solicitada'].includes(d.status)).length
    },
    denuncias: base.allDenuncias || [],
    pontos: scopedPontos,
    trilhas: scopedTrilhas,
    vegetacao: scopedVegetacao,
    statusCounts: base.allDenunciasStatusCounts || null,
    terras: scopedTerras,
    terrasPendentes: scopedTerras.filter(t => t.aprovacao_status === 'pendente').length,
    allTerras: roleInfo.isGeneralAdmin ? base.terras : scopedTerras,
    povos: scopedPovos,
    allPovos: roleInfo.isGeneralAdmin ? base.povos : scopedPovos,
    gestores: scopedGestores.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    candidateAccounts,
    paginacao: base.paginacao,
    denunciasTotal: base.paginacao.allDenuncias.total,
    pontosCount: scopedPontos.length,
    trilhasCount: scopedTrilhas.length,
    vegetacaoCount: scopedVegetacao.length,
    audit: registrosParaLeitor(state, scopedAudit.slice(-120).reverse(), viewer, env)
  };
}

export function guardiaoAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre na sua conta para participar do Guardião da Floresta.');
  const g = ensureGuardiaoState(state);
  const admin = isGuardiaoAdmin(state, account, env);
  const roleInfo = getGuardiaoRole(state, account, env);
  const modera = (kind, item) => canAccessCampoItem(roleInfo, scopedTerrasFor(g, roleInfo), kind, item);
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
      const status = (isGeneralGuardiaoAdmin(state, account, env) && body.publishNow === true) ? 'aprovado' : 'pendente';
      const routing = resolveDenunciaRouting(g, lat, lng);

      const item = {
        id: randomUUID(),
        tipo,
        classificacao: tipo,
        descricao,
        cosmovisao,
        comunidade,
        data_ocorrencia: rawDate,
        latitude: roundSafeCoord(lat),
        longitude: roundSafeCoord(lng),
        imageIds,
        audioId: upload?.audioId || '',
        anonimo,
        autor_nome,
        authorId: account.id,
        status,
        moderacaoNota: '',
        terraId: routing.terraId,
        terraNome: routing.terraNome,
        povoId: routing.povoId,
        povoNome: routing.povoNome,
        roteamentoStatus: routing.roteamentoStatus,
        roteamentoMotivo: routing.roteamentoMotivo,
        conflitoTerritorios: routing.conflitoTerritorios,
        historico: [{
          at: now,
          byId: account.id,
          byName: anonimo ? 'Relato anônimo' : (autor_nome || account.name || 'Membro'),
          acao: 'registro',
          resumo: routing.roteamentoMotivo
        }],
        createdAt: now,
        updatedAt: now
      };
      enforceAccountCap(state, g.denuncias, account, GUARDIAO_LIMITES.denunciasPorConta, 'denúncias', now);
      const teto = denunciasAplicarTeto(state, g, now, 1);
      g.denuncias.push(item);
      appendAudit(state, account, 'Denúncia registrada', `${DENUNCIA_TIPOS[tipo].label}${routing.terraNome ? ` · ${routing.terraNome}` : ''}`, routing.roteamentoMotivo, now, {
        povoId: routing.povoId,
        povoNome: routing.povoNome,
        terraId: routing.terraId,
        terraNome: routing.terraNome,
        denunciaId: item.id,
        estadoPosterior: `${status} (${routing.roteamentoStatus})`
      });
      // Notifica administradores centrais e, se encaminhada automaticamente, lideranças/moderadores do povo.
      if (status === 'pendente') {
        const notified = new Set();
        for (const uid of routing.notificarIds || []) {
          if (uid && uid !== account.id && !notified.has(uid)) {
            notified.add(uid);
            pushGuardiaoNotice(
              state,
              uid,
              'Nova denúncia no território',
              `${DENUNCIA_TIPOS[tipo].label} em ${routing.terraNome || 'seu território'} aguarda curadoria.`,
              '/guardiao/',
              now
            );
          }
        }
        for (const acc of state.accounts || []) {
          if (acc.id !== account.id && !notified.has(acc.id) && isGeneralGuardiaoAdmin(state, acc, env)) {
            pushGuardiaoNotice(
              state,
              acc.id,
              'Nova denúncia no Guardião da Floresta',
              `${DENUNCIA_TIPOS[tipo].label}${comunidade ? ` · ${comunidade}` : ''} · ${routing.roteamentoMotivo}`,
              '/admin/#guardiao',
              now
            );
          }
        }
      }
      let broadcastPush = null;
      if (status === 'aprovado') {
        publishGuardiaoDenunciaToFeed(state, item, now);
        broadcastPush = avisarOcorrencia(state, item, account.id, env, now);
      }
      return { denuncia: projectDenuncia(item, true), ...(teto.removed ? { removedIds: teto.imageIds } : {}), ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, account, env) };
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
      enforceAccountCap(state, g.pontos, account, GUARDIAO_LIMITES.pontosPorConta, 'pontos de interesse', now);

      const item = {
        id: randomUUID(),
        nome,
        categoria,
        descricao,
        status: admin ? 'aprovado' : 'pendente',
        latitude: roundSafeCoord(lat),
        longitude: roundSafeCoord(lng),
        precisao_m,
        altitude_m,
        imageIds,
        audioId: upload?.audioId || '',
        povo_id,
        terra_id,
        comentarios: [],
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        sharedToFeed: false,
        createdAt: now,
        updatedAt: now
      };
      g.pontos.push(item);
      let broadcastPush = null;
      if (body.shareFeed !== false && Array.isArray(state.posts)) {
        const post = publishGuardiaoCampoToFeed(state, g, 'ponto', item, now);
        const catMeta = PONTO_CATEGORIAS[categoria] || { emoji: '📍', label: categoria };
        const terraNome = g.terras.find(t => t.id === terra_id)?.nome || '';
        const gNotice = item.status === 'aprovado' && pushGuardiaoGlobalNotice(state, {
          dedupeKey: `campo:ponto:${item.id}`,
          kind: 'ponto',
          itemId: item.id,
          title: `${catMeta.emoji} Novo ponto no Guardião: ${nome}`,
          body: `${account.name || 'Membro'} compartilhou ${catMeta.label}${terraNome ? ` em ${terraNome}` : ''}.`,
          href: post ? `/#post-${post.id}` : `/guardiao/#ponto=${item.id}`,
          excludeUserId: account.id,
          now
        });
        if (gNotice) broadcastPush = gNotice.broadcastPush;
      }
      return { pontoId: item.id, ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_ponto_comment': {
      const pontoId = String(body.pontoId || '');
      const texto = cleanMultiline(body.texto, 1500, true, 'o comentário');
      const p = g.pontos.find(x => x.id === pontoId);
      if (!p) fail(404, 'Ponto de interesse não encontrado.');
      p.comentarios ||= [];
      if (p.comentarios.length >= 200) p.comentarios.shift();
      const cmt = { id: randomUUID(), authorId: account.id, autor_nome: account.name || 'Membro', texto, createdAt: now };
      p.comentarios.push(cmt);
      p.updatedAt = now;
      const fp = (state.posts || []).find(x => x.guardiaoCard?.kind === 'ponto' && x.guardiaoCard?.itemId === p.id);
      if (fp) { fp.comments ||= []; if (!fp.comments.some(c => c.id === cmt.id)) fp.comments.push({ id: cmt.id, author: cmt.autor_nome, authorKey: `id:${account.id}`, text: texto, createdAt: now }); }
      return { guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_ponto_comment_delete': {
      const pontoId = String(body.pontoId || '');
      const commentId = String(body.commentId || '');
      const p = g.pontos.find(x => x.id === pontoId);
      if (!p) fail(404, 'Ponto de interesse não encontrado.');
      const idx = (p.comentarios || []).findIndex(c => c.id === commentId);
      if (idx < 0) fail(404, 'Comentário não encontrado.');
      if (!modera('ponto', p) && p.comentarios[idx].authorId !== account.id) fail(403, 'Você só pode apagar o próprio comentário.');
      p.comentarios.splice(idx, 1);
      return { guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_ponto_delete': {
      const id = String(body.id || '');
      const idx = g.pontos.findIndex(p => p.id === id);
      if (idx < 0) fail(404, 'Ponto de interesse não encontrado.');
      const target = g.pontos[idx];
      if (!modera('ponto', target) && target.authorId !== account.id) fail(403, 'Somente o autor ou a curadoria deste território pode excluir este ponto.');
      g.pontos.splice(idx, 1);
      return { deleted: true, removedIds: retirarCampoDoFeed(state, 'ponto', target), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_create': {
      const nome = clean(body.nome, 200, true, 'o nome da trilha');
      const descricao = cleanMultiline(body.descricao || '', 2000, false, 'a descrição');
      const rawPts = Array.isArray(body.pontos) ? body.pontos : [];
      if (rawPts.length < 2) fail(400, 'A trilha precisa ter pelo menos 2 pontos GPS.');
      enforceAccountCap(state, g.trilhas, account, GUARDIAO_LIMITES.trilhasPorConta, 'trilhas', now);
      const pontos = rawPts.slice(0, GUARDIAO_LIMITES.trilhaPontosMax).map(pt => {
        const [lat, lng] = validCoord(pt?.lat, pt?.lng);
        return {
          lat: roundTrailCoord(lat),
          lng: roundTrailCoord(lng),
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
      const dificuldade = TRILHA_DIFICULDADES[body.dificuldade] ? body.dificuldade : 'moderada';
      const rawMods = Array.isArray(body.modalidades)
        ? body.modalidades.filter(k => TRILHA_MODALIDADES[k])
        : [];
      const fallbackMod = TRILHA_MODALIDADES[body.modalidade] ? body.modalidade : 'pe';
      const modalidades = rawMods.length ? [...new Set(rawMods)] : [fallbackMod];
      const modalidade = modalidades[0];

      const item = {
        id: randomUUID(),
        nome,
        descricao,
        status: admin ? 'aprovado' : 'pendente',
        dificuldade,
        modalidade,
        modalidades,
        pontos,
        distancia_m,
        duracao_s,
        imageIds,
        povo_id,
        terra_id,
        comentarios: [],
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        sharedToFeed: false,
        createdAt: now,
        updatedAt: now
      };
      g.trilhas.push(item);
      let broadcastPush = null;
      if (body.shareFeed !== false && Array.isArray(state.posts)) {
        const post = publishGuardiaoCampoToFeed(state, g, 'trilha', item, now);
        const modEmojis = modalidades.map(k => TRILHA_MODALIDADES[k].emoji).join('');
        const distTxt = distancia_m >= 1000 ? `${(distancia_m / 1000).toFixed(2)} km` : `${distancia_m} m`;
        const gNotice = item.status === 'aprovado' && pushGuardiaoGlobalNotice(state, {
          dedupeKey: `campo:trilha:${item.id}`,
          kind: 'trilha',
          itemId: item.id,
          title: `${modEmojis} Nova trilha no Guardião: ${nome}`,
          body: `${account.name || 'Membro'} publicou uma trilha GPS (${distTxt}).`,
          href: post ? `/#post-${post.id}` : `/guardiao/#trilha=${item.id}`,
          excludeUserId: account.id,
          now
        });
        if (gNotice) broadcastPush = gNotice.broadcastPush;
      }
      return { trilhaId: item.id, ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_comment': {
      const trilhaId = String(body.trilhaId || '');
      const texto = cleanMultiline(body.texto, 1500, true, 'o comentário');
      const tr = g.trilhas.find(x => x.id === trilhaId);
      if (!tr) fail(404, 'Trilha não encontrada.');
      tr.comentarios ||= [];
      if (tr.comentarios.length >= 200) tr.comentarios.shift();
      const cmt = { id: randomUUID(), authorId: account.id, autor_nome: account.name || 'Membro', texto, createdAt: now };
      tr.comentarios.push(cmt);
      tr.updatedAt = now;
      const fp = (state.posts || []).find(x => x.guardiaoCard?.kind === 'trilha' && x.guardiaoCard?.itemId === tr.id);
      if (fp) { fp.comments ||= []; if (!fp.comments.some(c => c.id === cmt.id)) fp.comments.push({ id: cmt.id, author: cmt.autor_nome, authorKey: `id:${account.id}`, text: texto, createdAt: now }); }
      return { guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_comment_delete': {
      const trilhaId = String(body.trilhaId || '');
      const commentId = String(body.commentId || '');
      const tr = g.trilhas.find(x => x.id === trilhaId);
      if (!tr) fail(404, 'Trilha não encontrada.');
      const idx = (tr.comentarios || []).findIndex(c => c.id === commentId);
      if (idx < 0) fail(404, 'Comentário não encontrado.');
      if (!modera('trilha', tr) && tr.comentarios[idx].authorId !== account.id) fail(403, 'Você só pode apagar o próprio comentário.');
      tr.comentarios.splice(idx, 1);
      return { guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_trilha_delete': {
      const id = String(body.id || '');
      const idx = g.trilhas.findIndex(t => t.id === id);
      if (idx < 0) fail(404, 'Trilha não encontrada.');
      const target = g.trilhas[idx];
      if (!modera('trilha', target) && target.authorId !== account.id) fail(403, 'Somente o autor ou a curadoria deste território pode excluir esta trilha.');
      g.trilhas.splice(idx, 1);
      return { deleted: true, removedIds: retirarCampoDoFeed(state, 'trilha', target), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_create': {
      const tipo = body.tipo === 'vegetacao' ? 'vegetacao' : 'arvore';
      const nome = clean(body.nome, 200, true, 'o nome da árvore ou vegetação');
      const especie = clean(body.especie || '', 200, false, 'a espécie');
      const descricao = cleanMultiline(body.descricao || '', 2000, false, 'a descrição');
      const [lat, lng] = validCoord(body.latitude, body.longitude);
      enforceAccountCap(state, g.vegetacao, account, GUARDIAO_LIMITES.vegetacaoPorConta, 'marcações de vegetação', now);
      const item = {
        id: randomUUID(),
        tipo,
        nome,
        especie,
        descricao,
        status: admin ? 'aprovado' : 'pendente',
        latitude: roundSafeCoord(lat),
        longitude: roundSafeCoord(lng),
        imageIds,
        audioId: upload?.audioId || '',
        authorId: account.id,
        autor_nome: account.name || 'Membro',
        sharedToFeed: false,
        comentarios: [],
        createdAt: now
      };
      g.vegetacao.push(item);
      let broadcastPush = null;
      if (body.shareFeed !== false && Array.isArray(state.posts)) {
        const post = publishGuardiaoCampoToFeed(state, g, 'vegetacao', item, now);
        const vEmoji = tipo === 'arvore' ? '🌳' : '🌿';
        const gNotice = item.status === 'aprovado' && pushGuardiaoGlobalNotice(state, {
          dedupeKey: `campo:vegetacao:${item.id}`,
          kind: 'vegetacao',
          itemId: item.id,
          title: `${vEmoji} Novo registro de flora no Guardião: ${nome}`,
          body: `${account.name || 'Membro'} registrou${especie ? ` (${especie})` : ''} em Vegetação & Árvores.`,
          href: post ? `/#post-${post.id}` : `/guardiao/#vegetacao=${item.id}`,
          excludeUserId: account.id,
          now
        });
        if (gNotice) broadcastPush = gNotice.broadcastPush;
      }
      return { vegetacaoId: item.id, ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_delete': {
      const id = String(body.id || '');
      const idx = g.vegetacao.findIndex(v => v.id === id);
      if (idx < 0) fail(404, 'Marcação de vegetação não encontrada.');
      const target = g.vegetacao[idx];
      if (!modera('vegetacao', target) && target.authorId !== account.id) fail(403, 'Somente o autor ou a curadoria deste território pode excluir esta marcação.');
      g.vegetacao.splice(idx, 1);
      return { deleted: true, removedIds: retirarCampoDoFeed(state, 'vegetacao', target), guardiao: guardiaoView(state, account, env) };
    }

    case 'guardiao_vegetacao_comment': {
      const vid = String(body.vegetacaoId || '');
      const veg = g.vegetacao.find(v => v.id === vid);
      if (!veg) fail(404, 'Marcação de vegetação não encontrada.');
      const texto = cleanMultiline(body.texto, 2000, true, 'o comentário');
      veg.comentarios ||= [];
      if (veg.comentarios.length >= GUARDIAO_LIMITES.comentariosPorVegetacao) {
        fail(429, `Limite de ${GUARDIAO_LIMITES.comentariosPorVegetacao} comentários por marcação de vegetação atingido.`);
      }
      const meusComentarios = g.vegetacao.reduce((n, v) => n + (v.comentarios || []).filter(c => c && c.authorId === account.id).length, 0);
      if (meusComentarios >= GUARDIAO_LIMITES.comentariosPorConta) {
        fail(429, `Limite de ${GUARDIAO_LIMITES.comentariosPorConta} comentários por conta atingido.`);
      }
      if (meusComentarios + 1 === Math.ceil(GUARDIAO_LIMITES.comentariosPorConta * 0.8)) {
        appendAudit(state, account, 'Limite próximo: comentários', `${meusComentarios + 1}/${GUARDIAO_LIMITES.comentariosPorConta}`, 'Aviso automático do Guardião (80% do teto por conta).', now);
      }
      const cmt = { id: randomUUID(), authorId: account.id, autor_nome: account.name || 'Membro', texto, createdAt: now };
      veg.comentarios.push(cmt);
      const fp = (state.posts || []).find(x => x.guardiaoCard?.kind === 'vegetacao' && x.guardiaoCard?.itemId === veg.id);
      if (fp) { fp.comments ||= []; if (!fp.comments.some(c => c.id === cmt.id)) fp.comments.push({ id: cmt.id, author: cmt.autor_nome, authorKey: `id:${account.id}`, text: texto, createdAt: now }); }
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
      if (!modera('vegetacao', veg) && cmt.authorId !== account.id) fail(403, 'Somente o autor ou a administração pode excluir este comentário.');
      veg.comentarios.splice(idx, 1);
      return { deleted: true, guardiao: guardiaoView(state, account, env) };
    }

    default:
      fail(400, 'Ação do Guardião da Floresta desconhecida.');
  }
}

export function guardiaoAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const roleInfo = getGuardiaoRole(state, actor, env);
  if (!roleInfo.isGeneralAdmin && !(roleInfo.isActive && (roleInfo.role === 'lideranca' || roleInfo.role === 'moderador'))) {
    if (roleInfo.gestor && !roleInfo.isActive) {
      fail(403, `Seu acesso no Guardião da Floresta está ${roleInfo.gestor.status}.`);
    }
    fail(403, 'Acesso restrito à equipe autorizada do Guardião da Floresta.');
  }
  const g = ensureGuardiaoState(state);

  switch (body.action) {
    case 'guardiao_admin_denuncia_status': {
      const id = String(body.id || '');
      const status = String(body.status || '');
      if (!DENUNCIA_STATUSES.includes(status)) fail(400, 'Status de denúncia inválido.');
      const d = g.denuncias.find(x => x.id === id);
      if (!d) fail(404, 'Denúncia não encontrada.');
      if (!canAccessDenuncia(roleInfo, d)) {
        fail(403, 'Você não possui autorização para atuar em denúncias deste povo ou território.');
      }
      if (!roleInfo.isGeneralAdmin && d.authorId && d.authorId === actor.id) {
        fail(403, 'Por segurança (segregação de funções), você não pode aprovar ou moderar uma denúncia registrada pela sua própria conta.');
      }
      if (['aprovado', 'verificado'].includes(status) && d.roteamentoStatus === 'sobreposicao') {
        fail(400, 'Esta denúncia possui sobreposição territorial. Encaminhe-a administrativamente a um território antes de aprovar.');
      }
      if (!roleInfo.isGeneralAdmin && roleInfo.role === 'moderador') {
        const p = roleInfo.gestor?.permissoes || {};
        if (status === 'rejeitado' && p.rejeitarDenuncia !== true) {
          fail(403, 'Sua conta de moderador não possui autorização para rejeitar denúncias.');
        }
        if (status === 'verificado' && p.verificarDenuncia !== true) {
          fail(403, 'Sua conta de moderador não possui autorização para conceder o selo de Verificada.');
        }
        if (status === 'info_solicitada' && p.solicitarInfo === false) {
          fail(403, 'Sua conta de moderador não possui autorização para solicitar informações.');
        }
        if (status === 'em_analise' && p.analisarDenuncia === false) {
          fail(403, 'Sua conta de moderador não possui autorização para colocar denúncias em análise.');
        }
        if (status === 'encaminhado' && p.encaminharDenuncia === false) {
          fail(403, 'Sua conta de moderador não possui autorização para encaminhar denúncias.');
        }
      }
      const nota = clean(body.reason || '', 300, false);
      if (status === 'rejeitado' && !nota) {
        fail(400, 'Informe uma justificativa obrigatória para rejeitar a denúncia.');
      }
      if (status === 'info_solicitada' && !nota) {
        fail(400, 'Informe quais informações complementares estão sendo solicitadas.');
      }
      const prevStatus = d.status;
      const prevTipo = d.tipo;
      if (body.classificacao && DENUNCIA_TIPOS[String(body.classificacao)]) {
        d.classificacao = String(body.classificacao);
        d.tipo = d.classificacao;
      }
      d.status = status;
      d.moderacaoNota = nota;
      d.updatedAt = now;
      d.historico ||= [];
      d.historico.push({
        at: now,
        byId: actor.id,
        byName: actor.name || 'Curadoria',
        acao: `status:${status}`,
        resumo: `${prevStatus} → ${status}${nota ? ` · ${nota}` : ''}`
      });
      appendAudit(state, actor, `Denúncia marcada como ${status}`, `${DENUNCIA_TIPOS[d.tipo]?.label || d.tipo}${d.terraNome ? ` · ${d.terraNome}` : ''}`, `${prevStatus} → ${status}${nota ? ` · ${nota}` : ''}`, now, {
        povoId: d.povoId || roleInfo.gestor?.povoId || '',
        povoNome: d.povoNome || roleInfo.gestor?.povoNome || '',
        terraId: d.terraId || '',
        terraNome: d.terraNome || '',
        denunciaId: d.id,
        estadoAnterior: `${prevStatus}${prevTipo !== d.tipo ? ` (${prevTipo})` : ''}`,
        estadoPosterior: `${status}${prevTipo !== d.tipo ? ` (${d.tipo})` : ''}`
      });
      if (!d.anonimo && d.authorId && d.authorId !== actor.id) {
        const msg = status === 'aprovado'
          ? 'Sua denúncia no Guardião da Floresta foi aprovada e já aparece no mapa.'
          : status === 'verificado'
            ? 'Sua denúncia no Guardião da Floresta recebeu selo de Verificada.'
            : status === 'rejeitado'
              ? `Sua denúncia não foi publicada no mapa.${d.moderacaoNota ? ` Motivo: ${d.moderacaoNota}` : ''}`
              : status === 'info_solicitada'
                ? `A curadoria solicitou informações complementares: ${d.moderacaoNota}`
                : status === 'em_analise'
                  ? 'Sua denúncia está em análise pela curadoria territorial.'
                  : status === 'encaminhado'
                    ? `Sua denúncia foi encaminhada para acompanhamento.${d.moderacaoNota ? ` ${d.moderacaoNota}` : ''}`
                    : 'Status da denúncia atualizado pela curadoria.';
        pushGuardiaoNotice(state, d.authorId, 'Atualização no Guardião da Floresta', msg, '/guardiao/', now);
      }
      let broadcastPush = null;
      if (ocorrenciaLiberada(d)) {
        publishGuardiaoDenunciaToFeed(state, d, now);
        broadcastPush = avisarOcorrencia(state, d, actor.id, env, now);
      } else retirarAvisoGeral(state, 'denuncia', d.id);
      return { denuncia: projectDenuncia(d, true), ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_campo_status': {
      const kind = String(body.kind || '');
      const id = String(body.id || '');
      const status = body.status === 'rejeitado' ? 'rejeitado' : 'aprovado';
      const list = kind === 'ponto' ? g.pontos : kind === 'trilha' ? g.trilhas : kind === 'vegetacao' ? g.vegetacao : null;
      if (!list) fail(400, 'Tipo de registro de campo inválido.');
      const item = list.find(x => x.id === id);
      if (!item) fail(404, 'Registro de campo não encontrado.');
      const allowedTerras = scopedTerrasFor(g, roleInfo);
      if (!canAccessCampoItem(roleInfo, allowedTerras, kind, item)) {
        fail(403, 'Você só pode moderar coletas e vegetação registradas dentro do território demarcado do seu povo.');
      }
      const prev = item.status || 'pendente';
      item.status = status;
      item.moderacaoNota = clean(body.nota || '', 300, false);
      item.updatedAt = now;
      appendAudit(state, actor, `Campo (${kind}) ${status}`, item.nome || id, item.moderacaoNota || `Status alterado de ${prev} para ${status}`, now, {
        estadoAnterior: prev,
        estadoPosterior: status
      });
      let broadcastPush = null;
      if (status !== 'aprovado' || prev !== 'aprovado') retirarAvisoGeral(state, kind, item.id);
      if (status === 'aprovado') {
        const post = publishGuardiaoCampoToFeed(state, g, kind, item, now);
        const kindLabel = kind === 'trilha' ? '🚶 Trilha aprovada' : kind === 'vegetacao' ? '🌿 Flora / Vegetação aprovada' : '📍 Ponto aprovado';
        const gNotice = pushGuardiaoGlobalNotice(state, {
          dedupeKey: `campo:${kind}:${item.id}`,
          kind,
          itemId: item.id,
          title: `${kindLabel} no Guardião: ${item.nome || 'Registro'}`,
          body: String(item.descricao || `Confira no Feed e no Guardião da Floresta.`).slice(0, 140),
          href: post ? `/#post-${post.id}` : `/guardiao/#${kind}=${item.id}`,
          excludeUserId: actor.id,
          authorId: item.authorId || '',
          now
        });
        if (gNotice) broadcastPush = gNotice.broadcastPush;
      }
      return { ok: true, id: item.id, status, ...(broadcastPush ? { broadcastPush } : {}) };
    }

    case 'guardiao_admin_reveal': {
      const id = String(body.denunciaId || body.id || '');
      const d = g.denuncias.find(x => x.id === id);
      if (!d) fail(404, 'Denúncia não encontrada.');
      if (!canAccessDenuncia(roleInfo, d)) fail(403, 'Sem permissão para visualizar esta denúncia.');
      d.historico ||= [];
      d.historico.push({ at: now, byId: actor.id, byName: actor.name || 'Curadoria', acao: 'visualizacao', resumo: 'Evidência revelada na curadoria' });
      if (d.historico.length > 60) d.historico.splice(0, d.historico.length - 60);
      appendAudit(state, actor, 'Evidência visualizada', `${DENUNCIA_TIPOS[d.tipo]?.label || d.tipo}${d.terraNome ? ` · ${d.terraNome}` : ''}`, `Denúncia ${d.id.slice(0, 8)} aberta na curadoria`, now, {
        povoId: d.povoId || '',
        povoNome: d.povoNome || '',
        terraId: d.terraId || '',
        terraNome: d.terraNome || '',
        denunciaId: d.id
      });
      return { revealed: true, denunciaId: d.id };
    }

    case 'guardiao_admin_denuncia_rotear': {
      if (!roleInfo.isGeneralAdmin) fail(403, 'Somente a administração central do Etnias pode encaminhar denúncias em conflito ou sem liderança.');
      const id = String(body.id || '');
      const terraId = String(body.terraId || '');
      const d = g.denuncias.find(x => x.id === id);
      if (!d) fail(404, 'Denúncia não encontrada.');
      const terra = g.terras.find(t => t.id === terraId);
      if (!terra) fail(404, 'Território de destino não encontrado.');
      const prev = `${d.roteamentoStatus || 'pendente_admin'} (${d.povoNome || 'sem povo'})`;
      d.terraId = terra.id;
      d.terraNome = terra.nome;
      d.povoId = terra.povo_id || '';
      d.povoNome = terra.povo || '';
      d.roteamentoStatus = 'encaminhada_povo';
      d.roteamentoMotivo = `Encaminhada administrativamente para ${terra.povo || terra.nome}.`;
      d.updatedAt = now;
      d.historico ||= [];
      d.historico.push({ at: now, byId: actor.id, byName: actor.name || 'Admin', acao: 'roteamento_manual', resumo: d.roteamentoMotivo });
      appendAudit(state, actor, 'Denúncia encaminhada ao território', `${terra.nome} · ${terra.povo || ''}`, clean(body.reason || '', 300, false), now, {
        povoId: d.povoId,
        povoNome: d.povoNome,
        terraId: d.terraId,
        terraNome: d.terraNome,
        denunciaId: d.id,
        estadoAnterior: prev,
        estadoPosterior: `encaminhada_povo (${d.povoNome})`
      });
      return { denuncia: projectDenuncia(d, true), guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_denuncia_delete': {
      if (!roleInfo.isGeneralAdmin) fail(403, 'Somente a administração central do Etnias pode excluir denúncias definitivamente.');
      const id = String(body.id || '');
      const idx = g.denuncias.findIndex(x => x.id === id);
      if (idx < 0) fail(404, 'Denúncia não encontrada.');
      const target = g.denuncias[idx];
      const reason = clean(body.reason || 'Removida pela curadoria', 300, false);
      g.denuncias.splice(idx, 1);
      retirarAvisoGeral(state, 'denuncia', target.id);
      appendAudit(state, actor, 'Denúncia excluída', `${DENUNCIA_TIPOS[target.tipo]?.label || target.tipo}${target.comunidade ? ` · ${target.comunidade}` : ''}`, reason, now, {
        povoId: target.povoId || '',
        povoNome: target.povoNome || '',
        terraId: target.terraId || '',
        terraNome: target.terraNome || '',
        denunciaId: target.id,
        estadoAnterior: target.status,
        estadoPosterior: 'excluida'
      });
      return { deleted: true, removedIds: target.imageIds || [], guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_terra_save': {
      if (!canDemarcateTerritorio(roleInfo)) {
        fail(403, 'Somente a administração central, lideranças ou gestores autorizados para demarcação podem demarcar ou alterar territórios.');
      }
      const nome = clean(body.nome, 140, true, 'o nome da terra indígena');
      let povo_id = clean(body.povo_id || '', 80, false);
      let povo = clean(body.povo || '', 120, false, 'o povo indígena');
      if (!roleInfo.isGeneralAdmin) {
        // Liderança só pode demarcar/editar territórios do seu próprio povo.
        povo_id = roleInfo.gestor.povoId;
        const pObj = g.povos.find(px => px.id === povo_id);
        povo = pObj?.nome || roleInfo.gestor.povoNome || povo;
      } else if (povo_id && !povo) {
        povo = g.povos.find(px => px.id === povo_id)?.nome || 'Povo indígena';
      }
      if (!povo) fail(400, 'Preencha o povo indígena.');
      const status_demarcacao = DEMARCACAO_STATUSES[body.status_demarcacao] ? body.status_demarcacao : 'nao_demarcada';
      const observacoes = cleanMultiline(body.observacoes || '', 1500, false, 'as observações');
      const rawCoords = Array.isArray(body.coordenadas) ? body.coordenadas : [];
      if (rawCoords.length < 3) fail(400, 'Marque pelo menos 3 pontos no mapa para formar o polígono da terra.');
      const coordenadas = rawCoords.slice(0, 500).map(pair => {
        if (!Array.isArray(pair) || pair.length < 2) fail(400, 'Coordenada inválida no polígono.');
        const [la, ln] = validCoord(pair[0], pair[1]);
        return [Number(la.toFixed(5)), Number(ln.toFixed(5))];
      });
      if (new Set(coordenadas.map(c => `${c[0]},${c[1]}`)).size < 3) {
        fail(400, 'Marque pelo menos 3 vértices geográficos distintos para formar o polígono.');
      }

      const id = String(body.id || '').trim();
      let terra = id ? g.terras.find(t => t.id === id) : null;
      if (id && !terra) fail(404, 'Terra indígena não encontrada.');
      if (terra && !canManageTerra(roleInfo, terra)) {
        fail(403, 'Você não tem permissão para alterar a demarcação de outro povo.');
      }
      const declaracaoComunitaria = !roleInfo.isGeneralAdmin || body.declaracao_comunitaria !== false;
      const aprovacaoStatus = roleInfo.isGeneralAdmin ? 'aprovada' : 'pendente';
      if (terra) {
        const prevSnap = `${terra.nome} · ${terra.povo} · ${terra.status_demarcacao} (${(terra.coordenadas || []).length} vértices)`;
        terra.nome = nome;
        terra.povo = povo;
        terra.povo_id = povo_id;
        terra.status_demarcacao = status_demarcacao;
        terra.demarcada = status_demarcacao !== 'nao_demarcada';
        terra.declaracao_comunitaria = declaracaoComunitaria;
        terra.aprovacao_status = aprovacaoStatus;
        terra.observacoes = observacoes;
        terra.coordenadas = coordenadas;
        terra.responsavelId = actor.id;
        terra.responsavelNome = actor.name || 'Equipe';
        terra.updatedAt = now;
        terra.historico ||= [];
        terra.historico.push({ at: now, byId: actor.id, byName: actor.name || 'Equipe', acao: aprovacaoStatus === 'pendente' ? 'enviada_aprovacao' : 'atualizada', resumo: `${nome} (${coordenadas.length} vértices)` });
        appendAudit(state, actor, aprovacaoStatus === 'pendente' ? 'Demarcação enviada para aprovação do Admin' : 'Terra indígena atualizada', nome, `${povo} · ${DEMARCACAO_STATUSES[status_demarcacao].label}`, now, {
          povoId: povo_id,
          povoNome: povo,
          terraId: terra.id,
          terraNome: nome,
          estadoAnterior: prevSnap,
          estadoPosterior: `${nome} · ${povo} · ${status_demarcacao} · ${aprovacaoStatus} (${coordenadas.length} vértices)`
        });
      } else {
        terra = {
          id: 'ti-' + randomUUID().slice(0, 10),
          nome,
          povo,
          povo_id,
          status_demarcacao,
          demarcada: status_demarcacao !== 'nao_demarcada',
          declaracao_comunitaria: declaracaoComunitaria,
          aprovacao_status: aprovacaoStatus,
          observacoes,
          coordenadas,
          responsavelId: actor.id,
          responsavelNome: actor.name || 'Equipe',
          historico: [{ at: now, byId: actor.id, byName: actor.name || 'Equipe', acao: 'criada', resumo: `Demarcação comunitária registrada (${coordenadas.length} vértices)` }],
          createdAt: now,
          updatedAt: now
        };
        g.terras.unshift(terra);
        // Se liderança criou nova área, vincula automaticamente aos territórios autorizados dela se tiver lista restrita.
        if (!roleInfo.isGeneralAdmin && roleInfo.gestor && Array.isArray(roleInfo.gestor.territoriosIds) && roleInfo.gestor.territoriosIds.length > 0) {
          roleInfo.gestor.territoriosIds.push(terra.id);
        }
        appendAudit(state, actor, 'Terra indígena cadastrada', nome, `${povo} · ${DEMARCACAO_STATUSES[status_demarcacao].label}`, now, {
          povoId: povo_id,
          povoNome: povo,
          terraId: terra.id,
          terraNome: nome,
          estadoAnterior: 'inexistente',
          estadoPosterior: `${nome} · ${povo} · declaracao_comunitaria=${declaracaoComunitaria}`
        });
      }
      return { terra, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_terra_aprovar': {
      if (!roleInfo.isGeneralAdmin) {
        fail(403, 'Somente o Administrador Geral do Etnias pode aprovar ou rejeitar demarcações territoriais.');
      }
      const id = String(body.id || '').trim();
      const terra = g.terras.find(t => t.id === id);
      if (!terra) fail(404, 'Terra indígena não encontrada.');
      const nextStatus = body.status === 'rejeitada' ? 'rejeitada' : 'aprovada';
      const nota = clean(body.nota || body.reason || '', 400, false);
      const prevStatus = terra.aprovacao_status || 'aprovada';
      terra.aprovacao_status = nextStatus;
      terra.aprovacao_nota = nota;
      terra.aprovadoPorId = actor.id;
      terra.aprovadoPorNome = actor.name || 'Admin Etnias';
      terra.aprovadoEm = now;
      terra.updatedAt = now;
      terra.historico ||= [];
      terra.historico.push({ at: now, byId: actor.id, byName: actor.name || 'Admin Etnias', acao: nextStatus, resumo: nota || `Demarcação ${nextStatus} pelo Admin Etnias` });
      appendAudit(state, actor, nextStatus === 'aprovada' ? 'Demarcação aprovada pelo Admin' : 'Demarcação rejeitada pelo Admin', terra.nome, nota || terra.povo, now, {
        povoId: terra.povo_id || '',
        povoNome: terra.povo || '',
        terraId: terra.id,
        terraNome: terra.nome,
        estadoAnterior: prevStatus,
        estadoPosterior: nextStatus
      });
      let broadcastPush = null;
      if (nextStatus === 'aprovada') {
        const gNotice = pushGuardiaoGlobalNotice(state, {
          dedupeKey: `terra:${terra.id}:${now}`,
          kind: 'terra',
          itemId: terra.id,
          title: `🗺️ Demarcação aprovada: ${terra.nome}`,
          body: `Território do povo ${terra.povo || 'Indígena'} agora publicado no mapa do Guardião da Floresta.`,
          href: '/guardiao/#terras',
          excludeUserId: actor.id,
          now
        });
        if (gNotice) broadcastPush = gNotice.broadcastPush;
      }
      return { terra, ...(broadcastPush ? { broadcastPush } : {}), guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_terra_delete': {
      if (!canDemarcateTerritorio(roleInfo) || (!roleInfo.isGeneralAdmin && roleInfo.role !== 'lideranca')) {
        fail(403, 'Sem permissão para remover territórios.');
      }
      const id = String(body.id || '');
      const idx = g.terras.findIndex(t => t.id === id);
      if (idx < 0) fail(404, 'Terra indígena não encontrada.');
      if (!canManageTerra(roleInfo, g.terras[idx])) {
        fail(403, 'Você não tem permissão para remover a demarcação de outro povo.');
      }
      const [removed] = g.terras.splice(idx, 1);
      appendAudit(state, actor, 'Terra indígena removida', removed.nome, clean(body.reason || '', 300, false), now, {
        povoId: removed.povo_id || '',
        povoNome: removed.povo || '',
        terraId: removed.id,
        terraNome: removed.nome,
        estadoAnterior: removed.nome,
        estadoPosterior: 'removida'
      });
      return { deleted: true, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_povo_save': {
      if (!roleInfo.isGeneralAdmin) fail(403, 'Somente a administração central do Etnias pode cadastrar ou editar povos.');
      const nome = clean(body.nome, 120, true, 'o nome do povo');
      const regiao = clean(body.regiao, 160, true, 'a região');
      const populacao = Math.max(0, Math.min(10000000, Math.round(Number(body.populacao) || 0)));
      const observacoes = cleanMultiline(body.observacoes || '', 1500, false, 'as observações');
      const id = String(body.id || '').trim();
      let povo = id ? g.povos.find(p => p.id === id) : null;
      if (povo) {
        const prev = `${povo.nome} (${povo.regiao})`;
        povo.nome = nome;
        povo.regiao = regiao;
        povo.populacao = populacao;
        povo.observacoes = observacoes;
        povo.updatedAt = now;
        appendAudit(state, actor, 'Povo indígena atualizado', nome, regiao, now, {
          povoId: povo.id,
          povoNome: nome,
          estadoAnterior: prev,
          estadoPosterior: `${nome} (${regiao})`
        });
      } else {
        povo = { id: 'povo-' + randomUUID().slice(0, 10), nome, regiao, populacao, observacoes, createdAt: now, updatedAt: now };
        g.povos.push(povo);
        appendAudit(state, actor, 'Povo indígena cadastrado', nome, regiao, now, {
          povoId: povo.id,
          povoNome: nome,
          estadoAnterior: 'inexistente',
          estadoPosterior: `${nome} (${regiao})`
        });
      }
      return { povo, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_povo_delete': {
      if (!roleInfo.isGeneralAdmin) fail(403, 'Somente a administração central do Etnias pode remover povos.');
      const id = String(body.id || '');
      const idx = g.povos.findIndex(p => p.id === id);
      if (idx < 0) fail(404, 'Povo indígena não encontrado.');
      const [removed] = g.povos.splice(idx, 1);
      appendAudit(state, actor, 'Povo indígena removido', removed.nome, clean(body.reason || '', 300, false), now, {
        povoId: removed.id,
        povoNome: removed.nome,
        estadoAnterior: removed.nome,
        estadoPosterior: 'removido'
      });
      return { deleted: true, guardiao: guardiaoView(state, actor, env) };
    }

    case 'guardiao_admin_gestor_save': {
      if (!roleInfo.isGeneralAdmin && roleInfo.role !== 'lideranca') {
        fail(403, 'Somente a administração central ou lideranças autorizadas podem cadastrar gestores.');
      }
      const funcao = body.funcao === 'lideranca' ? 'lideranca' : 'moderador';
      if (funcao === 'lideranca' && !roleInfo.isGeneralAdmin) {
        fail(403, 'Somente o administrador geral do Etnias pode cadastrar ou editar lideranças.');
      }
      const userQuery = clean(body.userQuery || body.userId || '', 120, true, 'o usuário do Etnias');
      const normQ = userQuery.replace(/^@/, '').toLowerCase();
      const targetAccount = (state.accounts || []).find(a =>
        a.id === userQuery ||
        (a.username || '').toLowerCase() === normQ ||
        (a.email || '').toLowerCase() === normQ
      );
      if (!targetAccount) fail(400, 'Conta do Etnias não encontrada. Informe um @usuário ou e-mail cadastrado.');
      if (isAccountSuspended(targetAccount, now)) {
        fail(400, 'Esta conta está suspensa na plataforma Etnias.site e não pode ser autorizada no Guardião.');
      }

      let povoId = clean(body.povoId || '', 80, false, 'o povo indígena');
      if (!roleInfo.isGeneralAdmin) {
        povoId = roleInfo.gestor.povoId;
      }
      const povoObj = g.povos.find(p => p.id === povoId);
      if (!povoObj) fail(400, 'Selecione um povo indígena válido.');

      let territoriosIds = Array.isArray(body.territoriosIds) ? body.territoriosIds.map(x => String(x || '').trim()).filter(Boolean) : [];
      // Valida que os territórios pertencem ao povo selecionado
      territoriosIds = territoriosIds.filter(tid => {
        const t = g.terras.find(tx => tx.id === tid);
        return t && t.povo_id === povoId;
      });
      if (!roleInfo.isGeneralAdmin && Array.isArray(roleInfo.gestor.territoriosIds) && roleInfo.gestor.territoriosIds.length > 0) {
        const allowedSet = new Set(roleInfo.gestor.territoriosIds);
        if (territoriosIds.some(tid => !allowedSet.has(tid))) {
          fail(403, 'A liderança só pode delegar territórios que estejam sob sua própria gestão.');
        }
        if (territoriosIds.length === 0) {
          territoriosIds = [...roleInfo.gestor.territoriosIds];
        }
      }

      const nomeCompleto = clean(body.nomeCompleto || targetAccount.name || '', 140, true, 'o nome completo');
      const status = ['ativo', 'suspenso', 'revogado'].includes(body.status) ? body.status : 'ativo';
      const rawPerms = body.permissoes && typeof body.permissoes === 'object' ? body.permissoes : {};
      const permissoes = {
        aceitarDenuncia: true,
        verificarDenuncia: funcao === 'lideranca' ? true : rawPerms.verificarDenuncia === true,
        rejeitarDenuncia: funcao === 'lideranca' ? true : rawPerms.rejeitarDenuncia === true,
        solicitarInfo: rawPerms.solicitarInfo !== false,
        analisarDenuncia: rawPerms.analisarDenuncia !== false,
        encaminharDenuncia: rawPerms.encaminharDenuncia !== false,
        demarcacaoPropria: funcao === 'lideranca' ? (rawPerms.demarcacaoPropria !== false) : rawPerms.demarcacaoPropria === true
      };

      const existing = g.gestores.find(m => m.userId === targetAccount.id);
      if (existing) {
        if (!roleInfo.isGeneralAdmin && (existing.funcao === 'lideranca' || existing.povoId !== roleInfo.gestor.povoId)) {
          fail(403, 'Você só pode gerenciar moderadores vinculados ao seu próprio povo.');
        }
        if (!roleInfo.isGeneralAdmin && existing.revogadoPorAdminGeral && status === 'ativo') {
          fail(403, 'Este acesso foi suspenso ou revogado pela administração central do Etnias e só pode ser reativado por ela.');
        }
        const prev = `${existing.funcao} · ${existing.povoNome} · ${existing.status}`;
        existing.nomeCompleto = nomeCompleto;
        existing.username = targetAccount.username || '';
        existing.povoId = povoId;
        existing.povoNome = povoObj.nome;
        existing.territoriosIds = territoriosIds;
        existing.funcao = funcao;
        existing.status = status;
        if (roleInfo.isGeneralAdmin) existing.revogadoPorAdminGeral = status !== 'ativo';
        existing.permissoes = permissoes;
        existing.responsavelAutorizacaoId = actor.id;
        existing.responsavelAutorizacaoNome = actor.name || 'Equipe';
        existing.updatedAt = now;
        appendAudit(state, actor, `${funcao === 'lideranca' ? 'Liderança' : 'Moderador'} atualizado`, `${nomeCompleto} (@${existing.username || existing.userId})`, `${povoObj.nome} · ${status}`, now, {
          povoId,
          povoNome: povoObj.nome,
          estadoAnterior: prev,
          estadoPosterior: `${funcao} · ${povoObj.nome} · ${status}`
        });
        return { gestor: existing, guardiao: guardiaoView(state, actor, env) };
      } else {
        const entry = {
          id: 'gf-' + randomUUID().slice(0, 10),
          userId: targetAccount.id,
          username: targetAccount.username || '',
          nomeCompleto,
          povoId,
          povoNome: povoObj.nome,
          territoriosIds,
          funcao,
          status,
          permissoes,
          cadastradoPorId: actor.id,
          cadastradoPorNome: actor.name || 'Equipe',
          responsavelAutorizacaoId: actor.id,
          responsavelAutorizacaoNome: actor.name || 'Equipe',
          createdAt: now,
          updatedAt: now
        };
        g.gestores.unshift(entry);
        appendAudit(state, actor, `${funcao === 'lideranca' ? 'Liderança' : 'Moderador'} cadastrado`, `${nomeCompleto} (@${entry.username || entry.userId})`, `${povoObj.nome} · ${status}`, now, {
          povoId,
          povoNome: povoObj.nome,
          estadoAnterior: 'sem_acesso',
          estadoPosterior: `${funcao} · ${povoObj.nome} · ${status}`
        });
        pushGuardiaoNotice(
          state,
          targetAccount.id,
          'Autorização no Guardião da Floresta',
          `Você foi autorizado como ${funcao === 'lideranca' ? 'Liderança territorial' : 'Moderador territorial'} do povo ${povoObj.nome}.`,
          '/guardiao/',
          now
        );
        return { gestor: entry, guardiao: guardiaoView(state, actor, env) };
      }
    }

    case 'guardiao_admin_gestor_status': {
      if (!roleInfo.isGeneralAdmin && roleInfo.role !== 'lideranca') {
        fail(403, 'Sem permissão para alterar status de acesso.');
      }
      const id = String(body.id || '');
      const status = String(body.status || '');
      if (!['ativo', 'suspenso', 'revogado'].includes(status)) fail(400, 'Status inválido.');
      const target = g.gestores.find(m => m.id === id);
      if (!target) fail(404, 'Cadastro de gestão não encontrado.');
      if (!roleInfo.isGeneralAdmin) {
        if (target.funcao !== 'moderador' || target.povoId !== roleInfo.gestor.povoId) {
          fail(403, 'Lideranças só podem suspender ou revogar moderadores do seu próprio povo.');
        }
        if (target.revogadoPorAdminGeral && status === 'ativo') {
          fail(403, 'Este acesso foi suspenso ou revogado pela administração central do Etnias e só pode ser reativado por ela.');
        }
      }
      const prev = target.status;
      target.status = status;
      if (roleInfo.isGeneralAdmin) target.revogadoPorAdminGeral = status !== 'ativo';
      target.updatedAt = now;
      const reason = clean(body.reason || '', 300, false);
      appendAudit(state, actor, `Acesso ${status}`, `${target.nomeCompleto} (${target.funcao})`, reason || `${prev} → ${status}`, now, {
        povoId: target.povoId,
        povoNome: target.povoNome,
        estadoAnterior: prev,
        estadoPosterior: status
      });
      return { gestor: target, guardiao: guardiaoView(state, actor, env) };
    }

    default:
      fail(400, 'Ação administrativa do Guardião desconhecida.');
  }
}

// Cache local soberano de blocos cartográficos do OpenStreetMap restrito ao território brasileiro.
// O navegador só conversa com o próprio servidor do Etnias (zero requisições externas, CSP 'self', cache em disco).
const tileInFlight = new Map();

// UTAC 038 (G-03/R2): o proxy OSM deixou de ser aberto — limite por conta, teto de disco e zoom restrito.
export const TILE_LIMITS = Object.freeze({
  maxZoom: 15,
  maxCacheBytes: 200 * 1024 * 1024,
  porContaPorMinuto: 240,
  anonimoPorMinuto: 60
});
const tileRate = new Map();
let tileCacheBytes = -1;

export function tileRateCheck(accountId) {
  const key = accountId ? `u:${accountId}` : 'anon';
  const limit = accountId ? TILE_LIMITS.porContaPorMinuto : TILE_LIMITS.anonimoPorMinuto;
  const now = Date.now();
  const win = tileRate.get(key);
  if (!win || now - win.start >= 60000) {
    if (tileRate.size > 5000) {
      for (const [k, v] of tileRate) if (now - v.start >= 60000) tileRate.delete(k);
    }
    tileRate.set(key, { start: now, count: 1 });
    return;
  }
  if (win.count >= limit) fail(429, 'Muitos blocos de mapa solicitados. Aguarde um minuto.');
  win.count++;
}

async function dirSizeBytes(dir) {
  let total = 0;
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) total += await dirSizeBytes(full);
    else if (e.isFile()) { try { total += (await stat(full)).size; } catch {} }
  }
  return total;
}

export async function tileCacheHasRoom(dataDir, incomingBytes) {
  if (tileCacheBytes < 0) tileCacheBytes = await dirSizeBytes(join(dataDir, 'map-tiles'));
  if (tileCacheBytes + incomingBytes > TILE_LIMITS.maxCacheBytes) return false;
  tileCacheBytes += incomingBytes;
  return true;
}

function tileBounds(z, x, y) {
  const n = Math.pow(2, z);
  const lngW = (x / n) * 360 - 180;
  const lngE = ((x + 1) / n) * 360 - 180;
  const latN = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * (180 / Math.PI);
  const latS = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * (180 / Math.PI);
  return { latN, latS, lngW, lngE };
}

export async function guardiaoMapTile(params, dataDir, account = null) {
  const z = Number(params.get('z'));
  const x = Number(params.get('x'));
  const y = Number(params.get('y'));
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) fail(400, 'Coordenadas de bloco inválidas.');
  if (z < 3 || z > TILE_LIMITS.maxZoom) fail(400, `Nível de zoom fora do intervalo suportado (3–${TILE_LIMITS.maxZoom}).`);
  tileRateCheck(account?.id || '');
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
    if (await tileCacheHasRoom(dataDir, buf.length)) {
      await mkdir(dir, { recursive: true });
      await writeFile(filePath, buf).catch(() => {});
    }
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
