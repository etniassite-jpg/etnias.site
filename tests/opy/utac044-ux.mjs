// UTAC 044: (A) o toque no /guardiao/ não espera pela pintura nítida do globo nem pela montagem da tela nova;
// (B) o gate-baseline apanha um package-lock.json do gerador alterado sem regenerar; (C) Vary: Accept em PNG, WebP e 304.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './helpers-server.mjs';

const fonte = f => readFile(new URL('../../' + f, import.meta.url), 'utf8');

// DOM mínimo com relógio manual: quadro() corre os requestAnimationFrame pendentes, temporizadores() os setTimeout.
function pagina() {
  const pinturas = []; const rafs = []; const tempos = []; const observadores = []; const janela = {}; const rolagens = [];
  class No {
    constructor(tag) { this.tag = tag; this.filhos = []; this.pai = null; this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.atributos = {}; this.className = ''; this.ouvintes = {};
      const no = this; const lista = () => no.className.split(/\s+/).filter(Boolean);
      this.classList = { contains: c => lista().includes(c), add: (...c) => { no.className = [...new Set([...lista(), ...c])].join(' '); }, remove: (...c) => { no.className = lista().filter(x => !c.includes(x)).join(' '); }, toggle: (c, on = !lista().includes(c)) => { if (on) no.classList.add(c); else no.classList.remove(c); return on; } }; }
    set textContent(v) { this.texto = String(v); this.filhos = []; } get textContent() { return (this.texto || '') + this.filhos.map(f => f.textContent ?? '').join(''); }
    set innerHTML(v) { this.texto = String(v); }
    get firstChild() { return this.filhos[0] || null; } get childNodes() { return this.filhos; } get children() { return this.filhos; } get options() { return this.filhos; }
    get isConnected() { return this === raiz || !!this.pai?.isConnected; }
    append(...f) { for (const x of f) { if (x instanceof No) { x.pai = this; } this.filhos.push(x); } } appendChild(x) { this.append(x); return x; } prepend(...f) { this.append(...f); }
    replaceChildren(...f) { for (const x of this.filhos) if (x instanceof No) x.pai = null; this.filhos = []; this.append(...f); }
    remove() { if (this.pai) this.pai.filhos = this.pai.filhos.filter(x => x !== this); this.pai = null; }
    setAttribute(k, v) { this.atributos[k] = String(v); if (k === 'class') this.className = String(v); } getAttribute(k) { return this.atributos[k] ?? null; } removeAttribute(k) { delete this.atributos[k]; }
    addEventListener(t, fn) { (this.ouvintes[t] ||= []).push(fn); } scrollIntoView() { rolagens.push(this.className); } focus() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 500 }; }
    querySelectorAll(s) { const c = s.replace(/^\./, ''); const r = []; const v = n => { for (const f of n.filhos) if (f instanceof No) { if (f.classList.contains(c)) r.push(f); v(f); } }; v(this); return r; }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    getContext() { const tela = this; const px = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      return { createImageData: px, getImageData: (x, y, w, h) => px(w, h), putImageData: () => pinturas.push(Math.max(tela.width, tela.height)), drawImage() {}, fillRect() {}, fill() {}, scale() {} }; }
  }
  const raiz = new No('div');
  const document = { createElement: t => new No(t), createElementNS: (n, t) => new No(t), createDocumentFragment: () => new No('frag'), getElementById: () => raiz, querySelector: s => raiz.querySelector(s), addEventListener() {}, documentElement: new No('html'), body: new No('body') };
  const armazem = { getItem: () => null, setItem() {}, removeItem() {} };
  const dados = { denuncias: [], terras: [], pontos: [], trilhas: [], vegetacao: [], stats: {}, tipos: {}, me: {} };
  const ctx = { document, console, performance, navigator: { onLine: true }, location: { hash: '' }, history: { replaceState() {} }, localStorage: armazem, sessionStorage: armazem, Path2D: class {},
    Option: class extends No { constructor(l, v) { super('option'); this.textContent = l; this.value = v; } },
    Image: class { set src(v) { tempos.push(() => this.onload?.()); } },
    ResizeObserver: class { constructor(fn) { this.fn = fn; } observe() { observadores.push(this.fn); } disconnect() {} },
    fetch: async () => ({ ok: true, status: 200, json: async () => structuredClone(dados) }),
    requestAnimationFrame: fn => rafs.push(fn), cancelAnimationFrame() {}, setTimeout: fn => tempos.push(fn), clearTimeout: id => { if (id) tempos[id - 1] = null; }, setInterval() {}, clearInterval() {}, addEventListener: (t, fn) => { (janela[t] ||= []).push(fn); } };
  ctx.window = ctx; vm.createContext(ctx);
  const micro = () => new Promise(r => setImmediate(r));
  return { ctx, raiz, pinturas, micro, rolagens, janela: t => (janela[t] || []).forEach(fn => fn({})),
    corre: async f => { vm.runInContext(await fonte(f), ctx, { filename: f }); await micro(); },
    redimensiona: () => observadores.splice(0).forEach(fn => fn([{ contentRect: { width: 400, height: 500 } }])),
    quadro: async () => { for (const fn of rafs.splice(0)) fn(performance.now()); await micro(); },
    temporizadores: async () => { const n = tempos.length; for (let i = 0; i < n; i++) { const fn = tempos[i]; tempos[i] = null; fn?.(); } await micro(); } };
}
const NITIDA = 300; // a pintura leve tem 135 px no lado maior; a nítida, 500
const nitidas = p => p.pinturas.filter(x => x > NITIDA).length;
async function assenta(p) { for (let i = 0; i < 4; i++) { p.redimensiona(); await p.temporizadores(); await p.quadro(); } await p.temporizadores(); }

