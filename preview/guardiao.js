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
let mapApi = null;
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

// Câmera ao vivo para tirar foto na hora (PC e celular) com fallback nativo seguro (capture sem multiple).
async function openGuardiaoCamera(onPhoto) {
  const fallbackNative = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.setAttribute('capture', 'environment');
    inp.style.display = 'none';
    document.body.append(inp);
    inp.onchange = async () => {
      try {
        const added = await readImageFiles(inp.files, 1);
        if (added.length) onPhoto(added[0]);
      } finally {
        inp.remove();
      }
    };
    inp.click();
  };

  if (!navigator.mediaDevices?.getUserMedia) {
    fallbackNative();
    return;
  }

  let facing = 'environment';
  let stream = null;
  const startStream = async mode => {
    try { stream?.getTracks().forEach(t => t.stop()); } catch {}
    stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      return true;
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        return true;
      } catch {
        return false;
      }
    }
  };
  if (!(await startStream(facing))) {
    fallbackNative();
    return;
  }

  const old = document.getElementById('gf-cam-dialog');
  if (old) old.remove();
  const dlg = el('dialog', undefined, 'gf-cam-dialog');
  dlg.id = 'gf-cam-dialog';
  const box = el('div', undefined, 'gf-cam-box');
  const hd = el('div', undefined, 'gf-cam-head');
  hd.append(el('strong', '📷 Câmera do Guardião'));
  const flipBtn = el('button', '🔄 Virar câmera', 'gf-cam-flip');
  flipBtn.type = 'button';
  flipBtn.onclick = async () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    flipBtn.disabled = true;
    const ok = await startStream(facing);
    if (ok && stream) video.srcObject = stream;
    else toast('Apenas uma câmera disponível neste aparelho.');
    flipBtn.disabled = false;
  };
  const closeBtn = el('button', '✕', 'gf-cam-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Fechar câmera');

  const video = el('video', undefined, 'gf-cam-video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.srcObject = stream;

  const stopAll = () => {
    try { stream?.getTracks().forEach(t => t.stop()); } catch {}
    stream = null;
    if (dlg.open) dlg.close();
    dlg.remove();
  };
  closeBtn.onclick = stopAll;
  dlg.addEventListener('cancel', stopAll);

  const foot = el('div', undefined, 'gf-cam-foot');
  const snapBtn = el('button', '📸 Tirar Foto', 'gf-cam-snap');
  snapBtn.type = 'button';
  snapBtn.onclick = () => {
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const cv = document.createElement('canvas');
    const maxDim = 1400;
    const k = Math.min(1, maxDim / Math.max(w, h));
    cv.width = Math.max(1, Math.round(w * k));
    cv.height = Math.max(1, Math.round(h * k));
    cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
    const data = cv.toDataURL('image/jpeg', 0.85);
    stopAll();
    onPhoto({ name: `camera-${Date.now()}.jpg`, data });
  };
  const cancelBtn = el('button', 'Cancelar', 'gf-cam-cancel');
  cancelBtn.type = 'button';
  cancelBtn.onclick = stopAll;
  foot.append(cancelBtn, snapBtn);

  const hdRight = el('div', undefined, 'gf-cam-head-acts');
  hdRight.append(flipBtn, closeBtn);
  hd.append(hdRight);
  box.append(hd, video, foot);
  dlg.append(box);
  document.body.append(dlg);
  dlg.showModal();
}

let goPedido = 0; // UTAC 044: uma navegação mais recente anula a que ainda espera pela pintura do toque
function go(nextTab) {
  goPedido++;
  tab = nextTab;
  history.replaceState(null, '', '#' + tab);
  render();
}

