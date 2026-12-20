// Tela "Criar" em tela cheia: câmera com os modos Momento · Publicação · Story · Live.
// No modo Momento: gravação com 1 toque para iniciar e 1 toque para parar (com opção de segurar),
// alternância entre câmera frontal e traseira, câmera nativa do aparelho, cronômetro até 4 minutos,
// pré-visualização preservando orientação vertical (9:16) e horizontal (16:9), e envio fragmentado
// com retomada automática + compressão no motor central (window.OpyUploader + video-worker).
(function () {
'use strict';
const S = window.OpyShared, L = () => window.OpyLive;
const dlg = document.getElementById('opy-creator');
if (!S || !dlg) return;
const { $, all, make, change, toast, showError, startCamera, stopCamera } = S;
const HOLD_MS = 280;
const el = id => document.getElementById(id);
const video = el('creator-preview'), review = el('creator-review'), msg = el('creator-camera-msg');
const shutter = el('creator-shutter'), sendBtn = el('creator-send'), caption = el('creator-caption'), title = el('creator-title');
const textArea = el('creator-text'), status = el('creator-status');
const recHud = el('creator-rec-hud'), recClockEl = el('creator-rec-clock'), recCancelBtn = el('creator-rec-cancel');
const recStyleBtn = el('creator-rec-style'), nativeCamBtn = el('creator-native-cam'), nativeFileInp = el('creator-native-file');
const zoomBar = el('creator-zoom-bar'), zoomOutBtn = el('creator-zoom-out'), zoomInBtn = el('creator-zoom-in');
const zoomWideBtn = el('creator-zoom-wide'), zoom1xBtn = el('creator-zoom-1x'), zoom2xBtn = el('creator-zoom-2x'), zoomValEl = el('creator-zoom-val');
const reviewMeta = el('creator-review-meta');
const uploadBox = el('creator-upload'), uploadBar = el('creator-upload-bar'), uploadLabel = el('creator-upload-label'), uploadCancelBtn = el('creator-upload-cancel');

let mode = 'story', step = 'camera', file = null, fileInfo = null, previewObjectUrl = '';
let gallery = [], recorder = null, recTimer = 0, recTick = 0, recStartAt = 0, recCancelled = false;
let holdTimer = 0, pressAt = 0, recStyle = 'tap', uploadAbort = null;
let zoomState = { supported: false, min: 1, max: 3, step: 0.2, value: 1, wideFit: true };
const moved = [];

const say = t => { if (status) status.textContent = t; };
const maxMomentosSec = () => Math.min(S.maxVideoSecNow ? S.maxVideoSecNow() : 240, 240);
const maxVideoMb = () => (S.maxVideoMbNow ? S.maxVideoMbNow() : 2048);
const maxRecSecForMode = () => (mode === 'story' ? Math.min(maxMomentosSec(), 60) : maxMomentosSec());
const isVideo = f => (S.isVideoFile ? S.isVideoFile(f) : !!(f && (/^video\//i.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|3gp|avi)$/i.test(f.name || ''))));
const isImage = f => !!(f && (/^image\/(png|jpeg|jpg|gif|webp|heic|heif)$/i.test(f.type) || /\.(png|jpe?g|gif|webp|heic|heif)$/i.test(f.name || '')));
const fmtClock = sec => {
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

// Emojis na legenda e no story de texto (o mesmo seletor das publicações e do chat).
for (const input of [caption, textArea]) {
  if (!window.OpyEmoji?.toggle) break;
  const [btn, box] = window.OpyEmoji.toggle(input); btn.classList.add('cr-emoji-btn'); box.classList.add('cr-emoji-box');
  input.parentElement.append(btn, box);
}
const setStep = s => { step = s; dlg.dataset.step = s; };
const isLive = () => !!S.liveSession;
const isRecording = () => !!(recorder && recorder.state === 'recording');

function revokePreview() {
  if (previewObjectUrl) {
    try { URL.revokeObjectURL(previewObjectUrl); } catch {}
    previewObjectUrl = '';
  }
}

function paintRecStyle() {
  if (!recStyleBtn) return;
  const tap = recStyle === 'tap';
  recStyleBtn.textContent = tap ? '1 toque: iniciar/parar' : 'Segurar para gravar';
  recStyleBtn.setAttribute('aria-pressed', String(!tap));
  if (mode === 'momento') {
    shutter.setAttribute('aria-label', isRecording()
      ? 'Parar gravação do momento'
      : (tap ? 'Toque para iniciar a gravação do momento' : 'Segure para gravar o momento'));
  }
}

function paintFlipLabel() {
  const flipBtn = el('creator-flip');
  if (!flipBtn) return;
  const front = S.cameraFacing === 'user';
  flipBtn.setAttribute('aria-label', front ? 'Alternar para câmera traseira' : 'Alternar para câmera frontal');
  flipBtn.title = front ? 'Usar câmera traseira' : 'Usar câmera frontal';
}

function setUploadUi(visible, { percent = 0, label = '', busy = false } = {}) {
  if (!uploadBox) return;
  uploadBox.hidden = !visible;
  uploadBox.classList.toggle('is-busy', !!busy);
  if (uploadBar) uploadBar.style.width = Math.max(0, Math.min(100, percent)) + '%';
  if (uploadLabel) uploadLabel.textContent = label || '';
}

// ---------- zoom da câmera ----------
function paintZoomUi() {
  const mx = S.cameraFacing === 'user' ? -1 : 1;
  const visualScale = zoomState.supported ? 1 : Math.max(1, zoomState.value);
  video.style.setProperty('--cr-mx', String(mx));
  video.style.setProperty('--cr-z', String(visualScale));
  video.classList.toggle('is-mirror', S.cameraFacing === 'user');
  video.classList.toggle('is-wide', !!zoomState.wideFit);

  if (!zoomBar) return;
  const hasUltraWide = zoomState.supported && zoomState.min < 0.95;
  if (zoomWideBtn) {
    zoomWideBtn.textContent = hasUltraWide ? `${Number(zoomState.min.toFixed(1))}×` : 'Afastar';
    const wideActive = hasUltraWide ? zoomState.value <= zoomState.min + 0.08 : (zoomState.wideFit && zoomState.value <= zoomState.min + 0.08);
    zoomWideBtn.setAttribute('aria-pressed', String(wideActive));
  }
  if (zoom1xBtn) {
    const oneActive = !zoomWideBtn || zoomWideBtn.getAttribute('aria-pressed') !== 'true';
    zoom1xBtn.setAttribute('aria-pressed', String(oneActive && Math.abs(zoomState.value - 1) < 0.2));
  }
  if (zoom2xBtn) {
    zoom2xBtn.hidden = zoomState.max < 1.8;
    zoom2xBtn.setAttribute('aria-pressed', String(zoomState.value >= 1.8));
  }
  if (zoomValEl) {
    zoomValEl.textContent = zoomState.wideFit && !hasUltraWide && zoomState.value <= 1.05
      ? 'Amplo'
      : `${zoomState.value.toFixed(1)}×`;
  }
  if (zoomOutBtn) zoomOutBtn.disabled = zoomState.value <= zoomState.min + 0.02 && zoomState.wideFit;
  if (zoomInBtn) zoomInBtn.disabled = zoomState.value >= zoomState.max - 0.02;
}

async function applyZoom(nextVal, { wideFit } = {}) {
  const clamped = Math.max(zoomState.min, Math.min(zoomState.max, Number(nextVal) || zoomState.min));
  if (zoomState.supported && S.setCameraZoom) {
    const res = await S.setCameraZoom(clamped);
    zoomState.value = res.value;
  } else {
    zoomState.value = clamped;
  }
  if (typeof wideFit === 'boolean') zoomState.wideFit = wideFit;
  else if (zoomState.value > 1.08) zoomState.wideFit = false;
  paintZoomUi();
}

function syncCameraZoom() {
  const info = S.getCameraZoomInfo ? S.getCameraZoomInfo() : { supported: false, min: 1, max: 3, step: 0.2, value: 1 };
  zoomState = {
    supported: !!info.supported,
    min: info.supported ? info.min : 1,
    max: info.max || 3,
    step: info.step || 0.2,
    value: info.supported ? info.value : 1,
    // Inicia sempre com enquadramento aberto ("contain") para evitar que a câmera pareça exageradamente aproximada.
    wideFit: true
  };
  paintZoomUi();
}

zoomOutBtn?.addEventListener('click', () => {
  const delta = Math.max(zoomState.step, zoomState.value > 2 ? 0.5 : 0.25);
  if (zoomState.value <= zoomState.min + 0.05) {
    zoomState.wideFit = true;
    paintZoomUi();
    return;
  }
  const next = Math.max(zoomState.min, zoomState.value - delta);
  applyZoom(next, { wideFit: next <= 1.05 });
});
zoomInBtn?.addEventListener('click', () => {
  const delta = Math.max(zoomState.step, zoomState.value >= 2 ? 0.5 : 0.25);
  if (zoomState.wideFit && zoomState.value <= 1.02 && !(zoomState.supported && zoomState.min < 0.95)) {
    // Primeiro toque em "+" sai do modo amplo (contain) para preenchimento 1× antes de dar zoom extra.
    applyZoom(Math.min(zoomState.max, Math.max(1, zoomState.value)), { wideFit: false });
    return;
  }
  applyZoom(Math.min(zoomState.max, zoomState.value + delta), { wideFit: false });
});
zoomWideBtn?.addEventListener('click', () => {
  applyZoom(zoomState.min, { wideFit: true });
});
zoom1xBtn?.addEventListener('click', () => {
  applyZoom(Math.max(zoomState.min, Math.min(1, zoomState.max)), { wideFit: false });
});
zoom2xBtn?.addEventListener('click', () => {
  applyZoom(Math.min(zoomState.max, 2), { wideFit: false });
});

// Gesto de pinça com dois dedos direto na prévia da câmera para dar/retirar zoom suavemente.
(() => {
  const pts = new Map();
  let startDist = 0, startZoom = 1, pinching = false;
  const dist = () => {
    const p = [...pts.values()];
    return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  };
  video.addEventListener('pointerdown', e => {
    if (step !== 'camera') return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      pinching = true;
      startDist = Math.max(10, dist());
      startZoom = zoomState.value;
    }
  });
  video.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinching || pts.size < 2) return;
    const ratio = dist() / startDist;
    const target = startZoom * ratio;
    applyZoom(target, { wideFit: target <= zoomState.min + 0.05 });
  });
  const endPtr = e => { pts.delete(e.pointerId); if (pts.size < 2) pinching = false; };
  video.addEventListener('pointerup', endPtr);
  video.addEventListener('pointercancel', endPtr);
})();

// ---------- câmera ----------
async function openCamera() {
  msg.hidden = true;
  if (mode === 'live') return openLiveCamera();
  try { await startCamera(video, true); }
  catch (e) {
    try { await startCamera(video, false); } catch (err) {
      msg.textContent = err.message + ' Você ainda pode escolher da galeria ou usar a câmera nativa.';
      msg.hidden = false;
    }
  }
  syncCameraZoom();
  paintFlipLabel();
}
function closeCamera() { if (!isLive()) stopCamera(); }

// ---------- modos ----------
function setMode(next) {
  if (isLive() && next !== 'live') return;
  if (isRecording()) cancelRecording();
  if (mode === 'live' && next !== 'live') restoreLive();
  mode = next; dlg.dataset.mode = next; shutter.disabled = false;
  all('[data-cr-mode]', dlg).forEach(b => b.setAttribute('aria-current', String(b.dataset.crMode === next)));
  const titles = { momento: 'Novo Momento (até 4 min)', post: 'Nova publicação', story: 'Seu story', live: '' };
  el('creator-top-title').textContent = titles[next] ?? '';
  shutter.setAttribute('aria-label', next === 'live'
    ? 'Começar a live'
    : next === 'momento'
      ? (recStyle === 'tap' ? 'Toque para iniciar a gravação do momento' : 'Segure para gravar o momento')
      : 'Tirar foto (segure para gravar vídeo)');
  sendBtn.textContent = next === 'momento' ? 'Publicar Momento ›' : next === 'post' ? 'Publicar ›' : 'Seu story ›';
  caption.placeholder = next === 'momento' ? 'Escreva uma legenda e #hashtags para o momento…' : next === 'post' ? 'Escreva uma legenda…' : 'Adicionar legenda…';
  const fileInp = el('creator-file');
  if (fileInp) {
    fileInp.accept = next === 'momento'
      ? 'video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp,.avi'
      : 'image/png,image/jpeg,image/gif,image/webp,video/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp,.avi';
    fileInp.multiple = next === 'post';
  }
  paintRecStyle();
  discard(); openCamera();
}

// ---------- captura ----------
function discard() {
  revokePreview();
  file = null; fileInfo = null; frame = null; gallery = [];
  review.classList.remove('is-multi');
  delete review.dataset.orient;
  review.replaceChildren();
  if (reviewMeta) { reviewMeta.textContent = ''; reviewMeta.hidden = true; }
  caption.value = ''; textArea.value = '';
  setUploadUi(false);
  setStep(dlg.dataset.textMode === '1' ? 'text' : 'camera');
}

async function showReview(f) {
  const vid = isVideo(f);
  if (vid) {
    const limMb = maxVideoMb();
    const limSec = mode === 'story' ? Math.min(maxMomentosSec(), 60) : maxMomentosSec();
    if (f.size > limMb * 1024 * 1024) {
      const limTxt = limMb >= 1024 ? (limMb / 1024).toFixed(limMb % 1024 ? 1 : 0) + ' GB' : limMb + ' MB';
      showError(`Este vídeo excede o limite de ${limTxt}.`);
      return;
    }
    const info = S.inspectVideo ? await S.inspectVideo(f) : { duration: 0, width: 0, height: 0, orientation: '', poster: '' };
    if (info.duration && info.duration > limSec + 1) {
      const mins = Math.round(limSec / 60);
      showError(`Este vídeo tem ${S.clipClock ? S.clipClock(info.duration) : Math.round(info.duration) + ' s'}. O limite é de ${mins >= 1 ? mins + ' minutos' : limSec + ' segundos'}.`);
      return;
    }
    fileInfo = info;
  } else {
    fileInfo = null;
  }

  revokePreview();
  file = f;
  review.replaceChildren();
  delete review.dataset.orient;
  previewObjectUrl = URL.createObjectURL(f);

  const m = make(vid ? 'video' : 'img');
  m.src = previewObjectUrl;
  if (vid) {
    m.loop = true;
    m.controls = true;
    m.playsInline = true;
    m.setAttribute('playsinline', '');
    m.autoplay = true;
    if (fileInfo?.orientation) review.dataset.orient = fileInfo.orientation;
    m.addEventListener('loadedmetadata', () => {
      if (m.videoWidth && m.videoHeight) {
        const orient = m.videoHeight > m.videoWidth ? 'portrait' : 'landscape';
        review.dataset.orient = orient;
        if (fileInfo && !fileInfo.width) {
          fileInfo.width = m.videoWidth;
          fileInfo.height = m.videoHeight;
          fileInfo.orientation = orient;
        }
        paintReviewMeta(f, fileInfo);
      }
    }, { once: true });
    m.play().catch(() => { m.muted = true; m.play().catch(() => {}); });
  } else {
    m.alt = 'Prévia';
  }
  review.append(m);
  setStep('review');
  closeCamera();
  frame = null;
  if (mode === 'story' && !vid) m.addEventListener('load', () => enableFraming(m), { once: true });
  paintReviewMeta(f, fileInfo);
  say(vid ? 'Vídeo pronto para revisão e publicação.' : 'Foto pronta para enviar.');
}

function paintReviewMeta(f, info) {
  if (!reviewMeta) return;
  if (!f || !isVideo(f)) { reviewMeta.hidden = true; reviewMeta.textContent = ''; return; }
  const parts = [];
  if (info?.orientation === 'portrait') parts.push('Vertical 9:16');
  else if (info?.orientation === 'landscape') parts.push('Horizontal 16:9');
  if (info?.width && info?.height) {
    const shortSide = Math.min(info.width, info.height);
    parts.push(`${info.width}×${info.height}${shortSide > 1080 ? ' → 1080p' : ''}`);
  }
  if (info?.duration) parts.push(fmtClock(info.duration));
  if (window.OpyUploader) parts.push(window.OpyUploader.fmtSize(f.size));
  reviewMeta.textContent = parts.join(' · ') || 'Vídeo pronto · otimização automática';
  reviewMeta.hidden = false;
}

// Enquadrar a foto do story antes de publicar: arrastar move, pinça ou roda do mouse aproxima. Ao enviar, recorta o que está no quadro.
let frame = null;
function enableFraming(img) {
  frame = { img, s: 1, x: 0, y: 0 };
  const pts = new Map(); let last = null;
  const clamp = () => {
    const W = review.clientWidth, H = review.clientHeight, k = Math.max(W / img.naturalWidth, H / img.naturalHeight) * frame.s;
    const mx = Math.max(0, (img.naturalWidth * k - W) / 2), my = Math.max(0, (img.naturalHeight * k - H) / 2);
    frame.x = Math.min(mx, Math.max(-mx, frame.x)); frame.y = Math.min(my, Math.max(-my, frame.y));
    img.style.transform = `translate(-50%,-50%) translate(${frame.x}px,${frame.y}px) scale(${frame.s})`;
  };
  { const W = review.clientWidth, H = review.clientHeight, k0 = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    Object.assign(img.style, { inset: 'auto', left: '50%', top: '50%', width: img.naturalWidth * k0 + 'px', height: img.naturalHeight * k0 + 'px', maxWidth: 'none', objectFit: 'fill' }); clamp(); }
  const state = () => { const p = [...pts.values()]; return p.length > 1 ? { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2 } : { d: 0, cx: p[0].x, cy: p[0].y }; };
  img.style.touchAction = 'none'; img.style.cursor = 'grab';
  img.addEventListener('pointerdown', e => { img.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = state(); });
  img.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = state(); frame.x += now.cx - last.cx; frame.y += now.cy - last.cy;
    if (now.d && last.d) frame.s = Math.min(4, Math.max(1, frame.s * now.d / last.d));
    last = now; clamp();
  });
  const up = e => { pts.delete(e.pointerId); last = pts.size ? state() : null; };
  img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
  img.addEventListener('wheel', e => { e.preventDefault(); frame.s = Math.min(4, Math.max(1, frame.s * (e.deltaY < 0 ? 1.1 : 0.9))); clamp(); }, { passive: false });
  say('Arraste para enquadrar. Use dois dedos ou a roda do mouse para aproximar.');
}
async function framedFile() {
  if (!frame || (frame.s === 1 && !frame.x && !frame.y)) return file;
  const { img, s, x, y } = frame, W = review.clientWidth, H = review.clientHeight;
  if (!W || !H || !img.naturalWidth || !img.naturalHeight) return file;
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight) * s;
  const c = document.createElement('canvas'); c.width = 1080; c.height = Math.round(1080 * H / W);
  c.getContext('2d').drawImage(img, img.naturalWidth / 2 + (-W / 2 - x) / k, img.naturalHeight / 2 + (-H / 2 - y) / k, W / k, H / k, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
  return blob ? new File([blob], 'story.jpg', { type: 'image/jpeg' }) : file;
}

