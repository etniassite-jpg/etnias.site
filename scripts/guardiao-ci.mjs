#!/usr/bin/env node
// UTAC 046-AUTO: guardiões automáticos do repositório. Lista e regras em _logs/UTAC046-AUTO_SEG-1.md.
//   node guardiao-ci.mjs verificar <testes|criticos|palavras|guarda|assinatura> <base> <head>   → 0 limpo, 1 violação, 2 erro (nunca reverte)
//   node guardiao-ci.mjs reverter  <guardião> <antes> <depois> <ramo>         → reverte o push inteiro e escreve o relatório
// Só lê objetos do git; nunca executa código do commit que está a verificar. Sem dependências.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CRITICOS = ['preview/server/community.mjs', 'preview/server/chat.mjs', 'preview/server/store.mjs', 'deploy/opy/publicar.sh'];
// Contam-se no código que chega às pessoas. O ficheiro de geometria e o JSON de conteúdo têm «193» só como número.
export const PALAVRAS = [['ODbL', /\bODbL\b/g], ['193', /(?<![\d.])193(?![\d.]*\d)/g], ['Bombeiros', /Bombeiros/g], ['Convide só pessoas', /Convide só pessoas/g]];
export const ONDE_PALAVRAS = ['preview', 'public_html/assets/opy'];
export const FORA_PALAVRAS = ['preview/guardiao-br-geo.js', 'preview/server/desenvolvimento.json'];
// UTAC 046.1: mudar o próprio guardião exige o operador. Num PR reprova sempre; num push só passa se foi o operador a fazê-lo.
export const GUARDA = /^(scripts\/guardiao-ci\.mjs|\.github\/workflows\/guardiao-[^/]*\.ya?ml|deploy\/allowed-signers)$/;
export const OPERADORES = ['RamonBaretec'];
// O que o CI corre (testes.yml: node --test tests/opy/*.mjs). Um teste que sai daqui deixa de correr: vale o mesmo que apagá-lo.
export const CORRE_NO_CI = /^tests\/opy\/[^/]+\.mjs$/;
const TRAILER = 'Guardiao-Reverte';