// UTAC 038: paginação — carrega a página seguinte das listas (trilhas/pontos/vegetação/denúncias) e junta ao que já está na tela.
let loadingMore = false;
let loadingAllDenuncias = false;
function hasMorePages() {
  return Object.values(data?.paginacao || {}).some(p => p && p.hasMore);
}
async function loadAllDenuncias() {
  if (loadingAllDenuncias || !data) return;
  const mergeById = (cur, next) => {
    const seen = new Set((cur || []).map(x => x.id));
    return [...(cur || []), ...(next || []).filter(x => !seen.has(x.id))];
  };
  loadingAllDenuncias = true;
  try {
    let page = 1;
    let guard = 0;
    while (data?.paginacao?.denuncias?.hasMore && guard < 25) {
      guard++;
      const q = new URLSearchParams({ denunciasPagina: String(page), denunciasPorPagina: '100' });
      const r = await fetch('/api/community?view=guardiao&' + q.toString(), { credentials: 'same-origin', cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) break;
      data.denuncias = mergeById(data.denuncias, j.denuncias);
      if (j.paginacao?.denuncias) data.paginacao = { ...data.paginacao, denuncias: j.paginacao.denuncias };
      else break;
      if (j.stats) data.stats = j.stats;
      page = (j.paginacao.denuncias.pagina || page) + 1;
      if (tab === 'mapa') render();
    }
    if (tab === 'mapa') render();
  } catch {} finally {
    loadingAllDenuncias = false;
  }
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
    if (data?.paginacao?.denuncias?.hasMore) loadAllDenuncias();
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

  // Opções de filtro de ocorrências (exibidas na barra do mapa, usando os totais reais de todas as denúncias)
  const totalPublic = data.stats?.denunciasPublicas ?? (data.denuncias || []).length;
  const porTipo = data.stats?.denunciasPorTipo || null;
  const filterOptions = [{ value: '', label: `Todas as ocorrências (${totalPublic})` }];
  for (const [k, meta] of Object.entries(data.tipos || {})) {
    const cnt = porTipo ? (porTipo[k] || 0) : (data.denuncias || []).filter(d => d.tipo === k).length;
    filterOptions.push({ value: k, label: `${meta.emoji} ${meta.label} (${cnt})` });
  }
  const activeFilter = activeTipos.size === 1 ? [...activeTipos][0] : '';

  const layersRow = el('div', undefined, 'gf-layer-row');
  const actionsBar = el('div', undefined, 'gf-layer-actions');
  const fullBtn = btn('⛶ Tela inteira', () => mapApi?.toggleFullscreen?.(), 'preview-secondary gf-full-btn');
  actionsBar.append(
    btn('🔥 Denunciar incêndio', () => openQuickFire(), 'gf-fire-btn'),
    btn('+ Outra denúncia', () => go('denunciar'), 'preview-secondary'),
    fullBtn
  );
  layersRow.append(actionsBar);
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

  mapApi = null;
  if (window.OpyGeoMap) {
    mapApi = window.OpyGeoMap.create(mapCard, {
      mode: 'view',
      fullscreenTarget: grid,
      onFullscreenChange: on => { fullBtn.textContent = on ? '✕ Sair da tela inteira' : '⛶ Tela inteira'; },
      onSelectDenuncia: d => { selectedDenunciaId = d.id; if (!quickFireOpen) paintAside(); },
      filterOptions,
      activeFilter,
      onFilterChange: val => {
        activeTipos.clear();
        if (val) activeTipos.add(val);
        render();
      }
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
        if (d.audio) {
          const aud = el('audio', undefined, 'gf-den-audio-player');
          aud.controls = true; aud.preload = 'none'; aud.src = d.audio;
          card.append(aud);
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

  host.append(layersRow, grid);
}

/* ==================== ABA 2: REGISTRAR DENÚNCIA ==================== */
const GF_DEN_ICONS = {
  queimada: '<svg viewBox="0 0 48 48" fill="none"><path d="M24 42c-9 0-15-6.2-15-14.6 0-6.8 4.4-12.2 8.6-17.2 1.8-2.2 3.5-5.6 4.2-8.7 4.8 3.2 8.2 8.6 8.6 13.8 1.9-1.9 3.3-4.8 3.6-7.6 4.4 4 7 9.6 7 15.5C41 35 33.8 42 24 42z" fill="#e85838" stroke="#7d2215" stroke-width="2" stroke-linejoin="round"/><path d="M24 39c-4.5 0-7.5-3-7.5-7.2 0-3.6 2.5-6.7 5.5-9.2 1.5 2.4 2.5 3.7 3.8 5 1.4-1.3 2.4-2.7 2.8-4.3 2 2.3 3 5 3 7.9 0 4.5-3.2 7.8-7.6 7.8z" fill="#ffcf5c"/></svg>',
  invasao: '<svg viewBox="0 0 48 48" fill="none"><rect x="11" y="29" width="26" height="9" rx="4.5" fill="#c98e53" stroke="#5c3a1d" stroke-width="2"/><ellipse cx="14.5" cy="33.5" rx="3.5" ry="4.5" fill="#e5b884" stroke="#5c3a1d" stroke-width="1.8"/><path d="M16 14l14-6c2-.8 4.2.5 4.6 2.6l.6 3-15 6.4-4.2-6z" fill="#e56a38" stroke="#5c2512" stroke-width="2" stroke-linejoin="round"/><path d="M26 20l13-5.5c1.8-.8 3.8.2 4.3 2 .5 1.7-.4 3.5-2.1 4.2L28 26.2" fill="#d9dfe5" stroke="#3c464f" stroke-width="2" stroke-linecap="round"/><path d="M12 18l5-2 2.5 5.5-5 2c-1.5.6-3.2-.1-3.8-1.6l-.3-.8c-.6-1.4.1-2.5 1.6-3.1z" fill="#46525c"/></svg>',
  garimpo: '<svg viewBox="0 0 48 48" fill="none"><path d="M31 37l5-7 7 7H31z" fill="#8b7355" stroke="#473828" stroke-width="1.8" stroke-linejoin="round"/><rect x="8" y="32" width="22" height="6" rx="3" fill="#4b5563" stroke="#1f2937" stroke-width="1.8"/><rect x="10" y="21" width="16" height="11" rx="2.5" fill="#f0b429" stroke="#5c3d0b" stroke-width="1.8"/><rect x="13" y="23.5" width="7" height="5" rx="1" fill="#d8ecfa" stroke="#5c3d0b" stroke-width="1.4"/><path d="M26 24l7-9 7 4-3 6" stroke="#5c3d0b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 25l6 2-2 5-5-2 1-5z" fill="#7c8794" stroke="#1f2937" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  violencia: '<svg viewBox="0 0 48 48" fill="none"><path d="M24 8L42 39H6L24 8z" fill="#f3a63b" stroke="#78420c" stroke-width="2.2" stroke-linejoin="round"/><path d="M24 19v10M24 33.5h.01" stroke="#4a2705" stroke-width="3.2" stroke-linecap="round"/></svg>',
  desmatamento: '<svg viewBox="0 0 48 48" fill="none"><path d="M13 28V16l-6 10h12l-6-10z" fill="#4f9456" stroke="#1f4d34" stroke-width="1.8" stroke-linejoin="round"/><path d="M13 28v9" stroke="#6e4626" stroke-width="2.6" stroke-linecap="round"/><rect x="20" y="31" width="20" height="6" rx="3" fill="#b97a3d" stroke="#5c3a1d" stroke-width="1.8"/><rect x="23" y="26" width="16" height="5" rx="2.5" fill="#d29659" stroke="#5c3a1d" stroke-width="1.8"/><rect x="24" y="16" width="11" height="8" rx="2" fill="#e2a83b" stroke="#5c3d0b" stroke-width="1.6"/><circle cx="27" cy="24" r="2.2" fill="#374151"/><circle cx="33" cy="24" r="2.2" fill="#374151"/></svg>',
  outro: '<svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="16" fill="#9ca3af" stroke="#4b5563" stroke-width="2"/><path d="M19.5 19.2c0-2.6 2-4.4 4.7-4.4 2.5 0 4.4 1.6 4.4 4 0 1.8-1 2.9-2.5 3.8-1.4.8-2.1 1.5-2.1 3v.7" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><circle cx="24" cy="31.8" r="1.7" fill="#fff"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="11" rx="3" fill="#fff"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3.2M8.5 21.2h7" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  cam: '<svg viewBox="0 0 28 24" fill="none"><path d="M4 7.5h4.2l1.8-3h8l1.8 3H24a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2v-10a2 2 0 012-2z" fill="#fff"/><circle cx="14" cy="14" r="4.2" fill="#2c8a72"/></svg>',
  wave: '<svg viewBox="0 0 140 24" fill="none"><path d="M4 12v0M10 9v6M16 11v2M22 6v12M28 10v4M34 4v16M40 8v8M46 11v2M52 5v14M58 9v6M64 3v18M70 7v10M76 4v16M82 9v6M88 6v12M94 11v2M100 7v10M106 4v16M112 9v6M118 7v10M124 10v4M130 8v8M136 11v2" stroke="rgba(255,255,255,.72)" stroke-width="2.2" stroke-linecap="round"/></svg>'
};

function renderDenunciarTab(host) {
  let tipo = 'invasao';
  let otherMode = false;
  let coord = null;
  let images = [];
  let audioPayload = null;
  let audioPreviewUrl = '';
  let submitting = false;
  let recActive = false;
  let mediaRec = null;
  let recStream = null;
  let recChunks = [];
  let recSec = 0;
  let recTimer = 0;
  let speechRec = null;

  const form = el('form', undefined, 'gf-den-wrap');

  // Cabeçalho estilo urgente
  const head = el('div', undefined, 'gf-den-head');
  const backBtn = btn('← Voltar', () => go('mapa'), 'gf-den-back');
  const headTitle = el('div', undefined, 'gf-den-head-title');
  headTitle.append(
    el('strong', '🚨 DENUNCIAR PERIGO URGENTE'),
    el('span', 'GUARDIÃO DA FLORESTA · ETNIAS')
  );
  head.append(backBtn, headTitle);

  // Faixa amarela de segurança
  const note = el('div', undefined, 'gf-den-note');
  note.innerHTML = 'Sua <strong>denúncia é protegida e anônima</strong>. Sua localização exata fica oculta (~1 km) para segurança.';

  // 1. O QUE ESTÁ ACONTECENDO?
  const sec1 = el('section', undefined, 'gf-den-sec');
  const sec1Title = el('div', undefined, 'gf-den-sec-title');
  sec1Title.innerHTML = '<strong>1. O QUE ESTÁ ACONTECENDO?</strong> <span>(Escolha uma opção)</span>';
  const gridTipos = el('div', undefined, 'gf-den-grid');

  const OTHER_TYPES = ['poluicao_rio', 'contaminacao', 'demarcacao', 'fauna_flora', 'conflito_armado'];
  const otherWrap = el('div', undefined, 'gf-den-other-wrap');
  otherWrap.hidden = true;
  const otherSel = el('select', undefined, 'gf-den-select');
  otherSel.setAttribute('aria-label', 'Especificar outro problema');
  for (const k of OTHER_TYPES) {
    const meta = data.tipos?.[k];
    if (meta) otherSel.append(new Option(`${meta.emoji} ${meta.label}`, k));
  }
  otherSel.onchange = () => { tipo = otherSel.value; pickerApi?.setPickTipo(tipo); };
  otherWrap.append(otherSel);

  const CARDS = [
    ['queimada', 'Fogo / Incêndio', 'rose', 'queimada'],
    ['invasao', 'Invasão / Corte de árvores', 'mint', 'invasao'],
    ['garimpo', 'Garimpo ilegal', 'gold', 'garimpo'],
    ['violencia', 'Ameaça / Invasor armado', 'peach', 'violencia'],
    ['desmatamento', 'Desmatamento', 'earth', 'desmatamento'],
    ['outro', 'Outro problema', 'gray', 'outro']
  ];
  const cardButtons = [];
  const paintTipoCards = () => {
    cardButtons.forEach(({ key, node }) => {
      const on = key === 'outro' ? otherMode : (!otherMode && tipo === key);
      node.classList.toggle('is-on', on);
      node.setAttribute('aria-pressed', String(on));
    });
    otherWrap.hidden = !otherMode;
  };
  CARDS.forEach(([key, label, tone, iconKey]) => {
    const b = el('button', undefined, `gf-den-card is-${tone}`);
    b.type = 'button';
    const check = el('span', '✓', 'gf-den-check');
    check.setAttribute('aria-hidden', 'true');
    b.append(check, gfSvg(GF_DEN_ICONS[iconKey], 'gf-den-card-ic'), el('span', label, 'gf-den-card-lbl'));
    b.onclick = () => {
      if (key === 'outro') {
        otherMode = true;
        tipo = otherSel.value || 'poluicao_rio';
      } else {
        otherMode = false;
        tipo = key;
      }
      pickerApi?.setPickTipo(tipo);
      paintTipoCards();
    };
    cardButtons.push({ key, node: b });
    gridTipos.append(b);
  });
  paintTipoCards();
  sec1.append(sec1Title, gridTipos, otherWrap);

  // 2. ENVIAR ÁUDIO OU FOTOS
  const sec2 = el('section', undefined, 'gf-den-sec');
  const sec2Title = el('div', undefined, 'gf-den-sec-title');
  sec2Title.innerHTML = '<strong>2. ENVIAR ÁUDIO OU FOTOS</strong> <span>(Fale ou mostre o que aconteceu)</span>';
  const mediaRow = el('div', undefined, 'gf-den-media-row');

  // Botão Gravar Áudio (transcrição por voz direto na mensagem)
  const audioBtn = el('button', undefined, 'gf-den-audio-btn');
  audioBtn.type = 'button';
  const audioHead = el('span', undefined, 'gf-den-audio-head');
  audioHead.append(gfSvg(GF_DEN_ICONS.mic, 'gf-den-mic-ic'));
  const audioTxt = el('span', undefined, 'gf-den-audio-txt');
  audioTxt.append(el('strong', 'GRAVAR ÁUDIO'), el('small', '(Fale o que houve)'));
  audioHead.append(audioTxt);
  const audioSub = el('span', 'Toque para falar', 'gf-den-audio-foot');
  audioBtn.append(audioHead, gfSvg(GF_DEN_ICONS.wave, 'gf-den-wave'), audioSub);

  // Botões separados e alinhados: Galeria / Arquivos + Câmera na hora
  const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const photoBtn = el('button', undefined, 'gf-den-photo-btn');
  photoBtn.type = 'button';
  const photoSub = el('span', 'Fotos do celular', 'gf-den-photo-foot');
  photoBtn.append(
    el('span', '🖼️', 'gf-den-em-ic'),
    el('strong', 'GALERIA / ARQUIVOS'),
    photoSub
  );
  photoBtn.onclick = () => fInp.click();

  const camBtnDen = el('button', undefined, 'gf-den-photo-btn is-cam');
  camBtnDen.type = 'button';
  const camSubDen = el('span', 'Tirar foto agora', 'gf-den-photo-foot');
  camBtnDen.append(
    gfSvg(GF_DEN_ICONS.cam, 'gf-den-cam-ic'),
    el('strong', 'CÂMERA'),
    camSubDen
  );
  camBtnDen.onclick = () => openGuardiaoCamera(imObj => {
    images = [...images, imObj].slice(0, 5);
    paintPreviews();
    toast('Foto capturada!');
  });

  const fPrev = el('div', undefined, 'gf-thumbs gf-den-thumbs');
  const paintPreviews = () => {
    fPrev.replaceChildren();
    photoSub.textContent = images.length ? `${images.length}/5 foto(s)` : 'Fotos do celular';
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

  // Mensagem + Aldeia/Povo + opções extras (data / cosmovisão)
  const msgWrap = el('div', undefined, 'gf-den-msg-wrap');
  const tDesc = Object.assign(el('textarea'), { rows: 2, maxLength: 5000, className: 'gf-den-msg', placeholder: '✏️ Escrever mensagem (Opcional)' });
  tDesc.setAttribute('aria-label', 'Escrever mensagem sobre a ocorrência');
  const iCom = Object.assign(el('input'), { maxLength: 120, className: 'gf-den-com', placeholder: 'Se quiser, escreva o nome do povo ou aldeia' });
  iCom.setAttribute('aria-label', 'Nome do povo ou aldeia');

  const extraDet = el('details', undefined, 'gf-den-extra');
  extraDet.append(el('summary', 'Mais detalhes (data da ocorrência e cosmovisão)'));
  const extraBody = el('div', undefined, 'gf-den-extra-body');
  const lData = el('label', 'Data da ocorrência', 'gf-field');
  const iData = Object.assign(el('input'), { type: 'date', required: true, value: new Date().toISOString().slice(0, 10), max: new Date().toISOString().slice(0, 10) });
  lData.append(iData);
  const lCosmo = el('label', 'Cosmovisão (opcional)', 'gf-field');
  const tCosmo = Object.assign(el('textarea'), { rows: 2, maxLength: 2000, placeholder: 'O que mudou no território espiritualmente ou naturalmente?' });
  lCosmo.append(tCosmo);
  extraBody.append(lData, lCosmo);
  extraDet.append(extraBody);
  msgWrap.append(tDesc, iCom, extraDet);

  // Preview do áudio gravado
  const audioPrev = el('div', undefined, 'gf-den-audio-prev');
  audioPrev.hidden = true;
  const paintAudioPrev = () => {
    audioPrev.replaceChildren();
    if (!audioPayload || !audioPreviewUrl) {
      audioPrev.hidden = true;
      if (!recActive) audioSub.textContent = 'Toque para falar';
      return;
    }
    audioPrev.hidden = false;
    audioSub.textContent = '✓ Áudio gravado (toque p/ regravar)';
    const player = el('audio', undefined, 'gf-den-audio-player');
    player.controls = true;
    player.src = audioPreviewUrl;
    const rm = btn('✕', () => {
      if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
      audioPayload = null;
      audioPreviewUrl = '';
      paintAudioPrev();
    }, 'gf-thumb-rm');
    rm.setAttribute('aria-label', 'Remover áudio gravado');
    rm.title = 'Remover áudio gravado';
    audioPrev.append(player, rm);
  };

  // Gravação real de áudio (funciona offline via MediaRecorder + transcrição opcional quando online)
  const stopAudioRec = () => {
    clearInterval(recTimer); recTimer = 0;
    recActive = false;
    audioBtn.classList.remove('is-recording');
    if (speechRec) { try { speechRec.stop(); } catch {} speechRec = null; }
    if (mediaRec && mediaRec.state !== 'inactive') { try { mediaRec.stop(); } catch {} }
    if (recStream) { recStream.getTracks().forEach(t => t.stop()); recStream = null; }
  };

  audioBtn.onclick = async () => {
    if (recActive) { stopAudioRec(); return; }
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
        mediaRec = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
        recChunks = [];
        recSec = 0;
        recActive = true;
        audioBtn.classList.add('is-recording');
        audioSub.textContent = 'Gravando 0:00 · Toque para parar';
        recTimer = setInterval(() => {
          recSec++;
          const mm = Math.floor(recSec / 60), ss = String(recSec % 60).padStart(2, '0');
          audioSub.textContent = `Gravando ${mm}:${ss} · Toque para parar`;
          if (recSec >= 60) stopAudioRec();
        }, 1000);
        mediaRec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data); };
        mediaRec.onstop = () => {
          const finalType = (mediaRec?.mimeType || mime || 'audio/webm').split(';')[0];
          const blob = new Blob(recChunks, { type: finalType });
          if (blob.size < 200) { paintAudioPrev(); return; }
          if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
          audioPreviewUrl = URL.createObjectURL(blob);
          const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm';
          const reader = new FileReader();
          reader.onload = () => {
            audioPayload = { name: `denuncia-audio.${ext}`, type: finalType, data: String(reader.result || '') };
            paintAudioPrev();
            toast('Áudio gravado e anexado à denúncia!');
          };
          reader.readAsDataURL(blob);
        };
        mediaRec.start(250);
        // Transcrição opcional em paralelo quando online
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SR && navigator.onLine) {
          try {
            speechRec = new SR();
            speechRec.lang = 'pt-BR';
            speechRec.continuous = true;
            speechRec.interimResults = false;
            speechRec.onresult = ev => {
              const spoken = Array.from(ev.results || []).slice(ev.resultIndex).map(r => r[0]?.transcript || '').join(' ').trim();
              if (spoken) tDesc.value = tDesc.value.trim() ? `${tDesc.value.trim()} ${spoken}` : spoken;
            };
            speechRec.onerror = () => {};
            speechRec.start();
          } catch {}
        }
        return;
      } catch (err) {
        stopAudioRec();
        toast('Microfone indisponível ou bloqueado. Permita o acesso ou digite sua mensagem.', true);
        tDesc.focus();
        return;
      }
    }
    toast('Gravação de áudio não suportada neste navegador — digite sua mensagem abaixo.');
    tDesc.focus();
  };

  mediaRow.append(camBtnDen, photoBtn, audioBtn, fInp);
  sec2.append(sec2Title, mediaRow, audioPrev, fPrev, msgWrap);

  // 3. ONDE VOCÊ ESTÁ? (Localização + Mapa)
  const sec3 = el('section', undefined, 'gf-den-sec');
  const sec3Title = el('div', undefined, 'gf-den-sec-title');
  sec3Title.innerHTML = '<strong>3. ONDE VOCÊ ESTÁ?</strong> <span>(Localização)</span>';

  const gpsCard = el('button', undefined, 'gf-den-gps-btn');
  gpsCard.type = 'button';
  const gpsCopy = el('span', undefined, 'gf-den-gps-copy');
  const gpsStatus = el('small', 'Toque para capturar pelo GPS ou marque no mapa abaixo');
  gpsCopy.append(el('strong', '📍 PEGAR MINHA LOCALIZAÇÃO (GPS)'), gpsStatus);
  const gpsDot = el('span', undefined, 'gf-den-gps-dot');
  gpsCard.append(gpsCopy, gpsDot);

  const mapCard = el('div', undefined, 'gf-den-map-card');
  const mapBox = el('div', undefined, 'gf-picker-stage gf-den-picker');
  const mapFoot = el('div', 'Território Protegido - Coordenadas salvas em segurança (~1 km)', 'gf-den-map-foot');
  let pickerApi = null;
  if (window.OpyGeoMap) {
    pickerApi = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      pickTipo: tipo,
      onPick: ll => {
        coord = ll;
        gpsCard.classList.add('is-ready');
        gpsStatus.textContent = `✓ Localização marcada (${roundSafe(ll.lat).toFixed(2)}°, ${roundSafe(ll.lng).toFixed(2)}°)`;
      }
    });
    pickerApi.setData({ terras: data.terras || [] });
  }
  mapCard.append(mapBox, mapFoot);

  gpsCard.onclick = () => {
    if (!navigator.geolocation) { toast('GPS indisponível neste aparelho. Marque no mapa abaixo.', true); return; }
    gpsStatus.textContent = 'Capturando localização GPS…';
    navigator.geolocation.getCurrentPosition(
      pos => {
        coord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        pickerApi?.setPicked(coord.lat, coord.lng, tipo);
        pickerApi?.flyTo(coord.lat, coord.lng, 0.16);
        gpsCard.classList.add('is-ready');
        gpsStatus.textContent = `✓ Localização GPS capturada (${roundSafe(coord.lat).toFixed(2)}°, ${roundSafe(coord.lng).toFixed(2)}°)`;
      },
      err => {
        gpsStatus.textContent = 'Não foi possível capturar — toque no mapa abaixo';
        toast('GPS: ' + err.message, true);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  sec3.append(sec3Title, gpsCard, mapCard);

  // Anonimato + Enviar + Emergência 193
  const anonWrap = el('label', undefined, 'gf-den-anon');
  const anonText = el('span', undefined, 'gf-den-anon-txt');
  anonText.innerHTML = '🔒 <strong>Denúncia anônima</strong> <span>(Sua identidade protegida)</span>';
  const anonChk = Object.assign(el('input'), { type: 'checkbox', checked: true, className: 'gf-den-chk' });
  anonWrap.append(anonText, anonChk);

  const lAutor = el('label', 'Seu nome (visível se não for anônimo)', 'gf-field');
  const iAutor = Object.assign(el('input'), { maxLength: 120, value: data.me?.name || '' });
  lAutor.append(iAutor);
  lAutor.hidden = true;
  anonChk.onchange = () => { lAutor.hidden = anonChk.checked; };

  const subBtn = el('button', '⚠ ENVIAR DENÚNCIA AGORA', 'gf-den-submit');
  subBtn.type = 'submit';

  const dial193 = el('a', 'Discar Emergência: 193 Bombeiros', 'gf-den-dial');
  dial193.href = 'tel:193';

  form.append(head, note, sec1, sec2, sec3, anonWrap, lAutor, subBtn, dial193);

  form.onsubmit = async e => {
    e.preventDefault();
    if (submitting) return;
    if (!coord) { toast('Pegue sua localização pelo GPS ou marque o ponto no mapa.', true); return; }
    if (!anonChk.checked && iAutor.value.trim().length < 2) { toast('Informe seu nome ou marque como anônimo.', true); return; }

    const tipoLabel = data.tipos?.[tipo]?.label || tipo;
    const rawDesc = tDesc.value.trim();
    const finalDesc = rawDesc.length >= 10
      ? rawDesc
      : `Alerta urgente: ${tipoLabel}${iCom.value.trim() ? ` em ${iCom.value.trim()}` : ''}${rawDesc ? ` — ${rawDesc}` : ' (registrado via Guardião da Floresta)'}.`;

    const payload = {
      action: 'guardiao_denuncia_create',
      tipo,
      descricao: finalDesc,
      cosmovisao: tCosmo.value.trim(),
      comunidade: iCom.value.trim(),
      data_ocorrencia: iData.value,
      latitude: coord.lat,
      longitude: coord.lng,
      anonimo: anonChk.checked,
      autor_nome: anonChk.checked ? '' : iAutor.value.trim(),
      images,
      ...(audioPayload ? { audio: audioPayload } : {})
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
    subBtn.textContent = 'Enviando denúncia…';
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
      subBtn.textContent = '⚠ ENVIAR DENÚNCIA AGORA';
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

const GF_COL_ICONS = {
  nascente: '<svg viewBox="0 0 48 48" fill="none"><path d="M24 8C24 8 12 22.5 12 30a12 12 0 0024 0C36 22.5 24 8 24 8z" fill="#70b7eb" stroke="#1e5c8a" stroke-width="2.2" stroke-linejoin="round"/><path d="M18 30.5a6 6 0 005.5 6" stroke="#dff2ff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  aldeia: '<svg viewBox="0 0 48 48" fill="none"><path d="M9 28C11 16 17 11 24 11s13 5 15 17H9z" fill="#c99559" stroke="#5c3a1d" stroke-width="2" stroke-linejoin="round"/><path d="M24 11V7M19 13l-2-3M29 13l2-3" stroke="#5c3a1d" stroke-width="1.8" stroke-linecap="round"/><rect x="11" y="28" width="26" height="11" rx="1.5" fill="#dfb37d" stroke="#5c3a1d" stroke-width="2"/><path d="M20 39v-7.5a4 4 0 018 0V39h-8z" fill="#4f331c"/></svg>',
  roca: '<svg viewBox="0 0 48 48" fill="none"><ellipse cx="24" cy="36" rx="14" ry="4" fill="#9c6c42" opacity=".45"/><path d="M24 35V18" stroke="#2f6f41" stroke-width="2.4" stroke-linecap="round"/><path d="M24 25c-7 0-12-4.5-12-11 6.5 0 12 4.5 12 11z" fill="#6fb96c" stroke="#235432" stroke-width="1.8" stroke-linejoin="round"/><path d="M24 22c6.5 0 11.5-4 11.5-10-6 0-11.5 4-11.5 10z" fill="#8bd07e" stroke="#235432" stroke-width="1.8" stroke-linejoin="round"/><ellipse cx="19" cy="34" rx="5" ry="3.5" fill="#9e6238" stroke="#4f2d14" stroke-width="1.6"/><ellipse cx="29" cy="34" rx="5.5" ry="3.8" fill="#c8925a" stroke="#4f2d14" stroke-width="1.6"/></svg>',
  sitio_sagrado: '<svg viewBox="0 0 48 48" fill="none"><path d="M12 38l3-20 9-8 9 8 3 20H12z" fill="#b7aa9a" stroke="#4a4035" stroke-width="2" stroke-linejoin="round"/><path d="M24 17l7 7-7 7-7-7 7-7z" fill="none" stroke="#6a3a22" stroke-width="2"/><path d="M24 21l3 3-3 3-3-3 3-3z" fill="#8b4d2b"/></svg>',
  recurso_natural: '<svg viewBox="0 0 48 48" fill="none"><ellipse cx="24" cy="40" rx="13" ry="3" fill="#235432" opacity=".25"/><rect x="21" y="27" width="6" height="13" rx="1.5" fill="#7c4e2a" stroke="#3f2511" stroke-width="1.8"/><circle cx="17" cy="22" r="8" fill="#68b662" stroke="#235432" stroke-width="1.8"/><circle cx="31" cy="22" r="8" fill="#54a152" stroke="#235432" stroke-width="1.8"/><circle cx="24" cy="15" r="9.5" fill="#7dcc70" stroke="#235432" stroke-width="1.8"/></svg>',
  marco_territorial: '<svg viewBox="0 0 48 48" fill="none"><path d="M14 35c5-1.5 11-5 15-10" stroke="#8b5a2b" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/><ellipse cx="15" cy="34" rx="3.2" ry="4.5" transform="rotate(-18 15 34)" fill="#7a4c24"/><circle cx="12" cy="27.5" r="1.2" fill="#7a4c24"/><circle cx="15" cy="26.5" r="1.2" fill="#7a4c24"/><circle cx="18" cy="27.5" r="1.2" fill="#7a4c24"/><ellipse cx="30" cy="23" rx="3.2" ry="4.5" transform="rotate(14 30 23)" fill="#7a4c24"/><circle cx="27.5" cy="16.5" r="1.2" fill="#7a4c24"/><circle cx="30.5" cy="15.5" r="1.2" fill="#7a4c24"/><circle cx="33.5" cy="16.5" r="1.2" fill="#7a4c24"/></svg>',
  camBrown: '<svg viewBox="0 0 28 24" fill="none"><path d="M4 7.5h4.2l1.8-3h8l1.8 3H24a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2v-10a2 2 0 012-2z" fill="#7c5634"/><circle cx="14" cy="14" r="4" fill="#fff9f0"/></svg>',
  micBrown: '<svg viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="11" rx="3" fill="#7c5634"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3.2M8.5 21.2h7" stroke="#7c5634" stroke-width="2" stroke-linecap="round"/></svg>'
};

function renderColetaTab(host) {
  const queue = loadOfflineQueue();
  const shell = el('div', undefined, 'gf-col-wrap');

  // Cabeçalho COLETA DE CAMPO · ETNIAS
  const head = el('div', undefined, 'gf-col-head');
  head.append(
    btn('← Voltar', () => go('mapa'), 'gf-col-back'),
    el('strong', 'COLETA DE CAMPO · ETNIAS', 'gf-col-title')
  );

  // Pílula MODO OFFLINE ATIVO
  const offPill = el('div', undefined, 'gf-col-offpill');
  offPill.innerHTML = '📡 <strong>MODO OFFLINE ATIVO</strong> · Salva mesmo sem internet';

  // Sub-abas em pílulas (Marcar Ponto · Gravar Trilha · Fila Offline)
  const subBar = el('nav', undefined, 'gf-col-tabs');
  subBar.setAttribute('aria-label', 'Modos de coleta de campo');
  [
    ['ponto', '📍 Marcar Ponto', 0],
    ['trilha', '👣 Gravar Trilha (GPS)', 0],
    ['fila', `📦 Fila Offline (${queue.length})`, queue.length]
  ].forEach(([id, lbl, badge]) => {
    const b = el('button', undefined, 'gf-col-tab' + (coletaSub === id ? ' is-on' : ''));
    b.type = 'button';
    b.textContent = lbl;
    if (id === 'fila') {
      const bd = el('span', String(badge), 'gf-col-badge');
      b.append(bd);
    }
    b.onclick = () => { coletaSub = id; render(); };
    subBar.append(b);
  });

  const body = el('div', undefined, 'gf-col-body');
  shell.append(head, offPill, subBar, body);
  host.append(shell);

  if (coletaSub === 'ponto') renderColetaPonto(body);
  else if (coletaSub === 'trilha') renderColetaTrilha(body);
  else renderColetaFila(body);
}

function renderColetaPonto(host) {
  let fix = null;
  let categoria = 'nascente';
  let imgs = [];
  let audioPayload = null;
  let audioPreviewUrl = '';
  let recActive = false;
  let mediaRec = null;
  let recStream = null;
  let recChunks = [];
  let recSec = 0;
  let recTimer = 0;

  const form = el('form', undefined, 'gf-col-form');

  // 1. REGISTRAR PONTO DE INTERESSE + CAPTURAR GPS DO LOCAL
  const secGps = el('section', undefined, 'gf-col-sec');
  secGps.append(el('div', 'REGISTRAR PONTO DE INTERESSE', 'gf-col-sec-lbl'));
  const gpsCard = el('div', undefined, 'gf-col-gps-card');
  const gpsBtn = el('button', '📍 CAPTURAR GPS DO LOCAL', 'gf-col-gps-btn');
  gpsBtn.type = 'button';
  const gpsStatusRow = el('div', undefined, 'gf-col-gps-status');
  const gpsStatusTxt = el('span', 'Toque acima para capturar GPS ou toque direto no mapa abaixo');
  const gpsRadar = el('span', undefined, 'gf-col-radar');
  gpsStatusRow.append(gpsStatusTxt, gpsRadar);
  gpsCard.append(gpsBtn, gpsStatusRow);

  // Mapa interativo sempre visível para marcar o ponto com 1 toque (igual Denunciar / Trilha)
  const mapCard = el('div', undefined, 'gf-den-map-card');
  const mapBox = el('div', undefined, 'gf-picker-stage gf-den-picker');
  const mapFoot = el('div', 'Toque no mapa para marcar o local exato do ponto (ou use o botão GPS acima)', 'gf-den-map-foot');
  let pMap = null;
  if (window.OpyGeoMap) {
    pMap = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      pickTipo: 'fauna_flora',
      onPick: ll => {
        fix = { lat: ll.lat, lng: ll.lng, acc: null, alt: null };
        gpsCard.classList.add('is-ready');
        gpsStatusTxt.textContent = `✓ Marcado no mapa (${ll.lat.toFixed(4)}°, ${ll.lng.toFixed(4)}°)`;
      }
    });
    pMap.setData({ terras: data.terras || [], pontos: data.pontos || [] });
  }
  mapCard.append(mapBox, mapFoot);
  secGps.append(gpsCard, mapCard);

  // 2. O QUE VOCÊ ESTÁ MARCANDO? (Grade com categorias ampliadas)
  const secCat = el('section', undefined, 'gf-col-sec');
  secCat.append(el('div', 'O QUE VOCÊ ESTÁ MARCANDO?', 'gf-col-sec-lbl'));
  const catGrid = el('div', undefined, 'gf-col-grid');
  const CAT_CARDS = [
    ['nascente', 'Nascente / Água', 'nascente'],
    ['aldeia', 'Aldeia / Comunidade', 'aldeia'],
    ['roca', 'Roça / Alimento', 'roca'],
    ['sitio_sagrado', 'Lugar Sagrado', 'sitio_sagrado'],
    ['recurso_natural', 'Árvores / Plantas', 'recurso_natural'],
    ['marco_territorial', 'Trilha / Caminhada', 'marco_territorial'],
    ['mata', 'Mata / Floresta', 'emoji:🌲'],
    ['rio_igarape', 'Rio / Igarapé', 'emoji:🏞️'],
    ['caca_pesca', 'Caça / Pesca', 'emoji:🐟'],
    ['cemiterio', 'Cemitério / Memória', 'emoji:🪨'],
    ['infraestrutura', 'Escola / Posto / Apoio', 'emoji:🏫'],
    ['outro', 'Outro Local', 'emoji:📍']
  ];
  const catNodes = [];
  const paintCats = () => {
    catNodes.forEach(({ key, node }) => {
      const on = categoria === key;
      node.classList.toggle('is-on', on);
      node.setAttribute('aria-pressed', String(on));
    });
  };
  CAT_CARDS.forEach(([key, label, iconKey]) => {
    const b = el('button', undefined, 'gf-col-cat');
    b.type = 'button';
    const chk = el('span', '✓', 'gf-den-check');
    chk.setAttribute('aria-hidden', 'true');
    const ic = iconKey.startsWith('emoji:')
      ? el('span', iconKey.slice(6), 'gf-col-cat-em')
      : gfSvg(GF_COL_ICONS[iconKey], 'gf-col-cat-ic');
    b.append(chk, ic, el('span', label, 'gf-col-cat-lbl'));
    b.onclick = () => { categoria = key; paintCats(); };
    catNodes.push({ key, node: b });
    catGrid.append(b);
  });
  paintCats();
  secCat.append(catGrid);

  // 3. NOME E REGISTRO
  const secNome = el('section', undefined, 'gf-col-sec');
  secNome.append(el('div', 'NOME E REGISTRO', 'gf-col-sec-lbl'));
  const nomeHint = el('label', 'Dê um nome para o ponto', 'gf-col-sublbl');
  const nomeRow = el('div', undefined, 'gf-col-input-wrap');
  const iNome = Object.assign(el('input'), { required: true, maxLength: 200, className: 'gf-col-input', placeholder: 'Ex: Nascente do Igarapé do Cacau' });
  const micNomeBtn = el('button', '🎙️', 'gf-col-input-mic');
  micNomeBtn.type = 'button';
  micNomeBtn.title = 'Ditar nome do ponto';
  micNomeBtn.setAttribute('aria-label', 'Ditar nome do ponto');
  micNomeBtn.onclick = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { iNome.focus(); toast('Ditado não suportado neste navegador.'); return; }
    try {
      const sr = new SR();
      sr.lang = 'pt-BR';
      sr.onresult = ev => { const t = ev.results?.[0]?.[0]?.transcript?.trim(); if (t) iNome.value = t; };
      sr.start();
    } catch { iNome.focus(); }
  };
  nomeRow.append(iNome, micNomeBtn);

  // Botões separados e alinhados: CÂMERA + GALERIA / ARQUIVOS + GRAVAR ÁUDIO
  const mediaGrid = el('div', undefined, 'gf-col-media-grid');
  const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const camColBtn = el('button', undefined, 'gf-col-media-btn is-cam');
  camColBtn.type = 'button';
  camColBtn.append(gfSvg(GF_COL_ICONS.camBrown, 'gf-col-media-ic'), el('strong', 'CÂMERA'), el('small', 'Tirar foto agora'));
  camColBtn.onclick = () => openGuardiaoCamera(imObj => {
    imgs = [...imgs, imObj].slice(0, 5);
    paintImgs();
    toast('Foto capturada!');
  });

  const photoBtn = el('button', undefined, 'gf-col-media-btn');
  photoBtn.type = 'button';
  const photoSub = el('small', 'Fotos do celular');
  photoBtn.append(el('span', '🖼️', 'gf-col-em-ic'), el('strong', 'GALERIA / ARQUIVOS'), photoSub);
  photoBtn.onclick = () => fInp.click();

  const audioBtn = el('button', undefined, 'gf-col-media-btn');
  audioBtn.type = 'button';
  const audioSub = el('small', '(Opcional)');
  audioBtn.append(gfSvg(GF_COL_ICONS.micBrown, 'gf-col-media-ic'), el('strong', 'GRAVAR ÁUDIO'), audioSub);

  const fPrev = el('div', undefined, 'gf-thumbs gf-den-thumbs');
  const paintImgs = () => {
    fPrev.replaceChildren();
    photoSub.textContent = imgs.length ? `${imgs.length}/5 foto(s)` : 'Fotos do celular';
    imgs.forEach((x, idx) => {
      const box = el('div', undefined, 'gf-thumb-edit');
      const im = el('img'); im.src = x.data; im.alt = x.name;
      const rm = btn('✕', () => { imgs.splice(idx, 1); paintImgs(); }, 'gf-thumb-rm');
      rm.setAttribute('aria-label', 'Remover foto');
      box.append(im, rm);
      fPrev.append(box);
    });
  };
  fInp.onchange = async () => {
    const added = await readImageFiles(fInp.files, 5 - imgs.length);
    imgs = [...imgs, ...added].slice(0, 5);
    fInp.value = '';
    paintImgs();
  };

  const audioPrev = el('div', undefined, 'gf-den-audio-prev');
  audioPrev.hidden = true;
  const paintAudio = () => {
    audioPrev.replaceChildren();
    if (!audioPayload || !audioPreviewUrl) {
      audioPrev.hidden = true;
      if (!recActive) audioSub.textContent = '(Opcional)';
      return;
    }
    audioPrev.hidden = false;
    audioSub.textContent = '✓ Áudio gravado';
    const pl = el('audio', undefined, 'gf-den-audio-player');
    pl.controls = true; pl.src = audioPreviewUrl;
    const rm = btn('✕', () => {
      if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
      audioPayload = null; audioPreviewUrl = ''; paintAudio();
    }, 'gf-thumb-rm');
    rm.setAttribute('aria-label', 'Remover áudio');
    audioPrev.append(pl, rm);
  };
  const stopRec = () => {
    clearInterval(recTimer); recTimer = 0; recActive = false;
    audioBtn.classList.remove('is-recording');
    if (mediaRec && mediaRec.state !== 'inactive') { try { mediaRec.stop(); } catch {} }
    if (recStream) { recStream.getTracks().forEach(t => t.stop()); recStream = null; }
  };
  audioBtn.onclick = async () => {
    if (recActive) { stopRec(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('Gravação de áudio não suportada neste navegador.'); return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
      mediaRec = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
      recChunks = []; recSec = 0; recActive = true;
      audioBtn.classList.add('is-recording');
      audioSub.textContent = 'Gravando 0:00 · Parar';
      recTimer = setInterval(() => {
        recSec++;
        audioSub.textContent = `Gravando ${Math.floor(recSec / 60)}:${String(recSec % 60).padStart(2, '0')} · Parar`;
        if (recSec >= 60) stopRec();
      }, 1000);
      mediaRec.ondataavailable = ev => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data); };
      mediaRec.onstop = () => {
        const finalType = (mediaRec?.mimeType || mime || 'audio/webm').split(';')[0];
        const blob = new Blob(recChunks, { type: finalType });
        if (blob.size < 200) { paintAudio(); return; }
        if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
        audioPreviewUrl = URL.createObjectURL(blob);
        const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm';
        const reader = new FileReader();
        reader.onload = () => {
          audioPayload = { name: `ponto-audio.${ext}`, type: finalType, data: String(reader.result || '') };
          paintAudio();
          toast('Áudio gravado e anexado ao ponto!');
        };
        reader.readAsDataURL(blob);
      };
      mediaRec.start(250);
    } catch {
      stopRec();
      toast('Microfone indisponível ou bloqueado.', true);
    }
  };

  mediaGrid.append(camColBtn, photoBtn, audioBtn, fInp);
  secNome.append(nomeHint, nomeRow, mediaGrid, audioPrev, fPrev);

  // 4. DETALHES OPCIONAIS (Povo, Terra Indígena e Descrição)
  const secOpt = el('section', undefined, 'gf-col-sec');
  secOpt.append(el('div', 'DETALHES OPCIONAIS', 'gf-col-sec-lbl'));
  const det = el('details', undefined, 'gf-col-details');
  det.append(el('summary', '⊕ Adicionar Povo / Terra Indígena / Descrição (Opcional)'));
  const detBody = el('div', undefined, 'gf-col-details-body');

  const lPovo = el('label', 'Povo (opcional)', 'gf-field');
  const sPovo = el('select'); sPovo.append(new Option('— Nenhum —', ''));
  (data.povos || []).forEach(p => sPovo.append(new Option(p.nome, p.id)));
  lPovo.append(sPovo);

  const lTerra = el('label', 'Terra indígena (opcional)', 'gf-field');
  const sTerra = el('select'); sTerra.append(new Option('— Nenhuma —', ''));
  (data.terras || []).forEach(t => sTerra.append(new Option(t.nome, t.id)));
  lTerra.append(sTerra);

  const lDesc = el('label', 'Descrição (opcional)', 'gf-field');
  const tDesc = Object.assign(el('textarea'), { rows: 2, maxLength: 2000, placeholder: 'Detalhes, uso tradicional, estado de conservação…' });
  lDesc.append(tDesc);

  detBody.append(lPovo, lTerra, lDesc);
  det.append(detBody);
  secOpt.append(det);

  gpsBtn.onclick = () => {
    if (!navigator.geolocation) { toast('GPS indisponível. Marque o ponto no mapa abaixo.', true); return; }
    gpsBtn.disabled = true; gpsBtn.textContent = '📍 CAPTURANDO GPS…';
    navigator.geolocation.getCurrentPosition(
      pos => {
        fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0), alt: pos.coords.altitude != null ? Math.round(pos.coords.altitude) : null };
        pMap?.setPicked(fix.lat, fix.lng, 'fauna_flora');
        pMap?.flyTo(fix.lat, fix.lng, 0.14);
        gpsCard.classList.add('is-ready');
        gpsStatusTxt.textContent = `✓ Sinal GPS Ótimo (Precisão de ${fix.acc}m) · Coordenadas salvas`;
        gpsBtn.disabled = false; gpsBtn.textContent = '📍 ATUALIZAR GPS DO LOCAL';
        toast('Posição GPS capturada!');
      },
      err => {
        gpsBtn.disabled = false; gpsBtn.textContent = '📍 CAPTURAR GPS DO LOCAL';
        gpsStatusTxt.textContent = 'Não foi possível capturar — marque o ponto direto no mapa abaixo';
        toast('GPS: ' + err.message, true);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const sharePontoLbl = el('label', undefined, 'gf-share-chk');
  const sharePontoChk = el('input');
  sharePontoChk.type = 'checkbox';
  sharePontoChk.checked = true;
  sharePontoLbl.append(sharePontoChk, el('span', '📢 Compartilhar em Explorar e Localização no Feed'));

  // Botão largo ENVIAR PONTO DE INTERESSE
  const sub = el('button', undefined, 'gf-col-submit');
  sub.type = 'submit';
  sub.append(
    el('strong', '📤 ENVIAR PONTO DE INTERESSE'),
    el('small', '✓ Envia agora (ou guarda no celular se estiver sem internet).')
  );

  form.append(secGps, secCat, secNome, secOpt, sharePontoLbl, sub);
  form.onsubmit = async e => {
    e.preventDefault();
    if (!fix) { mapCard.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('Capture o GPS ou toque no mapa acima para marcar o ponto.', true); return; }
    const payload = {
      action: 'guardiao_ponto_create',
      nome: iNome.value.trim(),
      categoria,
      descricao: tDesc.value.trim(),
      latitude: fix.lat,
      longitude: fix.lng,
      precisao_m: fix.acc,
      altitude_m: fix.alt,
      povo_id: sPovo.value,
      terra_id: sTerra.value,
      shareFeed: sharePontoChk.checked,
      images: imgs,
      ...(audioPayload ? { audio: audioPayload } : {})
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
      toast(sharePontoChk.checked ? 'Ponto salvo no mapa e compartilhado no Feed!' : 'Ponto salvo no mapa territorial!');
      render();
    } catch (err) {
      if (!navigator.onLine || /fetch|network|offline|load failed|conex/i.test(String(err?.message || ''))) {
        enqueueOffline('ponto', payload);
        toast('Sem sinal — ponto salvo na fila offline para sincronizar depois.');
        coletaSub = 'fila';
        render();
        return;
      }
      toast(err.message, true);
      sub.disabled = false;
    }
  };

  host.append(form);

  if ((data.pontos || []).length) {
    const saved = el('section', undefined, 'gf-col-saved');
    saved.append(el('div', `PONTOS REGISTRADOS (${data.pontos.length})`, 'gf-col-sec-lbl'));
    const ul = el('div', undefined, 'gf-tr-list');
    data.pontos.slice(0, 15).forEach(p => {
      const card = el('article', undefined, 'gf-tr-card');
      const top = el('div', undefined, 'gf-tr-top');
      top.append(gfAuthorChip(p, p.createdAt));
      const stBadge = el('span', p.status === 'pendente' ? '⏳ Em curadoria' : (p.status === 'rejeitado' ? '✕ Rejeitado' : '✓ Aprovado'), 'gf-st-pill is-' + (p.status || 'aprovado'));
      top.append(stBadge);
      card.append(top);
      card.append(
        el('strong', `${p.categoriaEmoji} ${p.nome}`, 'gf-tr-title'),
        el('small', `${p.categoriaLabel} · ${p.latitude.toFixed(3)}°, ${p.longitude.toFixed(3)}°`, 'gf-meta')
      );
      if (p.descricao) card.append(el('p', p.descricao, 'gf-tr-desc'));
      if (p.imagens?.length) {
        const imgs = el('div', undefined, 'gf-thumbs');
        p.imagens.slice(0, 4).forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = p.nome; a.append(im); imgs.append(a); });
        card.append(imgs);
      }
      if (p.audio) {
        const aud = el('audio', undefined, 'gf-den-audio-player');
        aud.controls = true; aud.preload = 'none'; aud.src = p.audio;
        card.append(aud);
      }
      card.dataset.pontoId = p.id;
      card.append(gfCampoChat('ponto', p));
      const pFoot = el('div', undefined, 'gf-tr-foot');
      pFoot.append(btn('🗺️ Ver no Guardião', () => {
        tab = 'mapa';
        render();
        setTimeout(() => {
          document.querySelector('.gf-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          if (mapApi?.focusPoint) mapApi.focusPoint(p);
          else if (mapApi) mapApi.flyTo(p.latitude, p.longitude, 9);
        }, 140);
      }, 'opy-primary cx-mini-btn'));
      const pGps = el('a', '🧭 Abrir no GPS', 'preview-secondary cx-mini-btn');
      pGps.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.latitude)},${encodeURIComponent(p.longitude)}`;
      pGps.target = '_blank'; pGps.rel = 'noopener noreferrer';
      pFoot.append(pGps);
      if (p.canDelete) {
        pFoot.append(btn('Excluir ponto', async () => {
          if (!confirm(`Excluir ponto "${p.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_ponto_delete', id: p.id }); if (r?.guardiao) data = r.guardiao; toast('Ponto removido.'); render(); } catch (err) { toast(err.message, true); }
        }, 'preview-secondary cx-mini-btn'));
      }
      card.append(pFoot);
      ul.append(card);
    });
    saved.append(ul);
    host.append(saved);
  }
}

