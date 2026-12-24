// UTAC 042.7.1 — regressão dos resíduos do merge 038.1a em preview/preview.js.
// Cada teste usa o CÓDIGO REAL do ficheiro (linhas extraídas de preview.js e corridas em vm), não uma cópia:
//   A-5 marketStatusLabel   — uso em areaDetail (:2337) sem função declarada → ReferenceError no detalhe do anúncio
//   A-6 commentPhotos       — listener do comentário (:948) sem a const → ReferenceError a cada tecla com o campo vazio
//   A-7 readCommentPhoto    — declarada dentro de openCommentsSheet, usada em renderPost → ReferenceError ao escolher foto
//   A-2 openInboxPopover    — sem bind nenhum (perdeu-se no merge) → o painel de conversas nunca abre
//   A-1 refresh()           — «Conexão indisponível» para erro de código (TypeError do render) e stack engolido
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const RAIZ = join(import.meta.dirname, '..', '..');
const js = readFileSync(join(RAIZ, 'preview', 'preview.js'), 'utf8').replace(/\r/g, '');
const linhas = js.split('\n');
const linhaQue = (re) => {
  const i = linhas.findIndex(l => re.test(l));
  assert.ok(i >= 0, `linha não encontrada em preview.js: ${re}`);
  return { n: i + 1, txt: linhas[i] };
};

// ---- léxico mínimo: tira comentários, strings, templates e regex; conta chavetas ----
function mascarar(src) {
  const exprStart = new Set('(,=:[!&|?{};+-*%~^<>'.split(''));
  let out = '', i = 0, last = ';';
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? n : j; out += ' '.repeat(e - i); i = e; continue; }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += src.slice(i, e).replace(/[^\n]/g, ' '); i = e; continue; }
    if (c === '/' && (exprStart.has(last) || ['return', 'typeof', 'case'].includes(last))) {
      let j = i + 1, cls = false;
      while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) { j++; break; } else if (src[j] === '\n') break; j++; }
      out += ' '.repeat(j - i); i = j; last = ')'; continue;
    }
    if (c === '"' || c === "'") { const q = c; let j = i + 1; while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === q) { j++; break; } j++; } out += ' '.repeat(j - i); i = j; last = 'str'; continue; }
    if (c === '`') { let j = i + 1, d = 0; while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '$' && src[j + 1] === '{') { d++; j += 2; continue; } if (src[j] === '}' && d > 0) { d--; j++; continue; } if (src[j] === '`' && d === 0) { j++; break; } j++; } out += src.slice(i, j).replace(/[^\n]/g, ' '); i = j; last = 'str'; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i; while (j < n && /[\w$]/.test(src[j])) j++; const w = src.slice(i, j); out += w; last = w; i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (j < n && /[0-9a-z._]/i.test(src[j])) j++; out += ' '.repeat(j - i); i = j; last = 'num'; continue; }
    out += c; if (!/\s/.test(c)) last = c; i++;
  }
  return out;
}
const mascarado = mascarar(js);
const profundidade = (() => { // profundidade de chavetas no INÍCIO de cada linha
  const d = new Array(linhas.length + 1).fill(0);
  let nivel = 0, ln = 0;
  for (let k = 0; k < mascarado.length; k++) {
    if (mascarado[k] === '\n') { ln++; d[ln] = nivel; }
    else if (mascarado[k] === '{') nivel++;
    else if (mascarado[k] === '}') nivel--;
  }
  return d;
})();
// intervalo [inicio, fim] de uma função de topo pelo casamento de chavetas
function intervalo(pref) {
  const i = js.search(new RegExp('^(?:async )?function ' + pref + '\\(' , 'm'));
  assert.ok(i >= 0, `function ${pref}( não encontrada`);
  const abre = mascarado.indexOf('{', js.indexOf(')', i) < 0 ? i : js.indexOf(')', i));
  let d = 0, k = abre;
  for (; k < js.length; k++) { if (mascarado[k] === '{') d++; else if (mascarado[k] === '}') { d--; if (d === 0) { k++; break; } } }
  return { ini: i, fim: k };
}

