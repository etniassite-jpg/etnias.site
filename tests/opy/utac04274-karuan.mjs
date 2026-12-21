// UTAC 042.7.4 — testes de regressão para os caminhos que os PRs #31–#34 do Karuan introduziram sem cobertura
// (0 testes, 0 mutação). Cada teste aqui foi visto a FALHAR com o código do PR revertido/mutado e a passar com ele
// (prova em _logs/UTAC042.7.4_SEG-2_TESTES_MUTACAO.md). Os valores de negócio estão em literal de propósito: é a
// regra que se protege, não a coerência interna (lição MC93-A).
//   #34 push.mjs   — ttl/urgency do payload chegam ao envio (chamada: 45 s, alta prioridade); sem eles, 1 dia e sem urgency
//   #34 calls.mjs  — call_start avisa só quem recebe, com o nome de quem liga; «Chamada perdida» só quando quem liga
//                    desiste enquanto ainda toca; mesma tag, para o aviso perdido substituir o de toque
//   #34 sw.js      — aviso de chamada fica na tela (requireInteraction), vibra e tem «Atender»; os outros não;
//                    «Atender» hoje só abre /chat/?call=<id> (igual a tocar no aviso)
//   #31/#32 stories.js — mídia em processamento (202): no máximo 15 novas tentativas de 2,5 s com o progresso; depois,
//                    erro com o código HTTP; story trocado/fechado para o ciclo; 'canplay' tira o «carregando»
// Os caminhos do servidor de mídia (#33), o encaminhamento do aviso no handler (#34) e os de #36/#37 estão em
// utac04274-karuan2.mjs (precisam do handler real com store em memória).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { sendPush } from '../../preview/server/push.mjs';
import * as calls from '../../preview/server/calls.mjs';
import * as chat from '../../preview/server/chat.mjs';

const plain = v => JSON.parse(JSON.stringify(v)); // objetos do vm têm outro Array.prototype

// ---------------------------------------------------------------- #34 push.mjs
const webpush = createRequire(new URL('../../preview/', import.meta.url))('web-push');
const vapid = webpush.generateVAPIDKeys();
const env = { OPY_VAPID_PUBLIC_KEY: vapid.publicKey, OPY_VAPID_PRIVATE_KEY: vapid.privateKey };
const sub = n => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });
const memStore = state => ({ readState: async () => ({ data: structuredClone(state) }), transact: async fn => { fn(state); return { data: state }; } });

test('#34 push: ttl e urgency do payload viram opções do envio; sem eles fica TTL de 1 dia e nenhuma urgency', async () => {
  const state = { pushSubscriptions: { u1: [sub(1)] } };
  const sent = [];
  const send = async (s, payload, opts) => { sent.push({ payload: JSON.parse(payload), opts }); };
  await sendPush(memStore(state), ['u1'], { title: 'Chamada', ttl: 45, urgency: 'high' }, env, send);
  assert.deepEqual(sent[0].opts, { TTL: 45, timeout: 10000, urgency: 'high' }, 'chamada: expira em 45 s e vai com alta prioridade');
  await sendPush(memStore(state), ['u1'], { title: 'Comentário' }, env, send);
  assert.deepEqual(sent[1].opts, { TTL: 86400, timeout: 10000 }, 'aviso comum: 1 dia');
  assert.equal(Object.hasOwn(sent[1].opts, 'urgency'), false, 'sem urgency no payload não se inventa uma');
  await sendPush(memStore(state), ['u1'], { title: 'texto', ttl: '45' }, env, send);
  assert.equal(sent[2].opts.TTL, 86400, 'ttl que não é número não é aceito');
  await sendPush(memStore(state), ['u1'], { title: 'zero', ttl: 0 }, env, send);
  assert.equal(sent[3].opts.TTL, 0, 'ttl 0 (número) é respeitado');
});

