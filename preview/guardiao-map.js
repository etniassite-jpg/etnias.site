/* OpyGeoMap v2 — Motor de Mapa Territorial Próprio do Etnias.site
   100% nativo HTML/CSS/JS/SVG + malha oficial IBGE local + relevo/satélite local (zero dependências externas, funciona offline) */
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

// Projeção Web Mercator exata sincronizada com window.OPY_BR_GEO e /assets/guardiao-relief.webp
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

// Curva quadrática suave para rios naturais
function smoothPath(coords) {
  if (!coords || coords.length < 2) return '';
  const pts = coords.map(([la, ln]) => project(la, ln));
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

function centroid(coords) {
  if (!coords || !coords.length) return [-14.235, -51.925];
  let la = 0, ln = 0;
  for (const [a, b] of coords) { la += a; ln += b; }
  return [la / coords.length, ln / coords.length];
}

// Biomas e paletas ricas
const BIOMAS = {
  amazonia:       { nome: 'Amazônia',       fill: '#94c48a', night: '#123928' },
  cerrado:        { nome: 'Cerrado',        fill: '#d8cfa0', night: '#2a3322' },
  caatinga:       { nome: 'Caatinga',       fill: '#e3bd91', night: '#3a2b20' },
  mata_atlantica: { nome: 'Mata Atlântica', fill: '#a4cf9c', night: '#173e2d' },
  pantanal:       { nome: 'Pantanal',       fill: '#b5d6c5', night: '#193b39' },
  pampa:          { nome: 'Pampa',          fill: '#c3d9a8', night: '#223828' }
};

const REGIAO_FILL = {
  'Norte': '#a9d3a0',
  'Nordeste': '#e9c89d',
  'Centro-Oeste': '#dfd8a7',
  'Sudeste': '#c7d2e8',
  'Sul': '#b8d7cf'
};

// 12 grandes rios brasileiros com traçados suaves e hierarquia de vazão
const BR_RIVERS = [
  { nome: 'Rio Amazonas', w: 3.1, pts: [[-3.8, -70.1], [-3.4, -67.8], [-3.8, -64.7], [-3.2, -60.0], [-2.5, -56.7], [-2.0, -54.7], [-1.5, -52.5], [-0.4, -50.2], [0.2, -49.1]] },
  { nome: 'Rio Negro', w: 2.2, pts: [[1.9, -67.0], [0.0, -67.1], [-0.5, -64.8], [-1.5, -62.4], [-2.7, -60.8], [-3.1, -60.0]] },
  { nome: 'Rio Branco', w: 1.5, pts: [[3.4, -60.5], [2.8, -60.7], [1.4, -61.2], [-0.5, -61.8], [-1.4, -61.9]] },
  { nome: 'Rio Madeira', w: 2.2, pts: [[-10.4, -65.4], [-8.8, -63.9], [-7.5, -63.0], [-5.8, -61.3], [-4.4, -59.6], [-3.4, -58.8]] },
  { nome: 'Rio Tapajós', w: 2.0, pts: [[-11.0, -57.5], [-8.8, -57.4], [-6.2, -57.5], [-4.3, -55.9], [-2.4, -54.7]] },
  { nome: 'Rio Xingu', w: 2.0, pts: [[-13.2, -53.4], [-10.8, -53.0], [-8.2, -52.7], [-5.5, -52.6], [-3.2, -52.2], [-1.7, -51.9]] },
  { nome: 'Rio Tocantins', w: 1.9, pts: [[-14.5, -48.5], [-11.5, -48.5], [-8.5, -48.1], [-5.5, -49.1], [-3.8, -49.6], [-1.7, -49.2]] },
  { nome: 'Rio Araguaia', w: 1.7, pts: [[-17.2, -53.2], [-14.0, -51.0], [-11.0, -50.6], [-8.0, -49.3], [-5.4, -48.7]] },
  { nome: 'Rio São Francisco', w: 2.0, pts: [[-20.1, -46.4], [-17.2, -44.9], [-14.2, -43.7], [-11.0, -43.1], [-9.4, -40.5], [-9.4, -38.2], [-10.5, -36.4]] },
  { nome: 'Rio Paraná', w: 2.2, pts: [[-20.1, -51.0], [-21.5, -51.9], [-22.7, -53.1], [-24.1, -54.3], [-25.5, -54.6]] },
  { nome: 'Rio Paraguai', w: 1.8, pts: [[-15.2, -57.5], [-17.6, -57.5], [-19.0, -57.6], [-20.8, -57.9], [-22.1, -58.0]] },
  { nome: 'Rio Uruguai', w: 1.5, pts: [[-27.2, -51.8], [-27.4, -53.9], [-28.6, -56.0], [-30.2, -57.6]] }
];

// Cidades & pólos de referência (aparecem ao aproximar)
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
  { nome: 'Porto Alegre', lat: -30.034, lng: -51.217 }
];

