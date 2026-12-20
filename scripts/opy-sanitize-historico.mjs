#!/usr/bin/env node
// Migração de dados históricos do texto (UTAC1.1, Frente F). Sanitiza com o contexto TEXTO PURO (sanitizeText(v, 'text')) os
// campos que são prosa de pessoa e grava o resultado num ARQUIVO NOVO — o de entrada nunca é tocado.
//
// Uso:
//   node scripts/opy-sanitize-historico.mjs --input <comunidade.json> --output <saida.json> [--apply] [--report <rel.txt>]
//
// Sem --apply é DRY-RUN: mede o que mudaria e não escreve nada. Com --apply escreve a saída sanitizada.
// Rodar manualmente antes do UTAC5, com backup prévio do community.json (produção vive no Vercel Blob: opy-v2/community.json).
//
// O que NÃO é tocado, de propósito:
//  * usernames — têm validação própria (usernameCheck) e mudá-los quebraria o @ de quem já existe;
//  * mídia em base64 (media.data) — limpar bytes corrompe o arquivo;
//  * URLs e links (videoUrl, link de comunicado, href) — já são validados na entrada e sanitizados na renderização.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sanitizeText } from '../preview/server/sanitize.mjs';

// Campos de prosa, com o caminho até eles. SEG4: a lista original (5 campos) deixava XSS histórico em alt, nome de
// mídia, texto citado de repost, story, anúncio, comunidade e página — todos são texto de pessoa e passam pelo mesmo
// contexto texto puro. Username fica de fora (validação própria) e base64 também.
const campo = (owner, key, where) => ({ owner, key, where });
export const TARGETS = [
  { label: 'posts[].text', get: d => (d.posts || []).map((p, i) => campo(p, 'text', `posts[${i}]`)) },
  { label: 'posts[].alt', get: d => (d.posts || []).map((p, i) => campo(p, 'alt', `posts[${i}]`)) },
  { label: 'posts[].comments[].text', get: d => (d.posts || []).flatMap((p, i) => (p.comments || []).map((c, j) => campo(c, 'text', `posts[${i}].comments[${j}]`))) },
  { label: 'posts[].repostOf.text', get: d => (d.posts || []).map((p, i) => campo(p.repostOf || {}, 'text', `posts[${i}].repostOf`)) },
  { label: 'posts[].media.name', get: d => (d.posts || []).flatMap((p, i) => [p.media, ...(p.photos || [])].filter(Boolean).map((m, j) => campo(m, 'name', `posts[${i}].media${j ? `[${j - 1}]` : ''}`))) },
  { label: 'posts[].comments[].media.name', get: d => (d.posts || []).flatMap((p, i) => (p.comments || []).flatMap((c, j) => (c.media || []).map((m, k) => campo(m, 'name', `posts[${i}].comments[${j}].media[${k}]`)))) },
  { label: 'dms[].text', get: d => (d.dms || []).map((m, i) => campo(m, 'text', `dms[${i}]`)) },
  { label: 'accounts[].name', get: d => (d.accounts || []).map((a, i) => campo(a, 'name', `accounts[${i}]`)) },
  { label: 'accounts[].bio', get: d => (d.accounts || []).map((a, i) => campo(a, 'bio', `accounts[${i}]`)) },
  { label: 'stories[].text', get: d => (d.stories || []).map((s, i) => campo(s, 'text', `stories[${i}]`)) },
  { label: 'market[].title', get: d => (d.market || []).map((m, i) => campo(m, 'title', `market[${i}]`)) },
  { label: 'market[].description', get: d => (d.market || []).map((m, i) => campo(m, 'description', `market[${i}]`)) },
  { label: 'communities[].name', get: d => (d.communities || []).map((c, i) => campo(c, 'name', `communities[${i}]`)) },
  { label: 'pages[].description', get: d => (d.pages || []).map((g, i) => campo(g, 'description', `pages[${i}]`)) }
];