// ---------------------------------------------------------------- #34 calls.mjs
const alice = { id: '11111111-1111-4111-8111-111111111111', name: 'Ana' };
const bob = { id: '22222222-2222-4222-8222-222222222222', name: 'Beto' };
const key = p => 'id:' + p.id;
const offer = { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' };
const answer = { type: 'answer', sdp: 'v=0\r\no=- 3 4 IN IP4 127.0.0.1\r\n' };
function fresh() {
  const s = { accounts: [alice, bob], dms: [] };
  for (const [from, to] of [[alice, bob], [bob, alice]]) chat.chatAction(s, from, { action: 'dm', toKey: key(to), text: 'Oi', clientId: randomUUID() });
  return s;
}
const start = (s, kind = 'video', now = 1000) => calls.callAction(s, alice, { action: 'call_start', toKey: key(bob), kind, offer }, now);

test('#34 call_start: o aviso vai só para quem recebe, com o nome de quem liga, 45 s e alta prioridade', () => {
  const s = fresh();
  const r = start(s, 'video');
  assert.deepEqual(r.notify, [bob.id], 'só quem recebe a chamada');
  assert.deepEqual(r.push, {
    kind: 'call', callId: r.callId, title: 'Chamada de vídeo de Ana', body: 'Toque para atender no Etnias.',
    href: `/chat/?call=${r.callId}`, tag: `call-${r.callId}`, ttl: 45, urgency: 'high'
  });
  assert.equal(start(fresh(), 'audio').push.title, 'Chamada de voz de Ana');
});

test('#34 call_end: «Chamada perdida» só quando quem liga desiste enquanto ainda toca, com a mesma tag do toque', () => {
  const s = fresh();
  const r = start(s, 'video');
  const end = calls.callAction(s, alice, { action: 'call_end', callId: r.callId }, 2000);
  assert.deepEqual(end.notify, [bob.id]);
  assert.deepEqual(end.push, { kind: 'call_missed', title: 'Chamada perdida', body: 'Ana ligou para você (vídeo).', href: '/chat/', tag: `call-${r.callId}`, urgency: 'normal' });
  assert.equal(end.push.tag, r.push.tag, 'mesma tag: o aviso perdido substitui o de toque no aparelho');
  assert.equal(Object.hasOwn(end.push, 'ttl'), false, 'perdida usa o TTL padrão (1 dia), não os 45 s do toque');
  const s2 = fresh(); const r2 = start(s2, 'audio');
  assert.equal(calls.callAction(s2, alice, { action: 'call_end', callId: r2.callId }, 2000).push.body, 'Ana ligou para você (voz).');
});

test('#34 call_end: recusar, ou encerrar uma chamada já atendida, não gera aviso', () => {
  const s = fresh();
  const r = start(s);
  const declined = calls.callAction(s, bob, { action: 'call_end', callId: r.callId }, 2000);
  assert.equal(declined.rt.status, 'declined');
  assert.equal(declined.notify, undefined, 'quem recusa não recebe «Chamada perdida» de si mesmo');
  assert.equal(declined.push, undefined);
  const s2 = fresh();
  const r2 = start(s2);
  calls.callAction(s2, bob, { action: 'call_accept', callId: r2.callId, answer }, 1500);
  const ended = calls.callAction(s2, alice, { action: 'call_end', callId: r2.callId }, 9000);
  assert.equal(ended.rt.status, 'ended');
  assert.equal(ended.notify, undefined, 'chamada atendida e encerrada não é perdida');
  assert.equal(ended.push, undefined);
  // R1-A3: o toque expirou (45 s, settleCalls → missed) e só depois quem liga desliga — não é «Chamada perdida» por aviso.
  const s3 = fresh();
  const r3 = start(s3, 'video', 1000);
  const tarde = calls.callAction(s3, alice, { action: 'call_end', callId: r3.callId }, 1000 + 45001);
  assert.equal(tarde.notify, undefined, 'toque já expirado: desligar depois não gera aviso');
  assert.equal(tarde.push, undefined);
});

// ---------------------------------------------------------------- #34 sw.js
const SW = readFileSync(new URL('../../preview/sw.js', import.meta.url), 'utf8');
function serviceWorker(openClients = []) {
  const handlers = {}, shown = [], opened = [];
  const g = {
    addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting() {}, location: { origin: 'https://etnias.site' },
    registration: { showNotification: async (title, opts) => { shown.push({ title, opts: plain(opts) }); } },
    clients: { matchAll: async () => openClients, openWindow: async href => { opened.push(href); }, claim() {} },
    navigator: {}, caches: {}, URL, Request: class {}, Response: class {}, fetch: async () => ({}), console, Promise
  };
  g.self = g; vm.createContext(g); vm.runInContext(SW, g);
  const push = async data => { let p; handlers.push({ data: { json: () => data, text: () => '' }, waitUntil(x) { p = x; } }); await p; };
  const click = async (data, action = '') => { let p, closed = false; handlers.notificationclick({ action, notification: { data, close() { closed = true; } }, waitUntil(x) { p = x; } }); await p; return closed; };
  return { shown, opened, push, click };
}

test('#34 sw.js: aviso de chamada fica na tela, vibra e tem «Atender»; os outros avisos não', async () => {
  const sw = serviceWorker();
  await sw.push({ kind: 'call', title: 'Chamada de vídeo de Ana', body: 'Toque para atender no Etnias.', href: '/chat/?call=c1', tag: 'call-c1' });
  const call = sw.shown[0];
  assert.equal(call.title, 'Chamada de vídeo de Ana');
  assert.equal(call.opts.requireInteraction, true, 'chamada não some sozinha da tela');
  assert.deepEqual(call.opts.vibrate, [350, 180, 350, 180, 350, 180, 350]);
  assert.deepEqual(call.opts.actions, [{ action: 'answer', title: 'Atender' }]);
  assert.deepEqual(call.opts.data, { href: '/chat/?call=c1', kind: 'call' });
  assert.equal(call.opts.renotify, true); assert.equal(call.opts.tag, 'call-c1');
  await sw.push({ kind: 'call_missed', title: 'Chamada perdida', body: 'Ana ligou para você (vídeo).', href: '/chat/', tag: 'call-c1' });
  await sw.push({ title: 'Ana comentou', body: 'oi', href: '/#post-1', tag: 'post-1' });
  for (const [n, kind] of [[1, 'call_missed'], [2, '']]) {
    const { opts } = sw.shown[n];
    for (const k of ['requireInteraction', 'vibrate', 'actions']) assert.equal(Object.hasOwn(opts, k), false, `${kind || 'comum'} sem ${k}`);
    assert.equal(opts.data.kind, kind);
  }
  assert.equal(sw.shown[1].opts.renotify, true, 'R1-A5: «Chamada perdida» com a mesma tag volta a alertar (não substitui o toque em silêncio)');
});

test('#34 sw.js: «Atender» hoje só abre /chat/?call=<id> — o mesmo que tocar no aviso (a chamada é atendida na página)', async () => {
  const sw = serviceWorker();
  const closed = await sw.click({ href: '/chat/?call=c1', kind: 'call' }, 'answer');
  assert.equal(closed, true);
  assert.deepEqual(sw.opened, ['https://etnias.site/chat/?call=c1']);
  await sw.click({ href: '/chat/?call=c1', kind: 'call' });
  assert.deepEqual(sw.opened, ['https://etnias.site/chat/?call=c1', 'https://etnias.site/chat/?call=c1'], 'botão e corpo do aviso levam ao mesmo sítio');
  const navigated = [];
  const tab = { focus() { navigated.push('focus'); return this; }, navigate: async href => { navigated.push(href); return tab; } };
  await serviceWorker([tab]).click({ href: '/chat/?call=c2', kind: 'call' }, 'answer');
  assert.deepEqual(navigated, ['https://etnias.site/chat/?call=c2', 'focus'], 'com o app aberto, navega a aba existente');
});

// ---------------------------------------------------------------- #31/#32 stories.js (vm com DOM mínimo)
const STORIES = readFileSync(new URL('../../preview/stories.js', import.meta.url), 'utf8');
class El {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase(); this.children = []; this.handlers = {}; this.dataset = {}; this.attrs = {};
    this.hidden = false; this.textContent = ''; this.className = ''; this.parent = null; this.open = false;
    const cls = new Set(); this.cls = cls;
    this.classList = { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c),
      toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; if (on) cls.add(c); else cls.delete(c); return on; } };
    this.style = { setProperty() {}, removeProperty() {} };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f) { (this.handlers[t] ||= []).push(f); } removeEventListener() {}
  fire(t, extra = {}) { return Promise.all((this.handlers[t] || []).map(f => f({ type: t, target: this, preventDefault() {}, stopPropagation() {}, ...extra }))); }
  append(...c) { for (const x of c) { if (x && typeof x === 'object') x.parent = this; this.children.push(x); } }
  prepend(...c) { this.children.unshift(...c); } replaceChildren(...c) { this.children = []; this.append(...c); }
  get firstElementChild() { return this.children.find(c => c && typeof c === 'object') || null; }
  querySelector(sel) { const t = sel.toUpperCase(); const walk = n => { for (const c of n.children) { if (!c || typeof c !== 'object') continue; if (c.tagName === t) return c; const r = walk(c); if (r) return r; } return null; }; return walk(this); }
  querySelectorAll() { return []; } contains(x) { return x === this || this.children.some(c => c && typeof c === 'object' && c.contains(x)); }
  matches() { return false; } focus() {} click() { this.fire('click'); } remove() {} select() {}
  getBoundingClientRect() { return { width: 400, height: 700, left: 0, top: 0 }; } getContext() { return { drawImage() {} }; }
  play() { return Promise.resolve(); } pause() {} load() {}
  showModal() { this.open = true; } close() { this.open = false; this.fire('close'); }
  set innerHTML(v) { this.html = v; } get innerHTML() { return this.html || ''; }
  text() { return [this.textContent, ...this.children.map(c => (c && typeof c === 'object' ? c.text() : String(c)))].filter(Boolean).join(' '); }
}
function storyViewer(probe) {
  const nodes = new Map(), timers = [], fetches = [];
  const $ = sel => { if (!nodes.has(sel)) nodes.set(sel, new El(sel === '#story-viewer-media' ? 'div' : 'div')); return nodes.get(sel); };
  const viewer = new El('dialog');
  const stories = [
    { id: 's1', author: 'Ana', authorKey: 'id:a', createdAt: Date.now() - 6e4, expiresAt: Date.now() + 864e5, media: { url: '/api/media?id=v1', kind: 'video', name: 'v.mp4' }, own: false },
    { id: 's2', author: 'Ana', authorKey: 'id:a', createdAt: Date.now() - 3e4, expiresAt: Date.now() + 864e5, text: 'só texto', own: false }
  ];
  const S = {
    $, make: (tag, text, cls) => { const e = new El(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; },
    api: async () => ({}), change: async () => ({}), toast() {}, showError() {}, avatarNode: () => new El('span'), openProfile() {},
    plural: (n, a, b) => `${n} ${n === 1 ? a : b}`, state: { stories }, isSeen: () => false, markSeen() {}, render() {}, refresh() {}
  };
  const document = { getElementById: id => (id === 'story-viewer' ? viewer : null), addEventListener() {}, createElement: t => new El(t),
    documentElement: new El('html'), hidden: false, execCommand() {} };
  const g = {
    OpyShared: S, document, localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false }),
    location: { origin: 'https://etnias.site', search: '', pathname: '/', hash: '' }, history: { replaceState() {} }, navigator: {},
    performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, addEventListener() {},
    setTimeout: (fn, ms) => { timers.push({ fn, ms, done: false }); return timers.length; }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].done = true; },
    setInterval: () => 0, clearInterval() {}, Image: class extends El { constructor() { super('img'); } }, CSS: { escape: s => s }, OpyUI: { confirm: async () => false },
    fetch: async (url, opts) => { fetches.push({ url, opts: plain(opts) }); return probe(fetches.length); }, URLSearchParams, console, Promise, Date, Math, Number, JSON, Error
  };
  g.window = g; vm.createContext(g); vm.runInContext(STORIES, g);
  const slot = $('#story-viewer-media');
  const media = () => slot.querySelector('video');
  const pendentes = () => timers.filter(t => !t.done && t.ms === 2500);
  const correr = t => { t.done = true; t.fn(); };
  return { g, viewer, slot, media, fetches, pendentes, correr, open: id => g.OpyStories.open(id), next: () => $('.sv-nav-next').click() };
}
const r202 = progress => ({ status: 202, json: async () => ({ processing: true, progress }) });

