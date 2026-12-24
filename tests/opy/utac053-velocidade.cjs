// UTAC 053 — velocidade percebida, medida no Chrome real. FICA FORA DO CI: tempos dependem da máquina e da CPU.
// Dois aparelhos: «fibra» = computador, CPU 1x; «4g» = telemóvel, CPU 4x mais lenta. Os números só valem com o aparelho ao lado.
// Uso (servidor local e túneis com latência e banda, ver _logs/UTAC053_A_BENCHMARK.md):
//   PLAYWRIGHT_MODULE=… CHROME_PATH=… OPY_SPKI=<hash> OPY_FIBRA=https://localhost:9101 OPY_4G=https://localhost:9102 \
//   SO=carga|nav|inp|offline REDE=fibra|4g N=5 SAIDA=r.json node --test tests/opy/utac053-velocidade.cjs
// O certificado do túnel entra pela chave (SPKI): com ignoreHTTPSErrors o Chrome não guarda cache e a 2.ª visita sai falsa.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { registerAccount } = require('./session.cjs');

const N = Number(process.env.N || 5), SO = (process.env.SO || 'carga,nav,inp,offline').split(','), REDES = (process.env.REDE || 'fibra,4g').split(',');
const BASE = { fibra: process.env.OPY_FIBRA || 'http://127.0.0.1:8151', '4g': process.env.OPY_4G || process.env.OPY_FIBRA || 'http://127.0.0.1:8151' };
const APP = process.env.OPY_APP || 'http://127.0.0.1:8151'; // só para criar a conta local, sem passar pelo túnel
const APARELHO = {
  fibra: { cpu: 1, opcoes: { viewport: { width: 1366, height: 768 } } },
  '4g': { cpu: 4, opcoes: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } }
};
const med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pior = a => Math.max(...a.filter(Number.isFinite)), faixa = a => `${Math.round(med(a))} (${Math.round(Math.min(...a.filter(Number.isFinite)))}–${Math.round(pior(a))}) n=${a.filter(Number.isFinite).length}`;
const resultado = {}; const guarda = (k, v) => { resultado[k] = v; if (process.env.SAIDA) fs.writeFileSync(process.env.SAIDA, JSON.stringify(resultado, null, 1)); };

// Corre em cada página antes de tudo: pinturas, tarefas longas, toques, instante do clique que trouxe até aqui.
const OBSERVA = `(()=>{const v=window.__v={fcp:0,lcp:0,el:'',cls:0,longas:[],toques:[],post:0,esqueleto:0,css:-1};
const o=(type,f,x)=>{try{new PerformanceObserver(l=>l.getEntries().forEach(f)).observe({type,buffered:true,...x})}catch{}};
const nome=n=>n?n.tagName.toLowerCase()+(n.id?'#'+n.id:'')+(typeof n.className==='string'&&n.className?'.'+n.className.split(' ')[0]:''):'?';
o('paint',e=>{if(e.name==='first-contentful-paint')v.fcp=e.startTime});
o('largest-contentful-paint',e=>{v.lcp=e.startTime;v.el=nome(e.element)});
o('layout-shift',e=>{if(!e.hadRecentInput)v.cls+=e.value});
o('longtask',e=>v.longas.push([Math.round(e.startTime),Math.round(e.duration)]));
o('event',e=>{if(e.interactionId)v.toques.push(e.duration)},{durationThreshold:16});
addEventListener('click',e=>{try{sessionStorage.setItem('__clique',String(performance.timeOrigin+e.timeStamp))}catch{}},true);
try{v.clique=Number(sessionStorage.getItem('__clique'))||0;sessionStorage.removeItem('__clique')}catch{}
const pinta=k=>{v[k]=-1;requestAnimationFrame(()=>setTimeout(()=>{v[k]=performance.now()}))};
const ve=()=>{if(!v.post&&document.querySelector('article.community-post'))pinta('post');if(!v.esqueleto&&document.querySelector('main .opy-skeleton span'))pinta('esqueleto')};
new MutationObserver(ve).observe(document,{childList:true,subtree:true});})();`;

