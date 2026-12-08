/* OpyGeoMap v4 — Motor de Mapa Territorial Próprio do Etnias.site
   Planeta Brasil 3D com textura HD real de florestas e relevos recortada sobre a esfera + Zoom profundo até 100× (escala 200 m)
   + Serras, Chapadas, Picos, Florestas, Parques Nacionais, 26 Rios e 42 Pólos Regionais. 100% nativo e local. */
(() => {
'use strict';

const NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const RELIEF_URL = '/assets/guardiao-relief.webp?v=20261208v4';
const WORLD_URL = '/assets/guardiao-world.webp?v=20261208v7';
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, String(v));
  return e;
};
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

// Projeção Web Mercator exata sincronizada com window.OPY_BR_GEO e guardiao-relief.webp
const GEO = window.OPY_BR_GEO || null;
const MIN_LNG = GEO?.bounds?.lngMin ?? -74.5;
const MAX_LNG = GEO?.bounds?.lngMax ?? -32.0;
const LAT_MAX = GEO?.bounds?.latMax ?? 6.2;
const LAT_MIN = GEO?.bounds?.latMin ?? -34.5;
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + (Math.max(-80, Math.min(80, lat)) * Math.PI) / 360));
const MAX_MY = mercY(LAT_MAX), MIN_MY = mercY(LAT_MIN);
const LNG_SPAN = MAX_LNG - MIN_LNG;
const MY_SPAN = MAX_MY - MIN_MY;
const MAP_W = GEO?.width ?? 1000;
const MAP_H = GEO?.height ?? Math.round(MAP_W * (MY_SPAN / ((LNG_SPAN * Math.PI) / 180)));

function projectFlat(lat, lng) {
  const x = ((lng - MIN_LNG) / LNG_SPAN) * MAP_W;
  const y = ((MAX_MY - mercY(lat)) / MY_SPAN) * MAP_H;
  return [x, y];
}

function unprojectFlat(x, y) {
  const lng = MIN_LNG + (x / MAP_W) * LNG_SPAN;
  const my = MAX_MY - (y / MAP_H) * MY_SPAN;
  const lat = (2 * Math.atan(Math.exp(my)) - Math.PI / 2) * RAD;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

function decodeGeoPathToLatLng(d) {
  const rings = [];
  if (!d) return rings;
  for (const part of d.split('M').filter(Boolean)) {
    const clean = part.replace(/Z/g, '').trim();
    if (!clean) continue;
    const coords = [];
    for (const seg of clean.split('L')) {
      const [xs, ys] = seg.split(',');
      const x = Number(xs), y = Number(ys);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const ll = unprojectFlat(x, y);
        coords.push([ll.lat, ll.lng]);
      }
    }
    if (coords.length >= 3) rings.push(coords);
  }
  return rings;
}

// Carregador único compartilhado do mapa-múndi local para o efeito pontilhado (dither) 3D fora do Brasil
let worldBufPromise = null;
function loadWorldBuffer() {
  if (worldBufPromise) return worldBufPromise;
  worldBufPromise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 1440;
        c.height = img.naturalHeight || 720;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const id = ctx.getImageData(0, 0, c.width, c.height);
        resolve({ w: c.width, h: c.height, data: id.data });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = WORLD_URL;
  });
  return worldBufPromise;
}

// Carregador único compartilhado do buffer de pixels HD da textura de florestas/relevo local (zero rede externa!)
let reliefBufPromise = null;
function loadReliefBuffer() {
  if (reliefBufPromise) return reliefBufPromise;
  reliefBufPromise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 1600;
        c.height = img.naturalHeight || 1619;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const id = ctx.getImageData(0, 0, c.width, c.height);
        resolve({ w: c.width, h: c.height, data: id.data, u32: new Uint32Array(id.data.buffer) });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = RELIEF_URL;
  });
  return reliefBufPromise;
}

const BIOMAS = {
  amazonia:       { nome: 'Amazônia',       fill: '#94c48a', planet: '#1e6e43', night: '#123928' },
  cerrado:        { nome: 'Cerrado',        fill: '#d8cfa0', planet: '#4e7c44', night: '#2a3322' },
  caatinga:       { nome: 'Caatinga',       fill: '#e3bd91', planet: '#7a7545', night: '#3a2b20' },
  mata_atlantica: { nome: 'Mata Atlântica', fill: '#a4cf9c', planet: '#287a4b', night: '#173e2d' },
  pantanal:       { nome: 'Pantanal',       fill: '#b5d6c5', planet: '#2d7a64', night: '#193b39' },
  pampa:          { nome: 'Pampa',          fill: '#c3d9a8', planet: '#448252', night: '#223828' }
};

const REGIAO_FILL = {
  'Norte': '#a9d3a0', 'Nordeste': '#e9c89d', 'Centro-Oeste': '#dfd8a7', 'Sudeste': '#c7d2e8', 'Sul': '#b8d7cf'
};

// 26 Rios e Afluentes brasileiros (tier 1 = grandes rios sempre visíveis; tier 2 = afluentes revelados no zoom)
const BR_RIVERS = [
  { nome: 'Rio Amazonas', tier: 1, w: 3.1, pts: [[-3.8, -70.1], [-3.4, -67.8], [-3.8, -64.7], [-3.2, -60.0], [-2.5, -56.7], [-2.0, -54.7], [-1.5, -52.5], [-0.4, -50.2], [0.2, -49.1]] },
  { nome: 'Rio Negro', tier: 1, w: 2.3, pts: [[1.9, -67.0], [0.0, -67.1], [-0.5, -64.8], [-1.5, -62.4], [-2.7, -60.8], [-3.1, -60.0]] },
  { nome: 'Rio Branco', tier: 1, w: 1.6, pts: [[3.4, -60.5], [2.8, -60.7], [1.4, -61.2], [-0.5, -61.8], [-1.4, -61.9]] },
  { nome: 'Rio Madeira', tier: 1, w: 2.3, pts: [[-10.4, -65.4], [-8.8, -63.9], [-7.5, -63.0], [-5.8, -61.3], [-4.4, -59.6], [-3.4, -58.8]] },
  { nome: 'Rio Tapajós', tier: 1, w: 2.1, pts: [[-11.0, -57.5], [-8.8, -57.4], [-6.2, -57.5], [-4.3, -55.9], [-2.4, -54.7]] },
  { nome: 'Rio Xingu', tier: 1, w: 2.1, pts: [[-13.2, -53.4], [-10.8, -53.0], [-8.2, -52.7], [-5.5, -52.6], [-3.2, -52.2], [-1.7, -51.9]] },
  { nome: 'Rio Tocantins', tier: 1, w: 2.0, pts: [[-14.5, -48.5], [-11.5, -48.5], [-8.5, -48.1], [-5.5, -49.1], [-3.8, -49.6], [-1.7, -49.2]] },
  { nome: 'Rio Araguaia', tier: 1, w: 1.8, pts: [[-17.2, -53.2], [-14.0, -51.0], [-11.0, -50.6], [-8.0, -49.3], [-5.4, -48.7]] },
  { nome: 'Rio São Francisco', tier: 1, w: 2.0, pts: [[-20.1, -46.4], [-17.2, -44.9], [-14.2, -43.7], [-11.0, -43.1], [-9.4, -40.5], [-9.4, -38.2], [-10.5, -36.4]] },
  { nome: 'Rio Paraná', tier: 1, w: 2.2, pts: [[-20.1, -51.0], [-21.5, -51.9], [-22.7, -53.1], [-24.1, -54.3], [-25.5, -54.6]] },
  { nome: 'Rio Paraguai', tier: 1, w: 1.8, pts: [[-15.2, -57.5], [-17.6, -57.5], [-19.0, -57.6], [-20.8, -57.9], [-22.1, -58.0]] },
  { nome: 'Rio Uruguai', tier: 1, w: 1.5, pts: [[-27.2, -51.8], [-27.4, -53.9], [-28.6, -56.0], [-30.2, -57.6]] },
  // Afluentes e bacias regionais (revelados a partir de zoom 1.8x)
  { nome: 'Rio Purus', tier: 2, w: 1.6, pts: [[-9.2, -70.6], [-8.7, -67.4], [-7.3, -64.8], [-5.6, -63.2], [-3.9, -61.5]] },
  { nome: 'Rio Juruá', tier: 2, w: 1.6, pts: [[-8.9, -72.8], [-7.6, -72.7], [-6.6, -69.9], [-4.9, -66.9], [-2.7, -65.8]] },
  { nome: 'Rio Japurá', tier: 2, w: 1.5, pts: [[-1.4, -69.4], [-1.8, -67.3], [-2.3, -65.8], [-3.1, -64.8]] },
  { nome: 'Rio Trombetas', tier: 2, w: 1.4, pts: [[1.1, -56.6], [-0.4, -56.9], [-1.5, -56.1], [-1.9, -55.6]] },
  { nome: 'Rio Jari', tier: 2, w: 1.3, pts: [[1.8, -54.2], [0.4, -53.2], [-0.9, -52.5], [-1.5, -51.9]] },
  { nome: 'Rio Guaporé', tier: 2, w: 1.4, pts: [[-14.8, -59.9], [-13.5, -61.2], [-12.5, -63.5], [-11.9, -65.0]] },
  { nome: 'Rio Juruena', tier: 2, w: 1.4, pts: [[-13.8, -59.1], [-11.5, -58.6], [-9.2, -58.4], [-7.3, -58.1]] },
  { nome: 'Rio Teles Pires', tier: 2, w: 1.4, pts: [[-14.4, -55.2], [-11.8, -55.6], [-9.6, -56.7], [-7.3, -58.1]] },
  { nome: 'Rio Iriri', tier: 2, w: 1.4, pts: [[-9.4, -54.5], [-7.3, -54.2], [-5.2, -53.9], [-3.8, -52.6]] },
  { nome: 'Rio Parnaíba', tier: 2, w: 1.5, pts: [[-9.8, -45.8], [-7.5, -44.2], [-5.1, -42.8], [-2.8, -41.8]] },
  { nome: 'Rio Doce', tier: 2, w: 1.3, pts: [[-20.3, -43.1], [-19.5, -42.5], [-18.9, -41.9], [-19.6, -39.8]] },
  { nome: 'Rio Paraíba do Sul', tier: 2, w: 1.3, pts: [[-23.3, -45.9], [-22.5, -44.1], [-21.8, -42.1], [-21.6, -41.0]] },
  { nome: 'Rio Tietê', tier: 2, w: 1.3, pts: [[-23.5, -46.6], [-22.8, -48.1], [-21.5, -49.9], [-20.7, -51.6]] },
  { nome: 'Rio Iguaçu', tier: 2, w: 1.4, pts: [[-25.5, -49.3], [-26.1, -51.1], [-25.6, -53.1], [-25.6, -54.6]] }
];