test('#31 stories: vídeo em processamento (202) — 15 novas tentativas de 2,5 s com o progresso, depois erro com «HTTP 202»', async () => {
  const sv = storyViewer(() => r202(40));
  assert.equal(sv.open('s1'), true);
  for (let n = 1; n <= 15; n++) {
    const v = sv.media(); assert.ok(v, `tentativa ${n}: há um <video> no slot`);
    await v.fire('error');
    assert.equal(sv.fetches.length, n);
    assert.match(sv.slot.text(), /Otimizando vídeo… \(40%\)/, 'mostra o progresso que o servidor devolveu');
    const p = sv.pendentes(); assert.equal(p.length, 1, `tentativa ${n}: uma nova tentativa agendada em 2,5 s`);
    sv.correr(p[0]);
  }
  await sv.media().fire('error');
  assert.equal(sv.fetches.length, 16, '15 novas tentativas + a sonda final');
  assert.equal(sv.pendentes().length, 0, 'na 16.ª falha não se agenda mais nada');
  assert.match(sv.slot.text(), /Não foi possível carregar este story\./);
  assert.match(sv.slot.text(), /HTTP 202/, 'o erro mostra o código HTTP da sonda');
  assert.match(sv.slot.text(), /Tentar novamente/);
  assert.deepEqual(sv.fetches[0], { url: '/api/media?id=v1', opts: { method: 'GET', headers: { Range: 'bytes=0-1' }, credentials: 'same-origin', cache: 'no-store' } },
    'a sonda pede 2 bytes, sem cache, com a sessão');
});

