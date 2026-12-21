// Módulo Conexão (Evolução do Perfil + Sistema de Descoberta de Pessoas §§1–19 + §14.1 Mobile Swipe / Web Grid / Web Cartões).
// Diretriz arquitetural (§1 e §19): O Perfil é a origem. O Conexão consulta, organiza e interage sem duplicar cadastros,
// seguidores, amizades, chat ou notificações no Maracá.
import { randomUUID } from 'node:crypto';
import { capList, CONEXAO_LIKES_MAX } from './caps.mjs';
import { isBlockedPair, isInactive, profileAccess, canMessage, areFriends } from './account.mjs';
import { isSuspended } from './admin.mjs';
import { chatAction, relationOf } from './chat.mjs';
import { activeEventsForConexao } from './events.mjs';
import { recordConsent } from './lgpd.mjs';

const DAY = 864e5;
const VISIT_DEDUPE_MS = 6 * 3600e3;
const PASS_COOLDOWN_MS = 24 * 3600e3;
export const GEO_RETENTION_DAYS = 30;
const GEO_RETENTION_MS = GEO_RETENTION_DAYS * DAY;
const GEO_MIN_SERVER_INTERVAL_MS = 15_000;
const GEO_MIN_SERVER_MOVE_M = 300;
export const CONEXAO_RADIUS_OPTIONS = [20, 50, 100, 150, 200];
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
  'conexao_geo_clear',
  'conexao_manual_location_set',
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

export const CONEXAO_COUNTRIES = [
  { code: 'BR', name: 'Brasil' },
  { code: 'AR', name: 'Argentina' },
  { code: 'BO', name: 'Bolívia' },
  { code: 'CO', name: 'Colômbia' },
  { code: 'EC', name: 'Equador' },
  { code: 'GY', name: 'Guiana' },
  { code: 'PY', name: 'Paraguai' },
  { code: 'PE', name: 'Peru' },
  { code: 'SR', name: 'Suriname' },
  { code: 'VE', name: 'Venezuela' },
  { code: 'PT', name: 'Portugal' },
  { code: 'US', name: 'Estados Unidos' },
  { code: 'INTL', name: 'Outro país' }
];

// Centróides aproximados dos 27 estados brasileiros (fallback gratuito quando o município não está na tabela).
export const STATE_COORDS = {
  AC: [-9.97, -67.81, 'Acre'],
  AL: [-9.66, -35.73, 'Alagoas'],
  AP: [0.03, -51.06, 'Amapá'],
  AM: [-3.11, -60.02, 'Amazonas'],
  BA: [-12.97, -38.50, 'Bahia'],
  CE: [-3.73, -38.52, 'Ceará'],
  DF: [-15.79, -47.88, 'Distrito Federal'],
  ES: [-20.31, -40.31, 'Espírito Santo'],
  GO: [-16.68, -49.26, 'Goiás'],
  MA: [-2.53, -44.30, 'Maranhão'],
  MT: [-15.60, -56.09, 'Mato Grosso'],
  MS: [-20.46, -54.62, 'Mato Grosso do Sul'],
  MG: [-19.92, -43.93, 'Minas Gerais'],
  PA: [-1.45, -48.50, 'Pará'],
  PB: [-7.11, -34.86, 'Paraíba'],
  PR: [-25.43, -49.27, 'Paraná'],
  PE: [-8.05, -34.88, 'Pernambuco'],
  PI: [-5.09, -42.80, 'Piauí'],
  RJ: [-22.90, -43.17, 'Rio de Janeiro'],
  RN: [-5.79, -35.21, 'Rio Grande do Norte'],
  RS: [-30.03, -51.23, 'Rio Grande do Sul'],
  RO: [-8.76, -63.90, 'Rondônia'],
  RR: [2.82, -60.67, 'Roraima'],
  SC: [-27.59, -48.54, 'Santa Catarina'],
  SP: [-23.55, -46.63, 'São Paulo'],
  SE: [-10.94, -37.07, 'Sergipe'],
  TO: [-10.24, -48.32, 'Tocantins']
};