// Relevos, Serras, Chapadas, Picos, Florestas e Parques Nacionais do Brasil (camada 🏔️ Relevo & Florestas!)
const BR_NATURE = [
  // Picos, Serras e Chapadas (relevo)
  { kind: 'relevo', minZ: 1.15, emoji: '⛰️', nome: 'Pico da Neblina', sub: '2.995 m · Ponto mais alto do Brasil (AM)', lat: 0.807, lng: -66.004 },
  { kind: 'relevo', minZ: 1.25, emoji: '⛰️', nome: 'Monte Roraima', sub: '2.810 m · Tepui sagrado (RR)', lat: 5.143, lng: -60.763 },
  { kind: 'relevo', minZ: 1.5,  emoji: '⛰️', nome: 'Serra do Tumucumaque', sub: 'Relevo do Escudo das Guianas (AP/PA)', lat: 2.10, lng: -54.60 },
  { kind: 'relevo', minZ: 1.5,  emoji: '⛰️', nome: 'Serra dos Carajás', sub: 'Planalto amazônico e floresta (PA)', lat: -6.06, lng: -50.18 },
  { kind: 'relevo', minZ: 1.6,  emoji: '⛰️', nome: 'Serra do Cachimbo', sub: 'Divisor Tapajós–Xingu (PA/MT)', lat: -9.35, lng: -54.95 },
  { kind: 'relevo', minZ: 1.5,  emoji: '⛰️', nome: 'Chapada dos Parecis', sub: 'Nascentes amazônicas (MT/RO)', lat: -13.60, lng: -58.80 },
  { kind: 'relevo', minZ: 1.6,  emoji: '⛰️', nome: 'Chapada dos Guimarães', sub: 'Paredões e cerrado (MT)', lat: -15.46, lng: -55.75 },
  { kind: 'relevo', minZ: 1.5,  emoji: '⛰️', nome: 'Chapada dos Veadeiros', sub: '1.676 m · Berço das águas do Cerrado (GO)', lat: -14.10, lng: -47.70 },
  { kind: 'relevo', minZ: 1.4,  emoji: '⛰️', nome: 'Chapada Diamantina', sub: '2.033 m · Pico do Barbado (BA)', lat: -12.90, lng: -41.40 },
  { kind: 'relevo', minZ: 1.6,  emoji: '⛰️', nome: 'Serra do Espinhaço', sub: 'Cordilheira central (MG/BA)', lat: -18.25, lng: -43.60 },
  { kind: 'relevo', minZ: 1.4,  emoji: '⛰️', nome: 'Serra da Mantiqueira', sub: '2.798 m · Pedra da Mina (MG/SP/RJ)', lat: -22.42, lng: -44.84 },
  { kind: 'relevo', minZ: 1.4,  emoji: '⛰️', nome: 'Serra do Mar', sub: 'Escarpas de Mata Atlântica (SP/PR/RJ)', lat: -23.95, lng: -46.90 },
  { kind: 'relevo', minZ: 1.6,  emoji: '⛰️', nome: 'Serra da Capivara', sub: 'Sítios rupestres ancestrais (PI)', lat: -8.67, lng: -42.55 },
  { kind: 'relevo', minZ: 1.6,  emoji: '⛰️', nome: 'Planalto da Borborema', sub: 'Relevo nordestino (PB/PE/RN)', lat: -7.60, lng: -36.50 },
  // Grandes Florestas e Ecossistemas
  { kind: 'floresta', minZ: 1.0,  emoji: '🌳', nome: 'Floresta Amazônica', sub: 'Maior floresta tropical do planeta', lat: -4.20, lng: -63.40 },
  { kind: 'floresta', minZ: 1.45, emoji: '🌳', nome: 'Amazônia Ocidental', sub: 'Dossel denso dos rios Juruá e Javari', lat: -6.40, lng: -70.60 },
  { kind: 'floresta', minZ: 1.45, emoji: '🌳', nome: 'Floresta do Tapajós', sub: 'Floresta ombrófila densa (PA)', lat: -3.20, lng: -55.05 },
  { kind: 'floresta', minZ: 1.15, emoji: '🌿', nome: 'Pantanal', sub: 'Maior planície alagável do mundo (MT/MS)', lat: -17.90, lng: -56.90 },
  { kind: 'floresta', minZ: 1.15, emoji: '🌾', nome: 'Cerrado Central', sub: 'Savana biodiversa e berço de bacias', lat: -13.90, lng: -49.90 },
  { kind: 'floresta', minZ: 1.2,  emoji: '🌵', nome: 'Caatinga', sub: 'Bioma exclusivamente brasileiro', lat: -9.50, lng: -40.80 },
  { kind: 'floresta', minZ: 1.25, emoji: '🌴', nome: 'Mata Atlântica', sub: 'Floresta costeira de alta biodiversidade', lat: -16.80, lng: -39.50 },
  { kind: 'floresta', minZ: 1.25, emoji: '🌱', nome: 'Pampa', sub: 'Campos sulinos nativos (RS)', lat: -30.50, lng: -54.80 },
  { kind: 'floresta', minZ: 1.5,  emoji: '🏝️', nome: 'Ilha de Marajó', sub: 'Arquipélago flúvio-marinho (PA)', lat: -0.95, lng: -49.60 },
  { kind: 'floresta', minZ: 1.5,  emoji: '🏝️', nome: 'Ilha do Bananal', sub: 'Maior ilha fluvial do mundo (TO)', lat: -11.35, lng: -50.25 },
  // Parques Nacionais e Unidades de Conservação
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN Montanhas do Tumucumaque', sub: '3,8 milhões ha de floresta protegida (AP)', lat: 1.65, lng: -53.20 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN do Jaú', sub: '2,3 milhões ha · Patrimônio Natural (AM)', lat: -2.15, lng: -62.60 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN da Amazônia', sub: 'Floresta densa no médio Tapajós (PA)', lat: -4.55, lng: -56.85 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN da Serra do Divisor', sub: 'Biodiversidade da fronteira acreana (AC)', lat: -8.35, lng: -73.45 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN Campos Amazônicos', sub: 'Transição Amazônia–Cerrado (AM/MT/RO)', lat: -8.50, lng: -61.55 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN Serra da Canastra', sub: 'Nascente do Rio São Francisco (MG)', lat: -20.25, lng: -46.55 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN Lençóis Maranhenses', sub: 'Dunas e lagoas costeiras (MA)', lat: -2.52, lng: -43.12 },
  { kind: 'parque', minZ: 2.0, emoji: '🌲', nome: 'PN do Iguaçu', sub: 'Cataratas e Mata Atlântica (PR)', lat: -25.60, lng: -54.15 }
];

// 42 Cidades e Pólos Regionais/Amazônicos (tier 1 = capitais; tier 2 = pólos regionais no zoom médio/profundo)
const BR_CITIES = [
  { nome: 'Manaus', tier: 1, lat: -3.119, lng: -60.021 },
  { nome: 'Boa Vista', tier: 1, lat: 2.823, lng: -60.675 },
  { nome: 'Macapá', tier: 1, lat: 0.034, lng: -51.066 },
  { nome: 'Belém', tier: 1, lat: -1.455, lng: -48.490 },
  { nome: 'Rio Branco', tier: 1, lat: -9.974, lng: -67.809 },
  { nome: 'Porto Velho', tier: 1, lat: -8.761, lng: -63.903 },
  { nome: 'Palmas', tier: 1, lat: -10.184, lng: -48.333 },
  { nome: 'São Luís', tier: 1, lat: -2.530, lng: -44.306 },
  { nome: 'Teresina', tier: 1, lat: -5.089, lng: -42.801 },
  { nome: 'Fortaleza', tier: 1, lat: -3.731, lng: -38.526 },
  { nome: 'Natal', tier: 1, lat: -5.794, lng: -35.211 },
  { nome: 'Recife', tier: 1, lat: -8.047, lng: -34.877 },
  { nome: 'Salvador', tier: 1, lat: -12.971, lng: -38.501 },
  { nome: 'Brasília', tier: 1, lat: -15.793, lng: -47.882 },
  { nome: 'Goiânia', tier: 1, lat: -16.686, lng: -49.264 },
  { nome: 'Cuiabá', tier: 1, lat: -15.601, lng: -56.097 },
  { nome: 'Campo Grande', tier: 1, lat: -20.469, lng: -54.620 },
  { nome: 'Belo Horizonte', tier: 1, lat: -19.916, lng: -43.934 },
  { nome: 'Vitória', tier: 1, lat: -20.315, lng: -40.312 },
  { nome: 'Rio de Janeiro', tier: 1, lat: -22.906, lng: -43.172 },
  { nome: 'São Paulo', tier: 1, lat: -23.550, lng: -46.633 },
  { nome: 'Curitiba', tier: 1, lat: -25.428, lng: -49.273 },
  { nome: 'Florianópolis', tier: 1, lat: -27.595, lng: -48.548 },
  { nome: 'Porto Alegre', tier: 1, lat: -30.034, lng: -51.217 },
  // Pólos amazônicos, pantaneiros e regionais (tier 2)
  { nome: 'São Gabriel da Cachoeira', tier: 2, lat: -0.130, lng: -67.089 },
  { nome: 'Tabatinga', tier: 2, lat: -4.252, lng: -69.938 },
  { nome: 'Tefé', tier: 2, lat: -3.354, lng: -64.711 },
  { nome: 'Lábrea', tier: 2, lat: -7.258, lng: -64.797 },
  { nome: 'Humaitá', tier: 2, lat: -7.506, lng: -63.020 },
  { nome: 'Cruzeiro do Sul', tier: 2, lat: -7.631, lng: -72.670 },
  { nome: 'Santarém', tier: 2, lat: -2.443, lng: -54.708 },
  { nome: 'Itaituba', tier: 2, lat: -4.276, lng: -55.983 },
  { nome: 'Altamira', tier: 2, lat: -3.203, lng: -52.206 },
  { nome: 'São Félix do Xingu', tier: 2, lat: -6.644, lng: -51.995 },
  { nome: 'Marabá', tier: 2, lat: -5.368, lng: -49.117 },
  { nome: 'Imperatriz', tier: 2, lat: -5.526, lng: -47.491 },
  { nome: 'Alta Floresta', tier: 2, lat: -9.875, lng: -56.086 },
  { nome: 'Sinop', tier: 2, lat: -11.864, lng: -55.502 },
  { nome: 'Barra do Garças', tier: 2, lat: -15.890, lng: -52.256 },
  { nome: 'Corumbá', tier: 2, lat: -19.009, lng: -57.653 },
  { nome: 'Dourados', tier: 2, lat: -22.221, lng: -54.805 },
  { nome: 'Porto Seguro', tier: 2, lat: -16.449, lng: -39.064 }
];

const TIPO_COLORS = {
  invasao: '#ef4444', queimada: '#ff5a1f', poluicao_rio: '#38bdf8',
  fauna_flora: '#22c55e', desmatamento: '#d97706', conflito_armado: '#dc2626'
};
const TIPO_EMOJI = {
  invasao: '⚔', queimada: '🔥', poluicao_rio: '💧',
  fauna_flora: '🌿', desmatamento: '🪓', conflito_armado: '⚠'
};
const STATUS_TERRA = {
  demarcada:     { color: '#22c55e', label: 'Demarcada',     emoji: '✓', dashed: false },
  homologada:    { color: '#facc15', label: 'Homologada',    emoji: '★', dashed: false },
  nao_demarcada: { color: '#ef4444', label: 'Não demarcada', emoji: '⚠', dashed: true }
};

function fmtDist(m) {
  if (!m) return '0 m';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

function centroid(coords) {
  if (!coords || !coords.length) return [-14.235, -51.925];
  let la = 0, ln = 0;
  for (const [a, b] of coords) { la += a; ln += b; }
  return [la / coords.length, ln / coords.length];
}

const BR_STATES = (GEO?.states?.length ? GEO.states : []).map(st => {
  const lbl = unprojectFlat(st.label?.[0] ?? 500, st.label?.[1] ?? 500);
  return { ...st, rings: decodeGeoPathToLatLng(st.d), labelLL: [lbl.lat, lbl.lng] };
});

const STARS = Array.from({ length: 130 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 1.3) * 24634.6345;
  const s3 = Math.sin(i * 39.425 + 4.1) * 19532.1234;
  return {
    x: (s1 - Math.floor(s1)) * MAP_W,
    y: (s2 - Math.floor(s2)) * MAP_H,
    r: 0.5 + (s3 - Math.floor(s3)) * 1.35,
    twinkle: (i % 5) === 0
  };
});

