(() => {
'use strict';
// Chamadas 1:1 por WebRTC. Sinalização pela API (oferta/resposta SDP completas, sem trickle) com consulta periódica.
const node = (tag, text, cls) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; };
const svg = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };
const icons = {
  phone: 'M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  cam: 'M2 7h14v10H2zM16 10l6-4v12l-6-4',
  flip: 'M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2M20 4v5h-5M4 20v-5h5',
  link: 'M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 4.93M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L13 19.07',
  screen: 'M3 4h18v12H3zM8 20h8M12 16v4'
};
// MEGA-UTAC3 D: consulta ociosa (sem chamada) 3 s -> 15 s, temporário até o WebSocket (Pusher). Toque e chamada ativa não mudam.
const IDLE_POLL_MS = 15000;
let call = null, pc = null, local = null, camTrack1 = null, screenTrack1 = null, poller = 0, ringer = null, tick = 0, connectedAt = 0, disconnectTimer = 0, busy = false, facing = 'user';
const ui = {}, originalTitle = document.title;

// Consulta periódica (3 s) condicional: com a mesma ETag o servidor devolve 304 vazio e reaproveitamos a última resposta.
let lastCalls = null;
async function api(body, params = {}) {
  const url = '/api/community?' + new URLSearchParams({ view: 'calls', ...params });
  const prev = !body && lastCalls?.url === url ? lastCalls : null;
  const response = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : prev ? { headers: { 'If-None-Match': prev.etag } } : {}) });
  if (response.status === 304 && prev) return structuredClone(prev.json);
  const json = await response.json().catch(() => ({}));
  if (!body && response.ok && response.headers.get('ETag')) lastCalls = { url, etag: response.headers.get('ETag'), json: structuredClone(json) };
  if (!response.ok) throw Error(json.error || 'Não foi possível concluir a chamada.');
  return json;
}
function build() {
  if (ui.root) return;
  const root = node('dialog', undefined, 'call-screen'); root.id = 'call-screen'; root.setAttribute('aria-labelledby', 'call-name');
  const remote = node('video', undefined, 'call-remote'); remote.autoplay = true; remote.playsInline = true;
  const self = node('video', undefined, 'call-self'); self.autoplay = true; self.playsInline = true; self.muted = true;
  const audio = node('audio'); audio.autoplay = true;
  const top = node('div', undefined, 'call-top');
  const avatar = node('span', '', 'call-avatar'); avatar.setAttribute('aria-hidden', 'true');
  const name = node('h2', '', 'call-name'); name.id = 'call-name';
  const state = node('p', '', 'call-state'); state.setAttribute('role', 'status');
  top.append(avatar, name, state);
  const controls = node('div', undefined, 'call-controls');
  const control = (label, icon, cls, fn) => { const b = node('button', undefined, 'call-btn ' + cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(svg(icons[icon]), node('span', label)); b.onclick = fn; controls.append(b); return b; };
  ui.mute = control('Microfone', 'mic', 'is-toggle', toggleMic);
  ui.camera = control('Fechar câmera', 'cam', 'is-toggle', toggleCamera);
  ui.flip = control('Virar câmera', 'flip', 'is-toggle', flipCamera);
  ui.screen = control('Tela', 'screen', 'is-toggle', toggleScreen1to1);
  ui.decline = control('Recusar', 'phone', 'is-end', () => hangup('call_decline'));
  ui.accept = control('Atender', 'phone', 'is-accept', accept);
  ui.end = control('Encerrar', 'phone', 'is-end', () => hangup('call_end'));
  root.append(remote, self, audio, top, controls);
  // Esc não fecha a tela sem encerrar a chamada.
  root.addEventListener('cancel', e => { e.preventDefault(); });
  document.body.append(root);
  Object.assign(ui, { root, remote, self, audio, avatar, name, state });
}
function show(mode) {
  build();
  const video = call.kind === 'video';
  ui.root.dataset.mode = mode; ui.root.dataset.kind = call.kind;
  ui.name.textContent = call.peer.name; ui.avatar.textContent = call.peer.name.slice(0, 1).toLocaleUpperCase('pt-BR');
  ui.accept.hidden = ui.decline.hidden = mode !== 'incoming';
  ui.end.hidden = mode === 'incoming';
  ui.mute.hidden = mode === 'incoming';
  ui.camera.hidden = ui.flip.hidden = ui.screen.hidden = mode === 'incoming' || !video;
  if (mode === 'outgoing' || mode === 'connecting') {
    ui.mute.setAttribute('aria-pressed', 'false'); ui.mute.querySelector('span').textContent = 'Microfone';
    ui.camera.setAttribute('aria-pressed', 'false'); ui.camera.querySelector('span').textContent = 'Fechar câmera';
    ui.screen.setAttribute('aria-pressed', 'false'); ui.screen.querySelector('span').textContent = 'Tela';
  }
  ui.state.textContent = { incoming: video ? 'Chamada de vídeo' : 'Chamada de voz', outgoing: 'Chamando…', connecting: 'Conectando…', active: '' }[mode];
  if (!ui.root.open) ui.root.showModal();
  (mode === 'incoming' ? ui.accept : ui.end).focus();
}
function ring(kind) {
  stopRing();
  try {
    const ctx = new AudioContext(); const gain = ctx.createGain(); gain.gain.value = 0.06; gain.connect(ctx.destination);
    const beep = () => { [0, 0.45].forEach(at => { const o = ctx.createOscillator(); o.frequency.value = kind === 'incoming' ? 660 : 440; o.connect(gain); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + 0.3); }); if (kind === 'incoming') navigator.vibrate?.([300, 150, 300]); };
    beep(); const id = setInterval(beep, 2500); ringer = { ctx, id };
  } catch { /* sem áudio de toque: a tela continua visível */ }
}
function stopRing() { if (!ringer) return; clearInterval(ringer.id); ringer.ctx.close().catch(() => {}); ringer = null; navigator.vibrate?.(0); }
async function media(kind) {
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw Error('Este navegador não faz chamadas. Atualize o navegador ou use outro aparelho.');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: kind === 'video' ? { facingMode: facing, width: { ideal: 960 }, height: { ideal: 540 } } : false });
  } catch (e) {
    throw Error(e.name === 'NotAllowedError' ? 'Permita o microfone' + (kind === 'video' ? ' e a câmera' : '') + ' no navegador para fazer a chamada.' : e.name === 'NotFoundError' ? 'Nenhum microfone ou câmera encontrado neste aparelho.' : 'Não foi possível abrir o microfone ou a câmera.');
  }
}
function gathered(peer) {
  return new Promise(resolve => {
    if (peer.iceGatheringState === 'complete') return resolve();
    const done = () => { if (peer.iceGatheringState === 'complete') { clearTimeout(t); peer.removeEventListener('icegatheringstatechange', done); resolve(); } };
    const t = setTimeout(resolve, 3000);
    peer.addEventListener('icegatheringstatechange', done);
  });
}
const clock = () => { const s = Math.floor((Date.now() - connectedAt) / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function connect(iceServers) {
  pc = new RTCPeerConnection({ iceServers });
  camTrack1 = local.getVideoTracks()[0] || null;
  local.getTracks().forEach(track => pc.addTrack(track, local));
  pc.onicecandidate = e => {
    if (e.candidate && call?.id && window.OpyRealtime?.isConnected()) {
      api({ action: 'call_ice', callId: call.id, candidate: e.candidate.toJSON ? e.candidate.toJSON() : { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex } }).catch(() => {});
    }
  };
  pc.ontrack = e => {
    const stream = e.streams[0];
    if (call?.kind === 'video') { ui.remote.srcObject = stream; ui.remote.play?.().catch(() => {}); }
    else { ui.audio.srcObject = stream; ui.audio.play?.().catch(() => {}); }
  };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    const s = pc.connectionState;
    if (s === 'connected') {
      clearTimeout(disconnectTimer);
      if (!connectedAt) { connectedAt = Date.now(); stopRing(); show('active'); clearInterval(tick); tick = setInterval(() => { if (connectedAt && pc?.connectionState === 'connected') ui.state.textContent = clock(); }, 1000); }
      ui.state.textContent = clock();
    } else if (s === 'disconnected') {
      ui.state.textContent = 'Reconectando…'; clearTimeout(disconnectTimer);
      disconnectTimer = setTimeout(() => { if (pc && pc.connectionState !== 'connected') hangup('call_end', true); }, 10000);
    } else if (s === 'failed') hangup('call_end', true);
  };
  if (call.kind === 'video') ui.self.srcObject = local;
}
function teardown(message) {
  stopRing(); clearInterval(tick); clearTimeout(disconnectTimer);
  pc?.close(); pc = null;
  if (screenTrack1) { screenTrack1.onended = null; try { screenTrack1._cleanup?.(); } catch {} try { screenTrack1.stop(); } catch {} screenTrack1 = null; }
  if (camTrack1) { try { camTrack1.stop(); } catch {} camTrack1 = null; }
  local?.getTracks().forEach(t => t.stop()); local = null;
  if (ui.root) { ui.remote.srcObject = null; ui.self.srcObject = null; ui.self.classList.remove('is-screen', 'is-cam-off'); ui.audio.srcObject = null; }
  const ended = call; call = null; connectedAt = 0; document.title = originalTitle;
  if (ended?.id) window.OpyRealtime?.unsubscribeCall(ended.id);
  if (ui.root?.open) {
    if (message) { ui.root.dataset.mode = 'ended'; ui.state.textContent = message; [ui.accept, ui.decline, ui.mute, ui.camera, ui.flip, ui.screen, ui.end].forEach(b => { b.hidden = true; }); setTimeout(() => { if (!call && ui.root.open) ui.root.close(); }, 1800); }
    else ui.root.close();
  }
  if (ended) window.dispatchEvent(new CustomEvent('opy:call-ended', { detail: { id: ended.id } }));
  schedule();
}
const endMessages = { declined: 'Chamada recusada', missed: 'Ninguém atendeu', ended: 'Chamada encerrada', failed: 'A conexão caiu' };
async function hangup(action, failed = false) {
  if (!call) return;
  const current = call;
  teardown(failed ? endMessages.failed : current.role === 'caller' && current.status === 'ringing' ? 'Chamada cancelada' : endMessages.ended);
  if (current.id) await api({ action, callId: current.id, ...(failed ? { failed: true } : {}) }).catch(() => {});
}
function toggleMic() { const track = local?.getAudioTracks()[0]; if (!track) return; track.enabled = !track.enabled; ui.mute.setAttribute('aria-pressed', String(!track.enabled)); ui.mute.querySelector('span').textContent = track.enabled ? 'Microfone' : 'Sem som'; }
function toggleCamera() {
  const track = camTrack1 || local?.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  const off = !track.enabled;
  ui.camera.setAttribute('aria-pressed', String(off));
  ui.camera.querySelector('span').textContent = off ? 'Abrir câmera' : 'Fechar câmera';
  if (!screenTrack1) ui.self?.classList.toggle('is-cam-off', off);
}
async function requestDisplayStream() {
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'monitor', cursor: 'always' },
      audio: false,
      monitorTypeSurfaces: 'include',
      surfaceSwitching: 'include',
      selfBrowserSurface: 'exclude',
      preferCurrentTab: false
    });
  } catch (e) {
    if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') throw e;
    return await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  }
}
function pickMobileImageTrack() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) { reject(Object.assign(new Error('cancel'), { name: 'AbortError' })); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1280; canvas.height = 720;
        const ctx = canvas.getContext('2d');
        const draw = () => {
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
          const w = img.width * scale, h = img.height * scale;
          ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        };
        draw();
        if (typeof canvas.captureStream !== 'function') {
          URL.revokeObjectURL(url);
          reject(new Error('Navegador sem suporte a captura de tela ou imagem.'));
          return;
        }
        const stream = canvas.captureStream(5);
        const track = stream.getVideoTracks()[0];
        if (!track) { URL.revokeObjectURL(url); reject(new Error('Falha ao iniciar apresentação.')); return; }
        const timer = setInterval(draw, 1000);
        track._cleanup = () => { clearInterval(timer); URL.revokeObjectURL(url); };
        resolve({ track, mode: 'image' });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível abrir esta imagem.')); };
      img.src = url;
    };
    input.click();
  });
}
async function acquireShareTrack(statusEl) {
  if (typeof navigator.mediaDevices?.getDisplayMedia === 'function') {
    const disp = await requestDisplayStream();
    const track = disp.getVideoTracks()[0];
    return track ? { track, mode: 'screen' } : null;
  }
  if (statusEl) statusEl.textContent = 'Navegador mobile bloqueia captura da tela inteira — escolha um print ou imagem para apresentar…';
  return await pickMobileImageTrack();
}
async function stopScreen1to1() {
  if (!screenTrack1) return;
  const st = screenTrack1;
  screenTrack1 = null;
  st.onended = null;
  try { st._cleanup?.(); } catch {}
  try { st.stop(); } catch {}
  if (camTrack1 && camTrack1.readyState === 'live' && local) {
    await pc?.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(camTrack1).catch(() => {});
    for (const old of local.getVideoTracks()) if (old !== camTrack1) local.removeTrack(old);
    if (!local.getVideoTracks().includes(camTrack1)) local.addTrack(camTrack1);
    ui.self.srcObject = local;
    ui.self.classList.remove('is-screen');
    ui.self.classList.toggle('is-cam-off', !camTrack1.enabled);
  }
  if (ui.screen) { ui.screen.setAttribute('aria-pressed', 'false'); ui.screen.querySelector('span').textContent = 'Tela'; }
}
async function toggleScreen1to1() {
  if (!call || !local || call.kind !== 'video') return;
  if (screenTrack1) { await stopScreen1to1(); return; }
  try {
    const res = await acquireShareTrack(ui.state);
    if (!res?.track) return;
    const st = res.track;
    if (!camTrack1) camTrack1 = local.getVideoTracks()[0] || null;
    screenTrack1 = st;
    st.onended = () => { stopScreen1to1(); };
    await pc?.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(st).catch(() => {});
    for (const old of local.getVideoTracks()) if (old !== st) local.removeTrack(old);
    local.addTrack(st);
    ui.self.srcObject = local;
    ui.self.classList.add('is-screen');
    ui.self.classList.remove('is-cam-off');
    if (ui.screen) { ui.screen.setAttribute('aria-pressed', 'true'); ui.screen.querySelector('span').textContent = res.mode === 'image' ? 'Parar imagem' : 'Parar tela'; }
    if (res.mode === 'image') ui.state.textContent = 'Apresentando imagem (no celular o navegador bloqueia tela inteira).';
  } catch (e) {
    if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
      ui.state.textContent = e?.message || 'Não foi possível compartilhar a tela neste aparelho.';
    }
  }
}
async function flipCamera() {
  if (!local || call?.kind !== 'video' || screenTrack1) return;
  facing = facing === 'user' ? 'environment' : 'user';
  try {
    const next = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } })).getVideoTracks()[0];
    const old = camTrack1 || local.getVideoTracks()[0];
    camTrack1 = next;
    await pc?.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(next);
    if (old) { local.removeTrack(old); old.stop(); }
    local.addTrack(next); ui.self.srcObject = local;
  } catch { facing = facing === 'user' ? 'environment' : 'user'; }
}
async function start({ key, name, kind }) {
  if (call) throw Error('Você já está em uma chamada.');
  call = { id: '', kind, role: 'caller', status: 'ringing', peer: { key, name } };
  show('outgoing');
  try {
    const { iceServers } = await api();
    local = await media(kind);
    connect(iceServers);
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const result = await api({ action: 'call_start', toKey: key, kind, offer: { type: 'offer', sdp: pc.localDescription.sdp } });
    // Encerrada enquanto a oferta era enviada: avisa o servidor e para.
    if (!call) { if (result.call?.id) api({ action: 'call_end', callId: result.call.id }).catch(() => {}); return; }
    call = result.call;
    if (call?.id) window.OpyRealtime?.subscribeCall(call.id);
    ring('outgoing');
    schedule(1000);
  } catch (e) { teardown(e.message); throw e; }
}
async function accept() {
  if (!call || call.role !== 'callee' || busy) return;
  busy = true; stopRing(); show('connecting');
  try {
    const { iceServers } = await api();
    local = await media(call.kind);
    connect(iceServers);
    await pc.setRemoteDescription(call.offer);
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    const result = await api({ action: 'call_accept', callId: call.id, answer: { type: 'answer', sdp: pc.localDescription.sdp } });
    if (call) call.status = result.call?.status || 'active';
    schedule(2000);
  } catch (e) { const current = call; teardown(e.message); if (current) api({ action: 'call_end', callId: current.id, failed: true }).catch(() => {}); }
  finally { busy = false; }
}
async function poll() {
  if (busy) return;
  try {
    const { call: latest } = await api(null, call?.id ? { id: call.id } : {});
    if (!call) {
      // Chamada recebida em qualquer página do aplicativo.
      if (latest?.role === 'callee' && latest.status === 'ringing' && latest.offer) {
        call = latest;
        if (call.id) window.OpyRealtime?.subscribeCall(call.id);
        show('incoming'); ring('incoming'); document.title = '📞 ' + latest.peer.name;
      }
      return;
    }
    if (!call.id || !latest || latest.id !== call.id) return;
    if (['declined', 'missed', 'ended', 'failed'].includes(latest.status)) { teardown(call.role === 'callee' && latest.status === 'missed' ? 'Chamada perdida' : endMessages[latest.status]); return; }
    if (call.role === 'caller' && latest.status === 'active' && latest.answer && pc && !pc.currentRemoteDescription) {
      busy = true;
      try { stopRing(); show('connecting'); await pc.setRemoteDescription(latest.answer); call.status = 'active'; }
      finally { busy = false; }
    }
  } catch { /* rede instável: tenta de novo no próximo ciclo */ }
}
function schedule(ms) {
  clearTimeout(poller);
  // Com WebSocket ativo e sem chamada, desativa polling contínuo; religa automaticamente em fallback se desconectar.
  if (!ms && !call && window.OpyRealtime?.isConnected()) {
    poller = setTimeout(() => schedule(), 15000);
    return;
  }
  // Em chamada ou fallback: 1 a 2 s em chamada; sem chamada 15 s visível / 30 s segundo plano (UTAC 042.4 R18-A/R18-B; eram 3 s / 8 s).
  const wait = ms || (call ? (call.status === 'active' ? 2000 : 1000) : document.hidden ? 30000 : 15000);
  poller = setTimeout(async () => { if (call || !window.OpyRealtime?.isConnected()) await poll(); schedule(); }, wait);
}
window.addEventListener('beforeunload', e => { if (call?.status === 'active') { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('pagehide', () => {
  if (!call?.id) return;
  fetch('/api/community?view=calls', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: call.role === 'callee' && call.status === 'ringing' ? 'call_decline' : 'call_end', callId: call.id }) }).catch(() => {});
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !call) schedule(200); });