// Tabela gratuita de centróides municipais/capitais e polos indígenas para estimativa aproximada de distância (nunca expõe coordenadas ao cliente).
const CITY_COORDS = {
  // Norte
  'manaus': [-3.11, -60.02, 'Manaus', 'AM'],
  'parintins': [-2.63, -56.73, 'Parintins', 'AM'],
  'tefe': [-3.35, -64.71, 'Tefé', 'AM'],
  'sao gabriel da cachoeira': [-0.13, -67.08, 'São Gabriel da Cachoeira', 'AM'],
  'tabatinga': [-4.25, -69.93, 'Tabatinga', 'AM'],
  'benjamin constant': [-4.38, -70.03, 'Benjamin Constant', 'AM'],
  'itacoatiara': [-3.14, -58.44, 'Itacoatiara', 'AM'],
  'maues': [-3.38, -57.72, 'Maués', 'AM'],
  'coari': [-4.08, -63.14, 'Coari', 'AM'],
  'humaita': [-7.51, -63.02, 'Humaitá', 'AM'],
  'labrea': [-7.26, -64.80, 'Lábrea', 'AM'],
  'belem': [-1.45, -48.50, 'Belém', 'PA'],
  'ananindeua': [-1.36, -48.37, 'Ananindeua', 'PA'],
  'santarem': [-2.44, -54.70, 'Santarém', 'PA'],
  'alter do chao': [-2.50, -54.95, 'Alter do Chão', 'PA'],
  'maraba': [-5.36, -49.11, 'Marabá', 'PA'],
  'altamira': [-3.20, -52.21, 'Altamira', 'PA'],
  'itaituba': [-4.27, -55.98, 'Itaituba', 'PA'],
  'parauapebas': [-6.07, -49.90, 'Parauapebas', 'PA'],
  'sao felix do xingu': [-6.64, -51.99, 'São Félix do Xingu', 'PA'],
  'redencao': [-8.03, -50.03, 'Redenção', 'PA'],
  'castanhal': [-1.29, -47.92, 'Castanhal', 'PA'],
  'rio branco': [-9.97, -67.81, 'Rio Branco', 'AC'],
  'cruzeiro do sul': [-7.63, -72.67, 'Cruzeiro do Sul', 'AC'],
  'tarauaca': [-8.16, -70.77, 'Tarauacá', 'AC'],
  'feijo': [-8.16, -70.35, 'Feijó', 'AC'],
  'porto velho': [-8.76, -63.90, 'Porto Velho', 'RO'],
  'ji-parana': [-10.88, -61.95, 'Ji-Paraná', 'RO'],
  'cacoal': [-11.44, -61.45, 'Cacoal', 'RO'],
  'vilhena': [-12.74, -60.14, 'Vilhena', 'RO'],
  'guajara-mirim': [-10.78, -65.34, 'Guajará-Mirim', 'RO'],
  'boa vista': [2.82, -60.67, 'Boa Vista', 'RR'],
  'pacaraima': [4.48, -61.15, 'Pacaraima', 'RR'],
  'normandia': [3.88, -59.62, 'Normandia', 'RR'],
  'macapa': [0.03, -51.06, 'Macapá', 'AP'],
  'santana': [-0.06, -51.18, 'Santana', 'AP'],
  'oiapoque': [3.84, -51.83, 'Oiapoque', 'AP'],
  'palmas': [-10.24, -48.32, 'Palmas', 'TO'],
  'araguaina': [-7.19, -48.21, 'Araguaína', 'TO'],
  'gurupi': [-11.73, -49.07, 'Gurupi', 'TO'],
  'tocantinopolis': [-6.33, -47.42, 'Tocantinópolis', 'TO'],
  // Nordeste
  'salvador': [-12.97, -38.50, 'Salvador', 'BA'],
  'feira de santana': [-12.27, -38.97, 'Feira de Santana', 'BA'],
  'vitoria da conquista': [-14.87, -40.84, 'Vitória da Conquista', 'BA'],
  'ilheus': [-14.79, -39.05, 'Ilhéus', 'BA'],
  'itabuna': [-14.79, -39.28, 'Itabuna', 'BA'],
  'porto seguro': [-16.45, -39.06, 'Porto Seguro', 'BA'],
  'teixeira de freitas': [-17.54, -39.74, 'Teixeira de Freitas', 'BA'],
  'paulo afonso': [-9.40, -38.22, 'Paulo Afonso', 'BA'],
  'juazeiro': [-9.41, -40.50, 'Juazeiro', 'BA'],
  'recife': [-8.05, -34.88, 'Recife', 'PE'],
  'olinda': [-8.00, -34.85, 'Olinda', 'PE'],
  'jaboatao dos guararapes': [-8.11, -35.01, 'Jaboatão dos Guararapes', 'PE'],
  'caruaru': [-8.28, -35.97, 'Caruaru', 'PE'],
  'petrolina': [-9.39, -40.50, 'Petrolina', 'PE'],
  'pesqueira': [-8.36, -36.70, 'Pesqueira', 'PE'],
  'fortaleza': [-3.73, -38.52, 'Fortaleza', 'CE'],
  'caucaia': [-3.73, -38.66, 'Caucaia', 'CE'],
  'sobral': [-3.69, -40.35, 'Sobral', 'CE'],
  'juazeiro do norte': [-7.21, -39.32, 'Juazeiro do Norte', 'CE'],
  'sao luis': [-2.53, -44.30, 'São Luís', 'MA'],
  'imperatriz': [-5.52, -47.49, 'Imperatriz', 'MA'],
  'barra do corda': [-5.50, -45.24, 'Barra do Corda', 'MA'],
  'grajau': [-5.82, -46.14, 'Grajaú', 'MA'],
  'teresina': [-5.09, -42.80, 'Teresina', 'PI'],
  'parnaiba': [-2.90, -41.78, 'Parnaíba', 'PI'],
  'natal': [-5.79, -35.21, 'Natal', 'RN'],
  'mossoro': [-5.19, -37.34, 'Mossoró', 'RN'],
  'joao pessoa': [-7.11, -34.86, 'João Pessoa', 'PB'],
  'campina grande': [-7.23, -35.88, 'Campina Grande', 'PB'],
  'baia da traicao': [-6.69, -34.93, 'Baía da Traição', 'PB'],
  'maceio': [-9.66, -35.73, 'Maceió', 'AL'],
  'arapiraca': [-9.75, -36.66, 'Arapiraca', 'AL'],
  'palmeira dos indios': [-9.41, -36.63, 'Palmeira dos Índios', 'AL'],
  'aracaju': [-10.94, -37.07, 'Aracaju', 'SE'],
  // Centro-Oeste
  'brasilia': [-15.79, -47.88, 'Brasília', 'DF'],
  'goiania': [-16.68, -49.26, 'Goiânia', 'GO'],
  'anapolis': [-16.33, -48.95, 'Anápolis', 'GO'],
  'aparecida de goiania': [-16.82, -49.24, 'Aparecida de Goiânia', 'GO'],
  'cuiaba': [-15.60, -56.09, 'Cuiabá', 'MT'],
  'varzea grande': [-15.65, -56.13, 'Várzea Grande', 'MT'],
  'rondonopolis': [-16.47, -54.64, 'Rondonópolis', 'MT'],
  'sinop': [-11.86, -55.50, 'Sinop', 'MT'],
  'tangara da serra': [-14.62, -57.49, 'Tangará da Serra', 'MT'],
  'barra do garcas': [-15.89, -52.26, 'Barra do Garças', 'MT'],
  'canarana': [-13.55, -52.27, 'Canarana', 'MT'],
  'campo grande': [-20.46, -54.62, 'Campo Grande', 'MS'],
  'dourados': [-22.22, -54.81, 'Dourados', 'MS'],
  'aquidauana': [-20.47, -55.79, 'Aquidauana', 'MS'],
  'corumba': [-19.01, -57.65, 'Corumbá', 'MS'],
  'amambai': [-23.10, -55.23, 'Amambai', 'MS'],
  'miranda': [-20.24, -56.38, 'Miranda', 'MS'],
  'tres lagoas': [-20.75, -51.68, 'Três Lagoas', 'MS'],
  // Sudeste
  'sao paulo': [-23.55, -46.63, 'São Paulo', 'SP'],
  'guarulhos': [-23.45, -46.53, 'Guarulhos', 'SP'],
  'sao bernardo do campo': [-23.69, -46.56, 'São Bernardo do Campo', 'SP'],
  'santo andre': [-23.66, -46.53, 'Santo André', 'SP'],
  'osasco': [-23.53, -46.79, 'Osasco', 'SP'],
  'campinas': [-22.90, -47.06, 'Campinas', 'SP'],
  'santos': [-23.96, -46.33, 'Santos', 'SP'],
  'sao jose dos campos': [-23.18, -45.88, 'São José dos Campos', 'SP'],
  'sorocaba': [-23.50, -47.46, 'Sorocaba', 'SP'],
  'ribeirao preto': [-21.18, -47.81, 'Ribeirão Preto', 'SP'],
  'bauru': [-22.31, -49.06, 'Bauru', 'SP'],
  'piracicaba': [-22.73, -47.65, 'Piracicaba', 'SP'],
  'jundiai': [-23.19, -46.88, 'Jundiaí', 'SP'],
  'peruibe': [-24.32, -47.00, 'Peruíbe', 'SP'],
  'ubatuba': [-23.43, -45.07, 'Ubatuba', 'SP'],
  'rio de janeiro': [-22.90, -43.17, 'Rio de Janeiro', 'RJ'],
  'niteroi': [-22.88, -43.10, 'Niterói', 'RJ'],
  'sao goncalo': [-22.83, -43.05, 'São Gonçalo', 'RJ'],
  'duque de caxias': [-22.79, -43.31, 'Duque de Caxias', 'RJ'],
  'nova iguacu': [-22.76, -43.45, 'Nova Iguaçu', 'RJ'],
  'petropolis': [-22.51, -43.18, 'Petrópolis', 'RJ'],
  'campos dos goytacazes': [-21.75, -41.32, 'Campos dos Goytacazes', 'RJ'],
  'angra dos reis': [-23.01, -44.32, 'Angra dos Reis', 'RJ'],
  'paraty': [-23.22, -44.71, 'Paraty', 'RJ'],
  'belo horizonte': [-19.92, -43.93, 'Belo Horizonte', 'MG'],
  'contagem': [-19.93, -44.05, 'Contagem', 'MG'],
  'uberlandia': [-18.92, -48.28, 'Uberlândia', 'MG'],
  'juiz de fora': [-21.76, -43.35, 'Juiz de Fora', 'MG'],
  'montes claros': [-16.73, -43.86, 'Montes Claros', 'MG'],
  'governador valadares': [-18.85, -41.95, 'Governador Valadares', 'MG'],
  'vitoria': [-20.31, -40.31, 'Vitória', 'ES'],
  'vila velha': [-20.33, -40.29, 'Vila Velha', 'ES'],
  'serra': [-20.13, -40.31, 'Serra', 'ES'],
  'aracruz': [-19.82, -40.27, 'Aracruz', 'ES'],
  // Sul
  'curitiba': [-25.43, -49.27, 'Curitiba', 'PR'],
  'londrina': [-23.30, -51.17, 'Londrina', 'PR'],
  'maringa': [-23.42, -51.94, 'Maringá', 'PR'],
  'ponta grossa': [-25.09, -50.16, 'Ponta Grossa', 'PR'],
  'cascavel': [-24.96, -53.46, 'Cascavel', 'PR'],
  'foz do iguacu': [-25.54, -54.58, 'Foz do Iguaçu', 'PR'],
  'florianopolis': [-27.59, -48.54, 'Florianópolis', 'SC'],
  'joinville': [-26.30, -48.85, 'Joinville', 'SC'],
  'blumenau': [-26.92, -49.07, 'Blumenau', 'SC'],
  'chapeco': [-27.10, -52.62, 'Chapecó', 'SC'],
  'criciuma': [-28.68, -49.37, 'Criciúma', 'SC'],
  'porto alegre': [-30.03, -51.23, 'Porto Alegre', 'RS'],
  'caxias do sul': [-29.17, -51.18, 'Caxias do Sul', 'RS'],
  'pelotas': [-31.77, -52.34, 'Pelotas', 'RS'],
  'canoas': [-29.92, -51.18, 'Canoas', 'RS'],
  'santa maria': [-29.69, -53.81, 'Santa Maria', 'RS'],
  'passo fundo': [-28.26, -52.41, 'Passo Fundo', 'RS']
};

