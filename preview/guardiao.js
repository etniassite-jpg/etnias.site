/* Guardião da Floresta — Aplicativo territorial soberano do Etnias.site
   Integra Mapa Vivo (OpyGeoMap), Denúncias com Cosmovisão, Coleta de Campo (GPS + Trilhas + Fila Offline),
   Vegetação & Árvores com Conversa Comunitária e Curadoria de Terras & Povos. */
(() => {
'use strict';

const root = document.getElementById('guardiao-app');
if (!root) return;

const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const btn = (label, fn, cls = 'preview-secondary') => {
  const b = el('button', label, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
};

const OFFLINE_KEY = 'opy_guardiao_offline_v1';
let data = null;
let tab = (location.hash.replace('#', '') || 'mapa');
let activeTipos = new Set();
let showTerras = true, showPontos = true, showTrilhas = true, showVeg = false;
let selectedDenunciaId = '';
let selectedVegId = '';
let coletaSub = 'ponto';
let adminSub = 'denuncias';
let adminDenTab = 'pendente';
let terraEditing = null; // null | 'new' | terraObj
let povoEditing = null;  // null | 'new' | povoObj

// Helpers de formatação e geo
function fmtDateBR(v) {
  if (!v) return '—';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/');
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(v));
}
function fmtDist(m) {
  const n = Number(m) || 0;
  return n < 1000 ? `${Math.round(n)} m` : `${(n / 1000).toFixed(2)} km`;
}
function fmtDur(s) {
  const t = Math.max(0, Math.round(Number(s) || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}
function haversine(a, b) {
  const R = 6371000, rad = d => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(rad(a.lat)) * Math.cos(rad(b.lat));
  return 2 * R * Math.asin(Math.sqrt(h));
}
const roundSafe = v => Math.round(Number(v) * 100) / 100;

function toast(msg, bad = false) {
  const t = el('p', msg, 'gf-toast' + (bad ? ' is-bad' : ''));
  t.setAttribute('role', bad ? 'alert' : 'status');
  document.body.append(t);
  setTimeout(() => t.remove(), 4200);
}

// Fila offline (localStorage) — permite registrar em área sem sinal e sincronizar depois
function loadOfflineQueue() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function saveOfflineQueue(list) {
  try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(list)); } catch {}
}
function enqueueOffline(kind, payload) {
  const list = loadOfflineQueue();
  list.unshift({ id: 'off-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7), kind, payload, createdAt: Date.now(), lastError: '' });
  saveOfflineQueue(list);
  return list.length;
}
async function syncOfflineQueue() {
  const list = loadOfflineQueue();
  if (!list.length) return { sent: 0, failed: 0 };
  let sent = 0, failed = 0;
  const remaining = [];
  for (const item of list) {
    try {
      const res = await apiPost(item.payload);
      if (res?.guardiao) data = res.guardiao;
      sent++;
    } catch (err) {
      failed++;
      remaining.push({ ...item, lastError: err.message || 'Falha ao enviar' });
    }
  }
  saveOfflineQueue(remaining);
  return { sent, failed };
}

// API client (usa a sessão autenticada nativa do Etnias)
async function apiGet() {
  const r = await fetch('/api/community?view=guardiao', { credentials: 'same-origin', cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/entrar/?next=/guardiao/'; throw Error('Entre para acessar.'); }
  if (!r.ok) throw Error(j.error || 'Não foi possível carregar o Guardião da Floresta.');
  return j;
}

async function apiPost(body) {
  const r = await fetch('/api/community?view=guardiao', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/entrar/?next=/guardiao/'; throw Error('Entre novamente.'); }
  if (!r.ok) throw Error(j.error || 'Não foi possível concluir.');
  return j;
}

// Lê e comprime imagens para upload leve no media store do Etnias
async function readImageFiles(fileList, maxCount = 5) {
  const files = Array.from(fileList || []).slice(0, maxCount);
  const out = [];
  for (const file of files) {
    if (!/^image\//i.test(file.type)) { toast(`${file.name}: apenas imagens são aceitas.`, true); continue; }
    if (file.size > 8 * 1024 * 1024) { toast(`${file.name}: máximo de 8 MB.`, true); continue; }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(Error('Falha ao ler imagem.'));
      reader.readAsDataURL(file);
    });
    // Comprime se > 900 KB usando canvas
    if (file.size > 900 * 1024) {
      try {
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = dataUrl; });
        const maxSide = 1400;
        const k = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * k));
        cv.height = Math.max(1, Math.round(img.height * k));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        out.push({ name: file.name.replace(/\.\w+$/, '') + '.jpg', data: cv.toDataURL('image/jpeg', 0.82) });
        continue;
      } catch {}
    }
    out.push({ name: file.name, data: dataUrl });
  }
  return out;
}

function go(nextTab) {
  tab = nextTab;
  history.replaceState(null, '', '#' + tab);
  render();
}

// UTAC 038: paginação — carrega a página seguinte das listas (trilhas/pontos/vegetação/denúncias) e junta ao que já está na tela.
let loadingMore = false;
function hasMorePages() {
  return Object.values(data?.paginacao || {}).some(p => p && p.hasMore);
}
async function loadMore() {
  if (loadingMore || !data) return;
  loadingMore = true;
  try {
    const q = new URLSearchParams();
    const pg = data.paginacao || {};
    const add = (k, param) => { if (pg[k]?.hasMore) q.set(param, String(pg[k].pagina + 1)); };
    add('denuncias', 'denunciasPagina');
    add('myPending', 'pendentesPagina');
    add('allDenuncias', 'todasDenunciasPagina');
    add('trilhas', 'trilhasPagina');
    add('pontos', 'pontosPagina');
    add('vegetacao', 'vegetacaoPagina');
    const r = await fetch('/api/community?view=guardiao&' + q.toString(), { credentials: 'same-origin', cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(j.error || 'Não foi possível carregar mais.');
    const mergeById = (cur, next) => {
      const seen = new Set((cur || []).map(x => x.id));
      return [...(cur || []), ...(next || []).filter(x => !seen.has(x.id))];
    };
    data.denuncias = mergeById(data.denuncias, j.denuncias);
    data.myPending = mergeById(data.myPending, j.myPending);
    if (j.allDenuncias) data.allDenuncias = mergeById(data.allDenuncias, j.allDenuncias);
    if (j.paginacao?.allDenuncias) data.paginacao = { ...data.paginacao, allDenuncias: j.paginacao.allDenuncias };
    data.trilhas = mergeById(data.trilhas, j.trilhas);
    data.pontos = mergeById(data.pontos, j.pontos);
    data.vegetacao = mergeById(data.vegetacao, j.vegetacao);
    data.paginacao = j.paginacao || data.paginacao;
    data.stats = j.stats || data.stats;
    render();
  } catch (err) {
    toast(err.message || 'Não foi possível carregar mais.', true);
  } finally {
    loadingMore = false;
  }
}

// UTAC 038 (R6): a lista trunca descrição/cosmovisão; o texto completo vem por pedido próprio.
function precisaExpandir(d) {
  return !!(d && (d.descricaoTruncada || d.cosmovisaoTruncada));
}
async function abrirDenunciaCompleta(d) {
  try {
    const r = await fetch(`/api/community?view=guardiao_denuncia&id=${encodeURIComponent(d.id)}`, { credentials: 'same-origin', cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(j.error || 'Não foi possível abrir a denúncia.');
    const full = j.denuncia || {};
    if (full.descricao) d.descricao = full.descricao;
    d.descricaoTruncada = false;
    if (full.cosmovisao) { d.cosmovisao = full.cosmovisao; d.cosmovisaoTruncada = false; }
    if (Array.isArray(full.historico)) { d.historico = full.historico; d.historicoTotal = full.historicoTotal; }
    render();
  } catch (err) { toast(err.message || 'Não foi possível abrir a denúncia.', true); }
}

async function reload() {
  try {
    data = await apiGet();
    render();
  } catch (err) {
    root.replaceChildren(el('p', err.message, 'pf-empty'));
  }
}

/* ==================== ABA 1: MAPA VIVO ==================== */
function renderMapaTab(host) {
  const denuncias = (data.denuncias || []).filter(d => activeTipos.size === 0 || activeTipos.has(d.tipo));
  const terras = showTerras ? (data.terras || []) : [];
  const pontos = showPontos ? (data.pontos || []) : [];
  const trilhas = showTrilhas ? (data.trilhas || []) : [];
  const vegs = showVeg ? (data.vegetacao || []) : [];

  // Barra de filtro por tipo (caixa de seleção compacta)
  const filterBar = el('div', undefined, 'gf-filter-bar');
  const tipoSel = el('select', undefined, 'pg-cat-select gf-select');
  tipoSel.setAttribute('aria-label', 'Filtrar ocorrências por categoria');
  tipoSel.append(new Option(`Todas as ocorrências (${(data.denuncias || []).length})`, ''));
  for (const [k, meta] of Object.entries(data.tipos || {})) {
    const cnt = (data.denuncias || []).filter(d => d.tipo === k).length;
    tipoSel.append(new Option(`${meta.emoji} ${meta.label} (${cnt})`, k));
  }
  tipoSel.value = activeTipos.size === 1 ? [...activeTipos][0] : '';
  tipoSel.onchange = () => {
    activeTipos.clear();
    if (tipoSel.value) activeTipos.add(tipoSel.value);
    render();
  };
  filterBar.append(tipoSel);

  const layersRow = el('div', undefined, 'gf-layer-row');
  const layersBar = el('div', undefined, 'gf-layer-bar');
  const mkLayer = (label, on, toggle) => {
    const b = btn((on ? '✓ ' : '') + label, () => { toggle(); render(); }, 'gf-layer-btn' + (on ? ' is-on' : ''));
    return b;
  };
  layersBar.append(
    mkLayer(`Terras indígenas (${(data.terras || []).length})`, showTerras, () => { showTerras = !showTerras; }),
    mkLayer(`Pontos (${data.stats?.pontosTotal ?? (data.pontos || []).length})`, showPontos, () => { showPontos = !showPontos; }),
    mkLayer(`Trilhas (${data.stats?.trilhasTotal ?? (data.trilhas || []).length})`, showTrilhas, () => { showTrilhas = !showTrilhas; }),
    mkLayer(`Vegetação (${data.stats?.vegetacaoTotal ?? (data.vegetacao || []).length})`, showVeg, () => { showVeg = !showVeg; })
  );
  const actionsBar = el('div', undefined, 'gf-layer-actions');
  const fullBtn = btn('⛶ Tela inteira', () => mapApi?.toggleFullscreen?.(), 'preview-secondary gf-full-btn');
  actionsBar.append(
    btn('🔥 Denunciar incêndio', () => openQuickFire(), 'gf-fire-btn'),
    btn('+ Outra denúncia', () => go('denunciar'), 'preview-secondary'),
    fullBtn
  );
  layersRow.append(layersBar, actionsBar);
  if (hasMorePages()) {
    const restantes = Object.entries(data.paginacao || {})
      .filter(([, p]) => p && p.hasMore)
      .map(([k, p]) => `${Math.max(0, (p.total || 0) - ((p.pagina || 1) * (p.porPagina || 0)))} ${k}`)
      .join(' · ');
    layersRow.append(btn(`Carregar mais (${restantes})`, () => loadMore(), 'preview-secondary gf-load-more'));
  }

  // Grid principal: Planeta Brasil 3D / Mapa próprio + Lista ou Painel Rápido de Incêndio
  const grid = el('div', undefined, 'gf-map-grid');
  const mapCard = el('div', undefined, 'gf-map-stage');
  const aside = el('aside', undefined, 'gf-map-aside');
  grid.append(mapCard, aside);

  let quickFireOpen = false;
  let qfCoord = null;
  let qfTipo = 'queimada';
  let qfSeverity = 'Incêndio ativo';
  let qfImages = [];
  let qfBusy = false;

  const closeQuickFire = () => {
    quickFireOpen = false;
    qfCoord = null;
    qfImages = [];
    mapApi?.stopQuickPick?.();
    paintAside();
  };

  const openQuickFire = () => {
    if (mapApi?.isFullscreen?.()) mapApi.setFullscreen(false);
    quickFireOpen = true;
    qfTipo = 'queimada';
    qfSeverity = 'Incêndio ativo';
    mapApi?.startQuickPick?.(qfTipo, '🔥 Clique no Planeta Brasil para marcar o local do foco (ou use GPS)', ll => {
      qfCoord = ll;
      paintQuickFireCoord();
    });
    paintAside();
    aside.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  let qfCoordEl = null;
  const paintQuickFireCoord = () => {
    if (!qfCoordEl) return;
    qfCoordEl.textContent = qfCoord
      ? `🔥 Local marcado: ${qfCoord.lat.toFixed(2)}°, ${qfCoord.lng.toFixed(2)}° (~1 km)`
      : '👆 Clique no Planeta Brasil para marcar o foco ou use GPS';
    qfCoordEl.classList.toggle('is-picked', !!qfCoord);
  };

  let mapApi = null;
  if (window.OpyGeoMap) {
    mapApi = window.OpyGeoMap.create(mapCard, {
      mode: 'view',
      fullscreenTarget: grid,
      onFullscreenChange: on => { fullBtn.textContent = on ? '✕ Sair da tela inteira' : '⛶ Tela inteira'; },
      onSelectDenuncia: d => { selectedDenunciaId = d.id; if (!quickFireOpen) paintAside(); },
      onQuickFire: () => openQuickFire()
    });
    mapApi.setData({ denuncias, terras, pontos, trilhas, vegetacao: vegs });
  }

  const paintQuickFireForm = () => {
    aside.replaceChildren();
    const box = el('form', undefined, 'gf-quick-fire');
    const top = el('div', undefined, 'gf-qf-head');
    top.append(
      el('h3', '🔥 Alerta de Incêndio'),
      btn('✕ Fechar', () => closeQuickFire(), 'preview-secondary cx-mini-btn')
    );
    box.append(
      top,
      el('p', 'Marque o ponto exato no Planeta Brasil ou capture seu GPS. Coordenadas são arredondadas (~1 km) para proteger a comunidade.', 'gf-meta')
    );

    // Passo 1: Localização
    const locBox = el('div', undefined, 'gf-qf-loc');
    qfCoordEl = el('div', '', 'gf-qf-coord');
    paintQuickFireCoord();
    const gpsBtn = btn('📍 Usar meu GPS agora', () => {
      if (!navigator.geolocation) { toast('GPS não disponível neste dispositivo.', true); return; }
      gpsBtn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        pos => {
          gpsBtn.disabled = false;
          qfCoord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          mapApi?.setPicked(qfCoord.lat, qfCoord.lng, qfTipo);
          mapApi?.flyTo(qfCoord.lat, qfCoord.lng, 0.25);
          paintQuickFireCoord();
          toast('Localização GPS marcada no Planeta.');
        },
        () => { gpsBtn.disabled = false; toast('Não foi possível obter o GPS. Clique diretamente no Planeta.', true); },
        { enableHighAccuracy: true, timeout: 12000 }
      );
    }, 'preview-secondary');
    locBox.append(qfCoordEl, gpsBtn);
    box.append(locBox);

    // Passo 2: Intensidade do incêndio (quando Queimada) + seletor de tipo
    const lTipo = el('label', 'Tipo de alerta', 'gf-field');
    const sTipo = el('select');
    for (const [k, meta] of Object.entries(data.tipos || {})) sTipo.append(new Option(`${meta.emoji} ${meta.label}`, k));
    sTipo.value = qfTipo;
    lTipo.append(sTipo);

    const sevWrap = el('div', undefined, 'gf-qf-sev');
    const sevBtns = [];
    const paintSev = () => {
      sevWrap.hidden = qfTipo !== 'queimada';
      sevBtns.forEach(({ b, val }) => b.classList.toggle('is-on', qfSeverity === val));
    };
    [
      ['Foco inicial', '🔥 Foco inicial'],
      ['Incêndio ativo', '🔥🔥 Incêndio ativo'],
      ['Grande proporção / fumaça densa', '🌋 Grande proporção']
    ].forEach(([val, lbl]) => {
      const b = btn(lbl, () => { qfSeverity = val; paintSev(); }, 'gf-sev-chip');
      sevBtns.push({ b, val });
      sevWrap.append(b);
    });
    paintSev();
    sTipo.onchange = () => {
      qfTipo = sTipo.value;
      mapApi?.setPickTipo(qfTipo);
      paintSev();
    };
    box.append(lTipo, sevWrap);

    // Passo 3: Comunidade + Descrição + Fotos + Anonimato
    const lCom = el('label', 'Território / Comunidade / Povo', 'gf-field');
    const iCom = Object.assign(el('input'), { maxLength: 120, placeholder: 'Ex.: TI Xingu, Aldeia, Rio…' });
    lCom.append(iCom);

    const lDesc = el('label', 'O que está acontecendo? *', 'gf-field');
    const tDesc = Object.assign(el('textarea'), { rows: 3, maxLength: 5000, required: true, placeholder: 'Ex.: Foco de fogo avançando perto da mata/igarapé, direção da fumaça…' });
    lDesc.append(tDesc);

    const lFoto = el('label', 'Foto do foco / fumaça (opcional, até 5)', 'gf-field');
    const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true });
    const fPrev = el('div', undefined, 'gf-thumbs');
    const paintQFPreviews = () => {
      fPrev.replaceChildren();
      qfImages.forEach((imObj, idx) => {
        const w = el('div', undefined, 'gf-thumb-edit');
        const im = el('img'); im.src = imObj.data; im.alt = imObj.name;
        const rm = btn('✕', () => { qfImages.splice(idx, 1); paintQFPreviews(); }, 'gf-thumb-rm');
        w.append(im, rm); fPrev.append(w);
      });
    };
    fInp.onchange = async () => {
      const added = await readImageFiles(fInp.files, 5 - qfImages.length);
      qfImages = [...qfImages, ...added].slice(0, 5);
      fInp.value = '';
      paintQFPreviews();
    };
    lFoto.append(fInp, fPrev);

    const lAnon = el('label', undefined, 'mk-check-row');
    const cAnon = Object.assign(el('input'), { type: 'checkbox', checked: true });
    lAnon.append(cAnon, el('span', 'Enviar de forma anônima (recomendado)'));

    const subBtn = el('button', '🚨 Enviar alerta de incêndio', 'gf-fire-submit');
    subBtn.type = 'submit';
    box.append(lCom, lDesc, lFoto, lAnon, subBtn);

    box.onsubmit = async e => {
      e.preventDefault();
      if (qfBusy) return;
      if (!qfCoord) { toast('Clique no Planeta Brasil ou use o GPS para marcar o local.', true); return; }
      const rawDesc = tDesc.value.trim();
      if (rawDesc.length < 10) { toast('Descreva o foco com pelo menos 10 caracteres.', true); return; }
      const fullDesc = qfTipo === 'queimada' ? `[${qfSeverity}] ${rawDesc}` : rawDesc;
      const payload = {
        action: 'guardiao_denuncia_create',
        tipo: qfTipo,
        descricao: fullDesc,
        cosmovisao: '',
        comunidade: iCom.value.trim(),
        data_ocorrencia: new Date().toISOString().slice(0, 10),
        latitude: qfCoord.lat,
        longitude: qfCoord.lng,
        anonimo: cAnon.checked,
        images: qfImages
      };
      if (!navigator.onLine) {
        enqueueOffline('denuncia', payload, `Alerta ${qfTipo}: ${rawDesc.slice(0, 48)}`);
        toast('Sem internet: alerta salvo na fila offline e será enviado ao reconectar.');
        closeQuickFire();
        return;
      }
      qfBusy = true;
      subBtn.disabled = true;
      subBtn.textContent = 'Enviando alerta…';
      try {
        const res = await apiPost(payload);
        if (res?.guardiao) data = res.guardiao;
        toast('Alerta de incêndio enviado para curadoria territorial!');
        closeQuickFire();
        render();
      } catch (err) {
        toast(err.message || 'Erro ao enviar alerta.', true);
        subBtn.disabled = false;
        subBtn.textContent = '🚨 Enviar alerta de incêndio';
      } finally {
        qfBusy = false;
      }
    };

    aside.append(box);
  };

  const paintAside = () => {
    if (quickFireOpen) { paintQuickFireForm(); return; }
    aside.replaceChildren();
    const fireCount = (data.denuncias || []).filter(d => d.tipo === 'queimada').length;
    const head = el('div', undefined, 'gf-aside-head');
    const pgDen = data.paginacao?.denuncias;
    head.append(
      el('h3', `Monitoramento vivo (${denuncias.length}${pgDen?.total > denuncias.length ? ` de ${pgDen.total}` : ''})`),
      el('small', `${fireCount} foco(s) de queimada ativo(s) · Coordenadas arredondadas (~1 km).`, 'set-desc')
    );
    aside.append(head);

    if (!denuncias.length) {
      const empty = el('div', undefined, 'gf-empty-box');
      empty.append(
        el('p', 'Nenhuma denúncia publicada para os filtros atuais.'),
        btn('🔥 Denunciar foco de incêndio no Planeta', () => openQuickFire(), 'gf-fire-btn'),
        btn('+ Outra denúncia territorial', () => go('denunciar'), 'preview-secondary')
      );
      aside.append(empty);
    } else {
      for (const d of denuncias) {
        const card = el('article', undefined, 'gf-den-card' + (selectedDenunciaId === d.id ? ' is-sel' : ''));
        const top = el('div', undefined, 'gf-den-top');
        top.append(el('strong', `${d.tipoEmoji} ${d.tipoLabel}`));
        if (d.status === 'verificado') top.append(el('span', '✓ Verificada', 'gf-pill is-verified'));
        card.append(top);
        card.append(el('small', `${fmtDateBR(d.data_ocorrencia)}${d.comunidade ? ` · ${d.comunidade}` : ''}${!d.anonimo && d.autor_nome ? ` · ${d.autor_nome}` : ' · Anônimo'}`, 'gf-meta'));
        card.append(el('p', d.descricao, 'gf-den-desc'));
        if (precisaExpandir(d)) card.append(btn('Ler texto completo', () => abrirDenunciaCompleta(d), 'preview-secondary cx-mini-btn'));
        if (d.cosmovisao) {
          const cos = el('blockquote', `Cosmovisão: ${d.cosmovisao}`, 'gf-cosmo');
          card.append(cos);
        }
        if (d.imagens?.length) {
          const imgs = el('div', undefined, 'gf-thumbs');
          d.imagens.slice(0, 4).forEach(u => {
            const a = el('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer';
            const im = el('img'); im.src = u; im.alt = d.tipoLabel; im.loading = 'lazy';
            a.append(im); imgs.append(a);
          });
          card.append(imgs);
        }
        card.onclick = () => {
          selectedDenunciaId = d.id;
          mapApi?.flyTo(d.latitude, d.longitude, 0.22);
          paintAside();
        };
        aside.append(card);
      }
      if (pgDen?.hasMore) {
        const restam = Math.max(0, (pgDen.total || 0) - ((pgDen.pagina || 1) * (pgDen.porPagina || 0)));
        aside.append(btn(`Carregar mais denúncias (${restam} restantes)`, () => loadMore(), 'preview-secondary gf-load-more'));
      }
    }

    if ((data.myPending || []).length) {
      const mySec = el('div', undefined, 'gf-pending-mine');
      mySec.append(el('strong', `Suas denúncias em curadoria (${data.myPending.length})`));
      data.myPending.forEach(d => {
        mySec.append(el('p', `${d.tipoEmoji} ${d.tipoLabel} · ${d.status} (${fmtDateBR(d.data_ocorrencia)})`, 'gf-meta'));
      });
      aside.append(mySec);
    }

    // Legenda Orbital & Territorial
    const leg = el('div', undefined, 'gf-legend');
    leg.append(
      el('strong', 'Legenda Orbital & Territorial'),
      el('div', '🔥 Brasa pulsante: Foco de queimada  ·  📍 Farol: Denúncia territorial', 'gf-meta'),
      el('div', '● Verde: Terra Demarcada  ·  ● Amarelo: Homologada  ·  ◌ Vermelho: Não demarcada', 'gf-meta')
    );
    aside.append(leg);
  };
  paintAside();

  host.append(filterBar, layersRow, grid);
}

/* ==================== ABA 2: REGISTRAR DENÚNCIA ==================== */
function renderDenunciarTab(host) {
  let tipo = 'invasao';
  let coord = null;
  let images = [];
  let submitting = false;

  const form = el('form', undefined, 'gf-split-form');
  const left = el('div', undefined, 'pf-card gf-form-col');
  const right = el('div', undefined, 'pf-card gf-map-col');

  left.append(
    el('h2', 'Registrar denúncia territorial'),
    el('p', 'Sua denúncia passa por curadoria antes de aparecer no mapa público. Coordenadas são arredondadas (~1 km) para proteger a comunidade.', 'set-desc')
  );

  const lTipo = el('label', 'Tipo da ocorrência *', 'gf-field');
  const sTipo = el('select');
  for (const [k, meta] of Object.entries(data.tipos || {})) sTipo.append(new Option(`${meta.emoji} ${meta.label}`, k));
  sTipo.value = tipo;
  lTipo.append(sTipo);

  const lDesc = el('label', 'Descrição detalhada *', 'gf-field');
  const tDesc = Object.assign(el('textarea'), { rows: 5, maxLength: 5000, required: true, placeholder: 'Conte o que aconteceu, quando, quem está envolvido e o impacto no território…' });
  lDesc.append(tDesc);

  const lCosmo = el('label', 'Cosmovisão (opcional)', 'gf-field');
  const tCosmo = Object.assign(el('textarea'), { rows: 3, maxLength: 2000, placeholder: 'O que mudou no território espiritualmente ou naturalmente?' });
  lCosmo.append(tCosmo);

  const row2 = el('div', undefined, 'gf-row-2');
  const lCom = el('label', 'Comunidade / Povo', 'gf-field');
  const iCom = Object.assign(el('input'), { maxLength: 120, placeholder: 'Ex.: Aldeia / Terra / Povo' });
  lCom.append(iCom);
  const lData = el('label', 'Data da ocorrência *', 'gf-field');
  const iData = Object.assign(el('input'), { type: 'date', required: true, value: new Date().toISOString().slice(0, 10), max: new Date().toISOString().slice(0, 10) });
  lData.append(iData);
  row2.append(lCom, lData);

  // Upload fotos (até 5)
  const lFotos = el('div', undefined, 'gf-field');
  lFotos.append(el('span', 'Fotos de evidência (até 5 imagens)', 'gf-field-lbl'));
  const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true });
  const fPrev = el('div', undefined, 'gf-thumbs');
  const paintPreviews = () => {
    fPrev.replaceChildren();
    images.forEach((imObj, idx) => {
      const box = el('div', undefined, 'gf-thumb-edit');
      const im = el('img'); im.src = imObj.data; im.alt = imObj.name;
      const rm = btn('✕', () => { images.splice(idx, 1); paintPreviews(); }, 'gf-thumb-rm');
      rm.setAttribute('aria-label', 'Remover foto');
      box.append(im, rm);
      fPrev.append(box);
    });
  };
  fInp.onchange = async () => {
    const added = await readImageFiles(fInp.files, 5 - images.length);
    images = [...images, ...added].slice(0, 5);
    fInp.value = '';
    paintPreviews();
  };
  lFotos.append(fInp, fPrev);

  // Anonimato
  const anonWrap = el('label', undefined, 'mk-check-row');
  const anonChk = Object.assign(el('input'), { type: 'checkbox', checked: true });
  anonWrap.append(anonChk, el('span', 'Quero denunciar de forma anônima (recomendado para sua segurança)'));

  const lAutor = el('label', 'Seu nome (visível se não for anônimo)', 'gf-field');
  const iAutor = Object.assign(el('input'), { maxLength: 120, value: data.me?.name || '' });
  lAutor.append(iAutor);
  lAutor.hidden = true;
  anonChk.onchange = () => { lAutor.hidden = anonChk.checked; };

  left.append(lTipo, lDesc, lCosmo, row2, lFotos, anonWrap, lAutor);

  // Coluna direita: Mapa próprio em modo pick + GPS + submit
  right.append(
    el('h3', 'Marque o local no mapa *'),
    el('p', 'Toque/clique no mapa territorial próprio do Etnias ou use o GPS. A coordenada será arredondada (~1 km) ao salvar.', 'set-desc')
  );
  const pickTools = el('div', undefined, 'gf-inline-tools');
  const coordTxt = el('span', 'Nenhum ponto marcado ainda.', 'gf-coord-pill');
  const mapBox = el('div', undefined, 'gf-picker-stage');
  let pickerApi = null;
  if (window.OpyGeoMap) {
    pickerApi = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      pickTipo: tipo,
      onPick: ll => {
        coord = ll;
        coordTxt.textContent = `Local protegido: ${roundSafe(ll.lat).toFixed(2)}°, ${roundSafe(ll.lng).toFixed(2)}°`;
      }
    });
    pickerApi.setData({ terras: data.terras || [] });
  }
  sTipo.onchange = () => { tipo = sTipo.value; pickerApi?.setPickTipo(tipo); };

  const gpsBtn = btn('📍 Usar meu GPS', () => {
    if (!navigator.geolocation) { toast('GPS indisponível neste aparelho.', true); return; }
    navigator.geolocation.getCurrentPosition(
      pos => {
        coord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        pickerApi?.setPicked(coord.lat, coord.lng, tipo);
        pickerApi?.flyTo(coord.lat, coord.lng, 0.16);
        coordTxt.textContent = `GPS capturado (salvo ~1 km): ${roundSafe(coord.lat).toFixed(2)}°, ${roundSafe(coord.lng).toFixed(2)}°`;
      },
      err => toast('GPS: ' + err.message, true),
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }, 'preview-secondary');
  pickTools.append(gpsBtn, coordTxt);

  const subBtn = el('button', 'Enviar denúncia para curadoria', 'opy-primary gf-submit-btn');
  subBtn.type = 'submit';
  right.append(pickTools, mapBox, subBtn);

  form.append(left, right);
  form.onsubmit = async e => {
    e.preventDefault();
    if (submitting) return;
    if (!coord) { toast('Marque o local no mapa ou capture pelo GPS.', true); return; }
    if (tDesc.value.trim().length < 10) { toast('Descreva a ocorrência com pelo menos 10 caracteres.', true); return; }
    if (!anonChk.checked && iAutor.value.trim().length < 2) { toast('Informe seu nome ou marque como anônimo.', true); return; }

    const payload = {
      action: 'guardiao_denuncia_create',
      tipo,
      descricao: tDesc.value.trim(),
      cosmovisao: tCosmo.value.trim(),
      comunidade: iCom.value.trim(),
      data_ocorrencia: iData.value,
      latitude: coord.lat,
      longitude: coord.lng,
      anonimo: anonChk.checked,
      autor_nome: anonChk.checked ? '' : iAutor.value.trim(),
      images
    };

    if (!navigator.onLine) {
      enqueueOffline('denuncia', payload);
      toast('Sem internet — denúncia salva na fila offline do aparelho.');
      go('coleta');
      coletaSub = 'fila';
      render();
      return;
    }

    submitting = true;
    subBtn.disabled = true;
    subBtn.textContent = 'Enviando…';
    try {
      const res = await apiPost(payload);
      if (res?.guardiao) data = res.guardiao;
      toast('Denúncia registrada! Ela será revisada pela curadoria antes de aparecer no mapa.');
      go('mapa');
    } catch (err) {
      if (!navigator.onLine) {
        enqueueOffline('denuncia', payload);
        toast('Sem sinal — guardamos na fila offline para reenvio.');
      } else {
        toast(err.message, true);
      }
      submitting = false;
      subBtn.disabled = false;
      subBtn.textContent = 'Enviar denúncia para curadoria';
    }
  };

  host.append(form);
}

/* ==================== ABA 3: COLETA DE CAMPO (PONTOS + TRILHAS + FILA OFFLINE) ==================== */
let trackRecording = false;
let trackPts = [];
let trackStartAt = 0;
let trackWatchId = null;
let trackTimerId = null;

function renderColetaTab(host) {
  const queue = loadOfflineQueue();
  const subBar = el('div', undefined, 'gf-subtabs');
  [
    ['ponto', `📍 Ponto de interesse (${(data.pontos || []).length})`],
    ['trilha', `🥾 Gravar trilha GPS (${(data.trilhas || []).length})`],
    ['fila', `📤 Fila offline (${queue.length})`]
  ].forEach(([id, lbl]) => {
    const b = btn(lbl, () => { coletaSub = id; render(); }, 'gf-subtab' + (coletaSub === id ? ' is-on' : ''));
    subBar.append(b);
  });
  host.append(subBar);

  if (coletaSub === 'ponto') renderColetaPonto(host);
  else if (coletaSub === 'trilha') renderColetaTrilha(host);
  else renderColetaFila(host);
}

function renderColetaPonto(host) {
  let fix = null;
  let imgs = [];
  const wrap = el('div', undefined, 'gf-split-form');
  const form = el('form', undefined, 'pf-card gf-form-col');
  const side = el('div', undefined, 'pf-card gf-map-col');

  form.append(
    el('h2', 'Registrar ponto de interesse'),
    el('p', 'Marque nascentes, roças, aldeias, sítios sagrados ou marcos territoriais via GPS ou toque no mapa. Funciona offline.', 'set-desc')
  );

  const coordInfo = el('span', 'Capture o GPS ou clique no mapa ao lado.', 'gf-coord-pill');
  const mapBox = el('div', undefined, 'gf-picker-stage');
  let pMap = null;
  if (window.OpyGeoMap) {
    pMap = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      pickTipo: 'fauna_flora',
      onPick: ll => {
        fix = { lat: ll.lat, lng: ll.lng, acc: null, alt: null };
        coordInfo.textContent = `${ll.lat.toFixed(5)}°, ${ll.lng.toFixed(5)}° (marcado no mapa)`;
      }
    });
    pMap.setData({ terras: data.terras || [], pontos: data.pontos || [] });
  }

  const gpsB = btn('🎯 Capturar GPS de alta precisão', () => {
    if (!navigator.geolocation) { toast('GPS indisponível.', true); return; }
    gpsB.disabled = true; gpsB.textContent = 'Capturando GPS…';
    navigator.geolocation.getCurrentPosition(
      pos => {
        fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0), alt: pos.coords.altitude != null ? Math.round(pos.coords.altitude) : null };
        pMap?.setPicked(fix.lat, fix.lng, 'fauna_flora');
        pMap?.flyTo(fix.lat, fix.lng, 0.14);
        coordInfo.textContent = `${fix.lat.toFixed(5)}°, ${fix.lng.toFixed(5)}° · ±${fix.acc}m${fix.alt != null ? ` · ${fix.alt}m alt` : ''}`;
        gpsB.disabled = false; gpsB.textContent = '🎯 Atualizar GPS';
        toast('Posição GPS capturada!');
      },
      err => { gpsB.disabled = false; gpsB.textContent = '🎯 Capturar GPS de alta precisão'; toast('GPS: ' + err.message, true); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, 'opy-primary');

  const lNome = el('label', 'Nome do ponto *', 'gf-field');
  const iNome = Object.assign(el('input'), { required: true, maxLength: 200, placeholder: 'Ex.: Nascente do igarapé' });
  lNome.append(iNome);

  const r2 = el('div', undefined, 'gf-row-2');
  const lCat = el('label', 'Categoria', 'gf-field');
  const sCat = el('select');
  for (const [k, m] of Object.entries(data.categorias || {})) sCat.append(new Option(`${m.emoji} ${m.label}`, k));
  lCat.append(sCat);

  const lPovo = el('label', 'Povo (opcional)', 'gf-field');
  const sPovo = el('select'); sPovo.append(new Option('— Nenhum —', ''));
  (data.povos || []).forEach(p => sPovo.append(new Option(p.nome, p.id)));
  lPovo.append(sPovo);
  r2.append(lCat, lPovo);

  const lTerra = el('label', 'Terra indígena (opcional)', 'gf-field');
  const sTerra = el('select'); sTerra.append(new Option('— Nenhuma —', ''));
  (data.terras || []).forEach(t => sTerra.append(new Option(t.nome, t.id)));
  lTerra.append(sTerra);

  const lDesc = el('label', 'Descrição', 'gf-field');
  const tDesc = Object.assign(el('textarea'), { rows: 3, maxLength: 2000, placeholder: 'Detalhes, uso tradicional, estado de conservação…' });
  lDesc.append(tDesc);

  const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true });
  const fPrev = el('div', undefined, 'gf-thumbs');
  fInp.onchange = async () => {
    const added = await readImageFiles(fInp.files, 5 - imgs.length);
    imgs = [...imgs, ...added].slice(0, 5);
    fInp.value = '';
    fPrev.replaceChildren(...imgs.map((x, idx) => {
      const box = el('div', undefined, 'gf-thumb-edit');
      const im = el('img'); im.src = x.data; im.alt = x.name;
      box.append(im, btn('✕', () => { imgs.splice(idx, 1); fInp.onchange(); }, 'gf-thumb-rm'));
      return box;
    }));
  };

  const sub = el('button', 'Salvar ponto de interesse', 'opy-primary gf-submit-btn');
  sub.type = 'submit';

  form.append(gpsB, coordInfo, lNome, r2, lTerra, lDesc, fInp, fPrev, sub);
  form.onsubmit = async e => {
    e.preventDefault();
    if (!fix) { toast('Capture o GPS ou marque o ponto no mapa.', true); return; }
    const payload = {
      action: 'guardiao_ponto_create',
      nome: iNome.value.trim(),
      categoria: sCat.value,
      descricao: tDesc.value.trim(),
      latitude: fix.lat,
      longitude: fix.lng,
      precisao_m: fix.acc,
      altitude_m: fix.alt,
      povo_id: sPovo.value,
      terra_id: sTerra.value,
      images: imgs
    };
    if (!navigator.onLine) {
      enqueueOffline('ponto', payload);
      toast('Sem sinal — ponto salvo na fila offline.');
      coletaSub = 'fila';
      render();
      return;
    }
    sub.disabled = true;
    try {
      const res = await apiPost(payload);
      if (res?.guardiao) data = res.guardiao;
      toast('Ponto salvo no mapa territorial!');
      render();
    } catch (err) {
      toast(err.message, true);
      sub.disabled = false;
    }
  };

  side.append(el('h3', 'Mapa para marcação'), mapBox);
  if ((data.pontos || []).length) {
    side.append(el('h4', `Pontos registrados (${data.pontos.length})`));
    const ul = el('div', undefined, 'gf-mini-list');
    data.pontos.slice(0, 15).forEach(p => {
      const row = el('div', undefined, 'gf-mini-item');
      const info = el('div');
      info.append(el('strong', `${p.categoriaEmoji} ${p.nome}`), el('small', `${p.categoriaLabel} · ${p.latitude.toFixed(3)}°, ${p.longitude.toFixed(3)}°`, 'gf-meta'));
      row.append(info);
      if (p.canDelete) {
        row.append(btn('Excluir', async () => {
          if (!confirm(`Excluir ponto "${p.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_ponto_delete', id: p.id }); if (r?.guardiao) data = r.guardiao; toast('Ponto removido.'); render(); } catch (err) { toast(err.message, true); }
        }, 'preview-secondary cx-mini-btn'));
      }
      ul.append(row);
    });
    side.append(ul);
  }

  wrap.append(form, side);
  host.append(wrap);
}

function renderColetaTrilha(host) {
  const wrap = el('div', undefined, 'gf-split-form');
  const left = el('div', undefined, 'pf-card gf-form-col');
  const right = el('div', undefined, 'pf-card gf-map-col');

  const kpis = el('div', undefined, 'gf-stat-strip');
  const stPts = el('strong', String(trackPts.length));
  const stDist = el('strong', '0 m');
  const stDur = el('strong', '0s');
  const mkS = (node, lbl) => { const b = el('div', undefined, 'gf-stat-box'); b.append(node, el('small', lbl)); return b; };
  kpis.append(mkS(stPts, 'Pontos'), mkS(stDist, 'Distância'), mkS(stDur, 'Duração'));

  const calcDist = () => {
    let d = 0;
    for (let i = 1; i < trackPts.length; i++) d += haversine(trackPts[i - 1], trackPts[i]);
    return d;
  };

  const mapBox = el('div', undefined, 'gf-picker-stage');
  let tMap = null;
  if (window.OpyGeoMap) {
    tMap = window.OpyGeoMap.create(mapBox, {
      mode: 'polygon',
      polygonColor: '#0c8a5a',
      onPolygonChange: poly => {
        if (!trackRecording) {
          trackPts = poly.map(([lat, lng]) => ({ lat, lng, t: Date.now() }));
          refreshMetrics();
        }
      }
    });
    tMap.setData({ terras: data.terras || [], trilhas: data.trilhas || [] });
  }

  const refreshMetrics = () => {
    stPts.textContent = String(trackPts.length);
    stDist.textContent = fmtDist(calcDist());
    const dur = trackStartAt ? Math.round((Date.now() - trackStartAt) / 1000) : 0;
    stDur.textContent = fmtDur(dur);
    tMap?.setPolygon(trackPts.map(p => [p.lat, p.lng]), '#0c8a5a', false);
  };
  refreshMetrics();

  const recBtns = el('div', undefined, 'gf-inline-tools');
  const toggleBtn = btn(trackRecording ? '⏹ Pausar gravação GPS' : '▶ Iniciar trilha GPS', () => {
    if (!trackRecording) {
      if (!navigator.geolocation) { toast('GPS indisponível. Você também pode traçar pontos clicando direto no mapa!', true); return; }
      if (!trackStartAt) trackStartAt = Date.now();
      trackRecording = true;
      trackWatchId = navigator.geolocation.watchPosition(
        pos => {
          const np = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, acc: Math.round(pos.coords.accuracy || 0), alt: pos.coords.altitude != null ? Math.round(pos.coords.altitude) : null };
          const last = trackPts[trackPts.length - 1];
          if (!last || haversine(last, np) >= 3) {
            trackPts.push(np);
            refreshMetrics();
          }
        },
        err => toast('GPS: ' + err.message, true),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
      );
      trackTimerId = setInterval(refreshMetrics, 1000);
      toast('Gravando trilha GPS…');
      render();
    } else {
      if (trackWatchId != null) navigator.geolocation.clearWatch(trackWatchId);
      if (trackTimerId != null) clearInterval(trackTimerId);
      trackWatchId = null; trackTimerId = null; trackRecording = false;
      render();
    }
  }, trackRecording ? 'mk-btn-danger' : 'opy-primary');

  const clearBtn = btn('Limpar pontos', () => {
    if (trackWatchId != null) navigator.geolocation.clearWatch(trackWatchId);
    if (trackTimerId != null) clearInterval(trackTimerId);
    trackWatchId = null; trackTimerId = null; trackRecording = false;
    trackPts = []; trackStartAt = 0;
    refreshMetrics();
    render();
  }, 'preview-secondary');
  recBtns.append(toggleBtn, clearBtn);

  const lNome = el('label', 'Nome da trilha *', 'gf-field');
  const iNome = Object.assign(el('input'), { maxLength: 200, placeholder: 'Ex.: Caminho do roçado / Patrula norte' });
  lNome.append(iNome);
  const lDesc = el('label', 'Descrição', 'gf-field');
  const tDesc = Object.assign(el('textarea'), { rows: 2, maxLength: 2000 });
  lDesc.append(tDesc);

  const saveB = btn('Salvar trilha no mapa', async () => {
    if (trackPts.length < 2) { toast('Grave pelo menos 2 pontos (via GPS ou clicando no mapa).', true); return; }
    if (!iNome.value.trim()) { toast('Informe o nome da trilha.', true); return; }
    const payload = {
      action: 'guardiao_trilha_create',
      nome: iNome.value.trim(),
      descricao: tDesc.value.trim(),
      pontos: trackPts,
      distancia_m: Math.round(calcDist()),
      duracao_s: trackStartAt ? Math.round((Date.now() - trackStartAt) / 1000) : 0
    };
    if (!navigator.onLine) {
      enqueueOffline('trilha', payload);
      trackPts = []; trackStartAt = 0;
      toast('Sem internet — trilha guardada na fila offline.');
      coletaSub = 'fila';
      render();
      return;
    }
    saveB.disabled = true;
    try {
      const res = await apiPost(payload);
      if (res?.guardiao) data = res.guardiao;
      trackPts = []; trackStartAt = 0;
      toast('Trilha salva no mapa territorial!');
      render();
    } catch (err) {
      toast(err.message, true);
      saveB.disabled = false;
    }
  }, 'opy-primary');

  left.append(
    el('h2', 'Gravador de trilhas territoriais'),
    el('p', 'Use o GPS caminhando pelo território ou clique em sequência no mapa ao lado para desenhar uma rota.', 'set-desc'),
    kpis, recBtns, lNome, lDesc, saveB
  );

  right.append(el('h3', 'Visualização da trilha no mapa'), mapBox);
  if ((data.trilhas || []).length) {
    right.append(el('h4', `Trilhas registradas (${data.trilhas.length})`));
    const ul = el('div', undefined, 'gf-mini-list');
    data.trilhas.slice(0, 12).forEach(tr => {
      const row = el('div', undefined, 'gf-mini-item');
      const info = el('div');
      info.append(el('strong', `🥾 ${tr.nome}`), el('small', `${fmtDist(tr.distancia_m)} · ${(tr.pontos || []).length} pts`, 'gf-meta'));
      row.append(info);
      if (tr.canDelete) {
        row.append(btn('Excluir', async () => {
          if (!confirm(`Excluir trilha "${tr.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_trilha_delete', id: tr.id }); if (r?.guardiao) data = r.guardiao; toast('Trilha excluída.'); render(); } catch (err) { toast(err.message, true); }
        }, 'preview-secondary cx-mini-btn'));
      }
      ul.append(row);
    });
    right.append(ul);
  }

  wrap.append(left, right);
  host.append(wrap);
}

function renderColetaFila(host) {
  const card = el('section', undefined, 'pf-card');
  const queue = loadOfflineQueue();
  const head = el('div', undefined, 'pf-card-head');
  head.append(el('h2', `Fila offline (${queue.length} pendente(s))`));
  const syncB = btn('🔄 Sincronizar agora', async () => {
    syncB.disabled = true; syncB.textContent = 'Sincronizando…';
    const r = await syncOfflineQueue();
    if (r.sent) toast(`${r.sent} registro(s) sincronizado(s)!`);
    if (r.failed) toast(`${r.failed} registro(s) ainda aguardando conexão.`, true);
    if (!r.sent && !r.failed) toast('Tudo sincronizado.');
    render();
  }, 'opy-primary');
  head.append(syncB);
  card.append(head);

  if (!queue.length) {
    card.append(el('p', 'Tudo sincronizado com o servidor Etnias.', 'pf-empty'));
  } else {
    queue.forEach(it => {
      const row = el('div', undefined, 'gf-mini-item');
      const info = el('div');
      const title = it.kind === 'denuncia' ? `Denúncia (${it.payload.tipo})` : it.payload.nome;
      info.append(el('strong', `${it.kind.toUpperCase()} · ${title}`), el('small', fmtDateBR(it.createdAt) + (it.lastError ? ` · Erro: ${it.lastError}` : ''), 'gf-meta'));
      row.append(info, btn('Remover', () => {
        saveOfflineQueue(loadOfflineQueue().filter(x => x.id !== it.id));
        render();
      }, 'preview-secondary cx-mini-btn'));
      card.append(row);
    });
  }
  host.append(card);
}

/* ==================== ABA 4: VEGETAÇÃO & ÁRVORES ==================== */
function renderVegetacaoTab(host) {
  let newCoord = null;
  let newTipo = 'arvore';
  let newImgs = [];

  const grid = el('div', undefined, 'gf-map-grid');
  const mapCard = el('div', undefined, 'gf-map-stage');
  const aside = el('aside', undefined, 'gf-map-aside');
  grid.append(mapCard, aside);

  let vMap = null;
  if (window.OpyGeoMap) {
    vMap = window.OpyGeoMap.create(mapCard, {
      mode: 'pick',
      pickTipo: 'fauna_flora',
      onPick: ll => { selectedVegId = ''; newCoord = ll; paintAside(); },
      onSelectVegetacao: v => { newCoord = null; selectedVegId = v.id; paintAside(); }
    });
    vMap.setData({ terras: data.terras || [], vegetacao: data.vegetacao || [] });
  }

  const tools = el('div', undefined, 'gf-layer-bar');
  tools.append(
    el('span', 'Toque no mapa para marcar uma árvore ou vegetação, ou clique em um marcador para conversar:', 'set-desc'),
    btn('📍 Marcar onde estou (GPS)', () => {
      if (!navigator.geolocation) { toast('GPS indisponível.', true); return; }
      navigator.geolocation.getCurrentPosition(
        pos => {
          selectedVegId = '';
          newCoord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          vMap?.setPicked(newCoord.lat, newCoord.lng, 'fauna_flora');
          vMap?.flyTo(newCoord.lat, newCoord.lng, 0.16);
          paintAside();
        },
        err => toast('GPS: ' + err.message, true),
        { enableHighAccuracy: true, timeout: 12000 }
      );
    }, 'opy-primary')
  );

  const paintAside = () => {
    aside.replaceChildren();
    if (newCoord) {
      const form = el('form', undefined, 'gf-form-col');
      const hd = el('div', undefined, 'pf-card-head');
      hd.append(el('h3', 'Nova marcação'), btn('✕', () => { newCoord = null; vMap?.setPicked(null, null); paintAside(); }, 'cx-mini-btn'));
      form.append(hd, el('small', `${newCoord.lat.toFixed(5)}°, ${newCoord.lng.toFixed(5)}°`, 'gf-meta'));

      const tRow = el('div', undefined, 'gf-row-2');
      const bArv = btn('🌳 Árvore', () => { newTipo = 'arvore'; bArv.className = 'opy-primary'; bVeg.className = 'preview-secondary'; }, newTipo === 'arvore' ? 'opy-primary' : 'preview-secondary');
      const bVeg = btn('🌿 Vegetação', () => { newTipo = 'vegetacao'; bVeg.className = 'opy-primary'; bArv.className = 'preview-secondary'; }, newTipo === 'vegetacao' ? 'opy-primary' : 'preview-secondary');
      tRow.append(bArv, bVeg);

      const iNome = Object.assign(el('input'), { required: true, maxLength: 200, placeholder: 'Ex.: Castanheira centenária' });
      const iEsp = Object.assign(el('input'), { maxLength: 200, placeholder: 'Espécie / nome na língua (opcional)' });
      const tDesc = Object.assign(el('textarea'), { rows: 3, maxLength: 2000, placeholder: 'História, uso medicinal/alimentar ou observação…' });
      const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true });
      fInp.onchange = async () => { newImgs = [...newImgs, ...(await readImageFiles(fInp.files, 6 - newImgs.length))].slice(0, 6); fInp.value = ''; };

      const sub = el('button', 'Salvar marcação', 'opy-primary gf-submit-btn');
      sub.type = 'submit';
      form.append(tRow, iNome, iEsp, tDesc, fInp, sub);
      form.onsubmit = async e => {
        e.preventDefault();
        sub.disabled = true;
        try {
          const res = await apiPost({
            action: 'guardiao_vegetacao_create',
            tipo: newTipo, nome: iNome.value.trim(), especie: iEsp.value.trim(), descricao: tDesc.value.trim(),
            latitude: newCoord.lat, longitude: newCoord.lng, images: newImgs
          });
          if (res?.guardiao) data = res.guardiao;
          newCoord = null; newImgs = [];
          selectedVegId = res?.vegetacaoId || '';
          toast('Marcação salva!');
          render();
        } catch (err) { toast(err.message, true); sub.disabled = false; }
      };
      aside.append(form);
      return;
    }

    const sel = (data.vegetacao || []).find(v => v.id === selectedVegId);
    if (sel) {
      const box = el('div', undefined, 'gf-form-col');
      const hd = el('div', undefined, 'pf-card-head');
      hd.append(el('h3', `${sel.tipo === 'arvore' ? '🌳' : '🌿'} ${sel.nome}`));
      const acts = el('div', undefined, 'gf-inline-tools');
      if (sel.canDelete) {
        acts.append(btn('Excluir', async () => {
          if (!confirm(`Excluir "${sel.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_vegetacao_delete', id: sel.id }); if (r?.guardiao) data = r.guardiao; selectedVegId = ''; toast('Marcação excluída.'); render(); } catch (err) { toast(err.message, true); }
        }, 'mk-btn-danger cx-mini-btn'));
      }
      acts.append(btn('✕', () => { selectedVegId = ''; paintAside(); }, 'cx-mini-btn'));
      hd.append(acts);
      box.append(hd);
      if (sel.especie) box.append(el('p', sel.especie, 'gf-meta'));
      if (sel.descricao) box.append(el('p', sel.descricao, 'gf-den-desc'));
      if (sel.imagens?.length) {
        const imgs = el('div', undefined, 'gf-thumbs');
        sel.imagens.forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = sel.nome; a.append(im); imgs.append(a); });
        box.append(imgs);
      }
      box.append(el('small', `Marcado por ${sel.autor_nome || 'Membro'} · ${fmtDateBR(sel.createdAt)}`, 'gf-meta'));

      // Conversa comunitária
      const cSec = el('div', undefined, 'gf-veg-chat');
      const totalCmt = sel.comentariosTotal ?? (sel.comentarios || []).length;
      cSec.append(el('h4', `💬 Conversa (${totalCmt})`));
      if (!(sel.comentarios || []).length) cSec.append(el('p', 'Ninguém comentou ainda. Compartilhe seu saber sobre esta planta/árvore.', 'gf-meta'));
      (sel.comentarios || []).forEach(c => {
        const ci = el('div', undefined, 'gf-veg-cmt');
        const ch = el('div', undefined, 'gf-den-top');
        ch.append(el('strong', c.autor_nome), el('small', fmtDateBR(c.createdAt), 'gf-meta'));
        if (c.canDelete) {
          ch.append(btn('✕', async () => {
            try { const r = await apiPost({ action: 'guardiao_vegetacao_comment_delete', vegetacaoId: sel.id, commentId: c.id }); if (r?.guardiao) data = r.guardiao; render(); } catch (err) { toast(err.message, true); }
          }, 'cx-mini-btn'));
        }
        ci.append(ch, el('p', c.texto));
        cSec.append(ci);
      });
      if ((sel.comentarios || []).length < totalCmt) {
        cSec.append(btn(`Ver mais comentários (${totalCmt - (sel.comentarios || []).length} restantes)`, async () => {
          try {
            const page = Math.floor((sel.comentarios || []).length / 20) + 1;
            const r = await fetch(`/api/community?view=guardiao_vegetacao_comentarios&vegetacaoId=${encodeURIComponent(sel.id)}&comentariosPagina=${page}`, { credentials: 'same-origin', cache: 'no-store' });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw Error(j.error || 'Não foi possível carregar os comentários.');
            const seen = new Set((sel.comentarios || []).map(c => c.id));
            sel.comentarios = [...(sel.comentarios || []), ...(j.comentarios || []).filter(c => !seen.has(c.id))]
              .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
            sel.comentariosTotal = j.total ?? totalCmt;
            render();
          } catch (err) { toast(err.message || 'Não foi possível carregar os comentários.', true); }
        }, 'preview-secondary gf-load-more'));
      }
      const cForm = el('form', undefined, 'gf-cmt-form');
      const cInp = Object.assign(el('input'), { required: true, maxLength: 2000, placeholder: 'Escreva uma mensagem…' });
      const cSub = el('button', 'Enviar', 'opy-primary'); cSub.type = 'submit';
      cForm.append(cInp, cSub);
      cForm.onsubmit = async e => {
        e.preventDefault();
        if (!cInp.value.trim()) return;
        cSub.disabled = true;
        try {
          const r = await apiPost({ action: 'guardiao_vegetacao_comment', vegetacaoId: sel.id, texto: cInp.value.trim() });
          if (r?.guardiao) data = r.guardiao;
          render();
        } catch (err) { toast(err.message, true); cSub.disabled = false; }
      };
      cSec.append(cForm);
      box.append(cSec);
      aside.append(box);
      return;
    }

    aside.append(el('h3', `Marcações recentes (${data.stats?.vegetacaoTotal ?? (data.vegetacao || []).length})`));
    if (!(data.vegetacao || []).length) {
      aside.append(el('p', 'Nenhuma árvore ou vegetação marcada ainda. Toque no mapa ou clique em "Marcar onde estou".', 'pf-empty'));
    } else {
      (data.vegetacao || []).forEach(v => {
        const card = el('article', undefined, 'gf-den-card');
        card.append(
          el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`),
          el('small', `${v.especie || (v.tipo === 'arvore' ? 'Árvore' : 'Vegetação')} · ${v.comentariosTotal ?? (v.comentarios || []).length} coment.`, 'gf-meta')
        );
        card.onclick = () => { selectedVegId = v.id; vMap?.flyTo(v.latitude, v.longitude, 0.22); paintAside(); };
        aside.append(card);
      });
      if (data.paginacao?.vegetacao?.hasMore) {
        const pv = data.paginacao.vegetacao;
        aside.append(btn(`Carregar mais marcações (${Math.max(0, (pv.total || 0) - ((pv.pagina || 1) * (pv.porPagina || 0)))} restantes)`, () => loadMore(), 'preview-secondary gf-load-more'));
      }
    }
  };
  paintAside();

  host.append(tools, grid);
}

/* ==================== ABA 5 (ADMIN / LIDERANÇA / MODERADOR): CURADORIA, TERRAS INDÍGENAS & POVOS ==================== */
function renderCuradoriaTab(host) {
  if (!data.isAdmin) { host.append(el('p', 'Acesso restrito à curadoria autorizada.', 'pf-empty')); return; }
  const gr = data.guardiaoRole || { role: 'admin_geral', isGeneralAdmin: true, permissoes: {} };
  const isGeneral = !!gr.isGeneralAdmin;
  const canTerras = isGeneral || gr.role === 'lideranca';
  const perms = gr.permissoes || {};

  const subBar = el('div', undefined, 'gf-subtabs');
  const subItems = [
    ['denuncias', `🛡️ Denúncias (${data.paginacao?.allDenuncias?.total ?? (data.allDenuncias || []).length})`]
  ];
  if (canTerras) {
    const myTerras = isGeneral ? (data.terras || []) : (data.terras || []).filter(t => t.povo_id === gr.povoId);
    subItems.push(['terras', `🗺️ Demarcação Territorial (${myTerras.length})`]);
  }
  if (isGeneral) {
    subItems.push(['povos', `👥 Povos (${(data.povos || []).length})`]);
  }
  if (!subItems.some(x => x[0] === adminSub)) adminSub = 'denuncias';
  subItems.forEach(([id, lbl]) => {
    subBar.append(btn(lbl, () => { adminSub = id; terraEditing = null; povoEditing = null; render(); }, 'gf-subtab' + (adminSub === id ? ' is-on' : '')));
  });
  const admLink = el('a', '⚙ Painel de Lideranças & Auditoria ↗', 'preview-secondary cx-mini-btn');
  admLink.href = '/admin/#guardiao';
  subBar.append(admLink);
  host.append(subBar);

  if (adminSub === 'denuncias') {
    const sc = data.allDenunciasStatusCounts || null;
    const countSt = (st) => sc ? (st === 'todos' ? (sc.todas || 0) : (sc[st] || 0)) : (st === 'todos' ? (data.allDenuncias || []).length : (data.allDenuncias || []).filter(x => x.status === st).length);
    if (adminDenTab === 'pendente' && countSt('pendente') === 0 && countSt('todos') > 0) adminDenTab = 'todos';
    const filterRow = el('div', undefined, 'gf-filter-bar');
    const stSel = el('select', undefined, 'pg-cat-select gf-select');
    stSel.setAttribute('aria-label', 'Filtrar denúncias por status');
    [['pendente', 'Pendentes'], ['em_analise', 'Em análise'], ['info_solicitada', 'Info solicitada'], ['encaminhado', 'Encaminhadas'], ['aprovado', 'Aprovadas'], ['verificado', 'Verificadas'], ['rejeitado', 'Rejeitadas'], ['todos', 'Todas']].forEach(([st, lbl]) => {
      stSel.append(new Option(`${lbl} (${countSt(st)})`, st));
    });
    stSel.value = adminDenTab;
    stSel.onchange = () => { adminDenTab = stSel.value; render(); };
    filterRow.append(stSel);
    host.append(filterRow);

    const items = (data.allDenuncias || []).filter(d => adminDenTab === 'todos' || d.status === adminDenTab);
    const pgAll = data.paginacao?.allDenuncias;
    const moreBtn = () => {
      if (!pgAll?.hasMore) return null;
      return btn(`Carregar mais denúncias (${Math.max(0, (pgAll.total || 0) - ((pgAll.pagina || 1) * (pgAll.porPagina || 0)))} restantes)`, () => loadMore(), 'preview-secondary gf-load-more');
    };
    if (!items.length) {
      host.append(el('p', pgAll?.hasMore ? 'Nenhuma denúncia nesta página para este filtro — carregue mais para continuar.' : 'Nenhuma denúncia nesta categoria para o seu território.', 'pf-empty'));
      const mb = moreBtn();
      if (mb) host.append(mb);
      return;
    }

    const list = el('div', undefined, 'gf-admin-list');
    items.forEach(d => {
      const card = el('article', undefined, 'pf-card gf-admin-card');
      const top = el('div', undefined, 'pf-card-head');
      top.append(el('strong', `${d.tipoEmoji} ${d.tipoLabel} · ${d.status.toUpperCase()}`));
      const acts = el('div', undefined, 'gf-inline-tools');
      const setSt = async (st, needReason = false, promptLabel = '') => {
        let reason = '';
        if (needReason) {
          reason = window.prompt(promptLabel || 'Informe a justificativa:') || '';
          if (!reason.trim()) { toast('Justificativa obrigatória.', true); return; }
        }
        try { const r = await apiPost({ action: 'guardiao_admin_denuncia_status', id: d.id, status: st, reason: reason.trim() }); if (r?.guardiao) data = r.guardiao; toast(`Denúncia marcada como ${st}.`); render(); } catch (err) { toast(err.message, true); }
      };
      if (d.status !== 'aprovado') acts.append(btn('✓ Aceitar', () => setSt('aprovado'), 'opy-primary cx-mini-btn'));
      if (d.status !== 'verificado') acts.append(btn('★ Verificar', () => setSt('verificado'), 'preview-secondary cx-mini-btn'));
      if (d.status !== 'em_analise' && (isGeneral || gr.role === 'lideranca' || perms.analisarDenuncia !== false)) {
        acts.append(btn('Em análise', () => setSt('em_analise'), 'preview-secondary cx-mini-btn'));
      }
      if (isGeneral || gr.role === 'lideranca' || perms.solicitarInfo !== false) {
        acts.append(btn('Solicitar info', () => setSt('info_solicitada', true, 'Quais informações complementares deseja solicitar?'), 'preview-secondary cx-mini-btn'));
      }
      if (isGeneral || gr.role === 'lideranca' || perms.encaminharDenuncia !== false) {
        acts.append(btn('Encaminhar', () => setSt('encaminhado', false), 'preview-secondary cx-mini-btn'));
      }
      if (d.status !== 'rejeitado' && (isGeneral || gr.role === 'lideranca' || perms.rejeitarDenuncia === true)) {
        acts.append(btn('Rejeitar', () => setSt('rejeitado', true, 'Informe a justificativa obrigatória da rejeição:'), 'preview-secondary cx-mini-btn'));
      }
      if (isGeneral) {
        acts.append(btn('Excluir', async () => {
          if (!confirm('Excluir esta denúncia permanentemente?')) return;
          try { const r = await apiPost({ action: 'guardiao_admin_denuncia_delete', id: d.id }); if (r?.guardiao) data = r.guardiao; toast('Denúncia excluída.'); render(); } catch (err) { toast(err.message, true); }
        }, 'mk-btn-danger cx-mini-btn'));
      }
      top.append(acts);
      card.append(
        top,
        el('small', `${fmtDateBR(d.data_ocorrencia)}${d.terraNome ? ` · ${d.terraNome}` : ''}${d.povoNome ? ` (${d.povoNome})` : ''}${d.comunidade ? ` · ${d.comunidade}` : ''}${d.anonimo ? ' · Anônimo' : ` · ${d.autor_nome}`} · ${d.latitude.toFixed(2)}°, ${d.longitude.toFixed(2)}°`, 'gf-meta'),
        el('p', d.descricao, 'gf-den-desc')
      );
      if (precisaExpandir(d)) card.append(btn('Ler texto completo', () => abrirDenunciaCompleta(d), 'preview-secondary cx-mini-btn'));
      if (d.cosmovisao) card.append(el('blockquote', `Cosmovisão: ${d.cosmovisao}`, 'gf-cosmo'));
      if (d.moderacaoNota) card.append(el('small', `Curadoria: ${d.moderacaoNota}`, 'gf-meta'));
      if (d.imagens?.length) {
        const imgs = el('div', undefined, 'gf-thumbs');
        d.imagens.forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = ''; a.append(im); imgs.append(a); });
        card.append(imgs);
      }
      list.append(card);
    });
    host.append(list);
    if (data.paginacao?.allDenuncias?.hasMore) {
      const p = data.paginacao.allDenuncias;
      host.append(btn(`Carregar mais denúncias (${Math.max(0, (p.total || 0) - ((p.pagina || 1) * (p.porPagina || 0)))} restantes)`, () => loadMore(), 'preview-secondary gf-load-more'));
    }
  }

  if (adminSub === 'terras' && canTerras) {
    host.append(el('p', 'Aviso: a demarcação comunitária é registrada como informação territorial declarada pela comunidade e não substitui nem representa reconhecimento oficial de demarcação pelo Estado.', 'gf-meta'));
    const myTerras = isGeneral ? (data.terras || []) : (data.terras || []).filter(t => t.povo_id === gr.povoId);
    if (terraEditing) {
      const init = terraEditing === 'new' ? null : terraEditing;
      let pts = Array.isArray(init?.coordenadas) ? init.coordenadas.map(c => [...c]) : [];
      const wrap = el('div', undefined, 'pf-card gf-split-form');
      const mapSide = el('div', undefined, 'gf-map-col');
      const formSide = el('form', undefined, 'gf-form-col');

      const stColor = s => s === 'demarcada' ? '#16a34a' : s === 'homologada' ? '#eab308' : '#dc2626';
      let curStatus = init?.status_demarcacao || 'demarcada';

      const ptsInfo = el('span', `${pts.length} vértice(s) no polígono`, 'gf-coord-pill');
      const mapBox = el('div', undefined, 'gf-picker-stage');
      let polyMap = null;
      if (window.OpyGeoMap) {
        polyMap = window.OpyGeoMap.create(mapBox, {
          mode: 'polygon',
          polygonPts: pts,
          polygonColor: stColor(curStatus),
          polygonDashed: curStatus === 'nao_demarcada',
          onPolygonChange: next => { pts = next; ptsInfo.textContent = `${pts.length} vértice(s) no polígono`; }
        });
        polyMap.setData({ terras: (data.terras || []).filter(t => t.id !== init?.id) });
        if (pts.length >= 3) polyMap.fitCoords(pts, 1.8);
      }

      const mapActs = el('div', undefined, 'gf-inline-tools');
      mapActs.append(
        ptsInfo,
        btn('↩ Desfazer ponto', () => polyMap?.undoPolygonPoint(), 'preview-secondary cx-mini-btn'),
        btn('Limpar', () => polyMap?.clearPolygon(), 'preview-secondary cx-mini-btn')
      );
      mapSide.append(el('h3', init ? `Desenhar limites · ${init.nome}` : 'Nova Demarcação Territorial — clique no mapa para traçar o polígono'), mapActs, mapBox);

      const iNome = Object.assign(el('input'), { required: true, maxLength: 140, value: init?.nome || '', placeholder: 'Ex.: TI Yanomami' });
      const sPovo = el('select');
      if (isGeneral) sPovo.append(new Option('— Selecionar povo cadastrado —', ''));
      (data.povos || []).filter(p => isGeneral || p.id === gr.povoId).forEach(p => sPovo.append(new Option(`${p.nome} (${p.regiao})`, p.id)));
      sPovo.value = init?.povo_id || (isGeneral ? '' : gr.povoId);
      if (!isGeneral) sPovo.disabled = true;
      const iPovo = Object.assign(el('input'), { required: true, maxLength: 120, value: init?.povo || (isGeneral ? '' : gr.povoNome), placeholder: 'Ex.: Yanomami', readOnly: !isGeneral });
      sPovo.onchange = () => { const f = (data.povos || []).find(p => p.id === sPovo.value); if (f) iPovo.value = f.nome; };

      const sStat = el('select');
      [['demarcada', 'Demarcada (verde)'], ['homologada', 'Homologada (amarela)'], ['nao_demarcada', 'Não demarcada / Declarada pela comunidade (vermelha)']].forEach(([v, l]) => sStat.append(new Option(l, v)));
      sStat.value = curStatus;
      sStat.onchange = () => { curStatus = sStat.value; polyMap?.setPolygon(pts, stColor(curStatus), curStatus === 'nao_demarcada'); };

      const tObs = Object.assign(el('textarea'), { rows: 3, maxLength: 1500, value: init?.observacoes || '', placeholder: 'Histórico, situação jurídica, ameaças…' });
      const acts = el('div', undefined, 'gf-inline-tools');
      const sub = el('button', 'Salvar território', 'opy-primary'); sub.type = 'submit';
      acts.append(sub, btn('Cancelar', () => { terraEditing = null; render(); }, 'preview-secondary'));

      const fld = (lbl, node) => { const l = el('label', lbl, 'gf-field'); l.append(node); return l; };
      formSide.append(fld('Nome do território *', iNome), fld('Povo cadastrado', sPovo), fld('Nome do povo *', iPovo), fld('Status da demarcação', sStat), fld('Observações', tObs), acts);
      formSide.onsubmit = async e => {
        e.preventDefault();
        if (pts.length < 3) { toast('Marque pelo menos 3 pontos no mapa para formar o polígono.', true); return; }
        sub.disabled = true;
        try {
          const r = await apiPost({
            action: 'guardiao_admin_terra_save',
            id: init?.id || '',
            nome: iNome.value.trim(),
            povo: iPovo.value.trim(),
            povo_id: sPovo.value,
            status_demarcacao: sStat.value,
            observacoes: tObs.value.trim(),
            coordenadas: pts
          });
          if (r?.guardiao) data = r.guardiao;
          terraEditing = null;
          toast('Território salvo no mapa!');
          render();
        } catch (err) { toast(err.message, true); sub.disabled = false; }
      };

      wrap.append(mapSide, formSide);
      host.append(wrap);
    } else {
      const top = el('div', undefined, 'gf-layer-bar');
      top.append(btn('+ Novo território', () => { terraEditing = 'new'; render(); }, 'opy-primary'));
      host.append(top);
    }

    const list = el('div', undefined, 'gf-admin-list');
    myTerras.forEach(t => {
      const card = el('article', undefined, 'pf-card gf-mini-item');
      const st = data.demarcacaoStatuses?.[t.status_demarcacao] || { label: t.status_demarcacao, color: '#16a34a' };
      const info = el('div');
      info.append(
        el('strong', `${t.nome} · ${st.label}${t.declaracao_comunitaria ? ' · Declaração comunitária' : ''}`),
        el('small', `Povo ${t.povo} · ${(t.coordenadas || []).length} vértices`, 'gf-meta')
      );
      const acts = el('div', undefined, 'gf-inline-tools');
      acts.append(
        btn('Editar no mapa', () => { terraEditing = t; render(); }, 'preview-secondary cx-mini-btn'),
        btn('Excluir', async () => {
          if (!confirm(`Remover "${t.nome}" do mapa?`)) return;
          try { const r = await apiPost({ action: 'guardiao_admin_terra_delete', id: t.id }); if (r?.guardiao) data = r.guardiao; toast('Território removido.'); render(); } catch (err) { toast(err.message, true); }
        }, 'mk-btn-danger cx-mini-btn')
      );
      card.append(info, acts);
      list.append(card);
    });
    host.append(list);
  }

  if (adminSub === 'povos' && isGeneral) {
    if (povoEditing) {
      const init = povoEditing === 'new' ? null : povoEditing;
      const form = el('form', undefined, 'pf-card gf-form-col');
      form.append(el('h3', init ? `Editando povo: ${init.nome}` : 'Cadastrar povo indígena'));
      const r2 = el('div', undefined, 'gf-row-2');
      const iNome = Object.assign(el('input'), { required: true, maxLength: 120, value: init?.nome || '', placeholder: 'Ex.: Yanomami' });
      const iPop = Object.assign(el('input'), { type: 'number', min: 0, value: String(init?.populacao || 0) });
      const fld = (lbl, node) => { const l = el('label', lbl, 'gf-field'); l.append(node); return l; };
      r2.append(fld('Nome do povo *', iNome), fld('População estimada', iPop));
      const iReg = Object.assign(el('input'), { required: true, maxLength: 160, value: init?.regiao || '', placeholder: 'Ex.: Amazonas / Roraima' });
      const tObs = Object.assign(el('textarea'), { rows: 2, maxLength: 1500, value: init?.observacoes || '' });
      const acts = el('div', undefined, 'gf-inline-tools');
      const sub = el('button', 'Salvar povo', 'opy-primary'); sub.type = 'submit';
      acts.append(sub, btn('Cancelar', () => { povoEditing = null; render(); }, 'preview-secondary'));
      form.append(r2, fld('Região *', iReg), fld('Observações', tObs), acts);
      form.onsubmit = async e => {
        e.preventDefault();
        sub.disabled = true;
        try {
          const r = await apiPost({ action: 'guardiao_admin_povo_save', id: init?.id || '', nome: iNome.value.trim(), populacao: Number(iPop.value) || 0, regiao: iReg.value.trim(), observacoes: tObs.value.trim() });
          if (r?.guardiao) data = r.guardiao;
          povoEditing = null;
          toast('Povo salvo!');
          render();
        } catch (err) { toast(err.message, true); sub.disabled = false; }
      };
      host.append(form);
    } else {
      const top = el('div', undefined, 'gf-layer-bar');
      top.append(btn('+ Novo povo indígena', () => { povoEditing = 'new'; render(); }, 'opy-primary'));
      host.append(top);
    }

    const list = el('div', undefined, 'gf-admin-list');
    (data.povos || []).forEach(p => {
      const card = el('article', undefined, 'pf-card gf-mini-item');
      const info = el('div');
      info.append(el('strong', p.nome), el('small', `${p.regiao} · ${Number(p.populacao || 0).toLocaleString('pt-BR')} pessoas`, 'gf-meta'));
      const acts = el('div', undefined, 'gf-inline-tools');
      acts.append(
        btn('Editar', () => { povoEditing = p; render(); }, 'preview-secondary cx-mini-btn'),
        btn('Excluir', async () => {
          if (!confirm(`Remover o povo "${p.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_admin_povo_delete', id: p.id }); if (r?.guardiao) data = r.guardiao; toast('Povo removido.'); render(); } catch (err) { toast(err.message, true); }
        }, 'mk-btn-danger cx-mini-btn')
      );
      card.append(info, acts);
      list.append(card);
    });
    host.append(list);
  }
}

/* ==================== RENDER PRINCIPAL ==================== */
function render() {
  if (!data) return;
  const s = data.stats || {};
  const queue = loadOfflineQueue();
  const shell = el('div', undefined, 'gf-shell');

  // Hero territorial soberano
  const hero = el('header', undefined, 'gf-hero');
  const heroCopy = el('div', undefined, 'gf-hero-copy');
  heroCopy.append(
    el('span', '🛡️ Guardião da Floresta · Tecnologia Territorial Própria do Etnias', 'gf-hero-badge'),
    el('h1', 'Onde o mapa do Estado não vê, o nosso mapa denuncia.'),
    el('p', 'Cartografia soberana construída dentro do Etnias — sem depender de plataformas externas. Monitore territórios, registre denúncias protegidas, colete pontos e trilhas GPS mesmo offline e proteja a floresta.')
  );
  const heroKpis = el('div', undefined, 'gf-hero-kpis');
  [
    [String(s.denunciasPublicas || 0), 'Denúncias no mapa'],
    [String(s.terrasTotal || 0), 'Terras indígenas'],
    [String((s.pontosTotal || 0) + (s.trilhasTotal || 0)), 'Pontos & Trilhas'],
    [String(s.vegetacaoTotal || 0), 'Árvores & Vegetação']
  ].forEach(([val, lbl]) => {
    const k = el('div', undefined, 'gf-kpi');
    k.append(el('strong', val), el('span', lbl));
    heroKpis.append(k);
  });
  hero.append(heroCopy, heroKpis);

  // UTAC 038 (G-08/R7): aviso de emergência visível na tela do Guardião.
  const emergencia = el('div', undefined, 'gf-emergencia');
  emergencia.setAttribute('role', 'note');
  emergencia.append(
    el('strong', 'Emergência: '),
    el('span', 'Bombeiros 193 · Prevfogo/IBAMA (queimadas e crimes ambientais). Em risco imediato, ligue 193. O Guardião complementa o registro oficial — não substitui os órgãos de emergência.')
  );

  // Barra de abas principais
  const nav = el('nav', undefined, 'gf-tabs');
  nav.setAttribute('aria-label', 'Navegação do Guardião da Floresta');
  const mainTabs = [
    ['mapa', 'Mapa vivo'],
    ['denunciar', 'Denunciar'],
    ['coleta', `Coleta de campo${queue.length ? ` (${queue.length})` : ''}`],
    ['vegetacao', 'Vegetação & Árvores']
  ];
  mainTabs.forEach(([id, lbl]) => {
    const b = btn(lbl, () => go(id), 'gf-tab' + (tab === id ? ' is-on' : ''));
    b.setAttribute('aria-current', tab === id ? 'page' : 'false');
    nav.append(b);
  });
  const gr = data.guardiaoRole;
  if (gr && (gr.isGeneralAdmin || (gr.isActive && (gr.role === 'lideranca' || gr.role === 'moderador')))) {
    const admA = el('a', 'Painel & Auditoria', 'gf-tab');
    admA.href = '/admin/#guardiao';
    admA.title = 'Abrir curadoria, lideranças e auditoria do Guardião';
    nav.append(admA);
  }

  // Banner offline se houver itens pendentes ou sem rede
  if (!navigator.onLine || queue.length > 0) {
    const off = el('div', undefined, 'gf-offline-bar');
    off.append(
      el('span', !navigator.onLine ? `📡 Sem internet — modo offline ativo (${queue.length} na fila)` : `📤 ${queue.length} registro(s) salvo(s) offline aguardando sincronização`),
      btn('Sincronizar agora', async () => {
        const r = await syncOfflineQueue();
        if (r.sent) toast(`${r.sent} enviado(s)!`);
        render();
      }, 'opy-primary cx-mini-btn')
    );
    shell.append(hero, emergencia, off, nav);
  } else {
    shell.append(hero, emergencia, nav);
  }

  const stage = el('div', undefined, 'gf-stage');
  if (tab === 'denunciar') renderDenunciarTab(stage);
  else if (tab === 'coleta') renderColetaTab(stage);
  else if (tab === 'vegetacao') renderVegetacaoTab(stage);
  else { tab = 'mapa'; renderMapaTab(stage); }

  shell.append(stage);
  root.replaceChildren(shell);
}

window.addEventListener('online', async () => {
  if (loadOfflineQueue().length) {
    const r = await syncOfflineQueue();
    if (r.sent) { toast(`Conexão restabelecida: ${r.sent} registro(s) sincronizado(s)!`); render(); }
  }
});
window.addEventListener('hashchange', () => {
  const next = location.hash.replace('#', '') || 'mapa';
  if (next !== tab) { tab = next; render(); }
});

root.replaceChildren(el('p', 'Carregando mapa territorial do Guardião da Floresta…', 'pf-empty'));

(function installGuardiaoCaptureProtection() {
  const shield = el('div', undefined, 'gf-privacy-shield');
  shield.setAttribute('aria-hidden', 'true');
  shield.append(
    el('strong', '🔒 Tela protegida · Guardião da Floresta'),
    el('span', 'Captura de tela, impressão e cópia estão bloqueadas para proteção territorial.')
  );
  document.body.append(shield);

  const wm = el('div', 'ETNIAS.SITE · GUARDIÃO DA FLORESTA · CONTEÚDO PROTEGIDO · ETNIAS.SITE · GUARDIÃO DA FLORESTA', 'gf-wm-overlay');
  wm.setAttribute('aria-hidden', 'true');
  document.body.append(wm);

  let shieldTimer = 0;
  const setShield = (on, autoMs = 0) => {
    clearTimeout(shieldTimer);
    document.body.classList.toggle('is-gf-privacy-shield', !!on);
    if (on && autoMs > 0) {
      shieldTimer = setTimeout(() => {
        if (!document.hidden && document.hasFocus()) {
          document.body.classList.remove('is-gf-privacy-shield');
        }
      }, autoMs);
    }
  };

  const isEditable = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

  root.addEventListener('contextmenu', e => { if (!isEditable(e.target)) e.preventDefault(); });
  root.addEventListener('dragstart', e => e.preventDefault());
  document.addEventListener('copy', e => {
    if (root.contains(e.target) && !isEditable(e.target)) {
      e.preventDefault();
      toast('Cópia desativada no Guardião da Floresta.', true);
    }
  });

  const blockCapture = e => {
    const k = String(e.key || '').toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    const isPrintScreen = k === 'printscreen' || e.code === 'PrintScreen';
    const isCaptureCombo =
      isPrintScreen ||
      (mod && (k === 'p' || k === 's' || k === 'u')) ||
      ((e.metaKey || e.ctrlKey) && e.shiftKey && ['s', '3', '4', '5'].includes(k));
    if (!isCaptureCombo) return;
    e.preventDefault();
    e.stopPropagation();
    setShield(true, 2400);
    if (isPrintScreen && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText('').catch(() => {});
    }
    toast('Captura de tela e impressão bloqueadas no Guardião da Floresta.', true);
  };
  window.addEventListener('keydown', blockCapture, true);
  window.addEventListener('keyup', blockCapture, true);
  window.addEventListener('beforeprint', () => setShield(true));
  window.addEventListener('afterprint', () => setShield(false));
  document.addEventListener('visibilitychange', () => setShield(document.hidden));
  window.addEventListener('blur', () => setShield(true));
  window.addEventListener('focus', () => { if (!document.hidden) setShield(false); });

  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
      navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new DOMException('Captura de tela bloqueada no Guardião da Floresta.', 'NotAllowedError'));
    }
  } catch {}
})();

reload();
})();
