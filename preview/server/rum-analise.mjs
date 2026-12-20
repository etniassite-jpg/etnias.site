#!/usr/bin/env node
// UTAC 042.6 — análise local do RUM (sem dashboard, sem terceiros). Só lê o rum.sqlite; não escreve nada.
// Na VPS: docker exec casa-opy-opy-1 node preview/server/rum-analise.mjs /data/rum.sqlite [dias=7]
// Saída: por rota, n e p50/p95 de LCP, FCP, INP, CLS, TTFB e navegação; DAU por dia (navegadores com consentimento, não
// pessoas); hit rate de mídia na cache do navegador; navegadores e sistemas. Exit 2 = uso errado ou banco ausente.
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const pct = (xs, p) => { const s = xs.filter(v => v != null).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)] : null; };
export function analisar(file, dias = 7, now = Date.now()) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const linhas = db.prepare('SELECT * FROM rum_events WHERE hora >= ?').all(now - dias * 864e5);
    const rotas = {};
    for (const r of linhas) (rotas[r.rota] ||= []).push(r);
    const porRota = Object.fromEntries(Object.entries(rotas).sort((a, b) => b[1].length - a[1].length).map(([k, rs]) => [k, { n: rs.length,
      ...Object.fromEntries(['lcp', 'fcp', 'inp', 'cls', 'ttfb', 'nav'].map(m => [m, { p50: pct(rs.map(x => x[m]), 50), p95: pct(rs.map(x => x[m]), 95), n: rs.filter(x => x[m] != null).length }])) }]));
    const dau = {}; for (const r of linhas) if (r.primeira_do_dia) dau[r.dia] = (dau[r.dia] || 0) + 1;
    const ped = linhas.reduce((s, r) => s + (r.midia_pedidos || 0), 0), cache = linhas.reduce((s, r) => s + (r.midia_cache || 0), 0);
    const conta = k => linhas.reduce((o, r) => (o[r[k]] = (o[r[k]] || 0) + 1, o), {});
    return { dias, eventos: linhas.length, porRota, dau, midia: { pedidos: ped, cache, hitRate: ped ? +(cache / ped).toFixed(3) : null }, navegadores: conta('navegador'), sistemas: conta('so') };
  } finally { db.close(); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [file, dias = '7'] = process.argv.slice(2);
  if (!file || !existsSync(file) || !(Number(dias) > 0)) { console.error('uso: node preview/server/rum-analise.mjs <rum.sqlite> [dias]'); process.exit(2); }
  console.log(JSON.stringify(analisar(file, Number(dias)), null, 1));
}
