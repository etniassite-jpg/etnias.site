/* OpyGeoMap v5 — Motor de Mapa Territorial Ultra-Leve do Etnias.site
   Otimizado para 60 FPS no celular/app (toque com as pontas dos dedos + pinça real centrada nos dedos)
   <canvas> direto para o globo 3D (zero toDataURL), rAF throttling, zero filtros pesados, OSM Brasil em cache local. */
(() => {
'use strict';

const NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const RELIEF_URL = '/assets/guardiao-relief.webp?v=20261208v4';
const WORLD_URL = '/assets/guardiao-world.webp?v=20261208v7';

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

const GEO = window.OPY_BR_GEO || null;
const MUNI_CACHE = new Map();
const MUNI_INFLIGHT = new Map();
function fetchMunicipiosUf(uf) {
  const key = String(uf || '').toUpperCase();
  if (!key) return Promise.resolve([]);
  if (MUNI_CACHE.has(key)) return Promise.resolve(MUNI_CACHE.get(key));
  if (MUNI_INFLIGHT.has(key)) return MUNI_INFLIGHT.get(key);
  const p = fetch(`/api/community?view=guardiao_municipios&uf=${encodeURIComponent(key)}`, { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      const list = Array.isArray(j?.municipios) ? j.municipios : [];
      if (list.length) MUNI_CACHE.set(key, list);
      MUNI_INFLIGHT.delete(key);
      return list;
    })
    .catch(() => { MUNI_INFLIGHT.delete(key); return []; });
  MUNI_INFLIGHT.set(key, p);
  return p;
}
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

// Pré-constrói a máscara oficial do Brasil (IBGE 27 UFs) em Web Mercator (500×506 -> 0.00px de vazamento de oceano!)
const MASK_W = 500, MASK_H = Math.round(500 * (MAP_H / MAP_W));
let brMask = null;
function ensureBrMask() {
  if (brMask) return brMask;
  try {
    const c = document.createElement('canvas');
    c.width = MASK_W; c.height = MASK_H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.scale(MASK_W / MAP_W, MASK_H / MAP_H);
    ctx.fillStyle = '#ffffff';
    for (const st of GEO?.states || []) {
      if (st.d) ctx.fill(new Path2D(st.d));
    }
    const d = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
    brMask = new Uint8Array(MASK_W * MASK_H);
    for (let i = 3, p = 0; p < brMask.length; i += 4, p++) {
      if (d[i] > 128) brMask[p] = 1;
    }
  } catch {
    brMask = new Uint8Array(MASK_W * MASK_H);
  }
  return brMask;
}

function tileTouchesBrazil(latN, latS, lngW, lngE) {
  if (latN < LAT_MIN - 0.1 || latS > LAT_MAX + 0.1 || lngE < MIN_LNG - 0.1 || lngW > MAX_LNG + 0.1) return false;
  const mask = ensureBrMask();
  const x0 = Math.max(0, Math.floor(((lngW - MIN_LNG) / LNG_SPAN) * MASK_W) - 2);
  const x1 = Math.min(MASK_W - 1, Math.ceil(((lngE - MIN_LNG) / LNG_SPAN) * MASK_W) + 2);
  const y0 = Math.max(0, Math.floor(((MAX_MY - mercY(latN)) / MY_SPAN) * MASK_H) - 2);
  const y1 = Math.min(MASK_H - 1, Math.ceil(((MAX_MY - mercY(latS)) / MY_SPAN) * MASK_H) + 2);
  if (x1 < x0 || y1 < y0) return false;
  const stepX = Math.max(1, ((x1 - x0) / 14) | 0);
  const stepY = Math.max(1, ((y1 - y0) / 14) | 0);
  for (let y = y0; y <= y1; y += stepY) {
    const row = y * MASK_W;
    for (let x = x0; x <= x1; x += stepX) {
      if (mask[row + x]) return true;
    }
  }
  const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
  return !!mask[cy * MASK_W + cx];
}

// Pré-monta mosaico Web Mercator OSM z=5 só do Brasil (reprojetado pixel a pixel no globo 3D -> ZERO emendas, ZERO distorção!)
let osmOverviewState = null;
const osmOverviewListeners = new Set();
function subscribeOsmOverview(fn) {
  osmOverviewListeners.add(fn);
  if (osmOverviewState?.u32) fn(osmOverviewState);
  if (osmOverviewState) return () => osmOverviewListeners.delete(fn);

  const OW = 750, OH = Math.round(750 * (MAP_H / MAP_W));
  const c = document.createElement('canvas');
  c.width = OW; c.height = OH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#e7eedd';
  ctx.fillRect(0, 0, OW, OH);
  osmOverviewState = { w: OW, h: OH, u32: null, loaded: 0 };

  let notifyRaf = 0;
  const emit = () => {
    if (notifyRaf) return;
    notifyRaf = requestAnimationFrame(() => {
      notifyRaf = 0;
      try {
        osmOverviewState.u32 = new Uint32Array(ctx.getImageData(0, 0, OW, OH).data.buffer);
        osmOverviewListeners.forEach(cb => { try { cb(osmOverviewState); } catch {} });
      } catch {}
    });
  };

  // Preenche o fundo inicial com relevo local para nunca haver espaços vazios enquanto tiles z=5 carregam
  const baseImg = new Image();
  baseImg.decoding = 'async';
  baseImg.onload = () => {
    if (osmOverviewState.loaded === 0) {
      ctx.drawImage(baseImg, 0, 0, OW, OH);
      emit();
    }
  };
  baseImg.src = RELIEF_URL;

  const z = 5, nPow = 32;
  const xStart = Math.max(0, Math.floor(((MIN_LNG + 180) / 360) * nPow));
  const xEnd = Math.min(nPow - 1, Math.floor(((MAX_LNG + 180) / 360) * nPow));
  const yStart = Math.max(0, Math.floor(((1 - Math.log(Math.tan(LAT_MAX * DEG) + 1 / Math.cos(LAT_MAX * DEG)) / Math.PI) / 2) * nPow));
  const yEnd = Math.min(nPow - 1, Math.floor(((1 - Math.log(Math.tan(LAT_MIN * DEG) + 1 / Math.cos(LAT_MIN * DEG)) / Math.PI) / 2) * nPow));

  for (let tx = xStart; tx <= xEnd; tx++) {
    const lngW = (tx / nPow) * 360 - 180;
    const lngE = ((tx + 1) / nPow) * 360 - 180;
    for (let ty = yStart; ty <= yEnd; ty++) {
      const n0 = Math.PI - (2 * Math.PI * ty) / nPow;
      const n1 = Math.PI - (2 * Math.PI * (ty + 1)) / nPow;
      const latN = Math.atan(0.5 * (Math.exp(n0) - Math.exp(-n0))) * RAD;
      const latS = Math.atan(0.5 * (Math.exp(n1) - Math.exp(-n1))) * RAD;
      if (!tileTouchesBrazil(latN, latS, lngW, lngE)) continue;

      const dx0 = ((lngW - MIN_LNG) / LNG_SPAN) * OW;
      const dx1 = ((lngE - MIN_LNG) / LNG_SPAN) * OW;
      const dy0 = ((MAX_MY - mercY(latN)) / MY_SPAN) * OH;
      const dy1 = ((MAX_MY - mercY(latS)) / MY_SPAN) * OH;

      const tile = new Image();
      tile.decoding = 'async';
      tile.onload = () => {
        ctx.drawImage(tile, dx0, dy0, dx1 - dx0 + 0.5, dy1 - dy0 + 0.5);
        osmOverviewState.loaded++;
        emit();
      };
      tile.src = `/api/community?view=map_tile&z=${z}&x=${tx}&y=${ty}`;
    }
  }
  return () => osmOverviewListeners.delete(fn);
}

// Pré-decodifica buffers leves em memória (carregados 1 única vez por sessão!)
let worldBufReady = null, reliefBufReady = null; // já decodificados: o mapa seguinte pinta logo com eles
let worldBufPromise = null;
function loadWorldBuffer() {
  if (worldBufPromise) return worldBufPromise;
  worldBufPromise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = 720, h = 360; // compacto e ultra-rápido para mobile (2× menos memória e super suave!)
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const src = ctx.getImageData(0, 0, w, h).data;
        // Pré-calcula cor RGB já suavizada (oceano escuro + continentes meio apagados) -> 0 math pesada no loop 3D!
        const lutR = new Uint8Array(w * h);
        const lutG = new Uint8Array(w * h);
        const lutB = new Uint8Array(w * h);
        for (let i = 0, p = 0; p < w * h; i += 4, p++) {
          const r = src[i], g = src[i + 1], b = src[i + 2];
          const isOcean = (b > r * 1.16 && b > g * 1.06 && r < 72 && g < 118);
          if (isOcean) {
            lutR[p] = 10; lutG[p] = 30; lutB[p] = 52;
          } else {
            const lum = r * 0.299 + g * 0.587 + b * 0.114;
            const base = 42 + lum * 0.34;
            lutR[p] = Math.min(255, (base * 0.88 + r * 0.08) | 0);
            lutG[p] = Math.min(255, (base * 0.96 + g * 0.10) | 0);
            lutB[p] = Math.min(255, (base * 1.06 + b * 0.10) | 0);
          }
        }
        resolve(worldBufReady = { w, h, lutR, lutG, lutB });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = WORLD_URL;
  });
  return worldBufPromise;
}

let reliefBufPromise = null;
function loadReliefBuffer() {
  if (reliefBufPromise) return reliefBufPromise;
  reliefBufPromise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = 900, h = Math.round(900 * (MAP_H / MAP_W));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const id = ctx.getImageData(0, 0, w, h);
        resolve(reliefBufReady = { w, h, u32: new Uint32Array(id.data.buffer) });
      } catch { resolve(null); }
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

// Rios principais (usados apenas nos modos sem OSM; quando OSM está ativo, os rios reais de alta precisão do OSM aparecem sem linhas sobrepostas!)
const BR_RIVERS = [
  { nome: 'Rio Amazonas', w: 2.6, pts: [[-3.8, -70.1], [-3.4, -67.8], [-3.8, -64.7], [-3.2, -60.0], [-2.5, -56.7], [-2.0, -54.7], [-1.5, -52.5], [-0.4, -50.2], [0.2, -49.1]] },
  { nome: 'Rio Negro', w: 1.9, pts: [[1.9, -67.0], [0.0, -67.1], [-0.5, -64.8], [-1.5, -62.4], [-2.7, -60.8], [-3.1, -60.0]] },
  { nome: 'Rio Madeira', w: 1.9, pts: [[-10.4, -65.4], [-8.8, -63.9], [-7.5, -63.0], [-5.8, -61.3], [-4.4, -59.6], [-3.4, -58.8]] },
  { nome: 'Rio Tapajós', w: 1.8, pts: [[-11.0, -57.5], [-8.8, -57.4], [-6.2, -57.5], [-4.3, -55.9], [-2.4, -54.7]] },
  { nome: 'Rio Xingu', w: 1.8, pts: [[-13.2, -53.4], [-10.8, -53.0], [-8.2, -52.7], [-5.5, -52.6], [-3.2, -52.2], [-1.7, -51.9]] },
  { nome: 'Rio Tocantins', w: 1.7, pts: [[-14.5, -48.5], [-11.5, -48.5], [-8.5, -48.1], [-5.5, -49.1], [-3.8, -49.6], [-1.7, -49.2]] },
  { nome: 'Rio Araguaia', w: 1.5, pts: [[-17.2, -53.2], [-14.0, -51.0], [-11.0, -50.6], [-8.0, -49.3], [-5.4, -48.7]] },
  { nome: 'Rio São Francisco', w: 1.7, pts: [[-20.1, -46.4], [-17.2, -44.9], [-14.2, -43.7], [-11.0, -43.1], [-9.4, -40.5], [-9.4, -38.2], [-10.5, -36.4]] },
  { nome: 'Rio Paraná', w: 1.9, pts: [[-20.1, -51.0], [-21.5, -51.9], [-22.7, -53.1], [-24.1, -54.3], [-25.5, -54.6]] },
  { nome: 'Rio Paraguai', w: 1.5, pts: [[-15.2, -57.5], [-17.6, -57.5], [-19.0, -57.6], [-20.8, -57.9], [-22.1, -58.0]] }
];

const BR_NATURE = [
  { kind: 'relevo', minZ: 1.8, emoji: '⛰️', nome: 'Pico da Neblina', sub: '2.995 m · Ponto mais alto do Brasil (AM)', lat: 0.807, lng: -66.004 },
  { kind: 'relevo', minZ: 1.8, emoji: '⛰️', nome: 'Monte Roraima', sub: '2.810 m · Tepui sagrado (RR)', lat: 5.143, lng: -60.763 },
  { kind: 'relevo', minZ: 2.2, emoji: '⛰️', nome: 'Serra dos Carajás', sub: 'Planalto amazônico e floresta (PA)', lat: -6.06, lng: -50.18 },
  { kind: 'relevo', minZ: 2.2, emoji: '⛰️', nome: 'Chapada dos Veadeiros', sub: '1.676 m · Berço das águas do Cerrado (GO)', lat: -14.10, lng: -47.70 },
  { kind: 'relevo', minZ: 2.0, emoji: '⛰️', nome: 'Chapada Diamantina', sub: '2.033 m · Pico do Barbado (BA)', lat: -12.90, lng: -41.40 },
  { kind: 'relevo', minZ: 2.0, emoji: '⛰️', nome: 'Serra da Mantiqueira', sub: '2.798 m · Pedra da Mina (MG/SP/RJ)', lat: -22.42, lng: -44.84 },
  { kind: 'relevo', minZ: 2.0, emoji: '⛰️', nome: 'Serra do Mar', sub: 'Escarpas de Mata Atlântica (SP/PR/RJ)', lat: -23.95, lng: -46.90 },
  { kind: 'floresta', minZ: 1.4, emoji: '🌳', nome: 'Floresta Amazônica', sub: 'Maior floresta tropical do planeta', lat: -4.20, lng: -63.40 },
  { kind: 'floresta', minZ: 1.6, emoji: '🌿', nome: 'Pantanal', sub: 'Maior planície alagável do mundo (MT/MS)', lat: -17.90, lng: -56.90 },
  { kind: 'floresta', minZ: 1.6, emoji: '🌾', nome: 'Cerrado Central', sub: 'Savana biodiversa e berço de bacias', lat: -13.90, lng: -49.90 },
  { kind: 'floresta', minZ: 1.6, emoji: '🌵', nome: 'Caatinga', sub: 'Bioma exclusivamente brasileiro', lat: -9.50, lng: -40.80 },
  { kind: 'parque', minZ: 2.6, emoji: '🌲', nome: 'PN Montanhas do Tumucumaque', sub: '3,8 milhões ha de floresta protegida (AP)', lat: 1.65, lng: -53.20 },
  { kind: 'parque', minZ: 2.6, emoji: '🌲', nome: 'PN do Jaú', sub: '2,3 milhões ha · Patrimônio Natural (AM)', lat: -2.15, lng: -62.60 },
  { kind: 'parque', minZ: 2.6, emoji: '🌲', nome: 'PN da Amazônia', sub: 'Floresta densa no médio Tapajós (PA)', lat: -4.55, lng: -56.85 },
  { kind: 'parque', minZ: 2.6, emoji: '🌲', nome: 'PN do Iguaçu', sub: 'Cataratas e Mata Atlântica (PR)', lat: -25.60, lng: -54.15 }
];