async function takePhoto() {
  if (!S.cameraStream) { el('creator-file').click(); return; }
  try { await showReview(await S.snapPhoto(video)); } catch (e) { showError(e.message); }
}

function stopRecTimers() {
  clearTimeout(recTimer); recTimer = 0;
  clearInterval(recTick); recTick = 0;
  if (recHud) recHud.hidden = true;
}

function startRecording() {
  if (isRecording()) return;
  if (!S.cameraStream) {
    if (mode === 'momento' && nativeFileInp) { nativeFileInp.click(); return; }
    takePhoto();
    return;
  }
  let recObj;
  try {
    recObj = S.createVideoRecorder
      ? S.createVideoRecorder(S.cameraStream, { videoBitsPerSecond: 4_500_000, audioBitsPerSecond: 128_000 })
      : { recorder: new MediaRecorder(S.cameraStream, { mimeType: S.recorderMime() || undefined }), mime: S.recorderMime() };
  } catch (err) {
    showError(err.message || 'Não foi possível gravar pelo navegador. Use a câmera nativa ou a galeria.');
    return;
  }
  const parts = [];
  const mime = recObj.mime || recObj.recorder.mimeType || 'video/webm';
  recCancelled = false;
  recorder = recObj.recorder;
  recorder.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
  recorder.onerror = () => {
    stopRecTimers();
    dlg.classList.remove('is-recording');
    recorder = null;
    paintRecStyle();
    showError('Falha durante a gravação. Tente novamente ou use a câmera nativa.');
  };
  recorder.onstop = () => {
    stopRecTimers();
    dlg.classList.remove('is-recording');
    const wasCancelled = recCancelled;
    recCancelled = false;
    const finalMime = (recorder?.mimeType || mime || '').toLowerCase();
    const isMp4 = finalMime.startsWith('video/mp4');
    const type = isMp4 ? 'video/mp4' : 'video/webm';
    recorder = null;
    paintRecStyle();
    if (wasCancelled) { say('Gravação cancelada.'); return; }
    const f = new File(parts, `momento-${Date.now()}.${isMp4 ? 'mp4' : 'webm'}`, { type });
    if (f.size > 64) showReview(f);
    else showError('Gravação muito curta. Tente gravar novamente.');
  };
  try {
    recorder.start(500);
  } catch (err) {
    recorder = null;
    showError(err.message || 'Não foi possível iniciar a gravação.');
    return;
  }
  const limitSec = maxRecSecForMode();
  recStartAt = Date.now();
  dlg.classList.add('is-recording');
  if (recHud) recHud.hidden = false;
  const paintClock = () => {
    const elapsed = (Date.now() - recStartAt) / 1000;
    if (recClockEl) recClockEl.textContent = `${fmtClock(elapsed)} / ${fmtClock(limitSec)}`;
  };
  paintClock();
  recTick = setInterval(paintClock, 250);
  paintRecStyle();
  say(mode === 'momento' && recStyle === 'tap' ? 'Gravando. Toque novamente para finalizar.' : 'Gravando.');
  recTimer = setTimeout(() => { if (isRecording()) stopRecording(); }, limitSec * 1000);
}

