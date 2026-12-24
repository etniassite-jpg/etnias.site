// UTAC 053 (Frente B) — a abertura é um convite pequeno no topo: não cobre nem empurra o feed, sai sozinha, e o vídeo só
// nasce com o toque. Corre o CÓDIGO REAL do preview.js (a abertura inteira) num DOM mínimo com relógio falso.
// O que só o browser prova (tamanho na tela, toque na publicação, menus inteiros) está em utac053-velocidade.cjs e utac053-cartoes.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const RAIZ = join(import.meta.dirname, '..', '..', 'preview');
const ler = f => readFileSync(join(RAIZ, f), 'utf8').replace(/\r/g, '');
const js = ler('preview.js'), css = ler('preview.css');
const entre = (a, b) => { const i = js.indexOf(a); assert.ok(i >= 0, `não encontrei: ${a}`); const f = js.indexOf(b, i + a.length); assert.ok(f > i, `não encontrei: ${b}`); return js.slice(i, f); };

class No {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.filhos = []; this.pai = null; this.ouve = {}; this.atributos = {}; this.className = ''; this.hidden = false; this.sobre = false; const no = this;
    this.classList = { add: c => { no.className = (no.className + ' ' + c).trim(); }, remove: c => { no.className = no.className.split(' ').filter(x => x !== c).join(' '); }, contains: c => no.className.split(' ').includes(c) }; }
  get isConnected() { let n = this; while (n.pai) n = n.pai; return n.raiz === true; }
  poe(n) { if (n.pai) n.remove(); n.pai = this; this.filhos.push(n); }
  append(...ns) { ns.forEach(n => this.poe(n)); }
  prepend(...ns) { ns.forEach(n => this.poe(n)); }
  after(...ns) { ns.forEach(n => this.pai.poe(n)); }
  replaceChildren(...ns) { this.filhos.forEach(f => { f.pai = null; }); this.filhos = []; this.append(...ns); }
  remove() { if (this.pai) this.pai.filhos = this.pai.filhos.filter(f => f !== this); this.pai = null; }
  setAttribute(k, v) { this.atributos[k] = String(v); } removeAttribute(k) { delete this.atributos[k]; } getAttribute(k) { return this.atributos[k] ?? null; }
  addEventListener(t, f) { (this.ouve[t] ||= []).push(f); }
  dispara(t, e = {}) { return Promise.all((this.ouve[t] || []).map(f => f({ target: this, ...e }))); }
  matches(s) { assert.match(s, /:hover|:focus-within/); return this.sobre; }
  focus() { this.focado = true; } play() { this.tocou = true; return Promise.resolve(); } pause() { this.tocou = false; }
  todos() { return [this, ...this.filhos.flatMap(f => f.todos())]; }
}

// Abre a home (ou outra rota) e devolve o que a pessoa vê, com um relógio que só anda quando o teste manda.
function abre({ guardado = {}, busca = '', rota = 'home', state = null } = {}) {
  const corpo = new No('body'); corpo.raiz = true; const janela = {}, doc = {}, tempos = new Map(); let agora = 0, n = 0;
  corpo.append(Object.assign(new No('a'), { className: 'preview-skip' }));
  const marca = (repete) => (f, ms = 0) => { tempos.set(++n, { f, em: agora + ms, ms: repete ? ms : 0 }); return n; };
  const larga = id => { tempos.delete(id); };
  const ouvinte = m => ({ addEventListener: (t, f) => { (m[t] ||= new Set()).add(f); }, removeEventListener: (t, f) => { m[t]?.delete(f); } });
  const document = { body: corpo, createElement: t => new No(t), querySelector: s => corpo.todos().find(x => x.className.split(' ').includes(s.replace(/^\./, ''))) || null, getElementById: id => corpo.todos().find(x => x.id === id) || null, ...ouvinte(doc) };
  const ctx = vm.createContext({ document, state, rota, location: { search: busca }, URLSearchParams, Date, Promise, toast() {}, showError(m) { throw new Error(m); },
    localStorage: { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = String(v); } }, setTimeout: marca(false), setInterval: marca(true), clearTimeout: larga, clearInterval: larga, ...ouvinte(janela) });
  ctx.window = ctx;
  vm.runInContext([entre('const make = (tag, text, cls)', '\n'), entre('const button=(label, fn, root)', '\n'), entre('function openingVariantFor(v){', '\nlet ') .replace(/\nfunction syncOpeningVariant[\s\S]*$/, ''), entre('(function initOpeningVideo(){', '\n(()=>{\n const swapRecursosIcon')].join('\n'), ctx);
  const convite = () => document.getElementById('opy-opening-splash');
  const passa = ms => { const fim = agora + ms; for (;;) { const prox = [...tempos].filter(([, t]) => t.em <= fim).sort((a, b) => a[1].em - b[1].em)[0]; if (!prox) break; const [id, t] = prox; agora = t.em; if (t.ms) t.em += t.ms; else tempos.delete(id); t.f(); } agora = fim; };
  const botao = nome => convite().todos().find(x => x.tagName === 'BUTTON' && (x.textContent === nome || x.atributos['aria-label'] === nome));
  return { convite, passa, botao, video: () => corpo.todos().find(x => x.tagName === 'VIDEO'), rola: () => { for (const f of [...(janela.scroll || [])]) f({}); }, tecla: key => { for (const f of [...(doc.keydown || [])]) f({ key }); }, ctx, guardado };
}
const visivel = x => !!x.convite() && !x.convite().classList.contains('is-closing');

