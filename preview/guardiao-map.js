/* OpyGeoMap — Motor de Mapa Territorial Próprio do Etnias.site (100% nativo HTML/CSS/JS/SVG, zero dependências externas, funciona offline) */
(() => {
'use strict';

const NS = 'http://www.w3.org/2000/svg';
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

// Projeção Web Mercator normalizada focada no Brasil (lat: +6.5..-35.0, lng: -75.5..-33.0) -> espaço 1000x1000
const MIN_LNG = -75.5, MAX_LNG = -33.0;
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + (Math.max(-80, Math.min(80, lat)) * Math.PI) / 360));
const MAX_MY = mercY(6.5), MIN_MY = mercY(-35.0);
const LNG_SPAN = MAX_LNG - MIN_LNG;
const MY_SPAN = MAX_MY - MIN_MY;
const MAP_W = 1000;
const MAP_H = Math.round(MAP_W * (MY_SPAN / ((LNG_SPAN * Math.PI) / 180)));

function project(lat, lng) {
  const x = ((lng - MIN_LNG) / LNG_SPAN) * MAP_W;
  const y = ((MAX_MY - mercY(lat)) / MY_SPAN) * MAP_H;
  return [x, y];
}

function unproject(x, y) {
  const lng = MIN_LNG + (x / MAP_W) * LNG_SPAN;
  const my = MAX_MY - (y / MAP_H) * MY_SPAN;
  const lat = (2 * Math.atan(Math.exp(my)) - Math.PI / 2) * (180 / Math.PI);
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

function ringPath(coords) {
  if (!coords || coords.length < 2) return '';
  return coords.map(([la, ln], i) => {
    const [x, y] = project(la, ln);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ') + ' Z';
}

function linePath(coords) {
  if (!coords || coords.length < 2) return '';
  return coords.map(([la, ln], i) => {
    const [x, y] = project(la, ln);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function centroid(coords) {
  if (!coords || !coords.length) return [-14.235, -51.925];
  let la = 0, ln = 0;
  for (const [a, b] of coords) { la += a; ln += b; }
  return [la / coords.length, ln / coords.length];
}

// Cartografia vetorial simplificada e geograficamente fiel das 27 Unidades Federativas do Brasil [lat, lng]
const BR_STATES = [
  { uf: 'RR', nome: 'Roraima', bioma: 'amazonia', c: [2.1, -61.4], pts: [[5.25,-60.75],[4.4,-59.8],[1.5,-59.7],[0.9,-59.0],[-1.0,-59.8],[-1.5,-61.6],[-0.3,-62.3],[1.3,-64.2],[2.7,-64.6],[4.4,-64.2],[5.1,-62.2]] },
  { uf: 'AP', nome: 'Amapá', bioma: 'amazonia', c: [1.4, -51.8], pts: [[4.3,-51.5],[2.1,-50.5],[0.0,-50.9],[-1.2,-52.0],[0.3,-53.5],[2.3,-54.8],[3.6,-53.2]] },
  { uf: 'AM', nome: 'Amazonas', bioma: 'amazonia', c: [-3.9, -64.7], pts: [[2.2,-66.9],[1.4,-64.3],[-0.3,-62.3],[-1.5,-61.6],[-0.9,-59.8],[-2.4,-56.7],[-4.4,-56.3],[-7.5,-58.1],[-8.8,-58.9],[-9.8,-61.8],[-8.0,-63.2],[-9.5,-66.6],[-7.4,-70.3],[-7.2,-73.8],[-4.3,-70.0],[-1.5,-69.5],[1.2,-69.8]] },
  { uf: 'PA', nome: 'Pará', bioma: 'amazonia', c: [-3.9, -52.5], pts: [[2.3,-54.8],[0.3,-53.5],[-1.2,-52.0],[-0.1,-49.9],[-0.6,-47.2],[-1.1,-46.1],[-4.9,-47.5],[-5.5,-48.6],[-9.8,-50.2],[-9.8,-54.8],[-8.8,-58.9],[-7.5,-58.1],[-4.4,-56.3],[-2.4,-56.7],[-0.9,-59.8],[1.2,-58.5]] },
  { uf: 'AC', nome: 'Acre', bioma: 'amazonia', c: [-9.0, -70.5], pts: [[-7.2,-73.8],[-7.4,-70.3],[-9.5,-66.6],[-11.0,-68.7],[-11.0,-70.5],[-9.9,-72.9]] },
  { uf: 'RO', nome: 'Rondônia', bioma: 'amazonia', c: [-10.9, -62.8], pts: [[-8.0,-63.2],[-9.8,-61.8],[-11.5,-60.0],[-13.7,-60.6],[-13.2,-63.6],[-12.1,-65.3],[-9.8,-65.4],[-9.5,-66.6]] },
  { uf: 'TO', nome: 'Tocantins', bioma: 'cerrado', c: [-10.2, -48.3], pts: [[-5.2,-48.3],[-6.7,-47.4],[-9.8,-46.0],[-13.4,-46.4],[-13.1,-48.4],[-12.6,-50.4],[-9.8,-50.2],[-5.5,-48.6]] },
  { uf: 'MA', nome: 'Maranhão', bioma: 'amazonia', c: [-5.1, -45.3], pts: [[-1.1,-46.1],[-2.3,-44.1],[-2.8,-41.8],[-5.1,-42.8],[-7.4,-44.8],[-10.2,-45.9],[-9.8,-46.0],[-6.7,-47.4],[-4.9,-47.5]] },
  { uf: 'PI', nome: 'Piauí', bioma: 'caatinga', c: [-7.4, -42.7], pts: [[-2.8,-41.8],[-3.1,-41.2],[-5.4,-40.9],[-7.6,-40.5],[-10.9,-42.9],[-10.8,-45.1],[-10.2,-45.9],[-7.4,-44.8],[-5.1,-42.8]] },
  { uf: 'CE', nome: 'Ceará', bioma: 'caatinga', c: [-5.2, -39.4], pts: [[-2.9,-41.2],[-2.8,-39.9],[-3.7,-38.5],[-4.8,-37.3],[-6.8,-38.5],[-7.8,-39.1],[-7.6,-40.5],[-5.4,-40.9]] },
  { uf: 'RN', nome: 'Rio Grande do Norte', bioma: 'caatinga', c: [-5.8, -36.6], pts: [[-4.8,-37.3],[-5.1,-35.5],[-6.4,-35.0],[-6.9,-36.8],[-6.8,-38.5]] },
  { uf: 'PB', nome: 'Paraíba', bioma: 'caatinga', c: [-7.1, -36.8], pts: [[-6.4,-35.0],[-7.5,-34.8],[-7.8,-36.9],[-7.8,-38.5],[-6.8,-38.5],[-6.9,-36.8]] },
  { uf: 'PE', nome: 'Pernambuco', bioma: 'caatinga', c: [-8.3, -37.9], pts: [[-7.5,-34.8],[-8.9,-35.1],[-9.4,-38.2],[-9.5,-40.5],[-7.8,-40.7],[-7.8,-38.5],[-7.8,-36.9]] },
  { uf: 'AL', nome: 'Alagoas', bioma: 'mata_atlantica', c: [-9.6, -36.6], pts: [[-8.9,-35.1],[-10.5,-36.4],[-9.4,-38.2]] },
  { uf: 'SE', nome: 'Sergipe', bioma: 'mata_atlantica', c: [-10.6, -37.4], pts: [[-10.5,-36.4],[-11.5,-37.4],[-10.9,-38.1],[-9.6,-37.8]] },
  { uf: 'BA', nome: 'Bahia', bioma: 'caatinga', c: [-12.6, -41.7], pts: [[-9.4,-38.2],[-10.9,-38.1],[-11.5,-37.4],[-13.0,-38.5],[-15.8,-38.9],[-18.3,-39.7],[-17.9,-41.0],[-15.1,-43.9],[-14.8,-46.3],[-11.4,-46.3],[-10.8,-45.1],[-10.9,-42.9],[-9.5,-40.5]] },
  { uf: 'MT', nome: 'Mato Grosso', bioma: 'cerrado', c: [-12.8, -55.9], pts: [[-8.8,-58.9],[-9.8,-54.8],[-9.8,-50.2],[-12.6,-50.4],[-16.0,-52.0],[-17.9,-53.2],[-17.5,-57.5],[-16.2,-59.9],[-13.7,-60.6],[-11.5,-60.0],[-9.8,-61.8]] },
  { uf: 'GO', nome: 'Goiás', bioma: 'cerrado', c: [-15.9, -49.6], pts: [[-12.6,-50.4],[-13.4,-46.4],[-14.8,-46.3],[-17.2,-47.3],[-18.6,-49.5],[-19.4,-51.0],[-17.9,-53.2],[-16.0,-52.0]] },
  { uf: 'DF', nome: 'Distrito Federal', bioma: 'cerrado', c: [-15.8, -47.9], pts: [[-15.5,-48.3],[-15.5,-47.3],[-16.1,-47.3],[-16.1,-48.3]] },
  { uf: 'MS', nome: 'Mato Grosso do Sul', bioma: 'pantanal', c: [-20.5, -54.8], pts: [[-17.5,-57.5],[-17.9,-53.2],[-19.4,-51.0],[-22.5,-53.1],[-24.0,-54.2],[-22.3,-55.8],[-22.1,-58.0],[-19.6,-58.0]] },
  { uf: 'MG', nome: 'Minas Gerais', bioma: 'cerrado', c: [-18.5, -44.6], pts: [[-14.8,-46.3],[-15.1,-43.9],[-17.9,-41.0],[-19.5,-40.9],[-21.2,-41.8],[-22.8,-45.0],[-22.0,-46.8],[-20.1,-47.8],[-19.4,-51.0],[-18.6,-49.5],[-17.2,-47.3]] },
  { uf: 'ES', nome: 'Espírito Santo', bioma: 'mata_atlantica', c: [-19.6, -40.5], pts: [[-18.3,-39.7],[-21.3,-40.9],[-21.2,-41.8],[-19.5,-40.9],[-17.9,-41.0]] },
  { uf: 'RJ', nome: 'Rio de Janeiro', bioma: 'mata_atlantica', c: [-22.3, -42.9], pts: [[-21.3,-40.9],[-22.9,-41.9],[-23.2,-44.7],[-22.4,-44.6],[-21.2,-41.8]] },
  { uf: 'SP', nome: 'São Paulo', bioma: 'mata_atlantica', c: [-22.3, -48.8], pts: [[-19.8,-51.0],[-20.1,-47.8],[-22.0,-46.8],[-22.8,-45.0],[-23.2,-44.7],[-25.2,-48.0],[-24.2,-49.5],[-22.6,-53.0]] },
  { uf: 'PR', nome: 'Paraná', bioma: 'mata_atlantica', c: [-24.6, -51.6], pts: [[-22.6,-53.0],[-24.2,-49.5],[-25.2,-48.0],[-25.9,-48.6],[-26.7,-51.5],[-26.2,-53.8],[-24.0,-54.2]] },
  { uf: 'SC', nome: 'Santa Catarina', bioma: 'mata_atlantica', c: [-27.2, -50.4], pts: [[-25.9,-48.6],[-28.6,-48.8],[-29.3,-49.8],[-27.2,-53.8],[-26.2,-53.8],[-26.7,-51.5]] },
  { uf: 'RS', nome: 'Rio Grande do Sul', bioma: 'pampa', c: [-29.8, -53.4], pts: [[-27.2,-53.8],[-29.3,-49.8],[-32.0,-52.0],[-33.7,-53.4],[-30.2,-57.6],[-28.2,-55.8]] }
];

const BIOMAS = {
  amazonia: { nome: 'Amazônia', fill: '#c8e4c2', darkFill: '#1b3824', stroke: '#4d7c4a' },
  cerrado: { nome: 'Cerrado', fill: '#e8dfc2', darkFill: '#3b341e', stroke: '#9b8347' },
  caatinga: { nome: 'Caatinga', fill: '#efd7b7', darkFill: '#45311d', stroke: '#b57b42' },
  mata_atlantica: { nome: 'Mata Atlântica', fill: '#d2e6d1', darkFill: '#213a2a', stroke: '#528062' },
  pantanal: { nome: 'Pantanal', fill: '#cbe3e4', darkFill: '#1e3a3d', stroke: '#468287' },
  pampa: { nome: 'Pampa', fill: '#dce4c6', darkFill: '#2e3821', stroke: '#73854c' }
};

// Principais rios sagrados e bacias hidrográficas do Brasil
const BR_RIVERS = [
  { nome: 'Rio Amazonas / Solimões', pts: [[-4.2,-70.0],[-3.4,-68.0],[-3.8,-65.0],[-3.1,-60.0],[-2.4,-54.7],[-1.2,-52.0],[-0.2,-50.1]] },
  { nome: 'Rio Negro', pts: [[1.2,-67.0],[-0.3,-65.0],[-1.5,-62.0],[-3.1,-60.0]] },
  { nome: 'Rio Madeira', pts: [[-9.8,-65.3],[-8.7,-63.9],[-6.0,-61.3],[-3.4,-58.8]] },
  { nome: 'Rio Tapajós', pts: [[-9.5,-57.8],[-7.2,-57.2],[-4.3,-56.0],[-2.4,-54.7]] },
  { nome: 'Rio Xingu', pts: [[-12.5,-53.2],[-9.5,-52.8],[-5.5,-52.5],[-3.2,-52.2],[-1.5,-52.1]] },
  { nome: 'Rio Araguaia', pts: [[-16.0,-52.3],[-12.8,-50.5],[-9.0,-49.9],[-5.4,-48.7]] },
  { nome: 'Rio Tocantins', pts: [[-13.8,-48.2],[-10.2,-48.4],[-5.4,-48.7],[-2.0,-49.3]] },
  { nome: 'Rio São Francisco', pts: [[-19.5,-46.0],[-15.0,-44.1],[-10.5,-42.5],[-9.4,-40.5],[-10.5,-36.4]] },
  { nome: 'Rio Paraguai', pts: [[-15.5,-57.2],[-18.0,-57.5],[-20.5,-57.8],[-22.1,-58.0]] },
  { nome: 'Rio Paraná', pts: [[-20.1,-51.0],[-22.5,-53.0],[-25.5,-54.6]] }
];

const BR_CITIES = [
  { nome: 'Manaus', lat: -3.119, lng: -60.021 },
  { nome: 'Boa Vista', lat: 2.823, lng: -60.675 },
  { nome: 'Belém', lat: -1.455, lng: -48.502 },
  { nome: 'Rio Branco', lat: -9.975, lng: -67.824 },
  { nome: 'Porto Velho', lat: -8.761, lng: -63.903 },
  { nome: 'Macapá', lat: 0.034, lng: -51.069 },
  { nome: 'Cuiabá', lat: -15.601, lng: -56.097 },
  { nome: 'Palmas', lat: -10.184, lng: -48.333 },
  { nome: 'São Luís', lat: -2.530, lng: -44.306 },
  { nome: 'Brasília', lat: -15.794, lng: -47.882 },
  { nome: 'Salvador', lat: -12.971, lng: -38.501 },
  { nome: 'Recife', lat: -8.047, lng: -34.877 },
  { nome: 'São Paulo', lat: -23.550, lng: -46.633 },
  { nome: 'Rio de Janeiro', lat: -22.906, lng: -43.172 },
  { nome: 'Porto Alegre', lat: -30.034, lng: -51.217 }
];

const TIPO_COLORS = {
  invasao: '#c43e22',
  queimada: '#ef6c00',
  poluicao_rio: '#0284c7',
  fauna_flora: '#2e7d32',
  desmatamento: '#78350f',
  conflito_armado: '#18181b'
};

const TIPO_EMOJI = {
  invasao: '⚔',
  queimada: '🔥',
  poluicao_rio: '💧',
  fauna_flora: '🌿',
  desmatamento: '🪓',
  conflito_armado: '⚠'
};

const STATUS_TERRA = {
  demarcada: { color: '#16a34a', label: 'Demarcada', emoji: '✓', dashed: false },
  homologada: { color: '#eab308', label: 'Homologada', emoji: '★', dashed: false },
  nao_demarcada: { color: '#dc2626', label: 'Não demarcada', emoji: '⚠', dashed: true }
};

function fmtDist(m) {
  if (!m) return '0 m';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

function create(container, opts = {}) {
  const mode = opts.mode || 'view'; // 'view' | 'pick' | 'polygon'
  let theme = opts.theme || 'territorial'; // 'territorial' | 'politico' | 'noturno'
  let showBiomes = opts.showBiomes !== false;
  let showRivers = opts.showRivers !== false;
  let showStates = opts.showStates !== false;

  // Viewport: viewBox [vx, vy, vw, vh] no espaço vetorial 1000 x MAP_H
  let vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  const minW = 28; // zoom ~35x
  const maxW = MAP_W * 1.15;

  let data = { denuncias: [], terras: [], pontos: [], trilhas: [], vegetacao: [] };
  let picked = opts.picked || null; // { lat, lng, tipo }
  let polygonPts = Array.isArray(opts.polygonPts) ? opts.polygonPts.slice() : [];
  let polygonColor = opts.polygonColor || '#16a34a';
  let polygonDashed = !!opts.polygonDashed;
  let userGps = null;

  container.classList.add('opy-geomap-wrap');
  container.dataset.mapTheme = theme;
  container.replaceChildren();

  const svg = svgEl('svg', {
    class: 'opy-geomap-svg',
    viewBox: `0 0 ${MAP_W} ${MAP_H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'application',
    'aria-label': 'Mapa Territorial Próprio do Etnias — Guardião da Floresta'
  });

  // Camadas ordenadas
  const gBg = svgEl('g', { class: 'gm-layer-bg' });
  const gGrid = svgEl('g', { class: 'gm-layer-grid' });
  const gStates = svgEl('g', { class: 'gm-layer-states' });
  const gRivers = svgEl('g', { class: 'gm-layer-rivers' });
  const gCities = svgEl('g', { class: 'gm-layer-cities' });
  const gTerras = svgEl('g', { class: 'gm-layer-terras' });
  const gTrilhas = svgEl('g', { class: 'gm-layer-trilhas' });
  const gPontos = svgEl('g', { class: 'gm-layer-pontos' });
  const gVeg = svgEl('g', { class: 'gm-layer-veg' });
  const gDenuncias = svgEl('g', { class: 'gm-layer-denuncias' });
  const gAuthor = svgEl('g', { class: 'gm-layer-author' });
  const gGps = svgEl('g', { class: 'gm-layer-gps' });
  svg.append(gBg, gGrid, gStates, gRivers, gCities, gTerras, gTrilhas, gPontos, gVeg, gDenuncias, gAuthor, gGps);

  // Popup flutuante nativo
  const popup = el('div', undefined, 'opy-gm-popup');
  popup.hidden = true;

  // Controles superiores (estilo + zoom rápido)
  const topBar = el('div', undefined, 'opy-gm-topbar');
  const styleSel = el('select', undefined, 'opy-gm-sel');
  styleSel.setAttribute('aria-label', 'Estilo do mapa');
  [['territorial', '🌿 Biomas'], ['politico', '🗺️ Político'], ['noturno', '🌙 Noturno']].forEach(([v, l]) => styleSel.append(new Option(l, v)));
  styleSel.value = theme;
  styleSel.onchange = () => { theme = styleSel.value; container.dataset.mapTheme = theme; drawBase(); };

  const jumpSel = el('select', undefined, 'opy-gm-sel');
  jumpSel.setAttribute('aria-label', 'Ir para estado ou território');
  const fillJump = () => {
    jumpSel.replaceChildren(new Option('Ir para…', ''));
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
  };
  jumpSel.onchange = () => {
    const val = jumpSel.value;
    if (!val) return;
    if (val.startsWith('ti:')) {
      const t = (data.terras || []).find(x => x.id === val.slice(3));
      if (t?.coordenadas?.length) fitCoords(t.coordenadas, 1.8);
    } else if (val.startsWith('uf:')) {
      const st = BR_STATES.find(x => x.uf === val.slice(3));
      if (st?.pts?.length) fitCoords(st.pts, 1.4);
    }
    jumpSel.value = '';
  };

  const riversBtn = el('button', '〰 Rios', 'opy-gm-chip');
  riversBtn.type = 'button';
  riversBtn.setAttribute('aria-pressed', String(showRivers));
  riversBtn.onclick = () => { showRivers = !showRivers; riversBtn.setAttribute('aria-pressed', String(showRivers)); gRivers.style.display = showRivers ? '' : 'none'; };

  topBar.append(styleSel, jumpSel, riversBtn);

  // Controles de zoom laterais
  const controls = el('div', undefined, 'opy-gm-controls');
  const mkCtrl = (txt, title, fn) => {
    const b = el('button', txt, 'opy-gm-ctrl');
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.onclick = fn;
    return b;
  };
  controls.append(
    mkCtrl('+', 'Aproximar', () => zoomBy(0.72)),
    mkCtrl('−', 'Afastar', () => zoomBy(1.38)),
    mkCtrl('◎', 'Centralizar Brasil', () => resetView()),
    mkCtrl('📍', 'Minha localização (GPS)', () => locateUser())
  );
  if (mode === 'view') {
    controls.append(mkCtrl('⛶', 'Tela cheia', () => {
      if (document.fullscreenElement === container) document.exitFullscreen?.();
      else container.requestFullscreen?.().catch(() => {});
    }));
  }

  // Rodapé com coordenadas dinâmicas + escala + selo soberano
  const footBar = el('div', undefined, 'opy-gm-foot');
  const coordOut = el('span', 'Brasil · -14.23°, -51.92°', 'opy-gm-coords');
  const scaleOut = el('span', '', 'opy-gm-scale');
  const badgeOut = el('span', 'Mapa Territorial Etnias · Nativo', 'opy-gm-badge');
  footBar.append(coordOut, scaleOut, badgeOut);

  container.append(svg, topBar, controls, popup, footBar);

  function updateViewBox() {
    vb.w = Math.max(minW, Math.min(maxW, vb.w));
    vb.h = vb.w * (MAP_H / MAP_W);
    const padX = vb.w * 0.25, padY = vb.h * 0.25;
    vb.x = Math.max(-padX, Math.min(MAP_W - vb.w + padX, vb.x));
    vb.y = Math.max(-padY, Math.min(MAP_H - vb.h + padY, vb.y));
    svg.setAttribute('viewBox', `${vb.x.toFixed(2)} ${vb.y.toFixed(2)} ${vb.w.toFixed(2)} ${vb.h.toFixed(2)}`);
    updateScale();
    updateDynamicSizes();
  }

  function zoomScaleFactor() {
    return vb.w / MAP_W;
  }

  function updateScale() {
    // 1000 unidades de largura ≈ 42.5° de longitude (~4600 km no centro do Brasil)
    const kmFull = 4550 * zoomScaleFactor();
    const kmBar = kmFull * 0.14;
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(n => n >= kmBar) || 1000;
    scaleOut.textContent = nice >= 1 ? `━ ${nice} km` : `━ ${Math.round(nice * 1000)} m`;
  }

  function updateDynamicSizes() {
    const k = zoomScaleFactor();
    // Escala marcadores e rótulos suavemente para nunca ficarem gigantes no zoom próximo
    const pinScale = Math.max(0.18, Math.min(1.05, Math.pow(k, 0.72)));
    svg.style.setProperty('--gm-k', String(k));
    svg.style.setProperty('--gm-pin-s', String(pinScale));
    gCities.style.display = k < 0.78 ? '' : 'none';
  }

  function zoomBy(factor, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) {
    const nextW = Math.max(minW, Math.min(maxW, vb.w * factor));
    const ratio = nextW / vb.w;
    vb.x = cx - (cx - vb.x) * ratio;
    vb.y = cy - (cy - vb.y) * ratio;
    vb.w = nextW;
    updateViewBox();
  }

  function resetView() {
    vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
    updateViewBox();
  }

  function fitCoords(coords, padFactor = 1.5) {
    if (!coords || !coords.length) return resetView();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [la, ln] of coords) {
      const [x, y] = project(la, ln);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(35, (maxX - minX) * padFactor);
    const spanY = Math.max(35, (maxY - minY) * padFactor);
    const targetW = Math.max(minW, Math.min(maxW, Math.max(spanX, spanY * (MAP_W / MAP_H))));
    const targetH = targetW * (MAP_H / MAP_W);
    vb.w = targetW;
    vb.h = targetH;
    vb.x = (minX + maxX) / 2 - targetW / 2;
    vb.y = (minY + maxY) / 2 - targetH / 2;
    updateViewBox();
  }

  function flyTo(lat, lng, zoomFactor = 0.22) {
    const [x, y] = project(lat, lng);
    vb.w = Math.max(minW, Math.min(maxW, MAP_W * zoomFactor));
    vb.h = vb.w * (MAP_H / MAP_W);
    vb.x = x - vb.w / 2;
    vb.y = y - vb.h / 2;
    updateViewBox();
  }

  function clientToSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: MAP_W / 2, y: MAP_H / 2 };
    // preserveAspectRatio xMidYMid meet
    const scale = Math.min(rect.width / vb.w, rect.height / vb.h);
    const renderedW = vb.w * scale;
    const renderedH = vb.h * scale;
    const offX = rect.left + (rect.width - renderedW) / 2;
    const offY = rect.top + (rect.height - renderedH) / 2;
    return {
      x: vb.x + (clientX - offX) / scale,
      y: vb.y + (clientY - offY) / scale
    };
  }

  function showPopup(lat, lng, buildFn) {
    popup.replaceChildren();
    const closeB = el('button', '✕', 'opy-gm-popup-close');
    closeB.type = 'button'; closeB.setAttribute('aria-label', 'Fechar');
    closeB.onclick = () => { popup.hidden = true; };
    const body = el('div', undefined, 'opy-gm-popup-body');
    buildFn(body);
    popup.append(closeB, body);
    popup.hidden = false;
  }

  function drawBase() {
    gBg.replaceChildren(svgEl('rect', { x: -400, y: -400, width: MAP_W + 800, height: MAP_H + 800, class: 'gm-ocean' }));

    // Grade geográfica a cada 5 graus
    gGrid.replaceChildren();
    for (let ln = -75; ln <= -35; ln += 5) {
      const [x] = project(0, ln);
      gGrid.append(svgEl('line', { x1: x, y1: -50, x2: x, y2: MAP_H + 50, class: 'gm-grid-line' }));
    }
    for (let la = -35; la <= 5; la += 5) {
      const [, y] = project(la, -55);
      gGrid.append(svgEl('line', { x1: -50, y1: y, x2: MAP_W + 50, y2: y, class: 'gm-grid-line' }));
    }

    // 27 Estados com biomas
    gStates.replaceChildren();
    for (const st of BR_STATES) {
      const bio = BIOMAS[st.bioma] || BIOMAS.cerrado;
      let fill = bio.fill;
      if (theme === 'noturno') fill = bio.darkFill;
      else if (theme === 'politico') fill = '#efe9dc';
      const p = svgEl('path', {
        d: ringPath(st.pts),
        fill,
        class: 'gm-state',
        'data-uf': st.uf
      });
      const title = svgEl('title');
      title.textContent = `${st.nome} (${st.uf}) · Bioma ${bio.nome}`;
      p.append(title);
      gStates.append(p);

      const [cx, cy] = project(st.c[0], st.c[1]);
      const lbl = svgEl('text', { x: cx.toFixed(1), y: cy.toFixed(1), class: 'gm-uf-label' });
      lbl.textContent = st.uf;
      gStates.append(lbl);
    }

    // Rios principais
    gRivers.replaceChildren();
    for (const rv of BR_RIVERS) {
      const p = svgEl('path', { d: linePath(rv.pts), class: 'gm-river' });
      const title = svgEl('title'); title.textContent = rv.nome; p.append(title);
      gRivers.append(p);
    }
    gRivers.style.display = showRivers ? '' : 'none';

    // Cidades de referência (aparecem ao aproximar)
    gCities.replaceChildren();
    for (const ct of BR_CITIES) {
      const [x, y] = project(ct.lat, ct.lng);
      const grp = svgEl('g', { class: 'gm-city', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      grp.append(svgEl('circle', { r: 2.2, class: 'gm-city-dot' }));
      const t = svgEl('text', { x: 4, y: 2, class: 'gm-city-label' });
      t.textContent = ct.nome;
      grp.append(t);
      gCities.append(grp);
    }
  }

  function drawData() {
    fillJump();

    // 1. Terras Indígenas (polígonos + placas)
    gTerras.replaceChildren();
    for (const t of data.terras || []) {
      if (!Array.isArray(t.coordenadas) || t.coordenadas.length < 3) continue;
      const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
      const meta = STATUS_TERRA[stKey] || STATUS_TERRA.nao_demarcada;
      const poly = svgEl('path', {
        d: ringPath(t.coordenadas),
        fill: meta.color,
        'fill-opacity': '0.24',
        stroke: meta.color,
        'stroke-width': '2.2',
        'vector-effect': 'non-scaling-stroke',
        ...(meta.dashed ? { 'stroke-dasharray': '6 5' } : {}),
        class: 'gm-terra-poly'
      });
      const openTerra = e => {
        e.stopPropagation();
        const c = centroid(t.coordenadas);
        showPopup(c[0], c[1], body => {
          body.append(
            el('strong', t.nome),
            el('div', `Povo ${t.povo}`, 'gm-pop-sub'),
            el('span', `${meta.emoji} ${meta.label}`, 'gm-pop-pill')
          );
          body.lastChild.style.background = meta.color;
          if (t.observacoes) body.append(el('p', t.observacoes, 'gm-pop-desc'));
          const zb = el('button', 'Aproximar território', 'preview-secondary cx-mini-btn');
          zb.type = 'button';
          zb.onclick = () => fitCoords(t.coordenadas, 1.8);
          body.append(zb);
        });
      };
      poly.addEventListener('click', openTerra);
      gTerras.append(poly);

      const [cx, cy] = project(...centroid(t.coordenadas));
      const marker = svgEl('g', { class: 'gm-pin-scaled gm-terra-sign', transform: `translate(${cx.toFixed(1)},${cy.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const pillW = Math.min(132, Math.max(70, t.nome.length * 6.2 + 18));
      inner.append(
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -10, stroke: meta.color, 'stroke-width': 2 }),
        svgEl('circle', { cx: 0, cy: 0, r: 3.8, fill: meta.color, stroke: '#fff', 'stroke-width': 1.4 }),
        svgEl('rect', { x: -pillW / 2, y: -28, width: pillW, height: 18, rx: 6, fill: meta.color, stroke: '#fff', 'stroke-width': 1.2 })
      );
      const txt = svgEl('text', { x: 0, y: -16, 'text-anchor': 'middle', class: 'gm-terra-txt' });
      txt.textContent = `${meta.emoji} ${t.nome.slice(0, 18)}`;
      inner.append(txt);
      marker.append(inner);
      marker.addEventListener('click', openTerra);
      gTerras.append(marker);
    }

    // 2. Trilhas GPS
    gTrilhas.replaceChildren();
    for (const tr of data.trilhas || []) {
      const pts = (tr.pontos || []).map(p => [p.lat, p.lng]);
      if (pts.length < 2) continue;
      const line = svgEl('path', {
        d: linePath(pts),
        fill: 'none',
        stroke: '#0c8a5a',
        'stroke-width': 3.2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'vector-effect': 'non-scaling-stroke',
        class: 'gm-trilha'
      });
      line.addEventListener('click', e => {
        e.stopPropagation();
        showPopup(pts[0][0], pts[0][1], body => {
          body.append(
            el('strong', `🥾 ${tr.nome}`),
            el('div', `${fmtDist(tr.distancia_m)} · ${pts.length} pontos GPS`, 'gm-pop-sub')
          );
          if (tr.descricao) body.append(el('p', tr.descricao, 'gm-pop-desc'));
        });
      });
      gTrilhas.append(line);
    }

    // 3. Pontos de Interesse (Coleta)
    gPontos.replaceChildren();
    for (const p of data.pontos || []) {
      const [x, y] = project(p.latitude, p.longitude);
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-ponto-pin', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(svgEl('circle', { r: 8.5, fill: '#c9a84c', stroke: '#0c2340', 'stroke-width': 2 }));
      const em = svgEl('text', { x: 0, y: 3.5, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = p.categoriaEmoji || '📍';
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        e.stopPropagation();
        showPopup(p.latitude, p.longitude, body => {
          body.append(
            el('strong', `${p.categoriaEmoji || '📍'} ${p.nome}`),
            el('div', p.categoriaLabel || p.categoria, 'gm-pop-sub')
          );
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
      const [x, y] = project(v.latitude, v.longitude);
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-veg-pin', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const bg = v.tipo === 'arvore' ? '#1b6b3a' : '#4d8b31';
      inner.append(
        svgEl('path', { d: 'M0,0 C-7,-9 -11,-15 -11,-21 A11,11 0 1,1 11,-21 C11,-15 7,-9 0,0 Z', fill: bg, stroke: '#fff', 'stroke-width': 1.6 })
      );
      const em = svgEl('text', { x: 0, y: -17, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = v.tipo === 'arvore' ? '🌳' : '🌿';
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        e.stopPropagation();
        if (opts.onSelectVegetacao) opts.onSelectVegetacao(v);
        showPopup(v.latitude, v.longitude, body => {
          body.append(
            el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`),
            el('div', v.especie || (v.tipo === 'arvore' ? 'Árvore' : 'Vegetação'), 'gm-pop-sub')
          );
          if (v.descricao) body.append(el('p', v.descricao.slice(0, 160), 'gm-pop-desc'));
        });
      });
      gVeg.append(grp);
    }

    // 5. Denúncias Territoriais
    gDenuncias.replaceChildren();
    for (const d of data.denuncias || []) {
      const [x, y] = project(d.latitude, d.longitude);
      const color = TIPO_COLORS[d.tipo] || '#c43e22';
      const emoji = d.tipoEmoji || TIPO_EMOJI[d.tipo] || '⚠';
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-den-pin', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      if (d.status === 'verificado') {
        inner.append(svgEl('circle', { cx: 0, cy: -21, r: 15, fill: color, 'fill-opacity': '0.22' }));
      }
      inner.append(
        svgEl('path', { d: 'M0,0 C-8,-10 -12,-16 -12,-22 A12,12 0 1,1 12,-22 C12,-16 8,-10 0,0 Z', fill: color, stroke: '#fff', 'stroke-width': 1.8 })
      );
      const em = svgEl('text', { x: 0, y: -18, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = emoji;
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        e.stopPropagation();
        if (opts.onSelectDenuncia) opts.onSelectDenuncia(d);
        showPopup(d.latitude, d.longitude, body => {
          body.append(
            el('strong', `${emoji} ${d.tipoLabel || d.tipo}`),
            el('div', `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}${d.status === 'verificado' ? ' · ✓ Verificada' : ''}`, 'gm-pop-sub'),
            el('p', d.descricao.slice(0, 200) + (d.descricao.length > 200 ? '…' : ''), 'gm-pop-desc')
          );
          if (d.cosmovisao) body.append(el('p', `“${d.cosmovisao.slice(0, 140)}”`, 'gm-pop-cosmo'));
        });
      });
      gDenuncias.append(grp);
    }

    drawAuthorLayer();
    updateDynamicSizes();
  }

  function drawAuthorLayer() {
    gAuthor.replaceChildren();
    if (mode === 'pick' && picked && Number.isFinite(picked.lat) && Number.isFinite(picked.lng)) {
      const [x, y] = project(picked.lat, picked.lng);
      const color = TIPO_COLORS[picked.tipo] || '#b91c1c';
      const emoji = TIPO_EMOJI[picked.tipo] || '📍';
      const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(
        svgEl('circle', { cx: 0, cy: 0, r: 6, fill: color, 'fill-opacity': '0.35' }),
        svgEl('path', { d: 'M0,0 C-8,-10 -12,-16 -12,-22 A12,12 0 1,1 12,-22 C12,-16 8,-10 0,0 Z', fill: color, stroke: '#fff', 'stroke-width': 2 })
      );
      const em = svgEl('text', { x: 0, y: -18, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = emoji;
      inner.append(em);
      grp.append(inner);
      gAuthor.append(grp);
    }

    if (mode === 'polygon' && polygonPts.length) {
      if (polygonPts.length >= 3) {
        gAuthor.append(svgEl('path', {
          d: ringPath(polygonPts),
          fill: polygonColor,
          'fill-opacity': '0.25',
          stroke: polygonColor,
          'stroke-width': '2.4',
          'vector-effect': 'non-scaling-stroke',
          ...(polygonDashed ? { 'stroke-dasharray': '6 5' } : {})
        }));
      } else if (polygonPts.length === 2) {
        gAuthor.append(svgEl('path', {
          d: linePath(polygonPts),
          fill: 'none',
          stroke: polygonColor,
          'stroke-width': '2.4',
          'vector-effect': 'non-scaling-stroke'
        }));
      }
      polygonPts.forEach(([la, ln], i) => {
        const [x, y] = project(la, ln);
        const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
        const inner = svgEl('g', { class: 'gm-pin-inner' });
        inner.append(svgEl('circle', { r: 6.5, fill: '#fff', stroke: polygonColor, 'stroke-width': 2.5 }));
        const num = svgEl('text', { x: 0, y: 3, 'text-anchor': 'middle', class: 'gm-poly-idx' });
        num.textContent = String(i + 1);
        inner.append(num);
        grp.append(inner);
        gAuthor.append(grp);
      });
    }
  }

  function drawGps() {
    gGps.replaceChildren();
    if (!userGps) return;
    const [x, y] = project(userGps.lat, userGps.lng);
    const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
    const inner = svgEl('g', { class: 'gm-pin-inner' });
    inner.append(
      svgEl('circle', { r: 14, fill: '#2563eb', 'fill-opacity': '0.2' }),
      svgEl('circle', { r: 5.5, fill: '#2563eb', stroke: '#fff', 'stroke-width': 2 })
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
        flyTo(userGps.lat, userGps.lng, 0.16);
        if (mode === 'pick') {
          picked = { lat: userGps.lat, lng: userGps.lng, tipo: picked?.tipo || opts.pickTipo || 'invasao' };
          drawAuthorLayer();
          opts.onPick?.({ lat: userGps.lat, lng: userGps.lng });
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  // Interação Pan + Wheel Zoom + Pinch Zoom + Clique preciso (distinguindo arraste de clique)
  const pointers = new Map();
  let dragStart = null;
  let moved = false;
  let lastPinchDist = 0;

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    svg.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragStart = { clientX: e.clientX, clientY: e.clientY, vx: vb.x, vy: vb.y };
      moved = false;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      dragStart = null;
      moved = true;
    }
  });

  svg.addEventListener('pointermove', e => {
    const ptSvg = clientToSvg(e.clientX, e.clientY);
    const ll = unproject(ptSvg.x, ptSvg.y);
    coordOut.textContent = `${ll.lat.toFixed(3)}°, ${ll.lng.toFixed(3)}°`;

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
      if (Math.hypot(dxPx, dyPx) > 4) moved = true;
      const rect = svg.getBoundingClientRect();
      const scale = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
      vb.x = dragStart.vx - dxPx / scale;
      vb.y = dragStart.vy - dyPx / scale;
      updateViewBox();
    }
  });

  const endPtr = e => {
    const wasClick = pointers.size === 1 && !moved && dragStart;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { dragStart = null; lastPinchDist = 0; }
    if (wasClick) {
      if (mode === 'view') {
        popup.hidden = true;
      } else if (mode === 'pick') {
        const p = clientToSvg(e.clientX, e.clientY);
        const ll = unproject(p.x, p.y);
        picked = { lat: ll.lat, lng: ll.lng, tipo: picked?.tipo || opts.pickTipo || 'invasao' };
        drawAuthorLayer();
        opts.onPick?.(ll);
      } else if (mode === 'polygon') {
        const p = clientToSvg(e.clientX, e.clientY);
        const ll = unproject(p.x, p.y);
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
    zoomBy(e.deltaY > 0 ? 1.18 : 0.84, p.x, p.y);
  }, { passive: false });

  drawBase();
  drawData();
  updateViewBox();

  return {
    setData(next) {
      data = { ...data, ...(next || {}) };
      drawData();
    },
    setPicked(lat, lng, tipo) {
      picked = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng), tipo: tipo || picked?.tipo || 'invasao' } : null;
      drawAuthorLayer();
    },
    setPickTipo(tipo) {
      if (picked) { picked.tipo = tipo; drawAuthorLayer(); }
    },
    setPolygon(pts, color, dashed) {
      polygonPts = Array.isArray(pts) ? pts.slice() : [];
      if (color) polygonColor = color;
      if (dashed !== undefined) polygonDashed = !!dashed;
      drawAuthorLayer();
    },
    undoPolygonPoint() {
      polygonPts = polygonPts.slice(0, -1);
      drawAuthorLayer();
      opts.onPolygonChange?.(polygonPts.slice());
    },
    clearPolygon() {
      polygonPts = [];
      drawAuthorLayer();
      opts.onPolygonChange?.([]);
    },
    flyTo,
    fitCoords,
    resetView,
    locateUser
  };
}

window.OpyGeoMap = { create, project, unproject, BR_STATES, BIOMAS, TIPO_COLORS, TIPO_EMOJI, STATUS_TERRA };
})();