function stopRecording() {
  if (recorder && recorder.state === 'recording') {
    try { recorder.stop(); } catch {}
  }
}

function cancelRecording() {
  recCancelled = true;
  stopRecTimers();
  if (recorder && recorder.state === 'recording') {
    try { recorder.stop(); } catch {}
  } else {
    dlg.classList.remove('is-recording');
    recorder = null;
    paintRecStyle();
  }
}

let liveTapAt = 0;
shutter.addEventListener('pointerdown', e => {
  if (step !== 'camera') return;
  e.preventDefault();
  if (mode === 'live') { if (!isLive()) pressAt = performance.now(); return; }
  if (mode === 'momento' && recStyle === 'tap') {
    // 1 toque: inicia ou finaliza a gravação imediatamente
    if (isRecording()) stopRecording();
    else startRecording();
    return;
  }
  pressAt = performance.now();
  if (mode === 'momento' && recStyle === 'hold') {
    startRecording();
    return;
  }
  holdTimer = setTimeout(() => { holdTimer = 0; startRecording(); }, HOLD_MS);
});

const shutterUp = () => {
  if (step !== 'camera') return;
  if (mode === 'live') { if (!pressAt) return; pressAt = 0; liveTapAt = Date.now(); if (!isLive()) startLive(); return; }
  if (mode === 'momento' && recStyle === 'tap') return;
  if (!pressAt) return;
  pressAt = 0;
  if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; takePhoto(); }
  else stopRecording();
};
shutter.addEventListener('pointerup', shutterUp);
shutter.addEventListener('pointercancel', () => {
  clearTimeout(holdTimer); holdTimer = 0; pressAt = 0;
  if (mode !== 'live' && !(mode === 'momento' && recStyle === 'tap')) stopRecording();
});
shutter.addEventListener('click', e => {
  // Teclado (Enter/Espaço) ou toque caso pointerup tenha sido cancelado.
  if (mode === 'live' && step === 'camera') {
    if (!isLive() && Date.now() - liveTapAt > 400) startLive();
    return;
  }
  if (e.detail === 0 && step === 'camera') {
    if (mode === 'momento') { if (isRecording()) stopRecording(); else startRecording(); }
    else takePhoto();
  }
});