test('mapa: recriar com as texturas em memória não pinta nítido dentro do toque, e pinta uma só vez a seguir', async () => {
  const p = pagina(); await p.corre('preview/guardiao-br-geo.js'); await p.corre('preview/guardiao-map.js');
  const abre = () => { const c = p.ctx.document.createElement('div'); p.raiz.replaceChildren(c); p.ctx.OpyGeoMap.create(c, {}); return c; };
  abre(); await assenta(p); assert.ok(nitidas(p) > 0, 'controlo: a 1.ª abertura tem de chegar à pintura nítida');
  p.pinturas.length = 0;
  abre(); await p.micro(); await p.quadro(); p.redimensiona(); await p.quadro();
  assert.ok(p.pinturas.length > 0, 'o globo tem de aparecer logo, em versão leve');
  assert.equal(nitidas(p), 0, `pinturas nítidas antes do temporizador: ${p.pinturas}`);
  await assenta(p);
  assert.equal(nitidas(p), 1, `depois de assentar: ${p.pinturas}`);
});

test('mapa: aba escondida ao carregar (temporizadores correm, quadros não): a última pintura é a nítida', async () => {
  const p = pagina(); await p.corre('preview/guardiao-br-geo.js'); await p.corre('preview/guardiao-map.js');
  const c = p.ctx.document.createElement('div'); p.raiz.replaceChildren(c); p.ctx.OpyGeoMap.create(c, {}); p.redimensiona();
  for (let i = 0; i < 4; i++) await p.temporizadores(); // texturas chegam e o prazo da nítida passa, sem um único quadro
  await p.quadro(); await p.temporizadores(); await p.quadro(); await p.temporizadores();
  assert.ok(p.pinturas.at(-1) > NITIDA, `o globo ficou desfocado: ${p.pinturas}`);
});

test('mapa: alternar «Mapa» pinta leve no toque e nítido depois', async () => {
  const p = pagina(); await p.corre('preview/guardiao-br-geo.js'); await p.corre('preview/guardiao-map.js');
  const c = p.ctx.document.createElement('div'); p.raiz.replaceChildren(c); p.ctx.OpyGeoMap.create(c, {}); await assenta(p); p.pinturas.length = 0;
  const chip = c.querySelectorAll('.opy-gm-chip').find(b => /Mapa/.test(b.textContent)); assert.ok(chip, 'botão «Mapa» não encontrado');
  chip.onclick(); assert.ok(p.pinturas.length > 0); assert.equal(nitidas(p), 0);
  await assenta(p); assert.equal(nitidas(p), 1);
});

test('mapa retirado da página antes do temporizador: não gasta a pintura nítida', async () => {
  const p = pagina(); await p.corre('preview/guardiao-br-geo.js'); await p.corre('preview/guardiao-map.js');
  const c = p.ctx.document.createElement('div'); p.raiz.replaceChildren(c); p.ctx.OpyGeoMap.create(c, {}); await assenta(p); p.pinturas.length = 0;
  c.querySelectorAll('.opy-gm-chip').find(b => /Mapa/.test(b.textContent)).onclick(); p.raiz.replaceChildren();
  await assenta(p); assert.equal(nitidas(p), 0);
});

test('guardiao.js: o toque acende o cartão já e só depois monta a tela nova', async () => {
  const p = pagina(); await p.corre('preview/guardiao.js'); await p.micro();
  const cartao = t => p.raiz.querySelectorAll('.gf-v2-action').find(b => b.textContent.includes(t));
  const palco = p.raiz.querySelector('.gf-stage'); assert.ok(palco, 'a página não montou');
  assert.ok(cartao('VER O MAPA').classList.contains('is-on'));
  cartao('DENUNCIAR').onclick();
  assert.ok(cartao('DENUNCIAR').classList.contains('is-on')); assert.equal(cartao('DENUNCIAR').getAttribute('aria-current'), 'page');
  assert.ok(!cartao('VER O MAPA').classList.contains('is-on')); assert.equal(cartao('VER O MAPA').getAttribute('aria-current'), 'false');
  assert.equal(p.raiz.querySelector('.gf-stage'), palco, 'a tela nova foi montada dentro do toque');
  await p.quadro(); assert.equal(p.raiz.querySelector('.gf-stage'), palco, 'a tela nova foi montada antes da pintura');
  await p.temporizadores();
  assert.notEqual(p.raiz.querySelector('.gf-stage'), palco); assert.ok(p.raiz.querySelector('.gf-den-wrap'), 'a tela de denúncia não apareceu');
  assert.ok(cartao('DENUNCIAR').classList.contains('is-on'));
});