test('UTAC053: a abertura chega como convite pequeno, sem vídeo nenhum na página', () => {
  const x = abre(); assert.ok(visivel(x), 'o convite aparece logo, sem esperar pelos dados');
  assert.ok(x.convite().classList.contains('is-convite')); assert.notEqual(x.convite().getAttribute('role'), 'dialog', 'um convite não prende a pessoa');
  assert.ok(x.botao('Ver a abertura') && x.botao('Não mostrar novamente') && x.botao('Fechar')); assert.equal(x.video(), undefined);
});

test('UTAC053: o convite sai sozinho aos 5 s, mas espera por quem está nele com o rato ou o teclado', () => {
  const x = abre(); x.passa(4900); assert.ok(visivel(x)); x.passa(200); assert.ok(!visivel(x), 'passaram 5 s'); x.passa(2000); assert.equal(x.convite(), null, 'sai mesmo da página');
  const y = abre(); y.convite().sobre = true; y.passa(12_000); assert.ok(visivel(y), 'com foco ou rato não foge'); y.convite().sobre = false; y.passa(5000); assert.ok(!visivel(y));
  // Entrar pára o relógio; sair recomeça os 5 s do zero, com o rato e com o teclado.
  for (const [entra, sai] of [['mouseenter', 'mouseleave'], ['focusin', 'focusout']]) {
    const z = abre(); z.passa(4000); z.convite().dispara(entra); z.passa(60_000); assert.ok(visivel(z), `${entra} não parou o relógio`);
    z.convite().dispara(sai); z.passa(4900); assert.ok(visivel(z), `${sai} não recomeçou do zero`); z.passa(200); assert.ok(!visivel(z), `${sai} não voltou a contar`);
  }
});

test('UTAC053: rolar a página tira o convite do caminho', () => {
  const x = abre(); x.rola(); assert.ok(!visivel(x));
  const y = abre(); y.convite().sobre = true; y.rola(); assert.ok(visivel(y), 'quem está a usá-lo pelo teclado não o perde');
});

test('UTAC053: o vídeo só nasce com o toque, em tela cheia, e aí rolar ou esperar 5 s não o fecha', async () => {
  const x = abre(); await x.botao('Ver a abertura').dispara('click');
  assert.ok(x.video()?.tocou); assert.ok(!x.convite().classList.contains('is-convite'), 'deixa de ser a faixa pequena'); assert.equal(x.convite().getAttribute('role'), 'dialog');
  assert.ok(x.botao('Fechar').focado, 'o foco vai para dentro do vídeo'); x.rola(); for (const t of ['mouseenter', 'mouseleave', 'focusin', 'focusout']) x.convite().dispara(t); x.passa(6000); assert.ok(visivel(x), 'os 5 s são do convite, não do vídeo');
  x.tecla('Escape'); assert.ok(!visivel(x)); x.passa(1000); assert.equal(x.video(), undefined); assert.equal(x.ctx.document.body.className, '');
  const y = abre(); await y.botao('Ver a abertura').dispara('click'); y.convite().dispara('mouseenter'); y.passa(14_100); assert.ok(!visivel(y), 'o rato por cima não pode prender um vídeo que não acaba');
});

test('UTAC053: o vídeo segue o que se sabe da pessoa no momento do toque', async () => {
  const src = async o => { const x = abre(o); await x.botao('Ver a abertura').dispara('click'); return x.video().src; };
  assert.match(await src({}), /opening-etnias\.mp4/); assert.match(await src({ state: { me: { pronouns: 'ela/dela' } } }), /opening-etnias-mulher\.mp4/);
  assert.match(await src({ guardado: { 'opy-opening-variant': 'mulher' } }), /opening-etnias-mulher\.mp4/, 'antes de os dados chegarem vale o que ficou guardado');
  assert.match(await src({ guardado: { 'opy-opening-variant': 'mulher' }, state: { me: { pronouns: 'ele/dele' } } }), /opening-etnias\.mp4/);
});

test('UTAC053: uma vez por dia, e nunca para quem desligou', () => {
  const guardado = {}; assert.ok(visivel(abre({ guardado }))); assert.equal(guardado['opy-opening-dia'], new Date().toDateString());
  assert.equal(abre({ guardado }).convite(), null, '2.ª visita do mesmo dia'); assert.equal(abre({ guardado: { 'opy-opening': 'off' } }).convite(), null);
  assert.equal(abre({ rota: 'chat' }).convite(), null); assert.ok(visivel(abre({ rota: 'entrar', busca: '?opening=1' })), '?opening=1 mostra sempre');
});

