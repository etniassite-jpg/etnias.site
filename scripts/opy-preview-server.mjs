import http from 'node:http';
import { gzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve, join, extname, sep, basename } from 'node:path';
import handler, { MAX_BODY_CHARS, purgeDueAccounts, canWatchLive, sessionActive } from '../preview/server/community.mjs';
import { paymentWebhook } from '../preview/server/pagamentos.mjs';
import middleware from '../preview/middleware.js';
import { verifySession, sessionCookie, sessionAccount } from '../preview/server/session.mjs';
import { readState, transact, localDataDir, getStateVersion, flushState } from '../preview/server/store.mjs';
import { createLruCache, cachePolicyForCommunityGet } from '../preview/server/cache.mjs';
import { roleOf } from '../preview/server/admin.mjs';
import { getRealtime } from '../preview/server/realtime/index.mjs';
import { handleUploadRequest } from '../preview/server/uploads.mjs';
import { handlePaymentsInternalHttp } from '../preview/server/payments.mjs';
import { handleShippingHttp, syncShipmentTracking } from '../preview/server/shipping.mjs';
import { sendFile } from '../preview/server/files.mjs';
import shareHandler from '../preview/server/share.mjs';
import { handleRum, purgeRum } from '../preview/server/rum.mjs';
const root = resolve('preview/dist/public');
const docsRealtimeRoot = resolve('docs/realtime');
const behindProxy = process.env.OPY_BEHIND_PROXY === '1';
const apiCache = createLruCache({ maxEntries: 300, maxBytes: 32 * 1024 * 1024 });
const staticCache = createLruCache({ maxEntries: 200, maxBytes: 48 * 1024 * 1024 });
const STATIC_CACHE_MAX_FILE_BYTES = 512 * 1024;
const MAX_PUBLIC_BODY = 64 * 1024; // corpo máximo de quem ainda não entrou
const UPLOADS_PER_ACCOUNT = Number(process.env.OPY_UPLOADS_PER_ACCOUNT) || 2;
const UPLOADS_TOTAL = Number(process.env.OPY_UPLOADS_TOTAL) || 16;
const uploading = new Map(); let uploadingTotal = 0;
// Live (Fase 4): a sinalização WHIP/WHEP do navegador vai por aqui ao MediaMTX (OPY_LIVE_URL), com sessão obrigatória.
// A mídia em si não passa pelo app (UDP/TCP 8189 direto no MediaMTX). Sem OPY_LIVE_URL o recurso fica desligado.
const liveUrl = process.env.OPY_LIVE_URL || '';
const livePath = /^\/live\/[a-f0-9-]{36}\/(?:whip|whep)(?:\/[A-Za-z0-9_-]{1,120})?$/;
async function proxyLive(req, res, pathname) {
  if (!liveUrl || !livePath.test(pathname) || !['POST', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method)) { res.writeHead(404); return res.end(); }
  const session = await verifySession(sessionCookie(req), process.env.OPY_SESSION_SECRET);
  if (!await sessionActive(session)) { res.writeHead(401); return res.end(); }
  // Assistir (WHEP) só quem pode ver a publicação da live; transmitir (WHIP) já exige a chave da live no MediaMTX.
  if (/\/whep(?:\/|$)/.test(pathname) && !await canWatchLive(session, pathname.split('/')[2])) { res.writeHead(404); return res.end(); }
  const headers = {};
  for (const name of ['content-type', 'authorization', 'if-match']) if (req.headers[name]) headers[name] = req.headers[name];
  const upstream = http.request(new URL(pathname.slice('/live'.length), liveUrl), { method: req.method, headers }, up => {
    const out = {};
    for (const name of ['content-type', 'location', 'etag', 'accept-patch']) if (up.headers[name]) out[name] = up.headers[name];
    // O MediaMTX devolve o endereço da sessão sem o prefixo do proxy.
    if (out.location && !/^https?:/.test(out.location)) out.location = out.location.startsWith('/') ? '/live' + out.location : pathname + '/' + out.location;
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(upstream);
}
// Fotos, vídeos e arquivos herdados do Etnias antigo, no disco em OPY_LEGACY_MEDIA_DIR (contém a pasta upload/).
const legacyRoot = process.env.OPY_LEGACY_MEDIA_DIR ? resolve(process.env.OPY_LEGACY_MEDIA_DIR) : '';
// Miniaturas geradas por scripts/opy-legacy-derivados.sh ficam em OPY_LEGACY_THUMBS_DIR (padrão: pasta thumbs/ dentro da mídia).
// /legado/thumbs/<caminho> serve a miniatura e, quando ela não existe (foto já leve ou ainda não gerada), o original.
const thumbsRoot = legacyRoot ? resolve(process.env.OPY_LEGACY_THUMBS_DIR || join(legacyRoot, 'thumbs')) : '';
const legacyTypes = { '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.gif':'image/gif','.webp':'image/webp','.mp4':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.pdf':'application/pdf' };
async function serveLegacy(req, res, pathname) {
  const notFound = () => { res.writeHead(404); res.end(); };
  if (!legacyRoot) return notFound();
  // As páginas eram públicas no site antigo, mas a rede nova pede entrada: só quem tem sessão vê a mídia.
  if (!await sessionActive(await verifySession(sessionCookie(req), process.env.OPY_SESSION_SECRET))) { res.writeHead(401); return res.end(); }
  const relative = decodeURIComponent(pathname.slice('/legado'.length));
  const thumb = relative.startsWith('/thumbs/');
  const candidates = thumb ? [[thumbsRoot, relative.slice('/thumbs'.length)], [legacyRoot, relative.slice('/thumbs'.length)]] : [[legacyRoot, relative]];
  let file, info;
  for (const [base, path] of candidates) {
    const candidate = resolve(base, '.' + path);
    if (!candidate.startsWith(base + sep) || !legacyTypes[extname(candidate).toLowerCase()]) return notFound();
    try { const found = await stat(candidate); if (found.isFile()) { file = candidate; info = found; break; } } catch {}
  }
  if (!file) return notFound();
  sendFile(req, res, file, info, legacyTypes[extname(file).toLowerCase()]);
}
// Respostas de texto (JSON da API, JS, CSS, HTML): quando rodando atrás do Caddy (OPY_BEHIND_PROXY=1),
// delegamos a compressão multi-thread (zstd + gzip) ao proxy para não ocupar o event loop do Node.
// Fora do proxy (dev/testes), usamos zlib.gzip assíncrono no threadpool do libuv (sem gzipSync bloqueante).
function compressText(req, res) {
  if (behindProxy) return;
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return;
  const end = res.end.bind(res);
  res.end = (body, ...rest) => {
    const type = String(res.getHeader('content-type') || '');
    if (body && (typeof body === 'string' || Buffer.isBuffer(body)) && Buffer.byteLength(body) > 1024 && !res.getHeader('content-encoding') && /json|javascript|css|html|text|svg|manifest|font\/ttf/.test(type)) {
      res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Vary', 'Accept-Encoding'); res.removeHeader('Content-Length');
      gzip(body, (err, zipped) => {
        if (err || res.writableEnded) return end(body, ...rest);
        end(zipped, ...rest);
      });
      return res;
    }
    return end(body, ...rest);
  };
}
// Normaliza ETag com prefixo W/ e sufixo -gzip/-zstd/-br adicionado pelo Caddy no encode da borda.
function etagMatches(inm, tag) {
  if (!inm || !tag) return false;
  const norm = s => s.trim().replace(/^W\//i, '').replace(/-(?:gzip|zstd|br)"$/, '"');
  const want = norm(tag);
  return String(inm).split(',').some(part => norm(part) === want);
}
// Leituras da API com cache em memória por (usuário, rota, stateVersion) + ETag 304 instantâneo.
function conditionalRead(req, res, cacheMeta = null) {
  const end = res.end.bind(res);
  res.end = (body, ...rest) => {
    if (res.statusCode === 200 && body && (typeof body === 'string' || Buffer.isBuffer(body))) {
      const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
      const tag = '"' + createHash('sha1').update(buf).digest('base64url') + '"';
      res.setHeader('ETag', tag);
      if (cacheMeta && !res.getHeader('set-cookie')) {
        apiCache.set(cacheMeta.key, { body: buf, etag: tag, contentType: String(res.getHeader('content-type') || 'application/json; charset=utf-8'), cacheControl: String(res.getHeader('cache-control') || 'private, no-store') }, { bytes: buf.length, ttlMs: cacheMeta.ttlMs, version: cacheMeta.version });
        res.setHeader('X-Opy-Cache', 'MISS');
      }
      if (etagMatches(req.headers['if-none-match'], tag)) { res.statusCode = 304; res.removeHeader('Content-Type'); return end(); }
    }
    return end(body, ...rest);
  };
}
const types = { '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.ttf':'font/ttf','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8','.xml':'application/xml; charset=utf-8','.json':'application/json; charset=utf-8','.yaml':'application/yaml; charset=utf-8','.yml':'application/yaml; charset=utf-8','.md':'text/markdown; charset=utf-8','.apk':'application/vnd.android.package-archive' };
const port = Number(process.env.PORT) || 8101;
// Na VPS o container precisa ouvir 0.0.0.0; o proxy HTTPS do host fica na frente. Localmente segue em 127.0.0.1.
const host = process.env.HOST || '127.0.0.1';
function buildCsp() {
  const extraConnect = getRealtime().cspConnectHosts().join(' ');
  const connectSrc = extraConnect ? `'self' https://tupan.179-66-136-125.sslip.io ${extraConnect}` : "'self' https://tupan.179-66-136-125.sslip.io";
  return `default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob: data:; connect-src ${connectSrc}; frame-src 'self' https://www.youtube-nocookie.com https://tupan.179-66-136-125.sslip.io; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'`;
}
// Mesmos cabeçalhos de preview/dist/vercel.json, mais câmera e microfone só para o próprio site (chamadas e gravação de áudio).
const security = {
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self)'
};
const server = http.createServer(async (req, res) => {
 for (const [name, value] of Object.entries(security)) res.setHeader(name, value);
 res.setHeader('Content-Security-Policy', buildCsp());
 try {
  // Atrás do Caddy o navegador usa HTTPS; sem isso os redirecionamentos voltariam para http://.
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  // HSTS só quando o navegador chegou por HTTPS (atrás do Caddy): em http://localhost de desenvolvimento não faz sentido.
  if (proto === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  const url = new URL(req.url, `${proto}://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/.well-known/security.txt') {
    const expires = new Date(Date.now() + 300 * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.end(`Contact: ${process.env.OPY_SECURITY_CONTACT || 'https://etnias.site/privacidade/#contato'}\nExpires: ${expires}\nPreferred-Languages: pt, en\nCanonical: https://etnias.site/.well-known/security.txt\n`);
  }
  if (path === '/api/health') {
    let commit = null;
    const envCommit = (process.env.COMMIT_NO_AR || '').trim();
    // UTAC 042.2.2 (P-1): o commit gravado na imagem (Dockerfile: ARG/ENV GIT_COMMIT) vem primeiro. Definido e vazio
    // (build sem --build-arg) dá null, sem cair no arquivo. Só uma imagem sem a variável (anterior a este UTAC) usa o
    // caminho de transição abaixo (COMMIT_NO_AR por env ou pelo arquivo montado).
    if (process.env.GIT_COMMIT !== undefined) {
      commit = process.env.GIT_COMMIT.trim() || null;
    } else if (envCommit) {
      try { commit = (await readFile(envCommit, 'utf8')).trim() || null; }
      catch { commit = envCommit; }
    } else {
      for (const p of ['/srv/casa-opy/COMMIT_NO_AR', resolve('COMMIT_NO_AR')]) {
        try { const v = (await readFile(p, 'utf8')).trim(); if (v) { commit = v; break; } } catch {}
      }
    }
    res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
    // Só um SHA de git sai no health público: um COMMIT_NO_AR mal configurado nunca expõe o conteúdo de outro arquivo.
    return res.end(JSON.stringify({ ok: true, commit: /^[0-9a-f]{7,40}$/i.test(commit || '') ? commit : null }));
  }
  // UTAC 042.6: medição de desempenho com consentimento (rum.sqlite). Público de propósito (também no /entrar/), sem sessão.
  if (path === '/api/rum') return await handleRum(req, res, { dataDir: localDataDir() });
  // Etnias Pagamentos 2.0 — Endpoints internos privados autenticados (§11)
  if (pathname.startsWith('/internal/payments/') || pathname.startsWith('/internal/financial/') || pathname.startsWith('/internal/payouts/')) {
    return await handlePaymentsInternalHttp(req, res, {
      readState,
      transact,
      verifySession,
      sessionCookie,
      sessionAccount,
      secret: process.env.OPY_SESSION_SECRET,
      baseDir: localDataDir()
    });
  }
  // Etnias Entregas 2.0 — Webhook Melhor Envio, Callback OAuth 2.0 e Exportação CSV Logística
  if (pathname === '/api/webhooks/melhor-envio' || pathname === '/api/shipping/oauth/callback' || pathname.startsWith('/internal/shipping/')) {
    return await handleShippingHttp(req, res, {
      readState,
      transact,
      verifySession,
      sessionCookie,
      sessionAccount,
      secret: process.env.OPY_SESSION_SECRET,
      baseDir: localDataDir()
    });
  }
  // Upload fragmentado (Multipart/Chunked) de vídeos até 2 GB e imagens até 30 MB: stream binário direto em disco.
  if (pathname.startsWith('/api/uploads/')) {
    return await handleUploadRequest(req, res, {
      readState,
      verifySession,
      sessionCookie,
      sessionAccount,
      secret: process.env.OPY_SESSION_SECRET,
      dataDir: localDataDir()
    });
  }
  if (pathname.startsWith('/legado/')) return await serveLegacy(req, res, pathname);
  // Webhook do gateway de pagamento (MEGA-UTAC4): sem sessão, autenticado pela assinatura HMAC; desligado fora de PAGAMENTOS_MODO=mock.
  if (path === '/api/webhook/pagamento') return await paymentWebhook(req, res);
  compressText(req, res);
  if (pathname.startsWith('/live/') && !pathname.startsWith('/live/recordings/')) return await proxyLive(req, res, pathname);
  // Documentação técnica de tempo real (OpenAPI/AsyncAPI/Guia Mobile): restrita à administração (nunca pública).
  if (pathname === '/docs/realtime' || pathname.startsWith('/docs/realtime/')) {
    const authHeader = String(req.headers.authorization || '');
    const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : sessionCookie(req);
    const sess = await verifySession(tok, process.env.OPY_SESSION_SECRET);
    const acc = sess ? sessionAccount((await readState()).data, sess) : null;
    if (!acc) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"error":"Autenticação necessária."}'); }
    if (roleOf(acc) !== 'admin') { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"error":"Acesso restrito à administração."}'); }
    const rel = pathname.slice('/docs/realtime'.length).replace(/^\/+/, '') || 'MOBILE_REALTIME_GUIDE.md';
    const docFile = resolve(docsRealtimeRoot, rel);
    if (!docFile.startsWith(docsRealtimeRoot + sep) || !types[extname(docFile)]) { res.writeHead(404); return res.end(); }
    try {
      const info = await stat(docFile);
      if (!info.isFile()) { res.writeHead(404); return res.end(); }
      res.setHeader('Content-Type', types[extname(docFile)]);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.end(await readFile(docFile));
    } catch { res.writeHead(404); return res.end(); }
  }
  if (path === '/api/community' || path === '/api/broadcasting/auth' || path === '/api/media' || path === '/api/link-image' || path === '/api/live/auth' || pathname.startsWith('/api/auth/google/') || pathname.startsWith('/live/recordings/')) {
    if (req.method === 'GET' && path === '/api/community') {
      const policy = cachePolicyForCommunityGet(url.searchParams);
      let cacheMeta = null;
      if (policy.cacheable) {
        const authHeader = String(req.headers.authorization || '');
        const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : sessionCookie(req);
        const sess = tok ? await verifySession(tok, process.env.OPY_SESSION_SECRET) : null;
        const active = sess ? await sessionActive(sess) : false;
        const scope = policy.shared && !active ? 'pub' : (active ? `${sess.accountId}:${sess.id}` : '');
        if (scope) {
          const version = getStateVersion();
          const cacheKey = `${scope}|${pathname}${url.search}`;
          const hit = apiCache.get(cacheKey, { version });
          if (hit) {
            res.setHeader('Cache-Control', hit.cacheControl);
            res.setHeader('ETag', hit.etag);
            if (etagMatches(req.headers['if-none-match'], hit.etag)) {
              res.setHeader('X-Opy-Cache', 'HIT-304');
              res.statusCode = 304;
              return res.end();
            }
            res.setHeader('X-Opy-Cache', 'HIT');
            res.setHeader('Content-Type', hit.contentType);
            return res.end(hit.body);
          }
          cacheMeta = { key: cacheKey, ttlMs: policy.ttlMs, version };
        }
      }
      conditionalRead(req, res, cacheMeta);
    }
    if (req.method === 'POST') {
      // Sem sessão válida (login, cadastro, verificação de @) o corpo é pequeno: só quem entrou pode mandar vídeo (até ~54 MB).
      const authHeader = String(req.headers.authorization || '');
      const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : sessionCookie(req);
      const signed = await verifySession(tok, process.env.OPY_SESSION_SECRET);
      const limit = path === '/api/broadcasting/auth' ? 8 * 1024 : (signed ? MAX_BODY_CHARS : MAX_PUBLIC_BODY);
      const length = Number(req.headers['content-length'] || 0);
      if (length > limit) { res.writeHead(413, { Connection: 'close' }); return res.end(); }
      // Envios grandes (foto, vídeo, arquivo) ficam inteiros na memória até gravar: no máximo 2 por conta e 16 no servidor ao mesmo tempo.
      if (signed && length > MAX_PUBLIC_BODY) {
        const mine = uploading.get(signed.accountId) || 0;
        if (mine >= UPLOADS_PER_ACCOUNT || uploadingTotal >= UPLOADS_TOTAL) {
          for await (const _ of req); // descarta o corpo sem guardar, para o navegador receber a mensagem
          res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '30' });
          return res.end(JSON.stringify({ error: mine >= UPLOADS_PER_ACCOUNT ? 'Espere o envio anterior terminar antes de mandar outro arquivo.' : 'Muitos envios agora. Tente de novo em alguns segundos.' }));
        }
        uploading.set(signed.accountId, mine + 1); uploadingTotal++;
        res.on('close', () => { const n = (uploading.get(signed.accountId) || 1) - 1; if (n > 0) uploading.set(signed.accountId, n); else uploading.delete(signed.accountId); uploadingTotal--; });
      }
      const parts = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > limit) { res.writeHead(413, { Connection: 'close' }); res.end(); return req.destroy(); } parts.push(chunk); }
      const rawText = Buffer.concat(parts).toString('utf8');
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (path === '/api/broadcasting/auth' && ct.includes('application/x-www-form-urlencoded')) {
        req.body = Object.fromEntries(new URLSearchParams(rawText));
      } else {
        try { req.body = JSON.parse(rawText); } catch { res.writeHead(400); return res.end(); }
      }
    }
    return handler(req, res);
  }
  // Link de compartilhamento: público de propósito (WhatsApp precisa ler as tags sem entrar). O servidor só expõe publicações e eventos públicos.
  if (/^\/[pe]\/[^/]+\/?$/.test(pathname) || path === '/api/share-image' || path === '/api/event-share-image' || path === '/api/share') return await shareHandler(req, res);
  const gate = await middleware(new Request(url, { headers: req.headers }));
  // Quem já está autenticado e acessa /entrar/ é redirecionado direto no servidor (evita GET /api/community 401 para visitantes).
  if (path === '/entrar' && (req.method === 'GET' || req.method === 'HEAD') && !url.searchParams.has('stay')) {
    const tok = sessionCookie(req);
    const sess = tok ? await verifySession(tok, process.env.OPY_SESSION_SECRET) : null;
    if (sess && await sessionActive(sess)) {
      const next = String(url.searchParams.get('next') || '/');
      const safe = next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && !next.includes('://') ? next : '/';
      res.writeHead(302, { Location: safe, 'Cache-Control': 'no-store' });
      return res.end();
    }
  }
  // Busca: só a apresentação pública ("/" para quem não entrou, /entrar/, robots e sitemap) é indexável; o resto da rede segue noindex e atrás do login.
  const indexable = path === '/' || path === '/entrar' || path === '/robots.txt' || path === '/sitemap.xml' || pathname.startsWith('/assets/');
  if (gate && path === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.removeHeader('X-Robots-Tag'); res.setHeader('Content-Type', types['.html']); res.setHeader('Cache-Control', 'no-cache');
    const entrarFile = join(root, 'entrar', 'index.html');
    const entrarInfo = await stat(entrarFile);
    const entrarEtag = `W/"${entrarInfo.size}-${Math.trunc(entrarInfo.mtimeMs)}"`;
    res.setHeader('ETag', entrarEtag);
    if (etagMatches(req.headers['if-none-match'], entrarEtag)) { res.statusCode = 304; return res.end(); }
    const k = `${entrarFile}|${entrarInfo.size}|${Math.trunc(entrarInfo.mtimeMs)}`;
    let buf = staticCache.get(k);
    if (!buf) { buf = await readFile(entrarFile); staticCache.set(k, buf, { bytes: buf.length }); }
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }
  if (gate) { res.writeHead(gate.status, Object.fromEntries(gate.headers)); return res.end(); }
  if (indexable) res.removeHeader('X-Robots-Tag');
  const file = resolve(root, '.' + decodeURIComponent(pathname) + (pathname.endsWith('/') ? 'index.html' : ''));
  if (!file.startsWith(root + sep) || !types[extname(file)]) { res.writeHead(404); return res.end(); }
  // Rota antiga de prévia/testes redireciona para /sobre/ em produção.
  if (path === '/sobre-a-previa') { res.writeHead(301, { Location: '/sobre/' }); return res.end(); }
  // Assets com versão na URL (?v=) nunca mudam: o navegador guarda por um ano e as páginas seguintes não baixam 1,8 MB de novo.
  // Páginas HTML, sw.js, manifest e APK oficial são revalidados para garantir atualizações limpas; o resto fica uma hora.
  const cache = (basename(file) === 'sw.js' || basename(file) === 'manifest.webmanifest' || extname(file) === '.apk') ? 'no-cache' : url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600';
  try {
    let targetFile = file;
    let info = await stat(targetFile);
    if (!info.isFile()) { res.writeHead(404); return res.end(); }
    let mime = types[extname(targetFile)];
    // Negociação transparente WebP para ícones/UI em /assets/opy/ quando existe irmão .webp pré-gerado (mantém .png intacto p/ fallback e OG).
    // UTAC 044 (A7): o Vary vai em todas as respostas desta URL (PNG, WebP e 304); só no WebP, uma cache podia guardar o PNG e servi-lo a todos.
    const negociavel = pathname.startsWith('/assets/opy/') && (mime === 'image/png' || mime === 'image/jpeg');
    if (negociavel) res.setHeader('Vary', 'Accept');
    if (negociavel && /\bimage\/webp\b/i.test(req.headers.accept || '')) {
      try {
        const webpFile = targetFile + '.webp';
        const webpInfo = await stat(webpFile);
        if (webpInfo.isFile() && webpInfo.size > 0 && webpInfo.size < info.size) {
          targetFile = webpFile;
          info = webpInfo;
          mime = 'image/webp';
        }
      } catch {}
    }
    if (extname(file) === '.apk') res.setHeader('Content-Disposition', 'attachment; filename="etnias.apk"');
    const etag = `W/"${info.size}-${Math.trunc(info.mtimeMs)}${mime === 'image/webp' && targetFile !== file ? '-w' : ''}"`;
    res.setHeader('ETag', etag);
    const hasRange = Boolean(req.headers.range && /^bytes=\d*-\d*$/.test(req.headers.range));
    if (!hasRange && etagMatches(req.headers['if-none-match'], etag)) {
      res.setHeader('Cache-Control', cache);
      res.statusCode = 304;
      return res.end();
    }
    // Streaming direto do disco para Range ou arquivos > 512 KB (vídeos de abertura, APK, fotos grandes) sem carregar tudo em RAM.
    if (hasRange || info.size > STATIC_CACHE_MAX_FILE_BYTES) {
      return sendFile(req, res, targetFile, info, mime, cache);
    }
    const cacheKey = `${targetFile}|${info.size}|${Math.trunc(info.mtimeMs)}`;
    let data = staticCache.get(cacheKey);
    if (!data) {
      data = await readFile(targetFile);
      staticCache.set(cacheKey, data, { bytes: data.length });
      res.setHeader('X-Opy-Cache', 'STATIC-MISS');
    } else {
      res.setHeader('X-Opy-Cache', 'STATIC-HIT');
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', cache);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', data.length);
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404); res.end(); }
 } catch (error) { console.error(`ERRO 400 ${req.method} ${String(req.url).split('?')[0]}: ${error.message}`); if (!res.headersSent) res.writeHead(400); res.end('Requisição inválida.'); }
});
server.headersTimeout = 20_000; server.requestTimeout = 10 * 60_000; server.keepAliveTimeout = 10_000;
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `A porta ${port} está ocupada. Feche a outra prévia ou use PORT=8102 node scripts/dev-opy.mjs.` : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`Etnias ouvindo em http://${host}:${port}`));
// LGPD: contas com pedido de exclusão vencido (30 dias) são apagadas de verdade, de hora em hora.
const purge = () => purgeDueAccounts().catch(error => console.error(`ERRO 503 limpeza LGPD: ${error.message}`));
setTimeout(purge, Number(process.env.OPY_PURGE_FIRST_MS) || 120_000).unref(); setInterval(purge, 3600_000).unref();
// UTAC 042.6: retenção do RUM (90 dias), de hora em hora.
const purgeMedicao = () => { try { purgeRum(localDataDir()); } catch (error) { console.error(`ERRO 503 limpeza RUM: ${error.message}`); } };
setTimeout(purgeMedicao, 150_000).unref(); setInterval(purgeMedicao, 3600_000).unref();
// Etnias Entregas 2.0: sincronização periódica de rastreamento e renovação proativa do token OAuth (§11, §14).
if (process.env.OPY_SHIPPING_POLL_DISABLED !== '1') {
  const pollShipping = async () => {
    try {
      const snap = (await readState()).data;
      const prevLen = (snap.shippingNotices || []).length;
      const res = await syncShipmentTracking({ baseDir: localDataDir(), state: snap });
      const newNotices = (snap.shippingNotices || []).slice(prevLen);
      if (res.updated > 0 || newNotices.length) {
        await transact(st => {
          if (newNotices.length) {
            st.shippingNotices ||= [];
            st.shippingNotices.push(...newNotices);
            if (st.shippingNotices.length > 600) st.shippingNotices = st.shippingNotices.slice(-600);
          }
        });
      }
    } catch {}
  };
  setTimeout(pollShipping, 180_000).unref();
  setInterval(pollShipping, 15 * 60_000).unref();
}
// Encerramento limpo: garante gravação em disco de qualquer escrita coalescida antes de parar o contêiner.
let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  try { await flushState(); } catch (err) { console.error(`ERRO flush ao receber ${signal}:`, err.message); }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