recCancelBtn?.addEventListener('click', () => cancelRecording());
recStyleBtn?.addEventListener('click', () => {
  if (isRecording()) return;
  recStyle = recStyle === 'tap' ? 'hold' : 'tap';
  paintRecStyle();
});
nativeCamBtn?.addEventListener('click', () => {
  if (isRecording()) return;
  nativeFileInp?.click();
});
nativeFileInp?.addEventListener('change', e => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  dlg.dataset.textMode = '';
  showReview(f);
});

// Várias fotos na publicação viram carrossel (até 10), como no Instagram; story e momento seguem com uma mídia.
function showGallery(files) {
  revokePreview();
  file = null; fileInfo = null; gallery = files; review.replaceChildren(); review.classList.add('is-multi');
  const counter = make('span', '1/' + files.length, 'cr-review-counter');
  const track = make('div', undefined, 'cr-review-track');
  for (const f of files) { const img = make('img'); img.src = URL.createObjectURL(f); img.alt = 'Prévia'; track.append(img); }
  track.addEventListener('scroll', () => { counter.textContent = (Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + 1) + '/' + files.length; }, { passive: true });
  review.append(track, counter); setStep('review'); closeCamera();
  say(files.length + ' fotos em carrossel. Deslize para conferir.');
}

el('creator-file').addEventListener('change', e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  const badExt = f => /\.(pdf|txt|docx?|xlsx?|pptx?|zip|rar|exe|msi|apk|html?|js|css|json|svg)$/i.test(f.name || '');
  const validMedia = f => !badExt(f) && (isImage(f) || isVideo(f) || (mode === 'momento' && (!f.type || f.type === 'application/octet-stream')));
  if (files.some(f => !validMedia(f))) {
    showError(mode === 'momento' ? 'Escolha um vídeo MP4, MOV, WebM, MKV ou gravado no celular.' : 'Escolha uma foto ou um vídeo.');
    return;
  }
  if (mode === 'momento' && isImage(files[0])) {
    showError('No modo Momento, selecione um vídeo (ou mude para Publicação/Story para fotos).');
    return;
  }
  dlg.dataset.textMode = '';
  if (files.length === 1) return showReview(files[0]);
  if (mode !== 'post') { showError('Este modo aceita um arquivo por vez.'); return; }
  if (files.length > 10) { showError('Escolha até 10 fotos por publicação.'); return; }
  if (files.some(f => !isImage(f))) { showError('No carrossel, todas precisam ser fotos.'); return; }
  showGallery(files);
});