test('UTAC053: «Não mostrar novamente» desliga e fecha o convite', async () => {
  const x = abre(); await x.botao('Não mostrar novamente').dispara('click'); assert.equal(x.guardado['opy-opening'], 'off'); assert.ok(!visivel(x));
});

// Regra de CSS pelo seletor exacto; junta as declarações de todas as ocorrências.
const regra = s => [...css.matchAll(new RegExp('(?:^|[}\\n;{])\\s*' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g'))].map(m => m[1]).join(';');

test('UTAC053: a faixa do convite não é uma tela inteira nem empurra o conteúdo', () => {
  const r = regra('.opy-opening-splash.is-convite'); assert.ok(r, 'falta a regra da faixa'); assert.match(r, /inset:auto/); assert.match(r, /top:calc\(var\(--opy-head/); assert.doesNotMatch(r, /inset:0|height:100/);
  assert.match(regra('.opy-opening-splash'), /position:fixed/, 'fixa: aparecer e sair não mexe no resto da página');
});

test('UTAC053: publicação fora da tela não é calculada, e o cartão com um menu aberto fica livre para o mostrar inteiro', () => {
  const r = regra('body.opy-preview .community-post'); assert.match(r, /content-visibility:auto/); assert.match(r, /contain-intrinsic-size:0 auto 500px/, 'lembra a altura real de quem já foi visto');
  const livre = /body\.opy-preview \.community-post:has\(([^{]*)\)\{content-visibility:visible\}/.exec(css); assert.ok(livre, 'falta a saída para menus abertos');
  // Os estados que o preview.js liga quando algo sai do cartão. Se um destes nomes mudar no JS, a saída deixa de funcionar.
  assert.ok(livre[1].includes('.post-more-btn[aria-expanded=true]') && js.includes("mb.setAttribute('aria-expanded',String(open))"));
  assert.ok(livre[1].includes('.post-react.is-open') && js.includes("reactWrap.classList.add('is-open')")); assert.ok(livre[1].includes('.post-react :focus-visible'), 'a bandeja também abre pelo teclado');
  // O feed troca todos os cartões ao carregar mais: a altura do antigo passa ao novo, senão a tela salta (3013 px medidos no Chrome).
  const refaz = entre('const drafts=new Map(', '\n'); assert.match(refaz, /h:card\.getBoundingClientRect\(\)\.height/); assert.match(js, /drafts\.get\(card\.id\);if\(draft\)\{card\.style\.setProperty\('--card-height',draft\.h\+'px'\)/);
  assert.match(regra('body.opy-preview .community-post[style*="--card-height"]'), /contain-intrinsic-size:0 auto calc\(var\(--card-height\) - var\(--card-frame,34px\)\)/);
  // Sem :has(), é a classe menu-aberto que solta o cartão: corre o ajudante real e confirma que nenhum ponto que abre ou fecha a bandeja o esquece.
  assert.match(regra('body.opy-preview .community-post.menu-aberto'), /content-visibility:visible/);
  const cartao = (aberto, tem) => { const c = { classList: { toggle: (n, on) => { c[n] = on; } }, querySelector: s => (s.split(',').includes(aberto) ? {} : null) }; vm.runInNewContext(entre('const solta=', '\n') + ';solta(c)', { c }); assert.equal(c['menu-aberto'], tem); };
  cartao('.post-react.is-open', true); cartao('.post-more-btn[aria-expanded=true]', true); cartao('nada', false);
  const pontos = [...js.matchAll(/reactWrap\.classList\.(?:add|remove)\('is-open'\);(solta\(card\);)?/g)]; assert.equal(pontos.length, 4); assert.ok(pontos.every(m => m[1]));
  assert.match(js, /mb\.setAttribute\('aria-expanded',String\(open\)\);solta\(card\);/); assert.match(entre('function closePostMenus(){', '\n'), /all\('\.menu-aberto'\)\.forEach\(solta\)/); assert.match(js, /w\.classList\.remove\('is-open'\);solta\(w\.closest\('\.community-post'\)\)/);
});

test('UTAC053: o esqueleto do feed já vem no HTML da home', () => {
  const feed = /<section id="preview-feed"[^>]*aria-label="Publicações"[\s\S]*?<\/section>/.exec(ler('page.php'))?.[0] || ''; assert.ok((feed.match(/class="opy-skeleton/g) || []).length >= 2, 'sem esperar por script'); assert.match(feed, /<span/);
});

test('UTAC053: o preview.js não cresce', () => { assert.ok(Buffer.byteLength(js) <= 399_982, `${Buffer.byteLength(js)} B`); });
