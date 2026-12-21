// Etnias — service worker: esqueleto do app guardado para abrir sem internet (e mais rápido em rede lenta), página offline e leitura do que já foi
// visto. Dados privados (API e imagens da rede) ficam só neste aparelho, expiram em 7 dias e são apagados ao sair da conta.
const VERSION = 'v70';
const SHELL = `opy-shell-${VERSION}`, API = `opy-api-${VERSION}`, MEDIA = `opy-media-${VERSION}`;
const KEEP = [SHELL, API, MEDIA];
const MAX_AGE = 7 * 24 * 3600e3;
// P2-2: fotos que o servidor já deu como apagadas. Impede que um 200 em voo (pedido que partiu antes do 404)
// volte a guardar a foto — a ressurreição por corrida, medida na Ronda 2 do validador.
const REVOKED = new Set();
const PRIVATE_VIEWS = new Set(['admin', 'account', 'plans', 'chat', 'sessions', 'username_check']);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.add(new Request('/offline/', { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('opy-') && !KEEP.includes(n)).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
// Ao sair da conta (ou abrir a tela de entrada) a página manda apagar tudo o que é privado.
self.addEventListener('message', (event) => {
  if (event.data === 'clear-private') event.waitUntil(Promise.all([caches.delete(API), caches.delete(MEDIA)]));
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName); const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}
const stamped = (response) => { const h = new Headers(response.headers); h.set('x-opy-cached-at', String(Date.now())); return response.clone().blob().then((b) => new Response(b, { status: response.status, statusText: response.statusText, headers: h })); };
const fresh = (response) => response && Date.now() - Number(response.headers.get('x-opy-cached-at') || 0) < MAX_AGE;
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL); const hit = await cache.match(request);
  const update = fetch(request).then((response) => { if (response.ok) cache.put(request, response.clone()); return response; }).catch(() => null);
  return hit || (await update) || Response.error();
}
// Rede primeiro. Só desiste da rede (e usa a cópia guardada) se já houver cópia: sem cópia, espera a rede o quanto for preciso,
// para uma conexão lenta nunca virar "sem internet" por engano.
async function pageNetworkFirst(request) {
  const cache = await caches.open(SHELL); const hit = await cache.match(request);
  const net = fetch(request).then((response) => { if (response.ok && !response.redirected) cache.put(request, response.clone()); return response; });
  if (!hit) { try { return await net; } catch { return (await cache.match('/offline/')) || Response.error(); } }
  net.catch(() => {});
  try { return await withTimeout(net, 4000); } catch { return hit; }
}
async function apiNetworkFirst(request) {
  const cache = await caches.open(API); const hit = await cache.match(request);
  const net = fetch(request).then(async (response) => { if (response.status === 200 && !response.headers.has('set-cookie')) { cache.put(request, await stamped(response)); trim(API, 80); } return response; });
  const offline = () => new Response(JSON.stringify({ error: 'Você está sem internet. Confira a conexão e tente de novo.' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  if (!fresh(hit)) { try { return await net; } catch { return offline(); } }
  net.catch(() => {});
  try { return await withTimeout(net, 6000); } catch { return hit; }
}
// P2-2 (UTAC UX-FIX): a foto apagada não pode continuar a ser servida do cache até ao logout. Antes era cache-first
// cego: uma resposta 200 ficava válida para sempre. Agora, com cópia local, a foto aparece JÁ (1 ms) e a revalidação
// corre em segundo plano; se o servidor responder 404/410 a cópia é revogada nesse mesmo carregamento. Sem cópia,
// espera-se pela rede (nunca se inventa uma resposta). O offline continua a servir do cache.
async function imageCacheFirst(request) {
  const chave = String(request.url);
  const cache = await caches.open(MEDIA);
  let hit = await cache.match(request);
  // O cabeçalho deste ficheiro promete que a mídia «expira em 7 dias»; até aqui o carimbo era gravado e nunca lido.
  if (hit && !fresh(hit)) { await cache.delete(request); hit = undefined; }
  const rede = fetch(request).then(async (response) => {
    if (response.status === 200 && /^image\//.test(response.headers.get('content-type') || '')) {
      if (!REVOKED.has(chave)) { cache.put(request, await stamped(response)); trim(MEDIA, 150); }
      return response;                                 // revogada: devolve mas não volta a guardar
    }
    if (response.status === 404 || response.status === 410) {
      REVOKED.add(chave);
      if (hit) await cache.delete(request);           // o servidor já não tem a foto: revoga no aparelho
    }
    return response;
  });
  if (hit) { rede.catch(() => {}); return hit; }      // pinta já; a revogação do 404 acontece em segundo plano
  try { return await rede; } catch { return Response.error(); }   // sem rede e sem cópia: erro explícito
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith('/live/') || path.startsWith('/api/uploads/') || path === '/api/health' || path.startsWith('/.well-known/') || path.startsWith('/api/live') || path === '/sw.js' || /\.(mp4|webm|apk)$/i.test(path)) return;
  if (path.startsWith('/assets/') || path === '/manifest.webmanifest') { event.respondWith(staleWhileRevalidate(request)); return; }
  if (path === '/api/community') { if (!PRIVATE_VIEWS.has(url.searchParams.get('view') || '')) event.respondWith(apiNetworkFirst(request)); return; }
  if (path === '/api/media') { event.respondWith(imageCacheFirst(request)); return; }
  if (request.mode === 'navigate') event.respondWith(pageNetworkFirst(request));
});
// Avisos enviados pelo servidor (preview/server/push.mjs): { title, body, href, tag }.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const isCall = data.kind === 'call';
  const tasks = [self.registration.showNotification(data.title || 'Etnias', {
    body: data.body || '', tag: data.tag || undefined, renotify: !!data.tag, data: { href: data.href || '/', kind: data.kind || '', callId: data.callId || '' },
    icon: '/assets/opy/icon-192.png', badge: '/assets/opy/icon-192.png',
    ...(isCall ? { requireInteraction: true, vibrate: [350, 180, 350, 180, 350, 180, 350], actions: [{ action: 'answer', title: 'Atender' }, { action: 'decline', title: 'Recusar' }] } : {})
  })];
  if (Number.isFinite(data.unread) && self.navigator && typeof self.navigator.setAppBadge === 'function') {
    tasks.push((data.unread > 0 ? self.navigator.setAppBadge(data.unread) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  event.waitUntil(Promise.all(tasks));
});
// Tocar no aviso abre (ou traz para a frente) a página certa.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const nd = event.notification.data || {};
  if (event.action === 'decline' && nd.callId) {
    event.waitUntil(fetch('/api/community', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'call_decline', callId: nd.callId }) }).catch(() => {}));
    return;
  }
  const href = new URL(nd.href || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => 'focus' in c);
    if (open) return open.navigate(href).then((c) => c && c.focus());
    return self.clients.openWindow(href);
  }));
});