el('creator-flip').addEventListener('click', async () => {
  if (isRecording()) {
    toast('Finalize ou cancele a gravação para trocar de câmera.');
    return;
  }
  S.cameraFacing = S.cameraFacing === 'environment' ? 'user' : 'environment';
  if (mode === 'live') { if (isLive()) return L().flipCamera(); return openLiveCamera(); }
  await openCamera();
  toast(S.cameraFacing === 'user' ? 'Câmera frontal ativada.' : 'Câmera traseira ativada.');
});

el('creator-text-mode').addEventListener('click', () => { closeCamera(); dlg.dataset.textMode = '1'; file = null; review.replaceChildren(); textArea.value = ''; sendBtn.disabled = true; setStep('text'); textArea.focus(); });
el('creator-write-post').addEventListener('click', () => { closeCreator(); window.OpyComposer?.open('text'); });
el('creator-retake').addEventListener('click', () => {
  if (uploadAbort) { try { uploadAbort.abort(); } catch {} uploadAbort = null; }
  dlg.dataset.textMode = ''; sendBtn.disabled = false; discard(); openCamera();
});
textArea.addEventListener('input', () => { sendBtn.disabled = !textArea.value.trim(); });

uploadCancelBtn?.addEventListener('click', () => {
  if (uploadAbort) {
    try { uploadAbort.abort(); } catch {}
  }
});

