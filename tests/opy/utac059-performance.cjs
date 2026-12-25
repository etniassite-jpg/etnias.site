// UTAC 059 — vacinas de velocidade (P-1 a P-5): o PR contra a main, na mesma máquina, voltas alternadas.
// Compara-se sempre com a main medida ao lado: o mesmo código deu 916 e 1350 ms em dois dias, um limite fixo em ms reprovava ao acaso.
// É .cjs para o `unit` não o correr (não tem Chrome). Corre no workflow performance.yml.
//   OPY_BASE=<checkout da main> OPY_PR=<checkout do PR> PLAYWRIGHT_MODULE=… CHROME_PATH=… [N=10] [SO=P-1,P-3] [SAIDA=r.json] node --test tests/opy/utac059-performance.cjs
// Cada checkout precisa de preview/dist (php scripts/export-opy-preview.php) e de preview/node_modules.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync, appendFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { registerAccount } = require('./session.cjs');

const N = Number(process.env.N || 10), SO = (process.env.SO || 'P-1,P-2,P-3,P-4,P-5').split(',');
const TOLERANCIA = 0.2, QUADRO = 16; // menos de um quadro (16 ms) não se distingue
const DIR = { main: process.env.OPY_BASE, pr: process.env.OPY_PR || resolve(__dirname, '../..') };
const LADOS = ['main', 'pr'], REDE = { desce: 20, sobe: 8, rtt: 50 }; // Mbps, Mbps, ms: o «4G» do UTAC 053
const CPU = { toque: 6, pagina: 4 };
const espera = ms => new Promise(r => setTimeout(r, ms));
const mediana = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quartil = a => [...a].sort((x, y) => x - y)[(a.length - 1) >> 2];
const faixa = a => `${mediana(a).toFixed(0)} (${Math.min(...a).toFixed(0)}–${Math.max(...a).toFixed(0)}, n=${a.length})`;
const portaLivre = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// Túnel TCP com latência e banda: ao contrário da simulação do DevTools, vale também para o service worker.
function tunel(destino) {
  const livre = { d: 0, u: 0 };
  const via = (para, k, mbps) => {
    const fila = []; let rel = null, fim = false;
    const drena = () => {
      rel = null; const agora = performance.now();
      while (fila.length && fila[0][0] <= agora + 0.3) { const [, p] = fila.shift(); if (!para.destroyed) para.write(p); }
      if (fila.length) rel = setTimeout(drena, Math.max(1, fila[0][0] - performance.now())); else if (fim && !para.destroyed) para.end();
    };
    return {
      poe(c) { for (let i = 0; i < c.length; i += 1400) { const p = c.subarray(i, i + 1400); livre[k] = Math.max(performance.now(), livre[k]) + p.length * 8 / (mbps * 1000); fila.push([livre[k] + REDE.rtt / 2, p]); } if (!rel) rel = setTimeout(drena, Math.max(1, fila[0][0] - performance.now())); },
      acaba() { fim = true; if (!fila.length && !para.destroyed) para.end(); }
    };
  };
  const srv = net.createServer(c => {
    const s = net.connect(destino, '127.0.0.1'); c.setNoDelay(true); s.setNoDelay(true);
    const sobe = via(s, 'u', REDE.sobe), desce = via(c, 'd', REDE.desce);
    c.on('data', d => sobe.poe(d)); s.on('data', d => desce.poe(d));
    c.on('error', () => {}); s.on('error', () => {}); c.on('close', () => s.destroy()); s.on('end', () => desce.acaba());
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ porta: srv.address().port, fecha: () => srv.close() })));
}

// Volume parecido com o da produção: com 200 contas a Conexão demora 6 ms, com 9 mil é que se vê.
function dados() {
  const t = Date.now(), povos = ['Povo A', 'Povo B', 'Povo C'];
  const accounts = Array.from({ length: 9000 }, (_, i) => ({ id: `sint-${i}`, name: `Sintética ${i}`, username: `sint${i}`, povo: povos[i % 3], createdAt: t - i * 6e4, sessions: [] }));
  const posts = Array.from({ length: 60 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, authorId: `sint-${i}`, author: `Sintética ${i}`, text: `Publicação sintética ${i}. ` + 'Texto de teste para dar altura ao cartão. '.repeat(1 + i % 6), audience: 'public', reactions: {}, comments: [], createdAt: t - i * 36e5 }));
  return JSON.stringify({ accounts, posts });
}