// ---------- Chamada em grupo (malha, até 6 pessoas) ----------
// Cada pessoa se liga direto às outras. Quem entra depois oferece a quem já estava; sinais (SDP completo) pela API.
let gc = null, gcPoll = 0, gcBeat = 0, gcBusy = false;
const gui = {};
async function gapi(body, params = {}) {
  const url = '/api/community?' + new URLSearchParams({ view: 'gcalls', ...params });
  const response = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(json.error || 'Não foi possível concluir a chamada em grupo.');
  return json;
}
function gbuild() {
  if (gui.root) return;
  const root = node('dialog', undefined, 'call-screen gcall-screen'); root.setAttribute('aria-labelledby', 'gcall-name');
  const top = node('div', undefined, 'call-top'); const name = node('h2', '', 'call-name'); name.id = 'gcall-name'; const st = node('p', '', 'call-state'); st.setAttribute('role', 'status'); top.append(name, st);
  const grid = node('div', undefined, 'gcall-grid');
  const controls = node('div', undefined, 'call-controls');
  const control = (label, icon, cls, fn) => { const b = node('button', undefined, 'call-btn ' + cls); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(svg(icons[icon]), node('span', label)); b.onclick = fn; controls.append(b); return b; };
  gui.mute = control('Microfone', 'mic', 'is-toggle', () => { const t = gc?.local.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; gui.mute.setAttribute('aria-pressed', String(!t.enabled)); gui.mute.querySelector('span').textContent = t.enabled ? 'Microfone' : 'Sem som'; });
  gui.camera = control('Câmera', 'cam', 'is-toggle', () => {
    const t = gc?.camTrack || gc?.local.getVideoTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    const off = !t.enabled;
    gui.camera.setAttribute('aria-pressed', String(off));
    gui.camera.querySelector('span').textContent = off ? 'Abrir câmera' : 'Fechar câmera';
    const selfTile = gui.grid?.querySelector('[data-key="self"]');
    if (selfTile && !gc?.screenTrack) {
      selfTile.classList.toggle('is-cam-off', off);
      const cap = selfTile.querySelector('figcaption');
      if (cap) cap.textContent = off ? 'Você (Câmera fechada)' : 'Você';
    }
  });
  gui.screen = control('Tela', 'screen', 'is-toggle', () => toggleGroupScreenShare());
  gui.invite = control('Convidar', 'link', 'is-toggle', () => shareGroupInvite());
  control('Sair', 'phone', 'is-end', () => leaveGroup());
  root.append(top, grid, controls); root.addEventListener('cancel', e => e.preventDefault());
  document.body.append(root); Object.assign(gui, { root, name, st, grid });
}
function tile(key, name, stream, self) {
  let t = gui.grid.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!t) {
    t = node('figure', undefined, 'gcall-tile' + (self ? ' is-self' : '')); t.dataset.key = key;
    const v = node('video'); v.autoplay = true; v.playsInline = true; v.muted = !!self;
    t.append(v, node('figcaption', self ? 'Você' : name)); gui.grid.append(t);
  }
  const v = t.querySelector('video'); if (stream && v.srcObject !== stream) { v.srcObject = stream; v.play?.().catch(() => {}); }
  gui.grid.dataset.count = String(gui.grid.children.length);
  return t;
}
function dropPeer(key) {
  const p = gc?.peers.get(key); if (!p) return;
  p.pc.close(); gc.peers.delete(key); gui.grid.querySelector(`[data-key="${CSS.escape(key)}"]`)?.remove(); gui.grid.dataset.count = String(gui.grid.children.length);
}
function peerFor(key, name) {
  dropPeer(key);
  const pc = new RTCPeerConnection({ iceServers: gc.iceServers });
  gc.local.getTracks().forEach(t => pc.addTrack(t, gc.local));
  const peer = { pc, name, at: Date.now() }; gc.peers.set(key, peer);
  tile(key, name, null, false);
  pc.ontrack = e => tile(key, name, e.streams[0], false);
  pc.onconnectionstatechange = () => { if (gc?.peers.get(key) === peer && pc.connectionState === 'failed') dropPeer(key); };
  return peer;
}
async function offerTo(key, name) {
  const peer = peerFor(key, name); peer.offered = true;
  await peer.pc.setLocalDescription(await peer.pc.createOffer()); await gathered(peer.pc);
  if (gc?.peers.get(key) !== peer) return;
  await gapi({ action: 'gcall_signal', callId: gc.id, to: key, type: 'offer', sdp: peer.pc.localDescription.sdp });
}
async function gsync(view) {
  if (!gc?.id) return;
  gc.iceServers = view.iceServers || gc.iceServers;
  const room = (view.calls || []).find(c => c.id === gc.id);
  if (!room || !room.joined) { gteardown(room ? 'Você saiu da chamada.' : 'A chamada em grupo terminou.'); return; }
  const me = room.members.find(m => m.key === view.me);
  const others = room.members.filter(m => m.key !== view.me);
  gui.st.textContent = others.length ? `${others.length + 1} pessoas na chamada` : 'Esperando o grupo entrar…';
  for (const s of (room.signals || []).sort((a, b) => a.seq - b.seq)) {
    gc.since = Math.max(gc.since, s.seq);
    const name = room.members.find(m => m.key === s.from)?.name || 'Participante';
    try {
      if (s.type === 'offer') {
        const peer = peerFor(s.from, name);
        await peer.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp });
        await peer.pc.setLocalDescription(await peer.pc.createAnswer()); await gathered(peer.pc);
        await gapi({ action: 'gcall_signal', callId: gc.id, to: s.from, type: 'answer', sdp: peer.pc.localDescription.sdp });
      } else if (s.type === 'answer') {
        const peer = gc.peers.get(s.from);
        if (peer?.pc.signalingState === 'have-local-offer') await peer.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      }
    } catch { dropPeer(s.from); }
  }
  // Quem já estava antes de mim recebe a minha oferta; quem chegou depois me oferece.
  for (const m of others) {
    const earlier = m.joinedAt < me.joinedAt || (m.joinedAt === me.joinedAt && m.key < me.key);
    const p = gc.peers.get(m.key);
    // Oferta sem resposta em 15 s (a outra pessoa recarregou, rede caiu): tenta de novo.
    if (earlier && p?.offered && p.pc.connectionState !== 'connected' && Date.now() - p.at > 15000) dropPeer(m.key);
    if (earlier && !gc.peers.has(m.key)) offerTo(m.key, m.name).catch(() => dropPeer(m.key));
  }
  for (const key of [...gc.peers.keys()]) if (!others.some(m => m.key === key)) dropPeer(key);
}
async function gpoll() {
  clearTimeout(gcPoll);
  if (gcBusy) { gcPoll = setTimeout(gpoll, 500); return; }
  gcBusy = true;
  try {
    const view = await gapi(null, gc ? { since: String(gc.since) } : {});
    if (gc) await gsync(view); else paintGroupBanner(view);
  } catch { /* rede instável: tenta de novo */ }
  finally { gcBusy = false; }
  // UTAC 042.4 (R18-C, mantido no merge 038.1a): com o WS ligado e fora de chamada, 30 s; os eventos call.* chamam gpoll() na hora. O fim de uma chamada
  // de grupo não chega por WS a quem não está nela: é este ciclo que tira o aviso. Sem WS, 5 s / 10 s; em chamada, 1,5 s.
  if (gc || document.body.dataset.previewRoute === 'messages') gcPoll = setTimeout(gpoll, gc ? 1500 : window.OpyRealtime?.isConnected() ? 30000 : document.hidden ? 10000 : 5000);
}
async function shareGroupInvite() {
  if (!gc?.id || !gc?.inviteToken) { gui.st.textContent = 'Aguarde a chamada conectar para gerar o link.'; return; }
  const inviteUrl = `${location.origin}/chat/?gcall=${encodeURIComponent(gc.id)}&invite=${encodeURIComponent(gc.inviteToken)}&kind=${encodeURIComponent(gc.kind || 'video')}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: `Chamada em grupo · ${gc.name || 'Etnias'}`, text: 'Entre na nossa chamada de vídeo em grupo no Etnias:', url: inviteUrl });
      gui.st.textContent = 'Convite compartilhado!';
      return;
    }
  } catch (e) { if (e?.name === 'AbortError') return; }
  try {
    await navigator.clipboard.writeText(inviteUrl);
    gui.st.textContent = 'Link de convite copiado! Envie para quem desejar.';
  } catch {
    prompt('Copie o link de convite da chamada em grupo:', inviteUrl);
  }
}
async function replaceGroupVideoTrack(newTrack, isScreen) {
  if (!gc || !newTrack) return;
  for (const p of gc.peers.values()) {
    const sender = p.pc.getSenders().find(s => s.track?.kind === 'video');
    if (sender) await sender.replaceTrack(newTrack).catch(() => {});
  }
  for (const old of gc.local.getVideoTracks()) {
    if (old !== newTrack) gc.local.removeTrack(old);
  }
  if (!gc.local.getVideoTracks().includes(newTrack)) gc.local.addTrack(newTrack);
  const selfTile = gui.grid?.querySelector('[data-key="self"]');
  if (selfTile) {
    selfTile.classList.toggle('is-screen', !!isScreen);
    const cap = selfTile.querySelector('figcaption');
    if (cap) cap.textContent = isScreen ? 'Você (Tela)' : 'Você';
    const v = selfTile.querySelector('video');
    if (v) { v.srcObject = gc.local; v.play?.().catch(() => {}); }
  }
}
async function stopGroupScreenShare() {
  if (!gc?.screenTrack) return;
  const st = gc.screenTrack;
  gc.screenTrack = null;
  st.onended = null;
  try { st._cleanup?.(); } catch {}
  try { st.stop(); } catch {}
  if (gc.camTrack && gc.camTrack.readyState === 'live') {
    await replaceGroupVideoTrack(gc.camTrack, false);
    const selfTile = gui.grid?.querySelector('[data-key="self"]');
    if (selfTile) {
      const off = !gc.camTrack.enabled;
      selfTile.classList.toggle('is-cam-off', off);
      const cap = selfTile.querySelector('figcaption');
      if (cap) cap.textContent = off ? 'Você (Câmera fechada)' : 'Você';
    }
  }
  if (gui.screen) { gui.screen.setAttribute('aria-pressed', 'false'); gui.screen.querySelector('span').textContent = 'Tela'; }
  if (gui.st) gui.st.textContent = 'Compartilhamento encerrado.';
}
async function toggleGroupScreenShare() {
  if (!gc) return;
  if (gc.screenTrack) { await stopGroupScreenShare(); return; }
  try {
    const res = await acquireShareTrack(gui.st);
    if (!res?.track) return;
    const screenTrack = res.track;
    if (!gc.camTrack) gc.camTrack = gc.local.getVideoTracks()[0] || null;
    gc.screenTrack = screenTrack;
    screenTrack.onended = () => { stopGroupScreenShare(); };
    await replaceGroupVideoTrack(screenTrack, true);
    if (gui.screen) { gui.screen.setAttribute('aria-pressed', 'true'); gui.screen.querySelector('span').textContent = res.mode === 'image' ? 'Parar imagem' : 'Parar tela'; }
    if (gui.st) gui.st.textContent = res.mode === 'image' ? 'Apresentando imagem (no celular o navegador bloqueia tela inteira).' : 'Compartilhando sua tela com o grupo…';
  } catch (e) {
    if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError') {
      gui.st.textContent = e?.message || 'Não foi possível compartilhar a tela neste aparelho.';
    }
  }
}
async function enterGroup(opts) {
  if (call || gc) throw Error('Você já está em uma chamada.');
  const kind = opts.kind === 'audio' ? 'audio' : 'video';
  const local = await media(kind);
  gc = { id: '', inviteToken: opts.inviteToken || '', groupKey: opts.groupKey || '', name: opts.name || 'Chamada em grupo', kind, local, camTrack: local.getVideoTracks()[0] || null, screenTrack: null, peers: new Map(), since: 0, iceServers: [] };
  gbuild(); gui.root.dataset.kind = kind; gui.name.textContent = gc.name; gui.st.textContent = 'Entrando…';
  gui.camera.hidden = kind !== 'video';
  gui.camera.setAttribute('aria-pressed', 'false');
  gui.camera.querySelector('span').textContent = 'Fechar câmera';
  if (gui.mute) { gui.mute.setAttribute('aria-pressed', 'false'); gui.mute.querySelector('span').textContent = 'Microfone'; }
  if (gui.screen) { gui.screen.hidden = kind !== 'video'; gui.screen.setAttribute('aria-pressed', 'false'); gui.screen.querySelector('span').textContent = 'Tela'; }
  gui.grid.replaceChildren(); tile('self', 'Você', local, true);
  if (!gui.root.open) gui.root.showModal();
  try {
    const reqBody = opts.callId
      ? { action: 'gcall_join', callId: opts.callId, ...(opts.inviteToken ? { inviteToken: opts.inviteToken } : {}) }
      : { action: 'gcall_start', groupKey: opts.groupKey, kind };
    const view = await gapi(reqBody);
    const room = view.calls.find(c => (opts.callId ? c.id === opts.callId : c.groupKey === opts.groupKey) && c.joined);
    if (!room) throw Error('Não foi possível entrar na chamada.');
    gc.id = room.id; gc.kind = room.kind; gc.groupKey = room.groupKey; gc.name = room.groupName || gc.name; gc.inviteToken = room.inviteToken || gc.inviteToken;
    gui.name.textContent = gc.name;
    window.OpyRealtime?.subscribeCall(gc.id); await gsync(view);
    clearInterval(gcBeat); gcBeat = setInterval(() => { if (gc?.id) gapi({ action: 'gcall_beat', callId: gc.id }).catch(() => {}); }, 8000);
    gpoll();
  } catch (e) { gteardown(e.message); throw e; }
}
function gteardown(message) {
  clearInterval(gcBeat); if (!gc) return;
  if (gc.id) window.OpyRealtime?.unsubscribeCall(gc.id);
  for (const key of [...gc.peers.keys()]) dropPeer(key);
  if (gc.screenTrack) { gc.screenTrack.onended = null; try { gc.screenTrack._cleanup?.(); } catch {} try { gc.screenTrack.stop(); } catch {} }
  if (gc.camTrack) { try { gc.camTrack.stop(); } catch {} }
  gc.local.getTracks().forEach(t => t.stop()); gc = null;
  if (gui.root?.open) { gui.st.textContent = message || 'Chamada encerrada'; setTimeout(() => { if (!gc && gui.root.open) gui.root.close(); }, 1500); }
  window.dispatchEvent(new CustomEvent('opy:call-ended'));
  if (document.body.dataset.previewRoute === 'messages') gcPoll = setTimeout(gpoll, IDLE_POLL_MS);
}
async function leaveGroup() { const id = gc?.id; gteardown('Você saiu da chamada.'); if (id) await gapi({ action: 'gcall_leave', callId: id }).catch(() => {}); }
// Aviso de chamada em andamento nas conversas dos meus grupos (página de mensagens).
function paintGroupBanner(view) {
  let bar = document.getElementById('gcall-banner');
  const open = (view.calls || []).filter(c => !c.joined);
  if (!open.length) { bar?.remove(); return; }
  if (!bar) { bar = node('div', undefined, 'gcall-banner'); bar.id = 'gcall-banner'; bar.setAttribute('role', 'status'); (document.getElementById('chat-workspace') || document.body).prepend(bar); }
  bar.replaceChildren(...open.map(c => {
    const row = node('div', undefined, 'gcall-banner-row');
    row.append(node('span', `📞 Chamada ${c.kind === 'video' ? 'de vídeo' : 'de voz'} em ${c.groupName} · ${c.members.length} ${c.members.length === 1 ? 'pessoa' : 'pessoas'}`));
    const b = node('button', 'Entrar', 'opy-primary'); b.type = 'button'; b.onclick = () => enterGroup({ groupKey: c.groupKey, name: c.groupName, kind: c.kind, callId: c.id }).catch(e => alert(e.message));
    row.append(b); return row;
  }));
}
window.addEventListener('pagehide', () => { if (gc?.id) fetch('/api/community?view=gcalls', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'gcall_leave', callId: gc.id }) }).catch(() => {}); });
if (document.body.dataset.previewRoute === 'messages') gcPoll = setTimeout(gpoll, 800);

// Entrada por link de convite (?gcall=<id>&invite=<token>): exibe banner imediato para entrar na chamada em grupo.
(() => {
  const sp = new URLSearchParams(location.search);
  const gcallId = sp.get('gcall');
  const invite = sp.get('invite');
  if (!gcallId || !invite) return;
  const kind = sp.get('kind') === 'audio' ? 'audio' : 'video';
  const showInvite = () => {
    if (document.getElementById('gcall-invite-banner')) return;
    const bar = node('div', undefined, 'gcall-banner'); bar.id = 'gcall-invite-banner'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Convite para chamada em grupo');
    const row = node('div', undefined, 'gcall-banner-row');
    row.append(node('span', `📞 Convite para chamada ${kind === 'video' ? 'de vídeo' : 'de voz'} em grupo`));
    const bJoin = node('button', 'Entrar na chamada', 'opy-primary'); bJoin.type = 'button';
    bJoin.onclick = () => {
      bJoin.disabled = true;
      enterGroup({ callId: gcallId, inviteToken: invite, kind, name: 'Chamada em grupo' })
        .then(() => { bar.remove(); try { const u = new URL(location.href); u.searchParams.delete('gcall'); u.searchParams.delete('invite'); u.searchParams.delete('kind'); history.replaceState(null, '', u.pathname + u.search); } catch {} })
        .catch(e => { bJoin.disabled = false; alert(e.message); });
    };
    const bClose = node('button', 'Agora não', 'preview-secondary'); bClose.type = 'button'; bClose.onclick = () => bar.remove();
    row.append(bJoin, bClose); bar.append(row);
    (document.getElementById('chat-workspace') || document.body).prepend(bar);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showInvite);
  else showInvite();
})();

// Sinalização em tempo real (Pusher Channels): desperta chamadas, entrega SDP/ICE e encerra instantaneamente.
if (window.OpyRealtime) {
  window.OpyRealtime.on('call.incoming', env => {
    if (env?.payload?.group) gpoll();
    else poll();
  });
  window.OpyRealtime.on('call.accepted', env => {
    if (env?.payload?.group) gpoll();
    else poll();
  });
  ['call.rejected', 'call.cancelled', 'call.ended', 'call.missed', 'call.failed'].forEach(ev => {
    window.OpyRealtime.on(ev, env => {
      if (env?.payload?.group) gpoll();
      else poll();
    });
  });
  window.OpyRealtime.on('call.signal.answer', async env => {
    const p = env?.payload;
    if (p?.group) { gpoll(); return; }
    if (call && p?.call_id === call.id && call.role === 'caller' && p.answer && pc && !pc.currentRemoteDescription) {
      busy = true;
      try { stopRing(); show('connecting'); await pc.setRemoteDescription(p.answer); call.status = 'active'; }
      catch {}
      finally { busy = false; }
    }
  });
  window.OpyRealtime.on('call.signal.offer', env => {
    if (env?.payload?.group) gpoll();
    else if (!call) poll();
  });
  window.OpyRealtime.on('call.signal.ice_candidate', async env => {
    const p = env?.payload;
    if (!p?.candidate) return;
    if (p.group && gc && p.call_id === gc.id) {
      const peer = gc.peers.get(p.from_key);
      if (peer?.pc?.remoteDescription) peer.pc.addIceCandidate(p.candidate).catch(() => {});
      return;
    }
    if (call && p.call_id === call.id && pc && pc.remoteDescription && p.from_key === call.peer?.key) {
      pc.addIceCandidate(p.candidate).catch(() => {});
    }
  });
  window.addEventListener('opy:rt-resync', () => { poll(); if (gc || document.body.dataset.previewRoute === 'messages') gpoll(); });
}

window.OpyCalls = { start, startGroup: opts => enterGroup(opts) };
if (new URLSearchParams(location.search).get('call')) { poll(); setTimeout(() => { if (!call) poll(); }, 1200); }
// Mantém inscrito no Web Push (para chamadas em segundo plano) quem ativou os avisos neste aparelho
// e oferece ativação rápida no Chat quando ainda não foi permitido.
// Manda a escolha da pessoa, por conta e por aparelho: 'opy-push-<id>' = 'on' | 'off', gravada aqui e no cartão «Avisos no
// aparelho» (preview.js). Sem 'on' não se envia nem se cria nada: a permissão do browser é do aparelho, não da conta.
(function syncCallPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
  const b64Key = (pub) => Uint8Array.from(atob(pub.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const key = () => 'opy-push-' + window.OpyShared.state.me.id;
  const wantsPush = () => { try { return localStorage.getItem(key()) === 'on'; } catch { return false; } };
  const ensureSubscribed = async (pub) => {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64Key(pub) });
    if (sub) await fetch('/api/community', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'push_subscribe', subscription: sub.toJSON() }) });
    return sub;
  };
  let tries = 0;
  const run = async () => {
    const pub = window.OpyShared?.state?.pushPublicKey;
    if (!pub) { if (++tries < 15) setTimeout(run, 1000); return; }
    const pref = (() => { try { return localStorage.getItem(key()); } catch { return null; } })();
    if (Notification.permission === 'granted' && wantsPush()) {
      if (sessionStorage.getItem('opy:push-synced') === '1') return;
      try { await ensureSubscribed(pub); sessionStorage.setItem('opy:push-synced', '1'); } catch {}
      return;
    }
    const canAsk = Notification.permission === 'default' || (Notification.permission === 'granted' && pref !== 'off');
    if (canAsk && document.body.dataset.previewRoute === 'messages' && !localStorage.getItem('opy:call-push-dismissed')) {
      const ws = document.getElementById('chat-workspace');
      if (!ws || document.getElementById('opy-call-push-banner')) return;
      const bar = node('div', undefined, 'gcall-banner');
      bar.id = 'opy-call-push-banner';
      const row = node('div', undefined, 'gcall-banner-row');
      row.append(node('span', '📞 Receba chamadas de voz e vídeo do Etnias mesmo fora do aplicativo.'));
      const acts = node('div');
      acts.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
      const allow = node('button', 'Ativar notificações', 'opy-primary');
      allow.type = 'button';
      allow.onclick = async () => {
        allow.disabled = true;
        try {
          if (await Notification.requestPermission() !== 'granted') { allow.disabled = false; return; }
          await ensureSubscribed(pub);
          try { localStorage.setItem(key(), 'on'); } catch {}
          sessionStorage.setItem('opy:push-synced', '1');
          bar.remove();
          window.OpyShared?.toast?.('Notificações de chamadas ativadas neste aparelho!');
        } catch { allow.disabled = false; }
      };
      const later = node('button', 'Agora não', 'preview-secondary');
      later.type = 'button';
      later.onclick = () => { try { localStorage.setItem('opy:call-push-dismissed', '1'); } catch {} bar.remove(); };
      acts.append(allow, later);
      row.append(acts);
      bar.append(row);
      ws.prepend(bar);
    }
  };
  setTimeout(run, 1500);
})();
schedule(500);
})();