const git = (...a) => spawnSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 29 });
const ok = (...a) => { const r = git(...a); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr.trim()}`); return r.stdout; };
const ler = (ref, f) => { const r = git('show', `${ref}:${f}`); return r.status === 0 ? r.stdout : ''; };
const conta = (s, re) => (s.match(re) || []).length;
// Só o código conta: comentários, regex e o conteúdo de strings e templates saem (um exemplo de teste escrito numa string não é
// um teste); o código dentro de ${…} fica. Chaves entre aspas (`{ 'skip': 1 }`, `test['skip'](`) voltam a ser código.
export function soCodigo(s) {
  const pilha = []; let out = '', i = 0;
  const fimLinha = k => { const n = s.indexOf('\n', k); return n < 0 ? s.length : n; };
  const template = () => { // i está depois do ` ou do } que fecha ${…}
    while (i < s.length) { if (s[i] === '\\') i += 2; else if (s[i] === '`') { i++; out += '`'; return; } else if (s[i] === '$' && s[i + 1] === '{') { i += 2; out += '(' ; pilha.push('$'); return; } else i++; }
  };
  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') i = fimLinha(i);
    else if (c === '/' && d === '*') { const f = s.indexOf('*/', i + 2); i = f < 0 ? s.length : f + 2; out += ' '; }
    else if (c === '"' || c === "'") {
      let k = i + 1; while (k < s.length && s[k] !== c && s[k] !== '\n') k += s[k] === '\\' ? 2 : 1;
      const lit = s.slice(i + 1, k), resto = s.slice(k + 1, k + 40); i = k + 1;
      if (/^(skip|todo|only)$/.test(lit) && /^\s*:/.test(resto)) out += lit;
      else if (/^(skip|todo|only)$/.test(lit) && /[\w)\]]\s*(\?\.)?\[\s*$/.test(out.slice(-20)) && /^\s*\]\s*\(/.test(resto)) out = out.replace(/(\?\.)?\[\s*$/, '.') + lit, i = s.indexOf(']', i) + 1;
      else out += '""';
    } else if (c === '`') { i++; out += '`'; template(); }
    else if (c === '/' && /(^|[(,=:[!&|?{};+\-*%~^<>\n]|\b(return|typeof|case|in|of|delete|void|await|yield))\s*$/.test(out.slice(-30))) {
      let k = i + 1, classe = false; const fim = fimLinha(i);
      while (k < fim && (classe || s[k] !== '/')) { if (s[k] === '\\') k++; else if (s[k] === '[') classe = true; else if (s[k] === ']') classe = false; k++; }
      if (k < fim) { i = k + 1; out += '""'; } else { out += c; i++; }
    } else {
      i++;
      if (c === '{') pilha.push('{');
      if (c === '}' && pilha.pop() === '$') { out += ')'; template(); } else out += c;
    }
  }
  return out;
}
export const contaAsserts = s => conta(soCodigo(s), /\b(?:assert(?:\.\w+)*|expect)\s*\(/g);
export const contaDesligados = s => conta(soCodigo(s), /\.\s*(?:skip|todo|only)\s*\(|[{,]\s*(?:skip|todo|only)\s*[:,}]|\bx(?:it|test|describe)\s*\(/g);

function mudancas(base, head, ...onde) { // [estado, antes, depois]
  const p = ok('diff', '--name-status', '-M', '-z', base, head, '--', ...onde).split('\0'), out = [];
  for (let i = 0; i < p.length - 1;) { const e = p[i++][0], a = p[i++]; out.push([e, a, e === 'R' || e === 'C' ? p[i++] : a]); }
  return out;
}
export function verificar(guardiao, base, head) {
  const v = [];
  if (guardiao === 'testes') {
    for (const [e, a, d] of mudancas(base, head, 'tests')) {
      if (!/\.(mjs|cjs|js)$/.test(a)) continue;
      const x = e === 'A' ? '' : ler(base, a), y = e === 'D' ? '' : ler(head, d);
      const na = contaAsserts(x), nd = contaAsserts(y), sa = contaDesligados(x), sd = contaDesligados(y);
      if (e === 'D') { v.push(`${a}: ficheiro de teste apagado (${na} asserts)`); continue; }
      if (e === 'R' && CORRE_NO_CI.test(a) && !CORRE_NO_CI.test(d)) v.push(`${a}: o teste deixou de correr no CI (passou a ${d})`);
      if (nd < na) v.push(`${d}: ${na - nd} assert(s) a menos (${na} → ${nd})`);
      if (sd > sa) v.push(`${d}: ${sd - sa} skip/todo/only a mais (${sa} → ${sd})`);
    }
  } else if (guardiao === 'criticos') {
    const tocados = mudancas(base, head, ...CRITICOS).map(m => m[1]);
    const testes = mudancas(base, head, 'tests').some(m => m[0] !== 'D');
    if (tocados.length && !testes) for (const f of new Set(tocados)) v.push(`${f}: ficheiro crítico alterado sem mexer em tests/`);
  } else if (guardiao === 'palavras') {
    const mud = mudancas(base, head, ...ONDE_PALAVRAS, ...FORA_PALAVRAS.map(f => `:(exclude)${f}`));
    // Saldo no conjunto: mudar a frase de ficheiro é permitido, fazê-la desaparecer não.
    const antes = mud.filter(m => m[0] !== 'A').map(m => ler(base, m[1])), depois = mud.filter(m => m[0] !== 'D').map(m => ler(head, m[2]));
    for (const [nome, re] of PALAVRAS) {
      const a = antes.reduce((n, s) => n + conta(s, re), 0), d = depois.reduce((n, s) => n + conta(s, re), 0);
      if (d < a) v.push(`«${nome}»: ${a - d} ocorrência(s) a menos nos ficheiros alterados (${a} → ${d})`);
    }
  } else if (guardiao === 'guarda') {
    const tocados = new Set(mudancas(base, head).flatMap(m => [m[1], m[2]]).filter(f => GUARDA.test(f)));
    const aprovado = process.env.EVENTO === 'push' && OPERADORES.includes(process.env.ATOR);
    if (tocados.size && aprovado) console.log(`guarda: ${[...tocados].join(', ')} alterado pelo operador (${process.env.ATOR})`);
    else for (const f of tocados) v.push(`${f}: só o operador (${OPERADORES.join(', ')}) pode aprovar mudanças ao guardião`);
  } else if (guardiao === 'assinatura') v.push(...verificarAssinatura(base, head));
  else throw new Error(`guardião desconhecido: ${guardiao}`);
  return v;
}
// ---- assinatura (Frente K). Cada commit novo que toque num caminho privilegiado tem de estar assinado pela chave fixada, ou ser
// antepassado de um commit de aprovação assinado por ela (mesma árvore, um só pai, linha «Aprovo: <sha do pai>»).
// Os nomes sem «/» final apanham a pasta trocada por um symlink ou submódulo.
export const PRIVILEGIADOS = /^(tests|deploy|\.github\/workflows)(\/|$)|^scripts\/guardiao-ci\.mjs$|^(scripts|\.github)$/;
export const CHAVES = 'deploy/allowed-signers'; // lê-se SEMPRE da base: trocar a chave pede a assinatura da anterior
export const VALIDADE_DIAS = 30; // uma aprovação abandonada não pode ser reapresentada para sempre
const VAZIA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // árvore vazia do git
function mudou(a, b) { // [estado, modo novo, caminho], sem deteção de renomeações
  const p = ok('diff-tree', '-r', '--raw', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', '-z', a, b).split('\0'), out = [];
  for (let i = 0; i + 1 < p.length; i += 2) { const c = p[i].split(' '); out.push([c[4][0], c[1], p[i + 1]]); }
  return out;
}
// Um teste novo (ausente na base do PR), ficheiro normal e na pasta que o CI corre, não pede assinatura.
const isento = (base, [, modo, f]) => CORRE_NO_CI.test(f) && (modo === '100644' || modo === '000000') && !ok('ls-tree', '-z', base, '--', f);
function privilegiadosDe(c, pais, base) {
  if (pais.length < 2) return mudou(pais[0] || VAZIA, c).filter(m => PRIVILEGIADOS.test(m[2]) && !isento(base, m)).map(m => m[2]);
  if (pais.length > 2) return ['merge com mais de 2 pais'];
  // Um merge só é isento no que for igual ao merge automático; .gitattributes não conta (merge=union mudava o resultado).
  // Sem renomeações: quem abre o PR escolhe a base do merge e levava uma edição de um ficheiro comum para dentro de um privilegiado.
  const r = git(`--attr-source=${VAZIA}`, '-c', 'merge.renames=false', '-c', 'merge.directoryRenames=false', 'merge-tree', '--write-tree', '-z', '--name-only', '--no-messages', ...pais);
  if (r.status !== 0 && r.status !== 1) return ['merge que o git não consegue refazer'];
  const [arvore, ...conflitos] = r.stdout.split('\0').filter(Boolean);
  return [...new Set([...conflitos.filter(f => PRIVILEGIADOS.test(f)), ...mudou(arvore, c).filter(m => PRIVILEGIADOS.test(m[2]) && !isento(base, m)).map(m => m[2])])];
}
function chavesFixadas(base) {
  const linhas = ler(base, CHAVES).split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#'));
  const dig = linhas.map(l => { const m = /^operador namespaces="git" ssh-ed25519 ([A-Za-z0-9+/]+=*)$/.exec(l); if (!m) throw new Error(`${CHAVES}: linha inválida`); return 'SHA256:' + createHash('sha256').update(Buffer.from(m[1], 'base64')).digest('base64').replace(/=+$/, ''); });
  if (!linhas.length) throw new Error(`${CHAVES} não existe na base: sem chave fixada nada pode ser aprovado`);
  return { texto: linhas.join('\n') + '\n', dig };
}
function verificarAssinatura(base, head, agora = Date.now()) {
  process.env.GIT_NO_REPLACE_OBJECTS = '1';
  // Num PR a main pode ter avançado; num push, uma base que não é antepassada é histórico reescrito e não haveria nada a verificar.
  if (process.env.EVENTO === 'push' && git('merge-base', '--is-ancestor', base, head).status !== 0) throw new Error('o push reescreveu o histórico');
  const commits = ok('rev-list', '--topo-order', '--parents', head, `^${base}`).split('\n').filter(Boolean).map(l => { const [c, ...pais] = l.split(' '); return { c, pais }; });
  const tocam = commits.map(x => ({ ...x, f: privilegiadosDe(x.c, x.pais, base) })).filter(x => x.f.length);
  if (!tocam.length) return [];
  const { texto, dig } = chavesFixadas(base), pasta = mkdtempSync(join(tmpdir(), 'assina-')), fixado = join(pasta, 'chaves');
  try {
    writeFileSync(fixado, texto);
    const assinado = c => {
      const [estado, fp, quem, data] = ok('-c', `gpg.ssh.allowedSignersFile=${fixado}`, '-c', 'gpg.ssh.program=ssh-keygen', 'log', '-1', '--no-show-signature', '--format=%G?|%GF|%GS|%ct', c).trim().split('|');
      return estado === 'G' && dig.includes(fp) && quem === 'operador' && agora - data * 1000 <= VALIDADE_DIAS * 864e5 && data * 1000 - agora <= 864e5;
    };
    const arvore = c => ok('rev-parse', `${c}^{tree}`).trim();
    const aprovacoes = commits.filter(({ c, pais }) => {
      if (pais.length !== 1) return false;
      const l = ok('log', '-1', '--format=%B', c).split(/\r?\n/).filter(x => x.startsWith('Aprovo:'));
      return l.length === 1 && l[0].trim() === `Aprovo: ${pais[0]}` && arvore(c) === arvore(pais[0]) && assinado(c);
    });
    return tocam.filter(({ c }) => !assinado(c) && !aprovacoes.some(a => git('merge-base', '--is-ancestor', c, a.pais[0]).status === 0))
      .map(({ c, f }) => `${c.slice(0, 8)} mexe em ${f.slice(0, 3).map(x => JSON.stringify(x)).join(', ')}${f.length > 3 ? ` e mais ${f.length - 3}` : ''} sem assinatura nem aprovação do operador`);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}
const ZERO = /^0*$/;
// Ramo novo (antes = zeros): compara com o ponto de onde saiu da main.
export const baseDoPush = (antes, depois) => ZERO.test(antes) ? ok('merge-base', 'origin/main', depois).trim() : antes;

export function reverter(antes, depois, ramo, { tentativas = 5, espera = 3000 } = {}) {
  const base = baseDoPush(antes, depois);
  if (git('merge-base', '--is-ancestor', base, depois).status !== 0) return { feito: false, motivo: 'o push reescreveu o histórico (force-push)' };
  let motivo = '';
  for (let i = 0; i < tentativas; i++) {
    if (i) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, espera);
    ok('fetch', '-q', 'origin', `+refs/heads/${ramo}:refs/remotes/origin/${ramo}`);
    ok('checkout', '-q', '-f', '--detach', `refs/remotes/origin/${ramo}`);
    if (git('merge-base', '--is-ancestor', depois, 'HEAD').status !== 0) return { feito: false, motivo: 'o commit já não está no ramo' };
    // Outro guardião pode ter revertido o mesmo push.
    if (ok('log', '--format=%B', `${depois}..HEAD`).includes(`${TRAILER}: ${depois}`)) return { feito: true, motivo: 'já revertido por outro guardião' };
    for (const c of ok('rev-list', '--first-parent', `${base}..${depois}`).split('\n').filter(Boolean)) {
      const merge = ok('rev-list', '--parents', '-n', '1', c).trim().split(' ').length > 2;
      const r = git('revert', '--no-commit', ...(merge ? ['-m', '1'] : []), c);
      if (r.status !== 0) { git('revert', '--quit'); ok('reset', '-q', '--hard'); return { feito: false, motivo: `conflito ao reverter ${c.slice(0, 8)}` }; }
    }
    if (git('diff', '--cached', '--quiet').status === 0) return { feito: true, motivo: 'as alterações já não estavam no ramo' };
    ok('commit', '-q', '-m', `revert(guardião): desfaz o push ${depois.slice(0, 8)} [skip actions]`, '-m', `${TRAILER}: ${depois}`);
    const p = git('push', 'origin', `HEAD:refs/heads/${ramo}`);
    if (p.status === 0) return { feito: true, motivo: `revertido em ${ok('rev-parse', 'HEAD').trim()}` };
    motivo = `push recusado: ${p.stderr.trim().split('\n').filter(l => /reject|error|GH0|denied/i.test(l)).join(' ').slice(0, 400)}`;
  }
  return { feito: false, motivo };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [modo, guardiao, a, b, ramo] = process.argv.slice(2);
  try {
    const base = baseDoPush(a, b), v = verificar(guardiao, base, b);
    if (modo === 'verificar') {
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `violacao=${v.length ? 'sim' : 'nao'}\n`);
      for (const l of v) console.log(`::error::guardião ${guardiao}: ${l}`);
      if (!v.length) console.log(`guardião ${guardiao}: limpo (${base.slice(0, 8)}..${b.slice(0, 8)})`);
      process.exitCode = v.length ? 1 : 0;
    } else if (modo === 'reverter') {
      if (guardiao === 'assinatura') throw new Error('a assinatura nunca reverte: reprova e avisa');
      if (!v.length) throw new Error('sem violação: não reverto');
      const r = reverter(a, b, ramo);
      writeFileSync(process.env.RELATORIO || 'guardiao.md', [`O guardião **${guardiao}** encontrou uma violação no push \`${b}\` ao ramo \`${ramo}\`.`, '', ...v.map(l => `- ${l}`), '',
        r.feito ? `**Reversão automática:** ${r.motivo}.` : `**NÃO foi revertido** (${r.motivo}). É preciso reverter à mão.`, '',
        'Para publicar a reversão: Run workflow em deploy.yml (main, DEPLOY).', '',
        'Regras: `_logs/UTAC046-AUTO_SEG-1.md`.', ''].join('\n'));
      console.log(r.feito ? r.motivo : `::error::não revertido: ${r.motivo}`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `titulo=[guardião ${guardiao}] ${b.slice(0, 8)} ${r.feito ? 'revertido' : 'POR REVERTER'} em ${ramo}\n`);
      process.exitCode = r.feito ? 0 : 1;
    } else throw new Error('uso: verificar|reverter');
  } catch (e) { console.error(`::error::guardião: ${e.message}`); process.exitCode = 2; }
}