async function sobe(lado, semente) {
  const dir = mkdtempSync(join(tmpdir(), `u059-${lado}-`)), app = await portaLivre();
  writeFileSync(join(dir, 'community.json'), semente);
  const filho = spawn(process.execPath, ['scripts/opy-preview-server.mjs'], { cwd: DIR[lado], stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(app), HOST: '127.0.0.1', OPY_LOCAL_DATA_DIR: dir, OPY_SESSION_SECRET: 'utac059-segredo-sintetico-longo-0123456789', OPY_REGISTER_PER_HOUR: '0', OPY_SHIPPING_POLL_DISABLED: '1' } });
  let log = ''; for (const s of [filho.stdout, filho.stderr]) s.on('data', d => { log = (log + d).slice(-2000); });
  for (let i = 0; ; i++) { if (await fetch(`http://127.0.0.1:${app}/api/health`).then(r => r.ok, () => false)) break; if (i > 150) throw new Error(`${lado}: o servidor não subiu\n${log}`); await espera(200); }
  const conta = await registerAccount(`http://127.0.0.1:${app}`); assert.equal(conta.status, 200, `${lado}: cadastro`);
  const t = await tunel(app);
  return { lado, base: `http://localhost:${t.porta}`, conta, para: async () => { t.fecha(); const saiu = new Promise(r => filho.once('exit', r)); filho.kill('SIGKILL'); await saiu; rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
}

// Corre antes de cada página. Um instante só conta depois de pintado: rAF + tarefa seguinte.
const OBSERVA = () => {
  localStorage.setItem('opy-rum', 'nao'); localStorage.setItem('opy-opening', 'off');
  const v = window.__v = { feed: 0, conexao: 0, lcp: 0, cls: 0, toque: 0, feito: 0, inp: 0, t0: Number(sessionStorage.getItem('__c')) || 0 };
  const o = (type, f) => new PerformanceObserver(l => l.getEntries().forEach(f)).observe({ type, buffered: true });
  o('largest-contentful-paint', e => { v.lcp = e.startTime; }); o('layout-shift', e => { if (!e.hadRecentInput) v.cls += e.value; });
  new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.interactionId) v.inp = Math.max(v.inp, e.duration); })).observe({ type: 'event', durationThreshold: 16 });
  const pinta = k => { v[k] = -1; requestAnimationFrame(() => setTimeout(() => { v[k] = performance.now(); })); };
  addEventListener('click', e => sessionStorage.setItem('__c', String(performance.timeOrigin + e.timeStamp)), true);
  addEventListener('pointerdown', e => { v.toque = e.timeStamp; v.feito = 0; const ve = () => { if (window.__pronto?.()) pinta('feito'); else if (performance.now() - v.toque < 3000) requestAnimationFrame(ve); }; requestAnimationFrame(ve); }, true);
  const ve = () => {
    if (!v.feed && document.querySelector('#preview-feed article.community-post')) pinta('feed');
    if (!v.conexao && document.querySelector('#conexao-app .cx-main')) pinta('conexao');
    if (!v.feed && !v.conexao) requestAnimationFrame(ve);
  }; requestAnimationFrame(ve);
};

const lados = {}, resultado = {}; let navegador, app;
const APARELHO = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'pt-BR' };
async function contexto(l) {
  const x = await navegador.newContext(APARELHO);
  await x.addCookies([{ name: l.conta.cookieName, value: l.conta.cookieValue, url: l.base }]); await x.addInitScript(OBSERVA);
  return x;
}
async function pagina(x) { const p = await x.newPage(), s = await x.newCDPSession(p); p.cpu = rate => s.send('Emulation.setCPUThrottlingRate', { rate }); return p; }

