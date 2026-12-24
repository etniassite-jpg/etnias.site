// UTAC 052 — a home desenha o feed mesmo que os dados cheguem antes do live.js (D-051-1: «liveUi is not defined», feed vazio em
// rede lenta). Corre o CÓDIGO REAL do preview.js, extraído do ficheiro.
// A prova no Chrome com rede lenta está em _logs/UTAC052_MEDICAO.md: o CI não tem browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const RAIZ = join(import.meta.dirname, '..', '..', 'preview');
const ler = f => readFileSync(join(RAIZ, f), 'utf8').replace(/\r/g, '');
const js = ler('preview.js');
const entre = (a, b) => { const i = js.indexOf(a); assert.ok(i >= 0, `não encontrei: ${a}`); const f = js.indexOf(b, i + a.length); assert.ok(f > i, `não encontrei: ${b}`); return js.slice(i, f); };
const passo = () => new Promise(r => setImmediate(r));

// ---- a corrida ----
function arranque(rota, { rebenta = false } = {}) {
  const codigo = entre('let completo=false;', 'const switchFeedView=');
  const feed = { dataset: { sig: 'a', frame: 'b' } }, ouvintes = [], desenhos = [], erros = [];
  let chega; const dados = new Promise(r => { chega = r; });
  const ctx = vm.createContext({
    rota, feedGen: 0, notModified: new Set(), state: null, URLSearchParams, encodeURIComponent, location: { search: '', pathname: '/' }, console: { error() {} },
    addEventListener: (t, f) => { assert.equal(t, 'DOMContentLoaded'); ouvintes.push(f); },
    $: s => (s === '#preview-feed' && rota === 'home' ? feed : null), all: () => [], api: () => dados, restoreFeedFromSession() {}, showError: m => erros.push(m), safeNext: x => x, openPasswordDialog() {},
    render() { if (!ctx.state) return; desenhos.push({ ...feed.dataset }); if (rebenta && desenhos.length === 2) throw new Error('desenho'); feed.dataset.sig = 'a'; feed.dataset.frame = 'b'; },
  });
  vm.runInContext(codigo, ctx);
  return { ctx, desenhos, erros, chega: () => chega({ me: {} }), scripts: () => ouvintes.forEach(f => f()), refresh: () => vm.runInContext('refresh()', ctx) };
}

test('UTAC052: na home, os dados antes dos scripts desenham já, e o feed refaz-se inteiro quando os scripts chegam', { timeout: 10_000 }, async () => {
  const a = arranque('home'); const p = a.refresh(); a.chega(); await p;
  assert.equal(a.desenhos.length, 1, 'a home ficou à espera dos scripts');
  a.scripts(); await passo();
  assert.equal(a.desenhos.length, 2, 'ninguém voltou a desenhar: cartão de jogo, live e vídeo ficavam de fora');
  assert.deepEqual(a.desenhos[1], { sig: '', frame: '' }, 'sem limpar as assinaturas, o 2.º desenho não troca nenhum cartão');
  assert.deepEqual(a.erros, []);
});

test('UTAC052: com os scripts já cá, a home desenha uma vez só', { timeout: 10_000 }, async () => {
  const a = arranque('home'); const p = a.refresh(); a.scripts(); await passo(); assert.equal(a.desenhos.length, 0);
  a.chega(); await p; assert.equal(a.desenhos.length, 1);
});

test('UTAC052: as outras páginas esperam pelos scripts (o 1.º desenho do Mercado fixa a página)', { timeout: 10_000 }, async () => {
  const a = arranque('mercado'); const p = a.refresh(); a.chega(); await passo(); await passo();
  assert.equal(a.desenhos.length, 0, 'desenhou sem o market.js');
  a.scripts(); await p; assert.equal(a.desenhos.length, 1);
});

test('UTAC052: um erro no 2.º desenho não vira «Conexão indisponível» nem trava o refresh seguinte', { timeout: 10_000 }, async () => {
  const a = arranque('home', { rebenta: true }); const p = a.refresh(); a.chega(); await p;
  assert.throws(() => a.scripts(), /desenho/); await a.refresh();
  assert.equal(a.desenhos.length, 3); assert.deepEqual(a.erros, []);
});

// ---- símbolos dos scripts que carregam depois ----
test('UTAC052: o render() e o cartão de live não rebentam sem o live.js', { timeout: 10_000 }, () => {
  const cabeca = entre('function render(){', '\n') + '}', chamadas = [];
  const base = { state: { me: {} }, liveMode: 'idle', setTimeout() {}, watchSponsored() {}, $: () => null, syncOpeningVariant() {}, syncReactionSet() {}, rememberAccount: () => chamadas.push('conta') };
  const corre = window => vm.runInNewContext(`${cabeca};render()`, { ...base, window });
  corre({}); assert.deepEqual(chamadas, ['conta'], 'o render() parou antes do fim');
  corre({ OpyLive: { liveUi: m => chamadas.push(m) } }); assert.deepEqual(chamadas, ['conta', 'idle', 'conta'], 'com o live.js, o estúdio deixou de ser atualizado');
  const cartao = entre(' if(item.live?.active)', ' if(item.media&&item.media.kind===\'audio\')');
  const live = window => { const postos = []; vm.runInNewContext(cartao, { window, item: { live: { active: true } }, parent: { append: x => postos.push(x) }, make: (t, x) => x, liveBlock: () => 'AO VIVO' }); return postos; };
  assert.deepEqual(live({}), [], 'uma live no ar não pode dizer que terminou'); assert.deepEqual(live({ OpyLive: {} }), ['AO VIVO']);
});

test('UTAC052: o preview.js não usa sem guarda nenhum símbolo declarado por um script posterior', { timeout: 10_000 }, () => {
  const ordem = [...ler('page.php').split("if ($route === 'entrar')")[1].matchAll(/<script src="\/assets\/([a-z0-9-]+)\.js\?[^"]*" defer>/g)].map(m => m[1]);
  const depois = [...new Set(ordem.slice(ordem.indexOf('preview') + 1))]; assert.ok(depois.includes('live') && depois.includes('stories'), 'a ordem dos scripts mudou: rever');
  const nomes = s => [...s.matchAll(/^(?:async )?function ([\w$]+)|^(?:const|let|var) ([\w$]+)/gm)].map(m => m[1] || m[2]);
  const proprios = new Set(nomes(js)), usos = [];
  for (const f of depois) for (const n of new Set(nomes(ler(f + '.js')))) {
    if (proprios.has(n)) continue;
    for (const m of js.matchAll(new RegExp(`(?<![\\w$.'"\`-])${n.replace(/\$/g, '\\$')}\\(`, 'g'))) { const linha = js.slice(js.lastIndexOf('\n', m.index) + 1, m.index); if (!/^\s*\/\//.test(linha) && !new RegExp(`function ${n}\\b|(?:const|let) ${n}\\b`).test(js)) usos.push([n, linha]); }
  }
  assert.ok(usos.some(([n]) => n === 'liveUi') && usos.some(([n]) => n === 'openLiveViewer'), 'controlo: a varredura deixou de ver os usos conhecidos');
  // Seguros: a guarda window.OpyLive, um clique, ou o modo «preview», a que só se chega pelo próprio live.js.
  const soltos = usos.filter(([, l]) => !/window\.OpyLive&&parent\.append\($|\(\)=>$|liveMode==='preview'\)(\{stopCamera\(\);)?$/.test(l));
  assert.deepEqual(soltos.map(([n, l]) => n + ' ← ' + l.slice(-60)), []);
});