function create(container, opts = {}) {
  const baseMode = opts.mode || 'view';
  let quickPickCb = null;
  let quickPickTipo = 'queimada';

  let theme = opts.theme || (baseMode === 'view' ? 'planeta' : 'relevo');
  let showRivers = opts.showRivers !== false;
  let showNature = opts.showNature !== false; // Relevos, Florestas, Serras e Parques ligados por padrão!
  let showOsm = opts.showOsm !== false; // Detalhes do mapa OpenStreetMap recortados ao Brasil (via cache local do servidor)

  // Zoom profundo até nível de ruas/aldeias (z=15/16)!
  let vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  const minW = 0.5;
  const maxW = MAP_W * 1.12;

  const GLOBE_CX = MAP_W / 2;
  const GLOBE_CY = MAP_H / 2;
  const GLOBE_R_BASE = 455;
  const GLOBE_R_MIN = 350;
  const GLOBE_R_MAX = 240000; // até z=15 (~50 m / ruas e aldeias no Planeta Brasil 3D!)
  let globe = { lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE };

  let animRaf = 0;
  let reliefBuf = null;
  let worldBuf = null;
  let sharpTimer = 0;
  let interacting = false;

  let data = { denuncias: [], terras: [], pontos: [], trilhas: [], vegetacao: [] };
  let picked = opts.picked || null;
  let polygonPts = Array.isArray(opts.polygonPts) ? opts.polygonPts.slice() : [];
  let polygonColor = opts.polygonColor || '#22c55e';
  let polygonDashed = !!opts.polygonDashed;
  let userGps = null;

  const isPlanet = () => theme === 'planeta';
  const activeMode = () => (quickPickCb ? 'pick' : baseMode);
  const currentZoomX = () => isPlanet() ? (globe.r / GLOBE_R_BASE) : (MAP_W / vb.w);

  function proj(lat, lng) {
    if (!isPlanet()) return projectFlat(lat, lng);
    const phi = lat * DEG, lam = lng * DEG;
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const cosPhi = Math.cos(phi), sinPhi = Math.sin(phi);
    const cosPhi0 = Math.cos(phi0), sinPhi0 = Math.sin(phi0);
    const dl = lam - lam0;
    const x = GLOBE_CX + globe.r * cosPhi * Math.sin(dl);
    const y = GLOBE_CY - globe.r * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * Math.cos(dl));
    const vis = sinPhi0 * sinPhi + cosPhi0 * cosPhi * Math.cos(dl) >= -0.02;
    return [x, y, vis];
  }

  function unproj(px, py) {
    if (!isPlanet()) return unprojectFlat(px, py);
    const dx = (px - GLOBE_CX) / globe.r;
    const dy = (GLOBE_CY - py) / globe.r;
    const rho = Math.hypot(dx, dy);
    if (rho > 0.9995) return null;
    const c = Math.asin(rho);
    const sinC = Math.sin(c), cosC = Math.cos(c);
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const sinPhi0 = Math.sin(phi0), cosPhi0 = Math.cos(phi0);
    const lat = Math.asin(Math.max(-1, Math.min(1, cosC * sinPhi0 + (rho > 1e-6 ? (dy * sinC * cosPhi0) / rho : 0)))) * RAD;
    const lng = (lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)) * RAD;
    return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
  }

  function buildRingPath(coords) {
    if (!coords || coords.length < 2) return '';
    let d = '';
    for (let i = 0; i < coords.length; i++) {
      const [x, y] = proj(coords[i][0], coords[i][1]);
      d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    return d + 'Z';
  }

  function buildLinePath(coords) {
    if (!coords || coords.length < 2) return '';
    let d = '';
    for (let i = 0; i < coords.length; i++) {
      const [x, y] = proj(coords[i][0], coords[i][1]);
      d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }
    return d;
  }

  function buildSmoothPath(coords) {
    if (!coords || coords.length < 2) return '';
    const pts = coords.map(([la, ln]) => proj(la, ln));
    if (pts.length === 2) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)} L${pts[1][0].toFixed(1)},${pts[1][1].toFixed(1)}`;
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
    return d;
  }

  container.classList.add('opy-geomap-wrap');
  container.dataset.mapTheme = theme;
  container.replaceChildren();

  const uid = 'gm' + Math.random().toString(36).slice(2, 8);

  // Canvas offscreen para renderizar textura esférica HD do Brasil e o efeito pontilhado 3D do resto do mundo!
  const texCanvas = document.createElement('canvas');
  texCanvas.width = 520;
  texCanvas.height = Math.round(520 * (MAP_H / MAP_W));
  const texCtx = texCanvas.getContext('2d');

  const worldCanvas = document.createElement('canvas');
  worldCanvas.width = 520;
  worldCanvas.height = Math.round(520 * (MAP_H / MAP_W));
  const worldCtx = worldCanvas.getContext('2d');

  const svg = svgEl('svg', {
    class: 'opy-geomap-svg',
    viewBox: `0 0 ${MAP_W} ${MAP_H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'application',
    'aria-label': 'Planeta Brasil — Mapa Territorial Próprio do Etnias'
  });

  const defs = svgEl('defs');

  const spaceGrad = svgEl('radialGradient', { id: `${uid}-space`, cx: '50%', cy: '50%', r: '65%' });
  spaceGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#0b1e36' }),
    svgEl('stop', { offset: '58%', 'stop-color': '#050d1a' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#02050b' })
  );
  const globeOcean = svgEl('radialGradient', { id: `${uid}-globe-ocean`, cx: '36%', cy: '32%', r: '68%' });
  globeOcean.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#10446e' }),
    svgEl('stop', { offset: '48%', 'stop-color': '#082746' }),
    svgEl('stop', { offset: '84%', 'stop-color': '#041428' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#020914' })
  );
  const atmoHalo = svgEl('radialGradient', { id: `${uid}-atmo`, cx: '50%', cy: '50%', r: '50%' });
  atmoHalo.append(
    svgEl('stop', { offset: '78%', 'stop-color': '#38bdf8', 'stop-opacity': '0' }),
    svgEl('stop', { offset: '90%', 'stop-color': '#22d3ee', 'stop-opacity': '0.35' }),
    svgEl('stop', { offset: '96%', 'stop-color': '#34d399', 'stop-opacity': '0.26' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#38bdf8', 'stop-opacity': '0' })
  );
  const globeShade = svgEl('radialGradient', { id: `${uid}-shade`, cx: '35%', cy: '30%', r: '68%' });
  globeShade.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.10' }),
    svgEl('stop', { offset: '58%', 'stop-color': '#000000', 'stop-opacity': '0' }),
    svgEl('stop', { offset: '86%', 'stop-color': '#020a14', 'stop-opacity': '0.32' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#01050c', 'stop-opacity': '0.70' })
  );
  const fireGrad = svgEl('radialGradient', { id: `${uid}-fire-glow`, cx: '50%', cy: '50%', r: '50%' });
  fireGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#fffbeb', 'stop-opacity': '0.98' }),
    svgEl('stop', { offset: '26%', 'stop-color': '#facc15', 'stop-opacity': '0.92' }),
    svgEl('stop', { offset: '56%', 'stop-color': '#f97316', 'stop-opacity': '0.58' }),
    svgEl('stop', { offset: '82%', 'stop-color': '#dc2626', 'stop-opacity': '0.22' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#dc2626', 'stop-opacity': '0' })
  );
  // Padrão vetorial sutil de dossel florestal + curvas de nível que aparece no zoom profundo!
  const topoPat = svgEl('pattern', { id: `${uid}-topo`, width: '28', height: '28', patternUnits: 'userSpaceOnUse' });
  topoPat.append(
    svgEl('path', { d: 'M0,14 Q7,8 14,14 T28,14', fill: 'none', stroke: '#ecfdf5', 'stroke-width': '0.5', 'stroke-opacity': '0.14' }),
    svgEl('circle', { cx: '6', cy: '6', r: '1.2', fill: '#064e3b', 'fill-opacity': '0.14' }),
    svgEl('circle', { cx: '20', cy: '21', r: '1.4', fill: '#064e3b', 'fill-opacity': '0.12' }),
    svgEl('circle', { cx: '22', cy: '7', r: '0.9', fill: '#a7f3d0', 'fill-opacity': '0.10' })
  );
  const globeClip = svgEl('clipPath', { id: `${uid}-globe-clip` });
  const globeClipCircle = svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r });
  globeClip.append(globeClipCircle);

  // Recorte dinâmico do contorno exato do Brasil no Planeta 3D (para mostrar SOMENTE o Brasil com relevo/florestas reais!)
  const brClip = svgEl('clipPath', { id: `${uid}-br-clip` });
  const brClipPath = svgEl('path', { d: '' });
  brClip.append(brClipPath);

  const oceanGrad = svgEl('radialGradient', { id: `${uid}-ocean`, cx: '58%', cy: '45%', r: '72%' });
  oceanGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#cde7f3' }),
    svgEl('stop', { offset: '55%', 'stop-color': '#a8d1e7' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#7fb4d2' })
  );
  const nightOcean = svgEl('radialGradient', { id: `${uid}-ocean-night`, cx: '55%', cy: '45%', r: '75%' });
  nightOcean.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#0b2235' }),
    svgEl('stop', { offset: '60%', 'stop-color': '#071725' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#040e18' })
  );
  const landShadow = svgEl('filter', { id: `${uid}-shadow`, x: '-6%', y: '-6%', width: '112%', height: '112%' });
  landShadow.append(svgEl('feDropShadow', { dx: '0', dy: '4', stdDeviation: '7', 'flood-color': '#092438', 'flood-opacity': '0.26' }));
  const brGlow = svgEl('filter', { id: `${uid}-br-glow`, x: '-10%', y: '-10%', width: '120%', height: '120%' });
  brGlow.append(svgEl('feDropShadow', { dx: '0', dy: '0', stdDeviation: '6', 'flood-color': '#34d399', 'flood-opacity': '0.45' }));
  const canopyPat = svgEl('pattern', { id: `${uid}-canopy`, width: '16', height: '16', patternUnits: 'userSpaceOnUse' });
  canopyPat.append(
    svgEl('circle', { cx: '4', cy: '4', r: '1.1', fill: '#174d2c', 'fill-opacity': '0.09' }),
    svgEl('circle', { cx: '12', cy: '10', r: '1.3', fill: '#174d2c', 'fill-opacity': '0.07' })
  );

  defs.append(spaceGrad, globeOcean, atmoHalo, globeShade, fireGrad, topoPat, globeClip, brClip, oceanGrad, nightOcean, landShadow, brGlow, canopyPat);
  svg.append(defs);

  // Camadas ordenadas
  const gBg = svgEl('g', { class: 'gm-layer-bg' });
  const gWorld = svgEl('g', { class: 'gm-layer-world' });
  const gRelief = svgEl('g', { class: 'gm-layer-relief' });
  const gGrid = svgEl('g', { class: 'gm-layer-grid' });
  const gStates = svgEl('g', { class: 'gm-layer-states' });
  const gRivers = svgEl('g', { class: 'gm-layer-rivers' });
  const gNature = svgEl('g', { class: 'gm-layer-nature' });
  const gCities = svgEl('g', { class: 'gm-layer-cities' });
  const gTerras = svgEl('g', { class: 'gm-layer-terras' });
  const gTrilhas = svgEl('g', { class: 'gm-layer-trilhas' });
  const gPontos = svgEl('g', { class: 'gm-layer-pontos' });
  const gVeg = svgEl('g', { class: 'gm-layer-veg' });
  const gDenuncias = svgEl('g', { class: 'gm-layer-denuncias' });
  const gAuthor = svgEl('g', { class: 'gm-layer-author' });
  const gGps = svgEl('g', { class: 'gm-layer-gps' });
  const gAtmoTop = svgEl('g', { class: 'gm-layer-atmo-top', 'pointer-events': 'none' });
  const gCompass = svgEl('g', { class: 'gm-layer-compass' });

  // Imagem SVG do globo mundial pontilhado (dither) 3D para o resto do planeta ("aguardando atualizações")
  const worldDitherImg = svgEl('image', { x: 0, y: 0, width: MAP_W, height: MAP_H, preserveAspectRatio: 'none', 'pointer-events': 'none' });
  // Imagem SVG sincronizada com a textura esférica HD do Brasil (recortada em brClip!)
  const planetTexImg = svgEl('image', { x: 0, y: 0, width: MAP_W, height: MAP_H, preserveAspectRatio: 'none', 'clip-path': `url(#${uid}-br-clip)`, 'pointer-events': 'none' });
  // Camada de blocos detalhados OpenStreetMap do Brasil (servidos via cache local do servidor, recortados em brClip!)
  const gOsmTiles = svgEl('g', { class: 'gm-layer-osm', 'clip-path': `url(#${uid}-br-clip)`, 'pointer-events': 'none' });
  const osmTileCache = new Map();
  const osmActive = () => theme === 'osm' || (isPlanet() && showOsm);

  function lng2tileX(lng, z) { return Math.floor(((lng + 180) / 360) * Math.pow(2, z)); }
  function lat2tileY(lat, z) {
    const r = lat * DEG;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z));
  }
  function tile2lng(x, z) { return (x / Math.pow(2, z)) * 360 - 180; }
  function tile2lat(y, z) {
    const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
    return Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) * RAD;
  }

  function renderOsmTiles() {
    if (!osmActive()) {
      gOsmTiles.replaceChildren();
      return;
    }
    let tz, visLatN, visLatS, visLngW, visLngE;
    if (isPlanet()) {
      tz = Math.max(4, Math.min(15, Math.round(Math.log2((2 * Math.PI * globe.r) / 256)) + 1));
      const span = Math.min(48, (MAP_W * 0.56 / globe.r) * RAD * 1.25);
      visLatN = Math.min(LAT_MAX, globe.lat0 + span);
      visLatS = Math.max(LAT_MIN, globe.lat0 - span);
      const cosLat = Math.max(0.35, Math.cos(globe.lat0 * DEG));
      visLngW = Math.max(MIN_LNG, globe.lng0 - span / cosLat);
      visLngE = Math.min(MAX_LNG, globe.lng0 + span / cosLat);
    } else {
      const worldPx = (360 / LNG_SPAN) * MAP_W * (MAP_W / vb.w);
      tz = Math.max(4, Math.min(16, Math.round(Math.log2(worldPx / 256))));
      const nw = unprojectFlat(Math.max(0, vb.x), Math.max(0, vb.y));
      const se = unprojectFlat(Math.min(MAP_W, vb.x + vb.w), Math.min(MAP_H, vb.y + vb.h));
      visLatN = Math.min(LAT_MAX, nw.lat);
      visLatS = Math.max(LAT_MIN, se.lat);
      visLngW = Math.max(MIN_LNG, nw.lng);
      visLngE = Math.min(MAX_LNG, se.lng);
    }
    if (visLatN <= visLatS || visLngE <= visLngW) {
      gOsmTiles.replaceChildren();
      return;
    }

    let x0, x1, y0, y1;
    while (true) {
      const maxI = Math.pow(2, tz) - 1;
      x0 = Math.max(0, Math.min(maxI, lng2tileX(visLngW, tz)));
      x1 = Math.max(0, Math.min(maxI, lng2tileX(visLngE, tz)));
      y0 = Math.max(0, Math.min(maxI, lat2tileY(visLatN, tz)));
      y1 = Math.max(0, Math.min(maxI, lat2tileY(visLatS, tz)));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 48 || tz <= 4) break;
      tz--;
    }

    const frag = document.createDocumentFragment();
    for (let tx = x0; tx <= x1; tx++) {
      const lngW = tile2lng(tx, tz);
      const lngE = tile2lng(tx + 1, tz);
      for (let ty = y0; ty <= y1; ty++) {
        const latN = tile2lat(ty, tz);
        const latS = tile2lat(ty + 1, tz);
        const [px0, py0, v0] = proj(latN, lngW);
        const [px1, py1, v1] = proj(latS, lngE);
        if (isPlanet() && v0 === false && v1 === false) continue;
        const w = px1 - px0;
        const h = py1 - py0;
        if (w <= 0.5 || h <= 0.5) continue;
        const key = `${tz}/${tx}/${ty}`;
        let img = osmTileCache.get(key);
        if (!img) {
          img = svgEl('image', {
            href: `/api/community?view=map_tile&z=${tz}&x=${tx}&y=${ty}`,
            preserveAspectRatio: 'none',
            class: 'gm-osm-tile'
          });
          osmTileCache.set(key, img);
          if (osmTileCache.size > 180) {
            const firstKey = osmTileCache.keys().next().value;
            osmTileCache.delete(firstKey);
          }
        }
        img.setAttribute('x', px0.toFixed(1));
        img.setAttribute('y', py0.toFixed(1));
        img.setAttribute('width', (w + 0.65).toFixed(1));
        img.setAttribute('height', (h + 0.65).toFixed(1));
        frag.append(img);
      }
    }
    gOsmTiles.replaceChildren(frag);
  }

  gWorld.append(gRelief, gGrid, gStates, gRivers, gNature, gCities, gTerras, gTrilhas, gPontos, gVeg, gDenuncias, gAuthor, gGps);
  svg.append(gBg, gWorld, gAtmoTop, gCompass);

  const popup = el('div', undefined, 'opy-gm-popup');
  popup.hidden = true;
  const hoverPill = el('div', '', 'opy-gm-hover');
  hoverPill.hidden = true;
  const pickBanner = el('div', '', 'opy-gm-pick-banner');
  pickBanner.hidden = true;
  const worldWaitPill = el('button', '🌐 Território em espera (expansão em breve) · 🇧🇷 Voltar ao Brasil', 'opy-gm-world-wait');
  worldWaitPill.type = 'button';
  worldWaitPill.hidden = true;
  worldWaitPill.onclick = () => resetView();

  // Barra superior
  const topBar = el('div', undefined, 'opy-gm-topbar');
  const styleSel = el('select', undefined, 'opy-gm-sel');
  styleSel.setAttribute('aria-label', 'Estilo do mapa');
  [
    ['planeta', '🌍 Planeta Brasil'],
    ['osm', '🗺️ Brasil Detalhado (OSM)'],
    ['relevo', '🛰️ Satélite / Relevo'],
    ['territorial', '🌿 Biomas'],
    ['politico', '🗺️ Político'],
    ['noturno', '🌙 Floresta Noturna']
  ].forEach(([v, l]) => styleSel.append(new Option(l, v)));
  styleSel.value = theme;
  styleSel.onchange = () => {
    theme = styleSel.value;
    container.dataset.mapTheme = theme;
    if (isPlanet()) {
      globe = { lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE };
      svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
    } else {
      vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
    }
    redrawAll(false);
  };

  const jumpSel = el('select', undefined, 'opy-gm-sel');
  jumpSel.setAttribute('aria-label', 'Ir para estado, relevo, floresta, rio ou território');
  const fillJump = () => {
    jumpSel.replaceChildren(new Option('Ir para…', ''));
    if (data.terras?.length) {
      const ogT = document.createElement('optgroup');
      ogT.label = 'Terras Indígenas';
      data.terras.forEach(t => ogT.append(new Option(`⚑ ${t.nome}`, `ti:${t.id}`)));
      jumpSel.append(ogT);
    }
    const ogN = document.createElement('optgroup');
    ogN.label = 'Florestas, Serras & Parques';
    BR_NATURE.forEach((n, idx) => ogN.append(new Option(`${n.emoji} ${n.nome}`, `nat:${idx}`)));
    jumpSel.append(ogN);
    const ogS = document.createElement('optgroup');
    ogS.label = 'Estados (UF)';
    BR_STATES.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).forEach(s => ogS.append(new Option(`${s.uf} · ${s.nome}`, `uf:${s.uf}`)));
    jumpSel.append(ogS);
    const ogR = document.createElement('optgroup');
    ogR.label = 'Rios principais';
    BR_RIVERS.slice(0, 12).forEach((r, idx) => ogR.append(new Option(`〰 ${r.nome}`, `rv:${idx}`)));
    jumpSel.append(ogR);
  };
  jumpSel.onchange = () => {
    const val = jumpSel.value;
    if (!val) return;
    if (val.startsWith('ti:')) {
      const t = (data.terras || []).find(x => x.id === val.slice(3));
      if (t?.coordenadas?.length) { fitCoords(t.coordenadas, 2.0); openTerraPopup(t); }
    } else if (val.startsWith('nat:')) {
      const n = BR_NATURE[Number(val.slice(4))];
      if (n) { flyTo(n.lat, n.lng, 0.14); openNaturePopup(n); }
    } else if (val.startsWith('uf:')) {
      const st = BR_STATES.find(x => x.uf === val.slice(3));
      if (st) focusState(st);
    } else if (val.startsWith('rv:')) {
      const rv = BR_RIVERS[Number(val.slice(3))];
      if (rv?.pts?.length) fitCoords(rv.pts, 1.45);
    }
    jumpSel.value = '';
  };

  const osmBtn = el('button', '🗺️ Detalhes OSM', 'opy-gm-chip');
  osmBtn.type = 'button';
  osmBtn.setAttribute('aria-pressed', String(showOsm));
  osmBtn.title = 'Alternar mapa detalhado OpenStreetMap (estradas, cidades, rios, aldeias) dentro do Planeta Brasil';
  osmBtn.onclick = () => {
    showOsm = !showOsm;
    osmBtn.setAttribute('aria-pressed', String(showOsm));
    redrawAll(false);
  };

  const natureBtn = el('button', '🏔️ Relevo & Florestas', 'opy-gm-chip');
  natureBtn.type = 'button';
  natureBtn.setAttribute('aria-pressed', String(showNature));
  natureBtn.onclick = () => {
    showNature = !showNature;
    natureBtn.setAttribute('aria-pressed', String(showNature));
    gNature.style.display = (showNature && (!isPlanet() || brazilFrontVisibility() > 0.08)) ? '' : 'none';
    if (isPlanet()) renderPlanetTexture(false);
  };

  const riversBtn = el('button', '〰 Rios', 'opy-gm-chip');
  riversBtn.type = 'button';
  riversBtn.setAttribute('aria-pressed', String(showRivers));
  riversBtn.onclick = () => {
    showRivers = !showRivers;
    riversBtn.setAttribute('aria-pressed', String(showRivers));
    gRivers.style.display = (showRivers && (!isPlanet() || brazilFrontVisibility() > 0.08)) ? '' : 'none';
  };

  topBar.append(styleSel, jumpSel, osmBtn, natureBtn, riversBtn);

  if (baseMode === 'view') {
    const searchWrap = el('div', undefined, 'opy-gm-search-wrap');
    const searchInp = el('input', undefined, 'opy-gm-search');
    searchInp.type = 'search';
    searchInp.placeholder = 'Buscar TI, serra, floresta, cidade…';
    searchInp.setAttribute('aria-label', 'Buscar Terra Indígena, floresta, serra, rio ou cidade no mapa');
    const resBox = el('div', undefined, 'opy-gm-search-res');
    resBox.hidden = true;
    const closeRes = () => { resBox.hidden = true; resBox.replaceChildren(); };
    searchInp.oninput = () => {
      const q = searchInp.value.trim().toLowerCase();
      if (q.length < 2) { closeRes(); return; }
      const hits = [];
      for (const t of data.terras || []) {
        if (`${t.nome} ${t.povo}`.toLowerCase().includes(q)) {
          hits.push({ label: `⚑ ${t.nome}`, sub: `Povo ${t.povo}`, run: () => { fitCoords(t.coordenadas, 2.0); openTerraPopup(t); } });
        }
      }
      for (const n of BR_NATURE) {
        if (`${n.nome} ${n.sub}`.toLowerCase().includes(q)) {
          hits.push({ label: `${n.emoji} ${n.nome}`, sub: n.sub, run: () => { flyTo(n.lat, n.lng, 0.14); openNaturePopup(n); } });
        }
      }
      for (const st of BR_STATES) {
        if (`${st.uf} ${st.nome} ${BIOMAS[st.bioma]?.nome || ''}`.toLowerCase().includes(q)) {
          hits.push({ label: `${st.uf} · ${st.nome}`, sub: BIOMAS[st.bioma]?.nome || st.regiao, run: () => focusState(st) });
        }
      }
      for (const ct of BR_CITIES) {
        if (ct.nome.toLowerCase().includes(q)) {
          hits.push({ label: `• ${ct.nome}`, sub: 'Cidade / pólo regional', run: () => flyTo(ct.lat, ct.lng, 0.10) });
        }
      }
      for (const rv of BR_RIVERS) {
        if (rv.nome.toLowerCase().includes(q)) {
          hits.push({ label: `〰 ${rv.nome}`, sub: 'Bacia hidrográfica', run: () => fitCoords(rv.pts, 1.45) });
        }
      }
      resBox.replaceChildren();
      if (!hits.length) {
        resBox.append(el('div', 'Nenhum território encontrado', 'opy-gm-sr-empty'));
      } else {
        hits.slice(0, 8).forEach(h => {
          const b = el('button', undefined, 'opy-gm-sr-item');
          b.type = 'button';
          b.append(el('strong', h.label), el('small', h.sub));
          b.onclick = () => { h.run(); searchInp.value = ''; closeRes(); };
          resBox.append(b);
        });
      }
      resBox.hidden = false;
    };
    searchInp.onblur = () => setTimeout(closeRes, 180);
    searchWrap.append(searchInp, resBox);
    topBar.append(searchWrap);

    if (typeof opts.onQuickFire === 'function') {
      const fireCta = el('button', '🔥 Denunciar incêndio', 'opy-gm-fire-cta');
      fireCta.type = 'button';
      fireCta.onclick = () => opts.onQuickFire();
      topBar.append(fireCta);
    }
  }

  // Controles laterais (zoom profundo + / - mais ágeis!)
  const controls = el('div', undefined, 'opy-gm-controls');
  const mkCtrl = (txt, title, fn) => {
    const b = el('button', txt, 'opy-gm-ctrl');
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.onclick = fn;
    return b;
  };
  controls.append(
    mkCtrl('+', 'Aproximar (zoom profundo até 100×)', () => zoomBy(0.62)),
    mkCtrl('−', 'Afastar', () => zoomBy(1.6)),
    mkCtrl('◎', 'Centralizar Brasil', () => resetView()),
    mkCtrl('📍', 'Minha localização (GPS)', () => locateUser())
  );
  if (baseMode === 'view') {
    controls.append(mkCtrl('⛶', 'Tela cheia', () => {
      if (document.fullscreenElement === container) document.exitFullscreen?.();
      else container.requestFullscreen?.().catch(() => {});
    }));
  }

  // Rodapé com coordenadas + escala métrica/km + nível de zoom + selo soberano
  const footBar = el('div', undefined, 'opy-gm-foot');
  const coordOut = el('span', 'Brasil · -14.20°, -53.20°', 'opy-gm-coords');
  const scaleOut = el('span', '', 'opy-gm-scale');
  const zoomOut = el('span', '🔍 1.0×', 'opy-gm-scale');
  const badgeOut = el('span', '🌍 Planeta Brasil · Etnias Nativo', 'opy-gm-badge');
  footBar.append(coordOut, scaleOut, zoomOut, badgeOut);

  container.append(svg, topBar, pickBanner, worldWaitPill, hoverPill, controls, popup, footBar);

  function brazilFrontVisibility() {
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const phiB = -14.2 * DEG, lamB = -53.2 * DEG;
    return Math.sin(phi0) * Math.sin(phiB) + Math.cos(phi0) * Math.cos(phiB) * Math.cos(lamB - lam0);
  }

  // Renderiza o resto do planeta Terra em 3D com efeito pontilhado (dither) monocromático estilo gravura orbital!
  function renderWorldDither(fast = false) {
    if (!isPlanet() || !worldBuf) {
      worldDitherImg.removeAttribute('href');
      return;
    }
    // Quando o zoom está muito profundo dentro do Brasil (> 5.5x), o mapa detalhado do Brasil cobre a tela
    if (globe.r > 2600 && brazilFrontVisibility() > 0.72) {
      worldDitherImg.removeAttribute('href');
      return;
    }
    const cw = fast ? 220 : 500;
    const ch = Math.round(cw * (MAP_H / MAP_W));
    if (worldCanvas.width !== cw || worldCanvas.height !== ch) {
      worldCanvas.width = cw;
      worldCanvas.height = ch;
    }
    const imgData = worldCtx.createImageData(cw, ch);
    const dst = new Uint32Array(imgData.data.buffer);
    const src = worldBuf.data;
    const sw = worldBuf.w, sh = worldBuf.h;

    const scaleX = MAP_W / cw, scaleY = MAP_H / ch;
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const sinPhi0 = Math.sin(phi0), cosPhi0 = Math.cos(phi0);
    const R = globe.r;

    // Cores em formato little-endian ABGR para escrita direta no Uint32Array
    const COL_BG    = 0xff090604; // preto profundo espacial/oceânico (#040609)
    const COL_DOT   = 0xffe4dcd4; // prata-claro pontilhado nos continentes (#d4dce4)
    const COL_RIM   = 0xffcfd8de; // prata atmosférica na borda do planeta
    const COL_RIVER = 0xfff5d49c; // leve veio azul-gelo em rios/lagos no dither

    const minPx = Math.max(0, Math.floor((GLOBE_CX - R) / scaleX) - 1);
    const maxPx = Math.min(cw - 1, Math.ceil((GLOBE_CX + R) / scaleX) + 1);
    const minPy = Math.max(0, Math.floor((GLOBE_CY - R) / scaleY) - 1);
    const maxPy = Math.min(ch - 1, Math.ceil((GLOBE_CY + R) / scaleY) + 1);

    for (let py = minPy; py <= maxPy; py++) {
      const svgY = (py + 0.5) * scaleY;
      const dy = (GLOBE_CY - svgY) / R;
      const dy2 = dy * dy;
      const rowOff = py * cw;
      const by = (py & 3) << 2;
      for (let px = minPx; px <= maxPx; px++) {
        const svgX = (px + 0.5) * scaleX;
        const dx = (svgX - GLOBE_CX) / R;
        const rho2 = dx * dx + dy2;
        if (rho2 >= 0.999) continue;

        const rho = Math.sqrt(rho2);
        const z = Math.sqrt(Math.max(0, 1 - rho2));
        const c = Math.asin(rho);
        const sinC = Math.sin(c), cosC = Math.cos(c);
        const sinLat = Math.max(-0.9999, Math.min(0.9999, cosC * sinPhi0 + (rho > 1e-6 ? (dy * sinC * cosPhi0) / rho : 0)));
        const lat = Math.asin(sinLat) * RAD;
        let lng = (lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)) * RAD;
        if (lng > 180) lng -= 360;
        else if (lng < -180) lng += 360;

        // Amostra equiretangular no mapa-múndi local
        const sx = Math.min(sw - 1, Math.max(0, ((lng + 180) / 360 * sw) | 0));
        const sy = Math.min(sh - 1, Math.max(0, ((90 - lat) / 180 * sh) | 0));
        const si = (sy * sw + sx) << 2;
        const r = src[si], g = src[si + 1], b = src[si + 2];

        // Hash espacial determinístico + matriz Bayer 4x4 -> pontilhado orgânico estilo gravura!
        let h = Math.imul(px + 17, 374761393) + Math.imul(py + 31, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const noise = ((h ^ (h >>> 16)) & 255) * 0.0039215686;
        const bayer = BAYER4[by | (px & 3)] * 0.0625;
        const thr = noise * 0.64 + bayer * 0.36;

        const rim = Math.pow(1 - z, 2.35);
        const isOcean = (b > r * 1.16 && b > g * 1.06 && r < 72 && g < 118);

        if (isOcean) {
          // Oceano escuro pontilhado adensando em direção à borda atmosférica do planeta (efeito Fresnel!)
          const polarRing = (Math.abs(lat) > 74 && (Math.abs(Math.round(lat)) % 3 === 0)) ? 0.32 : 0;
          const p = 0.055 + rim * 0.56 + polarRing;
          dst[rowOff + px] = p > thr ? COL_RIM : COL_BG;
        } else {
          // Continentes fora do Brasil em pontilhado prateado (modo "aguardando atualizações")
          const lum = (r * 0.299 + g * 0.587 + b * 0.114) * 0.0039215686;
          const p = 0.44 + lum * 0.44 + rim * 0.18 - (1 - z) * 0.10;
          if (p > thr) {
            const icyVein = (b > r * 0.94 && g > 84 && lum < 0.55);
            dst[rowOff + px] = icyVein ? COL_RIVER : COL_DOT;
          } else {
            dst[rowOff + px] = COL_BG;
          }
        }
      }
    }
    worldCtx.putImageData(imgData, 0, 0);
    worldDitherImg.setAttribute('href', worldCanvas.toDataURL('image/png'));
  }

  // Renderização esférica 3D pixel-a-pixel da textura HD real de florestas e relevos do Brasil!
  function renderPlanetTexture(fast = false) {
    if (!isPlanet() || !showNature || !reliefBuf || showOsm) {
      planetTexImg.removeAttribute('href');
      return;
    }
    // Resolução adaptativa: ultra-rápida (200px = ~1.5ms) durante arraste/zoom, nítida (520px) ao parar!
    const cw = fast ? 200 : 520;
    const ch = Math.round(cw * (MAP_H / MAP_W));
    if (texCanvas.width !== cw || texCanvas.height !== ch) {
      texCanvas.width = cw;
      texCanvas.height = ch;
    }
    const imgData = texCtx.createImageData(cw, ch);
    const dst = new Uint32Array(imgData.data.buffer);
    const srcU32 = reliefBuf.u32;
    const sw = reliefBuf.w, sh = reliefBuf.h;

    const scaleX = MAP_W / cw, scaleY = MAP_H / ch;
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const sinPhi0 = Math.sin(phi0), cosPhi0 = Math.cos(phi0);
    const R = globe.r;

    // Calcula bounding box projetado do Brasil para processar SOMENTE pixels onde o Brasil existe (3× mais rápido!)
    let bMinX = cw, bMaxX = 0, bMinY = ch, bMaxY = 0;
    const corners = [
      [LAT_MAX, MIN_LNG], [LAT_MAX, MAX_LNG], [LAT_MIN, MIN_LNG], [LAT_MIN, MAX_LNG],
      [-5, -74], [-5, -34], [-20, -60], [-33, -53], [5, -60]
    ];
    for (const [la, ln] of corners) {
      const [px, py] = proj(la, ln);
      const cxp = px / scaleX, cyp = py / scaleY;
      if (cxp < bMinX) bMinX = cxp;
      if (cxp > bMaxX) bMaxX = cxp;
      if (cyp < bMinY) bMinY = cyp;
      if (cyp > bMaxY) bMaxY = cyp;
    }
    const xStart = Math.max(0, Math.floor(bMinX) - 2);
    const xEnd = Math.min(cw - 1, Math.ceil(bMaxX) + 2);
    const yStart = Math.max(0, Math.floor(bMinY) - 2);
    const yEnd = Math.min(ch - 1, Math.ceil(bMaxY) + 2);

    const invLngSpan = (sw - 1) / LNG_SPAN;
    const invMySpan = (sh - 1) / MY_SPAN;

    for (let py = yStart; py <= yEnd; py++) {
      const svgY = (py + 0.5) * scaleY;
      const dy = (GLOBE_CY - svgY) / R;
      const dy2 = dy * dy;
      const rowOff = py * cw;
      for (let px = xStart; px <= xEnd; px++) {
        const svgX = (px + 0.5) * scaleX;
        const dx = (svgX - GLOBE_CX) / R;
        const rho2 = dx * dx + dy2;
        if (rho2 >= 0.999) continue;
        const rho = Math.sqrt(rho2);
        const c = Math.asin(rho);
        const sinC = Math.sin(c), cosC = Math.cos(c);
        const sinLat = Math.max(-0.9999, Math.min(0.9999, cosC * sinPhi0 + (rho > 1e-6 ? (dy * sinC * cosPhi0) / rho : 0)));
        const lat = Math.asin(sinLat) * RAD;
        if (lat > LAT_MAX || lat < LAT_MIN) continue;
        const lng = (lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)) * RAD;
        if (lng < MIN_LNG || lng > MAX_LNG) continue;

        const sx = ((lng - MIN_LNG) * invLngSpan) | 0;
        const my = Math.log(Math.tan(Math.PI / 4 + (lat * DEG) / 2));
        const sy = ((MAX_MY - my) * invMySpan) | 0;
        if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
          dst[rowOff + px] = srcU32[sy * sw + sx];
        }
      }
    }
    texCtx.putImageData(imgData, 0, 0);
    planetTexImg.setAttribute('href', texCanvas.toDataURL('image/png'));
  }

  function scheduleSharpRender() {
    if (sharpTimer) clearTimeout(sharpTimer);
    sharpTimer = setTimeout(() => {
      sharpTimer = 0;
      interacting = false;
      if (isPlanet()) {
        renderWorldDither(false);
        renderPlanetTexture(false);
      }
    }, 110);
  }

  // Inicia carregamento imediato da textura HD local e do mapa-múndi pontilhado
  loadReliefBuffer().then(buf => {
    reliefBuf = buf;
    if (buf && isPlanet() && container.isConnected) renderPlanetTexture(false);
  });
  loadWorldBuffer().then(buf => {
    worldBuf = buf;
    if (buf && isPlanet() && container.isConnected) renderWorldDither(false);
  });

  function updateScale() {
    const z = currentZoomX();
    const kmFull = isPlanet() ? (12742 * (MAP_W / (2 * globe.r))) : (4550 / z);
    const kmBar = kmFull * 0.13;
    const niceKm = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(n => n >= kmBar) || 2000;
    scaleOut.textContent = niceKm >= 1 ? `━ ${niceKm} km` : `━ ${Math.round(niceKm * 1000)} m`;
    zoomOut.textContent = `🔍 ${z >= 10 ? z.toFixed(0) : z.toFixed(1)}×`;
    badgeOut.textContent = osmActive()
      ? (isPlanet() ? '🌍 Planeta Brasil · © OpenStreetMap' : '🗺️ Brasil · © OpenStreetMap')
      : (isPlanet() ? '🌍 Planeta Brasil · Etnias Nativo' : 'Mapa Territorial Etnias · Nativo');
    osmBtn.hidden = !isPlanet();
  }

  function updateDynamicSizes() {
    const z = currentZoomX();
    const k = 1 / Math.max(1, z);
    const pinScale = isPlanet()
      ? Math.max(0.72, Math.min(1.12, Math.pow(z, 0.08)))
      : Math.max(0.04, Math.min(1.05, Math.pow(k, 0.82)));
    svg.style.setProperty('--gm-k', String(k));
    svg.style.setProperty('--gm-pin-s', String(pinScale));

    // Quando OSM está ativo no zoom >= 2x, o próprio mapa OSM já exibe cidades e nomes locais nítidos
    const hideDupCities = osmActive() && z >= 2.0;
    gCities.style.display = (!hideDupCities && z >= 1.45) ? '' : 'none';
    gCities.querySelectorAll('.gm-city-t2').forEach(n => { n.style.display = z >= 2.6 ? '' : 'none'; });

    gRivers.querySelectorAll('.gm-river-t2').forEach(n => { n.style.display = z >= 1.75 ? '' : 'none'; });
    gRivers.querySelectorAll('.gm-river-lbl').forEach(n => { n.style.display = (!hideDupCities && z >= 1.55) ? '' : 'none'; });

    gNature.style.display = (showNature && (!isPlanet() || brazilFrontVisibility() > 0.08)) ? '' : 'none';
    gNature.querySelectorAll('.gm-nat-item').forEach(n => {
      const minZ = Number(n.dataset.minZ || 1);
      n.style.display = z >= minZ ? '' : 'none';
    });

    gStates.querySelectorAll('.gm-topo-overlay').forEach(n => {
      n.style.opacity = (!osmActive() && z >= 3.2) ? '0.65' : '0';
    });

    gCompass.style.opacity = z < 2.2 ? '0.92' : '0.28';
  }

  function updateFlatViewBox() {
    vb.w = Math.max(minW, Math.min(maxW, vb.w));
    vb.h = vb.w * (MAP_H / MAP_W);
    const padX = vb.w * 0.25, padY = vb.h * 0.25;
    vb.x = Math.max(-padX, Math.min(MAP_W - vb.w + padX, vb.x));
    vb.y = Math.max(-padY, Math.min(MAP_H - vb.h + padY, vb.y));
    svg.setAttribute('viewBox', `${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    if (theme === 'osm') renderOsmTiles();
    updateScale();
    updateDynamicSizes();
  }

  function redrawAll(fast = false) {
    if (isPlanet()) {
      svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
      gWorld.setAttribute('clip-path', `url(#${uid}-globe-clip)`);
      globeClipCircle.setAttribute('r', globe.r.toFixed(1));
      drawBase(fast);
      drawData();
      updateScale();
      updateDynamicSizes();
    } else {
      gWorld.removeAttribute('clip-path');
      drawBase(false);
      drawData();
      updateFlatViewBox();
    }
  }

  function animateFlat(target, duration = 260) {
    if (animRaf) cancelAnimationFrame(animRaf);
    const start = { ...vb };
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      vb.x = start.x + (target.x - start.x) * ease;
      vb.y = start.y + (target.y - start.y) * ease;
      vb.w = start.w + (target.w - start.w) * ease;
      vb.h = vb.w * (MAP_H / MAP_W);
      updateFlatViewBox();
      if (p < 1) animRaf = requestAnimationFrame(step);
      else animRaf = 0;
    };
    animRaf = requestAnimationFrame(step);
  }

  function animateGlobe(target, duration = 360) {
    if (animRaf) cancelAnimationFrame(animRaf);
    const start = { ...globe };
    let dLng = target.lng0 - start.lng0;
    if (dLng > 180) dLng -= 360;
    if (dLng < -180) dLng += 360;
    const t0 = performance.now();
    const step = now => {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      globe.lat0 = start.lat0 + (target.lat0 - start.lat0) * ease;
      let lng = start.lng0 + dLng * ease;
      if (lng > 180) lng -= 360;
      if (lng < -180) lng += 360;
      globe.lng0 = lng;
      globe.r = start.r + (target.r - start.r) * ease;
      redrawAll(p < 1);
      if (p < 1) animRaf = requestAnimationFrame(step);
      else animRaf = 0;
    };
    animRaf = requestAnimationFrame(step);
  }

  function zoomBy(factor, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) {
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    if (isPlanet()) {
      globe.r = Math.max(GLOBE_R_MIN, Math.min(GLOBE_R_MAX, globe.r / factor));
      interacting = true;
      redrawAll(true);
      scheduleSharpRender();
      return;
    }
    const nextW = Math.max(minW, Math.min(maxW, vb.w * factor));
    const ratio = nextW / vb.w;
    vb.x = cx - (cx - vb.x) * ratio;
    vb.y = cy - (cy - vb.y) * ratio;
    vb.w = nextW;
    updateFlatViewBox();
  }

  function resetView() {
    if (isPlanet()) { animateGlobe({ lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE }); return; }
    animateFlat({ x: 0, y: 0, w: MAP_W, h: MAP_H });
  }

  function focusState(st) {
    if (isPlanet()) {
      const [la, ln] = st.labelLL || [-14.2, -53.2];
      animateGlobe({ lat0: la, lng0: ln, r: 1650 });
      return;
    }
    if (st.bbox) fitBbox(st.bbox, 1.35);
  }

  function fitBbox(bbox, padFactor = 1.4) {
    const [minX, minY, maxX, maxY] = bbox;
    const spanX = Math.max(12, (maxX - minX) * padFactor);
    const spanY = Math.max(12, (maxY - minY) * padFactor);
    const targetW = Math.max(minW, Math.min(maxW, Math.max(spanX, spanY * (MAP_W / MAP_H))));
    const targetH = targetW * (MAP_H / MAP_W);
    animateFlat({ x: (minX + maxX) / 2 - targetW / 2, y: (minY + maxY) / 2 - targetH / 2, w: targetW, h: targetH });
  }

  function fitCoords(coords, padFactor = 1.8) {
    if (!coords || !coords.length) return resetView();
    if (isPlanet()) {
      let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
      for (const [la, ln] of coords) {
        if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
        if (ln < minLn) minLn = ln; if (ln > maxLn) maxLn = ln;
      }
      const span = Math.max(0.6, Math.max(maxLa - minLa, maxLn - minLn) * padFactor);
      const targetR = Math.max(620, Math.min(GLOBE_R_MAX, (MAP_W * 0.42) / Math.sin(Math.min(1.2, (span * DEG) / 2))));
      animateGlobe({ lat0: (minLa + maxLa) / 2, lng0: (minLn + maxLn) / 2, r: targetR });
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [la, ln] of coords) {
      const [x, y] = projectFlat(la, ln);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    fitBbox([minX, minY, maxX, maxY], padFactor);
  }

  function flyTo(lat, lng, zoomFactor = 0.16) {
    if (isPlanet()) {
      const targetR = Math.max(950, Math.min(GLOBE_R_MAX, GLOBE_R_BASE / Math.max(0.015, zoomFactor)));
      animateGlobe({ lat0: lat, lng0: lng, r: targetR });
      return;
    }
    const [x, y] = projectFlat(lat, lng);
    const targetW = Math.max(minW, Math.min(maxW, MAP_W * zoomFactor));
    const targetH = targetW * (MAP_H / MAP_W);
    animateFlat({ x: x - targetW / 2, y: y - targetH / 2, w: targetW, h: targetH });
  }

  function clientToSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const curVb = isPlanet() ? { x: 0, y: 0, w: MAP_W, h: MAP_H } : vb;
    const scale = Math.min(rect.width / curVb.w, rect.height / curVb.h);
    const renderW = curVb.w * scale;
    const renderH = curVb.h * scale;
    const offX = (rect.width - renderW) / 2;
    const offY = (rect.height - renderH) / 2;
    return {
      x: curVb.x + (clientX - rect.left - offX) / scale,
      y: curVb.y + (clientY - rect.top - offY) / scale
    };
  }

  function showPopup(lat, lng, buildFn) {
    popup.replaceChildren();
    const close = el('button', '✕', 'opy-gm-pop-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Fechar');
    close.onclick = () => { popup.hidden = true; };
    const body = el('div', undefined, 'opy-gm-pop-body');
    buildFn(body);
    popup.append(close, body);
    popup.hidden = false;
  }

  function openTerraPopup(t) {
    const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
    const meta = STATUS_TERRA[stKey] || STATUS_TERRA.nao_demarcada;
    const c = centroid(t.coordenadas);
    showPopup(c[0], c[1], body => {
      body.append(
        el('strong', t.nome),
        el('div', `Povo ${t.povo}`, 'gm-pop-sub'),
        el('span', `${meta.emoji} ${meta.label}`, 'gm-pop-pill')
      );
      body.lastChild.style.background = meta.color;
      if (t.observacoes) body.append(el('p', t.observacoes, 'gm-pop-desc'));
      const row = el('div', undefined, 'gm-pop-actions');
      const zb = el('button', '🔍 Aproximar território', 'preview-secondary cx-mini-btn');
      zb.type = 'button';
      zb.onclick = () => fitCoords(t.coordenadas, 1.7);
      row.append(zb);
      body.append(row);
    });
  }

  function openNaturePopup(n) {
    const kindLbl = n.kind === 'relevo' ? 'Relevo / Serra / Pico' : n.kind === 'parque' ? 'Parque Nacional / UC' : 'Floresta / Bioma';
    showPopup(n.lat, n.lng, body => {
      body.append(
        el('strong', `${n.emoji} ${n.nome}`),
        el('div', kindLbl, 'gm-pop-sub'),
        el('p', n.sub, 'gm-pop-desc')
      );
      const row = el('div', undefined, 'gm-pop-actions');
      const zb = el('button', '🔍 Aproximar região', 'preview-secondary cx-mini-btn');
      zb.type = 'button';
      zb.onclick = () => flyTo(n.lat, n.lng, 0.08);
      row.append(zb);
      body.append(row);
    });
  }

  function drawCompass() {
    gCompass.replaceChildren();
    const gx = 924, gy = 910;
    const g = svgEl('g', { transform: `translate(${gx},${gy})`, class: 'gm-compass' });
    g.append(
      svgEl('circle', { r: 25, class: 'gm-compass-ring' }),
      svgEl('circle', { r: 18, class: 'gm-compass-inner' }),
      svgEl('polygon', { points: '0,-21 4.8,-4 0,-8 -4.8,-4', class: 'gm-compass-n' }),
      svgEl('polygon', { points: '0,21 4.8,4 0,8 -4.8,4', class: 'gm-compass-s' }),
      svgEl('polygon', { points: '21,0 4,4.8 8,0 4,-4.8', class: 'gm-compass-s' }),
      svgEl('polygon', { points: '-21,0 -4,4.8 -8,0 -4,-4.8', class: 'gm-compass-s' }),
      svgEl('circle', { r: 2.3, class: 'gm-compass-dot' })
    );
    const nTxt = svgEl('text', { x: 0, y: -28, 'text-anchor': 'middle', class: 'gm-compass-lbl' });
    nTxt.textContent = 'N';
    g.append(nTxt);
    gCompass.append(g);
  }

  function drawBase(fast = false) {
    gBg.replaceChildren();
    gRelief.replaceChildren();
    gGrid.replaceChildren();
    gAtmoTop.replaceChildren();
    const z = currentZoomX();

    if (isPlanet()) {
      const brVis = brazilFrontVisibility();
      const showBrazil = brVis > 0.08;
      worldWaitPill.hidden = brVis > 0.35;

      // 1. Espaço cósmico escuro + estrelas + halo atmosférico + globo pontilhado 3D do resto do mundo!
      gBg.append(svgEl('rect', { x: 0, y: 0, width: MAP_W, height: MAP_H, fill: `url(#${uid}-space)` }));
      for (const s of STARS) {
        gBg.append(svgEl('circle', {
          cx: s.x.toFixed(1), cy: s.y.toFixed(1), r: s.r.toFixed(2),
          fill: '#e0f2fe', 'fill-opacity': s.twinkle ? '0.85' : '0.45',
          class: s.twinkle ? 'gm-star-twinkle' : ''
        }));
      }
      gBg.append(svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: (globe.r * 1.13).toFixed(1), fill: `url(#${uid}-atmo)` }));
      gBg.append(svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r.toFixed(1), fill: '#040609' }));
      gRelief.append(worldDitherImg);
      renderWorldDither(fast);

      // 2. Grade orbital 3D adaptativa ao nível de zoom (subdivide para 5°, 1° e 0.5° no zoom profundo!)
      const stepDeg = z > 35 ? 0.5 : z > 12 ? 1 : z > 4 ? 5 : 15;
      const halfSpan = Math.min(82, 95 / Math.max(1, z * 0.7));
      const latStart = Math.floor((globe.lat0 - halfSpan) / stepDeg) * stepDeg;
      const latEnd = Math.ceil((globe.lat0 + halfSpan) / stepDeg) * stepDeg;
      const lngStart = Math.floor((globe.lng0 - halfSpan) / stepDeg) * stepDeg;
      const lngEnd = Math.ceil((globe.lng0 + halfSpan) / stepDeg) * stepDeg;
      const segStep = Math.max(0.25, stepDeg / 3);

      for (let lat = Math.max(-75, latStart); lat <= Math.min(75, latEnd); lat += stepDeg) {
        const pts = [];
        for (let lng = lngStart; lng <= lngEnd; lng += segStep) {
          const [x, y, vis] = proj(lat, lng);
          if (vis) pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        if (pts.length > 1) gGrid.append(svgEl('path', { d: pts.join(' '), fill: 'none', class: Math.abs(lat) < 0.01 ? 'gm-globe-equator' : 'gm-globe-grid' }));
      }
      for (let lng = lngStart; lng <= lngEnd; lng += stepDeg) {
        const pts = [];
        for (let lat = Math.max(-75, latStart); lat <= Math.min(75, latEnd); lat += segStep) {
          const [x, y, vis] = proj(lat, lng);
          if (vis) pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        if (pts.length > 1) gGrid.append(svgEl('path', { d: pts.join(' '), fill: 'none', class: 'gm-globe-grid' }));
      }

      // 3. SOMENTE O BRASIL vivo e colorido em destaque sobre o planeta pontilhado!
      gStates.replaceChildren();
      if (showBrazil) {
        const allBrPaths = [];
        const baseSilGroup = svgEl('g', { filter: `url(#${uid}-br-glow)` });
        const borderGroup = svgEl('g');
        const labelGroup = svgEl('g');

        for (const st of BR_STATES) {
          let d3 = '';
          for (const ring of st.rings) d3 += buildRingPath(ring);
          if (!d3) continue;
          allBrPaths.push(d3);

          baseSilGroup.append(svgEl('path', {
            d: d3,
            fill: BIOMAS[st.bioma]?.planet || '#1e6e43',
            'pointer-events': 'none'
          }));

          const path = svgEl('path', {
            d: d3,
            fill: 'rgba(255,255,255,0.01)',
            stroke: 'rgba(220, 252, 231, 0.56)',
            'stroke-width': z > 5 ? '1.3' : '0.95',
            'vector-effect': 'non-scaling-stroke',
            class: 'gm-state gm-state-planet'
          });
          const bioName = BIOMAS[st.bioma]?.nome || st.regiao;
          path.addEventListener('pointerenter', () => {
            hoverPill.textContent = `${st.nome} (${st.uf}) · ${bioName}`;
            hoverPill.hidden = false;
          });
          path.addEventListener('pointerleave', () => { hoverPill.hidden = true; });
          borderGroup.append(path);

          borderGroup.append(svgEl('path', { d: d3, fill: `url(#${uid}-topo)`, class: 'gm-topo-overlay', 'pointer-events': 'none' }));

          const [lx, ly, lvis] = proj(st.labelLL[0], st.labelLL[1]);
          if (lvis) {
            const lbl = svgEl('text', { x: lx.toFixed(1), y: ly.toFixed(1), class: 'gm-uf-label gm-uf-planet' });
            lbl.textContent = st.uf;
            labelGroup.append(lbl);
          }
        }

        brClipPath.setAttribute('d', allBrPaths.join(' '));
        gStates.append(baseSilGroup, planetTexImg, gOsmTiles, borderGroup, labelGroup);
        renderPlanetTexture(fast);
        renderOsmTiles();
      } else {
        gOsmTiles.replaceChildren();
      }

      // 4. Borda atmosférica prateada-turquesa sobre o planeta
      gAtmoTop.append(
        svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r.toFixed(1), fill: `url(#${uid}-shade)` }),
        svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r.toFixed(1), fill: 'none', stroke: 'rgba(186, 230, 253, 0.62)', 'stroke-width': '2.2' })
      );

      // Esconde camadas brasileiras quando o Brasil gira para o lado oculto do planeta
      const brDisp = showBrazil ? '' : 'none';
      gRivers.style.display = showBrazil && showRivers ? '' : 'none';
      gNature.style.display = showBrazil && showNature ? '' : 'none';
      gTerras.style.display = brDisp;
      gTrilhas.style.display = brDisp;
      gPontos.style.display = brDisp;
      gVeg.style.display = brDisp;
      gDenuncias.style.display = brDisp;
      gAuthor.style.display = brDisp;
    } else {
      worldWaitPill.hidden = true;
      gTerras.style.display = '';
      gTrilhas.style.display = '';
      gPontos.style.display = '';
      gVeg.style.display = '';
      gDenuncias.style.display = '';
      gAuthor.style.display = '';
      // MODOS PLANOS (Brasil Detalhado OSM, Satélite/Relevo HD, Biomas, Político, Floresta Noturna)
      gBg.append(svgEl('rect', {
        x: -MAP_W, y: -MAP_H, width: MAP_W * 3, height: MAP_H * 3,
        fill: theme === 'noturno' ? `url(#${uid}-ocean-night)` : (theme === 'relevo' ? '#0f5c94' : `url(#${uid}-ocean)`)
      }));

      if (theme === 'relevo' || theme === 'noturno') {
        gRelief.append(svgEl('image', {
          href: RELIEF_URL,
          x: 0, y: 0, width: MAP_W, height: MAP_H,
          preserveAspectRatio: 'none',
          class: theme === 'noturno' ? 'gm-relief-night' : 'gm-relief-day'
        }));
      }

      const step = z > 10 ? 1 : 5;
      for (let lng = -74; lng <= -33; lng += step) {
        const [x] = projectFlat(0, lng);
        gGrid.append(svgEl('line', { x1: x, y1: 0, x2: x, y2: MAP_H, class: 'gm-grid-line' }));
      }
      for (let lat = 5; lat >= -34; lat -= step) {
        const [, y] = projectFlat(lat, -55);
        gGrid.append(svgEl('line', { x1: 0, y1: y, x2: MAP_W, y2: y, class: 'gm-grid-line' }));
      }

      gStates.replaceChildren();
      const stateGroup = svgEl('g', {
        ...(theme === 'territorial' || theme === 'politico' || theme === 'osm' ? { filter: `url(#${uid}-shadow)` } : {})
      });
      const labelGroup = svgEl('g');

      if (theme === 'osm') {
        brClipPath.setAttribute('d', BR_STATES.map(s => s.d).join(' '));
      }

      for (const st of BR_STATES) {
        const fill = theme === 'relevo' || theme === 'osm'
          ? 'rgba(255,255,255,0.02)'
          : theme === 'noturno'
            ? 'rgba(13, 48, 34, 0.44)'
            : theme === 'politico'
              ? (REGIAO_FILL[st.regiao] || '#d5dec7')
              : (BIOMAS[st.bioma]?.fill || '#c8d6b2');
        const stroke = theme === 'relevo'
          ? 'rgba(255,255,255,0.52)'
          : theme === 'osm'
            ? 'rgba(24,72,46,0.45)'
            : theme === 'noturno'
              ? 'rgba(90, 210, 155, 0.36)'
              : '#5c6b57';

        const path = svgEl('path', {
          d: st.d, fill, stroke,
          'stroke-width': theme === 'relevo' || theme === 'osm' ? '0.9' : '1.1',
          'vector-effect': 'non-scaling-stroke',
          class: 'gm-state'
        });
        const bioName = BIOMAS[st.bioma]?.nome || st.regiao;
        path.addEventListener('pointerenter', () => {
          hoverPill.textContent = `${st.nome} (${st.uf}) · ${bioName}`;
          hoverPill.hidden = false;
        });
        path.addEventListener('pointerleave', () => { hoverPill.hidden = true; });
        stateGroup.append(path);
        if (theme === 'territorial') stateGroup.append(svgEl('path', { d: st.d, fill: `url(#${uid}-canopy)`, 'pointer-events': 'none' }));
        stateGroup.append(svgEl('path', { d: st.d, fill: `url(#${uid}-topo)`, class: 'gm-topo-overlay', 'pointer-events': 'none' }));

        const [cx, cy] = st.label || [500, 500];
        const lbl = svgEl('text', { x: cx.toFixed(1), y: cy.toFixed(1), class: 'gm-uf-label' });
        lbl.textContent = st.uf;
        labelGroup.append(lbl);
      }
      if (theme === 'osm') {
        gStates.append(gOsmTiles, stateGroup, labelGroup);
        renderOsmTiles();
      } else {
        gOsmTiles.replaceChildren();
        gStates.append(stateGroup, labelGroup);
      }
    }

    // 26 Rios e Afluentes brasileiros
    gRivers.replaceChildren();
    for (const rv of BR_RIVERS) {
      const d = buildSmoothPath(rv.pts);
      const clsExtra = rv.tier === 2 ? ' gm-river-t2' : '';
      gRivers.append(svgEl('path', { d, class: 'gm-river-glow' + clsExtra, 'stroke-width': String(rv.w * 2.0), 'vector-effect': 'non-scaling-stroke' }));
      const p = svgEl('path', { d, class: 'gm-river' + clsExtra, 'stroke-width': String(rv.w), 'vector-effect': 'non-scaling-stroke' });
      const title = svgEl('title'); title.textContent = rv.nome; p.append(title);
      gRivers.append(p);

      const mid = rv.pts[Math.floor(rv.pts.length / 2)];
      const [rx, ry] = proj(mid[0], mid[1]);
      const rlbl = svgEl('text', { x: rx.toFixed(1), y: (ry - 4).toFixed(1), class: 'gm-river-lbl' + clsExtra });
      rlbl.textContent = rv.nome.replace(/^Rio /, '');
      gRivers.append(rlbl);
    }
    gRivers.style.display = (showRivers && (!isPlanet() || brazilFrontVisibility() > 0.08)) ? '' : 'none';

    // Camada de Relevos, Serras, Chapadas, Florestas e Parques Nacionais (clicável!)
    gNature.replaceChildren();
    for (const n of BR_NATURE) {
      const [x, y, vis] = proj(n.lat, n.lng);
      if (isPlanet() && vis === false) continue;
      const grp = svgEl('g', {
        class: `gm-pin-scaled gm-nat-item gm-nat-${n.kind} gm-interactive`,
        transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`
      });
      grp.dataset.minZ = String(n.minZ || 1);
      const inner = svgEl('g', { class: 'gm-pin-inner' });

      if (n.kind === 'relevo') {
        // Silhueta vetorial de montanha / serra + rótulo
        inner.append(
          svgEl('polygon', { points: '-8,4 0,-8 8,4', fill: '#a16207', stroke: '#fef9c3', 'stroke-width': 1.2 }),
          svgEl('polygon', { points: '-3,-2 0,-8 3,-2 0,-3.5', fill: '#fef9c3' })
        );
      } else if (n.kind === 'parque') {
        inner.append(
          svgEl('circle', { r: 6.5, fill: '#15803d', stroke: '#bbf7d0', 'stroke-width': 1.3 })
        );
        const em = svgEl('text', { x: 0, y: 2.8, 'text-anchor': 'middle', class: 'gm-nat-em' });
        em.textContent = '🌲';
        inner.append(em);
      } else {
        // Floresta / Ecossistema: texto estilizado cartográfico + ícone discreto
        const em = svgEl('text', { x: 0, y: -4, 'text-anchor': 'middle', class: 'gm-nat-em' });
        em.textContent = n.emoji;
        inner.append(em);
      }
      const t = svgEl('text', { x: 0, y: n.kind === 'floresta' ? 7 : 14, 'text-anchor': 'middle', class: `gm-nat-lbl gm-nat-lbl-${n.kind}` });
      t.textContent = n.nome;
      inner.append(t);
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        openNaturePopup(n);
      });
      gNature.append(grp);
    }

    // 42 Cidades & Pólos Regionais
    gCities.replaceChildren();
    for (const ct of BR_CITIES) {
      const [x, y, vis] = proj(ct.lat, ct.lng);
      if (isPlanet() && vis === false) continue;
      const grp = svgEl('g', { class: `gm-pin-scaled gm-city${ct.tier === 2 ? ' gm-city-t2' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(svgEl('circle', { r: ct.tier === 1 ? 3.2 : 2.3, class: 'gm-city-dot' }));
      const t = svgEl('text', { x: 5.5, y: 3, class: 'gm-city-label' });
      t.textContent = ct.nome;
      inner.append(t);
      grp.append(inner);
      gCities.append(grp);
    }

    drawCompass();
  }

  function drawData() {
    fillJump();

    // 1. Terras Indígenas
    gTerras.replaceChildren();
    for (const t of data.terras || []) {
      if (!Array.isArray(t.coordenadas) || t.coordenadas.length < 3) continue;
      const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
      const meta = STATUS_TERRA[stKey] || STATUS_TERRA.nao_demarcada;
      const d = buildRingPath(t.coordenadas);
      const poly = svgEl('path', {
        d, fill: meta.color,
        'fill-opacity': isPlanet() ? '0.28' : (theme === 'relevo' ? '0.32' : '0.26'),
        stroke: isPlanet() || theme === 'relevo' ? '#ffffff' : meta.color,
        'stroke-width': '2.2', 'vector-effect': 'non-scaling-stroke',
        ...(meta.dashed ? { 'stroke-dasharray': '7 5' } : {}),
        class: 'gm-terra-poly gm-interactive'
      });
      const innerBorder = svgEl('path', {
        d, fill: 'none', stroke: meta.color, 'stroke-width': '1.6',
        'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none',
        ...(meta.dashed ? { 'stroke-dasharray': '7 5' } : {})
      });
      const onTerraClick = e => { if (moved) return; e.stopPropagation(); openTerraPopup(t); };
      poly.addEventListener('click', onTerraClick);
      gTerras.append(poly, innerBorder);

      const [cx, cy] = proj(...centroid(t.coordenadas));
      const marker = svgEl('g', { class: 'gm-pin-scaled gm-terra-sign gm-interactive', transform: `translate(${cx.toFixed(1)},${cy.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const labelStr = `${meta.emoji} ${t.nome.slice(0, 18)}`;
      const pillW = Math.min(138, Math.max(72, labelStr.length * 5.8 + 16));
      inner.append(
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -9, stroke: '#fff', 'stroke-width': 2.8 }),
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -9, stroke: meta.color, 'stroke-width': 1.6 }),
        svgEl('circle', { cx: 0, cy: 0, r: 3.6, fill: meta.color, stroke: '#fff', 'stroke-width': 1.4 }),
        svgEl('rect', { x: -pillW / 2, y: -27, width: pillW, height: 18, rx: 7, fill: meta.color, stroke: '#fff', 'stroke-width': 1.3 })
      );
      const txt = svgEl('text', { x: 0, y: -15, 'text-anchor': 'middle', class: 'gm-terra-txt' });
      txt.textContent = labelStr;
      inner.append(txt);
      marker.append(inner);
      marker.addEventListener('click', onTerraClick);
      gTerras.append(marker);
    }

    // 2. Trilhas GPS
    gTrilhas.replaceChildren();
    for (const tr of data.trilhas || []) {
      const pts = (tr.pontos || []).map(p => [p.lat, p.lng]);
      if (pts.length < 2) continue;
      const line = svgEl('path', {
        d: buildSmoothPath(pts),
        fill: 'none', stroke: '#10b981', 'stroke-width': 3.4,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        'stroke-dasharray': '10 6', 'vector-effect': 'non-scaling-stroke',
        class: 'gm-trilha gm-trilha-anim gm-interactive'
      });
      line.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        showPopup(pts[0][0], pts[0][1], body => {
          body.append(el('strong', `🥾 ${tr.nome}`), el('div', `${fmtDist(tr.distancia_m)} · ${pts.length} pontos GPS`, 'gm-pop-sub'));
          if (tr.descricao) body.append(el('p', tr.descricao, 'gm-pop-desc'));
        });
      });
      gTrilhas.append(line);
    }

    // 3. Pontos de Interesse
    gPontos.replaceChildren();
    for (const p of data.pontos || []) {
      const [x, y] = proj(p.latitude, p.longitude);
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-ponto-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(svgEl('circle', { r: 9.5, fill: '#d4a63a', stroke: '#ffffff', 'stroke-width': 2 }));
      const em = svgEl('text', { x: 0, y: 3.8, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = p.categoriaEmoji || '📍';
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        showPopup(p.latitude, p.longitude, body => {
          body.append(el('strong', `${p.categoriaEmoji || '📍'} ${p.nome}`), el('div', p.categoriaLabel || p.categoria, 'gm-pop-sub'));
          if (p.descricao) body.append(el('p', p.descricao, 'gm-pop-desc'));
          if (p.imagens?.length) {
            const imgs = el('div', undefined, 'gm-pop-imgs');
            p.imagens.slice(0, 3).forEach(u => { const im = el('img'); im.src = u; im.alt = p.nome; imgs.append(im); });
            body.append(imgs);
          }
        });
      });
      gPontos.append(grp);
    }

    // 4. Vegetação e Árvores
    gVeg.replaceChildren();
    for (const v of data.vegetacao || []) {
      const [x, y] = proj(v.latitude, v.longitude);
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-veg-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const bg = v.tipo === 'arvore' ? '#15803d' : '#4d8b31';
      inner.append(svgEl('path', { d: 'M0,0 C-7,-9 -11,-15 -11,-21 A11,11 0 1,1 11,-21 C11,-15 7,-9 0,0 Z', fill: bg, stroke: '#fff', 'stroke-width': 1.8 }));
      const em = svgEl('text', { x: 0, y: -17, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = v.tipo === 'arvore' ? '🌳' : '🌿';
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        if (opts.onSelectVegetacao) opts.onSelectVegetacao(v);
        showPopup(v.latitude, v.longitude, body => {
          body.append(el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`), el('div', v.especie || (v.tipo === 'arvore' ? 'Árvore' : 'Vegetação'), 'gm-pop-sub'));
          if (v.descricao) body.append(el('p', v.descricao.slice(0, 160), 'gm-pop-desc'));
        });
      });
      gVeg.append(grp);
    }

    // 5. Denúncias & Focos Térmicos Incandescentes
    gDenuncias.replaceChildren();
    for (const d of data.denuncias || []) {
      const [x, y] = proj(d.latitude, d.longitude);
      const color = TIPO_COLORS[d.tipo] || '#ef4444';
      const emoji = d.tipoEmoji || TIPO_EMOJI[d.tipo] || '⚠';
      const isFire = d.tipo === 'queimada';
      const grp = svgEl('g', { class: `gm-pin-scaled gm-den-pin gm-interactive${isFire ? ' is-fire' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });

      if (isFire) {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 28, fill: `url(#${uid}-fire-glow)`, class: 'gm-fire-aura' }),
          svgEl('circle', { cx: 0, cy: 0, r: 16, fill: 'none', stroke: '#fb923c', 'stroke-width': 2.2, class: 'gm-fire-wave' }),
          svgEl('circle', { cx: 0, cy: 0, r: 9.5, fill: '#ff5a1f', stroke: '#fef08a', 'stroke-width': 2, class: 'gm-fire-core' }),
          svgEl('circle', { cx: 0, cy: 0, r: 4, fill: '#fffbeb' })
        );
        const em = svgEl('text', { x: 0, y: -14, 'text-anchor': 'middle', class: 'gm-fire-badge' });
        em.textContent = '🔥';
        inner.append(em);
      } else {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 15, fill: color, class: 'gm-pulse-ring' }),
          svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -13, stroke: '#fff', 'stroke-width': 2.2, 'stroke-opacity': '0.85' }),
          svgEl('circle', { cx: 0, cy: 0, r: 3.5, fill: '#fff' }),
          svgEl('circle', { cx: 0, cy: -18, r: 10.5, fill: color, stroke: '#fff', 'stroke-width': 2 })
        );
        const em = svgEl('text', { x: 0, y: -14.5, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
        em.textContent = emoji;
        inner.append(em);
      }

      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        if (opts.onSelectDenuncia) opts.onSelectDenuncia(d);
        showPopup(d.latitude, d.longitude, body => {
          body.append(
            el('strong', `${emoji} ${d.tipoLabel || d.tipo}`),
            el('div', `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}${d.status === 'verificado' ? ' · ✓ Verificada' : ''}`, 'gm-pop-sub'),
            el('p', d.descricao.slice(0, 220) + (d.descricao.length > 220 ? '…' : ''), 'gm-pop-desc')
          );
          if (d.cosmovisao) body.append(el('p', `“${d.cosmovisao.slice(0, 140)}”`, 'gm-pop-cosmo'));
          if (d.imagens?.length) {
            const imgs = el('div', undefined, 'gm-pop-imgs');
            d.imagens.slice(0, 3).forEach(u => { const im = el('img'); im.src = u; im.alt = 'Registro fotográfico'; imgs.append(im); });
            body.append(imgs);
          }
        });
      });
      gDenuncias.append(grp);
    }

    drawAuthorLayer();
    drawGps();
  }

  function drawAuthorLayer() {
    gAuthor.replaceChildren();
    if (activeMode() === 'pick' && picked) {
      const [x, y] = proj(picked.lat, picked.lng);
      const isFire = (picked.tipo || quickPickTipo) === 'queimada';
      const color = TIPO_COLORS[picked.tipo] || '#ff5a1f';
      const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      if (isFire) {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 30, fill: `url(#${uid}-fire-glow)`, class: 'gm-fire-aura' }),
          svgEl('circle', { cx: 0, cy: 0, r: 18, fill: 'none', stroke: '#fde047', 'stroke-width': 2.5, class: 'gm-fire-wave' }),
          svgEl('circle', { cx: 0, cy: 0, r: 10, fill: '#ff5a1f', stroke: '#fff', 'stroke-width': 2.2 }),
          svgEl('circle', { cx: 0, cy: 0, r: 4, fill: '#fffbeb' })
        );
      } else {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 16, fill: color, class: 'gm-pulse-ring' }),
          svgEl('path', { d: 'M0,0 C-8,-10 -12,-16 -12,-22 A12,12 0 1,1 12,-22 C12,-16 8,-10 0,0 Z', fill: color, stroke: '#fff', 'stroke-width': 2.2 }),
          svgEl('circle', { cx: 0, cy: -22, r: 4.5, fill: '#fff' })
        );
      }
      grp.append(inner);
      gAuthor.append(grp);
    }
    if (baseMode === 'polygon' && polygonPts.length) {
      if (polygonPts.length >= 3) {
        const d = buildRingPath(polygonPts);
        gAuthor.append(svgEl('path', { d, fill: polygonColor, 'fill-opacity': '0.32', stroke: '#fff', 'stroke-width': 3.2, 'vector-effect': 'non-scaling-stroke' }));
        gAuthor.append(svgEl('path', { d, fill: 'none', stroke: polygonColor, 'stroke-width': 2.2, 'vector-effect': 'non-scaling-stroke', ...(polygonDashed ? { 'stroke-dasharray': '7 5' } : {}) }));
      } else if (polygonPts.length === 2) {
        gAuthor.append(svgEl('path', { d: buildLinePath(polygonPts), fill: 'none', stroke: polygonColor, 'stroke-width': 2.4, 'vector-effect': 'non-scaling-stroke' }));
      }
      polygonPts.forEach(([la, ln], i) => {
        const [x, y] = proj(la, ln);
        const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
        const inner = svgEl('g', { class: 'gm-pin-inner' });
        inner.append(svgEl('circle', { r: 7.5, fill: polygonColor, stroke: '#fff', 'stroke-width': 2 }));
        const t = svgEl('text', { x: 0, y: 3, 'text-anchor': 'middle', class: 'gm-vertex-txt' });
        t.textContent = String(i + 1);
        inner.append(t);
        grp.append(inner);
        gAuthor.append(grp);
      });
    }
  }

  function drawGps() {
    gGps.replaceChildren();
    if (!userGps) return;
    const [x, y] = proj(userGps.lat, userGps.lng);
    const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
    const inner = svgEl('g', { class: 'gm-pin-inner' });
    inner.append(
      svgEl('circle', { r: 16, fill: '#38bdf8', class: 'gm-pulse-ring' }),
      svgEl('circle', { r: 6.5, fill: '#0284c7', stroke: '#fff', 'stroke-width': 2.4 })
    );
    grp.append(inner);
    gGps.append(grp);
  }

  function locateUser() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        userGps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        drawGps();
        flyTo(userGps.lat, userGps.lng, 0.06);
        if (activeMode() === 'pick') {
          picked = { lat: userGps.lat, lng: userGps.lng, tipo: picked?.tipo || quickPickTipo || opts.pickTipo || 'queimada' };
          drawAuthorLayer();
          if (quickPickCb) quickPickCb({ lat: userGps.lat, lng: userGps.lng });
          else opts.onPick?.({ lat: userGps.lat, lng: userGps.lng });
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  // Pan / Rotação Orbital 3D + Wheel Zoom + Pinch Zoom + Duplo Clique para Zoom Profundo
  const pointers = new Map();
  let dragStart = null;
  let moved = false;
  let capturedId = null;
  let lastPinchDist = 0;

  svg.addEventListener('dblclick', e => {
    if (activeMode() !== 'view') return;
    const p = clientToSvg(e.clientX, e.clientY);
    const ll = unproj(p.x, p.y);
    if (!ll) return;
    if (isPlanet()) {
      animateGlobe({ lat0: ll.lat, lng0: ll.lng, r: Math.min(GLOBE_R_MAX, globe.r * 2.4) });
    } else {
      zoomBy(0.42, p.x, p.y);
    }
  });

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragStart = { clientX: e.clientX, clientY: e.clientY, vx: vb.x, vy: vb.y, lat0: globe.lat0, lng0: globe.lng0 };
      moved = false;
      capturedId = null;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      dragStart = null;
      moved = true;
    }
  });

  svg.addEventListener('pointermove', e => {
    const ptSvg = clientToSvg(e.clientX, e.clientY);
    const ll = unproj(ptSvg.x, ptSvg.y);
    if (ll) coordOut.textContent = `${ll.lat.toFixed(3)}°, ${ll.lng.toFixed(3)}°`;

    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinchDist > 10 && dist > 10) {
        const mid = clientToSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomBy(lastPinchDist / dist, mid.x, mid.y);
      }
      lastPinchDist = dist;
      return;
    }

    if (dragStart) {
      const dxPx = e.clientX - dragStart.clientX;
      const dyPx = e.clientY - dragStart.clientY;
      if (Math.hypot(dxPx, dyPx) > 4) {
        moved = true;
        if (capturedId === null) {
          capturedId = e.pointerId;
          svg.setPointerCapture?.(e.pointerId);
        }
      }
      if (moved) {
        if (isPlanet()) {
          // Rotação livre 360° por todo o planeta Terra!
          const sens = (55 / globe.r);
          let nextLng = dragStart.lng0 - dxPx * sens * 2.1;
          while (nextLng > 180) nextLng -= 360;
          while (nextLng < -180) nextLng += 360;
          globe.lng0 = nextLng;
          globe.lat0 = Math.max(-72, Math.min(72, dragStart.lat0 + dyPx * sens * 2.1));
          interacting = true;
          redrawAll(true);
          scheduleSharpRender();
        } else {
          const rect = svg.getBoundingClientRect();
          const scale = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
          vb.x = dragStart.vx - dxPx / scale;
          vb.y = dragStart.vy - dyPx / scale;
          updateFlatViewBox();
        }
      }
    }
  });

  const endPtr = e => {
    const wasClick = pointers.size === 1 && !moved && dragStart;
    if (capturedId === e.pointerId) {
      try { svg.releasePointerCapture?.(e.pointerId); } catch {}
      capturedId = null;
    }
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { dragStart = null; lastPinchDist = 0; }
    if (wasClick) {
      const curM = activeMode();
      const onInteractive = e.target?.closest?.('.gm-interactive');
      if (curM === 'view') {
        if (!onInteractive) popup.hidden = true;
      } else if (curM === 'pick') {
        const p = clientToSvg(e.clientX, e.clientY);
        const ll = unproj(p.x, p.y);
        if (!ll) return;
        picked = { lat: ll.lat, lng: ll.lng, tipo: picked?.tipo || quickPickTipo || opts.pickTipo || 'queimada' };
        drawAuthorLayer();
        if (quickPickCb) quickPickCb(ll);
        else opts.onPick?.(ll);
      } else if (curM === 'polygon') {
        const p = clientToSvg(e.clientX, e.clientY);
        const ll = unproj(p.x, p.y);
        if (!ll) return;
        polygonPts = [...polygonPts, [ll.lat, ll.lng]];
        drawAuthorLayer();
        opts.onPolygonChange?.(polygonPts.slice());
      }
    }
  };
  svg.addEventListener('pointerup', endPtr);
  svg.addEventListener('pointercancel', endPtr);

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const p = clientToSvg(e.clientX, e.clientY);
    zoomBy(e.deltaY > 0 ? 1.24 : 0.78, p.x, p.y);
  }, { passive: false });

  redrawAll(false);

  return {
    setData(next) { data = { ...data, ...(next || {}) }; drawData(); },
    setPicked(lat, lng, tipo) {
      picked = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng), tipo: tipo || picked?.tipo || quickPickTipo || 'queimada' } : null;
      drawAuthorLayer();
    },
    setPickTipo(tipo) { quickPickTipo = tipo || 'queimada'; if (picked) { picked.tipo = quickPickTipo; drawAuthorLayer(); } },
    startQuickPick(tipo, message, cb) {
      quickPickTipo = tipo || 'queimada';
      quickPickCb = cb;
      container.classList.add('is-quick-pick');
      pickBanner.textContent = message || '🔥 Clique no Planeta Brasil para marcar o local do incêndio';
      pickBanner.hidden = false;
      popup.hidden = true;
    },
    stopQuickPick() {
      quickPickCb = null; picked = null;
      container.classList.remove('is-quick-pick');
      pickBanner.hidden = true;
      drawAuthorLayer();
    },
    setPolygon(pts, color, dashed) {
      polygonPts = Array.isArray(pts) ? pts.slice() : [];
      if (color) polygonColor = color;
      if (dashed !== undefined) polygonDashed = !!dashed;
      drawAuthorLayer();
    },
    undoPolygonPoint() { polygonPts = polygonPts.slice(0, -1); drawAuthorLayer(); opts.onPolygonChange?.(polygonPts.slice()); },
    clearPolygon() { polygonPts = []; drawAuthorLayer(); opts.onPolygonChange?.([]); },
    flyTo, fitCoords, resetView, locateUser
  };
}

window.OpyGeoMap = { create, project: projectFlat, unproject: unprojectFlat, BR_STATES, BR_NATURE, BIOMAS, TIPO_COLORS, TIPO_EMOJI, STATUS_TERRA };
})();