const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

export const haversineMeters = (a, b) => {
  if (!a || !b) return null;
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
};

export const haversineKm = (a, b) => {
  const m = haversineMeters(a, b);
  return m === null ? null : Math.round(m / 1000);
};

// Índice espacial leve (~55 km por célula) + pré-filtro de caixa delimitadora antes da fórmula de Haversine.
const geoCellOf = (lat, lon) => `${Math.floor(lat / 0.5)}:${Math.floor(lon / 0.5)}`;
const withinBoundingBox = (a, b, radiusKm) => {
  const degLat = (radiusKm + 10) / 111;
  if (Math.abs(a[0] - b[0]) > degLat) return false;
  const cosLat = Math.max(0.2, Math.cos(a[0] * Math.PI / 180));
  const degLon = (radiusKm + 10) / (111 * cosLat);
  return Math.abs(a[1] - b[1]) <= degLon;
};

export function nearestKnownCity(lat, lon, maxKm = 90) {
  let best = null;
  for (const entry of Object.values(CITY_COORDS)) {
    if (!withinBoundingBox([lat, lon], entry, maxKm)) continue;
    const km = haversineKm([lat, lon], entry);
    if (km !== null && km <= maxKm && (!best || km < best.km)) {
      best = { city: entry[2], uf: entry[3], country: 'BR', km };
    }
  }
  return best;
}

