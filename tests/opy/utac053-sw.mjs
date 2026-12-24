// UTAC 053 (Frentes D e E) — a página visitada abre da cópia guardada e atualiza-se por trás. Corre o preview/sw.js REAL num
// sandbox com caches por nome; a rede é uma função do teste. O que não pode acontecer: mostrar a tela de entrada a quem tem
// sessão, deixar páginas guardadas depois de sair, ou misturar HTML de uma versão com scripts de outra.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const O = 'https://etnias.site', SRC = readFileSync(join(import.meta.dirname, '..', '..', 'preview', 'sw.js'), 'utf8');
const app = (rota, v = '1') => `<!doctype html><html><head><link rel="stylesheet" href="/assets/preview.css?v=${v}"><script src="/assets/preview.js?v=${v}" defer></script></head><body class="opy-enabled opy-preview" data-preview-route="${rota}">${rota} ${v}</body></html>`;
const html = (corpo, extra = {}) => new Response(corpo, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...extra } });
const nunca = () => new Promise(() => {});
const DIA = 24 * 3600e3;

function sw(rede) {
  const ouve = {}, nomes = new Map(), idas = [];
  const chave = r => String(r?.url || new URL(String(r), O).href);
  const abre = async n => { if (!nomes.has(n)) nomes.set(n, new Map()); const m = nomes.get(n); return {
    async match(r) { return m.get(chave(r))?.clone(); }, async put(r, x) { m.set(chave(r), x); }, async delete(r) { return m.delete(chave(r)); },
    async keys() { return [...m.keys()].map(url => ({ url })); }, async add(r) { const x = await ctx.fetch(r); if (!x.ok) throw new TypeError('add'); m.set(chave(r), x); } }; };
  const ctx = {
    self: { addEventListener: (t, f) => { ouve[t] = f; }, location: { origin: O }, skipWaiting() {}, clients: { claim() {}, matchAll: async () => [] }, registration: { showNotification: async () => {} } },
    caches: { open: abre, keys: async () => [...nomes.keys()], delete: async n => nomes.delete(n) },
    fetch: async r => { const u = chave(r); idas.push(u.replace(O, '')); return rede(u.replace(O, ''), r); },
    Headers, Response, URL, Date, Promise, Set, Map, Math, Number, String, Array, Object, JSON, console, setTimeout, clearTimeout,
    Request: class { constructor(u, o = {}) { this.url = new URL(String(u?.url || u), O).href; this.method = 'GET'; Object.assign(this, o); } }
  };
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  const tarefas = [];
  const navega = (caminho, extra = {}) => { let p; ouve.fetch({ request: { method: 'GET', url: O + caminho, headers: { has: () => false }, mode: 'navigate', cache: 'default', ...extra }, respondWith: x => { p = x; }, waitUntil: x => tarefas.push(x) }); return p; };
  const mensagem = data => { ouve.message({ data, waitUntil: x => tarefas.push(x) }); };
  const assenta = async () => { while (tarefas.length) await Promise.allSettled(tarefas.splice(0)); await new Promise(r => setTimeout(r, 0)); };
  const tudo = () => [...nomes.values()].flatMap(m => [...m.keys()]).map(u => u.replace(O, '')).sort();
  const envelhece = ms => { for (const m of nomes.values()) for (const [k, x] of m) if (x.headers.has('x-opy-cached-at')) { const h = new Headers(x.headers); h.set('x-opy-cached-at', String(Date.now() - ms)); m.set(k, new Response(x.body, { status: x.status, headers: h })); } };
  return { navega, mensagem, assenta, tudo, idas, envelhece };
}
// Rede de um site com sessão: páginas do app na versão `s.v`; os assets respondem com a versão que está no servidor.
const site = s => u => { if (s.cai) throw new TypeError('sem rede'); if (u.startsWith('/assets/')) { if (s.semAsset) return new Response('', { status: 404 }); return new Response('asset ' + s.v, { status: 200, headers: { 'content-type': 'text/javascript' } }); } const rota = u.split('?')[0].replaceAll('/', '') || 'home'; return html(app(s.sessao === false ? 'entrar' : rota, s.v)); };
const texto = async p => /<body[^>]*>([^<]*)/.exec(await (await p).text())[1];
const depressa = async (p, que) => { const t = Date.now(); const r = await Promise.race([p, new Promise(r => setTimeout(() => r(null), 400))]); assert.ok(r, `${que}: ficou à espera da rede`); assert.ok(Date.now() - t < 200); return r; };

test('UTAC053: a página já visitada abre da cópia sem esperar pela rede', { timeout: 10_000 }, async () => {
  let presa = false; const s = { v: '1' }, x = sw(u => presa ? nunca() : site(s)(u));
  assert.equal(await texto(x.navega('/guardiao/')), 'guardiao 1'); await x.assenta();
  presa = true; assert.equal(await texto(depressa(x.navega('/guardiao/'), '2.ª visita')), 'guardiao 1');
});

