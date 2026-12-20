// D2 (UTAC Coordenação): OpyUI.richText é o ÚNICO global de figurinha; OpyStickerText deixa de existir.
// Sem DOM no arnês (não há jsdom instalado e instalar está fora do escopo), a verificação é estrutural: garante que
// a consolidacão é real e que o fallback [Maracá] e o tamanho configurável continuam lá. O comportamento visual é
// exercido pelo SEG4 e pela revisão manual no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../preview/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ui = readFileSync(join(root, 'ui.js'), 'utf8');

function ficheirosJs(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    // Só fontes: node_modules (dependências) e dist (gerado pelo export) não são código nosso e, no CI, o
    // `npm ci` + `ln -s ../preview/node_modules tests/node_modules` deixa lá um link pendente que fazia
    // statSync lançar ENOENT e falhar estes dois testes sem qualquer ficheiro culpado (medido no run 50578677193).
    if (nome === 'node_modules' || nome === 'dist') continue;
    const p = join(dir, nome);
    let info;
    try { info = statSync(p); } catch { continue; } // link quebrado/sem permissão: não é fonte
    if (info.isDirectory()) out.push(...ficheirosJs(p));
    else if (/\.(js|mjs|php)$/.test(nome)) out.push(p);
  }
  return out;
}

test('OpyUI expõe richText, richNode e o helper interno stickerize', () => {
  assert.match(ui, /window\.OpyUI\s*=\s*\{[^}]*richText/);
  assert.match(ui, /window\.OpyUI\s*=\s*\{[^}]*richNode/);
  assert.match(ui, /window\.OpyUI\s*=\s*\{[^}]*stickerize/);
});

test('[Maracá] tem fallback próprio mesmo sem o pacote carregado', () => {
  assert.match(ui, /BUILTIN\s*=\s*\{[^}]*maraca:\s*'\/assets\/opy\/icons\/maraca\.png'/);
  // 'Maracá' resolve por fold() (NFD + sem acentos → 'maraca'), a mesma chave do BUILTIN.
  assert.match(ui, /const fold = s => String\(s \|\| ''\)\.normalize\('NFD'\)/);
});

test('richText aceita tamanho (o chat usa 64 px, o resto 48)', () => {
  assert.match(ui, /function richText\(text,\s*opts\s*=\s*\{\}\)/);
  assert.match(ui, /size\s*=\s*Number\(opts\.size\)\s*>\s*0\s*\?\s*Number\(opts\.size\)\s*:\s*48/);
});

test('nome desconhecido fica como texto (não vira <img>)', () => {
  // No richText: só há img quando existe url; sem url o token fica num span textual e é substituído por texto puro.
  assert.match(ui, /if\s*\(!url\s*&&\s*catalog\)\s*continue;/);
  assert.match(ui, /replaceWith\(document\.createTextNode\(sp\.textContent\)\)/);
});

test('nenhum ficheiro volta a expor window.OpyStickerText', () => {
  const culpados = ficheirosJs(root).filter(f => /window\.OpyStickerText\s*=/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(culpados, [], 'OpyStickerText voltou a ser global');
});

test('nenhum chamador usa OpyStickerText.apply', () => {
  const culpados = ficheirosJs(root).filter(f => /OpyStickerText\??\.apply/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(culpados, [], 'ainda há chamadas ao global antigo');
});
