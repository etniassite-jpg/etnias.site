#!/usr/bin/env node
// UTAC 046-AUTO: guardiões automáticos do repositório. Lista e regras em _logs/UTAC046-AUTO_SEG-1.md.
//   node guardiao-ci.mjs verificar <testes|criticos|palavras> <base> <head>   → 0 limpo, 1 violação, 2 erro (nunca reverte)
//   node guardiao-ci.mjs reverter  <guardião> <antes> <depois> <ramo>         → reverte o push inteiro e escreve o relatório
// Só lê objetos do git; nunca executa código do commit que está a verificar. Sem dependências.
import { spawnSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const CRITICOS = ['preview/server/community.mjs', 'preview/server/chat.mjs', 'preview/server/store.mjs', 'deploy/opy/publicar.sh'];
// Contam-se no código que chega às pessoas. O ficheiro de geometria e o JSON de conteúdo têm «193» só como número.
export const PALAVRAS = [['ODbL', /\bODbL\b/g], ['193', /(?<![\d.])193(?![\d.]*\d)/g], ['Bombeiros', /Bombeiros/g], ['Convide só pessoas', /Convide só pessoas/g]];
export const ONDE_PALAVRAS = ['preview', 'public_html/assets/opy'];
export const FORA_PALAVRAS = ['preview/guardiao-br-geo.js', 'preview/server/desenvolvimento.json'];
const TRAILER = 'Guardiao-Reverte';

const git = (...a) => spawnSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 29 });
const ok = (...a) => { const r = git(...a); if (r.status !== 0) throw new Error(`git ${a[0]}: ${r.stderr.trim()}`); return r.stdout; };
const ler = (ref, f) => { const r = git('show', `${ref}:${f}`); return r.status === 0 ? r.stdout : ''; };
const conta = (s, re) => (s.match(re) || []).length;
// Um assert comentado não conta como assert.
const semComentarios = s => s.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
export const contaAsserts = s => conta(semComentarios(s), /\b(?:assert(?:\.\w+)*|expect)\s*\(/g);
export const contaDesligados = s => conta(semComentarios(s), /\.(?:skip|todo|only)\s*\(|[{,]\s*(?:skip|todo|only)\s*[:,}]|\bx(?:it|test|describe)\s*\(/g);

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
  } else throw new Error(`guardião desconhecido: ${guardiao}`);
  return v;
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
    ok('commit', '-q', '-m', `revert(guardião): desfaz o push ${depois.slice(0, 8)}`, '-m', `${TRAILER}: ${depois}`);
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
      if (!v.length) throw new Error('sem violação: não reverto');
      const r = reverter(a, b, ramo);
      writeFileSync(process.env.RELATORIO || 'guardiao.md', [`O guardião **${guardiao}** encontrou uma violação no push \`${b}\` ao ramo \`${ramo}\`.`, '', ...v.map(l => `- ${l}`), '',
        r.feito ? `**Reversão automática:** ${r.motivo}.` : `**NÃO foi revertido** (${r.motivo}). É preciso reverter à mão.`, '',
        'Regras: `_logs/UTAC046-AUTO_SEG-1.md`.', ''].join('\n'));
      console.log(r.feito ? r.motivo : `::error::não revertido: ${r.motivo}`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `titulo=[guardião ${guardiao}] ${b.slice(0, 8)} ${r.feito ? 'revertido' : 'POR REVERTER'} em ${ramo}\n`);
      process.exitCode = r.feito ? 0 : 1;
    } else throw new Error('uso: verificar|reverter');
  } catch (e) { console.error(`::error::guardião: ${e.message}`); process.exitCode = 2; }
}
