// UTAC 042.6.1 (validador R2, LGPD art. 8 § 5) — quem disse «Permitir» no /entrar/ SEM conta não chega a Configurações
// (/configuracoes/ manda para /entrar/), por isso o /entrar/ tem de oferecer o mesmo interruptor; e o texto do interruptor
// não pode dizer «sem IP» (o pedido leva o IP ao registo técnico do servidor; o que não se faz é guardá-lo com os números).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const SRC = readFileSync(new URL('../../preview/rum.js', import.meta.url), 'utf8');
function el(tag) {
  return { tag, id: '', style: {}, dataset: {}, children: [], handlers: {}, textContent: '', parent: null, setAttribute() {},
    append(...c) { for (const x of c) { if (typeof x === 'object') x.parent = this; this.children.push(x); } },
    addEventListener(t, f) { (this.handlers[t] ||= []).push(f); }, remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); } };
}
const achar = (n, id) => (n && typeof n === 'object') ? (n.id === id ? n : n.children.map(c => achar(c, id)).find(Boolean) || null) : null;
function entrar(local) {
  const ls = new Map(Object.entries(local)), beacons = [], ouvintes = {};
  const store = m => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
  const body = el('body'); body.dataset.previewRoute = 'entrar'; const rodape = el('p'); body.append(rodape);
  const document = { readyState: 'complete', visibilityState: 'visible', body, createElement: el, getElementById: id => achar(body, id),
    querySelector: s => s === '.landing-footer p' ? rodape : null };
  const g = { localStorage: store(ls), sessionStorage: store(new Map()), document, PerformanceObserver: class { observe() {} },
    performance: { timeOrigin: 0, getEntriesByType: () => [] }, navigator: { sendBeacon: (u, c) => { beacons.push(c); return true; } },
    addEventListener: (t, f) => { (ouvintes[t] ||= []).push(f); }, setTimeout: () => 0 };
  g.window = g; vm.createContext(g); vm.runInContext(SRC, g);
  return { ls, beacons, rodape, sair() { document.visibilityState = 'hidden'; (ouvintes.visibilitychange || []).forEach(f => f()); (ouvintes.pagehide || []).forEach(f => f()); } };
}
test('/entrar/ sem conta, com «Permitir» dado antes: o rodapé tem o interruptor, e desligar pára o envio na hora', () => {
  const a = entrar({ 'opy-rum': 'sim:rum-v1', 'opy-rum-dia': '2026-12-20' });
  const x = a.rodape.children.find(c => typeof c === 'object' && c.tag === 'button');
  assert.ok(x, 'há um controlo para retirar o consentimento no /entrar/');
  assert.match(x.textContent, /ligada/);
  x.handlers.click.forEach(f => f());
  assert.equal(a.ls.get('opy-rum'), 'nao'); assert.equal(a.ls.has('opy-rum-dia'), false);
  a.sair();
  assert.equal(a.beacons.length, 0, 'depois de desligar nada sai');
});
test('texto do interruptor: não diz «sem IP» e escreve «para» (pt-BR)', () => {
  const t = SRC.match(/Medir a velocidade[^']*/)?.[0] || '';
  assert.ok(t, 'texto do interruptor encontrado');
  assert.doesNotMatch(t, /sem IP\b/); assert.doesNotMatch(t, /pára/);
});