test('UTAC053: a cópia atualiza-se por trás, e os scripts novos chegam antes da página que os pede', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => site(s)(u)); await texto(x.navega('/')); await x.assenta();
  s.v = '2'; assert.equal(await texto(x.navega('/')), 'home 1', 'a 1.ª abertura depois do deploy usa a versão guardada'); await x.assenta();
  assert.ok(x.tudo().includes('/assets/preview.js?v=2'), 'os scripts da versão nova já estão no aparelho');
  s.cai = true; assert.equal(await texto(x.navega('/')), 'home 2', 'a abertura seguinte já é a nova');
});

test('UTAC053: se faltar um script da versão nova, fica a página antiga inteira (nunca meia de cada)', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => site(s)(u)); await texto(x.navega('/')); await x.assenta();
  s.v = '2'; s.semAsset = true; await texto(x.navega('/')); await x.assenta();
  s.cai = true; assert.equal(await texto(x.navega('/')), 'home 1');
});

test('UTAC053: sem sessão, a tela de entrada nunca é guardada em «/» e apaga a cópia do app', { timeout: 10_000 }, async () => {
  const s = { v: '1', sessao: false }, x = sw(u => site(s)(u));
  assert.equal(await texto(x.navega('/')), 'entrar 1'); await x.assenta(); s.sessao = true;
  assert.equal(await texto(x.navega('/')), 'home 1', 'quem acabou de entrar vê o app, não a tela de entrada'); await x.assenta();
  s.sessao = false; await texto(x.navega('/')); await x.assenta();
  assert.equal(await texto(x.navega('/')), 'entrar 1', 'com a sessão caída a cópia do app sai');
});

test('UTAC053: resposta redirecionada (sessão caída noutra página) também apaga a cópia', { timeout: 10_000 }, async () => {
  let caiu = false; const s = { v: '1' }, x = sw(u => { const r = site(s)(u); if (caiu && u === '/chat/') Object.defineProperty(r, 'redirected', { value: true }); return r; });
  await texto(x.navega('/chat/')); await x.assenta(); assert.ok(x.tudo().includes('/chat/'));
  caiu = true; await texto(x.navega('/chat/')); await x.assenta(); assert.ok(!x.tudo().includes('/chat/'));
});

test('UTAC053: sair da conta apaga as páginas guardadas, além da API e das imagens', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => site(s)(u)); for (const c of ['/', '/chat/']) await texto(x.navega(c)); await x.assenta();
  x.mensagem('clear-private'); await x.assenta(); assert.deepEqual(x.tudo().filter(u => !u.startsWith('/assets/') && u !== '/offline/'), []);
});

test('UTAC053: recarregar vai buscar a versão do servidor', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => site(s)(u)); await texto(x.navega('/')); await x.assenta(); s.v = '2';
  assert.equal(await texto(x.navega('/', { cache: 'no-cache' })), 'home 2'); s.v = '3';
  assert.equal(await texto(x.navega('/', { cache: 'reload' })), 'home 3');
});

test('UTAC053: cópia com mais de 24 h não é servida de imediato, mas serve sem internet', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => site(s)(u)); await texto(x.navega('/')); await x.assenta(); x.envelhece(DIA + 6e4); s.v = '2';
  assert.equal(await texto(x.navega('/')), 'home 2'); await x.assenta(); x.envelhece(DIA + 6e4); s.cai = true;
  assert.equal(await texto(x.navega('/')), 'home 2', 'sem internet a cópia velha vale mais do que nada');
});

test('UTAC053: a mesma página com outra pesquisa usa a mesma cópia; /entrar/ e links partilhados vão sempre à rede', { timeout: 10_000 }, async () => {
  let presa = false; const s = { v: '1' }, x = sw(u => presa ? nunca() : /^\/[pe]\//.test(u) ? html('<!doctype html><html><body>publicação partilhada</body></html>') : site(s)(u));
  await texto(x.navega('/search/?query=a')); await texto(x.navega('/entrar/?next=%2F')); await (await x.navega('/p/abc')).text(); await x.assenta();
  assert.ok(!x.tudo().some(u => u.startsWith('/entrar')), 'a tela de entrada ficou guardada'); presa = true;
  assert.equal(await texto(depressa(x.navega('/search/?query=b'), 'pesquisa')), 'search 1');
  for (const c of ['/entrar/', '/p/abc']) assert.equal(await Promise.race([x.navega(c).then(() => 'cópia'), new Promise(r => setTimeout(() => r('rede'), 60))]), 'rede', c);
});

test('UTAC053: aquecer guarda páginas e scripts, só do próprio app, e não repete o que já está fresco', { timeout: 10_000 }, async () => {
  const s = { v: '1' }, x = sw(u => /^\/[pe]\//.test(u) ? html('<html><body>partilha</body></html>') : site(s)(u));
  x.mensagem({ aquecer: ['/chat/', '/guardiao/', 'https://exemplo.org/x', '/p/abc', '/entrar/', '/api/community'] }); await x.assenta();
  assert.deepEqual(x.tudo(), ['/assets/preview.css?v=1', '/assets/preview.js?v=1', '/chat/', '/guardiao/']);
  const n = x.idas.length; x.mensagem({ aquecer: ['/chat/', '/guardiao/'] }); await x.assenta(); assert.equal(x.idas.length, n, 'gastou dados a repetir');
  s.cai = true; assert.equal(await texto(x.navega('/chat/')), 'chat 1');
});
