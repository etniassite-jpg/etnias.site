#!/usr/bin/env node
// UTAC 042.1 — bundle de entrada do /entrar/: gera preview/entrar.js e preview/entrar.css a partir das fontes da app.
//
// O /entrar/ (e o "/" de quem ainda não entrou, que serve o mesmo HTML) carregava o preview.js e o preview.css inteiros,
// dos quais o login usa ~8% e ~4% (medido em _logs/UTAC042.1_SEG-1_MEDICAO.md). Este script recorta:
//  - JS: as declarações de topo do IIFE do preview.js alcançáveis por nome a partir das raízes abaixo (fecho estático),
//    pela ordem original, mais a chamada bindWelcome() que no original vive dentro do if(route==='entrar'){…}else{…app…};
//  - CSS: as regras do opy.css e do preview.css (por esta ordem, a da página) cujos seletores só usam classes/ids que
//    aparecem no bloco 'entrar' do preview/page.php, nas strings do JS recortado, do i18n.js ou do theme.js.
// O preview.js e o preview.css não mudam: o resto da app chega na navegação para "/" que o login faz.
//
// Os dois ficheiros gerados ficam versionados, porque o export em produção corre só com PHP (deploy/opy/publicar.sh).
// A 1.ª linha de cada um guarda o sha256 (16 hex) de cada fonte e do próprio corpo. O scripts/gate-baseline.sh recalcula
// esses sha256 sem dependências e falha se uma fonte mudou sem regenerar ou se o ficheiro foi editado à mão.
// Os sha256 são de bytes sem CR (\r), para darem o mesmo em Windows (core.autocrlf) e no CI.
//
// Uso, na raiz do repo:
//   npm ci --prefix scripts/gerar-entrar-bundle        # uma vez: acorn + postcss com versões fixas, só para este script
//   node scripts/gerar-entrar-bundle.mjs               # regenera preview/entrar.js e preview/entrar.css
//   node scripts/gerar-entrar-bundle.mjs --verificar   # não escreve; exit 1 se o que está no disco não for o que sairia
// Exit: 0 = ok; 1 = --verificar encontrou diferença; 2 = fonte inesperada (o script recusa-se a adivinhar) ou erro de uso.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '..');
const falha = msg => { console.error(`gerar-entrar-bundle: ${msg}`); process.exit(2); };
let acorn, postcss;
try {
  const req = createRequire(join(AQUI, 'gerar-entrar-bundle', 'package.json'));
  acorn = req('acorn'); postcss = req('postcss');
} catch { falha('faltam as dependências; corra primeiro  npm ci --prefix scripts/gerar-entrar-bundle'); }