sendBtn.addEventListener('click', async () => {
  if (sendBtn.disabled) return;
  sendBtn.disabled = true;
  const label = sendBtn.textContent;
  sendBtn.textContent = 'Enviando…';
  try {
    const text = step === 'text' ? textArea.value.trim() : caption.value.trim();
    const isVidFile = file && isVideo(file);
    let uploadedMediaId = '';
    let media = null;
    let poster = null;

    if (isVidFile && window.OpyUploader) {
      uploadAbort = new AbortController();
      setUploadUi(true, { percent: 0, label: 'Preparando envio do vídeo…', busy: true });
      try {
        const upRes = await window.OpyUploader.uploadFile(file, {
          kind: 'video',
          context: mode === 'story' ? 'story' : 'momentos',
          chunkSize: S.state?.mediaLimits?.chunkSizeBytes,
          waitForReady: true,
          signal: uploadAbort.signal,
          onProgress: p => {
            setUploadUi(true, {
              percent: p.percent || 0,
              label: p.label || `Enviando… ${p.percent || 0}%`,
              busy: p.phase === 'init' || p.phase === 'validating' || p.phase === 'reconnecting'
            });
          }
        });
        uploadedMediaId = upRes.mediaId;
      } finally {
        uploadAbort = null;
      }
      if (fileInfo?.poster) poster = { name: 'capa.jpg', data: fileInfo.poster };
    } else if (file) {
      media = await S.readSlot(mode === 'story' ? await framedFile() : file);
    }

    const photos = [];
    for (const f of gallery) { const p = await S.readSlot(f, 900 * 1024); photos.push({ name: p.name, data: p.data }); }
    if (!uploadedMediaId && !media && !photos.length && !text) throw Error('Grave um vídeo, escolha da galeria ou escreva algo.');

    setUploadUi(!!uploadedMediaId, { percent: 100, label: 'Publicando no Etnias…', busy: true });
    if (mode === 'momento' || mode === 'post') {
      await change({
        action: 'publish',
        text,
        audience: 'public',
        communityId: '',
        ...(poster ? { poster } : {}),
        ...(uploadedMediaId ? { uploadedMediaId } : { media: media && { name: media.name, data: media.data } }),
        ...(photos.length ? { photos } : {}),
        file: null,
        location: ''
      });
    } else {
      await change({
        action: 'story_create',
        text,
        ...(uploadedMediaId ? { uploadedMediaId } : { media })
      });
    }
    setUploadUi(false);
    closeCreator();
    toast(mode === 'momento' ? 'Momento publicado.' : mode === 'post' ? 'Publicado.' : 'Story publicado por 24 horas.');
  } catch (e) {
    setUploadUi(false);
    if (e?.name === 'AbortError') toast('Envio cancelado.');
    else showError(e.message || 'Não foi possível concluir o envio.');
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = label;
  }
});