const TIPO_COLORS = {
  invasao: '#c43e22',
  queimada: '#d95d1e',
  poluicao_rio: '#1d78a6',
  fauna_flora: '#2d7a46',
  desmatamento: '#8a5228',
  conflito_armado: '#9c1c1c'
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
  demarcada:     { color: '#16a34a', label: 'Demarcada',     emoji: '✓', dashed: false },
  homologada:    { color: '#eab308', label: 'Homologada',    emoji: '★', dashed: false },
  nao_demarcada: { color: '#dc2626', label: 'Não demarcada', emoji: '⚠', dashed: true }
};

function fmtDist(m) {
  if (!m) return '0 m';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

// Fallback minimal states caso guardiao-br-geo.js não carregue
const FALLBACK_STATES = [
  { uf: 'AM', nome: 'Amazonas', regiao: 'Norte', bioma: 'amazonia', label: project(-3.8, -64.7), bbox: [0, 0, 500, 500], d: ringPath([[2.2, -67.1], [1.2, -59.5], [-3.4, -56.1], [-8.8, -58.1], [-9.6, -67.3], [-7.4, -73.8], [-4.2, -70.0]]) },
  { uf: 'PA', nome: 'Pará', regiao: 'Norte', bioma: 'amazonia', label: project(-3.8, -52.8), bbox: [300, 0, 700, 500], d: ringPath([[2.4, -56.0], [-0.4, -48.5], [-1.2, -46.1], [-5.4, -48.6], [-9.8, -50.2], [-9.5, -58.0], [-3.4, -56.1]]) }
];

const BR_STATES = GEO?.states?.length ? GEO.states : FALLBACK_STATES;

function create(container, opts = {}) {
  const mode = opts.mode || 'view'; // 'view' | 'pick' | 'polygon'
  // Modo padrão: 'relevo' (Satélite/Relevo 100% local) para máxima beleza e realismo!
  let theme = opts.theme || 'relevo'; // 'relevo' | 'territorial' | 'politico' | 'noturno'
  let showRivers = opts.showRivers !== false;
  let showBorders = opts.showBorders !== false;

  let vb = { x: 0, y: 0, w: MAP_W, h: MAP_H };
  const minW = 24;
  const maxW = MAP_W * 1.12;
  let animRaf = 0;

  let data = { denuncias: [], terras: [], pontos: [], trilhas: [], vegetacao: [] };
  let picked = opts.picked || null;
  let polygonPts = Array.isArray(opts.polygonPts) ? opts.polygonPts.slice() : [];
  let polygonColor = opts.polygonColor || '#16a34a';
  let polygonDashed = !!opts.polygonDashed;
  let userGps = null;

  container.classList.add('opy-geomap-wrap');
  container.dataset.mapTheme = theme;
  container.replaceChildren();

  const uid = 'gm' + Math.random().toString(36).slice(2, 8);
  const svg = svgEl('svg', {
    class: 'opy-geomap-svg',
    viewBox: `0 0 ${MAP_W} ${MAP_H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'application',
    'aria-label': 'Mapa Territorial Próprio do Etnias — Guardião da Floresta'
  });

  // Definições SVG (gradientes de oceano, sombra continental, textura orgânica de floresta, brilho)
  const defs = svgEl('defs');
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
  landShadow.append(
    svgEl('feDropShadow', { dx: '0', dy: '4', stdDeviation: '7', 'flood-color': '#092438', 'flood-opacity': '0.26' })
  );
  const canopyPat = svgEl('pattern', { id: `${uid}-canopy`, width: '16', height: '16', patternUnits: 'userSpaceOnUse' });
  canopyPat.append(
    svgEl('circle', { cx: '4', cy: '4', r: '1.1', fill: '#174d2c', 'fill-opacity': '0.09' }),
    svgEl('circle', { cx: '12', cy: '10', r: '1.3', fill: '#174d2c', 'fill-opacity': '0.07' }),
    svgEl('circle', { cx: '8', cy: '14', r: '0.9', fill: '#ffffff', 'fill-opacity': '0.06' })
  );
  defs.append(oceanGrad, nightOcean, landShadow, canopyPat);
  svg.append(defs);

  // Camadas ordenadas
  const gBg = svgEl('g', { class: 'gm-layer-bg' });
  const gRelief = svgEl('g', { class: 'gm-layer-relief' });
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
  const gCompass = svgEl('g', { class: 'gm-layer-compass' });
  svg.append(gBg, gRelief, gGrid, gStates, gRivers, gCities, gTerras, gTrilhas, gPontos, gVeg, gDenuncias, gAuthor, gGps, gCompass);

  // Popup flutuante nativo (glassmorphism)
  const popup = el('div', undefined, 'opy-gm-popup');
  popup.hidden = true;

  // Tooltip de hover no estado
  const hoverPill = el('div', '', 'opy-gm-hover');
  hoverPill.hidden = true;

  // Barra superior translúcida: Estilo + Busca instantânea + Ir para + Rios
  const topBar = el('div', undefined, 'opy-gm-topbar');
  const styleSel = el('select', undefined, 'opy-gm-sel');
  styleSel.setAttribute('aria-label', 'Estilo do mapa');
  [
    ['relevo', '🛰️ Satélite / Relevo'],
    ['territorial', '🌿 Biomas'],
    ['politico', '🗺️ Político'],
    ['noturno', '🌙 Floresta Noturna']
  ].forEach(([v, l]) => styleSel.append(new Option(l, v)));
  styleSel.value = theme;
  styleSel.onchange = () => {
    theme = styleSel.value;
    container.dataset.mapTheme = theme;
    drawBase();
    drawData();
  };

  const jumpSel = el('select', undefined, 'opy-gm-sel');
  jumpSel.setAttribute('aria-label', 'Ir para estado, rio ou território');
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
    const ogR = document.createElement('optgroup');
    ogR.label = 'Rios principais';
    BR_RIVERS.forEach((r, idx) => ogR.append(new Option(`〰 ${r.nome}`, `rv:${idx}`)));
    jumpSel.append(ogR);
  };
  jumpSel.onchange = () => {
    const val = jumpSel.value;
    if (!val) return;
    if (val.startsWith('ti:')) {
      const t = (data.terras || []).find(x => x.id === val.slice(3));
      if (t?.coordenadas?.length) {
        fitCoords(t.coordenadas, 2.2);
        openTerraPopup(t);
      }
    } else if (val.startsWith('uf:')) {
      const st = BR_STATES.find(x => x.uf === val.slice(3));
      if (st?.bbox) fitBbox(st.bbox, 1.35);
    } else if (val.startsWith('rv:')) {
      const rv = BR_RIVERS[Number(val.slice(3))];
      if (rv?.pts?.length) fitCoords(rv.pts, 1.45);
    }
    jumpSel.value = '';
  };

  const riversBtn = el('button', '〰 Rios', 'opy-gm-chip');
  riversBtn.type = 'button';
  riversBtn.setAttribute('aria-pressed', String(showRivers));
  riversBtn.onclick = () => {
    showRivers = !showRivers;
    riversBtn.setAttribute('aria-pressed', String(showRivers));
    gRivers.style.display = showRivers ? '' : 'none';
  };

  topBar.append(styleSel, jumpSel, riversBtn);

  // Busca rápida de territórios / estados no modo visualização
  if (mode === 'view') {
    const searchWrap = el('div', undefined, 'opy-gm-search-wrap');
    const searchInp = el('input', undefined, 'opy-gm-search');
    searchInp.type = 'search';
    searchInp.placeholder = 'Buscar TI, povo ou UF…';
    searchInp.setAttribute('aria-label', 'Buscar Terra Indígena, povo ou estado no mapa');
    const resBox = el('div', undefined, 'opy-gm-search-res');
    resBox.hidden = true;
    const closeRes = () => { resBox.hidden = true; resBox.replaceChildren(); };
    searchInp.oninput = () => {
      const q = searchInp.value.trim().toLowerCase();
      if (q.length < 2) { closeRes(); return; }
      const hits = [];
      for (const t of data.terras || []) {
        if (`${t.nome} ${t.povo}`.toLowerCase().includes(q)) {
          hits.push({ label: `⚑ ${t.nome}`, sub: `Povo ${t.povo}`, run: () => { fitCoords(t.coordenadas, 2.2); openTerraPopup(t); } });
        }
      }
      for (const st of BR_STATES) {
        if (`${st.uf} ${st.nome} ${BIOMAS[st.bioma]?.nome || ''}`.toLowerCase().includes(q)) {
          hits.push({ label: `${st.uf} · ${st.nome}`, sub: BIOMAS[st.bioma]?.nome || st.regiao, run: () => { if (st.bbox) fitBbox(st.bbox, 1.35); } });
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
        hits.slice(0, 7).forEach(h => {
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
  }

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

  container.append(svg, topBar, hoverPill, controls, popup, footBar);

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

  function animateTo(target, duration = 260) {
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
      updateViewBox();
      if (p < 1) animRaf = requestAnimationFrame(step);
      else animRaf = 0;
    };
    animRaf = requestAnimationFrame(step);
  }

  function zoomScaleFactor() {
    return vb.w / MAP_W;
  }

  function updateScale() {
    const kmFull = 4550 * zoomScaleFactor();
    const kmBar = kmFull * 0.14;
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(n => n >= kmBar) || 1000;
    scaleOut.textContent = nice >= 1 ? `━ ${nice} km` : `━ ${Math.round(nice * 1000)} m`;
  }

  function updateDynamicSizes() {
    const k = zoomScaleFactor();
    const pinScale = Math.max(0.20, Math.min(1.05, Math.pow(k, 0.72)));
    svg.style.setProperty('--gm-k', String(k));
    svg.style.setProperty('--gm-pin-s', String(pinScale));
    gCities.style.display = k < 0.72 ? '' : 'none';
    gCompass.style.opacity = k > 0.65 ? '0.92' : '0.3';
    gRivers.querySelectorAll('.gm-river-lbl').forEach(elLbl => {
      elLbl.style.display = k < 0.75 ? '' : 'none';
    });
  }

  function zoomBy(factor, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) {
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    const nextW = Math.max(minW, Math.min(maxW, vb.w * factor));
    const ratio = nextW / vb.w;
    vb.x = cx - (cx - vb.x) * ratio;
    vb.y = cy - (cy - vb.y) * ratio;
    vb.w = nextW;
    updateViewBox();
  }

  function resetView() {
    animateTo({ x: 0, y: 0, w: MAP_W, h: MAP_H });
  }

  function fitBbox(bbox, padFactor = 1.4) {
    const [minX, minY, maxX, maxY] = bbox;
    const spanX = Math.max(40, (maxX - minX) * padFactor);
    const spanY = Math.max(40, (maxY - minY) * padFactor);
    const targetW = Math.max(minW, Math.min(maxW, Math.max(spanX, spanY * (MAP_W / MAP_H))));
    const targetH = targetW * (MAP_H / MAP_W);
    animateTo({ x: (minX + maxX) / 2 - targetW / 2, y: (minY + maxY) / 2 - targetH / 2, w: targetW, h: targetH });
  }

  function fitCoords(coords, padFactor = 1.8) {
    if (!coords || !coords.length) return resetView();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [la, ln] of coords) {
      const [x, y] = project(la, ln);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    fitBbox([minX, minY, maxX, maxY], padFactor);
  }

  function flyTo(lat, lng, zoomFactor = 0.22) {
    const [x, y] = project(lat, lng);
    const targetW = Math.max(minW, Math.min(maxW, MAP_W * zoomFactor));
    const targetH = targetW * (MAP_H / MAP_W);
    animateTo({ x: x - targetW / 2, y: y - targetH / 2, w: targetW, h: targetH });
  }

  function clientToSvg(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / vb.w, rect.height / vb.h);
    const renderW = vb.w * scale;
    const renderH = vb.h * scale;
    const offX = (rect.width - renderW) / 2;
    const offY = (rect.height - renderH) / 2;
    const x = vb.x + (clientX - rect.left - offX) / scale;
    const y = vb.y + (clientY - rect.top - offY) / scale;
    return { x, y };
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
      zb.onclick = () => fitCoords(t.coordenadas, 1.9);
      row.append(zb);
      body.append(row);
    });
  }

  function drawCompass() {
    gCompass.replaceChildren();
    const gx = 918, gy = 905;
    const g = svgEl('g', { transform: `translate(${gx},${gy})`, class: 'gm-compass' });
    g.append(
      svgEl('circle', { r: 26, class: 'gm-compass-ring' }),
      svgEl('circle', { r: 19, class: 'gm-compass-inner' }),
      svgEl('polygon', { points: '0,-22 5,-4 0,-8 -5,-4', class: 'gm-compass-n' }),
      svgEl('polygon', { points: '0,22 5,4 0,8 -5,4', class: 'gm-compass-s' }),
      svgEl('polygon', { points: '22,0 4,5 8,0 4,-5', class: 'gm-compass-s' }),
      svgEl('polygon', { points: '-22,0 -4,5 -8,0 -4,-5', class: 'gm-compass-s' }),
      svgEl('circle', { r: 2.5, class: 'gm-compass-dot' })
    );
    const nTxt = svgEl('text', { x: 0, y: -29, 'text-anchor': 'middle', class: 'gm-compass-lbl' });
    nTxt.textContent = 'N';
    g.append(nTxt);
    gCompass.append(g);
  }

  function drawBase() {
    // 1. Fundo oceânico com gradiente batimétrico
    gBg.replaceChildren();
    gBg.append(svgEl('rect', {
      x: -MAP_W, y: -MAP_H, width: MAP_W * 3, height: MAP_H * 3,
      fill: theme === 'noturno' ? `url(#${uid}-ocean-night)` : (theme === 'relevo' ? '#0f5c94' : `url(#${uid}-ocean)`)
    }));

    // 2. Camada local de Satélite / Relevo (100% soberana: /assets/guardiao-relief.webp)
    gRelief.replaceChildren();
    if (theme === 'relevo' || theme === 'noturno') {
      const img = svgEl('image', {
        href: '/assets/guardiao-relief.webp?v=20261208v2',
        x: 0, y: 0, width: MAP_W, height: MAP_H,
        preserveAspectRatio: 'none',
        class: theme === 'noturno' ? 'gm-relief-night' : 'gm-relief-day'
      });
      gRelief.append(img);
    }

    // 3. Grade geográfica discreta (paralelos e meridianos a cada 5°)
    gGrid.replaceChildren();
    for (let lng = -70; lng <= -35; lng += 5) {
      const [x] = project(0, lng);
      gGrid.append(svgEl('line', { x1: x, y1: 0, x2: x, y2: MAP_H, class: 'gm-grid-line' }));
    }
    for (let lat = 5; lat >= -35; lat -= 5) {
      const [, y] = project(lat, -55);
      gGrid.append(svgEl('line', { x1: 0, y1: y, x2: MAP_W, y2: y, class: 'gm-grid-line' }));
    }

    // 4. Estados do Brasil (malha oficial IBGE 27 UFs)
    gStates.replaceChildren();
    const stateGroup = svgEl('g', {
      ...(theme === 'territorial' || theme === 'politico' ? { filter: `url(#${uid}-shadow)` } : {})
    });
    const labelGroup = svgEl('g');

    for (const st of BR_STATES) {
      const fill = theme === 'relevo'
        ? 'rgba(255,255,255,0.03)'
        : theme === 'noturno'
          ? 'rgba(13, 48, 34, 0.44)'
          : theme === 'politico'
            ? (REGIAO_FILL[st.regiao] || '#d5dec7')
            : (BIOMAS[st.bioma]?.fill || '#c8d6b2');

      const stroke = theme === 'relevo'
        ? 'rgba(255,255,255,0.52)'
        : theme === 'noturno'
          ? 'rgba(90, 210, 155, 0.36)'
          : '#5c6b57';

      const path = svgEl('path', {
        d: st.d,
        fill,
        stroke,
        'stroke-width': theme === 'relevo' ? '0.9' : '1.1',
        'vector-effect': 'non-scaling-stroke',
        class: 'gm-state'
      });
      const bioName = BIOMAS[st.bioma]?.nome || st.regiao;
      path.addEventListener('pointerenter', () => {
        hoverPill.textContent = `${st.nome} (${st.uf}) · ${bioName}`;
        hoverPill.hidden = false;
      });
      path.addEventListener('pointerleave', () => {
        hoverPill.hidden = true;
      });
      stateGroup.append(path);

      // Textura orgânica sutil no modo Biomas
      if (theme === 'territorial') {
        stateGroup.append(svgEl('path', { d: st.d, fill: `url(#${uid}-canopy)`, 'pointer-events': 'none' }));
      }

      const [cx, cy] = st.label || [500, 500];
      const lbl = svgEl('text', { x: cx.toFixed(1), y: cy.toFixed(1), class: 'gm-uf-label' });
      lbl.textContent = st.uf;
      labelGroup.append(lbl);
    }
    gStates.append(stateGroup, labelGroup);

    // 5. Rios principais com curvas orgânicas suaves + rótulos no zoom
    gRivers.replaceChildren();
    for (const rv of BR_RIVERS) {
      const d = smoothPath(rv.pts);
      // Halo suave
      gRivers.append(svgEl('path', {
        d,
        class: 'gm-river-glow',
        'stroke-width': String(rv.w * 2.1),
        'vector-effect': 'non-scaling-stroke'
      }));
      const p = svgEl('path', {
        d,
        class: 'gm-river',
        'stroke-width': String(rv.w),
        'vector-effect': 'non-scaling-stroke'
      });
      const title = svgEl('title'); title.textContent = rv.nome; p.append(title);
      gRivers.append(p);

      const mid = rv.pts[Math.floor(rv.pts.length / 2)];
      const [rx, ry] = project(mid[0], mid[1]);
      const rlbl = svgEl('text', { x: rx.toFixed(1), y: (ry - 4).toFixed(1), class: 'gm-river-lbl' });
      rlbl.textContent = rv.nome.replace(/^Rio /, '');
      rlbl.style.display = 'none';
      gRivers.append(rlbl);
    }
    gRivers.style.display = showRivers ? '' : 'none';

    // 6. Cidades de referência (aparecem ao aproximar)
    gCities.replaceChildren();
    for (const ct of BR_CITIES) {
      const [x, y] = project(ct.lat, ct.lng);
      const grp = svgEl('g', { class: 'gm-city', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      grp.append(svgEl('circle', { r: 2.3, class: 'gm-city-dot' }));
      const t = svgEl('text', { x: 4.5, y: 2.5, class: 'gm-city-label' });
      t.textContent = ct.nome;
      grp.append(t);
      gCities.append(grp);
    }

    drawCompass();
  }

  function drawData() {
    fillJump();

    // 1. Terras Indígenas (polígonos luminosos + placas clicáveis)
    gTerras.replaceChildren();
    for (const t of data.terras || []) {
      if (!Array.isArray(t.coordenadas) || t.coordenadas.length < 3) continue;
      const stKey = t.status_demarcacao || (t.demarcada ? 'demarcada' : 'nao_demarcada');
      const meta = STATUS_TERRA[stKey] || STATUS_TERRA.nao_demarcada;
      const poly = svgEl('path', {
        d: ringPath(t.coordenadas),
        fill: meta.color,
        'fill-opacity': theme === 'relevo' ? '0.32' : '0.26',
        stroke: theme === 'relevo' ? '#ffffff' : meta.color,
        'stroke-width': '2.4',
        'vector-effect': 'non-scaling-stroke',
        ...(meta.dashed ? { 'stroke-dasharray': '7 5' } : {}),
        class: 'gm-terra-poly gm-interactive'
      });
      const innerBorder = svgEl('path', {
        d: ringPath(t.coordenadas),
        fill: 'none',
        stroke: meta.color,
        'stroke-width': '1.8',
        'vector-effect': 'non-scaling-stroke',
        'pointer-events': 'none',
        ...(meta.dashed ? { 'stroke-dasharray': '7 5' } : {})
      });
      const onTerraClick = e => {
        if (moved) return;
        e.stopPropagation();
        openTerraPopup(t);
      };
      poly.addEventListener('click', onTerraClick);
      gTerras.append(poly, innerBorder);

      const [cx, cy] = project(...centroid(t.coordenadas));
      const marker = svgEl('g', { class: 'gm-pin-scaled gm-terra-sign gm-interactive', transform: `translate(${cx.toFixed(1)},${cy.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const labelStr = `${meta.emoji} ${t.nome.slice(0, 19)}`;
      const pillW = Math.min(142, Math.max(74, labelStr.length * 6.0 + 18));
      inner.append(
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -10, stroke: '#fff', 'stroke-width': 3 }),
        svgEl('line', { x1: 0, y1: 0, x2: 0, y2: -10, stroke: meta.color, 'stroke-width': 1.8 }),
        svgEl('circle', { cx: 0, cy: 0, r: 4, fill: meta.color, stroke: '#fff', 'stroke-width': 1.6 }),
        svgEl('rect', { x: -pillW / 2, y: -29, width: pillW, height: 19, rx: 7, fill: meta.color, stroke: '#fff', 'stroke-width': 1.4 })
      );
      const txt = svgEl('text', { x: 0, y: -16.2, 'text-anchor': 'middle', class: 'gm-terra-txt' });
      txt.textContent = labelStr;
      inner.append(txt);
      marker.append(inner);
      marker.addEventListener('click', onTerraClick);
      gTerras.append(marker);
    }

    // 2. Trilhas GPS (com traço animado vivo)
    gTrilhas.replaceChildren();
    for (const tr of data.trilhas || []) {
      const pts = (tr.pontos || []).map(p => [p.lat, p.lng]);
      if (pts.length < 2) continue;
      const line = svgEl('path', {
        d: smoothPath(pts),
        fill: 'none',
        stroke: '#10b981',
        'stroke-width': 3.4,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-dasharray': '10 6',
        'vector-effect': 'non-scaling-stroke',
        class: 'gm-trilha gm-trilha-anim gm-interactive'
      });
      line.addEventListener('click', e => {
        if (moved) return;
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
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-veg-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      const bg = v.tipo === 'arvore' ? '#15803d' : '#4d8b31';
      inner.append(
        svgEl('path', { d: 'M0,0 C-7,-9 -11,-15 -11,-21 A11,11 0 1,1 11,-21 C11,-15 7,-9 0,0 Z', fill: bg, stroke: '#fff', 'stroke-width': 1.8 })
      );
      const em = svgEl('text', { x: 0, y: -17, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = v.tipo === 'arvore' ? '🌳' : '🌿';
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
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

    // 5. Denúncias Territoriais (com halo pulsante ao vivo!)
    gDenuncias.replaceChildren();
    for (const d of data.denuncias || []) {
      const [x, y] = project(d.latitude, d.longitude);
      const color = TIPO_COLORS[d.tipo] || '#c43e22';
      const emoji = d.tipoEmoji || TIPO_EMOJI[d.tipo] || '⚠';
      const grp = svgEl('g', { class: 'gm-pin-scaled gm-den-pin gm-interactive', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      // Halo radar pulsante
      inner.append(svgEl('circle', { cx: 0, cy: -21, r: 16, fill: color, class: 'gm-pulse-ring' }));
      inner.append(
        svgEl('path', { d: 'M0,0 C-8,-10 -12,-16 -12,-22 A12,12 0 1,1 12,-22 C12,-16 8,-10 0,0 Z', fill: color, stroke: '#fff', 'stroke-width': 2 })
      );
      const em = svgEl('text', { x: 0, y: -18, 'text-anchor': 'middle', class: 'gm-pin-emoji' });
      em.textContent = emoji;
      inner.append(em);
      grp.append(inner);
      grp.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        if (opts.onSelectDenuncia) opts.onSelectDenuncia(d);
        showPopup(d.latitude, d.longitude, body => {
          body.append(
            el('strong', `${emoji} ${d.tipoLabel || d.tipo}`),
            el('div', `${d.data_ocorrencia ? d.data_ocorrencia.split('-').reverse().join('/') : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}${d.status === 'verificado' ? ' · ✓ Verificada' : ''}`, 'gm-pop-sub'),
            el('p', d.descricao.slice(0, 200) + (d.descricao.length > 200 ? '…' : ''), 'gm-pop-desc')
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
    if (mode === 'pick' && picked) {
      const [x, y] = project(picked.lat, picked.lng);
      const color = TIPO_COLORS[picked.tipo] || '#c43e22';
      const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
      const inner = svgEl('g', { class: 'gm-pin-inner' });
      inner.append(
        svgEl('circle', { cx: 0, cy: 0, r: 16, fill: color, class: 'gm-pulse-ring' }),
        svgEl('path', { d: 'M0,0 C-8,-10 -12,-16 -12,-22 A12,12 0 1,1 12,-22 C12,-16 8,-10 0,0 Z', fill: color, stroke: '#fff', 'stroke-width': 2.2 }),
        svgEl('circle', { cx: 0, cy: -22, r: 4.5, fill: '#fff' })
      );
      grp.append(inner);
      gAuthor.append(grp);
    }
    if (mode === 'polygon' && polygonPts.length) {
      if (polygonPts.length >= 3) {
        gAuthor.append(svgEl('path', {
          d: ringPath(polygonPts),
          fill: polygonColor,
          'fill-opacity': '0.32',
          stroke: '#fff',
          'stroke-width': 3.2,
          'vector-effect': 'non-scaling-stroke'
        }));
        gAuthor.append(svgEl('path', {
          d: ringPath(polygonPts),
          fill: 'none',
          stroke: polygonColor,
          'stroke-width': 2.2,
          'vector-effect': 'non-scaling-stroke',
          ...(polygonDashed ? { 'stroke-dasharray': '7 5' } : {})
        }));
      } else if (polygonPts.length === 2) {
        gAuthor.append(svgEl('path', {
          d: linePath(polygonPts),
          fill: 'none',
          stroke: polygonColor,
          'stroke-width': 2.4,
          'vector-effect': 'non-scaling-stroke'
        }));
      }
      polygonPts.forEach(([la, ln], i) => {
        const [x, y] = project(la, ln);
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
    const [x, y] = project(userGps.lat, userGps.lng);
    const grp = svgEl('g', { class: 'gm-pin-scaled', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
    const inner = svgEl('g', { class: 'gm-pin-inner' });
    inner.append(
      svgEl('circle', { r: 16, fill: '#2563eb', class: 'gm-pulse-ring' }),
      svgEl('circle', { r: 6.5, fill: '#2563eb', stroke: '#fff', 'stroke-width': 2.4 })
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

  // Pan + Wheel Zoom + Pinch Zoom sem sequestrar cliques em polígonos/marcadores!
  const pointers = new Map();
  let dragStart = null;
  let moved = false;
  let capturedId = null;
  let lastPinchDist = 0;

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragStart = { clientX: e.clientX, clientY: e.clientY, vx: vb.x, vy: vb.y, id: e.pointerId };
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
      if (Math.hypot(dxPx, dyPx) > 4) {
        moved = true;
        if (capturedId === null) {
          capturedId = e.pointerId;
          svg.setPointerCapture?.(e.pointerId);
        }
      }
      if (moved) {
        const rect = svg.getBoundingClientRect();
        const scale = Math.min(rect.width / vb.w, rect.height / vb.h) || 1;
        vb.x = dragStart.vx - dxPx / scale;
        vb.y = dragStart.vy - dyPx / scale;
        updateViewBox();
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
      const onInteractive = e.target?.closest?.('.gm-interactive');
      if (mode === 'view') {
        if (!onInteractive) popup.hidden = true;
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
