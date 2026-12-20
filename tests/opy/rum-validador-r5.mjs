// UTAC 042.6.1 (validador R5) — fixa o que os testes deixavam vivo nos patches 11 e 12: o foco devolvido ao rodapé não desloca
// a página com rato/toque (só com teclado o rodapé vem para a vista); o foco que já saiu do aviso não é roubado (clique que não
// dá foco, como o toque do Safari iOS); um navegador sem :focus-visible não rebenta; e a purga de UMA linha deixa o rum.sqlite e o
// -wal sem os bytes dela logo a seguir (sem checkpoint do teste: o automático pode demorar dias com pouco tráfego).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { linhaRum, purgeRum, rumDb, fecharRumDb } from '../../preview/server/rum.mjs';

const SRC = readFileSync(new URL('../../preview/rum.js', import.meta.url), 'utf8');
function pagina(local, { semFocusVisible = false } = {}) {
  const doc = { readyState: 'complete', visibilityState: 'visible', activeElement: null };
  const el = tag => {
    const n = { tag, id: '', style: {}, dataset: {}, children: [], handlers: {}, textContent: '', parent: null, checked: false, attrs: {}, teclado: false, focos: [],
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
      append(...c) { for (const x of c) { if (typeof x === 'object') x.parent = this; this.children.push(x); } },
      addEventListener(t, f) { (this.handlers[t] ||= []).push(f); },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); if (this.contains(doc.activeElement)) doc.activeElement = doc.body; this.parent = null; },
      contains(o) { for (let x = o; x; x = x.parent) if (x === this) return true; return false; },
      focus(opts) { doc.activeElement = this; this.focos.push(opts ?? null); },
      matches(s) { if (s !== ':focus-visible' || semFocusVisible) throw new SyntaxError(s); return this.teclado && doc.activeElement === this; },
      querySelector(s) { return s === 'button' ? achar(this, x => x.tag === 'button') : null; } };
    return n;
  };
  const achar = (n, f) => (n && typeof n === 'object') ? (f(n) ? n : n.children.map(c => achar(c, f)).find(Boolean) || null) : null;
  const ls = new Map(Object.entries(local));
  const store = m => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
  const body = el('body'); body.dataset.previewRoute = 'entrar'; const footer = el('p'); const campo = el('input'); body.append(campo, footer);
  Object.assign(doc, { body, activeElement: body, createElement: el, getElementById: id => achar(body, n => n.id === id),
    querySelectorAll: () => [], querySelector: s => s === '.landing-footer p' ? footer : null });
  const g = { localStorage: store(ls), sessionStorage: store(new Map()), document: doc, PerformanceObserver: class { observe() {} },
    performance: { timeOrigin: 0, getEntriesByType: () => [] }, navigator: { sendBeacon: () => true }, addEventListener() {}, setTimeout: () => 0 };
  g.window = g; vm.createContext(g); vm.runInContext(SRC, g);
  const toca = n => (n.handlers.click || []).forEach(f => f());
  return { ls, doc, campo, toca, rodape: () => achar(body, n => n.id === 'opy-rum-rodape'),
    botaoAviso: sim => achar(body, n => n.dataset?.rum === (sim ? 'sim' : 'nao')) };
}

test('rato/toque: o foco volta ao rodapé SEM deslocar a página (preventScroll)', () => {
  for (const sim of [true, false]) {
    const a = pagina({ 'opy-rum': 'nao' });
    a.toca(a.rodape());
    a.botaoAviso(sim).focus(); a.toca(a.botaoAviso(sim)); // o Chrome dá foco ao botão no toque, mas sem :focus-visible
    assert.equal(a.doc.activeElement, a.rodape());
    assert.deepEqual({ ...a.rodape().focos.at(-1) }, { preventScroll: true }, 'a página não pode saltar para o rodapé');
  }
});

test('teclado (:focus-visible): o foco volta ao rodapé e o rodapé vem para a vista', () => {
  const a = pagina({ 'opy-rum': 'nao' });
  a.rodape().teclado = true; a.rodape().focus(); a.toca(a.rodape());
  const b = a.botaoAviso(false); b.teclado = true; b.focus(); a.toca(b);
  assert.equal(a.doc.activeElement, a.rodape());
  assert.notEqual(a.rodape().focos.at(-1)?.preventScroll, true, 'com teclado o rodapé tem de vir para a vista');
});

test('o foco que já saiu do aviso não é roubado (clique sem foco, como o toque do Safari iOS)', () => {
  for (const sim of [true, false]) {
    const a = pagina({ 'opy-rum': 'nao' });
    a.toca(a.rodape());
    a.campo.focus(); a.toca(a.botaoAviso(sim));
    assert.equal(a.ls.get('opy-rum'), sim ? 'sim:rum-v1' : 'nao');
    assert.equal(a.doc.activeElement, a.campo, 'o foco continua no campo');
    assert.equal(a.rodape().focos.length, 0, 'o rodapé não recebeu foco (nem deslocou a página)');
  }
});

test('navegador sem :focus-visible (matches lança SyntaxError): a escolha não rebenta e o foco volta ao rodapé', () => {
  const a = pagina({ 'opy-rum': 'nao' }, { semFocusVisible: true });
  a.toca(a.rodape());
  a.botaoAviso(true).focus();
  assert.doesNotThrow(() => a.toca(a.botaoAviso(true)));
  assert.equal(a.ls.get('opy-rum'), 'sim:rum-v1');
  assert.equal(a.doc.activeElement, a.rodape());
});

test('purga de UMA linha: nenhum byte dela no rum.sqlite nem no -wal logo a seguir (sem checkpoint do teste)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-r5-'));
  fecharRumDb();
  try {
    const now = Date.UTC(2026, 11, 20, 15), D = 24 * 3600_000, velho = now - 93 * D;
    const ins = l => { const c = Object.keys(l); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => l[k])); };
    const l = linhaRum({ consentimento: 'rum-v1', rota: 'guardiao', metricas: { lcp: 1 } }, 'x', velho); ins(l);
    ins(linhaRum({ consentimento: 'rum-v1', rota: 'home', metricas: { lcp: 1 } }, 'x', now));
    rumDb(dir).prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(); // ponto de partida: tudo no rum.sqlite
    const bytes = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : Buffer.alloc(0);
    assert.ok(bytes('rum.sqlite').includes(l.dia), 'controlo positivo: a linha velha está no banco');
    assert.equal(purgeRum(dir, now), 1);
    assert.equal(bytes('rum.sqlite').includes(l.dia), false, 'bytes da linha purgada no rum.sqlite');
    assert.equal(bytes('rum.sqlite-wal').includes(l.dia), false, 'bytes da linha purgada no -wal');
  } finally { fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});
