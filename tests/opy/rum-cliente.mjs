// UTAC 042.6.1 (validador R1) — o preview/rum.js no aparelho: sem consentimento nada é medido nem enviado; «Agora não» e o
// interruptor de Configurações param o envio na hora e apagam as marcas locais. Corre o ficheiro real num vm com um DOM mínimo
// (o repo não tem runner de browser para isto); os mutantes do rum.js (tirar o consentiu() do envio, medir sem consentimento,
// aceitar «nao» como consentimento, não apagar a marca do dia) ficam vermelhos aqui.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../../preview/rum.js', import.meta.url), 'utf8');
function el(tag) {
  return { tag, id: '', style: {}, dataset: {}, children: [], handlers: {}, textContent: '', checked: false, parent: null,
    setAttribute() {}, append(...c) { for (const x of c) { if (typeof x === 'object') x.parent = this; this.children.push(x); } },
    addEventListener(t, f) { (this.handlers[t] ||= []).push(f); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); } };
}
const achar = (n, id) => (n && typeof n === 'object') ? (n.id === id ? n : n.children.map(c => achar(c, id)).find(Boolean) || null) : null;
function aparelho(local = {}, sessao = {}) {
  const ls = new Map(Object.entries(local)), ss = new Map(Object.entries(sessao)), beacons = [], observadores = [], ouvintes = {};
  const store = m => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
  const body = el('body'); body.dataset.previewRoute = 'messages';
  const document = { readyState: 'complete', visibilityState: 'visible', body, createElement: el, getElementById: id => achar(body, id) };
  class PerformanceObserver { constructor(fn) { this.fn = fn; observadores.push(this); } observe(o) { this.o = o; } disconnect() {} }
  const g = { localStorage: store(ls), sessionStorage: store(ss), document, PerformanceObserver,
    performance: { timeOrigin: 0, getEntriesByType: () => [] },
    navigator: { sendBeacon: (url, corpo) => { beacons.push({ url, corpo: JSON.parse(corpo) }); return true; } },
    addEventListener: (t, f) => { (ouvintes[t] ||= []).push(f); }, setTimeout: () => 0 };
  g.window = g; vm.createContext(g); vm.runInContext(SRC, g);
  const disparar = t => (ouvintes[t] || []).forEach(f => f());
  return { g, ls, ss, beacons, observadores, banner: () => achar(body, 'opy-rum-banner'),
    sair() { document.visibilityState = 'hidden'; disparar('visibilitychange'); disparar('pagehide'); },
    tocar(rum) { const b = achar(body, 'opy-rum-banner').children[1].children.find(x => x.dataset.rum === rum); b.handlers.click.forEach(f => f()); } };
}

test('sem escolha: aviso aparece, nenhum PerformanceObserver é ligado e nada é enviado ao sair', () => {
  const a = aparelho();
  assert.ok(a.banner(), 'aviso no 1.º acesso');
  assert.equal(a.observadores.length, 0, 'nada é medido antes do «Permitir»');
  a.sair();
  assert.equal(a.beacons.length, 0, 'nada é enviado sem consentimento');
});

test('«Agora não»: grava a recusa, tira o aviso e não mede nem envia', () => {
  const a = aparelho();
  a.tocar('nao');
  assert.equal(a.ls.get('opy-rum'), 'nao'); assert.equal(a.banner(), null);
  a.sair();
  assert.equal(a.observadores.length, 0); assert.equal(a.beacons.length, 0);
});

test('recusa gravada («nao»): não conta como consentimento; sem aviso, sem medir, sem enviar', () => {
  const a = aparelho({ 'opy-rum': 'nao' });
  assert.equal(a.banner(), null); assert.equal(a.g.OpyRum.consentiu(), false);
  a.sair();
  assert.equal(a.observadores.length, 0); assert.equal(a.beacons.length, 0);
});

test('«Permitir»: mede e envia 1 vez por página, só os campos previstos', () => {
  const a = aparelho();
  a.tocar('sim');
  assert.ok(a.observadores.length > 0, 'mede depois do «Permitir»');
  a.sair(); a.sair();
  assert.equal(a.beacons.length, 1);
  assert.equal(a.beacons[0].url, '/api/rum');
  assert.deepEqual(Object.keys(a.beacons[0].corpo).sort(), ['consentimento', 'metricas', 'midia', 'primeiraDoDia', 'rota']);
  assert.equal(a.beacons[0].corpo.consentimento, 'rum-v1');
});

test('interruptor de Configurações desligado na própria página: envio para na hora e as marcas locais saem', () => {
  const a = aparelho({ 'opy-rum': 'sim:rum-v1', 'opy-rum-dia': '2026-12-19' }, { 'opy-rum-saida': '123' });
  assert.ok(a.observadores.length > 0, 'com consentimento gravado mede desde o arranque');
  const card = el('div'); a.g.OpyRum.renderSettings(card);
  const caixa = card.children[0].children[0];
  assert.equal(caixa.checked, true);
  caixa.checked = false; caixa.handlers.change.forEach(f => f());
  a.sair();
  assert.equal(a.beacons.length, 0, 'desligar pára o envio desta própria página');
  assert.equal(a.ls.get('opy-rum'), 'nao');
  assert.equal(a.ls.has('opy-rum-dia'), false, 'marca do dia apagada');
  assert.equal(a.ss.has('opy-rum-saida'), false, 'marca de saída apagada');
});

test('consentimento retirado noutro separador depois do arranque: esta página não envia', () => {
  const a = aparelho({ 'opy-rum': 'sim:rum-v1' });
  a.ls.set('opy-rum', 'nao');
  a.sair();
  assert.equal(a.beacons.length, 0);
});

test('retirar depois de um envio apaga a marca de saída (o «tempo entre páginas» não sobrevive à recusa)', () => {
  const a = aparelho({ 'opy-rum': 'sim:rum-v1' });
  a.sair();
  assert.equal(a.beacons.length, 1); assert.ok(a.ss.has('opy-rum-saida'), 'o envio marca a saída');
  a.g.OpyRum.recusar();
  assert.equal(a.ss.has('opy-rum-saida'), false); assert.equal(a.ls.has('opy-rum-dia'), false);
});