function gfAuthorChip(item, ts) {
  const wrap = el(item.autor_key ? 'a' : 'div', undefined, 'gf-author-chip');
  if (item.autor_key) { wrap.href = `/perfil/?u=${encodeURIComponent(item.autor_key)}`; }
  const name = item.autor_nome || 'Membro';
  const av = el('span', undefined, 'gf-author-av');
  if (item.autor_avatar) {
    const im = el('img'); im.src = item.autor_avatar; im.alt = name; im.loading = 'lazy';
    av.append(im);
  } else {
    av.textContent = name.trim().charAt(0).toUpperCase() || 'E';
  }
  const txt = el('span', undefined, 'gf-author-txt');
  txt.append(el('strong', name));
  if (ts) txt.append(el('small', fmtDateBR(ts)));
  wrap.append(av, txt);
  return wrap;
}

let trailSvgSeq = 0;
function buildTrailMiniSvg(tr) {
  const pts = Array.isArray(tr.pontos) ? tr.pontos : [];
  const box = el('div', undefined, 'gf-trail-svg-card');
  const col = tr.dificuldadeColor || '#16a34a';
  if (pts.length < 2) {
    box.append(el('small', 'Traçado sem pontos suficientes', 'gf-meta'));
    return box;
  }
  const lats = pts.map(p => Number(p.lat)), lngs = pts.map(p => Number(p.lng));
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const spanLat = Math.max(0.0005, maxLat - minLat);
  const spanLng = Math.max(0.0005, maxLng - minLng);
  const W = 360, H = 132, padX = 34, padY = 24;
  const coords = pts.map(p => {
    const x = padX + ((Number(p.lng) - minLng) / spanLng) * (W - padX * 2);
    const y = H - padY - ((Number(p.lat) - minLat) / spanLat) * (H - padY * 2);
    return [x, y];
  });
  const d = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
  const s = coords[0], e = coords[coords.length - 1], m = coords[Math.floor(coords.length / 2)];
  const uid = `gftr${++trailSvgSeq}`;
  // Setas direcionais ao longo do caminho (mostrando de onde saiu até onde chegou)
  const arrowFracs = coords.length >= 4 ? [0.28, 0.72] : [0.5];
  const arrowsSvg = arrowFracs.map(frac => {
    const idx = Math.min(coords.length - 2, Math.max(0, Math.floor(frac * (coords.length - 1))));
    const p1 = coords[idx], p2 = coords[idx + 1];
    const ang = (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI;
    const ax = ((p1[0] + p2[0]) / 2).toFixed(1), ay = ((p1[1] + p2[1]) / 2).toFixed(1);
    return `<g transform="translate(${ax},${ay}) rotate(${ang.toFixed(1)})"><polygon points="-5,-4.5 6,0 -5,4.5 -2,0" fill="#ffffff" stroke="${col}" stroke-width="1.3"/></g>`;
  }).join('');
  const avUrl = tr.autor_avatar || '';
  const avInit = (tr.autor_nome || 'E').trim().charAt(0).toUpperCase() || 'E';
  const startAvSvg = avUrl
    ? `<defs><clipPath id="${uid}-av"><circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="10.5"/></clipPath></defs><circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="13.5" fill="rgba(22,163,74,.22)"/><circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="12" fill="#16a34a" stroke="#fff" stroke-width="2"/><image href="${avUrl.replace(/"/g, '&quot;')}" x="${(s[0] - 10.5).toFixed(1)}" y="${(s[1] - 10.5).toFixed(1)}" width="21" height="21" preserveAspectRatio="xMidYMid slice" clip-path="url(#${uid}-av)"/>`
    : `<circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="13.5" fill="rgba(22,163,74,.22)"/><circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="11" fill="#16a34a" stroke="#fff" stroke-width="2"/><text x="${s[0].toFixed(1)}" y="${(s[1] + 4).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">${avInit}</text>`;
  const midLbl = `${tr.modalidadeEmoji || '🚶'} ${fmtDist(tr.distancia_m)}`;
  const pillW = Math.max(58, midLbl.length * 6.4 + 14);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'gf-trail-svg');
  svg.innerHTML = `<defs><linearGradient id="${uid}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f4f1e6"/><stop offset="100%" stop-color="#e7efe4"/></linearGradient><pattern id="${uid}-g" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0L0 0 0 24" fill="none" stroke="rgba(31,77,52,.07)" stroke-width="1"/></pattern></defs><rect width="${W}" height="${H}" rx="12" fill="url(#${uid}-bg)"/><rect width="${W}" height="${H}" rx="12" fill="url(#${uid}-g)"/><path d="M0,108 Q80,82 170,104 T360,96 L360,132 L0,132 Z" fill="rgba(44,91,62,.07)"/><path d="M0,36 Q90,14 195,30 T360,22" fill="none" stroke="rgba(44,91,62,.10)" stroke-width="1.2" stroke-dasharray="4 4"/><text x="14" y="22" font-size="12" opacity=".45">🌲</text><text x="332" y="24" font-size="12" opacity=".45">🌳</text><text x="16" y="122" font-size="11" opacity=".4">🌿</text><path d="${d}" fill="none" stroke="rgba(15,23,42,.18)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="rgba(255,255,255,.96)" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="rgba(255,255,255,.78)" stroke-width="1.6" stroke-dasharray="5 9" stroke-linecap="round"/>${arrowsSvg}${startAvSvg}<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="11" fill="#dc2626" stroke="#fff" stroke-width="2"/><text x="${e[0].toFixed(1)}" y="${(e[1] + 4).toFixed(1)}" text-anchor="middle" font-size="11">🏁</text><rect x="${(m[0] - pillW / 2).toFixed(1)}" y="${(m[1] - 12).toFixed(1)}" width="${pillW}" height="22" rx="11" fill="${col}" stroke="#fff" stroke-width="2"/><text x="${m[0].toFixed(1)}" y="${(m[1] + 3).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="800">${midLbl}</text>`;
  box.append(svg);

  // Faixa visual De → Para mostrando saída, percurso e chegada
  const p0 = pts[0], pN = pts[pts.length - 1];
  const routeStrip = el('div', undefined, 'gf-trail-route-strip');
  const fromEl = el('div', undefined, 'gf-route-end');
  fromEl.append(el('span', '🚩 Saída', 'gf-route-lbl'), el('small', `${Number(p0.lat).toFixed(3)}°, ${Number(p0.lng).toFixed(3)}°`));
  const midEl = el('div', undefined, 'gf-route-mid');
  midEl.append(el('span', `${tr.modalidadeEmoji || '🚶'} ${fmtDist(tr.distancia_m)}`), el('small', fmtDur(tr.duracao_s || 0)));
  const toEl = el('div', undefined, 'gf-route-end is-end');
  toEl.append(el('span', '🏁 Chegada', 'gf-route-lbl'), el('small', `${Number(pN.lat).toFixed(3)}°, ${Number(pN.lng).toFixed(3)}°`));
  routeStrip.append(fromEl, midEl, toEl);
  box.append(routeStrip);
  return box;
}