let navegador, conta;
test.before(async () => {
  conta = await registerAccount(APP); assert.equal(conta.status, 200, 'cadastro local recusado');
  navegador = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, args: process.env.OPY_SPKI ? ['--ignore-certificate-errors-spki-list=' + process.env.OPY_SPKI] : [] });
  // Aquecimento descartado: o túnel comprime cada ficheiro na primeira vez que o serve e essa conta não é do site.
  for (const rede of REDES) { const ctx = await contexto(rede); for (const c of ['/', '/guardiao/', '/chat/']) await (await abre(ctx, rede, c)).close(); await ctx.close(); }
});
test.after(async () => { await navegador?.close(); });

async function contexto(rede, guardado = { 'opy-rum': 'nao' }) {
  const ctx = await navegador.newContext({ locale: 'pt-BR', serviceWorkers: 'allow', ...APARELHO[rede].opcoes });
  await ctx.addCookies([{ name: conta.cookieName, value: conta.cookieValue, url: BASE[rede] }]);
  await ctx.addInitScript(`(()=>{try{const s=${JSON.stringify(guardado)};for(const k in s)if(localStorage.getItem(k)===null)localStorage.setItem(k,s[k])}catch{}})();` + OBSERVA);
  return ctx;
}
async function pagina(ctx, rede) {
  const p = await ctx.newPage(); p.erros = []; p.on('pageerror', e => p.erros.push(e.message.slice(0, 100)));
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: APARELHO[rede].cpu }); return p;
}
const le = p => p.evaluate(() => ({ ...window.__v, origem: performance.timeOrigin, cssFim: Math.max(0, ...performance.getEntriesByType('resource').filter(r => /\.css(\?|$)/.test(r.name)).map(r => r.responseEnd)) }));
const assenta = async (p, ms = 700) => { await p.waitForFunction(() => window.__v.lcp > 0 && document.readyState === 'complete', null, { timeout: 60000 }); await p.waitForTimeout(ms); };
async function abre(ctx, rede, caminho = '/') { const p = await pagina(ctx, rede); await p.goto(BASE[rede] + caminho, { waitUntil: 'commit' }); if (caminho === '/') await p.waitForSelector('article.community-post', { timeout: 60000 }); await assenta(p); return p; }

