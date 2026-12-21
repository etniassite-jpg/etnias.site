// UTAC 042.7.6 — o /conexao/ tem de usar a mesma moldura que as outras rotas no desktop. Uma regra só dele
// (body[data-preview-route=conexao] main{max-width:1240px!important}) apertava o contentor de 1440 para 1240 px, e a barra
// lateral (19% do contentor) encolhia com ele. O CI não tem browser: aqui lê-se o CSS real e resolve-se que regras mexem
// na moldura em cada largura. A medição no Chrome está em _logs/UTAC042.7.6_SEG-1_DIAGNOSTICO.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8').replace(/\r/g, '');
const FOLHAS = ['public_html/assets/opy/opy.css', 'preview/tokens.css', 'preview/preview.css', 'preview/components.css'];

// Lista plana de { media: [condições], sel, decl }, com comentários fora e aspas respeitadas (há url("data:…{}…")).
function regras(css) {
  const saida = [], pilha = []; let txt = '', aspas = '';
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (aspas) { txt += c; if (c === aspas && css[i - 1] !== '\\') aspas = ''; continue; }
    if (c === '"' || c === "'") { aspas = c; txt += c; continue; }
    if (c === '{') { pilha.push(txt.trim()); txt = ''; continue; }
    if (c === '}') {
      const topo = pilha.pop() ?? '';
      if (!topo.startsWith('@') && txt.trim()) saida.push({ media: pilha.filter(p => p.startsWith('@media')), sel: topo, decl: txt.trim() });
      txt = ''; continue;
    }
    if (c === ';' && !pilha.length) { txt = ''; continue; }
    txt += c;
  }
  assert.equal(pilha.length, 0, 'chavetas por fechar no CSS');
  return saida;
}
const aplica = (media, w) => media.every(m => m.slice(6).split(',').some(q => !/print/.test(q)
  && [...q.matchAll(/\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/g)].every(([, t, v]) => (t === 'min' ? w >= +v : w <= +v))));
// Regra só do /conexao/ = nomeia a rota ou depende do #conexao-app por :has(). Tudo o que ela mexa conta como moldura, exceto o
// que é mesmo da rota: o miolo (#conexao-app, .cx-*), a coluna da direita (escondida) e o que flutua ou fica fora da moldura
// (diálogos, avisos, título, rodapé, menu do telemóvel). A coluna do meio pode crescer, mas não apertar.
const DA_ROTA = /data-preview-route=["']?conexao|:has\([^)]*(#conexao-app|\.cx-)/, MIOLO = /#conexao-app|\.cx-\w/;
const FORA = /(^|[\s>])(\.rightcol|dialog[^\s>+~]*|[^\s>+~]*\.opy-(dialog|toast|page-title|mobile-nav)[^\s>+~]*|footer|\.site-footer)$/, MEIO = /\.middlecol$/;
const MEIO_LIVRE = ['width:auto', 'width:100%', 'flex:1 1 0%', 'max-width:none', 'min-width:0'];
const apertaMeio = decl => decl.split(';').map(d => d.trim().replace(/\s*:\s*/, ':').replace(/\s*!important$/, '')).some(d => MEDIDAS.test(d) && !MEIO_LIVRE.includes(d));
const alvo = sel => { const s = sel.trim(), semHas = s.replace(/:(has|not|is|where)\([^)]*\)/g, ''); return DA_ROTA.test(s) && !MIOLO.test(semHas) && !FORA.test(semHas); };
const partes = sel => { const p = []; let n = 0, t = ''; for (const c of sel) { if (c === '(' || c === '[') n++; if (c === ')' || c === ']') n--; if (c === ',' && !n) { p.push(t); t = ''; } else t += c; } return [...p, t]; };
const MEDIDAS = /(^|;)\s*(zoom|transform|translate|scale|border[a-z-]*|box-sizing|position|display|float|font|font-size|(min-|max-)?(width|inline-size)|flex[a-z-]*|padding[a-z-]*|margin[a-z-]*|grid-template[a-z-]*|gap)\s*:/;
// O cartão da página (.preview-page) tira a própria margem e ocupa 100% no /conexao/, de propósito: aí só conta o que o estreita.
const ESTREITA = /(^|;)\s*(zoom|transform|translate|scale|font-size|max-width|width\s*:(?!\s*100%)|margin-inline)/;
const mexe = (sel, decl) => MEIO.test(sel.trim()) ? apertaMeio(decl) : (/\.preview-page/.test(sel) ? ESTREITA : MEDIDAS).test(decl);
const naMoldura = (lista, w) => lista.filter(r => aplica(r.media, w) && partes(r.sel).some(s => alvo(s) && mexe(s, r.decl))).map(r => `${r.sel}{${r.decl}}`);
const TODAS = FOLHAS.flatMap(f => regras(ler(f)));

test('desktop: nenhuma regra só do /conexao/ mexe na moldura (contentor, linha, barra lateral)', () => {
  for (const w of [992, 1200, 1280, 1366, 1440, 1708, 1920, 2560, 3840]) assert.deepEqual(naMoldura(TODAS, w), [], `a ${w}px`);
});

