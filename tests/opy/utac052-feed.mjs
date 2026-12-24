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
// Posts: 1 normal, 2 com cartão de jogo, 3 com live no ar, 4 partilha de uma live no ar.
const POSTS = () => [{ id: 1 }, { id: 2, jogo: true }, { id: 3, live: { active: true } }, { id: 4, repostOf: { live: { active: true } } }];
function arranque(rota, { rebenta = false, posts = POSTS(), sponsored } = {}) {
  const codigo = entre('let completo=false;', 'const switchFeedView=');
  const feed = { dataset: {} }, prazos = [], ouvintes = [], desenhos = [], erros = [];
  let chega; const dados = new Promise(r => { chega = r; });
  const ctx = vm.createContext({
    rota, setTimeout: (f, ms) => { assert.ok(ms >= 3000 && ms <= 10_000); prazos.push(f); }, feed: { posts, sponsored }, liveMode: 'idle', make: () => ({}), window: {}, feedGen: 0, notModified: new Set(), state: null, URLSearchParams, encodeURIComponent, location: { search: '', pathname: '/' }, console: { error() {} },
    addEventListener: (t, f) => { assert.equal(t, 'DOMContentLoaded'); ouvintes.push(f); },
    $: s => (s === '#preview-feed' && rota === 'home' ? feed : null), all: () => [], api: () => dados, restoreFeedFromSession() {}, showError: m => erros.push(m), safeNext: x => x, openPasswordDialog() {},
    render() { if (!ctx.state) return; const f = feed._sigs; desenhos.push(f ? { trocados: posts.map(p => p.id).filter(id => !f.has(id)), inteiro: feed.dataset.frame === '' } : 'inicial'); if (rebenta && desenhos.length === 2) throw new Error('desenho'); feed.dataset.sig = 'a'; feed.dataset.frame = 'b'; feed._sigs = new Map(posts.map(p => [p.id, 's'])); },
  });
  vm.runInContext(codigo, ctx);
  return { ctx, desenhos, erros, prazo: () => prazos.forEach(f => f()), completo: () => vm.runInContext('completo', ctx), chega: () => chega({ me: {} }), estudio: [], scripts(videos = true) { ctx.window = { OpyVideos: videos ? {} : undefined, OpyLive: { liveUi: m => this.estudio.push(m) }, OpyJogos: { renderFeedCard: (p, c) => { if (p.jogo) c.firstChild = {}; } } }; ouvintes.forEach(f => f()); }, refresh: () => vm.runInContext('refresh()', ctx) };
}

test('UTAC052: na home, os dados antes dos scripts desenham já, e depois só se refazem os cartões que usam esses scripts', { timeout: 10_000 }, async () => {
  const a = arranque('home'); const p = a.refresh(); a.chega(); await p;
  assert.deepEqual(a.desenhos, ['inicial'], 'a home ficou à espera dos scripts');
  a.scripts(); await passo();
  assert.deepEqual(a.desenhos[1], { trocados: [2, 3, 4], inteiro: false }, 'jogo, live e partilha de live ficavam de fora, ou o feed inteiro foi refeito');
  assert.deepEqual(a.estudio, ['idle'], 'o estúdio da live não foi iniciado'); assert.deepEqual(a.erros, []);
});

test('UTAC052: sem cartões dependentes o feed não se refaz; um patrocinado dependente obriga a refazê-lo inteiro', { timeout: 10_000 }, async () => {
  const a = arranque('home', { posts: [{ id: 1 }] }); const p = a.refresh(); a.chega(); await p; a.scripts();
  assert.equal(a.desenhos.length, 1, 'trabalho repetido sem necessidade'); assert.deepEqual(a.estudio, ['idle']);
  const b = arranque('home', { posts: [{ id: 1 }], sponsored: { id: 9, jogo: true } }); const q = b.refresh(); b.chega(); await q; b.scripts();
  assert.equal(b.desenhos[1].inteiro, true, 'o patrocinado não está em _sigs: sem refazer o feed perdia o cartão de jogo');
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

// ---- achados do validador ----
test('UTAC052: um script pendurado não deixa as outras páginas em branco: desenham ao fim do prazo', { timeout: 10_000 }, async () => {
  const a = arranque('perfil'); const p = a.refresh(); a.chega(); await passo(); assert.equal(a.desenhos.length, 0);
  a.prazo(); await p; assert.equal(a.desenhos.length, 1);
});

test('UTAC052: o vídeo tem capa enquanto o videos.js não chega, e leitor nativo se ele falhar', { timeout: 10_000 }, async () => {
  const video = { id: 5, media: { kind: 'video' } };
  for (const [veio, desenhos] of [[true, 1], [false, 2]]) {
    const a = arranque('home', { posts: [{ id: 1 }, video] }); const p = a.refresh(); a.chega(); await p;
    assert.equal(a.completo(), false); a.scripts(veio); assert.equal(a.completo(), true, 'ninguém marcou os scripts como completos');
    assert.equal(a.desenhos.length, desenhos, `videos.js ${veio ? 'chegou' : 'falhou'}`);
    if (!veio) assert.deepEqual(a.desenhos[1].trocados, [5]);
  }
  const cond = /function videoBlock\(item\)\{\n.*\n if\((.*)\)\{\n/.exec(js)[1];
  const capa = (completo, OpyVideos) => !!vm.runInNewContext(cond, { item: {}, state: { me: {} }, document: { documentElement: { dataset: {} } }, window: { OpyVideos }, completo });
  assert.deepEqual([capa(false), capa(true, { openClip() {} }), capa(true)], [true, true, false]);
});

test('UTAC052: as ligações para stories e para criar só se abrem depois de os scripts chegarem', { timeout: 10_000 }, async () => {
  const cadeia = /\{(refresh\(\)\.then\(.*?\}\);)window\.addEventListener\('hashchange'/.exec(js)[1], feito = [];
  let vem; const ctx = vm.createContext({ refresh: async () => {}, pronto: new Promise(r => { vem = r; }), openHashPost: () => feito.push('hash'), handleHashActions: () => feito.push('acao'), URLSearchParams, location: { search: '?story=s1' }, window: { OpyStories: { open: id => feito.push(id) } } });
  vm.runInContext(cadeia, ctx); await passo(); assert.deepEqual(feito, []);
  vem(); await passo(); assert.deepEqual(feito, ['hash', 'acao', 's1']);
});
