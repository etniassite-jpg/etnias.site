// UTAC 042.6.1 (validador R4) — fixa o que os testes deixavam vivo nos patches 08 e 10: toques repetidos em «(ligar)» não
// criam 2 avisos; o foco vai para «Agora não» no aviso reaberto e, depois da escolha, volta ao rodapé (antes caía no <body> e
// quem usa teclado recomeçava do topo da página); secure_delete zera as linhas purgadas, também em páginas inteiras libertadas
// (o FAST deixa-as na lista livre); e o tar manual do README exclui o rum.sqlite* como o opy-backup.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { linhaRum, purgeRum, rumDb, fecharRumDb } from '../../preview/server/rum.mjs';

const ler = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const SRC = ler('preview/rum.js');
function pagina(local) {
  const doc = { readyState: 'complete', visibilityState: 'visible', activeElement: null };
  const el = tag => {
    const n = { tag, id: '', style: {}, dataset: {}, children: [], handlers: {}, textContent: '', parent: null, checked: false, attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
      append(...c) { for (const x of c) { if (typeof x === 'object') x.parent = this; this.children.push(x); } },
      addEventListener(t, f) { (this.handlers[t] ||= []).push(f); },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); if (this.contains(doc.activeElement)) doc.activeElement = doc.body; this.parent = null; },
      contains(o) { for (let x = o; x; x = x.parent) if (x === this) return true; return false; },
      focus() { doc.activeElement = this; },
      querySelector(s) { return s === 'button' ? achar(this, x => x.tag === 'button') : null; } };
    return n;
  };
  const achar = (n, f) => (n && typeof n === 'object') ? (f(n) ? n : n.children.map(c => achar(c, f)).find(Boolean) || null) : null;
  const ls = new Map(Object.entries(local));
  const store = m => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
  const body = el('body'); body.dataset.previewRoute = 'entrar'; const footer = el('p'); body.append(footer);
  Object.assign(doc, { body, activeElement: body, createElement: el, getElementById: id => achar(body, n => n.id === id),
    querySelectorAll: s => s === '#opy-rum-banner' ? [body, ...body.children].filter(n => n.id === 'opy-rum-banner') : [], querySelector: s => s === '.landing-footer p' ? footer : null });
  const g = { localStorage: store(ls), sessionStorage: store(new Map()), document: doc, PerformanceObserver: class { observe() {} },
    performance: { timeOrigin: 0, getEntriesByType: () => [] }, navigator: { sendBeacon: () => true }, addEventListener() {}, setTimeout: () => 0 };
  g.window = g; vm.createContext(g); vm.runInContext(SRC, g);
  const toca = n => (n.handlers.click || []).forEach(f => f());
  return { ls, doc, body, toca, rodape: () => achar(body, n => n.id === 'opy-rum-rodape'),
    avisos: () => body.children.filter(n => n.id === 'opy-rum-banner').length,
    botaoAviso: sim => achar(body, n => n.dataset?.rum === (sim ? 'sim' : 'nao')) };
}

test('«(ligar)» tocado várias vezes mostra um só aviso (e não grava consentimento)', () => {
  const a = pagina({ 'opy-rum': 'nao' });
  for (let i = 0; i < 3; i++) a.toca(a.rodape());
  assert.equal(a.avisos(), 1);
  assert.equal(a.ls.get('opy-rum'), 'nao');
});

test('«(ligar)» põe o foco em «Agora não», dentro do aviso (a opção que não consente)', () => {
  const a = pagina({ 'opy-rum': 'nao' });
  a.rodape().focus(); a.toca(a.rodape());
  assert.equal(a.doc.activeElement, a.botaoAviso(false));
  assert.equal(a.doc.activeElement.dataset.rum, 'nao');
});

