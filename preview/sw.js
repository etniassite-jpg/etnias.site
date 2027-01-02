// Etnias — service worker: esqueleto do app guardado para abrir sem internet (e mais rápido em rede lenta), página offline e leitura do que já foi
// visto. Dados privados (API e imagens da rede) ficam só neste aparelho, expiram em 7 dias e são apagados ao sair da conta.
const VERSION = 'v171';
const SHELL = `opy-shell-${VERSION}`, API = `opy-api-${VERSION}`, MEDIA = `opy-media-${VERSION}`, PAGES = `opy-pages-${VERSION}`;
const KEEP = [SHELL, API, MEDIA, PAGES];
const MAX_AGE = 7 * 24 * 3600e3, PAGE_AGE = 24 * 3600e3;
// Muda a cada «clear-private»: uma atualização de página que já ia a caminho não volta a guardar o que se acabou de apagar.
let era = 0;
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
  if (event.data === 'clear-private') { era++; event.waitUntil(Promise.all([caches.delete(API), caches.delete(MEDIA), caches.delete(PAGES)])); }
  else if (event.data && Array.isArray(event.data.aquecer)) event.waitUntil(aquecer(event.data.aquecer));
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName); const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}
const stamped = (response) => { const h = new Headers(response.headers); h.set('x-opy-cached-at', String(Date.now())); return response.clone().blob().then((b) => new Response(b, { status: response.status, statusText: response.statusText, headers: h })); };
const fresh = (response, age = MAX_AGE) => response && Date.now() - Number(response.headers.get('x-opy-cached-at') || 0) < age;
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

// Script ou estilo com ?v=: o valor é o hash do conteúdo, posto no build. O servidor ignora o ?v=, por isso pedi-lo outra vez depois de um
// deploy guardaria o conteúdo novo com o nome antigo. As imagens têm datas escritas à mão e continuam a ser revalidadas.
const HASHED = /\.(?:js|css)\?v=/;
async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL); const hit = await cache.match(request);
  if (hit && HASHED.test(request.url)) return hit;
  const update = fetch(request).then((response) => { if (response.ok) cache.put(request, response.clone()); return response; }).catch(() => null);
  return hit || (await update) || Response.error();
}
// Páginas do app (UTAC 053): o HTML de cada rota é igual para todos e não traz dados pessoais. A que já foi visitada abre logo da cópia e
// atualiza-se por trás. A chave é o caminho sem a pesquisa. Sem sessão, «/» devolve a tela de entrada na mesma URL: quem decide se é uma
// página do app é o data-preview-route, nunca o endereço.
const pageKey = (href) => { const url = new URL(href, self.location.origin); return url.origin + url.pathname; };
const outsideApp = (path) => /^\/(?:entrar|p|e|u|c|reuniao|api|assets|live)(?:\/|$)/.test(path);
// Devolve a rota da página, ou undefined se não for uma. Os scripts e estilos entram ANTES da página que os pede; se faltar um, fica a cópia
// antiga inteira.
async function savePage(response, key, since) {
  const pages = await caches.open(PAGES);
  // Numa navegação o redirecionamento chega como «opaqueredirect», com redirected a false.
  if (response.redirected || response.type === 'opaqueredirect') { await pages.delete(key); return undefined; }
  if (!response.ok || !/^text\/html/.test(response.headers.get('content-type') || '')) return undefined;
  const html = await response.clone().text(), route = (/<body[^>]*\sdata-preview-route="([^"]+)"/.exec(html) || [])[1];
  if (route === 'entrar') { await pages.delete(key); return route; }
  if (!route || outsideApp(new URL(key).pathname)) return route;
  const shell = await caches.open(SHELL);
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css)\?v=[^"]+)"/g)].map((m) => m[1]))];
  await Promise.all(files.map(async (file) => {
    if (await shell.match(file)) return;
    const got = await fetch(file); if (!got.ok) throw new Error('asset ' + file);
    await shell.put(file, got);
  }));
  const copy = await stamped(response);
  if (since === era) await pages.put(key, copy);
  return route;
}
// Cópia com menos de 24 h: abre já. Sem ela, com cópia velha ou ao recarregar: rede primeiro, e só se desiste da rede (e se usa a cópia
// guardada) se já houver cópia; sem cópia, espera a rede o quanto for preciso, para uma conexão lenta nunca virar "sem internet" por engano.
// Jogo, termos, privacidade e links partilhados não são páginas do app: ficam no SHELL, só para abrir sem internet.
function openPage(request) {
  const key = pageKey(request.url), since = era;
  let saved;
  const net = fetch(request).then((response) => {
    const own = response.type === 'opaqueredirect' || response.redirected ? response : response.clone();
    saved = savePage(own, key, since).then(async (route) => {
      if (!route && own.ok && !own.redirected) await (await caches.open(SHELL)).put(request, own);
    });
    return response;
  });
  const answer = async () => {
    const copy = await (await caches.open(PAGES)).match(key);
    if (fresh(copy, PAGE_AGE) && request.cache !== 'no-cache' && request.cache !== 'reload') return copy;
    const shell = await caches.open(SHELL), hit = copy || await shell.match(request);
    if (!hit) { try { return await net; } catch { return (await shell.match('/offline/')) || Response.error(); } }
    try { return await withTimeout(net, 4000); } catch { return hit; }
  };
  return { response: answer(), done: net.then(() => saved).catch(() => {}) };
}
// A página pede para guardar já as que vêm a seguir. Uma de cada vez, só do próprio app, e nunca o que ainda está fresco.
async function aquecer(paths) {
  for (const path of paths) {
    try {
      const url = new URL(String(path), self.location.origin);
      if (url.origin !== self.location.origin || outsideApp(url.pathname)) continue;
      const key = pageKey(url.href), since = era;
      if (fresh(await (await caches.open(PAGES)).match(key), PAGE_AGE)) continue;
      await savePage(await fetch(new Request(key)), key, since);
    } catch { /* sem rede ou asset em falta: fica para a visita */ }
  }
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
  if (request.mode === 'navigate') { const page = openPage(request); event.respondWith(page.response); event.waitUntil(page.done); }
});
// Avisos enviados pelo servidor (preview/server/push.mjs): { title, body, href, tag }.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const isCall = data.kind === 'call';
  const tasks = [self.registration.showNotification(data.title || 'Etnias', {
    body: data.body || '', tag: data.tag || undefined, renotify: !!data.tag, silent: false,
    data: { href: data.href || '/', kind: data.kind || '' },
    icon: '/assets/opy/icon-192.png', badge: '/assets/opy/icon-192.png',
    ...(isCall ? { requireInteraction: true, vibrate: [350, 180, 350, 180, 350, 180, 350], actions: [{ action: 'answer', title: 'Atender' }] } : {})
  })];
  if (Number.isFinite(data.unread) && self.navigator && typeof self.navigator.setAppBadge === 'function') {
    tasks.push((data.unread > 0 ? self.navigator.setAppBadge(data.unread) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  event.waitUntil(Promise.all(tasks));
});
// Tocar no aviso abre (ou traz para a frente) a página certa (com fallback seguro para iOS/Samsung PWA).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const href = new URL((event.notification.data && event.notification.data.href) || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => 'focus' in c);
    if (open) {
      return (typeof open.navigate === 'function' ? open.navigate(href).catch(() => open) : Promise.resolve(open))
        .then((c) => (c && typeof c.focus === 'function' ? c.focus() : self.clients.openWindow(href)));
    }
    return self.clients.openWindow(href);
  }));
});