function gfCampoChat(kind, item) {
  const det = el('details', undefined, 'gf-tr-chat');
  const cmts = Array.isArray(item.comentarios) ? item.comentarios : [];
  const total = item.comentariosTotal ?? cmts.length;
  det.append(el('summary', `💬 Comentários / Relatos (${total})`));
  const wrap = el('div', undefined, 'gf-tr-chat-body');
  if (!cmts.length) {
    wrap.append(el('p', 'Nenhum comentário ainda. Conte como está o acesso, dificuldade ou condições do local.', 'gf-meta'));
  } else {
    cmts.forEach(c => {
      const row = el('div', undefined, 'gf-tr-cmt');
      const head = el('div', undefined, 'gf-tr-cmt-head');
      head.append(gfAuthorChip(c, c.createdAt));
      if (c.canDelete) {
        head.append(btn('✕', async () => {
          try {
            const payload = kind === 'trilha'
              ? { action: 'guardiao_trilha_comment_delete', trilhaId: item.id, commentId: c.id }
              : { action: 'guardiao_ponto_comment_delete', pontoId: item.id, commentId: c.id };
            const r = await apiPost(payload);
            if (r?.guardiao) data = r.guardiao;
            render();
          } catch (err) { toast(err.message, true); }
        }, 'cx-mini-btn'));
      }
      row.append(head, el('p', c.texto));
      wrap.append(row);
    });
  }
  const cForm = el('form', undefined, 'gf-cmt-form');
  const cInp = Object.assign(el('input'), { required: true, maxLength: 1500, placeholder: 'Comentar sobre esta medição / caminho…' });
  const cSub = el('button', 'Enviar', 'gf-col-sync-btn');
  cSub.type = 'submit';
  cForm.append(cInp, cSub);
  cForm.onsubmit = async e => {
    e.preventDefault();
    if (!cInp.value.trim()) return;
    cSub.disabled = true;
    try {
      const payload = kind === 'trilha'
        ? { action: 'guardiao_trilha_comment', trilhaId: item.id, texto: cInp.value.trim() }
        : { action: 'guardiao_ponto_comment', pontoId: item.id, texto: cInp.value.trim() };
      const r = await apiPost(payload);
      if (r?.guardiao) data = r.guardiao;
      render();
    } catch (err) { toast(err.message, true); cSub.disabled = false; }
  };
  wrap.append(cForm);
  det.append(wrap);
  return det;
}