const distanceLabelOf = km => {
  if (km === null || km === undefined) return '';
  if (km < 2) return 'Menos de 2 km';
  return `~${km} km`;
};

const countryNameOf = code => {
  const c = String(code || '').toUpperCase().trim();
  const hit = CONEXAO_COUNTRIES.find(x => x.code === c);
  return hit ? hit.name : (c || '');
};

const mediaUrl = id => id ? `/api/media?id=${id}` : '';
const mediaThumbUrl = (id, w = 480) => id ? `/api/media?id=${id}&w=${w}` : '';
const clampRadius = v => {
  const n = Math.round(Number(v) || 50);
  return Math.min(200, Math.max(20, n));
};

export function profilePhotosOf(account) {
  if (!account) return [];
  const out = [];
  const primaryId = UUID_RE.test(String(account.avatarId || '')) ? String(account.avatarId) : '';
  if (primaryId) {
    out.push({ id: primaryId, url: mediaUrl(primaryId), thumbUrl: mediaThumbUrl(primaryId, 480), primary: true });
  } else if (account.avatarUrl) {
    out.push({ id: 'external', url: account.avatarUrl, thumbUrl: account.avatarUrl, primary: true });
  }
  const extra = Array.isArray(account.profilePhotos) ? account.profilePhotos : [];
  for (const pid of extra) {
    if (out.length >= 3) break;
    if (!UUID_RE.test(String(pid || '')) || pid === primaryId) continue;
    out.push({ id: pid, url: mediaUrl(pid), thumbUrl: mediaThumbUrl(pid, 480), primary: false });
  }
  return out;
}