all('[data-cr-mode]', dlg).forEach(b => b.addEventListener('click', () => {
  if (b.dataset.crMode !== mode) { dlg.dataset.textMode = ''; setMode(b.dataset.crMode); }
}));

// ---------- live ----------
function liveParts() {
  const tools = el('creator-host-tools'), panel = el('creator-host-panel');
  return [['live-stage', dlg.querySelector('.cr-live-slot')], ['live-flip', tools], ['live-mic', tools], ['live-cam', tools], ['live-add', tools], ['live-stop', tools], ['live-host-panel', panel], ['live-status', panel]];
}
function borrowLive() {
  if (moved.length) return;
  for (const [id, target] of liveParts()) {
    const node = el(id); if (!node || !target) continue;
    const marker = document.createComment('creator:' + id); node.before(marker);
    target.append(node); moved.push([node, marker]);
  }
}
function restoreLive() {
  for (const [node, marker] of moved.splice(0)) marker.replaceWith(node);
  if (!isLive()) { stopCamera(); L()?.liveUi('idle'); }
}
async function stateReady(ms = 8000) { const end = Date.now() + ms; while (!S.state && Date.now() < end) await new Promise(r => setTimeout(r, 100)); return S.state; }
async function openLiveCamera() {
  shutter.disabled = true;
  await stateReady();
  if (!S.state?.liveEnabled) { msg.textContent = 'A transmissão ao vivo ainda não está ativa neste servidor.'; msg.hidden = false; return; }
  borrowLive();
  try {
    try { await startCamera(el('live-preview'), true); }
    catch { await startCamera(el('live-preview'), false); }
    L().liveUi('preview'); el('live-stage').hidden = false;
    shutter.disabled = false;
  } catch (e) { msg.textContent = e.message; msg.hidden = false; }
  paintFormat();
}
function paintFormat() { const f = L()?.format || 'portrait'; const b = el('creator-format'); b.textContent = f === 'portrait' ? '9:16' : '16:9'; b.setAttribute('aria-label', 'Formato da live: ' + (f === 'portrait' ? 'vertical 9:16' : 'horizontal 16:9')); dlg.dataset.format = f; }
el('creator-format').addEventListener('click', () => { if (isLive()) return; L().setFormat(L().format === 'portrait' ? 'landscape' : 'portrait'); paintFormat(); });
async function startLive() {
  shutter.disabled = true; msg.textContent = 'Conectando à live…'; msg.hidden = false; say('Conectando…');
  try {
    await L().goLive({ title: title.value, communityId: el('creator-audience').value });
    msg.hidden = true;
    setStep('live'); say('Você está ao vivo.');
    const watch = setInterval(() => { if (!isLive()) { clearInterval(watch); if (dlg.open && step === 'live') { closeCreator(true); toast('Live encerrada. A gravação fica na sua publicação.'); } } }, 1000);
  } catch (e) { msg.textContent = e.message; msg.hidden = false; say(''); showError(e.message); }
  finally { shutter.disabled = !S.state?.liveEnabled; }
}
function paintAudience() {
  const sel = el('creator-audience'); const joined = (S.state?.communities || []).filter(c => c.joined);
  sel.replaceChildren(new Option('Compartilhar com Todos', ''), ...joined.map(c => new Option('Comunidade: ' + c.name, c.id)));
}