// ---------- manifesto (o que é do /entrar/) ----------
// Declarações de topo do preview.js que são raízes do fecho (o resto entra só se for referenciado por elas).
const DECL_ENTRAR = ['bindWelcome']; // a tela de entrar / criar conta / recuperar a senha
// Statements de topo (não declarações) que correm no /entrar/: início do código sem espaços. Medidos por cobertura de
// blocos do Chrome na rota entrar (SEG-1 do UTAC 042.1). Entram pela ordem original.
const STMT_ENTRAR = [
  'offerInstall();',              // instalar a app (PWA) e registar o /sw.js
  'if(!window.__opyPressBound){', // retorno táctil dos botões
  'labelBottomBar();',            // rótulos acessíveis (sem efeito visível no /entrar/)
  '(functioninitOpeningVideo(){', // abertura on-tap: no /entrar/ só com ?opening=1; CTA «Ver a abertura», sem autoplay
];
// No original, bindWelcome() é chamado no if(route==='entrar') da app: entra à mão, no mesmo ponto relativo (depois de
// todas as declarações, antes de offerInstall()).
const CHAMADAS = [{ antesDe: 'offerInstall();', codigo: 'bindWelcome();' }];
// Statements de topo que NÃO correm no /entrar/ (ou não fazem nada lá: os elementos que procuram não existem na página).
// Um statement de topo novo no preview.js que não esteja aqui nem em STMT_ENTRAR faz o script parar: decida onde entra.
const STMT_FORA = [
  'window.OpyVerifiedBadge=verifiedBadge;',
  'try{emojiRecent=JSON.parse(localStorage.getItem(',
  'window.OpyDefaultReaction=defaultMaracaId;',
  "document.addEventListener('click',closePostMenus",
  "document.addEventListener('keydown',e=>{if(e.key",
  'window.OpyEmoji={open:picker,toggle:emojiToggle}',
  "document.querySelectorAll('[data-opy-destination",
  '(()=>{letbox=null,field=null,items=[],sel=0,time',
  "document.addEventListener('pointerdown',e=>{for(",
  "$('#opy-theme-toggle')?.addEventListener('click'",
  "for(constbtnofdocument.querySelectorAll('[data-t",
  'syncThemeButtons(document.documentElement.datase',
  "$('#opy-switch-account')?.addEventListener('clic",
  "document.addEventListener('click',e=>{constlink=",
  "(function(){constinput=$('#opy-search-query'),bo",
  "if(document.body.dataset.previewRoute==='home'){",
  'window.OpyFeedView=switchFeedView;',
  "all('[data-community-refresh]').forEach(b=>b.onc",
  "all('[data-feed-filter]').forEach(b=>b.onclick=(",
  "all('[data-feed-view]').forEach(b=>b.onclick=()=",
  "$('#feed-location-query')?.addEventListener('inp",
  "(()=>{constbar=$('.feed-chips'),stories=$('.stor",
  "$('[data-community-join]')?.addEventListener('cl",
  "all('[data-saber-enroll]').forEach(b=>b.addEvent",
  "all('[data-music-like]').forEach(b=>b.addEventLi",
  "all('[data-opy-module-form]').forEach(form=>form",
  "$('#story-modes')?.addEventListener('click',asyn",
  "$('#story-flip')?.addEventListener('click',async",
  "$('#story-shutter')?.addEventListener('click',as",
  "$('#story-record')?.addEventListener('click',()=",
  "$('#story-media')?.addEventListener('change',asy",
  "$('#story-camera-back')?.addEventListener('click",
  "$('#story-cancel')?.addEventListener('click',()=",
  "$('#story-form')?.addEventListener('submit',asyn",
  "if(commWs&&!window.OpyCommunities){$('#communiti",
  "$('#profile-edit-form')?.addEventListener('submi",
  "if(publisher){constcomposeText=$('#preview-text'",
  "$('#chat-dock-close')?.addEventListener('click',",
  "$('#chat-dock-form')?.addEventListener('submit',",
  "$('#profile-avatar-input')?.addEventListener('ch",
  "$('#profile-cover-input')?.addEventListener('cha",
  "all('[data-remove-media]').forEach(b=>b.addEvent",
  "$('[data-close-edit]')?.addEventListener('click'",
  "$('#iara-form')?.addEventListener('submit',async",
  "if(etniaForm){constfield=$('#etnia-text');constl",
  "$('#preview-password')?.addEventListener('click'",
  "all('#preview-logout,#opy-account-logout,[data-o",
  "if(document.body.dataset.previewRoute==='entrar'", // a app inteira; o bindWelcome() deste if entra por CHAMADAS
  'if(window.OpyRealtime&&document.body.dataset.pre',
  "if(!['entrar','messages','admin'].includes(docum",
  '(()=>{constswapRecursosIcon=()=>{document.queryS',
  'window.OpyShared={renderPost,$,all,make,button,a',
];
// Declarações de topo cujo valor inicial corre código (chamada, new, atribuição) e que ficam de fora quando nada do /entrar/
// as referencia. Pelo 1.º nome declarado. Uma nova faz o script parar, pelo mesmo motivo dos statements.
const DECL_FORA_COM_EFEITO = ['reactions', 'suggestionsClosed', 'lastRead', 'profilePrefetch', 'expandedComments',
  'seenStories', 'reactBusy', 'followPending', 'linkPreviews', 'communityCategory', 'inviteToken', 'requestFeedback',
  'boostSeen', 'boostObserver', 'commWs', 'composeDialog', 'publisher', 'etniaForm'];

// ---------- fontes ----------
const FONTES = ['preview/preview.js', 'preview/preview.css', 'public_html/assets/opy/opy.css', 'preview/i18n.js',
  'preview/theme.js', 'preview/page.php#entrar', 'scripts/gerar-entrar-bundle.mjs', 'scripts/gerar-entrar-bundle/package-lock.json']; // o lock fixa o acorn e o postcss que recortam (UTAC 044)
const SAIDA_JS = 'preview/entrar.js';
const SAIDA_CSS = 'preview/entrar.css';
const INICIO_ENTRAR = "if ($route === 'entrar') { ?>"; // o gate-baseline.sh recorta o mesmo bloco, com as mesmas marcas
const FIM_ENTRAR = '<?php return; }';

