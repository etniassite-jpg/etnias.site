// UTAC 042.6.1 (validador R3, regra L6 e LGPD art. 8) — o rodapé do /entrar/ e o interruptor de Configurações mostram o
// estado REAL, também depois de uma escolha feita no aviso na mesma página (medido no Chrome: depois de «Permitir» o rodapé
// continuava a dizer «desligada (ligar)» e tocá-lo desligava); «(ligar)» no rodapé volta a mostrar o aviso, com a informação
// completa, em vez de consentir sozinho; e o nome que a /privacidade/ dá ao controlo é o que o botão mostra.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const SRC = readFileSync(new URL('../../preview/rum.js', import.meta.url), 'utf8');
const LEGAL = readFileSync(new URL('../../preview/legal.php', import.meta.url), 'utf8');
function el(tag) {
  return { tag, id: '', style: {}, dataset: {}, children: [], handlers: {}, textContent: '', parent: null, checked: false, setAttribute() {},
    append(...c) { for (const x of c) { if (typeof x === 'object') x.parent = this; this.children.push(x); } },
    addEventListener(t, f) { (this.handlers[t] ||= []).push(f); }, remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); } };
}
const achar = (n, f) => (n && typeof n === 'object') ? (f(n) ? n : n.children.map(c => achar(c, f)).find(Boolean) || null) : null;
function pagina(local, { comRodape = true } = {}) {
  const ls = new Map(Object.entries(local)), beacons = [], ouvintes = {};
  const store = m => ({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } });
  const body = el('body'); body.dataset.previewRoute = 'entrar'; const rodape = el('p'); if (comRodape) body.append(rodape);
  const document = { readyState: 'complete', visibilityState: 'visible', body, createElement: el, getElementById: id => achar(body, n => n.id === id),
    querySelector: s => (s === '.landing-footer p' && comRodape) ? rodape : null };
  const g = { localStorage: store(ls), sessionStorage: store(new Map()), document, PerformanceObserver: class { observe() {} },
    performance: { timeOrigin: 0, getEntriesByType: () => [] }, navigator: { sendBeacon: (u, c) => { beacons.push(c); return true; } },
    addEventListener: (t, f) => { (ouvintes[t] ||= []).push(f); }, setTimeout: () => 0 };
  g.window = g; vm.createContext(g); vm.runInContext(SRC, g);
  const toca = n => (n.handlers.click || []).forEach(f => f());
  return { g, ls, beacons, body, toca,
    botao: () => achar(body, n => n.id === 'opy-rum-rodape'), aviso: () => achar(body, n => n.id === 'opy-rum-banner'),
    noAviso: sim => toca(achar(body, n => n.dataset?.rum === (sim ? 'sim' : 'nao'))),
    sair() { document.visibilityState = 'hidden'; (ouvintes.visibilitychange || []).forEach(f => f()); (ouvintes.pagehide || []).forEach(f => f()); } };
}
const LIGADA = 'Medição de desempenho: ligada (desligar)', DESLIGADA = 'Medição de desempenho: desligada (ligar)';
test('rodapé: o rótulo diz o estado real ao carregar (sim / nao / nunca perguntado) e depois de tocar', () => {
  const a = pagina({ 'opy-rum': 'sim:rum-v1' });
  assert.equal(a.botao().textContent, LIGADA);
  assert.notEqual(a.botao().hidden, true, 'o controlo está visível');
  a.toca(a.botao());
  assert.equal(a.ls.get('opy-rum'), 'nao');
  assert.equal(a.botao().textContent, DESLIGADA);
  assert.equal(pagina({ 'opy-rum': 'nao' }).botao().textContent, DESLIGADA);
  assert.equal(pagina({}).botao().textContent, DESLIGADA);
});
test('rodapé acompanha a escolha feita no aviso na mesma página (e retirar logo a seguir funciona)', () => {
  const a = pagina({});
  assert.ok(a.aviso(), 'nunca perguntado: o aviso está na página');
  a.noAviso(true);
  assert.equal(a.ls.get('opy-rum'), 'sim:rum-v1');
  assert.equal(a.botao().textContent, LIGADA, 'depois de «Permitir» o rodapé diz «ligada»');
  a.toca(a.botao());
  assert.equal(a.ls.get('opy-rum'), 'nao');
  a.sair(); assert.equal(a.beacons.length, 0);
});
test('«(ligar)» no rodapé volta a mostrar o aviso; só «Permitir» consente', () => {
  const a = pagina({ 'opy-rum': 'nao' });
  assert.equal(a.aviso(), null, 'recusa gravada: sem aviso');
  a.toca(a.botao());
  assert.equal(a.ls.get('opy-rum'), 'nao', 'tocar «(ligar)» não consente sozinho');
  assert.ok(a.aviso(), 'o aviso, com a informação completa, aparece de novo');
  a.noAviso(true);
  assert.equal(a.ls.get('opy-rum'), 'sim:rum-v1');
  assert.equal(a.aviso(), null);
  assert.equal(a.botao().textContent, LIGADA);
});
test('Configurações: o interruptor acompanha a escolha feita no aviso na mesma página', () => {
  const a = pagina({}, { comRodape: false }), card = el('section'); a.body.append(card);
  a.g.OpyRum.renderSettings(card);
  const c = achar(card, n => n.id === 'opy-rum-toggle');
  assert.equal(c.checked, false);
  a.noAviso(true);
  assert.equal(c.checked, true);
});
test('a /privacidade/ chama o controlo do rodapé pelo nome que o botão mostra', () => {
  const li = LEGAL.match(/<li id="desempenho">[\s\S]*?<\/li>/)?.[0] || '';
  const nome = li.match(/no rodapé da página de entrada \(«([^»]+)»\)/)?.[1];
  assert.ok(nome, 'a /privacidade/ nomeia o controlo do rodapé');
  for (const t of [LIGADA, DESLIGADA]) assert.ok(t.startsWith(nome + ':'), `o rótulo «${t}» começa por «${nome}»`);
  assert.equal(pagina({ 'opy-rum': 'sim:rum-v1' }).botao().textContent.split(':')[0], nome);
});
