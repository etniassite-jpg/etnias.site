// UTAC 042.7 — regressão do P1 de 20/12: o render() lançava `root.querySelector is not a function` em TODAS as rotas
// com sessão (feed vazio, «Carregando stories…», «Conexão indisponível»). Causa: em render() o paintUnread recebia
// `chatHeaderLink` — o getter de topo `()=>$(…)` — em vez do elemento, depois de o merge 038.1a (96726f20) apagar a
// const local que o sombreava. O teste do uxfix.mjs exercita o paintUnread com `$` e link falsos e nunca olha para o
// ARGUMENTO da chamada em render(): passava com o defeito. Este usa o CÓDIGO REAL do preview.js — o `$` de topo (o que
// lança), a declaração de `chatHeaderLink`, o `paintUnread` e a expressão do 1.º argumento tal como render() a escreve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const RAIZ = join(import.meta.dirname, '..', '..');
const js = readFileSync(join(RAIZ, 'preview', 'preview.js'), 'utf8').replace(/\r/g, '');

// Corpo de render(): da declaração até à próxima função de topo. A chamada tem de viver AQUI (é a que corre a cada estado).
function corpoDeRender() {
  const ini = js.search(/^function render\(\)\{/m);
  assert.ok(ini >= 0, 'function render(){ não encontrada no preview.js');
  const resto = js.slice(ini + 1);
  const fim = resto.search(/^(?:async )?function [A-Za-z_$][\w$]*\(/m);
  return js.slice(ini, fim < 0 ? undefined : ini + 1 + fim);
}

function pecasReais() {
  const dolar = js.match(/^const \$ = \(s, root=document\) => root\.querySelector\(s\);$/m);
  assert.ok(dolar, 'o `$` de topo do preview.js mudou de forma: rever este teste');
  const decl = js.match(/^const chatHeaderLink=.*;$/m);
  assert.ok(decl, 'declaração de topo de chatHeaderLink não encontrada');
  const paint = js.match(/const paintUnread=function[\s\S]*?\n \};/);
  assert.ok(paint, 'paintUnread não encontrado');
  // Validador 042.7: a instrução INTEIRA (os 3 argumentos), não só o 1.º — senão um contador trocado
  // (state.unreadNotifications, 0 fixo) na mesma linha passava 3/3.
  const chamadas = [...corpoDeRender().matchAll(/^\s*(paintUnread\(([^\n]*?),'Mensagens',[^\n]*\);)\s*$/gm)];
  assert.equal(chamadas.length, 1, `esperava 1 chamada paintUnread(…,'Mensagens',…) em render(), achei ${chamadas.length}`);
  return { dolar: dolar[0], decl: decl[0], paint: paint[0], arg: chamadas[0][2], call: chamadas[0][1] };
}

// DOM mínimo: um link de cabeçalho que é um elemento a sério para o `$` real (tem querySelector/append/setAttribute).
function dom() {
  const attrs = {};
  const link = {
    _badge: null, attrs,
    querySelector(sel) { return sel === '.opy-header-badge' ? this._badge : null; },
    append(el) { this._badge = el; el._pai = this; },
    setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
  };
  const document = { querySelector: sel => (sel === '.messages-notification-container a' ? link : null) };
  const make = () => ({ textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, remove() { if (this._pai) this._pai._badge = null; } });
  return { link, document, make };
}

test('UTAC042.7: render() passa ao paintUnread o ELEMENTO do link de mensagens, não o getter', () => {
  const { dolar, decl, arg } = pecasReais();
  const { link, document } = dom();
  const ctx = vm.createContext({ document });
  const valor = vm.runInContext(`${dolar}\n${decl}\n(${arg});`, ctx);
  assert.notEqual(typeof valor, 'function', `o 1.º argumento do paintUnread em render() é uma função (\`${arg}\`): o $ real lança «root.querySelector is not a function»`);
  assert.equal(valor, link, 'o 1.º argumento não é o link .messages-notification-container a');
});

test('UTAC042.7: a chamada REAL de render() não lança e pinta o contador (1 → 0)', () => {
  const { dolar, decl, paint, call } = pecasReais();
  const { link, document, make } = dom();
  // unreadNotifications ≠ unreadChatCount: o contador das mensagens não pode vir de outro campo.
  const ctx = vm.createContext({ document, make, state: { unreadChatCount: 1, unreadNotifications: 7 } });
  const chamar = () => vm.runInContext(`${dolar}\n${decl}\n${paint}\n${call}`, ctx);
  assert.doesNotThrow(chamar, 'a chamada de render() lança com o $ real');
  assert.equal(link._badge?.textContent, '1');
  assert.equal(link.getAttribute('aria-label'), 'Mensagens: 1 sem ler');
  ctx.state.unreadChatCount = 0;
  vm.runInContext(call, ctx);
  assert.equal(link._badge, null, 'ao voltar a 0 o balão ficou pendurado');
  assert.equal(link.getAttribute('aria-label'), 'Mensagens');
});

test('UTAC042.7: sem link de mensagens na página, a chamada de render() não lança', () => {
  const { dolar, decl, paint, call } = pecasReais();
  const ctx = vm.createContext({ document: { querySelector: () => null }, make: () => ({}), state: { unreadChatCount: 3 } });
  assert.doesNotThrow(() => vm.runInContext(`${dolar}\n${decl}\n${paint}\n${call}`, ctx));
});