const semCR = buf => Buffer.from(buf.filter(b => b !== 13));
const lerBytes = rel => semCR(readFileSync(join(RAIZ, rel)));
const sha16 = buf => createHash('sha256').update(buf).digest('hex').slice(0, 16);
function blocoEntrar(buf) { // da linha que começa por INICIO_ENTRAR até à 1.ª linha seguinte que contém FIM_ENTRAR
  const linhas = buf.toString('latin1').split('\n');
  const i = linhas.findIndex(l => l.startsWith(INICIO_ENTRAR));
  if (i < 0) falha(`preview/page.php: nenhuma linha começa por «${INICIO_ENTRAR}»`);
  let j = i + 1;
  while (j < linhas.length && !linhas[j].includes(FIM_ENTRAR)) j++;
  if (j >= linhas.length) falha(`preview/page.php: o bloco 'entrar' não fecha com «${FIM_ENTRAR}»`);
  return Buffer.from(linhas.slice(i, j + 1).join('\n') + '\n', 'latin1');
}
const bytesDe = {};
for (const f of FONTES) bytesDe[f] = f === 'preview/page.php#entrar' ? blocoEntrar(lerBytes('preview/page.php')) : lerBytes(f);
const texto = f => bytesDe[f].toString('utf8');

// ---------- JS ----------
const src = texto('preview/preview.js');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
const iife = ast.body.length === 1 && ast.body[0].type === 'ExpressionStatement' ? ast.body[0].expression : null;
if (!iife || iife.type !== 'CallExpression' || iife.arguments.length || !/^(Arrow)?FunctionExpression$/.test(iife.callee.type) || iife.callee.body.type !== 'BlockStatement')
  falha('preview/preview.js deixou de ser um único (() => { … })(); sem argumentos: o recorte precisa de ser revisto');