const BR_CITIES = [
  { nome: 'Manaus', lat: -3.119, lng: -60.021 },
  { nome: 'Boa Vista', lat: 2.823, lng: -60.675 },
  { nome: 'Belém', lat: -1.455, lng: -48.490 },
  { nome: 'Santarém', lat: -2.443, lng: -54.708 },
  { nome: 'Altamira', lat: -3.203, lng: -52.206 },
  { nome: 'Rio Branco', lat: -9.974, lng: -67.809 },
  { nome: 'Porto Velho', lat: -8.761, lng: -63.903 },
  { nome: 'São Luís', lat: -2.530, lng: -44.306 },
  { nome: 'Fortaleza', lat: -3.731, lng: -38.526 },
  { nome: 'Recife', lat: -8.047, lng: -34.877 },
  { nome: 'Salvador', lat: -12.971, lng: -38.501 },
  { nome: 'Brasília', lat: -15.793, lng: -47.882 },
  { nome: 'Cuiabá', lat: -15.601, lng: -56.097 },
  { nome: 'Campo Grande', lat: -20.469, lng: -54.620 },
  { nome: 'Belo Horizonte', lat: -19.916, lng: -43.934 },
  { nome: 'Rio de Janeiro', lat: -22.906, lng: -43.172 },
  { nome: 'São Paulo', lat: -23.550, lng: -46.633 },
  { nome: 'Curitiba', lat: -25.428, lng: -49.273 },
  { nome: 'Porto Alegre', lat: -30.034, lng: -51.217 },
  { nome: 'São Gabriel da Cachoeira', lat: -0.130, lng: -67.089 },
  { nome: 'Tabatinga', lat: -4.252, lng: -69.938 },
  { nome: 'Itaituba', lat: -4.276, lng: -55.983 },
  { nome: 'São Félix do Xingu', lat: -6.644, lng: -51.995 },
  { nome: 'Dourados', lat: -22.221, lng: -54.805 },
  { nome: 'Corumbá', lat: -19.009, lng: -57.653 }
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

// Segunda trava (a primeira é do servidor): registro em curadoria só é desenhado para quem registrou ou modera.
const campoVisivel = x => !x.status || x.status === 'aprovado' || !!x.canDelete;

function create(container, opts = {}) {
  const baseMode = opts.mode || 'view';
  let quickPickCb = null;
  let quickPickTipo = 'queimada';

  let theme = opts.theme || 'planeta';
  let showRivers = opts.showRivers !== false;
  let showNature = opts.showNature !== false;
  let showOsm = opts.showOsm !== false;
  let showMunicipios = opts.showMunicipios === true;
  let pinnedMuniUf = '';

  // Câmera plana (Web Mercator)
  let vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  const minW = 0.12, maxW = MAP_W * 1.12;

  // Câmera 3D Planeta Brasil (zoom suave de 1× até 450× / z=16!)
  const GLOBE_CX = MAP_W / 2;
  const GLOBE_CY = MAP_H / 2;
  const GLOBE_R_BASE = 455;
  const GLOBE_R_MIN = 340;
  const GLOBE_R_MAX = 450000;
  let globe = { lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE };

  let animRaf = 0;
  let pendingRaf = 0;
  let pendingFast = false;
  let sharpTimer = 0;
  let globeRaf = 0;
  let worldBuf = worldBufReady;
  let reliefBuf = reliefBufReady;
  let osmBaseBuf = null;
  const brMaskBuf = ensureBrMask();
  const SMALL_UFS = new Set(['DF', 'SE', 'AL', 'PB', 'RN', 'PE', 'ES', 'RJ']);

  let data = { denuncias: [], terras: [], pontos: [], trilhas: [], vegetacao: [] };
  let picked = opts.picked || null;
  let polygonPts = Array.isArray(opts.polygonPts) ? opts.polygonPts.slice() : [];
  let polygonColor = opts.polygonColor || '#22c55e';
  let polygonDashed = !!opts.polygonDashed;
  let selectedVertexIdx = -1;
  let dragVertex = null;
  let userGps = null;

  function polygonAreaKm2(pts) {
    if (!Array.isArray(pts) || pts.length < 3) return 0;
    const avgLat = pts.reduce((s, p) => s + Number(p[0] || 0), 0) / pts.length;
    const kx = 111.32 * Math.cos(avgLat * DEG);
    const ky = 110.574;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [la1, ln1] = pts[i];
      const [la2, ln2] = pts[(i + 1) % pts.length];
      sum += (ln1 * kx) * (la2 * ky) - (ln2 * kx) * (la1 * ky);
    }
    return Math.abs(sum) / 2;
  }

  function formatPolygonArea(pts) {
    const km2 = polygonAreaKm2(pts);
    if (!km2) return '';
    const ha = km2 * 100;
    const haStr = ha >= 10 ? Math.round(ha).toLocaleString('pt-BR') : ha.toFixed(1).replace('.', ',');
    const kmStr = km2 >= 10 ? km2.toFixed(1).replace('.', ',') : km2.toFixed(2).replace('.', ',');
    return `${haStr} ha (${kmStr} km²)`;
  }

  let polygonUndoStack = [];
  function pushPolygonUndo() {
    polygonUndoStack.push(polygonPts.map(p => [p[0], p[1]]));
    if (polygonUndoStack.length > 20) polygonUndoStack.shift();
  }

  function scalePolygon(factor) {
    if (polygonPts.length < 3 || !Number.isFinite(factor) || factor <= 0) return;
    pushPolygonUndo();
    const cLat = polygonPts.reduce((s, p) => s + p[0], 0) / polygonPts.length;
    const cLng = polygonPts.reduce((s, p) => s + p[1], 0) / polygonPts.length;
    polygonPts = polygonPts.map(([la, ln]) => [
      Math.max(-85, Math.min(85, cLat + (la - cLat) * factor)),
      Math.max(-180, Math.min(180, cLng + (ln - cLng) * factor)),
    ]);
    drawAuthorLayer();
    opts.onPolygonChange?.(polygonPts.slice());
  }

  function smoothPolygon() {
    if (polygonPts.length < 3) return false;
    if (polygonPts.length >= 120) return false;
    pushPolygonUndo();
    const next = [];
    const n = polygonPts.length;
    for (let i = 0; i < n; i++) {
      const [la1, ln1] = polygonPts[i];
      const [la2, ln2] = polygonPts[(i + 1) % n];
      next.push([0.75 * la1 + 0.25 * la2, 0.75 * ln1 + 0.25 * ln2]);
      next.push([0.25 * la1 + 0.75 * la2, 0.25 * ln1 + 0.75 * ln2]);
    }
    polygonPts = next;
    selectedVertexIdx = -1;
    drawAuthorLayer();
    opts.onPolygonChange?.(polygonPts.slice());
    return true;
  }

  function removeSelectedVertex() {
    if (selectedVertexIdx < 0 || selectedVertexIdx >= polygonPts.length) return false;
    pushPolygonUndo();
    polygonPts = polygonPts.filter((_, i) => i !== selectedVertexIdx);
    selectedVertexIdx = -1;
    drawAuthorLayer();
    opts.onPolygonChange?.(polygonPts.slice());
    return true;
  }

  const isPlanet = () => theme === 'planeta';
  const activeMode = () => (quickPickCb ? 'pick' : baseMode);
  const osmActive = () => theme === 'osm' || (isPlanet() && showOsm);
  const currentZoomX = () => isPlanet() ? (globe.r / GLOBE_R_BASE) : (MAP_W / vb.w);

  function brazilFrontVisibility() {
    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const phiB = -14.2 * DEG, lamB = -53.2 * DEG;
    return Math.sin(phi0) * Math.sin(phiB) + Math.cos(phi0) * Math.cos(phiB) * Math.cos(lamB - lam0);
  }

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
    let lng = (lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)) * RAD;
    if (lng > 180) lng -= 360;
    else if (lng < -180) lng += 360;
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

  // <canvas> DIRETO atrás do <svg> alinhado via CSS object-fit:contain (zero toDataURL, zero ResizeObserver, zero inline styles!)
  const stageBox = el('div', undefined, 'opy-gm-stage-box');
  const bgCanvas = document.createElement('canvas');
  bgCanvas.className = 'opy-gm-canvas';
  bgCanvas.width = 500;
  bgCanvas.height = Math.round(500 * (MAP_H / MAP_W));
  const bgCtx = bgCanvas.getContext('2d', { alpha: true });

  const svg = svgEl('svg', {
    class: 'opy-geomap-svg',
    viewBox: `0 0 ${MAP_W} ${MAP_H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'application',
    'aria-label': 'Planeta Brasil — Mapa Territorial Próprio do Etnias'
  });

  const defs = svgEl('defs');
  const atmoHalo = svgEl('radialGradient', { id: `${uid}-atmo`, cx: '50%', cy: '50%', r: '50%' });
  atmoHalo.append(
    svgEl('stop', { offset: '82%', 'stop-color': '#38bdf8', 'stop-opacity': '0' }),
    svgEl('stop', { offset: '92%', 'stop-color': '#22d3ee', 'stop-opacity': '0.32' }),
    svgEl('stop', { offset: '97%', 'stop-color': '#34d399', 'stop-opacity': '0.20' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#38bdf8', 'stop-opacity': '0' })
  );
  const fireGrad = svgEl('radialGradient', { id: `${uid}-fire-glow`, cx: '50%', cy: '50%', r: '50%' });
  fireGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#fffbeb', 'stop-opacity': '0.98' }),
    svgEl('stop', { offset: '28%', 'stop-color': '#facc15', 'stop-opacity': '0.90' }),
    svgEl('stop', { offset: '58%', 'stop-color': '#f97316', 'stop-opacity': '0.56' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#dc2626', 'stop-opacity': '0' })
  );
  const oceanGrad = svgEl('radialGradient', { id: `${uid}-ocean`, cx: '58%', cy: '45%', r: '72%' });
  oceanGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#cde7f3' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#88bad6' })
  );
  const nightOcean = svgEl('radialGradient', { id: `${uid}-ocean-night`, cx: '55%', cy: '45%', r: '75%' });
  nightOcean.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#0b2235' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#040e18' })
  );

  const globeClip = svgEl('clipPath', { id: `${uid}-globe-clip` });
  const globeClipCircle = svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r });
  globeClip.append(globeClipCircle);

  const brClip = svgEl('clipPath', { id: `${uid}-br-clip` });
  const brClipPath = svgEl('path', { d: '' });
  brClip.append(brClipPath);

  defs.append(atmoHalo, fireGrad, oceanGrad, nightOcean, globeClip, brClip);
  svg.append(defs);

  // Camadas ordenadas (SEM filtros pesados feDropShadow durante pan/zoom!)
  const gBg = svgEl('g', { class: 'gm-layer-bg' });
  const gWorld = svgEl('g', { class: 'gm-layer-world' });
  const gRelief = svgEl('g', { class: 'gm-layer-relief' });
  const gGrid = svgEl('g', { class: 'gm-layer-grid' });
  const gStates = svgEl('g', { class: 'gm-layer-states' });
  const gOsmTiles = svgEl('g', { class: 'gm-layer-osm', 'clip-path': `url(#${uid}-br-clip)`, 'pointer-events': 'none' });
  const gBorders = svgEl('g', { class: 'gm-layer-borders' });
  const gMunicipios = svgEl('g', { class: 'gm-layer-municipios' });
  const gUfLabels = svgEl('g', { class: 'gm-layer-uf-labels', 'pointer-events': 'none' });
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

  gStates.append(gOsmTiles, gBorders, gMunicipios, gUfLabels);
  gWorld.append(gRelief, gGrid, gStates, gRivers, gNature, gCities, gTerras, gTrilhas, gPontos, gVeg, gDenuncias, gAuthor, gGps);
  svg.append(gBg, gWorld, gAtmoTop, gCompass);

  // Pré-cria os 27 <path> e 27 <text> dos estados UMA ÚNICA VEZ e apenas atualiza atributos `d`/`x`/`y` (zero GC!)
  const stateNodes = BR_STATES.map(st => {
    const p = svgEl('path', { class: 'gm-state', 'vector-effect': 'non-scaling-stroke' });
    const bioName = BIOMAS[st.bioma]?.nome || st.regiao;
    p.addEventListener('pointerenter', () => {
      if (window.matchMedia?.('(pointer:fine)')?.matches) {
        hoverPill.textContent = `${st.nome} (${st.uf}) · ${bioName}`;
        hoverPill.hidden = false;
      }
    });
    p.addEventListener('pointerleave', () => { hoverPill.hidden = true; });
    const lbl = svgEl('text', { class: 'gm-uf-label' });
    lbl.textContent = st.uf;
    gBorders.append(p);
    gUfLabels.append(lbl);
    return { st, p, lbl };
  });

  // Halo e borda do planeta pré-criados (zero recriação!)
  const planetHaloCircle = svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: (globe.r * 1.13).toFixed(1), fill: `url(#${uid}-atmo)` });
  const planetRimCircle = svgEl('circle', { cx: GLOBE_CX, cy: GLOBE_CY, r: globe.r.toFixed(1), fill: 'none', stroke: 'rgba(125, 211, 252, 0.56)', 'stroke-width': '2' });

  // Cache de tiles OSM
  const osmTileCache = new Map();
  let lastOsmSig = '';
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

  const GLOBE_OSM_TILE_MIN_R = 1050; // abaixo de ~2.3× o OSM Brasil é reprojetado pixel a pixel na esfera (0 emendas, 0 vazamento!); acima entra tileset z=6..15 com matriz afim exata!

  function renderOsmTiles(fast = false) {
    if (!osmActive() || (isPlanet() && (brazilFrontVisibility() <= 0.08 || globe.r < GLOBE_OSM_TILE_MIN_R))) {
      if (lastOsmSig) { gOsmTiles.replaceChildren(); lastOsmSig = ''; }
      return;
    }
    let tz, visLatN, visLatS, visLngW, visLngE;
    if (isPlanet()) {
      tz = Math.max(6, Math.min(15, Math.round(Math.log2((2 * Math.PI * globe.r) / 256)) + 1));
      if (fast && tz > 7) tz--; // durante movimento rápido dos dedos usa 1 nível abaixo -> menos blocos e resposta instantânea!
      const span = Math.min(48, (MAP_W * 0.56 / globe.r) * RAD * 1.25);
      visLatN = Math.min(LAT_MAX, globe.lat0 + span);
      visLatS = Math.max(LAT_MIN, globe.lat0 - span);
      const cosLat = Math.max(0.35, Math.cos(globe.lat0 * DEG));
      visLngW = Math.max(MIN_LNG, globe.lng0 - span / cosLat);
      visLngE = Math.min(MAX_LNG, globe.lng0 + span / cosLat);
    } else {
      const rect = svg.getBoundingClientRect();
      const boxAspect = (rect.width > 10 && rect.height > 10) ? (rect.width / rect.height) : (vb.w / vb.h);
      const vbAspect = vb.w / vb.h;
      let visX0 = vb.x, visY0 = vb.y, visW = vb.w, visH = vb.h;
      if (boxAspect > vbAspect) {
        visW = vb.h * boxAspect;
        visX0 = vb.x - (visW - vb.w) / 2;
      } else if (boxAspect < vbAspect) {
        visH = vb.w / boxAspect;
        visY0 = vb.y - (visH - vb.h) / 2;
      }
      const worldPx = (360 / LNG_SPAN) * MAP_W * (MAP_W / vb.w);
      tz = Math.max(4, Math.min(16, Math.round(Math.log2(worldPx / 256))));
      const nw = unprojectFlat(Math.max(0, visX0), Math.max(0, visY0));
      const se = unprojectFlat(Math.min(MAP_W, visX0 + visW), Math.min(MAP_H, visY0 + visH));
      visLatN = Math.min(LAT_MAX, nw.lat);
      visLatS = Math.max(LAT_MIN, se.lat);
      visLngW = Math.max(MIN_LNG, nw.lng);
      visLngE = Math.min(MAX_LNG, se.lng);
    }
    if (visLatN <= visLatS || visLngE <= visLngW) {
      gOsmTiles.replaceChildren(); lastOsmSig = ''; return;
    }

    let x0, x1, y0, y1;
    const minTz = isPlanet() ? 6 : 4;
    while (true) {
      const maxI = Math.pow(2, tz) - 1;
      x0 = Math.max(0, Math.min(maxI, lng2tileX(visLngW, tz)));
      x1 = Math.max(0, Math.min(maxI, lng2tileX(visLngE, tz)));
      y0 = Math.max(0, Math.min(maxI, lat2tileY(visLatN, tz)));
      y1 = Math.max(0, Math.min(maxI, lat2tileY(visLatS, tz)));
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 32 || tz <= minTz) break;
      tz--;
    }

    const sig = `${theme}:${tz}:${x0}:${x1}:${y0}:${y1}:${isPlanet() ? `${globe.lat0.toFixed(3)},${globe.lng0.toFixed(3)},${globe.r.toFixed(0)}` : 'flat'}`;
    if (sig === lastOsmSig) return;
    lastOsmSig = sig;

    const frag = document.createDocumentFragment();
    for (let tx = x0; tx <= x1; tx++) {
      const lngW = tile2lng(tx, tz);
      const lngE = tile2lng(tx + 1, tz);
      for (let ty = y0; ty <= y1; ty++) {
        const latN = tile2lat(ty, tz);
        const latS = tile2lat(ty + 1, tz);
        if (!tileTouchesBrazil(latN, latS, lngW, lngE)) continue;

        const key = `${tz}/${tx}/${ty}`;
        let img = osmTileCache.get(key);
        if (!img) {
          img = svgEl('image', {
            href: `/api/community?view=map_tile&z=${tz}&x=${tx}&y=${ty}`,
            preserveAspectRatio: 'none',
            class: 'gm-osm-tile'
          });
          osmTileCache.set(key, img);
          if (osmTileCache.size > 160) osmTileCache.delete(osmTileCache.keys().next().value);
        }

        if (isPlanet()) {
          const [x00, y00, v00] = proj(latN, lngW);
          const [x10, y10, v10] = proj(latN, lngE);
          const [x01, y01, v01] = proj(latS, lngW);
          if (!v00 && !v10 && !v01) continue;
          const dxX = x10 - x00, dxY = y10 - y00;
          const dyX = x01 - x00, dyY = y01 - y00;
          if (Math.hypot(dxX, dxY) < 1 || Math.hypot(dyX, dyY) < 1) continue;
          // Matriz afim exata em resolução nativa 256×256 + sobreposição de 0.6% -> ZERO fendas entre blocos!
          const a = (dxX * 1.006) / 256;
          const b = (dxY * 1.006) / 256;
          const c = (dyX * 1.006) / 256;
          const d = (dyY * 1.006) / 256;
          const e = x00 - dxX * 0.003 - dyX * 0.003;
          const f = y00 - dxY * 0.003 - dyY * 0.003;
          img.setAttribute('x', '0');
          img.setAttribute('y', '0');
          img.setAttribute('width', '256');
          img.setAttribute('height', '256');
          img.setAttribute('transform', `matrix(${a.toFixed(4)} ${b.toFixed(4)} ${c.toFixed(4)} ${d.toFixed(4)} ${e.toFixed(2)} ${f.toFixed(2)})`);
        } else {
          const [px0, py0] = projectFlat(latN, lngW);
          const [px1, py1] = projectFlat(latS, lngE);
          const w = px1 - px0, h = py1 - py0;
          if (w <= 0.01 || h <= 0.01) continue;
          img.removeAttribute('transform');
          img.setAttribute('x', px0.toFixed(4));
          img.setAttribute('y', py0.toFixed(4));
          img.setAttribute('width', (w * 1.004).toFixed(4));
          img.setAttribute('height', (h * 1.004).toFixed(4));
        }
        frag.append(img);
      }
    }
    gOsmTiles.replaceChildren(frag);
  }

  // Renderização ultra-leve DIRETA no <canvas> em tela cheia (preenche 100% do palco em retrato e paisagem, 0 cortes no zoom!)
  const canvasImgCache = new Map();
  function renderGlobeCanvas(fast = false) {
    if (!isPlanet()) {
      bgCanvas.hidden = true;
      return;
    }
    bgCanvas.hidden = false;
    const rect = stageBox.getBoundingClientRect();
    const boxW = rect.width > 20 ? rect.width : MAP_W;
    const boxH = rect.height > 20 ? rect.height : MAP_H;
    const maxDim = Math.max(boxW, boxH);
    // Fast drag: 135px (~0.8 ms -> 60 FPS); parado em visão orbital: 500px; parado em zoom alto (SVG OSM ativo): 260px
    const baseSide = fast ? 135 : (globe.r < GLOBE_OSM_TILE_MIN_R ? 500 : 260);
    const cw = Math.max(80, Math.round(baseSide * (boxW / maxDim)));
    const ch = Math.max(80, Math.round(baseSide * (boxH / maxDim)));
    if (bgCanvas.width !== cw || bgCanvas.height !== ch) {
      bgCanvas.width = cw;
      bgCanvas.height = ch;
    }
    const ck = `${cw}x${ch}`;
    let imgData = canvasImgCache.get(ck);
    if (!imgData) {
      if (canvasImgCache.size > 6) canvasImgCache.clear();
      imgData = bgCtx.createImageData(cw, ch);
      canvasImgCache.set(ck, imgData);
    }
    const dst = new Uint32Array(imgData.data.buffer);
    dst.fill(0);

    const wb = worldBuf;
    // Dentro do contorno exato do Brasil (IBGE): usa mosaico OSM reprojetado pixel a pixel (se OSM ligado) ou Relevo HD
    const brSrc = showOsm ? (osmBaseBuf?.u32 ? osmBaseBuf : reliefBuf) : (showNature ? reliefBuf : null);
    // Mapeamento matemático idêntico ao preserveAspectRatio="xMidYMid meet" do <svg> -> alinhamento 0.00px em qualquer tela!
    const svgScale = Math.min(boxW / MAP_W, boxH / MAP_H);
    const offX = (boxW - MAP_W * svgScale) / 2;
    const offY = (boxH - MAP_H * svgScale) / 2;
    const stepSvgX = boxW / (cw * svgScale);
    const stepSvgY = boxH / (ch * svgScale);
    const startSvgX = (0.5 * (boxW / cw) - offX) / svgScale;
    const startSvgY = (0.5 * (boxH / ch) - offY) / svgScale;

    const phi0 = globe.lat0 * DEG, lam0 = globe.lng0 * DEG;
    const sinPhi0 = Math.sin(phi0), cosPhi0 = Math.cos(phi0);
    const R = globe.r;

    const minPx = Math.max(0, Math.floor((GLOBE_CX - R - startSvgX) / stepSvgX) - 1);
    const maxPx = Math.min(cw - 1, Math.ceil((GLOBE_CX + R - startSvgX) / stepSvgX) + 1);
    const minPy = Math.max(0, Math.floor((GLOBE_CY - R - startSvgY) / stepSvgY) - 1);
    const maxPy = Math.min(ch - 1, Math.ceil((GLOBE_CY + R - startSvgY) / stepSvgY) + 1);

    const wW = wb ? wb.w : 0, wH = wb ? wb.h : 0;
    const lutR = wb?.lutR, lutG = wb?.lutG, lutB = wb?.lutB;
    const bW = brSrc ? brSrc.w : 0, bH = brSrc ? brSrc.h : 0, bU32 = brSrc?.u32;
    const invLngSpan = 1 / LNG_SPAN;
    const invMySpan = 1 / MY_SPAN;

    for (let py = minPy; py <= maxPy; py++) {
      const svgY = startSvgY + py * stepSvgY;
      const dy = (GLOBE_CY - svgY) / R;
      const dy2 = dy * dy;
      const rowOff = py * cw;
      for (let px = minPx; px <= maxPx; px++) {
        const svgX = startSvgX + px * stepSvgX;
        const dx = (svgX - GLOBE_CX) / R;
        const rho2 = dx * dx + dy2;
        if (rho2 >= 0.999) continue;

        const z = Math.sqrt(1 - rho2);
        const rim = (1 - z) * (1 - z);
        const shade = 0.52 + 0.48 * z;

        if (!wb && !bU32) {
          const or = (10 * shade + rim * 24) | 0;
          const og = (30 * shade + rim * 48) | 0;
          const ob = (52 * shade + rim * 64) | 0;
          dst[rowOff + px] = (255 << 24) | (ob << 16) | (og << 8) | or;
          continue;
        }

        const rho = Math.sqrt(rho2);
        const c = Math.asin(rho);
        const sinC = Math.sin(c), cosC = Math.cos(c);
        const sinLat = Math.max(-0.9999, Math.min(0.9999, cosC * sinPhi0 + (rho > 1e-6 ? (dy * sinC * cosPhi0) / rho : 0)));
        const lat = Math.asin(sinLat) * RAD;
        let lng = (lam0 + Math.atan2(dx * sinC, rho * cosPhi0 * cosC - dy * sinPhi0 * sinC)) * RAD;
        if (lng > 180) lng -= 360;
        else if (lng < -180) lng += 360;

        // Somente pixels ESTRITAMENTE dentro dos 27 estados oficiais do Brasil recebem OSM/Relevo vivo!
        if (bU32 && lat <= LAT_MAX && lat >= LAT_MIN && lng >= MIN_LNG && lng <= MAX_LNG) {
          const u = (lng - MIN_LNG) * invLngSpan;
          const rmy = Math.log(Math.tan(Math.PI / 4 + (lat * DEG) * 0.5));
          const v = (MAX_MY - rmy) * invMySpan;
          const mx = (u * (MASK_W - 1)) | 0;
          const my = (v * (MASK_H - 1)) | 0;
          if (mx >= 0 && mx < MASK_W && my >= 0 && my < MASK_H && brMaskBuf[my * MASK_W + mx]) {
            const bsx = Math.min(bW - 1, Math.max(0, (u * (bW - 1)) | 0));
            const bsy = Math.min(bH - 1, Math.max(0, (v * (bH - 1)) | 0));
            const px32 = bU32[bsy * bW + bsx];
            const sBr = 0.85 + 0.15 * z;
            const brR = ((px32 & 255) * sBr) | 0;
            const brG = (((px32 >> 8) & 255) * sBr) | 0;
            const brB = (((px32 >> 16) & 255) * sBr) | 0;
            dst[rowOff + px] = (255 << 24) | (brB << 16) | (brG << 8) | brR;
            continue;
          }
        }

        if (wb) {
          const sx = Math.min(wW - 1, Math.max(0, ((lng + 180) * 0.0027777778 * wW) | 0));
          const sy = Math.min(wH - 1, Math.max(0, ((90 - lat) * 0.0055555556 * wH) | 0));
          const idx = sy * wW + sx;
          const rr = Math.min(255, (lutR[idx] * shade + rim * 22) | 0);
          const gg = Math.min(255, (lutG[idx] * shade + rim * 40) | 0);
          const bb = Math.min(255, (lutB[idx] * shade + rim * 54) | 0);
          dst[rowOff + px] = (255 << 24) | (bb << 16) | (gg << 8) | rr;
        }
      }
    }
    bgCtx.putImageData(imgData, 0, 0);
  }

  // UI flutuante
  const popup = el('div', undefined, 'opy-gm-popup');
  popup.hidden = true;
  const hoverPill = el('div', '', 'opy-gm-hover');
  hoverPill.hidden = true;
  const pickBanner = el('div', '', 'opy-gm-pick-banner');
  pickBanner.hidden = true;
  const worldWaitPill = el('button', '🌐 Território em espera · 🇧🇷 Voltar ao Brasil', 'opy-gm-world-wait');
  worldWaitPill.type = 'button';
  worldWaitPill.hidden = true;
  worldWaitPill.onclick = () => resetView();

  // Barra superior compacta (leve no mobile!)
  const topBar = el('div', undefined, 'opy-gm-topbar');
  const styleSel = el('select', undefined, 'opy-gm-sel');
  styleSel.setAttribute('aria-label', 'Estilo do mapa');
  [
    ['planeta', '🌍 Planeta Brasil'],
    ['osm', '🗺️ Brasil'],
    ['relevo', '🛰️ Satélite'],
    ['territorial', '🌿 Biomas'],
    ['politico', '🗺️ Político'],
    ['noturno', '🌙 Noturno']
  ].forEach(([v, l]) => styleSel.append(new Option(l, v)));
  styleSel.value = theme;
  styleSel.onchange = () => {
    theme = styleSel.value;
    container.dataset.mapTheme = theme;
    lastOsmSig = '';
    if (isPlanet()) {
      globe = { lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE };
      svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
    } else {
      vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
    }
    redrawAll(false);
  };

  const jumpSel = el('select', undefined, 'opy-gm-sel');
  jumpSel.setAttribute('aria-label', 'Ir para estado, território ou serra');
  const fillJump = () => {
    jumpSel.replaceChildren(new Option('Ir para…', ''));
    jumpSel.append(new Option('🏝️ Ilha do Marajó · 16 municípios (PA)', 'marajo'));
    if (data.terras?.length) {
      const ogT = document.createElement('optgroup');
      ogT.label = 'Terras Indígenas';
      data.terras.forEach(t => ogT.append(new Option(`⚑ ${t.nome}`, `ti:${t.id}`)));
      jumpSel.append(ogT);
    }
    const ogS = document.createElement('optgroup');
    ogS.label = 'Estados (UF)';
    BR_STATES.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).forEach(s => ogS.append(new Option(`${s.uf} · ${s.nome}`, `uf:${s.uf}`)));
    jumpSel.append(ogS);
    const ogN = document.createElement('optgroup');
    ogN.label = 'Florestas, Serras & Parques';
    BR_NATURE.forEach((n, idx) => ogN.append(new Option(`${n.emoji} ${n.nome}`, `nat:${idx}`)));
    jumpSel.append(ogN);
  };
  jumpSel.onchange = () => {
    const val = jumpSel.value;
    if (!val) return;
    if (val === 'marajo') {
      showMunicipios = true;
      muniBtn.setAttribute('aria-pressed', 'true');
      pinnedMuniUf = 'PA';
      flyTo(-1.05, -49.65, 0.16);
      fetchMunicipiosUf('PA').then(() => drawMunicipios(true));
    } else if (val.startsWith('ti:')) {
      const t = (data.terras || []).find(x => x.id === val.slice(3));
      if (t?.coordenadas?.length) { fitCoords(t.coordenadas, 2.0); openTerraPopup(t); }
    } else if (val.startsWith('nat:')) {
      const n = BR_NATURE[Number(val.slice(4))];
      if (n) { flyTo(n.lat, n.lng, 0.14); openNaturePopup(n); }
    } else if (val.startsWith('uf:')) {
      const st = BR_STATES.find(x => x.uf === val.slice(3));
      if (st) {
        pinnedMuniUf = st.uf;
        focusState(st);
        if (showMunicipios) fetchMunicipiosUf(st.uf).then(() => drawMunicipios(true));
      }
    }
    jumpSel.value = '';
  };

  const osmBtn = el('button', '🗺️ Mapa', 'opy-gm-chip');
  osmBtn.type = 'button';
  osmBtn.setAttribute('aria-pressed', String(showOsm));
  osmBtn.title = 'Alternar mapa detalhado OpenStreetMap dentro do Planeta Brasil';
  osmBtn.onclick = () => {
    showOsm = !showOsm;
    osmBtn.setAttribute('aria-pressed', String(showOsm));
    lastOsmSig = '';
    redrawAll(false);
  };

  const muniBtn = el('button', '🏛️ Municípios', 'opy-gm-chip');
  muniBtn.type = 'button';
  muniBtn.setAttribute('aria-pressed', String(showMunicipios));
  muniBtn.title = 'Exibir demarcação oficial dos municípios (IBGE) ao aproximar nos estados';
  muniBtn.onclick = () => {
    showMunicipios = !showMunicipios;
    muniBtn.setAttribute('aria-pressed', String(showMunicipios));
    drawMunicipios(false);
  };

  topBar.append(styleSel, jumpSel, osmBtn, muniBtn);

  // Busca inteligente de local OU latitude/longitude em TODOS os mapas (Mapa Vivo, Denúncia, Coleta, Vegetação e Demarcação)
  const parseLatLngInput = raw => {
    const s = String(raw || '').trim();
    if (!s) return null;
    // 1. Links do Google Maps (@lat,lng, ?q=lat,lng, ?query=lat,lng ou !3dlat!4dlng)
    const mBang = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (mBang) {
      const la = Number(mBang[1]), ln = Number(mBang[2]);
      if (Math.abs(la) <= 90 && Math.abs(ln) <= 180) return { lat: la, lng: ln };
    }
    const mUrl = s.match(/(?:@|[?&](?:q|query)=)(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (mUrl) {
      const la = Number(mUrl[1]), ln = Number(mUrl[2]);
      if (Math.abs(la) <= 90 && Math.abs(ln) <= 180) return { lat: la, lng: ln };
    }
    // 2. Formato DMS do Google Maps: 3°07'08.4"S 60°01'15.6"W
    const mDms = s.match(/(\d{1,2})\s*°\s*(\d{1,2})\s*['’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*["”″]?\s*([NSns])\s*[,;\s]+\s*(\d{1,3})\s*°\s*(\d{1,2})\s*['’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*["”″]?\s*([EWOewo])/);
    if (mDms) {
      let la = Number(mDms[1]) + Number(mDms[2]) / 60 + Number(mDms[3].replace(',', '.')) / 3600;
      let ln = Number(mDms[5]) + Number(mDms[6]) / 60 + Number(mDms[7].replace(',', '.')) / 3600;
      if (/s/i.test(mDms[4])) la = -la;
      if (/[wo]/i.test(mDms[8])) ln = -ln;
      if (Math.abs(la) <= 90 && Math.abs(ln) <= 180) return { lat: la, lng: ln };
    }
    // 3. Decimal com ou sem °, parênteses ou N/S/E/W: "-3.119027, -60.021731", "3.119° S, 60.021° W"
    const cleaned = s.replace(/[()]/g, '').replace(/°/g, '').trim();
    const mCard = cleaned.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*([NSns])?\s*[,;\s]+\s*(-?\d{1,3}(?:[.,]\d+)?)\s*([EWOewo])?$/);
    if (mCard) {
      let la = Number(mCard[1].replace(',', '.')), ln = Number(mCard[3].replace(',', '.'));
      if (mCard[2] && /s/i.test(mCard[2]) && la > 0) la = -la;
      if (mCard[4] && /[wo]/i.test(mCard[4]) && ln > 0) ln = -ln;
      if (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180) return { lat: la, lng: ln };
    }
    return null;
  };
  const dropFlagAt = (la, ln, zoom = 0.025) => {
    flyTo(la, ln, zoom);
    if (activeMode() === 'pick') {
      picked = { lat: la, lng: ln, tipo: picked?.tipo || (quickPickCb ? quickPickTipo : (opts.pickTipo || 'fauna_flora')) };
      drawAuthorLayer();
      if (quickPickCb) quickPickCb({ lat: la, lng: ln });
      else opts.onPick?.({ lat: la, lng: ln });
    } else if (baseMode === 'polygon') {
      showPopup(la, ln, body => {
        body.append(el('strong', `📍 ${la.toFixed(5)}°, ${ln.toFixed(5)}°`), el('div', 'Ponto exato localizado. Toque no mapa ou adicione como vértice.', 'gm-pop-sub'));
        const addBtn = el('button', '+ Adicionar como vértice', 'opy-primary');
        addBtn.type = 'button';
        addBtn.style.marginTop = '6px';
        addBtn.onclick = () => {
          polygonPts = [...polygonPts, [la, ln]];
          drawAuthorLayer();
          opts.onPolygonChange?.(polygonPts.slice());
          closePopup();
        };
        body.append(addBtn);
      });
    }
  };

  {
    const searchWrap = el('div', undefined, 'opy-gm-search-wrap');
    const searchInp = el('input', undefined, 'opy-gm-search');
    searchInp.type = 'search';
    searchInp.setAttribute('form', 'opy-gm-detached');
    searchInp.placeholder = 'Buscar cidade, TI ou lat, lng…';
    searchInp.setAttribute('aria-label', 'Buscar cidade, Terra Indígena, estado ou coordenadas latitude e longitude');
    const resBox = el('div', undefined, 'opy-gm-search-res');
    resBox.hidden = true;
    const closeRes = () => { resBox.hidden = true; resBox.replaceChildren(); };
    let topHitAction = null;
    searchInp.oninput = () => {
      const raw = searchInp.value.trim();
      const q = raw.toLowerCase();
      topHitAction = null;
      if (q.length < 2) { closeRes(); return; }
      const hits = [];
      const ll = parseLatLngInput(raw);
      if (ll) {
        hits.push({
          label: `📍 Ir para ${ll.lat.toFixed(5)}°, ${ll.lng.toFixed(5)}°`,
          sub: baseMode === 'polygon' ? 'Centralizar exatamente nesta coordenada (com opção de marcar vértice)' : activeMode() === 'pick' ? 'Centralizar e fincar bandeirinha neste ponto' : 'Coordenadas GPS exatas (latitude, longitude)',
          run: () => dropFlagAt(ll.lat, ll.lng, 0.02)
        });
      }
      if (!ll) for (const t of data.terras || []) {
        if (`${t.nome} ${t.povo}`.toLowerCase().includes(q)) {
          hits.push({
            label: `⚑ ${t.nome}`,
            sub: `Povo ${t.povo}`,
            run: () => {
              fitCoords(t.coordenadas, 2.0);
              if (activeMode() === 'pick' && t.coordenadas?.length) {
                const c = centroid(t.coordenadas);
                dropFlagAt(c[0], c[1], 0.08);
              } else openTerraPopup(t);
            }
          });
        }
      }
      if (!ll && ('ilha do marajo marajó arquipelago'.includes(q) || q.includes('maraj'))) {
        hits.push({
          label: '🏝️ Ilha do Marajó · 16 municípios (PA)',
          sub: 'Demarcação oficial IBGE · Pará',
          run: () => {
            showMunicipios = true;
            muniBtn.setAttribute('aria-pressed', 'true');
            pinnedMuniUf = 'PA';
            flyTo(-1.05, -49.65, 0.16);
            fetchMunicipiosUf('PA').then(() => drawMunicipios(true));
          }
        });
      }
      if (!ll) for (const st of BR_STATES) {
        if (`${st.uf} ${st.nome}`.toLowerCase().includes(q)) {
          hits.push({
            label: `${st.uf} · ${st.nome}`,
            sub: BIOMAS[st.bioma]?.nome || st.regiao,
            run: () => {
              focusState(st);
              if (activeMode() === 'pick' && st.labelLL) dropFlagAt(st.labelLL[0], st.labelLL[1], 0.14);
            }
          });
        }
      }
      if (!ll) for (const ct of BR_CITIES) {
        if (ct.nome.toLowerCase().includes(q)) {
          hits.push({ label: `📍 ${ct.nome}`, sub: activeMode() === 'pick' ? 'Centralizar e marcar bandeirinha' : 'Cidade', run: () => dropFlagAt(ct.lat, ct.lng, 0.07) });
        }
      }
      if (!ll) for (const n of BR_NATURE) {
        if (`${n.nome} ${n.sub}`.toLowerCase().includes(q)) {
          hits.push({
            label: `${n.emoji} ${n.nome}`,
            sub: n.sub,
            run: () => {
              if (activeMode() === 'pick') dropFlagAt(n.lat, n.lng, 0.12);
              else { flyTo(n.lat, n.lng, 0.14); openNaturePopup(n); }
            }
          });
        }
      }
      resBox.replaceChildren();
      if (!hits.length) resBox.append(el('div', 'Nenhum local encontrado. Dica: digite cidade, estado ou lat, lng (ex.: -3.12, -60.02)', 'opy-gm-sr-empty'));
      else {
        topHitAction = hits[0].run;
        hits.slice(0, 7).forEach(h => {
          const b = el('button', undefined, 'opy-gm-sr-item');
          b.type = 'button';
          b.append(el('strong', h.label), el('small', h.sub));
          b.onmousedown = e => e.preventDefault();
          b.onclick = () => { h.run(); searchInp.value = ''; closeRes(); };
          resBox.append(b);
        });
      }
      resBox.hidden = false;
    };
    searchInp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const act = topHitAction || (() => {
          const parsed = parseLatLngInput(searchInp.value);
          return parsed ? () => dropFlagAt(parsed.lat, parsed.lng, 0.02) : null;
        })();
        if (act) {
          act();
          searchInp.value = '';
          closeRes();
        }
      }
    });
    searchInp.onblur = () => setTimeout(closeRes, 180);
    searchWrap.append(searchInp);
    topBar.append(searchWrap);
    container._resBox = resBox;
  }

  if (baseMode === 'view') {
    if (Array.isArray(opts.filterOptions) && typeof opts.onFilterChange === 'function') {
      const occSel = el('select', undefined, 'opy-gm-select opy-gm-occ-sel');
      occSel.setAttribute('aria-label', 'Filtrar ocorrências no mapa');
      for (const opt of opts.filterOptions) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        occSel.append(o);
      }
      occSel.value = opts.activeFilter || '';
      occSel.onchange = () => opts.onFilterChange(occSel.value);
      topBar.append(occSel);
    } else if (typeof opts.onQuickFire === 'function') {
      const fireCta = el('button', '🔥 Incêndio', 'opy-gm-fire-cta');
      fireCta.type = 'button';
      fireCta.title = 'Denunciar foco de incêndio no Planeta Brasil';
      fireCta.onclick = () => opts.onQuickFire();
      topBar.append(fireCta);
    }
  }

  // Controles grandes (44×44 px para toque confortável com as pontas dos dedos!)
  let fsBtn = null;
  const fsTarget = opts.fullscreenTarget || container;
  let fsOn = false;
  const isFs = () => fsOn;
  const paintFsBtn = () => {
    if (!fsBtn) return;
    fsBtn.textContent = fsOn ? '✕' : '⛶';
    const t = fsOn ? 'Sair da tela inteira' : 'Tela inteira';
    fsBtn.title = t; fsBtn.setAttribute('aria-label', t);
    fsBtn.setAttribute('aria-pressed', String(fsOn));
  };
  const fsBar = el('div', undefined, 'opy-gm-fs-bar');
  fsBar.hidden = true;
  const fsStatus = el('span', '', 'opy-gm-fs-status');
  const fsActs = el('div', undefined, 'opy-gm-fs-acts');
  const mkFsBtn = (txt, cls, fn) => {
    const b = el('button', txt, 'opy-gm-fs-btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.onclick = e => { e.stopPropagation(); fn(); };
    return b;
  };
  const syncFsBar = () => {
    fsBar.hidden = !fsOn;
    if (!fsOn) return;
    fsActs.replaceChildren();
    if (baseMode === 'polygon') {
      const areaTxt = formatPolygonArea(polygonPts);
      fsStatus.textContent = `📐 ${polygonPts.length} vértice(s)${areaTxt ? ` · ${areaTxt}` : ''} · Arraste os pontos ou "+" para ajustar`;
      fsActs.append(
        mkFsBtn('〰 Suavizar curvas', '', () => smoothPolygon()),
        mkFsBtn('➖ -10%', '', () => scalePolygon(0.9)),
        mkFsBtn('➕ +10%', '', () => scalePolygon(1.1)),
        ...(selectedVertexIdx >= 0 && selectedVertexIdx < polygonPts.length
          ? [mkFsBtn(`🗑 Remover ponto`, 'is-danger', () => removeSelectedVertex())]
          : []),
        mkFsBtn('↩ Desfazer', '', () => {
          if (polygonUndoStack.length) {
            polygonPts = polygonUndoStack.pop();
          } else {
            if (!polygonPts.length) return;
            polygonPts = polygonPts.slice(0, -1);
          }
          if (selectedVertexIdx >= polygonPts.length) selectedVertexIdx = -1;
          drawAuthorLayer();
          opts.onPolygonChange?.(polygonPts.slice());
        }),
        mkFsBtn('🧹 Limpar', 'is-danger', () => {
          polygonPts = [];
          selectedVertexIdx = -1;
          drawAuthorLayer();
          opts.onPolygonChange?.([]);
        }),
        mkFsBtn('✓ Concluir demarcação', 'is-primary', () => setFullscreen(false))
      );
    } else if (activeMode() === 'pick') {
      fsStatus.textContent = picked
        ? `🚩 Marcado: ${picked.lat.toFixed(4)}°, ${picked.lng.toFixed(4)}°`
        : '🚩 Toque no mapa para marcar com a bandeirinha';
      fsActs.append(
        mkFsBtn('📍 Meu GPS', '', () => locateUser()),
        ...(picked ? [mkFsBtn('🧹 Limpar', 'is-danger', () => { picked = null; drawAuthorLayer(); })] : []),
        mkFsBtn('✓ Confirmar local', 'is-primary', () => setFullscreen(false))
      );
    } else {
      fsStatus.textContent = '🗺️ Mapa em tela cheia · Use a busca ou toque nos marcadores';
      fsActs.append(mkFsBtn('✕ Sair da tela cheia', 'is-primary', () => setFullscreen(false)));
    }
  };
  fsBar.append(fsStatus, fsActs);

  function setFullscreen(on) {
    if (on === fsOn) return;
    fsOn = on;
    fsTarget.classList.toggle('is-gm-full', on);
    document.documentElement.classList.toggle('gm-full-lock', on);
    paintFsBtn();
    syncFsBar();
    opts.onFullscreenChange?.(on);
    if (on) {
      // Tela inteira nativa quando o aparelho permite (Android/computador); no iPhone fica a tela inteira por CSS
      if (fsTarget.requestFullscreen && !document.fullscreenElement) fsTarget.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    requestAnimationFrame(() => { lastOsmSig = ''; redrawAll(false); });
  }
  function toggleFullscreen() { setFullscreen(!fsOn); }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && fsOn) setFullscreen(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && fsOn && !document.fullscreenElement) setFullscreen(false);
  });
  const controls = el('div', undefined, 'opy-gm-controls');
  const mkCtrl = (txt, title, fn) => {
    const b = el('button', txt, 'opy-gm-ctrl');
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    b.onclick = e => { e.stopPropagation(); fn(); };
    return b;
  };
  controls.append(
    mkCtrl('+', 'Aproximar zoom', () => zoomBySmooth(0.55)),
    mkCtrl('−', 'Afastar zoom', () => zoomBySmooth(1.8)),
    mkCtrl('◎', 'Centralizar Brasil', () => resetView()),
    mkCtrl('📍', 'Minha localização (GPS)', () => locateUser())
  );
  fsBtn = mkCtrl('⛶', 'Abrir mapa completo (tela inteira)', () => toggleFullscreen());
  controls.append(fsBtn);

  const footBar = el('div', undefined, 'opy-gm-foot');
  const coordOut = el('span', 'Brasil · -14.20°, -53.20°', 'opy-gm-coords');
  const scaleOut = el('span', '', 'opy-gm-scale');
  const zoomOut = el('span', '🔍 1.0×', 'opy-gm-scale');
  // Crédito pedido pela licença ODbL dos mapas: não retirar.
  const attribOut = el('span', 'Mapa © OpenStreetMap (ODbL)', 'opy-gm-scale');
  footBar.append(coordOut, scaleOut, zoomOut, attribOut);

  const viewport = el('div', undefined, 'opy-gm-viewport');
  stageBox.append(bgCanvas, svg);
  viewport.append(stageBox, ...(container._resBox ? [container._resBox] : []), pickBanner, worldWaitPill, hoverPill, controls, popup, fsBar, footBar);
  container.append(topBar, viewport);

  function scheduleRedraw(fast = false) {
    pendingFast = pendingFast || fast;
    if (pendingRaf) return;
    pendingRaf = requestAnimationFrame(() => {
      pendingRaf = 0;
      const isFast = pendingFast;
      pendingFast = false;
      redrawAll(isFast);
    });
  }

  function scheduleSharpRender() {
    if (sharpTimer) clearTimeout(sharpTimer);
    sharpTimer = setTimeout(() => {
      sharpTimer = 0;
      if (isPlanet() && container.isConnected) {
        renderGlobeCanvas(false);
        renderOsmTiles(false);
      }
    }, 120);
  }

  // UTAC 044: só o globo mudou (textura nova ou palco redimensionado). Junta os pedidos do mesmo quadro numa pintura leve; a nítida vem a seguir.
  function scheduleGlobePaint() {
    if (globeRaf || !isPlanet() || !container.isConnected) return;
    // A nítida só se marca depois da leve: com a aba escondida o quadro atrasa, e a leve pintaria por cima da nítida.
    globeRaf = requestAnimationFrame(() => { globeRaf = 0; renderGlobeCanvas(true); scheduleSharpRender(); });
  }

  // Carregamento assíncrono em segundo plano das texturas locais + mosaico OSM Brasil z=5
  if (!worldBuf) loadWorldBuffer().then(buf => {
    worldBuf = buf;
    if (buf) scheduleGlobePaint();
  });
  if (!reliefBuf) loadReliefBuffer().then(buf => {
    reliefBuf = buf;
    if (buf) scheduleGlobePaint();
  });
  subscribeOsmOverview(buf => {
    osmBaseBuf = buf;
    if (buf?.u32 && showOsm) scheduleGlobePaint();
  });

  function updateScale() {
    const z = currentZoomX();
    const kmFull = isPlanet() ? (12742 * (MAP_W / (2 * globe.r))) : (4550 / z);
    const kmBar = kmFull * 0.13;
    const niceKm = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(n => n >= kmBar) || 2000;
    scaleOut.textContent = niceKm >= 1 ? `━ ${niceKm} km` : `━ ${Math.round(niceKm * 1000)} m`;
    zoomOut.textContent = `🔍 ${z >= 10 ? z.toFixed(0) : z.toFixed(1)}×`;
    osmBtn.hidden = !isPlanet();
  }

  function updateDynamicSizes() {
    const z = currentZoomX();
    const k = 1 / Math.max(1, z);
    const pinScale = isPlanet()
      ? Math.max(0.76, Math.min(1.12, Math.pow(z, 0.08)))
      : Math.max(0.0005, Math.min(1.05, k));
    svg.style.setProperty('--gm-k', String(k));
    svg.style.setProperty('--gm-pin-s', String(pinScale));

    const brOn = !isPlanet() || brazilFrontVisibility() > 0.08;
    const osmOn = osmActive();

    // Sem linhas azuis artificiais por cima dos rios reais do OpenStreetMap!
    gRivers.style.display = (brOn && showRivers && !osmOn) ? '' : 'none';
    // Sem nomes de cidades ou siglas de UF colidindo em cima do OpenStreetMap (OSM já desenha limpo!)
    gCities.style.display = (brOn && !osmOn && z >= 1.6) ? '' : 'none';
    gUfLabels.style.display = (brOn && !osmOn) ? '' : 'none';
    if (brOn && !osmOn) {
      for (const item of stateNodes) {
        if (SMALL_UFS.has(item.st.uf)) {
          item.lbl.style.display = z >= 1.75 ? '' : 'none';
        }
      }
    }
    // Relevos/florestas aparecem limpos a partir do zoom médio
    gNature.style.display = (brOn && showNature && z >= 1.6) ? '' : 'none';
    if (brOn && showNature && z >= 1.6) {
      gNature.querySelectorAll('.gm-nat-item').forEach(n => {
        n.style.display = z >= Number(n.dataset.minZ || 1.6) ? '' : 'none';
      });
    }
    // Placas das Terras Indígenas: no zoom 1.0x ficam compactas (só o ponto + polígono) para não poluir o Brasil; a partir de 2.0x mostram o nome completo!
    gTerras.querySelectorAll('.gm-terra-pill').forEach(n => {
      n.style.display = z >= 2.0 ? '' : 'none';
    });
    gCompass.style.opacity = z < 2.2 ? '0.88' : '0.25';
  }

  function updateFlatViewBox() {
    vb.w = Math.max(minW, Math.min(maxW, vb.w));
    vb.h = vb.w * (MAP_H / MAP_W);
    const padX = vb.w * 0.25, padY = vb.h * 0.25;
    vb.x = Math.max(-padX, Math.min(MAP_W - vb.w + padX, vb.x));
    vb.y = Math.max(-padY, Math.min(MAP_H - vb.h + padY, vb.y));
    svg.setAttribute('viewBox', `${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    if (theme === 'osm') renderOsmTiles(false);
    updateScale();
    updateDynamicSizes();
  }

  function drawBase(fast = false) {
    const z = currentZoomX();
    if (isPlanet()) {
      const brVis = brazilFrontVisibility();
      const showBrazil = brVis > 0.08;
      worldWaitPill.hidden = brVis > 0.35;

      // Fundo mínimo: só halo + aro (a esfera inteira está no <canvas> atrás!)
      if (gBg.firstChild !== planetHaloCircle) gBg.replaceChildren(planetHaloCircle);
      planetHaloCircle.setAttribute('r', (globe.r * 1.13).toFixed(1));
      if (gAtmoTop.firstChild !== planetRimCircle) gAtmoTop.replaceChildren(planetRimCircle);
      planetRimCircle.setAttribute('r', globe.r.toFixed(1));
      gRelief.replaceChildren();
      gGrid.replaceChildren(); // grade leve apenas quando não está arrastando
      if (!fast && z < 4) {
        for (let lat = -60; lat <= 60; lat += 30) {
          const pts = [];
          for (let lng = globe.lng0 - 80; lng <= globe.lng0 + 80; lng += 8) {
            const [x, y, vis] = proj(lat, lng);
            if (vis) pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(0)},${y.toFixed(0)}`);
          }
          if (pts.length > 1) gGrid.append(svgEl('path', { d: pts.join(' '), fill: 'none', class: lat === 0 ? 'gm-globe-equator' : 'gm-globe-grid' }));
        }
      }

      // UTAC 044: a pintura nítida custa mais de 100 ms num celular modesto; nunca corre dentro do toque, vem logo depois.
      renderGlobeCanvas(true);
      if (!fast) scheduleSharpRender();

      if (showBrazil) {
        gStates.style.display = '';
        const allBrPaths = [];
        for (const item of stateNodes) {
          let d3 = '';
          for (const ring of item.st.rings) d3 += buildRingPath(ring);
          if (!d3) continue;
          allBrPaths.push(d3);
          item.p.setAttribute('d', d3);
          item.p.setAttribute('fill', showOsm ? 'rgba(255,255,255,0.01)' : (BIOMAS[item.st.bioma]?.planet || '#1e6e43'));
          item.p.setAttribute('fill-opacity', showOsm ? '0.01' : (reliefBuf && showNature ? '0.02' : '0.88'));
          item.p.setAttribute('stroke', showOsm ? 'rgba(24,72,46,0.42)' : 'rgba(220,252,231,0.52)');
          item.p.setAttribute('stroke-width', z > 5 ? '1.2' : '0.85');
          const [lx, ly, lvis] = proj(item.st.labelLL[0], item.st.labelLL[1]);
          item.lbl.style.display = lvis ? '' : 'none';
          if (lvis) { item.lbl.setAttribute('x', lx.toFixed(1)); item.lbl.setAttribute('y', ly.toFixed(1)); }
        }
        brClipPath.setAttribute('d', allBrPaths.join(' '));
        renderOsmTiles(fast);
      } else {
        gStates.style.display = 'none';
        if (lastOsmSig) { gOsmTiles.replaceChildren(); lastOsmSig = ''; }
      }

      const brDisp = showBrazil ? '' : 'none';
      gTerras.style.display = brDisp;
      gTrilhas.style.display = brDisp;
      gPontos.style.display = brDisp;
      gVeg.style.display = brDisp;
      gDenuncias.style.display = brDisp;
      gAuthor.style.display = brDisp;
    } else {
      bgCanvas.hidden = true;
      worldWaitPill.hidden = true;
      gStates.style.display = '';
      gTerras.style.display = '';
      gTrilhas.style.display = '';
      gPontos.style.display = '';
      gVeg.style.display = '';
      gDenuncias.style.display = '';
      gAuthor.style.display = '';
      gAtmoTop.replaceChildren();

      gBg.replaceChildren(svgEl('rect', {
        x: -MAP_W, y: -MAP_H, width: MAP_W * 3, height: MAP_H * 3,
        fill: theme === 'noturno' ? `url(#${uid}-ocean-night)` : (theme === 'relevo' ? '#0f5c94' : `url(#${uid}-ocean)`)
      }));
      gRelief.replaceChildren();
      if (theme === 'relevo' || theme === 'noturno') {
        gRelief.append(svgEl('image', {
          href: RELIEF_URL, x: 0, y: 0, width: MAP_W, height: MAP_H,
          preserveAspectRatio: 'none', class: theme === 'noturno' ? 'gm-relief-night' : 'gm-relief-day'
        }));
      }
      gGrid.replaceChildren();

      if (theme === 'osm') brClipPath.setAttribute('d', BR_STATES.map(s => s.d).join(' '));
      for (const item of stateNodes) {
        const st = item.st;
        item.p.setAttribute('d', st.d);
        const fill = theme === 'relevo' || theme === 'osm'
          ? 'rgba(255,255,255,0.01)'
          : theme === 'noturno' ? 'rgba(13,48,34,0.44)'
          : theme === 'politico' ? (REGIAO_FILL[st.regiao] || '#d5dec7')
          : (BIOMAS[st.bioma]?.fill || '#c8d6b2');
        const stroke = theme === 'relevo' ? 'rgba(255,255,255,0.52)'
          : theme === 'osm' ? 'rgba(24,72,46,0.42)'
          : theme === 'noturno' ? 'rgba(90,210,155,0.36)' : '#5c6b57';
        item.p.setAttribute('fill', fill);
        item.p.setAttribute('fill-opacity', '1');
        item.p.setAttribute('stroke', stroke);
        item.p.setAttribute('stroke-width', theme === 'relevo' || theme === 'osm' ? '0.9' : '1.1');
        item.lbl.style.display = '';
        item.lbl.setAttribute('x', (st.label?.[0] ?? 500).toFixed(1));
        item.lbl.setAttribute('y', (st.label?.[1] ?? 500).toFixed(1));
      }
      if (theme === 'osm') renderOsmTiles(false);
      else if (lastOsmSig) { gOsmTiles.replaceChildren(); lastOsmSig = ''; }
    }

    // Rios (só desenhados se modo sem OSM -> evita linhas azuis cruzando rios reais do OSM!)
    if (!osmActive() && showRivers && (!isPlanet() || brazilFrontVisibility() > 0.08)) {
      gRivers.replaceChildren();
      for (const rv of BR_RIVERS) {
        gRivers.append(svgEl('path', { d: buildSmoothPath(rv.pts), class: 'gm-river', 'stroke-width': String(rv.w), 'vector-effect': 'non-scaling-stroke' }));
      }
    } else if (gRivers.childNodes.length) {
      gRivers.replaceChildren();
    }

    // Relevos/Florestas/Parques (só atualiza quando visível -> 0 trabalho no zoom 1.0x!)
    if (showNature && z >= 1.6 && (!isPlanet() || brazilFrontVisibility() > 0.08)) {
      gNature.replaceChildren();
      for (const n of BR_NATURE) {
        if (z < n.minZ) continue;
        const [x, y, vis] = proj(n.lat, n.lng);
        if (isPlanet() && vis === false) continue;
        const grp = svgEl('g', { class: `gm-pin-scaled gm-nat-item gm-nat-${n.kind} gm-interactive`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
        grp.dataset.minZ = String(n.minZ);
        const inner = svgEl('g', { class: 'gm-pin-inner' });
        const em = svgEl('text', { x: 0, y: 0, 'text-anchor': 'middle', class: 'gm-nat-em' });
        em.textContent = n.emoji;
        const t = svgEl('text', { x: 0, y: 11, 'text-anchor': 'middle', class: `gm-nat-lbl gm-nat-lbl-${n.kind}` });
        t.textContent = n.nome;
        inner.append(em, t);
        grp.append(inner);
        grp.addEventListener('click', e => { if (!moved) { e.stopPropagation(); openNaturePopup(n); } });
        gNature.append(grp);
      }
    } else if (gNature.childNodes.length) {
      gNature.replaceChildren();
    }

    // Cidades (só nos modos sem OSM!)
    if (!osmActive() && z >= 1.6 && (!isPlanet() || brazilFrontVisibility() > 0.08)) {
      gCities.replaceChildren();
      for (const ct of BR_CITIES) {
        const [x, y, vis] = proj(ct.lat, ct.lng);
        if (isPlanet() && vis === false) continue;
        const grp = svgEl('g', { class: 'gm-pin-scaled gm-city', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
        const inner = svgEl('g', { class: 'gm-pin-inner' });
        inner.append(svgEl('circle', { r: 2.5, class: 'gm-city-dot' }));
        const t = svgEl('text', { x: 5, y: 2.5, class: 'gm-city-label' });
        t.textContent = ct.nome;
        inner.append(t);
        grp.append(inner);
        gCities.append(grp);
      }
    } else if (gCities.childNodes.length) {
      gCities.replaceChildren();
    }
  }

  function drawCompass() {
    gCompass.replaceChildren();
    const g = svgEl('g', { transform: 'translate(924,910)', class: 'gm-compass' });
    g.append(
      svgEl('circle', { r: 22, class: 'gm-compass-ring' }),
      svgEl('polygon', { points: '0,-18 4.2,-3.5 0,-7 -4.2,-3.5', class: 'gm-compass-n' }),
      svgEl('polygon', { points: '0,18 4.2,3.5 0,7 -4.2,3.5', class: 'gm-compass-s' }),
      svgEl('circle', { r: 2, class: 'gm-compass-dot' })
    );
    const nTxt = svgEl('text', { x: 0, y: -25, 'text-anchor': 'middle', class: 'gm-compass-lbl' });
    nTxt.textContent = 'N';
    g.append(nTxt);
    gCompass.append(g);
  }

  function drawData() {
    if (isPlanet() && brazilFrontVisibility() <= 0.08) return;

    // 1. Terras Indígenas (limpas no zoom 1.0x; nome completo aparece ao aproximar >= 2.0x ou ao tocar!)
    gTerras.replaceChildren();
    for (const t of data.terras || []) {
      if (!Array.isArray(t.coordenadas) || t.coordenadas.length < 3) continue;
      const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
      const meta = STATUS_TERRA[stKey] || STATUS_TERRA.nao_demarcada;
      const d = buildRingPath(t.coordenadas);
      const poly = svgEl('path', {
        d, fill: meta.color, 'fill-opacity': '0.26',
        stroke: meta.color, 'stroke-width': '2',
        'vector-effect': 'non-scaling-stroke',
        ...(meta.dashed ? { 'stroke-dasharray': '6 4' } : {}),
        class: 'gm-terra-poly gm-interactive'
      });
      const onTerraClick = e => { if (!moved) { e.stopPropagation(); openTerraPopup(t); } };
      poly.addEventListener('click', onTerraClick);
      gTerras.append(poly);

      const [cx, cy] = proj(...centroid(t.coordenadas));
      const marker = svgEl('g', { class: 'gm-pin-scaled gm-terra-sign gm-interactive', transform: `translate(${cx.toFixed(1)},${cy.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      // Ponto limpo sempre visível + placa com nome que aparece no zoom >= 2.0x (sem embolar no 1.0x!)
      inner.append(svgEl('circle', { cx: 0, cy: 0, r: 5.5, fill: meta.color, stroke: '#fff', 'stroke-width': 1.8 }));
      const pillGrp = svgEl('g', { class: 'gm-terra-pill' });
      const labelStr = `${meta.emoji} ${t.nome.slice(0, 18)}`;
      const pillW = Math.min(134, Math.max(70, labelStr.length * 5.6 + 14));
      pillGrp.append(
        svgEl('rect', { x: -pillW / 2, y: -26, width: pillW, height: 17, rx: 6, fill: meta.color, stroke: '#fff', 'stroke-width': 1.2 })
      );
      const txt = svgEl('text', { x: 0, y: -14.5, 'text-anchor': 'middle', class: 'gm-terra-txt' });
      txt.textContent = labelStr;
      pillGrp.append(txt);
      inner.append(pillGrp);
      marker.append(inner);
      marker.addEventListener('click', onTerraClick);
      gTerras.append(marker);
    }

    let avSeq = 0;
    const makeSvgAvatar = (cx, cy, r, avatarUrl, name, ringColor = '#ffffff') => {
      const gAv = svgEl('g', { class: 'gm-av-badge', transform: `translate(${cx},${cy})` });
      gAv.append(svgEl('circle', { r: r + 1.4, fill: ringColor, stroke: 'rgba(17,24,39,0.22)', 'stroke-width': 0.8 }));
      if (avatarUrl) {
        const cid = `${uid}-av-${++avSeq}`;
        const cp = svgEl('clipPath', { id: cid });
        cp.append(svgEl('circle', { r }));
        gAv.append(cp);
        gAv.append(svgEl('circle', { r, fill: '#2c5b3e' }));
        const im = svgEl('image', {
          href: avatarUrl, x: -r, y: -r, width: r * 2, height: r * 2,
          preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${cid})`
        });
        try { im.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', avatarUrl); } catch {}
        gAv.append(im);
      } else {
        gAv.append(svgEl('circle', { r, fill: '#2c5b3e' }));
        const ini = svgEl('text', {
          x: 0, y: r * 0.36, 'text-anchor': 'middle',
          fill: '#ffffff', 'font-size': Math.max(6.5, r * 1.05).toFixed(1), 'font-weight': '800'
        });
        ini.textContent = (name || 'E').trim().charAt(0).toUpperCase() || 'E';
        gAv.append(ini);
      }
      return gAv;
    };

    const appendPopupAuthor = (body, item, labelPrefix = '') => {
      if (!item || item.anonimo || !item.autor_nome) return;
      const row = el(item.autor_key ? 'a' : 'div', undefined, 'gm-pop-author');
      if (item.autor_key) row.href = `/perfil/?u=${encodeURIComponent(item.autor_key)}`;
      const av = el('span', undefined, 'gm-pop-av');
      if (item.autor_avatar) {
        const im = el('img'); im.src = item.autor_avatar; im.alt = item.autor_nome;
        av.append(im);
      } else {
        av.textContent = item.autor_nome.trim().charAt(0).toUpperCase() || 'E';
      }
      row.append(av, el('span', `${labelPrefix}${item.autor_nome}`));
      body.append(row);
    };

    // 2. Trilhas GPS ilustradas compactas (nítidas mesmo com muitas pessoas marcando no mesmo território)
    gTrilhas.replaceChildren();
    for (const tr of data.trilhas || []) {
      const pts = (tr.pontos || []).map(p => [p.lat, p.lng]);
      if (pts.length < 2) continue;
      const dPath = buildSmoothPath(pts);
      const col = tr.dificuldadeColor || '#16a34a';
      const modEm = tr.modalidadeEmoji || '🚶';
      const grp = svgEl('g', { class: 'gm-trilha-group gm-interactive' });
      const shadow = svgEl('path', {
        d: dPath, fill: 'none', stroke: 'rgba(15,23,42,0.18)', 'stroke-width': 5.2,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke'
      });
      const casing = svgEl('path', {
        d: dPath, fill: 'none', stroke: 'rgba(255,255,255,0.95)', 'stroke-width': 4,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke'
      });
      const baseLine = svgEl('path', {
        d: dPath, fill: 'none', stroke: col, 'stroke-width': 2.4,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
        class: 'gm-trilha'
      });
      const flowLine = svgEl('path', {
        d: dPath, fill: 'none', stroke: 'rgba(255,255,255,0.78)', 'stroke-width': 1.05,
        'stroke-linecap': 'round', 'stroke-dasharray': '4 8', 'vector-effect': 'non-scaling-stroke',
        class: 'gm-trilha-anim'
      });
      grp.append(shadow, casing, baseLine, flowLine);

      // Setas direcionais compactas indicando o sentido (Saída → Chegada)
      const projPts = pts.map(([la, ln]) => proj(la, ln));
      const arrowFracs = pts.length >= 4 ? [0.28, 0.72] : [0.5];
      arrowFracs.forEach(frac => {
        const idx = Math.min(projPts.length - 2, Math.max(0, Math.floor(frac * (projPts.length - 1))));
        const p1 = projPts[idx], p2 = projPts[idx + 1];
        const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
        if (Math.hypot(dx, dy) < 1.5) return;
        const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
        const ax = (p1[0] + p2[0]) / 2, ay = (p1[1] + p2[1]) / 2;
        const arrG = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${ax.toFixed(1)},${ay.toFixed(1)})` });
        const arrInner = svgEl('g', { class: 'gm-pin-inner', transform: `rotate(${ang.toFixed(1)})` });
        arrInner.append(svgEl('polygon', { points: '-3,-2.6 3.8,0 -3,2.6 -1.3,0', fill: '#ffffff', stroke: col, 'stroke-width': 0.9 }));
        arrG.append(arrInner);
        grp.append(arrG);
      });

      // Saída: círculo compacto com a foto de perfil de quem marcou a trilha + aro verde
      const [sx, sy] = projPts[0];
      const startG = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${sx.toFixed(1)},${sy.toFixed(1)})` });
      const startInner = svgEl('g', { class: 'gm-pin-inner' });
      startInner.append(svgEl('circle', { r: 10.2, fill: 'rgba(22,163,74,0.20)' }));
      startInner.append(svgEl('circle', { r: 8.6, fill: '#16a34a' }));
      startInner.append(makeSvgAvatar(0, 0, 7.1, tr.autor_avatar, tr.autor_nome, '#ffffff'));
      startG.append(startInner);

      // Chegada: bandeira compacta 🏁
      const [ex, ey] = projPts[projPts.length - 1];
      const endG = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${ex.toFixed(1)},${ey.toFixed(1)})` });
      const endInner = svgEl('g', { class: 'gm-pin-inner' });
      endInner.append(svgEl('circle', { r: 6.4, fill: '#dc2626', stroke: '#fff', 'stroke-width': 1.5 }));
      const endTxt = svgEl('text', { x: 0, y: 2.6, 'text-anchor': 'middle', 'font-size': '7.4' });
      endTxt.textContent = '🏁';
      endInner.append(endTxt);
      endG.append(endInner);

      // Meio: selo compacto com mini foto + modalidade + distância
      const midPt = pts[Math.floor(pts.length / 2)];
      const [mx, my] = proj(midPt[0], midPt[1]);
      const midG = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${mx.toFixed(1)},${my.toFixed(1)})` });
      const midInner = svgEl('g', { class: 'gm-pin-inner' });
      const distLbl = `${modEm} ${fmtDist(tr.distancia_m)}`;
      const pillW = Math.max(44, distLbl.length * 4.4 + 20);
      midInner.append(svgEl('rect', { x: -pillW / 2, y: -8, width: pillW, height: 15.5, rx: 7.75, fill: col, stroke: '#fff', 'stroke-width': 1.4 }));
      midInner.append(makeSvgAvatar(-pillW / 2 + 7.8, -0.2, 5.4, tr.autor_avatar, tr.autor_nome, '#ffffff'));
      const midTxt = svgEl('text', { x: 5.5, y: 2.2, 'text-anchor': 'middle', fill: '#fff', 'font-size': '7.4', 'font-weight': '800' });
      midTxt.textContent = distLbl;
      midInner.append(midTxt);
      midG.append(midInner);
      grp.append(startG, endG, midG);

      grp.addEventListener('click', e => {
        if (moved) return; e.stopPropagation();
        showPopup(midPt[0], midPt[1], body => {
          appendPopupAuthor(body, tr);
          body.append(
            el('strong', `${modEm} ${tr.nome}`),
            el('div', `${tr.modalidadeLabel || 'A pé'} · Dificuldade: ${tr.dificuldadeLabel || 'Moderada'} · ${fmtDist(tr.distancia_m)}`, 'gm-pop-sub')
          );
          const sPt = pts[0], ePt = pts[pts.length - 1];
          body.append(el('div', `🚩 Saída (${sPt[0].toFixed(3)}°, ${sPt[1].toFixed(3)}°) → 🏁 Chegada (${ePt[0].toFixed(3)}°, ${ePt[1].toFixed(3)}°)`, 'gm-pop-route'));
          if (tr.descricao) body.append(el('p', tr.descricao, 'gm-pop-desc'));
          if (tr.imagens?.length) {
            const imgs = el('div', undefined, 'gm-pop-imgs');
            tr.imagens.slice(0, 3).forEach(u => { const im = el('img'); im.src = u; im.alt = tr.nome; imgs.append(im); });
            body.append(imgs);
          }
        });
      });
      gTrilhas.append(grp);
    }

    // 3. Pontos de Interesse (compactos com mini foto de perfil do responsável no canto)
    gPontos.replaceChildren();
    for (const p of data.pontos || []) {
      const [x, y] = proj(p.latitude, p.longitude);
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-ponto-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(svgEl('circle', { r: 7.8, fill: '#d4a63a', stroke: '#fff', 'stroke-width': 1.6 }));
      const em = svgEl('text', { x: 0, y: 2.8, 'text-anchor': 'middle', 'font-size': '8.8' });
      em.textContent = p.categoriaEmoji || '📍';
      inner.append(em);
      if (p.autor_nome || p.autor_avatar) {
        inner.append(makeSvgAvatar(6.6, -6.6, 4.3, p.autor_avatar, p.autor_nome, '#ffffff'));
      }
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return; e.stopPropagation();
        showPopup(p.latitude, p.longitude, body => {
          appendPopupAuthor(body, p);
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

    // 4. Vegetação e Árvores (compactos com mini foto de perfil do responsável no canto)
    gVeg.replaceChildren();
    for (const v of data.vegetacao || []) {
      const [x, y, vis] = proj(v.latitude, v.longitude);
      if (isPlanet() && vis === false) continue;
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-veg-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(svgEl('circle', { r: 7.4, fill: v.tipo === 'arvore' ? '#15803d' : '#4d8b31', stroke: '#fff', 'stroke-width': 1.5 }));
      const em = svgEl('text', { x: 0, y: 2.8, 'text-anchor': 'middle', 'font-size': '8.5' });
      em.textContent = v.tipo === 'arvore' ? '🌳' : '🌿';
      inner.append(em);
      if (v.autor_nome || v.autor_avatar) {
        inner.append(makeSvgAvatar(6.2, -6.2, 4.1, v.autor_avatar, v.autor_nome, '#ffffff'));
      }
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return; e.stopPropagation();
        opts.onSelectVegetacao?.(v);
        showPopup(v.latitude, v.longitude, body => {
          appendPopupAuthor(body, v);
          body.append(el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`), el('div', v.especie || 'Vegetação', 'gm-pop-sub'));
          if (v.descricao) body.append(el('p', v.descricao.slice(0, 160), 'gm-pop-desc'));
        });
      });
      gVeg.append(grp);
    }

    // 5. Denúncias & Queimadas incandescentes (com culling de viewport para fluidez em 60fps!)
    gDenuncias.replaceChildren();
    for (const d of data.denuncias || []) {
      const [x, y, vis] = proj(d.latitude, d.longitude);
      if (isPlanet() && (vis === false || x < -45 || x > MAP_W + 45 || y < -45 || y > MAP_H + 45)) continue;
      const color = TIPO_COLORS[d.tipo] || '#ef4444';
      const emoji = d.tipoEmoji || TIPO_EMOJI[d.tipo] || '⚠';
      const isFire = d.tipo === 'queimada';
      const grp = svgEl('g', { class: `gm-pin-scaled gm-den-pin gm-interactive${isFire ? ' is-fire' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      if (isFire) {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 24, fill: `url(#${uid}-fire-glow)`, class: 'gm-fire-aura' }),
          svgEl('circle', { cx: 0, cy: 0, r: 14, fill: 'none', stroke: '#fb923c', 'stroke-width': 2, class: 'gm-fire-wave' }),
          svgEl('circle', { cx: 0, cy: 0, r: 8.5, fill: '#ff5a1f', stroke: '#fef08a', 'stroke-width': 2, class: 'gm-fire-core' }),
          svgEl('circle', { cx: 0, cy: 0, r: 3.5, fill: '#fffbeb' })
        );
      } else {
        inner.append(
          svgEl('circle', { cx: 0, cy: 0, r: 14, fill: color, class: 'gm-pulse-ring' }),
          svgEl('circle', { cx: 0, cy: 0, r: 9.5, fill: color, stroke: '#fff', 'stroke-width': 2 })
        );
        const em = svgEl('text', { x: 0, y: 3.8, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
        em.textContent = emoji;
        inner.append(em);
      }
      if (!d.anonimo && (d.autor_avatar || d.autor_nome)) {
        inner.append(makeSvgAvatar(8.8, -8.8, 5.4, d.autor_avatar, d.autor_nome, '#ffffff'));
      }
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return; e.stopPropagation();
        opts.onSelectDenuncia?.(d);
        showPopup(d.latitude, d.longitude, body => {
          appendPopupAuthor(body, d);
          body.append(
            el('strong', `${emoji} ${d.tipoLabel || d.tipo}`),
            el('div', `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}${d.status === 'verificado' ? ' · ✓ Verificada' : ''}`, 'gm-pop-sub'),
            el('p', d.descricao.slice(0, 220) + (d.descricao.length > 220 ? '…' : ''), 'gm-pop-desc')
          );
          if (d.cosmovisao) body.append(el('p', `“${d.cosmovisao.slice(0, 140)}”`, 'gm-pop-cosmo'));
          if (d.imagens?.length) {
            const imgs = el('div', undefined, 'gm-pop-imgs');
            d.imagens.slice(0, 3).forEach(u => { const im = el('img'); im.src = u; im.alt = 'Registro'; imgs.append(im); });
            body.append(imgs);
          }
          if (d.video) {
            const vid = el('video', undefined, 'gf-vid-player');
            vid.controls = true; vid.playsInline = true; vid.preload = 'none'; vid.src = d.video;
            body.append(vid);
          }
          const acts = el('div', undefined, 'gm-pop-actions');
          const dSub = `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}`;
          acts.append(
            makeShareLinkBtn({ denuncia: d.id, lat: d.latitude, lng: d.longitude }, `${d.tipoLabel || d.tipo}${d.comunidade ? ` · ${d.comunidade}` : ''}`),
            makeSnapshotBtn(`${emoji} ${d.tipoLabel || d.tipo}`, dSub, `${Number(d.latitude).toFixed(2)}°, ${Number(d.longitude).toFixed(2)}°`, { lat: Number(d.latitude), lng: Number(d.longitude) })
          );
          body.append(acts);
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
          svgEl('circle', { cx: 0, cy: 0, r: 22, fill: `url(#${uid}-fire-glow)`, class: 'gm-fire-aura' }),
          svgEl('circle', { cx: 0, cy: 0, r: 14, fill: 'none', stroke: '#fde047', 'stroke-width': 2, class: 'gm-fire-wave' })
        );
      } else {
        inner.append(svgEl('circle', { cx: 0, cy: 0, r: 15, fill: color, class: 'gm-pulse-ring' }));
      }
      inner.append(
        svgEl('circle', { cx: 0, cy: 0, r: 5.5, fill: '#ffffff', stroke: color, 'stroke-width': 2.2 }),
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -22, stroke: '#1f2937', 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
        svgEl('path', { d: 'M0,-22 L17,-16.5 L0,-11 Z', fill: color, stroke: '#ffffff', 'stroke-width': 1.3, 'stroke-linejoin': 'round' })
      );
      grp.append(inner);
      gAuthor.append(grp);
    }
    if (baseMode === 'polygon' && polygonPts.length) {
      if (polygonPts.length >= 3) {
        const d = buildRingPath(polygonPts);
        gAuthor.append(svgEl('path', { d, fill: polygonColor, 'fill-opacity': '0.32', stroke: '#fff', 'stroke-width': 3, 'vector-effect': 'non-scaling-stroke' }));
        gAuthor.append(svgEl('path', { d, fill: 'none', stroke: polygonColor, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', ...(polygonDashed ? { 'stroke-dasharray': '6 4' } : {}) }));
      } else if (polygonPts.length === 2) {
        gAuthor.append(svgEl('path', { d: buildLinePath(polygonPts), fill: 'none', stroke: polygonColor, 'stroke-width': 2.2, 'vector-effect': 'non-scaling-stroke' }));
      }
      if (polygonPts.length >= 2) {
        const edgeCount = polygonPts.length >= 3 ? polygonPts.length : 1;
        for (let i = 0; i < edgeCount; i++) {
          const [la1, ln1] = polygonPts[i];
          const [la2, ln2] = polygonPts[(i + 1) % polygonPts.length];
          const [mx, my] = proj((la1 + la2) / 2, (ln1 + ln2) / 2);
          const mGrp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${mx.toFixed(1)},${my.toFixed(1)})` });
          const mIn = svgEl('g', { class: 'gm-pin-inner gm-poly-mid-hit gm-interactive', 'data-mid-idx': String(i) });
          mIn.append(
            svgEl('circle', { r: 10, fill: 'transparent' }),
            svgEl('circle', { r: 2.6, fill: '#fff', 'fill-opacity': '0.95', stroke: polygonColor, 'stroke-width': 1.1, 'pointer-events': 'none' })
          );
          mGrp.append(mIn);
          gAuthor.append(mGrp);
        }
      }
      polygonPts.forEach(([la, ln], i) => {
        const [x, y] = proj(la, ln);
        const isSel = i === selectedVertexIdx;
        const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
        const inner = svgEl('g', { class: 'gm-pin-inner gm-poly-vtx-hit gm-interactive', 'data-vtx-idx': String(i) });
        inner.append(
          svgEl('circle', { r: 12, fill: 'transparent' }),
          svgEl('circle', { r: isSel ? 5.2 : 3.8, fill: isSel ? '#f59e0b' : polygonColor, stroke: '#fff', 'stroke-width': isSel ? 1.8 : 1.3, 'pointer-events': 'none' })
        );
        grp.append(inner);
        gAuthor.append(grp);
      });
    }
    syncFsBar();
  }

  function drawGps() {
    gGps.replaceChildren();
    if (!userGps) return;
    const [x, y] = proj(userGps.lat, userGps.lng);
    const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
    const inner = svgEl('g', { class: 'gm-pin-inner' });
    inner.append(
      svgEl('circle', { r: 15, fill: '#38bdf8', class: 'gm-pulse-ring' }),
      svgEl('circle', { r: 6.5, fill: '#0284c7', stroke: '#fff', 'stroke-width': 2.2 })
    );
    grp.append(inner);
    gGps.append(grp);
  }

  function drawMunicipios(fast = false) {
    gMunicipios.replaceChildren();
    if (!showMunicipios) return;
    const z = currentZoomX();
    if (z < 2.0 && !pinnedMuniUf) return;
    if (isPlanet() && brazilFrontVisibility() <= 0.08) return;

    // Descobre quais UFs estão perto do centro atual da câmera
    let cLat = globe.lat0, cLng = globe.lng0;
    if (!isPlanet()) {
      const ll = unprojectFlat(vb.x + vb.w / 2, vb.y + vb.h / 2);
      cLat = ll.lat; cLng = ll.lng;
    }
    const targetUfs = new Set();
    if (pinnedMuniUf) targetUfs.add(pinnedMuniUf);
    if (z >= 2.0) {
      const ranked = BR_STATES
        .map(st => ({ uf: st.uf, d: Math.hypot((st.labelLL[0] - cLat), (st.labelLL[1] - cLng)) }))
        .sort((a, b) => a.d - b.d);
      for (const item of ranked.slice(0, z >= 4.5 ? 2 : 1)) {
        if (item.d < 12) targetUfs.add(item.uf);
      }
    }
    if (!targetUfs.size) return;

    const canClick = activeMode() === 'view';
    const showLbls = z >= 3.0;
    for (const uf of targetUfs) {
      const list = MUNI_CACHE.get(uf);
      if (!list) {
        if (!fast) fetchMunicipiosUf(uf).then(() => drawMunicipios(true));
        continue;
      }
      for (const m of list) {
        if (!m.rings?.length) continue;
        const dStr = m.rings.map(r => buildRingPath(r)).filter(Boolean).join(' ');
        if (!dStr) continue;
        const isMarajo = !!m.marajo;
        const p = svgEl('path', {
          d: dStr,
          class: `gm-muni-poly${isMarajo ? ' is-marajo' : ''}${canClick ? ' gm-interactive' : ''}`,
          fill: isMarajo ? '#0ea5e9' : 'transparent',
          'fill-opacity': isMarajo ? '0.13' : '0',
          stroke: isMarajo ? '#0369a1' : '#0284c7',
          'stroke-opacity': isMarajo ? '0.92' : '0.68',
          'stroke-width': isMarajo ? '1.5' : '1.05',
          ...(isMarajo ? {} : { 'stroke-dasharray': '4 2.5' }),
          'vector-effect': 'non-scaling-stroke',
          ...(canClick ? {} : { 'pointer-events': 'none' }),
        });
        if (canClick) {
          p.addEventListener('pointerenter', () => {
            if (window.matchMedia?.('(pointer:fine)')?.matches) {
              hoverPill.textContent = `${isMarajo ? '🏝️ ' : '🏛️ '}${m.nome} (${m.uf})${isMarajo ? ' · Ilha do Marajó' : ''}`;
              hoverPill.hidden = false;
            }
          });
          p.addEventListener('pointerleave', () => { hoverPill.hidden = true; });
          p.addEventListener('click', e => {
            if (moved) return;
            e.stopPropagation();
            showPopup(m.center[0], m.center[1], body => {
              body.append(
                el('strong', `${isMarajo ? '🏝️ ' : '🏛️ '}${m.nome} · ${m.uf}`),
                el('div', `${isMarajo ? 'Arquipélago do Marajó · ' : ''}Município IBGE ${m.id}`, 'gm-pop-sub')
              );
              const row = el('div', undefined, 'gm-pop-actions');
              const zb = el('button', '🔍 Aproximar município', 'preview-secondary cx-mini-btn');
              zb.type = 'button';
              zb.onclick = () => fitCoords(m.rings[0], 1.8);
              row.append(
                zb,
                makeShareLinkBtn({ uf: m.uf, municipio: m.id, lat: m.center[0], lng: m.center[1], regiao: `${m.nome} · ${m.uf}` }, `${m.nome} (${m.uf})`),
                makeSnapshotBtn(`${isMarajo ? '🏝️ ' : '🏛️ '}${m.nome} · ${m.uf}`, `${isMarajo ? 'Arquipélago do Marajó · ' : ''}IBGE ${m.id}`, `${m.center[0].toFixed(2)}°, ${m.center[1].toFixed(2)}°`, { coords: m.rings?.[0], lat: m.center[0], lng: m.center[1] })
              );
              body.append(row);
            });
          });
        }
        gMunicipios.append(p);

        if ((showLbls || (isMarajo && z >= 2.2)) && m.center) {
          const [lx, ly, lvis] = proj(m.center[0], m.center[1]);
          if (isPlanet() && lvis === false) continue;
          const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${lx.toFixed(1)},${ly.toFixed(1)})` });
          const inner = svgEl('g', { class: 'gm-pin-inner' });
          const t = svgEl('text', { x: 0, y: 2.5, 'text-anchor': 'middle', class: `gm-muni-lbl${isMarajo ? ' is-marajo' : ''}` });
          t.textContent = m.nome;
          inner.append(t);
          grp.append(inner);
          gMunicipios.append(grp);
        }
      }
    }
  }

  function redrawAll(fast = false) {
    if (isPlanet()) {
      svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
      gWorld.setAttribute('clip-path', `url(#${uid}-globe-clip)`);
      globeClipCircle.setAttribute('r', globe.r.toFixed(1));
      drawBase(fast);
      if (!fast) drawMunicipios(false);
      drawData();
      updateScale();
      updateDynamicSizes();
    } else {
      gWorld.removeAttribute('clip-path');
      drawBase(false);
      drawMunicipios(false);
      drawData();
      updateFlatViewBox();
    }
  }

  function animateFlat(target, duration = 220) {
    if (animRaf) cancelAnimationFrame(animRaf);
    const start = { ...vb };
    const t0 = performance.now();
    const step = now => {
      const p = Math.max(0, Math.min(1, (now - t0) / duration));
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

  function animateGlobe(target, duration = 260) {
    if (animRaf) cancelAnimationFrame(animRaf);
    const start = { ...globe };
    let dLng = target.lng0 - start.lng0;
    if (dLng > 180) dLng -= 360;
    if (dLng < -180) dLng += 360;
    const t0 = performance.now();
    const step = now => {
      const p = Math.max(0, Math.min(1, (now - t0) / duration));
      const ease = 1 - Math.pow(1 - p, 3);
      globe.lat0 = start.lat0 + (target.lat0 - start.lat0) * ease;
      let lng = start.lng0 + dLng * ease;
      if (lng > 180) lng -= 360;
      if (lng < -180) lng += 360;
      globe.lng0 = lng;
      globe.r = Math.max(GLOBE_R_MIN, start.r + (target.r - start.r) * ease);
      redrawAll(p < 1);
      if (p < 1) animRaf = requestAnimationFrame(step);
      else {
        animRaf = 0;
        const isDefault = Math.abs(globe.lat0 + 14.2) < 0.05 && Math.abs(globe.lng0 + 53.2) < 0.05 && globe.r <= GLOBE_R_BASE + 5;
        coordOut.textContent = isDefault ? 'Brasil · -14.20°, -53.20°' : `${globe.lat0.toFixed(2)}°, ${globe.lng0.toFixed(2)}°`;
      }
    };
    animRaf = requestAnimationFrame(step);
  }

  function zoomBySmooth(factor) {
    if (isPlanet()) {
      animateGlobe({ lat0: globe.lat0, lng0: globe.lng0, r: Math.max(GLOBE_R_MIN, Math.min(GLOBE_R_MAX, globe.r / factor)) }, 200);
      return;
    }
    const nextW = Math.max(minW, Math.min(maxW, vb.w * factor));
    const ratio = nextW / vb.w;
    const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
    animateFlat({ x: cx - (cx - vb.x) * ratio, y: cy - (cy - vb.y) * ratio, w: nextW, h: nextW * (MAP_H / MAP_W) }, 200);
  }

  function zoomInstant(factor, focusSvgX, focusSvgY) {
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    if (isPlanet()) {
      // Mantém o ponto geográfico sob os dedos/cursor parado ao dar zoom (sensação nativa de Google Maps!)
      const before = (focusSvgX != null && focusSvgY != null) ? unproj(focusSvgX, focusSvgY) : null;
      globe.r = Math.max(GLOBE_R_MIN, Math.min(GLOBE_R_MAX, globe.r / factor));
      if (before) {
        const after = unproj(focusSvgX, focusSvgY);
        if (after) {
          globe.lat0 = Math.max(-72, Math.min(72, globe.lat0 + (before.lat - after.lat)));
          let nLng = globe.lng0 + (before.lng - after.lng);
          if (nLng > 180) nLng -= 360; else if (nLng < -180) nLng += 360;
          globe.lng0 = nLng;
        }
      }
      scheduleRedraw(true);
      scheduleSharpRender();
      return;
    }
    const cx = focusSvgX ?? (vb.x + vb.w / 2);
    const cy = focusSvgY ?? (vb.y + vb.h / 2);
    const nextW = Math.max(minW, Math.min(maxW, vb.w * factor));
    const ratio = nextW / vb.w;
    vb.x = cx - (cx - vb.x) * ratio;
    vb.y = cy - (cy - vb.y) * ratio;
    vb.w = nextW;
    updateFlatViewBox();
  }

  function resetView() {
    coordOut.textContent = 'Brasil · -14.20°, -53.20°';
    if (isPlanet()) { animateGlobe({ lat0: -14.2, lng0: -53.2, r: GLOBE_R_BASE }); return; }
    animateFlat({ x: 0, y: 0, w: MAP_W, h: MAP_H });
  }

  function focusState(st) {
    if (isPlanet()) {
      const [la, ln] = st.labelLL || [-14.2, -53.2];
      animateGlobe({ lat0: la, lng0: ln, r: 1750 });
      return;
    }
    if (st.bbox) fitBbox(st.bbox, 1.35);
  }

  function fitBbox(bbox, padFactor = 1.4) {
    const [minX, minY, maxX, maxY] = bbox;
    const spanX = Math.max(10, (maxX - minX) * padFactor);
    const spanY = Math.max(10, (maxY - minY) * padFactor);
    const targetW = Math.max(minW, Math.min(maxW, Math.max(spanX, spanY * (MAP_W / MAP_H))));
    animateFlat({ x: (minX + maxX) / 2 - targetW / 2, y: (minY + maxY) / 2 - (targetW * MAP_H / MAP_W) / 2, w: targetW, h: targetW * (MAP_H / MAP_W) });
  }

  function fitCoords(coords, padFactor = 1.8) {
    if (!coords || !coords.length) return resetView();
    if (isPlanet()) {
      let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
      for (const [la, ln] of coords) {
        if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
        if (ln < minLn) minLn = ln; if (ln > maxLn) maxLn = ln;
      }
      const span = Math.max(0.4, Math.max(maxLa - minLa, maxLn - minLn) * padFactor);
      const targetR = Math.max(680, Math.min(GLOBE_R_MAX, (MAP_W * 0.42) / Math.sin(Math.min(1.2, (span * DEG) / 2))));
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

  function flyTo(lat, lng, zoomFactor = 0.14) {
    if (isPlanet()) {
      const targetR = Math.max(1100, Math.min(GLOBE_R_MAX, GLOBE_R_BASE / Math.max(0.008, zoomFactor)));
      animateGlobe({ lat0: lat, lng0: lng, r: targetR });
      return;
    }
    const [x, y] = projectFlat(lat, lng);
    const targetW = Math.max(minW, Math.min(maxW, MAP_W * zoomFactor));
    animateFlat({ x: x - targetW / 2, y: y - (targetW * MAP_H / MAP_W) / 2, w: targetW, h: targetW * (MAP_H / MAP_W) });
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

  function makeShareLinkBtn(params, title) {
    const b = el('button', '🔗 Copiar link', 'preview-secondary cx-mini-btn');
    b.type = 'button';
    b.onclick = async e => {
      e.stopPropagation();
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params || {})) {
        if (v !== undefined && v !== null && String(v).trim() !== '') q.set(k, String(v));
      }
      const url = `${location.origin}/guardiao/?${q.toString()}#mapa`;
      try { history.replaceState(null, '', `/guardiao/?${q.toString()}#mapa`); } catch {}
      let ok = false;
      try {
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); ok = true; }
      } catch {}
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.append(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
        } catch {}
      }
      b.textContent = ok ? '✓ Link copiado!' : '🔗 Link na barra!';
      if (title && navigator.share && window.matchMedia?.('(pointer:coarse)')?.matches) {
        try { await navigator.share({ title: `Guardião da Floresta · ${title}`, url }); } catch {}
      }
      setTimeout(() => { b.textContent = '🔗 Copiar link'; }, 2400);
    };
    return b;
  }

  function makeSnapshotBtn(title, subtitle = '', coordsTxt = '', snapTarget = null) {
    const b = el('button', '📸 Foto da região', 'preview-secondary cx-mini-btn');
    b.type = 'button';
    b.onclick = async e => {
      e.stopPropagation();
      b.disabled = true;
      b.textContent = '📸 Gerando foto…';
      try {
        // Se o mapa estiver muito distante, aproxima automaticamente a região alvo antes de fotografar
        if (snapTarget) {
          const needFrame = isPlanet() ? (globe.r < 1200) : (vb.w > MAP_W * 0.45);
          if (needFrame) {
            if (Array.isArray(snapTarget.coords) && snapTarget.coords.length >= 3) {
              fitCoords(snapTarget.coords, 1.8);
            } else if (Number.isFinite(snapTarget.lat) && Number.isFinite(snapTarget.lng)) {
              flyTo(snapTarget.lat, snapTarget.lng, 0.14);
            }
            await new Promise(r => setTimeout(r, 520));
          }
        }

        const W = 1200, H = 720, FOOT_H = 104, MAP_OUT_H = H - FOOT_H;
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d');

        // Fundo base do mapa (área superior)
        const grad = ctx.createLinearGradient(0, 0, 0, MAP_OUT_H);
        grad.addColorStop(0, '#07131e');
        grad.addColorStop(1, '#0d2233');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, MAP_OUT_H);

        // Clip rigoroso na área do mapa para nada vazar sob o rodapé
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, MAP_OUT_H);
        ctx.clip();

        // Calcula o enquadramento proporcional (cover) entre o viewBox do SVG e W x MAP_OUT_H
        const curVb = isPlanet() ? { x: 0, y: 0, w: MAP_W, h: MAP_H } : vb;
        const scale = Math.max(W / curVb.w, MAP_OUT_H / curVb.h);
        const drawW = curVb.w * scale;
        const drawH = curVb.h * scale;
        const offX = (W - drawW) / 2;
        const offY = (MAP_OUT_H - drawH) / 2;

        // 1. Copia o globo/satélite 3D (bgCanvas) se visível
        try {
          if (bgCanvas && !bgCanvas.hidden && bgCanvas.width > 0 && bgCanvas.height > 0) {
            const cScale = Math.max(W / bgCanvas.width, MAP_OUT_H / bgCanvas.height);
            const cw = bgCanvas.width * cScale;
            const ch = bgCanvas.height * cScale;
            ctx.drawImage(bgCanvas, (W - cw) / 2, (MAP_OUT_H - ch) / 2, cw, ch);
          }
        } catch {}

        // 2. Desenha tiles de satélite/OSM same-origin presentes em gOsmTiles diretamente no canvas
        try {
          const tileImgs = Array.from(gOsmTiles?.querySelectorAll('image') || []);
          if (tileImgs.length) {
            await Promise.all(tileImgs.map(tEl => new Promise(done => {
              const href = tEl.getAttribute('href') || tEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
              if (!href) return done();
              const tx = Number(tEl.getAttribute('x')) || 0;
              const ty = Number(tEl.getAttribute('y')) || 0;
              const tw = Number(tEl.getAttribute('width')) || 0;
              const th = Number(tEl.getAttribute('height')) || 0;
              if (tw <= 0 || th <= 0) return done();
              const im = new Image();
              im.crossOrigin = 'anonymous';
              im.onload = () => {
                try {
                  ctx.drawImage(im, offX + (tx - curVb.x) * scale, offY + (ty - curVb.y) * scale, tw * scale, th * scale);
                } catch {}
                done();
              };
              im.onerror = () => done();
              im.src = href;
            })));
          }
        } catch {}

        // 3. Desenha o SVG vetorial com estilos inline (rótulos claros e legíveis) e proporção exata
        try {
          const clone = svg.cloneNode(true);
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          clone.setAttribute('viewBox', `${curVb.x} ${curVb.y} ${curVb.w} ${curVb.h}`);
          clone.setAttribute('width', String(Math.round(drawW)));
          clone.setAttribute('height', String(Math.round(drawH)));
          clone.querySelector('.gm-layer-osm')?.remove();
          const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
          st.textContent = [
            'text{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}',
            '.gm-muni-lbl{font-size:8.2px;font-weight:700;fill:#f0f9ff;paint-order:stroke;stroke:rgba(7,19,30,0.95);stroke-width:2.8px;stroke-linejoin:round}',
            '.gm-muni-lbl.is-marajo{font-size:9px;font-weight:800;fill:#bae6fd}',
            '.gm-state-lbl{fill:#e2e8f0;paint-order:stroke;stroke:rgba(7,19,30,0.9);stroke-width:2.4px}',
            '.gm-nature-lbl{fill:#bbf7d0;paint-order:stroke;stroke:rgba(7,19,30,0.92);stroke-width:2.4px}'
          ].join('');
          clone.insertBefore(st, clone.firstChild);
          const xml = new XMLSerializer().serializeToString(clone);
          const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
          const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = svgUrl; });
          ctx.drawImage(img, offX, offY, drawW, drawH);
        } catch {}

        ctx.restore();

        // 4. Rodapé 100% opaco com identificação da região / denúncia e selo Etnias.site
        ctx.fillStyle = '#0b141d';
        ctx.fillRect(0, MAP_OUT_H, W, FOOT_H);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(0, MAP_OUT_H, W, 4);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(String(title || 'Guardião da Floresta').slice(0, 64), 28, H - 54);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 18px system-ui, -apple-system, sans-serif';
        const metaLine = [subtitle, coordsTxt, new Date().toLocaleDateString('pt-BR')].filter(Boolean).join(' · ');
        ctx.fillText(metaLine.slice(0, 96), 28, H - 20);
        ctx.fillStyle = '#86efac';
        ctx.textAlign = 'right';
        ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
        ctx.fillText('🌿 Guardião da Floresta · etnias.site', W - 28, H - 20);

        const slug = String(title || 'regiao').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'regiao';
        const fname = `guardiao-${slug}.png`;
        const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
        if (blob) {
          const file = new File([blob], fname, { type: 'image/png' });
          if (navigator.canShare?.({ files: [file] }) && window.matchMedia?.('(pointer:coarse)')?.matches) {
            try { await navigator.share({ title: `Guardião · ${title}`, files: [file] }); } catch {}
          } else {
            const u = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = u; a.download = fname;
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(u), 2000);
          }
          b.textContent = '✓ Foto salva!';
        } else {
          b.textContent = '📸 Foto da região';
        }
      } catch {
        b.textContent = '📸 Foto da região';
      } finally {
        b.disabled = false;
        setTimeout(() => { b.textContent = '📸 Foto da região'; }, 2400);
      }
    };
    return b;
  }

  function showPopup(lat, lng, buildFn) {
    popup.replaceChildren();
    const close = el('button', '✕', 'opy-gm-pop-close');
    close.type = 'button'; close.setAttribute('aria-label', 'Fechar');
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
      row.append(
        zb,
        makeShareLinkBtn({ terra: t.id, lat: c[0], lng: c[1] }, t.nome),
        makeSnapshotBtn(`⚑ ${t.nome}`, `Povo ${t.povo} · ${meta.label}`, `${c[0].toFixed(2)}°, ${c[1].toFixed(2)}°`, { coords: t.coordenadas, lat: c[0], lng: c[1] })
      );
      body.append(row);
    });
  }

  function openNaturePopup(n) {
    showPopup(n.lat, n.lng, body => {
      body.append(el('strong', `${n.emoji} ${n.nome}`), el('p', n.sub, 'gm-pop-desc'));
      const row = el('div', undefined, 'gm-pop-actions');
      const zb = el('button', '🔍 Aproximar região', 'preview-secondary cx-mini-btn');
      zb.type = 'button';
      zb.onclick = () => flyTo(n.lat, n.lng, 0.08);
      row.append(
        zb,
        makeShareLinkBtn({ lat: n.lat, lng: n.lng, regiao: n.nome }, n.nome),
        makeSnapshotBtn(`${n.emoji} ${n.nome}`, n.sub, `${n.lat.toFixed(2)}°, ${n.lng.toFixed(2)}°`, { lat: n.lat, lng: n.lng })
      );
      body.append(row);
    });
  }

  function locateUser() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        userGps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        drawGps();
        flyTo(userGps.lat, userGps.lng, 0.04);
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

  // ===== INTERAÇÃO TOQUE-PRIMEIRO (60 FPS, pinça nativa no celular + Pointer Events + duplo toque) =====
  const pointers = new Map();
  let dragStart = null;
  let pinchState = null;
  let touchPinch = null;
  let moved = false;
  let lastTapAt = 0;

  // Bloqueia zoom nativo da página no iOS Safari / Android ao pinçar o mapa com 2 dedos
  stageBox.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  stageBox.addEventListener('gesturechange', e => e.preventDefault(), { passive: false });

  svg.addEventListener('touchstart', e => {
    if (e.touches.length >= 2) {
      e.preventDefault();
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
      const t0 = e.touches[0], t1 = e.touches[1];
      const dist = Math.max(10, Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY));
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      touchPinch = { dist, midX, midY };
      dragStart = null;
      pinchState = null;
      moved = true;
    }
  }, { passive: false });

  svg.addEventListener('touchmove', e => {
    if (e.touches.length >= 2) {
      e.preventDefault();
      const t0 = e.touches[0], t1 = e.touches[1];
      const dist = Math.max(10, Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY));
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      if (!touchPinch) {
        touchPinch = { dist, midX, midY };
        return;
      }
      const ratio = touchPinch.dist / dist;
      const midSvg = clientToSvg(midX, midY);
      if (Math.abs(ratio - 1) > 0.004) {
        zoomInstant(ratio, midSvg.x, midSvg.y);
      }
      const dxMid = midX - touchPinch.midX;
      const dyMid = midY - touchPinch.midY;
      if (Math.hypot(dxMid, dyMid) > 0.5) {
        if (isPlanet()) {
          const rect = svg.getBoundingClientRect();
          const pxToDeg = (MAP_W / Math.max(200, Math.min(rect.width, rect.height))) * (RAD / globe.r);
          let nLng = globe.lng0 - dxMid * pxToDeg;
          if (nLng > 180) nLng -= 360; else if (nLng < -180) nLng += 360;
          globe.lng0 = nLng;
          globe.lat0 = Math.max(-72, Math.min(72, globe.lat0 + dyMid * pxToDeg));
          scheduleRedraw(true);
          scheduleSharpRender();
        } else {
          const rect = svg.getBoundingClientRect();
          const sc = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
          vb.x -= dxMid / sc;
          vb.y -= dyMid / sc;
          updateFlatViewBox();
        }
      }
      touchPinch = { dist, midX, midY };
      moved = true;
    } else if (e.touches.length === 1 && dragStart) {
      // Impede rolagem da página enquanto arrasta o mapa com 1 dedo no celular
      e.preventDefault();
    }
  }, { passive: false });

  const endTouch = e => {
    if (e.touches.length < 2) {
      touchPinch = null;
    }
    if (e.touches.length === 0) {
      pointers.clear();
      dragStart = null;
      pinchState = null;
      if (isPlanet() && moved) scheduleSharpRender();
    }
  };
  svg.addEventListener('touchend', endTouch, { passive: true });
  svg.addEventListener('touchcancel', endTouch, { passive: true });

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    if (baseMode === 'polygon' && pointers.size === 0 && !touchPinch) {
      const vtxHit = e.target?.closest?.('[data-vtx-idx]');
      if (vtxHit) {
        const idx = Number(vtxHit.getAttribute('data-vtx-idx'));
        if (Number.isInteger(idx) && idx >= 0 && idx < polygonPts.length) {
          dragVertex = { idx, pointerId: e.pointerId, moved: false, startX: e.clientX, startY: e.clientY };
          selectedVertexIdx = idx;
          try { svg.setPointerCapture(e.pointerId); } catch {}
          drawAuthorLayer();
          return;
        }
      }
      const midHit = e.target?.closest?.('[data-mid-idx]');
      if (midHit) {
        const midIdx = Number(midHit.getAttribute('data-mid-idx'));
        if (Number.isInteger(midIdx) && midIdx >= 0 && midIdx < polygonPts.length) {
          const [la1, ln1] = polygonPts[midIdx];
          const [la2, ln2] = polygonPts[(midIdx + 1) % polygonPts.length];
          const insIdx = midIdx + 1;
          polygonPts = [...polygonPts.slice(0, insIdx), [(la1 + la2) / 2, (ln1 + ln2) / 2], ...polygonPts.slice(insIdx)];
          dragVertex = { idx: insIdx, pointerId: e.pointerId, moved: true, startX: e.clientX, startY: e.clientY };
          selectedVertexIdx = insIdx;
          try { svg.setPointerCapture(e.pointerId); } catch {}
          drawAuthorLayer();
          opts.onPolygonChange?.(polygonPts.slice());
          return;
        }
      }
    }
    if (pointers.size >= 2) pointers.clear();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1 && !touchPinch) {
      dragStart = { clientX: e.clientX, clientY: e.clientY, vx: vb.x, vy: vb.y, lat0: globe.lat0, lng0: globe.lng0 };
      pinchState = null;
      moved = false;
    } else if (pointers.size === 2 && !touchPinch) {
      const [a, b] = [...pointers.values()];
      const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      pinchState = { dist, midX, midY };
      dragStart = null;
      moved = true;
    }
  });

  svg.addEventListener('pointermove', e => {
    if (dragVertex && e.pointerId === dragVertex.pointerId) {
      if (Math.hypot(e.clientX - dragVertex.startX, e.clientY - dragVertex.startY) > 3) dragVertex.moved = true;
      const ptSvg = clientToSvg(e.clientX, e.clientY);
      const ll = unproj(ptSvg.x, ptSvg.y);
      if (ll && polygonPts[dragVertex.idx]) {
        polygonPts[dragVertex.idx] = [ll.lat, ll.lng];
        coordOut.textContent = `Vértice #${dragVertex.idx + 1}: ${ll.lat.toFixed(4)}°, ${ll.lng.toFixed(4)}°`;
        drawAuthorLayer();
      }
      return;
    }
    if (e.pointerType === 'mouse' && pointers.size === 0) {
      const ptSvg = clientToSvg(e.clientX, e.clientY);
      const ll = unproj(ptSvg.x, ptSvg.y);
      if (ll) coordOut.textContent = `${ll.lat.toFixed(2)}°, ${ll.lng.toFixed(2)}°`;
      return;
    }
    if (touchPinch) return;
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2 DEDOS: Pinça real centrada exatamente entre as pontas dos dedos + pan simultâneo!
    if (pointers.size === 2 && pinchState) {
      const [a, b] = [...pointers.values()];
      const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      const ratio = pinchState.dist / dist;
      const midSvg = clientToSvg(midX, midY);

      if (Math.abs(ratio - 1) > 0.005) {
        zoomInstant(ratio, midSvg.x, midSvg.y);
      }
      // Pan suave acompanhando o deslocamento do ponto médio dos dedos
      const dxMid = midX - pinchState.midX;
      const dyMid = midY - pinchState.midY;
      if (Math.hypot(dxMid, dyMid) > 0.5) {
        if (isPlanet()) {
          const rect = svg.getBoundingClientRect();
          const pxToDeg = (MAP_W / Math.max(200, Math.min(rect.width, rect.height))) * (RAD / globe.r);
          let nLng = globe.lng0 - dxMid * pxToDeg;
          if (nLng > 180) nLng -= 360; else if (nLng < -180) nLng += 360;
          globe.lng0 = nLng;
          globe.lat0 = Math.max(-72, Math.min(72, globe.lat0 + dyMid * pxToDeg));
          scheduleRedraw(true);
          scheduleSharpRender();
        } else {
          const rect = svg.getBoundingClientRect();
          const sc = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
          vb.x -= dxMid / sc;
          vb.y -= dyMid / sc;
          updateFlatViewBox();
        }
      }
      pinchState = { dist, midX, midY };
      return;
    }

    // 1 DEDO / MOUSE: Arraste exato 1:1 com a ponta do dedo!
    if (dragStart) {
      const dxPx = e.clientX - dragStart.clientX;
      const dyPx = e.clientY - dragStart.clientY;
      if (Math.hypot(dxPx, dyPx) > 5) moved = true;
      if (!moved) return;

      if (isPlanet()) {
        const rect = svg.getBoundingClientRect();
        const pxToDeg = (MAP_W / Math.max(200, Math.min(rect.width, rect.height))) * (RAD / globe.r);
        let nLng = dragStart.lng0 - dxPx * pxToDeg;
        while (nLng > 180) nLng -= 360;
        while (nLng < -180) nLng += 360;
        globe.lng0 = nLng;
        globe.lat0 = Math.max(-72, Math.min(72, dragStart.lat0 + dyPx * pxToDeg));
        coordOut.textContent = `${globe.lat0.toFixed(2)}°, ${globe.lng0.toFixed(2)}°`;
        scheduleRedraw(true);
        scheduleSharpRender();
      } else {
        const rect = svg.getBoundingClientRect();
        const sc = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
        vb.x = dragStart.vx - dxPx / sc;
        vb.y = dragStart.vy - dyPx / sc;
        updateFlatViewBox();
      }
    }
  });

  const endPtr = e => {
    if (dragVertex && e.pointerId === dragVertex.pointerId) {
      const wasMoved = dragVertex.moved;
      try { svg.releasePointerCapture(e.pointerId); } catch {}
      dragVertex = null;
      drawAuthorLayer();
      if (wasMoved) opts.onPolygonChange?.(polygonPts.slice());
      return;
    }
    const wasClick = pointers.size === 1 && !moved && dragStart;
    pointers.delete(e.pointerId);
    if (pointers.size === 1) {
      // Voltou de 2 dedos para 1 dedo -> reancora suavemente sem pulo!
      const rem = [...pointers.values()][0];
      dragStart = { clientX: rem.x, clientY: rem.y, vx: vb.x, vy: vb.y, lat0: globe.lat0, lng0: globe.lng0 };
      pinchState = null;
      moved = true;
    } else if (pointers.size === 0) {
      dragStart = null;
      pinchState = null;
      if (isPlanet() && moved) scheduleSharpRender();
    }

    if (wasClick) {
      const curM = activeMode();
      const onInteractive = e.target?.closest?.('.gm-interactive');
      if (curM === 'view') {
        const now = Date.now();
        if (!onInteractive && now - lastTapAt < 300) {
          // Duplo toque rápido com o dedo -> aproxima 2.4× direto no ponto tocado!
          lastTapAt = 0;
          const p = clientToSvg(e.clientX, e.clientY);
          const ll = unproj(p.x, p.y);
          if (ll) {
            if (isPlanet()) animateGlobe({ lat0: ll.lat, lng0: ll.lng, r: Math.min(GLOBE_R_MAX, globe.r * 2.4) }, 220);
            else zoomInstant(0.42, p.x, p.y);
          }
          return;
        }
        lastTapAt = now;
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
  svg.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && pointers.has(e.pointerId)) endPtr(e);
  });

  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const p = clientToSvg(e.clientX, e.clientY);
    const dy = e.deltaMode === 1 ? e.deltaY * 22 : e.deltaMode === 2 ? e.deltaY * 240 : e.deltaY;
    const clamped = Math.max(-220, Math.min(220, dy));
    const factor = Math.exp(clamped * 0.0022);
    zoomInstant(factor, p.x, p.y);
  }, { passive: false });

  drawCompass();
  fillJump();
  redrawAll(false);
  if (typeof ResizeObserver === 'function') {
    let lastRw = 0, lastRh = 0;
    const ro = new ResizeObserver(entries => {
      const r = entries[0]?.contentRect;
      if (!r || (Math.abs(r.width - lastRw) < 4 && Math.abs(r.height - lastRh) < 4)) return;
      lastRw = r.width; lastRh = r.height;
      scheduleGlobePaint();
    });
    ro.observe(stageBox);
  }

  return {
    setData(next) {
      data = { ...data, ...(next || {}) };
      for (const k of ['pontos', 'trilhas', 'vegetacao']) data[k] = (data[k] || []).filter(campoVisivel);
      fillJump();
      drawData();
      updateDynamicSizes();
    },
    setPicked(lat, lng, tipo) {
      picked = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng), tipo: tipo || picked?.tipo || quickPickTipo || 'queimada' } : null;
      drawAuthorLayer();
    },
    setPickTipo(tipo) { quickPickTipo = tipo || 'queimada'; if (picked) { picked.tipo = quickPickTipo; drawAuthorLayer(); } },
    startQuickPick(tipo, message, cb) {
      quickPickTipo = tipo || 'queimada';
      quickPickCb = cb;
      container.classList.add('is-quick-pick');
      pickBanner.textContent = message || '🔥 Toque no Planeta Brasil para marcar o local do foco';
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
      if (selectedVertexIdx >= polygonPts.length) selectedVertexIdx = -1;
      if (color) polygonColor = color;
      if (dashed !== undefined) polygonDashed = !!dashed;
      drawAuthorLayer();
    },
    undoPolygonPoint() {
      if (polygonUndoStack.length) polygonPts = polygonUndoStack.pop();
      else polygonPts = polygonPts.slice(0, -1);
      if (selectedVertexIdx >= polygonPts.length) selectedVertexIdx = -1;
      drawAuthorLayer();
      opts.onPolygonChange?.(polygonPts.slice());
    },
    clearPolygon() { pushPolygonUndo(); polygonPts = []; selectedVertexIdx = -1; drawAuthorLayer(); opts.onPolygonChange?.([]); },
    scalePolygon,
    smoothPolygon,
    removeSelectedVertex,
    getSelectedVertex: () => selectedVertexIdx,
    getPolygonAreaKm2: () => polygonAreaKm2(polygonPts),
    formatPolygonArea: () => formatPolygonArea(polygonPts),
    focusPoint(p) {
      if (!p || p.latitude == null || p.longitude == null) return;
      flyTo(Number(p.latitude), Number(p.longitude), 9);
      showPopup(Number(p.latitude), Number(p.longitude), body => {
        if (!p.anonimo && p.autor_nome) {
          const row = el(p.autor_key ? 'a' : 'div', undefined, 'gm-pop-author');
          if (p.autor_key) row.href = `/perfil/?u=${encodeURIComponent(p.autor_key)}`;
          const av = el('span', undefined, 'gm-pop-av');
          if (p.autor_avatar) { const im = el('img'); im.src = p.autor_avatar; im.alt = p.autor_nome; av.append(im); }
          else av.textContent = p.autor_nome.trim().charAt(0).toUpperCase() || 'E';
          row.append(av, el('span', p.autor_nome));
          body.append(row);
        }
        body.append(el('strong', `${p.categoriaEmoji || '📍'} ${p.nome}`), el('div', p.categoriaLabel || p.categoria, 'gm-pop-sub'));
        if (p.descricao) body.append(el('p', p.descricao, 'gm-pop-desc'));
      });
    },
    focusVegetacao(v) {
      if (!v || v.latitude == null || v.longitude == null) return;
      flyTo(Number(v.latitude), Number(v.longitude), 9);
      showPopup(Number(v.latitude), Number(v.longitude), body => {
        if (v.autor_nome) {
          const row = el(v.autor_key ? 'a' : 'div', undefined, 'gm-pop-author');
          if (v.autor_key) row.href = `/perfil/?u=${encodeURIComponent(v.autor_key)}`;
          const av = el('span', undefined, 'gm-pop-av');
          if (v.autor_avatar) { const im = el('img'); im.src = v.autor_avatar; im.alt = v.autor_nome; av.append(im); }
          else av.textContent = v.autor_nome.trim().charAt(0).toUpperCase() || 'E';
          row.append(av, el('span', v.autor_nome));
          body.append(row);
        }
        body.append(
          el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`),
          el('div', v.especie || (v.tipo === 'arvore' ? 'Árvore' : 'Vegetação / Planta'), 'gm-pop-sub')
        );
        if (v.descricao) body.append(el('p', v.descricao.slice(0, 220), 'gm-pop-desc'));
        if (v.imagens?.length) {
          const imgs = el('div', undefined, 'gm-pop-imgs');
          v.imagens.slice(0, 3).forEach(u => { const im = el('img'); im.src = u; im.alt = v.nome; imgs.append(im); });
          body.append(imgs);
        }
      });
    },
    focusTrail(tr) {
      const pts = (tr?.pontos || []).map(p => [Number(p.lat), Number(p.lng)]);
      if (pts.length < 2) return;
      fitCoords(pts, 1.8);
      const midPt = pts[Math.floor(pts.length / 2)];
      const sPt = pts[0], ePt = pts[pts.length - 1];
      showPopup(midPt[0], midPt[1], body => {
        if (tr.autor_nome) {
          const row = el(tr.autor_key ? 'a' : 'div', undefined, 'gm-pop-author');
          if (tr.autor_key) row.href = `/perfil/?u=${encodeURIComponent(tr.autor_key)}`;
          const av = el('span', undefined, 'gm-pop-av');
          if (tr.autor_avatar) { const im = el('img'); im.src = tr.autor_avatar; im.alt = tr.autor_nome; av.append(im); }
          else av.textContent = tr.autor_nome.trim().charAt(0).toUpperCase() || 'E';
          row.append(av, el('span', tr.autor_nome));
          body.append(row);
        }
        body.append(
          el('strong', `${tr.modalidadeEmoji || '🚶'} ${tr.nome}`),
          el('div', `${tr.modalidadeLabel || 'A pé'} · Dificuldade: ${tr.dificuldadeLabel || 'Moderada'} · ${fmtDist(tr.distancia_m)}`, 'gm-pop-sub'),
          el('div', `🚩 Saída (${sPt[0].toFixed(3)}°, ${sPt[1].toFixed(3)}°) → 🏁 Chegada (${ePt[0].toFixed(3)}°, ${ePt[1].toFixed(3)}°)`, 'gm-pop-route')
        );
        if (tr.descricao) body.append(el('p', tr.descricao, 'gm-pop-desc'));
      });
    },
    focusDeepLink(dl) {
      if (!dl || typeof dl !== 'object') return false;
      if (dl.denuncia) {
        const d = (data.denuncias || []).find(x => x.id === dl.denuncia);
        if (d && d.latitude != null && d.longitude != null) {
          flyTo(Number(d.latitude), Number(d.longitude), 0.07);
          opts.onSelectDenuncia?.(d);
          const emoji = d.tipoEmoji || TIPO_EMOJI[d.tipo] || '⚠';
          showPopup(d.latitude, d.longitude, body => {
            appendPopupAuthor(body, d);
            body.append(
              el('strong', `${emoji} ${d.tipoLabel || d.tipo}`),
              el('div', `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}`, 'gm-pop-sub'),
              el('p', (d.descricao || '').slice(0, 220), 'gm-pop-desc')
            );
            const acts = el('div', undefined, 'gm-pop-actions');
            acts.append(
              makeShareLinkBtn({ denuncia: d.id, lat: d.latitude, lng: d.longitude }, d.tipoLabel || d.tipo),
              makeSnapshotBtn(`${emoji} ${d.tipoLabel || d.tipo}`, d.comunidade || '', `${Number(d.latitude).toFixed(2)}°, ${Number(d.longitude).toFixed(2)}°`, { lat: Number(d.latitude), lng: Number(d.longitude) })
            );
            body.append(acts);
          });
          return true;
        }
      }
      if (dl.terra) {
        const t = (data.terras || []).find(x => x.id === dl.terra);
        if (t?.coordenadas?.length) {
          fitCoords(t.coordenadas, 1.8);
          openTerraPopup(t);
          return true;
        }
      }
      if (dl.uf && dl.municipio) {
        const uf = String(dl.uf).toUpperCase();
        showMunicipios = true;
        muniBtn.setAttribute('aria-pressed', 'true');
        pinnedMuniUf = uf;
        fetchMunicipiosUf(uf).then(list => {
          const m = (list || []).find(x => x.id === String(dl.municipio));
          drawMunicipios(true);
          if (m?.rings?.length) {
            fitCoords(m.rings[0], 1.8);
            const isMarajo = !!m.marajo;
            showPopup(m.center[0], m.center[1], body => {
              body.append(
                el('strong', `${isMarajo ? '🏝️ ' : '🏛️ '}${m.nome} · ${m.uf}`),
                el('div', `${isMarajo ? 'Arquipélago do Marajó · ' : ''}Município IBGE ${m.id}`, 'gm-pop-sub')
              );
              const row = el('div', undefined, 'gm-pop-actions');
              row.append(
                makeShareLinkBtn({ uf: m.uf, municipio: m.id, lat: m.center[0], lng: m.center[1], regiao: `${m.nome} · ${m.uf}` }, `${m.nome} (${m.uf})`),
                makeSnapshotBtn(`${isMarajo ? '🏝️ ' : '🏛️ '}${m.nome} · ${m.uf}`, `${isMarajo ? 'Arquipélago do Marajó · ' : ''}IBGE ${m.id}`, `${m.center[0].toFixed(2)}°, ${m.center[1].toFixed(2)}°`, { coords: m.rings?.[0], lat: m.center[0], lng: m.center[1] })
              );
              body.append(row);
            });
          }
        });
        return true;
      }
      if (dl.lat != null && dl.lng != null) {
        const la = Number(dl.lat), ln = Number(dl.lng);
        if (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180) {
          flyTo(la, ln, 0.09);
          showPopup(la, ln, body => {
            body.append(
              el('strong', `📍 ${dl.regiao || 'Região compartilhada'}`),
              el('div', `${la.toFixed(4)}°, ${ln.toFixed(4)}°`, 'gm-pop-sub')
            );
            const row = el('div', undefined, 'gm-pop-actions');
            row.append(makeShareLinkBtn({ lat: la, lng: ln, regiao: dl.regiao || '' }, dl.regiao || 'Região'));
            body.append(row);
          });
          return true;
        }
      }
      return false;
    },
    flyTo, fitCoords, resetView, locateUser, toggleFullscreen, setFullscreen, isFullscreen: isFs
  };
}

window.OpyGeoMap = { create, project: projectFlat, unproject: unprojectFlat, BR_STATES, BR_NATURE, BIOMAS, TIPO_COLORS, TIPO_EMOJI, STATUS_TERRA };
})();