// ---------- abrir e fechar ----------
function closeCreator(force) {
  if (isLive() && !force) { if (!confirm('Encerrar a live?')) return; L().endLive(); return; }
  if (uploadAbort) { try { uploadAbort.abort(); } catch {} uploadAbort = null; }
  cancelRecording();
  if (moved.length) restoreLive();
  closeCamera();
  revokePreview();
  setUploadUi(false);
  if (dlg.open) dlg.close();
}
el('creator-close').addEventListener('click', () => closeCreator());
dlg.addEventListener('cancel', e => { e.preventDefault(); closeCreator(); });
dlg.addEventListener('close', () => {
  document.documentElement.classList.remove('sv-lock');
  revokePreview();
  file = null; fileInfo = null; gallery = [];
  review.classList.remove('is-multi');
  delete review.dataset.orient;
  review.replaceChildren();
  title.value = '';
});
function open(next = 'story') {
  if (isLive()) next = 'live';
  document.documentElement.classList.add('sv-lock');
  if (!dlg.open) { dlg.showModal(); dlg.focus({ preventScroll: true }); }
  dlg.dataset.textMode = ''; sendBtn.disabled = false; setMode(next);
  stateReady().then(paintAudience);
}
window.OpyCreator = { open, close: closeCreator };
}());