export function conexaoMedia(state, id, hidden) {
  if (!UUID_RE.test(String(id || ''))) return null;
  const hit = (state.accounts || []).some(a =>
    (a.avatarId === id ||
    a.coverId === id ||
    (Array.isArray(a.profilePhotos) && a.profilePhotos.includes(id))) &&
    // F4b (Ronda 5): a foto de perfil/capa de conta em exclusão/desativada não é servida a terceiros.
    // `hidden` é o mesmo conjunto de hiddenKeysFor (vazio para admin/moderação, que continua a ver).
    !hidden?.has(`id:${a.id}`)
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

// Verifica se há coordenada GPS autorizada e dentro do prazo de retenção LGPD (30 dias).
function activeGeoOf(account, now = Date.now()) {
  const g = account?.conexaoGeo;
  if (!g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) return null;
  const updatedAt = Number(g.updatedAt || 0);
  const expiresAt = Number(g.expiresAt || (updatedAt ? updatedAt + GEO_RETENTION_MS : 0));
  if (expiresAt && expiresAt <= now) return null;
  if (updatedAt && (now - updatedAt) > GEO_RETENTION_MS) return null;
  return g;
}

// Coordenada privada server-side (nunca retornada na API) usada exclusivamente para distância aproximada.
function effectiveGeoCoords(account, prefs, now = Date.now()) {
  if (prefs.travelMode.active && prefs.travelMode.visible) {
    const tKey = norm(prefs.travelMode.city);
    if (CITY_COORDS[tKey]) return [CITY_COORDS[tKey][0], CITY_COORDS[tKey][1]];
    const tUf = String(prefs.travelMode.uf || '').toUpperCase().trim();
    if (STATE_COORDS[tUf]) return [STATE_COORDS[tUf][0], STATE_COORDS[tUf][1]];
  }
  const g = prefs.privacy.allowGeolocation ? activeGeoOf(account, now) : null;
  if (g) return [g.lat, g.lon];
  if (prefs.privacy.useProfileCity !== false && account?.location) {
    const cKey = norm(account.location.city);
    if (cKey && CITY_COORDS[cKey]) return [CITY_COORDS[cKey][0], CITY_COORDS[cKey][1]];
    const ufKey = String(account.location.uf || '').toUpperCase().trim();
    if (ufKey && STATE_COORDS[ufKey]) return [STATE_COORDS[ufKey][0], STATE_COORDS[ufKey][1]];
  }
  return null;
}

function displayCityFor(account, prefs) {
  if (prefs.privacy.showCity === false) return { city: '', uf: '', country: '', label: '', traveling: false };
  if (prefs.travelMode.active && prefs.travelMode.visible && prefs.travelMode.city) {
    const label = [prefs.travelMode.city, prefs.travelMode.uf].filter(Boolean).join(', ');
    return { city: prefs.travelMode.city, uf: prefs.travelMode.uf, country: 'BR', label, traveling: true };
  }
  if (prefs.privacy.useProfileCity !== false && (account?.location?.city || account?.location?.uf)) {
    const loc = account.location;
    const country = String(loc.country || (loc.uf && STATE_COORDS[String(loc.uf).toUpperCase()] ? 'BR' : '')).toUpperCase();
    const parts = [loc.city, loc.uf, country && country !== 'BR' ? countryNameOf(country) : ''].filter(Boolean);
    return { city: loc.city || '', uf: loc.uf || '', country, label: parts.join(', '), traveling: false };
  }
  return { city: '', uf: '', country: '', label: '', traveling: false };
}

// Estado resumido da localização do próprio usuário (sem nunca retornar lat/lon exatos ao cliente).
export function geoStatusOf(account, prefs, now = Date.now()) {
  const g = prefs.privacy.allowGeolocation ? activeGeoOf(account, now) : null;
  const loc = account?.location || {};
  const country = String(loc.country || (loc.uf && STATE_COORDS[String(loc.uf).toUpperCase()] ? 'BR' : 'BR')).toUpperCase();
  const city = String(loc.city || '');
  const uf = String(loc.uf || '');
  const hasCoords = !!effectiveGeoCoords(account, prefs, now);
  let source = 'none';
  if (prefs.travelMode.active && prefs.travelMode.visible && prefs.travelMode.city) source = 'travel';
  else if (g) source = 'gps';
  else if (city || uf) source = 'manual';
  const label = source === 'travel'
    ? [prefs.travelMode.city, prefs.travelMode.uf].filter(Boolean).join(', ')
    : [city, uf, country && country !== 'BR' ? countryNameOf(country) : ''].filter(Boolean).join(', ');
  return {
    allowGeolocation: !!prefs.privacy.allowGeolocation,
    hasGps: !!g,
    hasCoords,
    source,
    city,
    uf,
    country,
    label,
    updatedAt: g?.updatedAt || loc.setAt || 0,
    expiresAt: g ? (g.expiresAt || (g.updatedAt ? g.updatedAt + GEO_RETENTION_MS : 0)) : 0,
    retentionDays: GEO_RETENTION_DAYS
  };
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
        avatar: photos[0]?.thumbUrl || photos[0]?.url || '',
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
      if (body.city !== undefined || body.country !== undefined) {
        const city = clean(String(body.city ?? account.location?.city ?? ''), 80, false, 'a cidade');
        const uf = clean(String(body.uf ?? account.location?.uf ?? ''), 30, false, 'estado/UF');
        const country = clean(String(body.country ?? account.location?.country ?? (uf && STATE_COORDS[uf.toUpperCase()] ? 'BR' : '')), 40, false, 'país').toUpperCase();
        const normUf = country === 'BR' || !country ? uf.toUpperCase().slice(0, 3) : uf;
        if ((country === 'BR' || !country) && normUf && !/^[A-Z]{2,3}$/.test(normUf)) fail(400, 'UF inválida.');
        if (city || normUf) account.location = { city, uf: normUf, country: country || 'BR', source: 'manual', setAt: now };
        else delete account.location;
      }

      account.conexao = next;
      const savedPrefs = conexaoPrefsOf(account, now);
      return { conexao: savedPrefs, myGeoStatus: geoStatusOf(account, savedPrefs, now) };
    }

    case 'conexao_geo_set': {
      const cur = conexaoPrefsOf(account, now);
      // Exige autorização explícita: ou já permitida nas configurações ou autorizada no momento pelo usuário.
      if (!cur.privacy.allowGeolocation) {
        if (body.authorized === true) {
          account.conexao ||= { ...cur };
          account.conexao.privacy = { ...(account.conexao.privacy || cur.privacy), allowGeolocation: true };
        } else {
          fail(403, 'Ative a permissão de geolocalização para compartilhar sua localização aproximada.');
        }
      }
      const lat = Number(body.lat), lon = Number(body.lon);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        fail(400, 'Coordenadas inválidas.');
      }
      const roundedLat = Math.round(lat * 100) / 100;
      const roundedLon = Math.round(lon * 100) / 100;
      const prev = activeGeoOf(account, now);
      const movedM = prev ? haversineMeters([prev.lat, prev.lon], [roundedLat, roundedLon]) : Infinity;
      const elapsedMs = prev ? (now - Number(prev.updatedAt || 0)) : Infinity;

      // Evita gravações redundantes em rajada quando o deslocamento é desprezível.
      if (!body.force && !body.city && prev && elapsedMs < GEO_MIN_SERVER_INTERVAL_MS && movedM < GEO_MIN_SERVER_MOVE_M) {
        const prefsNow = conexaoPrefsOf(account, now);
        return { geoUpdated: true, throttled: true, myGeoStatus: geoStatusOf(account, prefsNow, now) };
      }

      // Guarda apenas coordenada aproximada (~1 km) no servidor com prazo LGPD de 30 dias; nunca retorna lat/lon ao cliente.
      account.conexaoGeo = {
        lat: roundedLat,
        lon: roundedLon,
        cell: geoCellOf(roundedLat, roundedLon),
        updatedAt: now,
        expiresAt: now + GEO_RETENTION_MS,
        source: 'gps'
      };
      recordConsent(account, 'location', true, now);

      const givenCity = clean(String(body.city || ''), 80, false, 'cidade');
      const givenUf = clean(String(body.uf || ''), 30, false, 'estado/UF');
      const givenCountry = clean(String(body.country || ''), 10, false, 'país').toUpperCase();
      if (givenCity) {
        const normUf = (!givenCountry || givenCountry === 'BR') ? givenUf.toUpperCase().slice(0, 3) : givenUf;
        account.location = { city: givenCity, uf: normUf, country: givenCountry || 'BR', source: 'gps', setAt: now };
      } else {
        // Fallback gratuito local quando o geocodificador externo estiver indisponível ou sem cidade rural.
        const near = nearestKnownCity(roundedLat, roundedLon, 90);
        if (near && (!account.location?.city || account.location?.source === 'gps')) {
          account.location = { city: near.city, uf: near.uf, country: near.country, source: 'gps', setAt: now };
        }
      }
      const prefsNow = conexaoPrefsOf(account, now);
      return { geoUpdated: true, throttled: false, myGeoStatus: geoStatusOf(account, prefsNow, now) };
    }

    case 'conexao_geo_clear': {
      delete account.conexaoGeo;
      const cur = conexaoPrefsOf(account, now);
      if (body.disable !== false) {
        account.conexao ||= { ...cur };
        account.conexao.privacy = { ...(account.conexao.privacy || cur.privacy), allowGeolocation: false };
      }
      if (body.clearManual === true) {
        delete account.location;
        recordConsent(account, 'location', false, now);
      } else if (account.location?.source === 'gps') {
        delete account.location;
        recordConsent(account, 'location', false, now);
      }
      const prefsNow = conexaoPrefsOf(account, now);
      return { geoCleared: true, myGeoStatus: geoStatusOf(account, prefsNow, now) };
    }

    case 'conexao_manual_location_set': {
      const country = clean(String(body.country || 'BR'), 40, false, 'país').toUpperCase() || 'BR';
      const rawUf = clean(String(body.uf || ''), 40, false, 'estado');
      const uf = country === 'BR' ? rawUf.toUpperCase().slice(0, 3) : rawUf;
      if (country === 'BR' && uf && !STATE_COORDS[uf]) fail(400, 'Selecione um estado brasileiro válido.');
      const city = clean(String(body.city || ''), 80, true, 'a cidade');
      account.location = { country, uf, city, source: 'manual', setAt: now };
      // Ao definir localização manual explicitamente, remove coordenadas GPS anteriores para respeitar a escolha do usuário.
      delete account.conexaoGeo;
      // Garante que a localização manual participe das buscas mesmo com GPS desligado.
      const cur = conexaoPrefsOf(account, now);
      account.conexao ||= { ...cur };
      account.conexao.privacy = { ...(account.conexao.privacy || cur.privacy), useProfileCity: true };
      recordConsent(account, 'location', true, now);
      const prefsNow = conexaoPrefsOf(account, now);
      return { manualLocationSaved: true, myGeoStatus: geoStatusOf(account, prefsNow, now) };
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
        capList(state.conexaoLikes, CONEXAO_LIKES_MAX, { name: 'conexaoLikes' });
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
  const countryFilter = String(params.get('country') || '').trim().toUpperCase();
  const ufFilter = norm(params.get('uf') || '');
  const cityFilter = norm(params.get('city') || '');
  const proximityOnly = params.get('proximityOnly') === '1';
  const eventFilter = String(params.get('eventId') || '').trim();
  const availableOnly = params.get('availableOnly') === '1';
  const favoritesOnly = params.get('favoritesOnly') === '1';
  const whoLikedMeOnly = params.get('whoLikedMe') === '1';
  const includePassed = params.get('includePassed') === '1' || favoritesOnly || whoLikedMeOnly;
  const sort = ['affinity', 'distance', 'mutual', 'recent'].includes(params.get('sort')) ? params.get('sort') : 'affinity';

  const myCoords = effectiveGeoCoords(viewerAcc, myPrefs, now);
  const myGeoStatus = geoStatusOf(viewerAcc, myPrefs, now);
  const myFriends = new Set(state.friends?.[myKey] || []);
  const myFollowing = new Set(Array.isArray(state.follows?.[me.id]) ? state.follows[me.id] : []);
  const myCommunities = (state.communities || []).filter(c => !c.suspended && (c.members || []).includes(myKey));
  const myFavs = new Set(Array.isArray(state.conexaoFavorites?.[me.id]) ? state.conexaoFavorites[me.id] : []);
  const myPasses = state.conexaoPasses?.[me.id] || {};
  const likesArr = Array.isArray(state.conexaoLikes) ? state.conexaoLikes : [];
  const likedIds = new Set(likesArr.filter(l => l.fromId === me.id).map(l => l.toId));
  const likedMeIds = new Set(likesArr.filter(l => l.toId === me.id).map(l => l.fromId));

  // Eventos públicos ativos (base unificada de Eventos) para filtro e afinidade de encontros (§13).
  const activeEvents = activeEventsForConexao(state, now);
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
    const explicitPlaceFilter = !!(cityFilter || ufFilter || countryFilter);
    const applyRadiusFilter = !favoritesOnly && !whoLikedMeOnly && (!explicitPlaceFilter || proximityOnly);
    let distanceKm = null;
    if (myCoords && otherCoords) {
      // Pré-filtro rápido de caixa delimitadora quando buscando apenas dentro do raio.
      if (applyRadiusFilter && !withinBoundingBox(myCoords, otherCoords, radiusKm)) continue;
      distanceKm = haversineKm(myCoords, otherCoords);
    } else if (cityInfo.city && (viewerAcc?.location?.city || myPrefs.travelMode.active)) {
      const myActiveCity = norm(myPrefs.travelMode.active ? myPrefs.travelMode.city : viewerAcc.location?.city);
      if (myActiveCity && norm(cityInfo.city) === myActiveCity) distanceKm = 0;
    }

    // Filtro de distância (20–200 km) + modo "Pessoas próximas" + filtros manuais País/Estado/Cidade.
    if (applyRadiusFilter) {
      if (distanceKm !== null && distanceKm > radiusKm) continue;
      if (proximityOnly && distanceKm === null) continue;
    }
    if (countryFilter && (!cityInfo.country || cityInfo.country.toUpperCase() !== countryFilter)) continue;
    if (ufFilter && norm(cityInfo.uf) !== ufFilter) continue;
    if (cityFilter && !norm(cityInfo.label).includes(cityFilter) && !norm(cityInfo.city).includes(cityFilter)) continue;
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
      avatar: photos[0]?.thumbUrl || photos[0]?.url || '',
      bio: acc.bio || '',
      affiliation: access === 'limited' ? '' : (acc.affiliation || ''),
      city: cityInfo.label,
      cityName: cityInfo.city,
      uf: cityInfo.uf,
      country: cityInfo.country,
      traveling: cityInfo.traveling,
      distanceKm,
      distanceLabel: distanceLabelOf(distanceKm),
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
      canMessage: canMessage(state, me.id, otherKey, acc)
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
  const brStates = Object.entries(STATE_COORDS).map(([uf, v]) => ({ uf, name: v[2] })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const citiesByUf = {};
  for (const [, , cname, uf] of Object.values(CITY_COORDS)) {
    citiesByUf[uf] ||= [];
    citiesByUf[uf].push(cname);
  }
  for (const uf of Object.keys(citiesByUf)) citiesByUf[uf].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  return {
    // relationOf() percorre as mensagens diretas todas: só para os perfis que seguem na resposta (UTAC 042.7.6b).
    profiles: cards.slice(0, 80).map(c => ({ ...c, chatRelation: relationOf(state, myKey, c.key) })),
    totalAvailable: cards.length,
    events: activeEvents.map(e => ({ id: e.id, title: e.title, startsAt: e.startsAt, place: e.place, pageName: e.pageName, participantsCount: e.going.size })),
    myPrefs,
    myGeoStatus,
    myLocation: myGeoStatus.label,
    myPhotos: profilePhotosOf(viewerAcc),
    favorites,
    likesReceivedCount: [...likedMeIds].filter(id => !isBlockedPair(state, myKey, `id:${id}`) && !isInactive(state, id)).length,
    passedCount,
    radiusOptions: CONEXAO_RADIUS_OPTIONS,
    geoCatalog: {
      countries: CONEXAO_COUNTRIES,
      brStates,
      citiesByUf
    },
    catalog: {
      interests: CONEXAO_INTERESTS,
      goals: CONEXAO_GOALS
    }
  };
}