function renderColetaTrilha(host) {
  const form = el('div', undefined, 'gf-col-form');

  const secTitle = el('div', 'GRAVADOR DE TRILHAS GPS', 'gf-col-sec-lbl');
  const descNote = el('p', 'Caminhe pelo território com o GPS ligado ou toque em sequência no mapa abaixo para traçar uma rota. Funciona offline.', 'gf-col-sublbl');

  const kpis = el('div', undefined, 'gf-col-trilha-kpis');
  const stPts = el('strong', String(trackPts.length));
  const stDist = el('strong', '0 m');
  const stDur = el('strong', '0s');
  const mkS = (node, lbl) => { const b = el('div', undefined, 'gf-col-kpi'); b.append(node, el('small', lbl)); return b; };
  kpis.append(mkS(stPts, 'Pontos'), mkS(stDist, 'Distância'), mkS(stDur, 'Duração'));

  const calcDist = () => {
    let d = 0;
    for (let i = 1; i < trackPts.length; i++) d += haversine(trackPts[i - 1], trackPts[i]);
    return d;
  };

  const mapCard = el('div', undefined, 'gf-den-map-card');
  const mapBox = el('div', undefined, 'gf-picker-stage gf-den-picker');
  const mapFoot = el('div', 'Toque no mapa para adicionar pontos manualmente ou use o GPS acima', 'gf-den-map-foot');
  let tMap = null;
  if (window.OpyGeoMap) {
    tMap = window.OpyGeoMap.create(mapBox, {
      mode: 'polygon',
      polygonColor: '#b97a26',
      onPolygonChange: poly => {
        if (!trackRecording) {
          trackPts = poly.map(([lat, lng]) => ({ lat, lng, t: Date.now() }));
          refreshMetrics();
        }
      }
    });
    tMap.setData({ terras: data.terras || [], trilhas: data.trilhas || [] });
  }
  mapCard.append(mapBox, mapFoot);

  const refreshMetrics = () => {
    stPts.textContent = String(trackPts.length);
    stDist.textContent = fmtDist(calcDist());
    const dur = trackStartAt ? Math.round((Date.now() - trackStartAt) / 1000) : 0;
    stDur.textContent = fmtDur(dur);
    tMap?.setPolygon(trackPts.map(p => [p.lat, p.lng]), '#b97a26', false);
  };
  refreshMetrics();

  const recBtns = el('div', undefined, 'gf-col-trilha-btns');
  const toggleBtn = el('button', trackRecording ? '⏹ PAUSAR GRAVAÇÃO GPS' : '▶ INICIAR TRILHA GPS', 'gf-col-gps-btn' + (trackRecording ? ' is-danger' : ''));
  toggleBtn.type = 'button';
  toggleBtn.onclick = () => {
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
  };

  const clearBtn = btn('Limpar pontos', () => {
    if (trackWatchId != null) navigator.geolocation.clearWatch(trackWatchId);
    if (trackTimerId != null) clearInterval(trackTimerId);
    trackWatchId = null; trackTimerId = null; trackRecording = false;
    trackPts = []; trackStartAt = 0;
    refreshMetrics();
    render();
  }, 'gf-col-clear-btn');
  recBtns.append(toggleBtn, clearBtn);

  const trModalidades = new Set(['pe']);
  let trDificuldade = 'moderada';
  let trImgs = [];
  const secInfo = el('section', undefined, 'gf-col-sec');
  secInfo.append(el('div', 'COMO PERCORRER ESTA TRILHA? (selecione 1 ou mais)', 'gf-col-sec-lbl'));

  const modGrid = el('div', undefined, 'gf-tr-mod-grid');
  const modBtns = [];
  [['pe', '🚶', 'A pé'], ['bike', '🚲', 'Bicicleta / Bike'], ['moto', '🏍️', 'Moto'], ['carro', '🚙', 'Carro / 4×4'], ['canoa', '🛶', 'Canoa']].forEach(([k, em, lbl]) => {
    const b = el('button', undefined, 'gf-tr-mod-card' + (trModalidades.has(k) ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(trModalidades.has(k)));
    const chk = el('span', '✓', 'gf-den-check'); chk.setAttribute('aria-hidden', 'true');
    b.append(chk, el('span', em, 'gf-tr-mod-em'), el('strong', lbl));
    b.onclick = () => {
      if (trModalidades.has(k)) {
        if (trModalidades.size <= 1) { toast('Mantenha pelo menos 1 forma de percorrer selecionada.'); return; }
        trModalidades.delete(k);
      } else {
        trModalidades.add(k);
      }
      modBtns.forEach(x => {
        const on = trModalidades.has(x.k);
        x.node.classList.toggle('is-on', on);
        x.node.setAttribute('aria-pressed', String(on));
      });
    };
    modBtns.push({ k, node: b });
    modGrid.append(b);
  });

  const difLbl = el('div', 'NÍVEL DE DIFICULDADE', 'gf-col-sec-lbl');
  const difGrid = el('div', undefined, 'gf-tr-dif-grid');
  const difBtns = [];
  [
    ['facil', '🟢 FÁCIL', 'Plano, caminho limpo'],
    ['moderada', '🟡 MÉDIO', 'Algumas subidas / pedras'],
    ['dificil', '🔴 DIFÍCIL', 'Mata fechada / lama']
  ].forEach(([k, lbl, sub]) => {
    const b = el('button', undefined, 'gf-tr-dif-card' + (trDificuldade === k ? ' is-on' : ''));
    b.type = 'button';
    b.append(el('strong', lbl), el('small', sub));
    b.onclick = () => { trDificuldade = k; difBtns.forEach(x => x.node.classList.toggle('is-on', x.k === k)); };
    difBtns.push({ k, node: b });
    difGrid.append(b);
  });

  // FOTOS DA TRILHA (+ Foto / Galeria + miniaturas horizontais)
  const fotosLbl = el('div', '📷 FOTOS DA TRILHA (Galeria ou câmera)', 'gf-col-sec-lbl');
  const fotosRow = el('div', undefined, 'gf-tr-fotos-row');
  const trFileInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const addFotoBtn = el('button', undefined, 'gf-tr-add-foto');
  addFotoBtn.type = 'button';
  addFotoBtn.append(el('strong', '🖼️'), el('span', 'Galeria'));
  addFotoBtn.onclick = () => trFileInp.click();
  const addCamTrBtn = el('button', undefined, 'gf-tr-add-foto');
  addCamTrBtn.type = 'button';
  addCamTrBtn.append(el('strong', '📷'), el('span', 'Câmera'));
  addCamTrBtn.onclick = () => openGuardiaoCamera(imObj => {
    trImgs = [...trImgs, imObj].slice(0, 6);
    paintTrFotos();
    toast('Foto capturada!');
  });
  const paintTrFotos = () => {
    fotosRow.replaceChildren(addFotoBtn, addCamTrBtn);
    trImgs.forEach((imObj, idx) => {
      const box = el('div', undefined, 'gf-thumb-edit');
      const im = el('img'); im.src = imObj.data; im.alt = imObj.name;
      const rm = btn('✕', () => { trImgs.splice(idx, 1); paintTrFotos(); }, 'gf-thumb-rm');
      rm.setAttribute('aria-label', 'Remover foto');
      box.append(im, rm);
      fotosRow.append(box);
    });
  };
  trFileInp.onchange = async () => {
    trImgs = [...trImgs, ...(await readImageFiles(trFileInp.files, 6 - trImgs.length))].slice(0, 6);
    trFileInp.value = '';
    paintTrFotos();
  };
  paintTrFotos();

  const iNome = Object.assign(el('input'), { maxLength: 200, className: 'gf-col-input gf-col-input-box', placeholder: 'Nome da trilha (Ex: Caminho do roçado / Aldeia Morro Alto)' });
  const tDesc = Object.assign(el('textarea'), { rows: 2, maxLength: 2000, className: 'gf-den-msg', placeholder: 'Condições do caminho, obstáculos, pontes ou igarapés…' });
  const shareLbl = el('label', undefined, 'gf-share-chk');
  const shareChk = Object.assign(el('input'), { type: 'checkbox', checked: true });
  shareLbl.append(shareChk, el('span', '📢 Compartilhar em Explorar e Localização no Feed'));
  secInfo.append(modGrid, difLbl, difGrid, fotosLbl, fotosRow, trFileInp, iNome, tDesc, shareLbl);

  const saveB = el('button', undefined, 'gf-col-submit');
  saveB.type = 'button';
  saveB.append(
    el('strong', '📤 ENVIAR TRILHA PARA O MAPA'),
    el('small', '✓ Envia agora (ou guarda no celular se estiver sem internet).')
  );
  saveB.onclick = async () => {
    if (trackPts.length < 2) { toast('Grave pelo menos 2 pontos (via GPS ou clicando no mapa).', true); return; }
    if (!iNome.value.trim()) { toast('Informe o nome da trilha.', true); return; }
    const modsArr = [...trModalidades];
    const payload = {
      action: 'guardiao_trilha_create',
      nome: iNome.value.trim(),
      descricao: tDesc.value.trim(),
      dificuldade: trDificuldade,
      modalidade: modsArr[0] || 'pe',
      modalidades: modsArr,
      shareFeed: shareChk.checked,
      images: trImgs,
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
      toast(shareChk.checked ? 'Trilha salva no mapa e compartilhada no Feed!' : 'Trilha salva no mapa territorial!');
      render();
    } catch (err) {
      if (!navigator.onLine || /fetch|network|offline|load failed|conex/i.test(String(err?.message || ''))) {
        enqueueOffline('trilha', payload);
        trackPts = []; trackStartAt = 0;
        toast('Sem sinal — trilha guardada na fila offline para sincronizar depois.');
        coletaSub = 'fila';
        render();
        return;
      }
      toast(err.message, true);
      saveB.disabled = false;
    }
  };

  form.append(secTitle, descNote, kpis, recBtns, mapCard, secInfo, saveB);
  host.append(form);

  if ((data.trilhas || []).length) {
    const saved = el('section', undefined, 'gf-col-saved');
    saved.append(el('div', `TRILHAS REGISTRADAS (${data.trilhas.length})`, 'gf-col-sec-lbl'));
    const ul = el('div', undefined, 'gf-tr-list');
    data.trilhas.slice(0, 12).forEach(tr => {
      const card = el('article', undefined, 'gf-tr-card');
      const top = el('div', undefined, 'gf-tr-top');
      top.append(gfAuthorChip(tr, tr.createdAt));
      const badges = el('div', undefined, 'gf-tr-badges');
      badges.append(el('span', `${tr.modalidadeEmoji || '🚶'} ${tr.modalidadeLabel || 'A pé'}`, 'gf-st-pill'));
      const dPill = el('span', tr.dificuldadeLabel || 'Moderada', 'gf-diff-badge');
      dPill.style.background = tr.dificuldadeColor || '#d97706';
      badges.append(dPill);
      if (tr.status === 'pendente') badges.append(el('span', '⏳ Em curadoria', 'gf-st-pill is-pendente'));
      top.append(badges);
      card.append(
        top,
        el('strong', tr.nome, 'gf-tr-title'),
        buildTrailMiniSvg(tr),
        el('small', `${fmtDist(tr.distancia_m)} · ${fmtDur(tr.duracao_s || 0)} · ${tr.pontosTotal ?? (tr.pontos || []).length} pontos GPS`, 'gf-meta')
      );
      if (tr.descricao) card.append(el('p', tr.descricao, 'gf-tr-desc'));
      if (tr.imagens?.length) {
        const gal = el('div', undefined, 'gf-thumbs');
        tr.imagens.slice(0, 5).forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = tr.nome; a.append(im); gal.append(a); });
        card.append(gal);
      }
      card.dataset.trilhaId = tr.id;
      card.append(gfCampoChat('trilha', tr));
      const foot = el('div', undefined, 'gf-tr-foot');
      if ((tr.pontos || []).length >= 2) {
        foot.append(btn('🗺️ Ver no Guardião', () => {
          const pts = (tr.pontos || []).map(p => [Number(p.lat), Number(p.lng)]);
          tab = 'mapa';
          render();
          setTimeout(() => {
            document.querySelector('.gf-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (mapApi?.focusTrail) mapApi.focusTrail(tr);
            else if (mapApi && pts.length >= 2) mapApi.fitCoords(pts, 1.8);
          }, 140);
        }, 'opy-primary cx-mini-btn'));
        const p0 = tr.pontos[0], pN = tr.pontos[tr.pontos.length - 1];
        const tMode = tr.modalidade === 'bike' ? 'bicycling' : (tr.modalidade === 'moto' || tr.modalidade === 'carro') ? 'driving' : 'walking';
        const gpsA = el('a', '🧭 Abrir no GPS', 'preview-secondary cx-mini-btn');
        gpsA.href = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(p0.lat)},${encodeURIComponent(p0.lng)}&destination=${encodeURIComponent(pN.lat)},${encodeURIComponent(pN.lng)}&travelmode=${tMode}`;
        gpsA.target = '_blank'; gpsA.rel = 'noopener noreferrer';
        foot.append(gpsA);
        foot.append(btn('📥 Baixar GPX', () => {
          const esc = s => String(s || '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
          const trkpts = (tr.pontos || []).map(p => `      <trkpt lat="${Number(p.lat)}" lon="${Number(p.lng)}"></trkpt>`).join('\n');
          const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Etnias Guardiao da Floresta" xmlns="http://www.topografix.com/GPX/1/1">\n  <trk>\n    <name>${esc(tr.nome)}</name>\n    <desc>${esc(tr.descricao || '')}</desc>\n    <trkseg>\n${trkpts}\n    </trkseg>\n  </trk>\n</gpx>`;
          const blob = new Blob([gpx], { type: 'application/gpx+xml' });
          const u = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = u;
          a.download = `${(tr.nome || 'trilha').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trilha'}.gpx`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(u), 2000);
          toast('Arquivo GPX baixado para abrir no seu GPS!');
        }, 'preview-secondary cx-mini-btn'));
      }
      if (tr.canDelete) {
        foot.append(btn('Excluir trilha', async () => {
          if (!confirm(`Excluir trilha "${tr.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_trilha_delete', id: tr.id }); if (r?.guardiao) data = r.guardiao; toast('Trilha excluída.'); render(); } catch (err) { toast(err.message, true); }
        }, 'preview-secondary cx-mini-btn'));
      }
      if (foot.childNodes.length) card.append(foot);
      ul.append(card);
    });
    saved.append(ul);
    host.append(saved);
  }
}

function renderColetaFila(host) {
  const queue = loadOfflineQueue();
  const box = el('section', undefined, 'gf-col-form');
  const head = el('div', undefined, 'gf-col-fila-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', `FILA OFFLINE (${queue.length} PENDENTE${queue.length === 1 ? '' : 'S'})`, 'gf-col-sec-lbl'),
    el('small', 'Registros salvos no aparelho aguardando envio ao Etnias.', 'gf-col-sublbl')
  );
  const syncB = el('button', '📤 ENVIAR FILA AGORA', 'gf-col-sync-btn');
  syncB.type = 'button';
  syncB.onclick = async () => {
    syncB.disabled = true; syncB.textContent = 'Enviando…';
    const r = await syncOfflineQueue();
    if (r.sent) toast(`${r.sent} registro(s) enviado(s)!`);
    if (r.failed) toast(`${r.failed} registro(s) ainda aguardando conexão.`, true);
    if (!r.sent && !r.failed) toast('Tudo sincronizado.');
    render();
  };
  head.append(titleWrap, syncB);
  box.append(head);

  if (!queue.length) {
    const empty = el('div', undefined, 'gf-col-empty');
    empty.append(
      el('strong', '✓ Tudo sincronizado com o Etnias'),
      el('p', 'Quando você registrar pontos, trilhas ou denúncias sem internet, eles ficam guardados aqui com segurança até o sinal voltar.')
    );
    box.append(empty);
  } else {
    const ul = el('div', undefined, 'gf-mini-list');
    queue.forEach(it => {
      const row = el('div', undefined, 'gf-mini-item');
      const info = el('div');
      const title = it.kind === 'denuncia' ? `Denúncia (${it.payload.tipo})` : it.payload.nome;
      info.append(el('strong', `${it.kind.toUpperCase()} · ${title}`), el('small', fmtDateBR(it.createdAt) + (it.lastError ? ` · Erro: ${it.lastError}` : ''), 'gf-meta'));
      row.append(info, btn('Remover', () => {
        saveOfflineQueue(loadOfflineQueue().filter(x => x.id !== it.id));
        render();
      }, 'preview-secondary cx-mini-btn'));
      ul.append(row);
    });
    box.append(ul);
  }
  host.append(box);
}

/* ==================== ABA 4: VEGETAÇÃO & ÁRVORES ==================== */
function renderVegetacaoTab(host) {
  let newCoord = null;
  let newTipo = 'arvore';
  let newImgs = [];
  let vegAudioPayload = null;
  let vegAudioPreviewUrl = '';
  let vegMediaRec = null;
  let vegRecStream = null;
  let vegRecChunks = [];
  let vegRecTimer = 0;
  let vegRecSec = 0;
  let vegRecActive = false;

  const shell = el('div', undefined, 'gf-veg-wrap');

  // Cabeçalho verde-esmeralda
  const head = el('div', undefined, 'gf-veg-head');
  head.append(
    btn('← Voltar', () => go('mapa'), 'gf-veg-back'),
    (() => {
      const t = el('div', undefined, 'gf-veg-head-title');
      t.append(el('strong', '🌳 VEGETAÇÃO & ÁRVORES'), el('span', 'ESPÉCIES, MEDICINAIS, FRUTÍFERAS E SABERES'));
      return t;
    })()
  );

  const note = el('div', 'Toque no mapa para marcar uma árvore ou planta, use o GPS ou selecione um marcador para compartilhar saberes.', 'gf-veg-note');

  const body = el('div', undefined, 'gf-veg-body');

  // Ações rápidas no topo: GPS + Câmera ao vivo + Galeria / Arquivos (alinhados PC e celular)
  const topActs = el('div', undefined, 'gf-veg-top-acts');
  const gpsBtn = el('button', '📍 MARCAR ONDE ESTOU (GPS)', 'gf-veg-gps-btn');
  gpsBtn.type = 'button';
  const quickLiveCamBtn = el('button', '📷 CÂMERA', 'gf-veg-gps-btn is-cam');
  quickLiveCamBtn.type = 'button';
  quickLiveCamBtn.onclick = () => openGuardiaoCamera(imObj => {
    newImgs = [...newImgs, imObj].slice(0, 6);
    if (!newCoord) toast('Foto capturada! Agora toque no mapa ou clique em GPS para marcar o local.');
    paintAside();
  });
  const quickCamInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const quickCamBtn = el('button', '🖼️ GALERIA', 'gf-veg-gps-btn is-gal');
  quickCamBtn.type = 'button';
  quickCamBtn.onclick = () => quickCamInp.click();
  quickCamInp.onchange = async () => {
    const added = await readImageFiles(quickCamInp.files, 6 - newImgs.length);
    newImgs = [...newImgs, ...added].slice(0, 6);
    quickCamInp.value = '';
    if (!newCoord) {
      toast('Foto anexada! Agora toque no mapa ou clique em GPS para marcar o local.');
    }
    paintAside();
  };
  topActs.append(gpsBtn, quickLiveCamBtn, quickCamBtn, quickCamInp);

  const mapCard = el('div', undefined, 'gf-den-map-card');
  const mapBox = el('div', undefined, 'gf-picker-stage gf-den-picker');
  const mapFoot = el('div', 'Toque no mapa para marcar nova árvore/planta ou clique em um ponto verde', 'gf-den-map-foot');
  let vMap = null;
  if (window.OpyGeoMap) {
    vMap = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      pickTipo: 'fauna_flora',
      onPick: ll => { selectedVegId = ''; newCoord = ll; paintAside(); },
      onSelectVegetacao: v => { newCoord = null; selectedVegId = v.id; paintAside(); }
    });
    vMap.setData({ terras: data.terras || [], vegetacao: data.vegetacao || [] });
  }
  mapCard.append(mapBox, mapFoot);

  gpsBtn.onclick = () => {
    if (!navigator.geolocation) { toast('GPS indisponível. Toque no mapa abaixo.', true); return; }
    gpsBtn.disabled = true; gpsBtn.textContent = '📍 CAPTURANDO GPS…';
    navigator.geolocation.getCurrentPosition(
      pos => {
        selectedVegId = '';
        newCoord = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        vMap?.setPicked(newCoord.lat, newCoord.lng, 'fauna_flora');
        vMap?.flyTo(newCoord.lat, newCoord.lng, 0.16);
        gpsBtn.disabled = false; gpsBtn.textContent = '📍 MARCAR ONDE ESTOU (GPS)';
        paintAside();
      },
      err => { gpsBtn.disabled = false; gpsBtn.textContent = '📍 MARCAR ONDE ESTOU (GPS)'; toast('GPS: ' + err.message, true); },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const aside = el('div', undefined, 'gf-veg-panel');

  const stopVegRec = () => {
    clearInterval(vegRecTimer); vegRecTimer = 0; vegRecActive = false;
    if (vegMediaRec && vegMediaRec.state !== 'inactive') { try { vegMediaRec.stop(); } catch {} }
    if (vegRecStream) { vegRecStream.getTracks().forEach(t => t.stop()); vegRecStream = null; }
  };

  const paintAside = () => {
    aside.replaceChildren();
    if (newCoord || newImgs.length) {
      const form = el('form', undefined, 'gf-col-form');
      const hd = el('div', undefined, 'gf-veg-subhead');
      hd.append(
        el('div', newCoord ? `NOVA MARCAÇÃO (${newCoord.lat.toFixed(4)}°, ${newCoord.lng.toFixed(4)}°)` : 'NOVA MARCAÇÃO (toque no mapa ou use GPS)', 'gf-col-sec-lbl'),
        btn('✕ Cancelar', () => { stopVegRec(); newCoord = null; newImgs = []; vegAudioPayload = null; vMap?.setPicked(null, null); paintAside(); }, 'gf-col-clear-btn')
      );

      const tRow = el('div', undefined, 'gf-veg-type-grid');
      const mkType = (key, emoji, lbl) => {
        const b = el('button', undefined, 'gf-veg-type-card' + (newTipo === key ? ' is-on' : ''));
        b.type = 'button';
        const chk = el('span', '✓', 'gf-den-check'); chk.setAttribute('aria-hidden', 'true');
        b.append(chk, el('span', emoji, 'gf-veg-type-em'), el('strong', lbl));
        b.onclick = () => { newTipo = key; paintAside(); };
        return b;
      };
      tRow.append(mkType('arvore', '🌳', 'Árvore'), mkType('vegetacao', '🌿', 'Vegetação / Planta'));

      const iNome = Object.assign(el('input'), { required: true, maxLength: 200, className: 'gf-col-input gf-col-input-box', placeholder: 'Ex: Castanheira centenária / Copaíba / Cupuaçu' });
      const iEsp = Object.assign(el('input'), { maxLength: 200, className: 'gf-col-input gf-col-input-box', placeholder: 'Espécie / nome na língua (opcional)' });
      const tDesc = Object.assign(el('textarea'), { rows: 3, maxLength: 2000, className: 'gf-den-msg', placeholder: 'Saberes tradicionais, uso medicinal, época de colheita ou observação…' });

      // FOTO E SABERES DA ÁRVORE / PLANTA (Galeria/Arquivos + Câmera ao vivo + Áudio + miniaturas)
      const mediaLbl = el('div', 'FOTO E SABERES DA ÁRVORE / PLANTA', 'gf-col-sec-lbl');
      const mediaRow = el('div', undefined, 'gf-veg-media-row');
      const fInp = Object.assign(el('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
      const galBtn = el('button', '🖼️ GALERIA / ARQUIVOS', 'gf-veg-media-btn');
      galBtn.type = 'button';
      galBtn.onclick = () => fInp.click();
      const camBtn = el('button', '📷 CÂMERA', 'gf-veg-media-btn');
      camBtn.type = 'button';
      camBtn.onclick = () => openGuardiaoCamera(imObj => {
        newImgs = [...newImgs, imObj].slice(0, 6);
        paintPrev();
        toast('Foto capturada!');
      });

      const audBtn = el('button', vegRecActive ? '⏹️ PARAR ÁUDIO' : (vegAudioPayload ? '✓ ÁUDIO GRAVADO' : '🎙️ GRAVAR ÁUDIO'), 'gf-veg-media-btn' + (vegRecActive ? ' is-recording' : ''));
      audBtn.type = 'button';
      const audPrev = el('div', undefined, 'gf-den-audio-prev');
      const paintVegAudio = () => {
        audPrev.replaceChildren();
        if (!vegAudioPayload || !vegAudioPreviewUrl) { audPrev.hidden = true; return; }
        audPrev.hidden = false;
        const pl = el('audio', undefined, 'gf-den-audio-player');
        pl.controls = true; pl.src = vegAudioPreviewUrl;
        const rm = btn('✕', () => {
          if (vegAudioPreviewUrl) { try { URL.revokeObjectURL(vegAudioPreviewUrl); } catch {} }
          vegAudioPayload = null; vegAudioPreviewUrl = '';
          audBtn.textContent = '🎙️ GRAVAR ÁUDIO';
          paintVegAudio();
        }, 'gf-thumb-rm');
        rm.setAttribute('aria-label', 'Remover áudio');
        audPrev.append(pl, rm);
      };
      audBtn.onclick = async () => {
        if (vegRecActive) { stopVegRec(); audBtn.classList.remove('is-recording'); audBtn.textContent = '🎙️ GRAVAR ÁUDIO'; return; }
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          toast('Gravação de áudio não suportada neste navegador.'); return;
        }
        try {
          vegRecStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
          vegMediaRec = mime ? new MediaRecorder(vegRecStream, { mimeType: mime }) : new MediaRecorder(vegRecStream);
          vegRecChunks = []; vegRecSec = 0; vegRecActive = true;
          audBtn.classList.add('is-recording');
          audBtn.textContent = '⏹️ GRAVANDO 0:00';
          vegRecTimer = setInterval(() => {
            vegRecSec++;
            audBtn.textContent = `⏹️ GRAVANDO ${Math.floor(vegRecSec / 60)}:${String(vegRecSec % 60).padStart(2, '0')}`;
            if (vegRecSec >= 60) stopVegRec();
          }, 1000);
          vegMediaRec.ondataavailable = ev => { if (ev.data?.size) vegRecChunks.push(ev.data); };
          vegMediaRec.onstop = () => {
            clearInterval(vegRecTimer); vegRecTimer = 0; vegRecActive = false;
            audBtn.classList.remove('is-recording');
            if (vegRecStream) { vegRecStream.getTracks().forEach(t => t.stop()); vegRecStream = null; }
            const blob = new Blob(vegRecChunks, { type: vegMediaRec.mimeType || 'audio/webm' });
            if (!blob.size) { audBtn.textContent = '🎙️ GRAVAR ÁUDIO'; return; }
            if (vegAudioPreviewUrl) { try { URL.revokeObjectURL(vegAudioPreviewUrl); } catch {} }
            vegAudioPreviewUrl = URL.createObjectURL(blob);
            const rd = new FileReader();
            rd.onload = () => {
              vegAudioPayload = { name: `saber-${Date.now()}.webm`, type: blob.type || 'audio/webm', data: String(rd.result || '') };
              audBtn.textContent = '✓ ÁUDIO GRAVADO';
              paintVegAudio();
              toast('Áudio gravado!');
            };
            rd.readAsDataURL(blob);
          };
          vegMediaRec.start();
        } catch (err) {
          stopVegRec();
          audBtn.textContent = '🎙️ GRAVAR ÁUDIO';
          toast('Microfone indisponível: ' + (err?.message || 'permissão negada'), true);
        }
      };
      mediaRow.append(galBtn, camBtn, audBtn, fInp);

      const fRow = el('div', undefined, 'gf-tr-fotos-row');
      const addPlus = el('button', undefined, 'gf-tr-add-foto');
      addPlus.type = 'button';
      addPlus.append(el('strong', '+'), el('span', 'Galeria'));
      addPlus.onclick = () => fInp.click();
      const paintPrev = () => {
        fRow.replaceChildren();
        newImgs.forEach((imObj, idx) => {
          const box = el('div', undefined, 'gf-thumb-edit');
          const im = el('img'); im.src = imObj.data; im.alt = imObj.name;
          const rm = btn('✕', () => { newImgs.splice(idx, 1); paintPrev(); }, 'gf-thumb-rm');
          rm.setAttribute('aria-label', 'Remover foto');
          box.append(im, rm);
          fRow.append(box);
        });
        if (newImgs.length < 6) fRow.append(addPlus);
      };
      fInp.onchange = async () => {
        newImgs = [...newImgs, ...(await readImageFiles(fInp.files, 6 - newImgs.length))].slice(0, 6);
        fInp.value = '';
        paintPrev();
      };
      paintPrev();
      paintVegAudio();

      const shareVegLbl = el('label', undefined, 'gf-share-chk');
      const shareVegChk = Object.assign(el('input'), { type: 'checkbox', checked: true });
      shareVegLbl.append(shareVegChk, el('span', '📢 Compartilhar em Explorar e Localização no Feed'));

      const sub = el('button', undefined, 'gf-veg-submit');
      sub.type = 'submit';
      sub.append(el('strong', '💾 SALVAR MARCAÇÃO NO MAPA'), el('small', 'Salva no celular mesmo sem internet'));

      form.append(hd, tRow, iNome, iEsp, tDesc, mediaLbl, mediaRow, fInp, fRow, audPrev, shareVegLbl, sub);
      form.onsubmit = async e => {
        e.preventDefault();
        if (!newCoord) { toast('Toque no mapa ou clique em GPS para marcar o local da planta/árvore.', true); return; }
        if (vegRecActive) stopVegRec();
        sub.disabled = true;
        try {
          const res = await apiPost({
            action: 'guardiao_vegetacao_create',
            tipo: newTipo, nome: iNome.value.trim(), especie: iEsp.value.trim(), descricao: tDesc.value.trim(),
            latitude: newCoord.lat, longitude: newCoord.lng,
            shareFeed: shareVegChk.checked,
            images: newImgs,
            ...(vegAudioPayload ? { audio: vegAudioPayload } : {})
          });
          if (res?.guardiao) data = res.guardiao;
          newCoord = null; newImgs = []; vegAudioPayload = null;
          selectedVegId = res?.vegetacaoId || '';
          toast(shareVegChk.checked ? 'Marcação salva no mapa e publicada em Explorar/Localização!' : 'Marcação salva no mapa!');
          render();
        } catch (err) { toast(err.message, true); sub.disabled = false; }
      };
      aside.append(form);
      return;
    }

    const sel = (data.vegetacao || []).find(v => v.id === selectedVegId);
    if (sel) {
      const box = el('div', undefined, 'gf-tr-card');
      const top = el('div', undefined, 'gf-tr-top');
      top.append(gfAuthorChip(sel, sel.createdAt));
      top.append(btn('✕ Fechar', () => { selectedVegId = ''; paintAside(); }, 'preview-secondary cx-mini-btn'));
      box.append(top);
      box.append(el('strong', `${sel.tipo === 'arvore' ? '🌳' : '🌿'} ${sel.nome}`, 'gf-tr-title'));
      if (sel.especie) box.append(el('small', sel.especie, 'gf-meta'));
      if (sel.descricao) box.append(el('p', sel.descricao, 'gf-tr-desc'));
      if (sel.imagens?.length) {
        const imgs = el('div', undefined, 'gf-thumbs');
        sel.imagens.forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = sel.nome; a.append(im); imgs.append(a); });
        box.append(imgs);
      }
      if (sel.audio) {
        const aud = el('audio', undefined, 'gf-den-audio-player');
        aud.controls = true; aud.preload = 'none'; aud.src = sel.audio;
        box.append(aud);
      }

      // Comentários da comunidade (com foto de perfil de quem comentou)
      const cSec = el('div', undefined, 'gf-veg-chat');
      const totalCmt = sel.comentariosTotal ?? (sel.comentarios || []).length;
      cSec.append(el('div', `COMENTÁRIOS DA COMUNIDADE (${totalCmt})`, 'gf-col-sec-lbl'));
      const cForm = el('form', undefined, 'gf-cmt-form');
      const cInp = Object.assign(el('input'), { required: true, maxLength: 2000, placeholder: '+ Escrever comentário ou saber tradicional…' });
      const cSub = el('button', 'Enviar', 'gf-veg-send-btn'); cSub.type = 'submit';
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
      if (!(sel.comentarios || []).length) cSec.append(el('p', 'Ninguém comentou ainda. Compartilhe seu saber sobre esta planta/árvore.', 'gf-meta'));
      (sel.comentarios || []).forEach(c => {
        const ci = el('div', undefined, 'gf-tr-cmt');
        const ch = el('div', undefined, 'gf-tr-cmt-head');
        ch.append(gfAuthorChip(c, c.createdAt));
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
      box.append(cSec);

      const vFoot = el('div', undefined, 'gf-tr-foot');
      vFoot.append(btn('🗺️ Ver no Guardião', () => {
        tab = 'mapa';
        render();
        setTimeout(() => {
          document.querySelector('.gf-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          if (mapApi?.focusVegetacao) mapApi.focusVegetacao(sel);
          else mapApi?.flyTo(sel.latitude, sel.longitude, 9);
        }, 140);
      }, 'opy-primary cx-mini-btn'));
      const vGps = el('a', '🧭 Abrir no GPS', 'preview-secondary cx-mini-btn');
      vGps.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sel.latitude)},${encodeURIComponent(sel.longitude)}`;
      vGps.target = '_blank'; vGps.rel = 'noopener noreferrer';
      vFoot.append(vGps);
      if (sel.canDelete) {
        vFoot.append(btn('Excluir', async () => {
          if (!confirm(`Excluir "${sel.nome}"?`)) return;
          try { const r = await apiPost({ action: 'guardiao_vegetacao_delete', id: sel.id }); if (r?.guardiao) data = r.guardiao; selectedVegId = ''; toast('Marcação excluída.'); render(); } catch (err) { toast(err.message, true); }
        }, 'preview-secondary cx-mini-btn'));
      }
      box.append(vFoot);
      aside.append(box);
      return;
    }

    aside.append(el('div', `MARCAÇÕES RECENTES (${data.stats?.vegetacaoTotal ?? (data.vegetacao || []).length})`, 'gf-col-sec-lbl'));
    if (!(data.vegetacao || []).length) {
      const emp = el('div', undefined, 'gf-veg-empty');
      emp.append(
        el('strong', '🌿 Nenhuma árvore ou vegetação marcada ainda'),
        el('p', 'Toque no mapa acima ou clique em "MARCAR ONDE ESTOU (GPS)" para registrar a primeira espécie.')
      );
      aside.append(emp);
    } else {
      const list = el('div', undefined, 'gf-tr-list');
      (data.vegetacao || []).forEach(v => {
        const card = el('article', undefined, 'gf-tr-card');
        const top = el('div', undefined, 'gf-tr-top');
        top.append(gfAuthorChip(v, v.createdAt));
        top.append(el('span', `💬 ${v.comentariosTotal ?? (v.comentarios || []).length}`, 'gf-st-pill'));
        card.append(top);
        card.append(
          el('strong', `${v.tipo === 'arvore' ? '🌳' : '🌿'} ${v.nome}`, 'gf-tr-title'),
          el('small', `${v.especie || (v.tipo === 'arvore' ? 'Árvore' : 'Vegetação / Planta')} · ${v.latitude.toFixed(3)}°, ${v.longitude.toFixed(3)}°`, 'gf-meta')
        );
        if (v.descricao) card.append(el('p', v.descricao.slice(0, 180), 'gf-tr-desc'));
        if (v.imagens?.length) {
          const imgs = el('div', undefined, 'gf-thumbs');
          v.imagens.slice(0, 4).forEach(u => { const a = el('a'); a.href = u; a.target = '_blank'; const im = el('img'); im.src = u; im.alt = v.nome; a.append(im); imgs.append(a); });
          card.append(imgs);
        }
        if (v.audio) {
          const aud = el('audio', undefined, 'gf-den-audio-player');
          aud.controls = true; aud.preload = 'none'; aud.src = v.audio;
          card.append(aud);
        }
        const foot = el('div', undefined, 'gf-tr-foot');
        foot.append(btn('🗺️ Ver no Guardião', () => {
          tab = 'mapa';
          render();
          setTimeout(() => {
            document.querySelector('.gf-stage')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (mapApi?.focusVegetacao) mapApi.focusVegetacao(v);
            else mapApi?.flyTo(v.latitude, v.longitude, 9);
          }, 140);
        }, 'opy-primary cx-mini-btn'));
        const gA = el('a', '🧭 Abrir no GPS', 'preview-secondary cx-mini-btn');
        gA.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.latitude)},${encodeURIComponent(v.longitude)}`;
        gA.target = '_blank'; gA.rel = 'noopener noreferrer';
        foot.append(gA);
        foot.append(btn(`💬 Saberes (${v.comentariosTotal ?? (v.comentarios || []).length})`, () => {
          selectedVegId = v.id;
          vMap?.flyTo(v.latitude, v.longitude, 0.22);
          paintAside();
        }, 'preview-secondary cx-mini-btn'));
        card.append(foot);
        list.append(card);
      });
      aside.append(list);
      if (data.paginacao?.vegetacao?.hasMore) {
        const pv = data.paginacao.vegetacao;
        aside.append(btn(`Carregar mais marcações (${Math.max(0, (pv.total || 0) - ((pv.pagina || 1) * (pv.porPagina || 0)))} restantes)`, () => loadMore(), 'preview-secondary gf-load-more'));
      }
    }
  };
  paintAside();

  body.append(topActs, mapCard, aside);
  shell.append(head, note, body);
  host.append(shell);
}

/* ==================== ABA 5 (ADMIN / LIDERANÇA / MODERADOR): CURADORIA, TERRAS INDÍGENAS & POVOS ==================== */
function renderCuradoriaTab(host) {
  if (!data.isAdmin) { host.append(el('p', 'Acesso restrito à curadoria autorizada.', 'pf-empty')); return; }
  const gr = data.guardiaoRole || { role: 'admin_geral', isGeneralAdmin: true, permissoes: {} };
  const isGeneral = !!gr.isGeneralAdmin;
  const perms = gr.permissoes || {};
  const canTerras = isGeneral || gr.role === 'lideranca' || perms.demarcacaoPropria === true;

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

  if (adminSub === 'denuncias' && data.vaultUnlocked === false) {
    const f = el('form', undefined, 'pf-card gf-admin-card');
    const senha = el('input'); senha.type = 'password'; senha.autocomplete = 'current-password'; senha.placeholder = 'Digite sua senha atual do Etnias'; senha.setAttribute('aria-label', 'Senha atual');
    const codigo = data.hasTotp ? el('input') : null;
    if (codigo) { codigo.inputMode = 'numeric'; codigo.maxLength = 10; codigo.placeholder = 'Ou código 2FA'; codigo.setAttribute('aria-label', 'Código 2FA'); }
    const abrir = el('button', '🔓 Desbloquear curadoria por 15 min', 'opy-primary cx-mini-btn'); abrir.type = 'submit';
    f.append(el('strong', '🔒 Cofre de curadoria trancado'), el('p', 'Confirme sua senha para ver as denúncias sigilosas.', 'gf-meta'), senha, ...(codigo ? [codigo] : []), abrir);
    f.onsubmit = async e => {
      e.preventDefault(); abrir.disabled = true;
      try { await apiPost({ action: 'guardiao_vault_unlock', password: senha.value, code: codigo?.value.trim() || '' }); await reload(); }
      catch (err) { toast(err.message, true); abrir.disabled = false; }
    };
    host.append(f);
  } else if (adminSub === 'denuncias') {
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
function gfSvg(markup, cls = 'gf-v2-svg') {
  const wrap = el('span', undefined, cls);
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = markup;
  return wrap;
}

const GF_ICONS = {
  alertBadge: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5L21 19.5H3L12 3.5Z" fill="#c93f32"/><path d="M12 9.5v4.5M12 16.8h.01" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/></svg>',
  mapBadge: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13z" fill="#c88a3b"/><path d="M9 4.5v13M15 6.5v13" stroke="#fff8ee" stroke-width="1.5"/></svg>',
  mapWhite: '<svg viewBox="0 0 24 24" fill="none"><path d="M3 6.2l6-2.2 6 2.2 6-2.2v13.8l-6 2.2-6-2.2-6 2.2V6.2z" fill="#fff"/><path d="M9 4v13.8M15 6.2V20" stroke="#3b844e" stroke-width="1.6"/></svg>',
  sirenWhite: '<svg viewBox="0 0 24 24" fill="none"><path d="M7 16a5 5 0 0110 0v2H7v-2z" fill="#fff"/><rect x="5" y="18" width="14" height="2.4" rx="1.2" fill="#fff"/><path d="M12 3v3M5.6 6.2l2.1 2.1M18.4 6.2l-2.1 2.1M3 12h3M18 12h3" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  pinWhite: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.5c-4.1 0-7.5 3.3-7.5 7.4 0 5.3 7.5 11.6 7.5 11.6s7.5-6.3 7.5-11.6c0-4.1-3.4-7.4-7.5-7.4zm0 10.2a2.8 2.8 0 110-5.6 2.8 2.8 0 010 5.6z" fill="#fff"/></svg>',
  leafWhite: '<svg viewBox="0 0 24 24" fill="none"><path d="M19.5 4.5C13 4.5 6.5 7.8 5 15.5c-.4 2 .5 3.5 2.5 3.5 7.5 0 12-5.5 12-14.5z" fill="#fff"/><path d="M6.5 18.5c2.2-3 5.4-5.8 9.2-8.2" stroke="#256856" stroke-width="1.8" stroke-linecap="round"/></svg>',
  artMap: '<svg viewBox="0 0 64 52" fill="none"><path d="M4 13l18-6 20 6 18-6v32l-18 6-20-6-18 6V13z" fill="#e6f0d8" stroke="#224c2f" stroke-width="2.2" stroke-linejoin="round"/><path d="M22 7v32M42 13v32" stroke="#6aa06e" stroke-width="1.8"/><path d="M7 33c11-4 17-10 26-7s15 2 24-4" stroke="#7cb678" stroke-width="3" stroke-linecap="round"/><path d="M44 6c-5 0-9 4-9 9 0 6.5 9 14.5 9 14.5S53 21.5 53 15c0-5-4-9-9-9z" fill="#b49a52" stroke="#224c2f" stroke-width="2"/><circle cx="44" cy="15" r="3" fill="#fff"/></svg>',
  artAlert: '<svg viewBox="0 0 68 54" fill="none"><path d="M22 46c-8.5 0-14-6-14-14 0-6.5 4.2-11.8 8.2-16.5 1.8-2.1 3.4-5.4 4-8.5 4.6 3 7.8 8.2 8.2 13.2 1.8-1.8 3.2-4.6 3.5-7.4 4.2 3.8 6.8 9.2 6.8 14.8C38.7 39.2 31.6 46 22 46z" fill="#f7a93b" stroke="#6a1f16" stroke-width="2" stroke-linejoin="round"/><path d="M22 43c-4.2 0-7-2.9-7-6.8 0-3.4 2.4-6.4 5.2-8.7 1.4 2.2 2.4 3.5 3.6 4.7 1.4-1.2 2.3-2.5 2.7-4.1 1.8 2.2 2.8 4.8 2.8 7.5 0 4.2-3 7.4-7.3 7.4z" fill="#ffe17d"/><rect x="44" y="9" width="18" height="13" rx="3" fill="#fff" stroke="#6a1f16" stroke-width="1.8"/><circle cx="53" cy="15.5" r="3.2" fill="#c93f32"/><path d="M49 9l1.5-2.5h5L57 9" fill="#fff" stroke="#6a1f16" stroke-width="1.6" stroke-linejoin="round"/><rect x="50" y="27" width="6.5" height="11" rx="3.25" fill="#fff" stroke="#6a1f16" stroke-width="1.8"/><path d="M47 35a6.25 6.25 0 0012.5 0M53.25 41.5V46M49.5 46h7.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  artField: '<svg viewBox="0 0 68 54" fill="none"><path d="M6 43c12-4 22-4 32 0s16 4 24-2v7H6v-5z" fill="#6ab56b"/><path d="M26 48c3-7 9-11 18-13 5-1.1 11-1.4 17-3.5v7.5c-7 2-12 2.2-17 3.8-5.5 1.7-9 4.5-10.5 7.2H26z" fill="#69a9d6" stroke="#2d4c2b" stroke-width="1.5"/><path d="M51 34V22" stroke="#5d3b1e" stroke-width="3" stroke-linecap="round"/><circle cx="51" cy="18" r="8.5" fill="#6db458" stroke="#2d4c2b" stroke-width="1.8"/><path d="M24 9c-6.2 0-11.2 5-11.2 11.2 0 8 11.2 18.8 11.2 18.8s11.2-10.8 11.2-18.8C35.2 14 30.2 9 24 9z" fill="#d94a38" stroke="#4f2213" stroke-width="2"/><circle cx="24" cy="20" r="4.2" fill="#f7c873" stroke="#4f2213" stroke-width="1.6"/></svg>',
  artTree: '<svg viewBox="0 0 68 54" fill="none"><ellipse cx="34" cy="46" rx="22" ry="4.5" fill="#184739" opacity=".38"/><path d="M31 45V28h6v17h-6z" fill="#7c4e2a" stroke="#184739" stroke-width="1.8" stroke-linejoin="round"/><path d="M34 31l-7-5M34 34l7-4" stroke="#7c4e2a" stroke-width="2.6" stroke-linecap="round"/><circle cx="23" cy="23" r="10.5" fill="#78c47a" stroke="#184739" stroke-width="1.8"/><circle cx="45" cy="24" r="9.5" fill="#5fb06c" stroke="#184739" stroke-width="1.8"/><circle cx="34" cy="16" r="12" fill="#8fd684" stroke="#184739" stroke-width="1.8"/><circle cx="29" cy="15" r="2.2" fill="#f7c873"/><circle cx="40" cy="21" r="2.2" fill="#f7c873"/><circle cx="23" cy="24" r="2" fill="#f49d56"/></svg>',
  truck: '<svg viewBox="0 0 36 28" fill="none"><rect x="3" y="6" width="21" height="14" rx="2.5" fill="#d64538" stroke="#6a1f16" stroke-width="1.5"/><path d="M24 10h6.2l2.8 4.2V20H24V10z" fill="#f2d5cf" stroke="#6a1f16" stroke-width="1.5" stroke-linejoin="round"/><rect x="8.5" y="10" width="9" height="3" rx="1" fill="#fff"/><rect x="11.5" y="7.5" width="3" height="8" rx="1" fill="#fff"/><circle cx="10" cy="21" r="3.2" fill="#3b2f2a" stroke="#fff" stroke-width="1.2"/><circle cx="27" cy="21" r="3.2" fill="#3b2f2a" stroke="#fff" stroke-width="1.2"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none"><path d="M6.6 3.5h3.1l1.4 4.1-2 1.8a12.4 12.4 0 005.5 5.5l1.8-2 4.1 1.4v3.1a2 2 0 01-2.2 2A15.6 15.6 0 014.6 5.7a2 2 0 012-2.2z" fill="#fff"/></svg>'
};

function render() {
  if (!data) return;
  const s = data.stats || {};
  const queue = loadOfflineQueue();
  const shell = el('div', undefined, 'gf-shell gf-v2');

  const scrollToStage = () => {
    requestAnimationFrame(() => {
      const st = root.querySelector('.gf-stage');
      if (st) st.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  // UTAC 044: o cartão tocado acende já; montar a tela nova (texto, ícones e mapa) fica para depois dessa pintura.
  const goAndFocus = nextTab => {
    const changed = tab !== nextTab;
    actions.querySelectorAll('.gf-v2-action').forEach(b => {
      const on = b.dataset.tab === nextTab;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const pedido = ++goPedido;
    requestAnimationFrame(() => setTimeout(() => {
      if (pedido !== goPedido) return;
      go(nextTab);
      if (!changed || nextTab !== 'mapa') scrollToStage();
    }, 0));
  };

  // Hero territorial soberano (estilo verde floresta + grafismo indígena)
  const hero = el('header', undefined, 'gf-hero gf-v2-hero');
  const heroCopy = el('div', undefined, 'gf-hero-copy');
  heroCopy.append(
    el('span', 'GUARDIÃO DA FLORESTA', 'gf-v2-kicker'),
    el('span', 'Tecnologia Territorial Indígena', 'gf-v2-subkicker'),
    el('h1', 'Onde o mapa do Estado não vê, o nosso mapa denuncia.')
  );
  hero.append(heroCopy);

  // 2 cards brancos de métricas (Denúncias no mapa + Terras indígenas)
  const metrics = el('section', undefined, 'gf-v2-metrics');
  metrics.setAttribute('aria-label', 'Indicadores territoriais');
  const mkMetric = (val, lbl, iconKey, tone, targetTab) => {
    const card = el('button', undefined, `gf-v2-metric is-${tone}`);
    card.type = 'button';
    card.onclick = () => goAndFocus(targetTab);
    card.append(
      gfSvg(GF_ICONS[iconKey], 'gf-v2-metric-ic'),
      (() => {
        const txt = el('span', undefined, 'gf-v2-metric-txt');
        txt.append(el('strong', String(val)), el('span', lbl));
        return txt;
      })()
    );
    return card;
  };
  metrics.append(
    mkMetric(s.denunciasPublicas || 0, 'Denúncias no mapa', 'alertBadge', 'danger', 'mapa'),
    mkMetric(s.terrasTotal || 0, 'Terras indígenas', 'mapBadge', 'ochre', 'mapa')
  );

  // 3 cartões grandes de ação rápida (Mapa, Denunciar, Coletar no Campo)
  const actions = el('nav', undefined, 'gf-v2-actions');
  actions.setAttribute('aria-label', 'Ações principais do Guardião da Floresta');
  const mkAction = (id, tone, leftIcon, title, desc, rightArt) => {
    const b = el('button', undefined, `gf-v2-action is-${tone}` + (tab === id ? ' is-on' : ''));
    b.type = 'button';
    b.dataset.tab = id;
    b.setAttribute('aria-current', tab === id ? 'page' : 'false');
    b.onclick = () => goAndFocus(id);
    const copy = el('span', undefined, 'gf-v2-action-copy');
    copy.append(el('strong', title), el('small', desc));
    b.append(
      gfSvg(GF_ICONS[leftIcon], 'gf-v2-action-ic'),
      copy,
      gfSvg(GF_ICONS[rightArt], 'gf-v2-action-art')
    );
    return b;
  };
  actions.append(
    mkAction('mapa', 'green', 'mapWhite', 'VER O MAPA DO TERRITÓRIO', 'Ver terras, denúncias e caminhos', 'artMap'),
    mkAction('denunciar', 'red', 'sirenWhite', 'DENUNCIAR PERIGO (Urgente)', 'Fogo, invasão, desmatamento · Gravar áudio ou foto', 'artAlert'),
    mkAction('coleta', 'ochre', 'pinWhite', `COLETAR NO CAMPO${queue.length ? ` (${queue.length})` : ' (Funciona Sem Internet)'}`, 'Marcar nascente, aldeia, trilha, árvore', 'artField'),
    mkAction('vegetacao', 'teal', 'leafWhite', `VEGETAÇÃO & ÁRVORES${s.vegetacaoTotal ? ` (${s.vegetacaoTotal})` : ''}`, 'Espécies, medicinais, frutíferas e saberes', 'artTree')
  );

  // UTAC 038 (G-08/R7): aviso de emergência visível na tela do Guardião (com atalho tel:193).
  const emergencia = el('div', undefined, 'gf-emergencia gf-v2-emergencia');
  emergencia.setAttribute('role', 'note');
  const emBody = el('div', undefined, 'gf-v2-emerg-copy');
  emBody.append(
    el('strong', 'EMERGÊNCIA: Ligue 193'),
    el('span', '(Bombeiros 193 · Prevfogo/IBAMA — não substitui os órgãos oficiais)')
  );
  const call193 = el('a', undefined, 'gf-v2-emerg-call');
  call193.href = 'tel:193';
  call193.setAttribute('aria-label', 'Ligar 193 Bombeiros e Prevfogo');
  call193.title = 'Ligar para 193 (Bombeiros / Prevfogo)';
  call193.append(gfSvg(GF_ICONS.phone, 'gf-v2-phone-ic'));
  emergencia.append(gfSvg(GF_ICONS.truck, 'gf-v2-truck-ic'), emBody, call193);

  // Banner offline se houver itens pendentes ou sem rede
  const topBlocks = [hero, metrics, actions, emergencia];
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
    topBlocks.push(off);
  }
  shell.append(...topBlocks);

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
let pendingDeepFocus = null;
function applyHashTarget() {
  const raw = location.hash.replace('#', '');
  if (raw.startsWith('denuncia=')) {
    tab = 'mapa';
    pendingDeepFocus = { kind: 'denuncia', id: decodeURIComponent(raw.slice(9)) };
    return;
  }
  if (raw.startsWith('ponto=')) {
    tab = 'coleta';
    coletaSub = 'ponto';
    pendingDeepFocus = { kind: 'ponto', id: decodeURIComponent(raw.slice(6)) };
    return;
  }
  if (raw.startsWith('trilha=')) {
    tab = 'coleta';
    coletaSub = 'trilha';
    pendingDeepFocus = { kind: 'trilha', id: decodeURIComponent(raw.slice(7)) };
    return;
  }
  if (raw.startsWith('vegetacao=')) {
    tab = 'vegetacao';
    const vid = decodeURIComponent(raw.slice(10));
    selectedVegId = vid;
    pendingDeepFocus = { kind: 'vegetacao', id: vid };
    return;
  }
  if (raw) tab = raw;
}
function runPendingDeepFocus() {
  if (!pendingDeepFocus || !data) return;
  const f = pendingDeepFocus;
  pendingDeepFocus = null;
  if (f.kind === 'denuncia') {
    const d = (data.denuncias || []).find(x => x.id === f.id);
    if (d) {
      setTimeout(() => {
        const card = document.querySelector(`[data-denuncia-id="${CSS.escape(f.id)}"]`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.style.outline = '2.5px solid #c43e22';
        }
      }, 220);
    }
  } else if (f.kind === 'ponto') {
    setTimeout(() => {
      const card = document.querySelector(`[data-ponto-id="${CSS.escape(f.id)}"]`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.style.outline = '2.5px solid #c97a2b';
        const det = card.querySelector('details.gf-tr-chat');
        if (det) det.open = true;
      }
    }, 180);
  } else if (f.kind === 'trilha') {
    setTimeout(() => {
      const card = document.querySelector(`[data-trilha-id="${CSS.escape(f.id)}"]`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.style.outline = '2.5px solid #1f6f52';
        const det = card.querySelector('details.gf-tr-chat');
        if (det) det.open = true;
      }
    }, 180);
  } else if (f.kind === 'vegetacao') {
    const v = (data.vegetacao || []).find(x => x.id === f.id);
    if (v) {
      selectedVegId = v.id;
      setTimeout(() => {
        document.querySelector('.gf-veg-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 180);
    }
  }
}
window.addEventListener('hashchange', () => {
  goPedido++;
  applyHashTarget();
  render();
  runPendingDeepFocus();
});

applyHashTarget();
root.replaceChildren(el('p', 'Carregando mapa territorial do Guardião da Floresta…', 'pf-empty'));

reload().then(() => runPendingDeepFocus());
})();