// Percorre os alvos e devolve as mudanças (sem aplicar) + o estado já sanitizado (cópia profunda).
export function plan(data) {
  const out = structuredClone(data);
  const changes = [];
  const perTarget = {};
  for (const target of TARGETS) {
    const list = target.get(out);
    perTarget[target.label] = { fields: 0, changed: 0 };
    for (const { owner, key, where } of list) {
      const before = owner?.[key];
      if (typeof before !== 'string' || before === '') continue;
      perTarget[target.label].fields++;
      const after = sanitizeText(before, 'text');
      if (after === before) continue;
      owner[key] = after;
      perTarget[target.label].changed++;
      changes.push({ where: `${where}.${key}`, before, after });
    }
  }
  const records = new Set(changes.map(c => c.where.split('.comments[')[0].split('[')[0]));
  return { data: out, changes, perTarget, recordsTouched: records.size };
}

export function renderReport(result, inputPath, applied) {
  const lines = [];
  lines.push('UTAC1.1 — sanitização de dados históricos (contexto texto puro)');
  lines.push(`Entrada: ${inputPath}`);
  lines.push(`Modo: ${applied ? 'APLICADO (saída escrita)' : 'DRY-RUN (nada foi escrito)'}`);
  lines.push('');
  lines.push(`Campos alterados: ${result.changes.length}`);
  lines.push(`Coleções com alteração: ${result.recordsTouched}`);
  lines.push('');
  lines.push('Por alvo:');
  for (const [label, n] of Object.entries(result.perTarget)) lines.push(`  ${label.padEnd(28)} campos=${String(n.fields).padStart(5)}  alterados=${String(n.changed).padStart(4)}`);
  lines.push('');
  if (result.changes.length) {
    lines.push('Primeiros 5 antes/depois:');
    for (const c of result.changes.slice(0, 5)) {
      lines.push(`  ${c.where}`);
      lines.push(`    antes:   ${JSON.stringify(c.before.slice(0, 160))}`);
      lines.push(`    depois:  ${JSON.stringify(c.after.slice(0, 160))}`);
    }
  } else {
    lines.push('Nada a alterar: nenhum campo de prosa tem marcação ativa.');
  }
  return lines.join('\n') + '\n';
}

function args(argv) {
  const a = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '--apply') a.apply = true;
    else if (v === '--input') a.input = argv[++i];
    else if (v === '--output') a.output = argv[++i];
    else if (v === '--report') a.report = argv[++i];
    else if (v === '--help' || v === '-h') a.help = true;
    else throw new Error(`Argumento desconhecido: ${v}`);
  }
  return a;
}

function main() {
  let a;
  try { a = args(process.argv.slice(2)); } catch (e) { console.error(e.message); console.error('Use --help.'); process.exit(2); }
  if (a.help) {
    console.log('node scripts/opy-sanitize-historico.mjs --input <path> --output <path> [--apply] [--report <path>]');
    return;
  }
  if (!a.input) { console.error('Falta --input <path>.'); process.exit(2); }
  if (a.output && resolve(a.input) === resolve(a.output)) { console.error('--output não pode ser o mesmo ficheiro que --input: a entrada nunca é sobrescrita.'); process.exit(2); }
  if (a.apply && !a.output) { console.error('--apply exige --output <path>.'); process.exit(2); }
  const raw = JSON.parse(readFileSync(a.input, 'utf8'));
  const result = plan(raw);
  const report = renderReport(result, a.input, a.apply);
  process.stdout.write(report);
  if (a.report) writeFileSync(a.report, report, 'utf8');
  if (a.apply) {
    writeFileSync(a.output, JSON.stringify(result.data, null, 2), 'utf8');
    console.log(`Saída escrita em ${a.output} (${result.changes.length} campo(s) alterado(s)).`);
  } else {
    console.log('DRY-RUN: nada escrito. Repita com --apply --output <path> para gravar.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