test('controlo: o detetor vê a regra antiga e outras formas de encolher', () => {
  for (const css of [
    'body[data-preview-route=conexao] main{max-width:1240px!important}',
    'body[data-preview-route="conexao"].opy-enabled main.content-container.container{width:80%}',
    '@media(min-width:1200px){body.opy-enabled[data-preview-route=conexao] .leftcol{width:15%}}',
    'body[data-preview-route=conexao]{zoom:.9}',
    'body[data-preview-route=conexao] .leftcol .opy-nav-item{font-size:12px}',
    'body[data-preview-route=grupos] main,body[data-preview-route=conexao] main{max-width:1240px}',
    'body[data-preview-route=conexao] :is(main){max-width:1240px!important}',
    'main:has(#conexao-app){max-width:1240px!important}',
    'html:has(body[data-preview-route=conexao]){zoom:.9}',
    'body[data-preview-route=conexao] .preview-page{max-width:800px}',
    'body[data-preview-route=conexao] .opy-home-layout{translate:20px}',
    'body[data-preview-route=conexao] .leftcol{border-right:30px solid;box-sizing:content-box}',
    'body[data-preview-route=conexao] .middlecol{flex:0 0 70%!important}',
    'body[data-preview-route=conexao] main:not(.cx-x){max-width:1240px}',
    'body[data-preview-route=conexao]:not(.cx-modal-open) main{max-width:1240px}',
    'body[data-preview-route=conexao] .opy-page-title~main{max-width:1240px}',
    'body[data-preview-route=conexao] .opy-home-layout>.middlecol{width:auto;padding-inline:60px}',
  ]) assert.equal(naMoldura(regras(css), 1366).length, 1, css);
  assert.equal(naMoldura(regras('@media(max-width:991px){body[data-preview-route=conexao] main{max-width:100%}}'), 1366).length, 0);
  assert.equal(naMoldura(regras('@media(min-width:2000px){body[data-preview-route=conexao] main{max-width:1240px}}'), 2560).length, 1);
  for (const css of ['body[data-preview-route=conexao] .rightcol{display:none}', 'body[data-preview-route=conexao] #conexao-app .cx-layout{gap:9px}', 'body[data-preview-route=grupos] main{max-width:900px}',
    'body[data-preview-route=conexao] .middlecol{width:auto!important;flex:1 1 0%!important;max-width:none!important}', 'body[data-preview-route=conexao] dialog.cx-modal{width:520px}',
    'body[data-preview-route=conexao] .opy-dialog.cx-modal{max-width:560px}', 'body[data-preview-route=conexao] button.cx-mini-btn{font-size:12px}', 'body[data-preview-route=conexao] .opy-toast{margin:8px}',
    'body[data-preview-route=conexao] .opy-dialog{padding:12px}', 'body[data-preview-route=conexao] .opy-page-title{font-size:20px}', 'body[data-preview-route=conexao] .site-footer,body[data-preview-route=conexao] .opy-mobile-nav{display:none}']) assert.equal(naMoldura(regras(css), 1366).length, 0, css);
});

test('o contentor comum continua a ser o de 1440 px e a barra lateral 19% dele', () => {
  const vale = (sel, decl) => TODAS.some(r => aplica(r.media, 1366) && partes(r.sel).some(s => s.trim() === sel) && r.decl.replace(/\s/g, '').includes(decl));
  assert.ok(vale('.opy-enabled .content-container.container', 'width:min(1440px,100%)'));
  assert.ok(vale('.opy-enabled .opy-home-layout > .leftcol', 'width:19%'));
});

test('telemóvel: a moldura própria do /conexao/ (77b08da7) mantém-se', () => {
  const m = naMoldura(TODAS, 390).join('\n');
  assert.match(m, /\.content-container\.container\{[^}]*max-width:100%!important/);
  assert.match(m, /\.opy-home-layout\.row\{[^}]*width:100%!important/);
});

// Com o contentor de 1440 px a coluna dos cartões passou de 634 para 735 px (a 1366) ou 795 px (a 1440 ou mais). Com o mínimo antigo de 220 px
// cabiam 3 cartões de 234 a 254 px, mais estreitos do que antes (309), e o «Conversar» caía para uma segunda linha.
test('cartões: 2 colunas largas no desktop, e 2 colunas (nunca 1) entre 992 e 1199 px', () => {
  const colunas = (w, livre) => {
    // Também conta seletores mais específicos (#conexao-app .cx-grid): se houver um, é ele que manda.
    const minhas = TODAS.filter(r => aplica(r.media, w) && partes(r.sel).some(s => /(^|[\s>])\.cx-grid$/.test(s.trim())) && /grid-template-columns/.test(r.decl));
    const g = (minhas.filter(r => r.sel.trim() !== '.cx-grid').at(-1) || minhas.at(-1)).decl.match(/grid-template-columns:([^;]+)/)[1];
    const fixas = g.match(/^repeat\((\d+),/); if (fixas) return +fixas[1]; if (g.trim() === '1fr') return 1;
    const min = +g.match(/auto-fill,minmax\((\d+)px/)[1]; return Math.max(1, Math.floor((livre + 16) / (min + 16)));
  };
  // largura livre medida no Chrome para a grelha, em cada largura de janela
  for (const [w, livre] of [[1101, 468], [1150, 506], [1199, 542], [1200, 600], [1280, 666], [1366, 735], [1440, 795], [1920, 795]]) assert.equal(colunas(w, livre), 2, `a ${w}px`);
  assert.equal(colunas(390, 366), 1);
});