test('UTAC0427.1 A-5: marketStatusLabel existe e areaDetail (uso real) resolve o rótulo do anúncio de membro', () => {
  const decl = linhaQue(/^function marketStatusLabel\(x\)\{/);
  const uso = linhaQue(/if\(type==='mercado'\)facts\.push\(/);
  const rend5 = linhaQue(/^function render\(\)\{/);
  assert.equal(profundidade[decl.n - 1], profundidade[rend5.n - 1], `marketStatusLabel (linha ${decl.n}) não é de topo`);
  assert.match(uso.txt, /x\.member\?marketStatusLabel\(x\)/, 'o uso em areaDetail mudou de forma: rever este teste');
  const expr = uso.txt.match(/if\(type==='mercado'\)facts\.push\((.+)\);/)[1];
  const ctx = vm.createContext({});
  vm.runInContext(linhaQue(/^const areaDate=/).txt, ctx);
  vm.runInContext(decl.txt, ctx);
  const rotulo = vm.runInContext(`
    type='mercado';
    facts=[]; areaMoney=()=>'';
    x={member:true,price:'R$ 10',location:'',category:'Artesanato',sold:false,status:'ativo',expiresAt:Date.UTC(2027,0,15,12)};
    facts.push(${expr});
    facts.find(f=>/^(Ativo|Vendido|Expirado)/.test(f));
  `, ctx);
  assert.match(rotulo, /^Ativo até /, `rótulo do anúncio ativo saiu «${rotulo}»`);
  assert.equal(vm.runInContext(`marketStatusLabel({status:'vendido'})`, ctx), 'Vendido');
  assert.equal(vm.runInContext(`marketStatusLabel({status:'expirado'})`, ctx), 'Expirado');
  assert.equal(vm.runInContext(`marketStatusLabel({status:'ativo'})`, ctx), 'Ativo');
  assert.equal(typeof ctx.marketStatusLabel, 'function', `marketStatusLabel não ficou definida (linha ${decl.n})`);
});

test('UTAC0427.1 A-6: o listener real do campo de comentário corre com a const commentPhotos declarada', () => {
  const decl = linhaQue(/^const expandedComments=new Set\(\)/);
  assert.match(decl.txt, /commentPhotos=new Map\(\)/, 'commentPhotos não está declarada na const de topo (:64)');
  const declFoto = linhaQue(/input\.addEventListener\('input',\(\)=>\{submit\.disabled=!input\.value\.trim\(\)&&!commentPhotos/);
  const fn = declFoto.txt.match(/input\.addEventListener\('input',(\(\)=>\{.*\})\);\s*$/)[1];
  let handler = null;
  const ctx = vm.createContext({
    input: { value: '', addEventListener: (ev, h) => { handler = h; } },
    submit: { disabled: false },
    post: { id: 'p1' },
  });
  vm.runInContext(decl.txt, ctx);
  vm.runInContext(`input.addEventListener('input',${fn});`, ctx);
  assert.equal(typeof handler, 'function', 'o listener do comentário não foi ligado');
  handler();                       // campo vazio, sem foto → enviar desligado
  assert.equal(ctx.submit.disabled, true, 'com o campo vazio o botão enviar tem de ficar desligado');
  ctx.input.value = 'oi';
  handler();
  assert.equal(ctx.submit.disabled, false, 'com texto o botão enviar tem de acender');
});

test('UTAC0427.1 A-7: readCommentPhoto é de topo (mesmo escopo de renderPost), não vive dentro de openCommentsSheet', async () => {
  const decl = linhaQue(/^async function readCommentPhoto\(file\)\{/);
  const render = linhaQue(/^function render\(\)\{/);
  assert.equal(profundidade[decl.n - 1], profundidade[render.n - 1],
    `readCommentPhoto (linha ${decl.n}, profundidade ${profundidade[decl.n - 1]}) não está no mesmo nível de render (profundidade ${profundidade[render.n - 1]})`);
  const sheet = intervalo('openCommentsSheet');
  const pos = js.split('\n').slice(0, decl.n - 1).join('\n').length + 1;
  assert.ok(!(pos > sheet.ini && pos < sheet.fim), 'readCommentPhoto continua dentro de openCommentsSheet');
  // o corpo real da função, isolado, comporta-se como antes
  const fim = js.indexOf('\n}\n', pos);
  const corpo = js.slice(pos - 1, fim + 3);
  const ctx = vm.createContext({});
  vm.runInContext(corpo, ctx);
  assert.equal(await vm.runInContext(`readCommentPhoto(null)`, ctx), null);
  await assert.rejects(vm.runInContext(`readCommentPhoto({name:'a.txt',type:'text/plain'})`, ctx), /Escolha uma foto válida/);
});

test('UTAC0427.1 A-2: o link de mensagens do cabeçalho recebe o bind do openInboxPopover (uma só vez)', () => {
  const bind = linhaQue(/inboxLink\.addEventListener\('click',openInboxPopover\)/);
  assert.match(bind.txt, /!inboxLink\.dataset\.inbox/, 'o bind tem de ter a guarda dataset.inbox (render corre a cada estado)');
  const rend2 = linhaQue(/^function render\(\)\{/), ri = intervalo('render'), pb = js.indexOf(bind.txt);
  assert.ok(pb > ri.ini && pb < ri.fim && profundidade[bind.n - 1] === profundidade[rend2.n - 1] + 1, `o bind (linha ${bind.n}) não está no corpo de render()`);
  const declLink = linhaQue(/^const chatHeaderLink=\(\)=>/);
  let handlers = [];
  const link = { dataset: {}, addEventListener: (ev, h) => handlers.push([ev, h]) };
  const ctx = vm.createContext({
    $: (sel) => (sel === '.messages-notification-container a' ? link : null),
    openInboxPopover: function openInboxPopover() {},
  });
  vm.runInContext(declLink.txt, ctx);
  const instr = bind.txt.trim();   // o bloco { … } inteiro: cada render volta a entrar num escopo novo
  vm.runInContext(instr, ctx);
  vm.runInContext(instr, ctx);     // 2.º render: não pode voltar a ligar
  assert.equal(handlers.length, 1, `esperava 1 bind, houve ${handlers.length}`);
  assert.equal(handlers[0][0], 'click');
  assert.equal(handlers[0][1], ctx.openInboxPopover, 'o handler não é o openInboxPopover');
  assert.equal(link.dataset.inbox, '1');
});

test('UTAC0427.1 A-1: erro de código no render() não é reportado como «Conexão indisponível»', async () => {
  const r = intervalo('refresh');
  const fonte = js.slice(r.ini, r.fim);
  const chamadas = { erro: [], consola: [] };
  const conexao = { textContent: '' };
  const base = (extra) => vm.createContext({
    feedGen: 1, rota: 'home', notModified: new Set(), api: async () => ({ me: {} }),
    restoreFeedFromSession: () => {}, all: () => [], openPasswordDialog: () => {},
    showError: (m) => chamadas.erro.push(m),
    console: { error: (...a) => chamadas.consola.push(a.map(String).join(' ')) },
    $: (sel) => (sel === '#community-connection' ? conexao : null),
    document: { body: { dataset: { previewRoute: 'home' } } },
    location: { pathname: '/', search: '', replace: () => {} },
    safeNext: (x) => x,
    ...extra,
  });

  // A: o render() lança um TypeError (o defeito do 042.7 e de qualquer erro de código futuro).
  const ctxCodigo = base({ render: () => { throw new TypeError('root.querySelector is not a function'); } });
  vm.runInContext('var state=null;' + fonte, ctxCodigo);
  await vm.runInContext('refresh()', ctxCodigo);
  assert.match(chamadas.erro.at(-1) || '', /Falha ao desenhar a tela/, `erro de código mostrou «${chamadas.erro.at(-1)}»`);
  assert.equal(conexao.textContent, '', 'o rail não pode dizer «Conexão indisponível» para erro de código');
  assert.match(chamadas.consola.join(' '), /falha ao desenhar a tela/i, 'o stack não foi para a consola (A-8)');

  // B: a API falha (rede) — aqui «Conexão indisponível» continua certo, e o render não corre.
  conexao.textContent = '';
  chamadas.erro.length = 0;
  const ctxRede = base({
    api: async () => { throw new Error('Não foi possível falar com o servidor agora. Tente de novo em instantes.'); },
    render: () => { throw Error('não devia desenhar com a API em baixo'); },
  });
  vm.runInContext('var state=null;' + fonte, ctxRede);
  await vm.runInContext('refresh()', ctxRede);
  assert.match(conexao.textContent, /Conexão indisponível/, 'falha de rede tem de continuar a dizer «Conexão indisponível»');
  assert.match(chamadas.erro.at(-1) || '', /servidor/i);

  // C: 401 — redirect para /entrar/?next=…, sem banner nem «Conexão indisponível».
  conexao.textContent = ''; chamadas.erro.length = 0; const saiu = [];
  const ctx401 = base({ api: async () => { throw Object.assign(Error('Sessão expirada'), { status: 401 }); }, render: () => { throw Error('não devia desenhar'); }, location: { pathname: '/mercado/', search: '?id=1', replace: (u) => saiu.push(u) } });
  vm.runInContext('var state=null;' + fonte, ctx401);
  await vm.runInContext('refresh()', ctx401);
  assert.deepEqual(saiu, ['/entrar/?next=' + encodeURIComponent('/mercado/?id=1')], '401 não redirecionou para /entrar/');
  assert.equal(chamadas.erro.length, 0); assert.equal(conexao.textContent, '');
});