test.before(async () => {
  assert.ok(DIR.main, 'falta OPY_BASE (checkout da main)');
  const semente = dados(); for (const lado of LADOS) lados[lado] = await sobe(lado, semente);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  navegador = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
}, { timeout: 180_000 });
test.after(async () => { await navegador?.close(); for (const l of Object.values(lados)) await l.para(); });

// n voltas alternadas (A B, B A, …). `mede` devolve {métrica: ms}.
async function voltas(n, mede, R = {}) {
  for (let i = 0; i < n; i++) for (const lado of i % 2 ? [...LADOS].reverse() : LADOS)
    for (const [k, v] of Object.entries(await mede(lados[lado], i))) { assert.ok(v > 0 && Number.isFinite(v), `${k} (${lado}): sem medida`); ((R[k] ||= { main: [], pr: [] })[lado]).push(v); }
  return R;
}
// Regressão = mediana acima da tolerância e a ponta rápida (1.º quartil) também mais lenta. Só pela mediana, a main contra si
// própria reprovava até 13% das vezes; uma regressão de verdade empurra a distribuição toda.
const passou = m => { const a = mediana(m.main), b = mediana(m.pr); return b <= a * (1 + TOLERANCIA) || b - a <= QUADRO || quartil(m.pr) <= quartil(m.main) * (1 + TOLERANCIA / 2); };
const linha = (nome, m) => `${nome}: main ${faixa(m.main)} · PR ${faixa(m.pr)} · ${((mediana(m.pr) / mediana(m.main) - 1) * 100).toFixed(1)}%`;
function relata(id, nome, m, ok) {
  resultado[id] = { nome, main: mediana(m.main), pr: mediana(m.pr), ok, voltas: m };
  console.log(`${id} ${linha(nome, m)}`);
  if (process.env.SAIDA) writeFileSync(process.env.SAIDA, JSON.stringify(resultado, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${ok ? '✅' : '❌'} **${id}** ${linha(nome, m)}\n`);
}
// Um excesso só vale se se mantiver com o dobro das voltas.
async function compara(pares, mede) {
  const R = await voltas(N, mede), ids = pares.filter(([id]) => SO.includes(id.slice(0, 3)));
  if (ids.some(([id]) => !passou(R[id]))) await voltas(N, mede, R);
  for (const [id, nome] of ids) relata(id, nome, R[id], passou(R[id]));
  for (const [id, nome] of ids) assert.ok(passou(R[id]), `${id} regrediu mais de ${TOLERANCIA * 100}% — ${linha(nome, R[id])}`);
}

const pede = (...ids) => ids.some(id => SO.includes(id));
if (pede('P-1', 'P-2')) test('P-1 e P-2: abrir o menu e curtir', { timeout: 300_000 }, async () => {
  const P = {};
  for (const lado of LADOS) {
    const p = P[lado] = await pagina(await contexto(lados[lado])); await p.goto(lados[lado].base + '/');
    await p.waitForSelector('#preview-feed article.community-post .post-react-main'); await p.waitForFunction(() => window.etniasOpyReady); await p.waitForTimeout(1500);
  }
  const toca = async (p, alvo, pronto) => {
    await p.evaluate(`{ const b = document.querySelector('#preview-feed article.community-post .post-react-main'); window.__id = b.closest('article').id; window.__antes = b.getAttribute('aria-pressed'); window.__v.feito = window.__v.inp = 0; window.__pronto = ${pronto}; 0 }`);
    await p.locator(alvo).filter({ visible: true }).first().tap();
    await p.waitForFunction(() => window.__v.feito > 0, null, { timeout: 8000 });
    await p.waitForTimeout(400); // o INP só é entregue depois da pintura
    return p.evaluate(() => ({ pintado: window.__v.feito - window.__v.toque, inp: window.__v.inp }));
  };
  const volta = async (l) => {
    const p = P[l.lado]; await p.cpu(CPU.toque); await p.waitForTimeout(400);
    const menu = await toca(p, 'button.opy-house', `() => document.getElementById('opy-menu').open`);
    await toca(p, '#opy-menu [data-opy-close]', `() => { const d = document.getElementById('opy-menu'); return !d.open || getComputedStyle(d).visibility === 'hidden'; }`);
    await p.locator('#preview-feed article.community-post .post-react-main').first().scrollIntoViewIfNeeded();
    const curtir = await toca(p, '#preview-feed article.community-post .post-react-main', `() => { const b = document.querySelector('#' + CSS.escape(window.__id) + ' .post-react-main'); return !!b && b.getAttribute('aria-pressed') !== window.__antes; }`);
    await p.cpu(1); return { 'P-1': menu.inp, 'P-1 pintado': menu.pintado, 'P-2': curtir.inp, 'P-2 pintado': curtir.pintado };
  };
  try {
    for (const lado of LADOS) await volta(lados[lado]); // a 1.ª volta é aquecimento
    // INP: até à pintura seguinte ao toque. «Pintado»: até o resultado aparecer; apanha trabalho adiado, que o INP não vê.
    await compara([['P-1', 'abrir o menu, INP'], ['P-1 pintado', 'menu aberto na tela'], ['P-2', 'curtir, INP'], ['P-2 pintado', 'curtida na tela']], volta);
  } finally { for (const p of Object.values(P)) await p.context().close(); }
});

if (pede('P-3', 'P-4')) test('P-3 e P-4: voltar ao Início e abrir a Conexão', { timeout: 400_000 }, async () => {
  const P = {};
  const vai = async (p, href, k) => {
    const origem = await p.evaluate(() => performance.timeOrigin);
    await p.evaluate(h => document.querySelector(`#opy-menu a[href="${h}"]`).click(), href);
    await p.waitForFunction(([o, k]) => performance.timeOrigin !== o && window.__v?.[k] > 0, [origem, k], { timeout: 30000, polling: 50 });
    const ms = await p.evaluate(k => performance.timeOrigin + window.__v[k] - window.__v.t0, k); await p.waitForFunction(() => window.etniasOpyReady); await p.waitForTimeout(400); return ms;
  };
  for (const lado of LADOS) {
    const p = P[lado] = await pagina(await contexto(lados[lado])); await p.goto(lados[lado].base + '/');
    await p.waitForSelector('#preview-feed article.community-post'); await p.waitForFunction(() => window.etniasOpyReady && navigator.serviceWorker?.controller, null, { timeout: 15000 }); await p.waitForTimeout(500);
  }
  const volta = async l => {
    const p = P[l.lado]; await p.cpu(CPU.pagina);
    const conexao = await vai(p, '/conexao/', 'conexao'), inicio = await vai(p, '/', 'feed');
    await p.cpu(1); return { 'P-3': inicio, 'P-4': conexao };
  };
  try { for (const lado of LADOS) await volta(lados[lado]); await compara([['P-3', 'voltar ao Início (conteúdo)'], ['P-4', 'abrir a Conexão']], volta); } finally { for (const p of Object.values(P)) await p.context().close(); }
});