test('#32 stories: sem 202 não há nova tentativa — erro na hora com HTTP e o código da mídia', async () => {
  const sv = storyViewer(() => ({ status: 404, json: async () => ({}) }));
  sv.open('s1');
  const v = sv.media(); v.error = { code: 4 };
  await v.fire('error');
  assert.equal(sv.pendentes().length, 0);
  assert.match(sv.slot.text(), /Não foi possível carregar este story\./);
  assert.match(sv.slot.text(), /HTTP 404 · mídia 4/);
  assert.equal(sv.viewer.classList.contains('is-loading'), false, 'R1-A4: o «carregando» sai quando o erro aparece');
  const sv3 = storyViewer(() => ({ status: 200, json: async () => ({}) }));
  sv3.open('s1');
  await sv3.media().fire('error');
  assert.equal(sv3.pendentes().length, 0, 'R1-A4: só o 202 tem novas tentativas (200 não)');
  assert.match(sv3.slot.text(), /HTTP 200/);
  const botao = sv3.slot.children[0].children.find(c => c.textContent === 'Tentar novamente');
  botao.handlers.click ? botao.fire('click') : botao.onclick({ stopPropagation() {} });
  assert.ok(sv3.media(), 'R1-A4: «Tentar novamente» volta a carregar o vídeo');
  assert.equal(sv3.viewer.classList.contains('is-loading'), true);
  const sv2 = storyViewer(() => { throw new Error('Failed to fetch'); });
  sv2.open('s1');
  await sv2.media().fire('error');
  assert.match(sv2.slot.text(), /Failed to fetch/, 'falha de rede aparece no detalhe');
});