const corpo = iife.callee.body.body;
const linhaDe = pos => src.slice(0, pos).split('\n').length;
const sig = st => src.slice(st.start, st.end).replace(/\s+/g, '');
const ehDecl = st => st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration' || st.type === 'VariableDeclaration';
function nomesDeclarados(st) {
  const out = [];
  const pat = p => { if (!p) return; if (p.type === 'Identifier') out.push(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach(q => pat(q.value || q.argument)); else if (p.type === 'ArrayPattern') p.elements.forEach(pat); else if (p.type === 'AssignmentPattern') pat(p.left); else if (p.type === 'RestElement') pat(p.argument); };
  if (st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration') out.push(st.id.name);
  if (st.type === 'VariableDeclaration') st.declarations.forEach(d => pat(d.id));
  return out;
}
function visita(no, fn, pai = null, chave = null) {
  if (!no || typeof no.type !== 'string') return;
  if (fn(no, pai, chave) === false) return;
  for (const k of Object.keys(no)) {
    if (k === 'start' || k === 'end') continue;
    const v = no[k];
    if (Array.isArray(v)) v.forEach(c => visita(c, fn, no, k)); else if (v && typeof v.type === 'string') visita(v, fn, no, k);
  }
}
function referencias(st) { // identificadores usados (excepto nomes de propriedade): sobre-inclui, nunca sub-inclui
  const out = new Set();
  visita(st, (n, pai, chave) => {
    if (n.type !== 'Identifier') return;
    if (pai && pai.type === 'MemberExpression' && chave === 'property' && !pai.computed) return;
    if (pai && (pai.type === 'Property' || pai.type === 'MethodDefinition' || pai.type === 'PropertyDefinition') && chave === 'key' && !pai.computed && !(pai.type === 'Property' && pai.shorthand)) return;
    out.add(n.name);
  });
  return out;
}
const FUNCOES = new Set(['FunctionExpression', 'ArrowFunctionExpression', 'FunctionDeclaration', 'ClassExpression', 'ClassDeclaration']);
function temEfeito(no) { // o valor inicial corre código no topo? (o corpo de funções não conta: só corre se chamado)
  let sim = false;
  visita(no, n => { if (FUNCOES.has(n.type)) return false; if (/^(Call|New|Assignment|Update|Await|Yield|TaggedTemplate)Expression$/.test(n.type) || (n.type === 'UnaryExpression' && n.operator === 'delete')) sim = true; });
  return sim;
}

const porNome = new Map();
const itens = corpo.map((st, i) => ({ i, st, nomes: ehDecl(st) ? nomesDeclarados(st) : [], refs: referencias(st) }));
for (const it of itens) for (const n of it.nomes) porNome.set(n, it);
const fila = [];
for (const n of DECL_ENTRAR) { const it = porNome.get(n); if (!it) falha(`preview/preview.js: a raiz ${n} já não é uma declaração de topo`); fila.push(it); }
const usadasStmt = new Map(STMT_ENTRAR.map(s => [s, 0]));
const usadasFora = new Map(STMT_FORA.map(s => [s, 0]));
const novos = [];
for (const it of itens) {
  if (ehDecl(it.st)) continue;
  if (it.st.directive) { if (it.st.directive !== 'use strict') falha(`preview/preview.js:${linhaDe(it.st.start)} diretiva inesperada «${it.st.directive}»`); continue; }
  const s = sig(it.st);
  const dentro = STMT_ENTRAR.filter(p => s.startsWith(p));
  const fora = STMT_FORA.filter(p => s.startsWith(p));
  if (dentro.length + fora.length > 1) falha(`preview/preview.js:${linhaDe(it.st.start)} casa com mais de uma entrada do manifesto`);
  if (dentro.length) { usadasStmt.set(dentro[0], usadasStmt.get(dentro[0]) + 1); fila.push(it); }
  else if (fora.length) usadasFora.set(fora[0], usadasFora.get(fora[0]) + 1);
  else novos.push(`  preview/preview.js:${linhaDe(it.st.start)}  ${JSON.stringify(s.slice(0, 48))}`);
}
if (novos.length) falha(`statement(s) de topo novo(s) no preview.js, ainda sem decisão:\n${novos.join('\n')}\n` +
  'Se corre no /entrar/ (login, criar conta, recuperar senha, abertura), junte o início a STMT_ENTRAR; se é só da app, a STMT_FORA (scripts/gerar-entrar-bundle.mjs).');
for (const [p, n] of usadasStmt) if (n !== 1) falha(`STMT_ENTRAR «${p}» casa com ${n} statements do preview.js (tem de ser exatamente 1)`);
const forasMortas = [...usadasFora].filter(([, n]) => n === 0).map(([p]) => p);
// fecho por nome
const dentroSet = new Set();
while (fila.length) {
  const it = fila.pop();
  if (dentroSet.has(it.i)) continue;
  dentroSet.add(it.i);
  for (const r of it.refs) { const alvo = porNome.get(r); if (alvo && !dentroSet.has(alvo.i)) fila.push(alvo); }
}
const novasDecl = itens.filter(it => it.st.type === 'VariableDeclaration' && !dentroSet.has(it.i) && it.st.declarations.some(d => temEfeito(d.init)) && !DECL_FORA_COM_EFEITO.includes(it.nomes[0]));
if (novasDecl.length) falha(`declaração(ões) de topo nova(s) com efeito no valor inicial, fora do recorte:\n${novasDecl.map(it => `  preview/preview.js:${linhaDe(it.st.start)}  ${it.nomes.join(',')}`).join('\n')}\n` +
  'Se o /entrar/ precisa do efeito, junte o nome a DECL_ENTRAR; senão, a DECL_FORA_COM_EFEITO (scripts/gerar-entrar-bundle.mjs).');
const partes = ['(() => {', "'use strict';"];
const recortados = [];
for (const it of itens) {
  if (!dentroSet.has(it.i)) continue;
  const s = ehDecl(it.st) ? '' : sig(it.st);
  for (const c of CHAMADAS) if (s.startsWith(c.antesDe)) partes.push(c.codigo);
  partes.push(src.slice(it.st.start, it.st.end));
  recortados.push(it.st);
}
partes.push('})();', '');
const corpoJs = partes.join('\n');
for (const c of CHAMADAS) if (!corpoJs.includes(`\n${c.codigo}\n`)) falha(`não encontrei onde inserir ${c.codigo} (antes de ${c.antesDe})`);
try { acorn.parse(corpoJs, { ecmaVersion: 'latest', sourceType: 'script' }); } catch (e) { falha(`o JS recortado não compila: ${e.message}`); }

// ---------- CSS ----------
const tokens = new Set();
const juntaPalavras = s => { for (const w of String(s).split(/[\s.#,>+~:()[\]=]+/)) if (/^-?[A-Za-z_][\w-]*$/.test(w)) tokens.add(w); };
for (const m of texto('preview/page.php#entrar').matchAll(/\b(?:class|id)\s*=\s*(["'])(.*?)\1/g)) m[2].split(/\s+/).forEach(t => t && tokens.add(t));
const stringsDe = nos => nos.forEach(n => visita(n, x => { if (x.type === 'Literal' && typeof x.value === 'string') juntaPalavras(x.value); if (x.type === 'TemplateElement') juntaPalavras(x.value.cooked ?? x.value.raw); }));
stringsDe(recortados);
for (const f of ['preview/i18n.js', 'preview/theme.js']) {
  let p; try { p = acorn.parse(texto(f), { ecmaVersion: 'latest', sourceType: 'script' }); } catch (e) { falha(`${f} não compila: ${e.message}`); }
  stringsDe([p]);
}
const MANTER_VAZIO = /^(keyframes|-webkit-keyframes|font-face|import|charset|layer|property|counter-style|page)$/i;
function nucleo(sel) { // tira atributos e o conteúdo de :not/:is/:where/:has/:matches (só podem alargar o que casa)
  let s = sel.replace(/\[[^\]]*\]/g, '');
  for (let k = 0; k < 6; k++) s = s.replace(/:(not|is|where|has|matches|-webkit-any|-moz-any)\([^()]*\)/gi, '');
  return s;
}
const cssDe = {};
const animacoes = new Set();
for (const f of ['public_html/assets/opy/opy.css', 'preview/preview.css']) {
  const root = postcss.parse(texto(f), { from: undefined });
  root.walkComments(c => c.remove());
  root.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    const ficam = rule.selectors.filter(sel => [...nucleo(sel).matchAll(/[.#](-?[A-Za-z_][\w-]*)/g)].every(m => tokens.has(m[1])));
    if (!ficam.length) { rule.remove(); return; }
    rule.selectors = ficam;
  });
  cssDe[f] = root;
}
for (const root of Object.values(cssDe)) root.walkDecls(d => {
  if (/^(-webkit-)?animation(-name)?$/i.test(d.prop) || d.prop.startsWith('--')) d.value.split(/[\s,]+/).forEach(w => animacoes.add(w));
  for (const m of d.value.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/g)) if (!/^(\/|data:|https?:|#)/.test(m[2])) falha(`url relativa «${m[2]}» numa regra que entra no entrar.css: muda de pasta e partiria`);
});
for (const root of Object.values(cssDe)) {
  root.walkAtRules(/keyframes$/i, a => { if (!animacoes.has(a.params.trim())) a.remove(); });
  let mudou = true;
  while (mudou) { mudou = false; root.walkAtRules(a => { if (!MANTER_VAZIO.test(a.name) && a.nodes && !a.nodes.length) { a.remove(); mudou = true; } }); }
}
const corpoCss = Object.values(cssDe).map(r => r.toString().trim()).join('\n') + '\n';

// ---------- escrita / verificação ----------
const hashes = FONTES.map(f => `${f}=${sha16(bytesDe[f])}`).join(' ');
const cabecalho = c => `/* entrar-bundle: GERADO por scripts/gerar-entrar-bundle.mjs (UTAC 042.1); não editar à mão | ${hashes} corpo=${sha16(Buffer.from(c, 'utf8'))} */\n`;
const saidas = { [SAIDA_JS]: cabecalho(corpoJs) + corpoJs, [SAIDA_CSS]: cabecalho(corpoCss) + corpoCss };
const tam = s => { const b = Buffer.from(s, 'utf8'); return `${b.length} B (gzip ${zlib.gzipSync(b, { level: 9 }).length}${zlib.zstdCompressSync ? `, zstd ${zlib.zstdCompressSync(b).length}` : ''})`; };
if (process.argv.includes('--verificar')) {
  let dif = 0;
  for (const [rel, conteudo] of Object.entries(saidas)) {
    let atual = null; try { atual = lerBytes(rel).toString('utf8'); } catch { /* ausente */ }
    if (atual !== conteudo) { dif++; console.error(`DIFERENTE ${rel}: o que está no disco não é o que o gerador produz agora`); } else console.log(`igual     ${rel}`);
  }
  process.exit(dif ? 1 : 0);
} else if (process.argv.length > 2) falha(`argumento desconhecido: ${process.argv.slice(2).join(' ')} (use --verificar ou nada)`);
for (const [rel, conteudo] of Object.entries(saidas)) writeFileSync(join(RAIZ, rel), conteudo);
console.log(`${SAIDA_JS}: ${recortados.length} statements de ${corpo.length}; ${tam(saidas[SAIDA_JS])}`);
console.log(`${SAIDA_CSS}: ${tokens.size} classes/ids conhecidos; ${tam(saidas[SAIDA_CSS])}`);
if (forasMortas.length) console.log(`aviso: ${forasMortas.length} entrada(s) de STMT_FORA já não casam com nada (pode limpá-las):\n  ${forasMortas.join('\n  ')}`);