if (pede('P-5')) test('P-5: LCP e CLS da primeira visita ao Início', { timeout: 400_000 }, async () => {
  const cls = { main: [], pr: [] };
  const volta = async l => {
    const x = await contexto(l), p = await pagina(x);
    try {
      await p.cpu(CPU.pagina); await p.goto(l.base + '/', { waitUntil: 'commit' });
      await p.waitForFunction(() => window.__v?.feed > 0 && window.__v.lcp > 0 && document.readyState === 'complete', null, { timeout: 40000 }); await p.waitForTimeout(700);
      const v = await p.evaluate(() => window.__v); cls[l.lado].push(v.cls); return { 'P-5': v.lcp };
    } finally { await x.close(); }
  };
  for (const lado of LADOS) await volta(lados[lado]); cls.main.length = cls.pr.length = 0;
  let falha; try { await compara([['P-5', 'LCP da 1.ª visita']], volta); } catch (e) { falha = e; }
  console.log(`P-5 CLS: main ${mediana(cls.main).toFixed(3)} · PR ${mediana(cls.pr).toFixed(3)}`);
  if (falha) throw falha;
  assert.ok(mediana(cls.pr) <= 0.1, `P-5 CLS da home ${mediana(cls.pr).toFixed(3)} > 0,1`);
});