for (const rede of REDES) {
  if (SO.includes('carga')) test(`${rede}: carga da home, 1.ª e 2.ª visita`, { timeout: 300_000 }, async t => {
    const v1 = [], v2 = [], tapado = [];
    for (let i = 0; i < N; i++) {
      const ctx = await contexto(rede);
      const p = await abre(ctx, rede); v1.push(await le(p));
      // O centro da primeira publicação tem de responder ao toque: se outra coisa estiver por cima, é ela que o apanha.
      tapado.push(await p.evaluate(() => { const r = document.querySelector('article.community-post').getBoundingClientRect(), y = Math.min(r.top + 40, innerHeight - 120), e = document.elementFromPoint(r.left + r.width / 2, y); const c = document.getElementById('opy-opening-splash')?.getBoundingClientRect(); return { livre: !!e?.closest('article.community-post'), area: c ? c.width * c.height / (innerWidth * innerHeight) : 0 }; }));
      await p.waitForTimeout(1200); await p.close();
      const q = await abre(ctx, rede); v2.push(await le(q)); assert.deepEqual(q.erros, []); await q.close(); await ctx.close();
    }
    guarda(`carga ${rede}`, { v1, v2, tapado });
    const L = (a, k) => a.map(x => x[k]);
    console.log(`${rede} 1.ª visita: FCP ${faixa(L(v1, 'fcp'))} · LCP ${faixa(L(v1, 'lcp'))} [${[...new Set(L(v1, 'el'))]}] · 1.ª publicação ${faixa(L(v1, 'post'))} · CLS ${med(L(v1, 'cls')).toFixed(3)}`);
    console.log(`${rede} 2.ª visita: FCP ${faixa(L(v2, 'fcp'))} · LCP ${faixa(L(v2, 'lcp'))} [${[...new Set(L(v2, 'el'))]}] · 1.ª publicação ${faixa(L(v2, 'post'))} · CLS ${med(L(v2, 'cls')).toFixed(3)}`);
    await t.test(`${rede}: a abertura não cobre o feed`, () => assert.deepEqual(tapado.map(x => x.livre && x.area < 0.2), tapado.map(() => true), JSON.stringify(tapado[0])));
    await t.test(`${rede}: esqueleto visível antes das publicações`, () => assert.ok(v1.every(x => x.esqueleto > 0 && x.esqueleto <= x.post)));
    const metaLcp1 = rede === 'fibra' ? 1500 : 2500, metaLcp2 = rede === 'fibra' ? 300 : 500;
    await t.test(`${rede}: LCP da 1.ª visita < ${metaLcp1} ms`, () => assert.ok(med(L(v1, 'lcp')) < metaLcp1, faixa(L(v1, 'lcp'))));
    await t.test(`${rede}: LCP da 2.ª visita < ${metaLcp2} ms`, () => assert.ok(med(L(v2, 'lcp')) < metaLcp2, faixa(L(v2, 'lcp'))));
    await t.test(`${rede}: 1.ª publicação da 2.ª visita < ${metaLcp2} ms`, () => assert.ok(med(L(v2, 'post')) < metaLcp2, faixa(L(v2, 'post'))));
    if (rede === 'fibra') await t.test('fibra: FCP da 2.ª visita < 500 ms', () => assert.ok(med(L(v2, 'fcp')) < 500, faixa(L(v2, 'fcp'))));
  });

  // Clique num link: do toque até à primeira pintura da página nova (o que a pessoa sente como «trocou»).
  if (SO.includes('nav')) test(`${rede}: trocar de página`, { timeout: 300_000 }, async t => {
    const saltos = { '/ → /guardiao/': [], '/guardiao/ → /chat/': [], '/chat/ → /': [] };
    for (let i = 0; i < N; i++) {
      const ctx = await contexto(rede); const p = await abre(ctx, rede); await p.waitForTimeout(1500);
      const vai = async (nome, caminho, pronto) => {
        await p.evaluate(h => { const a = document.createElement('a'); a.href = h; a.id = '__alvo'; document.body.append(a); }, caminho); // link próprio: no computador o ícone do chat abre um painel
        const antes = await p.evaluate(() => performance.timeOrigin);
        await p.evaluate(() => document.getElementById('__alvo').click());
        await p.waitForFunction(o => performance.timeOrigin !== o && window.__v?.fcp > 0, antes, { timeout: 60000 });
        await p.waitForSelector(pronto, { timeout: 60000, state: 'attached' }); const cheio = await p.evaluate(() => performance.timeOrigin + performance.now()); await assenta(p, 900);
        const v = await le(p); saltos[nome].push({ pintura: v.origem + v.fcp - v.clique, conteudo: cheio - v.clique, esqueleto: v.esqueleto > 0 ? v.origem + v.esqueleto - v.clique : NaN, fouc: v.cssFim > v.fcp + 1, cls: v.cls, rede: await p.evaluate(() => performance.getEntriesByType('resource').filter(r => /\/assets\//.test(r.name) && r.transferSize > 300).length) });
      };
      await vai('/ → /guardiao/', '/guardiao/', '#guardiao-app :not(.pf-loading):not(.opy-skeleton):not(.opy-skeleton *)'); await vai('/guardiao/ → /chat/', '/chat/', '#chat-workspace'); await vai('/chat/ → /', '/', 'article.community-post');
      assert.deepEqual(p.erros, []); await ctx.close();
    }
    guarda(`nav ${rede}`, saltos);
    for (const [k, a] of Object.entries(saltos)) console.log(`${rede} ${k}: pintura ${faixa(a.map(x => x.pintura))} · conteúdo ${faixa(a.map(x => x.conteudo))} · FOUC ${a.filter(x => x.fouc).length}/${a.length} · CLS ${med(a.map(x => x.cls)).toFixed(3)} · recursos da rede ${med(a.map(x => x.rede))}`);
    for (const [k, a] of Object.entries(saltos)) await t.test(`${rede}: ${k} em < 200 ms`, () => assert.ok(med(a.map(x => x.pintura)) < 200, faixa(a.map(x => x.pintura))));
    await t.test(`${rede}: FOUC zero`, () => assert.equal(Object.values(saltos).flat().filter(x => x.fouc).length, 0));
    await t.test(`${rede}: /guardiao/ abre com esqueleto`, () => assert.ok(saltos['/ → /guardiao/'].every(x => Number.isFinite(x.esqueleto))));
    await t.test(`${rede}: recursos reaproveitados na volta à home`, () => assert.equal(med(saltos['/chat/ → /'].map(x => x.rede)), 0));
  });

  if (SO.includes('inp')) test(`${rede}: resposta a 10 interações`, { timeout: 300_000 }, async t => {
    const tel = !!APARELHO[rede].opcoes.isMobile, r = {}, longas = [];
    const ACOES = [['abrir o menu', 'button.opy-house'], ['fechar o menu', '#opy-menu [data-opy-close]'], ...(tel ? [['abrir a busca', '.opy-search-open'], ['fechar a busca', '.opy-search-close']] : [['focar a busca', '#opy-search-query'], ['abrir Criar', '.opy-fab, [data-opy-compose]']]),
      ['abrir Recursos', 'summary.opy-tools-toggle'], ['abrir a conta', 'summary.user-menu-combination'], ['abrir Avisos', 'summary.opy-notifs-toggle'], ['fechar Avisos', 'summary.opy-notifs-toggle'], ['menu da publicação', 'article.community-post .post-more-btn'], ['curtir', 'article.community-post .post-react-main']];
    for (let i = 0; i < N; i++) {
      const ctx = await contexto(rede, { 'opy-rum': 'nao', 'opy-opening': 'off' }); const p = await abre(ctx, rede); await p.waitForTimeout(900); await p.evaluate(() => { window.__v.longas = []; });
      for (const [nome, sel] of ACOES) {
        await p.evaluate(() => { window.__v.toques = []; });
        const a = p.locator(sel).filter({ visible: true }).first(); const ok = await (tel ? a.tap({ timeout: 4000 }) : a.click({ timeout: 4000 })).then(() => true, () => false);
        await p.waitForTimeout(650); (r[nome] ||= []).push(ok ? await p.evaluate(() => Math.max(0, ...window.__v.toques)) : NaN);
        if (/Criar|focar/.test(nome)) { await p.keyboard.press('Escape'); await p.waitForTimeout(250); }
      }
      longas.push(await p.evaluate(() => Math.max(0, ...window.__v.longas.map(x => x[1])))); await ctx.close();
    }
    guarda(`inp ${rede}`, { r, longas });
    console.log(`${rede} toque → pintura (ms, mediana e faixa):\n` + Object.entries(r).map(([k, a]) => `   ${k}: ${faixa(a)}`).join('\n') + `\n   tarefa mais longa durante os toques: ${faixa(longas)}`);
    const piorMediana = pior(Object.values(r).map(med)), meta = rede === 'fibra' ? 100 : 150;
    await t.test(`${rede}: as 10 interações foram feitas`, () => assert.deepEqual(Object.entries(r).filter(([, a]) => a.some(Number.isNaN)).map(([k]) => k), []));
    await t.test(`${rede}: pior interação < ${meta} ms`, () => assert.ok(piorMediana < meta, `${piorMediana} ms`));
    await t.test(`${rede}: todas < 200 ms`, () => assert.ok(piorMediana < 200, `${piorMediana} ms`));
    if (rede === 'fibra') await t.test('fibra: nenhuma tarefa > 50 ms durante os toques', () => assert.ok(med(longas) <= 50, faixa(longas)));
  });
}

if (SO.includes('offline')) test('sem internet: as páginas visitadas abrem', { timeout: 120_000 }, async () => {
  const rede = 'fibra', ctx = await contexto(rede); let p = await abre(ctx, rede); await p.waitForTimeout(1500);
  for (const c of ['/guardiao/', '/chat/', '/']) { await p.goto(BASE[rede] + c); await p.waitForTimeout(900); }
  await ctx.setOffline(true); const r = {};
  for (const c of ['/', '/guardiao/', '/chat/']) { await p.goto(BASE[rede] + c, { waitUntil: 'load' }).catch(() => {}); r[c] = await p.evaluate(() => document.body?.dataset.previewRoute || 'não abriu'); if (c === '/') r.publicacoes = await p.waitForSelector('article.community-post', { timeout: 9000 }).then(() => true, () => false); }
  await ctx.close(); assert.deepEqual(r, { '/': 'home', publicacoes: true, '/guardiao/': 'guardiao', '/chat/': 'messages' });
});