test('guardiao.js: a navegação mais recente ganha à que espera pela pintura; a tela nova é trazida à vista', async () => {
  const p = pagina(); await p.corre('preview/guardiao.js'); await p.micro();
  const toca = t => p.raiz.querySelectorAll('.gf-v2-action').find(b => b.textContent.includes(t)).onclick();
  const assentar = async () => { for (let i = 0; i < 3; i++) { await p.quadro(); await p.temporizadores(); } };
  toca('DENUNCIAR'); p.ctx.location.hash = '#mapa'; p.janela('hashchange'); await assentar();
  assert.equal(p.raiz.querySelector('.gf-den-wrap'), null, 'o toque antigo passou por cima do hashchange');
  toca('COLETAR'); toca('DENUNCIAR'); await assentar();
  assert.ok(p.raiz.querySelector('.gf-den-wrap'), 'o último toque é o que vale');
  assert.ok(p.rolagens.some(c => c.includes('gf-stage')), 'a tela nova não foi trazida à vista');
});

test('gate-baseline: lock do gerador alterado sem regenerar reprova; o commit atual passa nesse limite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-gate-'));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index'), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (args, input) => { const r = spawnSync('git', args, { env, input, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const gate = ref => new Promise(ok => execFile('bash', ['scripts/gate-baseline.sh'], { env: { ...process.env, GATE_REF: ref, GITHUB_STEP_SUMMARY: '' } }, (e, out, err) => ok({ status: e ? e.code : 0, tudo: out + err })));
  try {
    const LOCK = 'scripts/gerar-entrar-bundle/package-lock.json';
    // Um commit solto com os ficheiros do disco (nenhum ref nem o índice do repositório mudam).
    const commitCom = trocas => { git(['read-tree', 'HEAD']);
      for (const [f, conteudo] of Object.entries(trocas)) git(['update-index', '--add', '--cacheinfo', `100644,${git(['hash-object', '-w', '--stdin'], conteudo)},${f}`]);
      return git(['commit-tree', git(['write-tree']), '-p', 'HEAD', '-m', 'teste']); };
    const disco = {}; for (const f of ['preview/entrar.js', 'preview/entrar.css', 'preview/page.php', 'scripts/gerar-entrar-bundle.mjs', LOCK]) disco[f] = (await fonte(f)).replaceAll('\r\n', '\n');
    const [bom, mau] = await Promise.all([gate(commitCom(disco)), gate(commitCom({ ...disco, [LOCK]: disco[LOCK].replace('{', '{ ') }))]);
    assert.match(bom.tudo, /ok\s+entrar\.js: sha das fontes\/corpo que não batem\s+medido=0/, bom.tudo);
    assert.equal(mau.status, 1); assert.match(mau.tudo, /FALHOU\s+entrar\.js: sha das fontes/); assert.match(mau.tudo, /FALHOU\s+entrar\.css: sha das fontes/);
    assert.match(mau.tudo, /package-lock\.json mudou/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('imagens de /assets/opy/: Vary: Accept em PNG, WebP e 304; o ícone da Apple tem WebP menor', async () => {
  const png = await stat(new URL('../../public_html/assets/opy/apple-touch-icon.png', import.meta.url));
  const webp = await stat(new URL('../../public_html/assets/opy/apple-touch-icon.png.webp', import.meta.url));
  assert.ok(webp.size > 0 && webp.size < png.size, `${webp.size} >= ${png.size}: o servidor não o escolheria`);
  const s = await startServer();
  try {
    const url = s.base + '/assets/opy/apple-touch-icon.png';
    const pede = (accept, extra = {}) => fetch(url, { headers: { accept, ...extra } });
    const a = await pede('image/png'), b = await pede('image/webp');
    assert.equal(a.headers.get('content-type'), 'image/png'); assert.equal(b.headers.get('content-type'), 'image/webp');
    assert.equal(a.headers.get('vary'), 'Accept'); assert.equal(b.headers.get('vary'), 'Accept');
    const c = await pede('image/png', { 'if-none-match': a.headers.get('etag') });
    assert.equal(c.status, 304); assert.equal(c.headers.get('vary'), 'Accept');
    const css = await fetch(s.base + '/assets/opy/opy.css'); assert.ok(!/(^|,)\s*accept\s*(,|$)/i.test(css.headers.get('vary') || ''), 'só as imagens variam com o Accept');
  } finally { await s.stop(); }
});