test('escolha feita no aviso com o foco nele: o foco volta ao rodapé, que já diz o estado novo', () => {
  for (const [sim, ls, rotulo] of [[true, 'sim:rum-v1', 'Medição de desempenho: ligada (desligar)'], [false, 'nao', 'Medição de desempenho: desligada (ligar)']]) {
    const a = pagina({ 'opy-rum': 'nao' });
    a.rodape().focus(); a.toca(a.rodape());
    a.botaoAviso(sim).focus(); a.toca(a.botaoAviso(sim));
    assert.equal(a.ls.get('opy-rum'), ls);
    assert.equal(a.avisos(), 0);
    assert.equal(a.doc.activeElement, a.rodape(), 'o foco não cai no <body>');
    assert.equal(a.doc.activeElement.textContent, rotulo);
  }
});

test('1.º aviso (nunca perguntado), escolha com o foco nele: o foco NÃO salta para o rodapé (a página não desce sozinha)', () => {
  for (const sim of [true, false]) {
    const a = pagina({});
    assert.equal(a.avisos(), 1);
    a.botaoAviso(sim).focus(); a.toca(a.botaoAviso(sim));
    assert.equal(a.avisos(), 0);
    assert.notEqual(a.doc.activeElement, a.rodape());
  }
});

test('os botões do aviso são descritos pelo texto do aviso (o leitor de ecrã lê-o ao chegar a «Agora não»)', () => {
  const a = pagina({ 'opy-rum': 'nao' });
  a.toca(a.rodape());
  const id = a.botaoAviso(false).getAttribute('aria-describedby');
  assert.ok(id, 'aria-describedby no botão');
  const alvo = a.doc.getElementById(id);
  assert.match(alvo?.children.join?.('') ?? '', /Podemos medir a velocidade do Etnias neste aparelho/);
  assert.equal(a.botaoAviso(true).getAttribute('aria-describedby'), id);
});

test('purga com secure_delete: nenhum byte das linhas purgadas no rum.sqlite, nem em páginas inteiras libertadas', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-r4-'));
  fecharRumDb();
  try {
    const now = Date.UTC(2026, 11, 20, 15), H = 3600_000, D = 24 * H, velho = now - 95 * D;
    const ins = l => { const c = Object.keys(l); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => l[k])); };
    const marca = linhaRum({ consentimento: 'rum-v1', rota: 'guardiao', metricas: { lcp: 1 } }, 'x', velho).dia;
    for (let i = 0; i < 120; i++) ins(linhaRum({ consentimento: 'rum-v1', rota: 'guardiao', metricas: { lcp: 1 } }, 'x', velho + i * 1000));
    ins(linhaRum({ consentimento: 'rum-v1', rota: 'home', metricas: { lcp: 1 } }, 'x', now));
    rumDb(dir).exec('PRAGMA wal_checkpoint(TRUNCATE)');
    const bytes = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : Buffer.alloc(0);
    assert.ok(bytes('rum.sqlite').includes(marca), 'controlo positivo: a marca está no banco antes da purga');
    assert.equal(purgeRum(dir, now), 120);
    rumDb(dir).exec('PRAGMA wal_checkpoint(TRUNCATE)');
    assert.ok(rumDb(dir).prepare('PRAGMA freelist_count').get().freelist_count > 0, 'a purga libertou páginas inteiras');
    assert.equal(bytes('rum.sqlite').includes(marca), false, 'bytes da linha purgada no rum.sqlite');
    assert.equal(bytes('rum.sqlite-wal').includes(marca), false, 'bytes da linha purgada no -wal');
  } finally { fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});

test('README (tar manual): exclui rum.sqlite* exatamente como o opy-backup.sh', () => {
  const l = ler('deploy/opy/README.md').split(/\r?\n/).filter(x => /alpine tar c/.test(x));
  assert.equal(l.length, 1, l.join(' | '));
  const m = l[0].match(/alpine tar czf \/b\/opy-\$\(date \+%F\)\.tgz (.*) -C \/d \.`/);
  assert.ok(m, l[0]);
  assert.deepEqual(m[1].trim().split(/\s+/), ["--exclude='rum.sqlite*'"]);
});