test('#31 stories: trocar de story ou fechar o visualizador para o ciclo de novas tentativas', async () => {
  const sv = storyViewer(() => r202(10));
  sv.open('s1');
  await sv.media().fire('error');
  const [p] = sv.pendentes();
  sv.viewer.close();
  sv.correr(p);
  assert.equal(sv.media(), null, 'fechado: não volta a pôr vídeo no slot');
  await new Promise(r => setImmediate(r));
  assert.equal(sv.fetches.length, 1, 'fechado: nenhuma sonda nova');
  const sv2 = storyViewer(() => r202(10));
  sv2.open('s1');
  const antigo = sv2.media();
  await antigo.fire('error');
  const [p2] = sv2.pendentes();
  sv2.next(); // vai para o story s2 (só texto)
  await antigo.fire('error');
  assert.equal(sv2.fetches.length, 1, 'R1-A4: erro tardio do vídeo antigo não sonda nem escreve no story novo');
  assert.doesNotMatch(sv2.slot.text(), /Otimizando|Não foi possível/);
  sv2.correr(p2);
  assert.equal(sv2.media(), null, 'outro story: o vídeo antigo não volta');
  assert.equal(sv2.fetches.length, 1);
});

test('#32 stories: «canplay» já tira o «carregando» (antes só «playing»)', async () => {
  const sv = storyViewer(() => r202(0));
  sv.open('s1');
  assert.equal(sv.viewer.classList.contains('is-loading'), true);
  await sv.media().fire('canplay');
  assert.equal(sv.viewer.classList.contains('is-loading'), false);
});

// ---------------------------------------------------------------- Fase 2: a /privacidade/ diz o que o aviso de chamada mostra
test('/privacidade/: o item «Avisos no aparelho» diz que o aviso de chamada mostra o nome e quando chega «Chamada perdida»', () => {
  const legal = readFileSync(new URL('../../preview/legal.php', import.meta.url), 'utf8');
  const li = legal.match(/<li><strong>Avisos no aparelho:<\/strong>[\s\S]*?<\/li>/)?.[0] || '';
  assert.match(li, /O aviso de chamada mostra o nome de quem liga e se a chamada é de voz ou de vídeo \(numa chamada em grupo, o nome de quem começou e o nome do grupo\);/);
  assert.match(li, /se a pessoa desligar antes de você atender, chega um aviso de «Chamada perdida» com o nome dela\./);
  // A frase só é verdadeira enquanto o servidor fizer isto (ver os testes de call_end acima): título com o nome no toque,
  // «Chamada perdida» com o nome no corpo.
  const s = fresh(); const r = start(s, 'video');
  assert.match(r.push.title, /Ana/);
  assert.match(calls.callAction(s, alice, { action: 'call_end', callId: r.callId }, 2000).push.body, /^Ana /);
  // R1-A2: na chamada em grupo o aviso leva «<quem começou> · <grupo>» (preview/server/groupcalls.mjs:54).
  assert.match(readFileSync(new URL('../../preview/server/groupcalls.mjs', import.meta.url), 'utf8'), /title: `\$\{me\.name\} · \$\{g\.name\}`/);
});
