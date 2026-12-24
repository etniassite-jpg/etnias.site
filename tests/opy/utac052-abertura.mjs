// UTAC 052 — a abertura aparece uma vez por dia (D-051-2: aparecia em cada carregamento da home e tapava o feed até 8 s).
// Corre o CÓDIGO REAL do preview.js, extraído do ficheiro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const RAIZ = join(import.meta.dirname, '..', '..', 'preview');
const ler = f => readFileSync(join(RAIZ, f), 'utf8').replace(/\r/g, '');
const js = ler('preview.js');
const entre = (a, b) => { const i = js.indexOf(a); assert.ok(i >= 0, `não encontrei: ${a}`); const f = js.indexOf(b, i + a.length); assert.ok(f > i, `não encontrei: ${b}`); return js.slice(i, f); };

function abertura({ guardado = {}, agora = '2026-12-24T10:00:00', busca = '', rota = 'home', armazem } = {}) {
  const cods = entre('(function initOpeningVideo(){', ' const launch=(chosen)=>{') + ' abriu=true;})();';
  const loja = armazem || { getItem: k => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); } };
  class Relogio extends Date { constructor() { super(agora); } }
  const ctx = vm.createContext({ rota, location: { search: busca }, URLSearchParams, localStorage: loja, Date: Relogio, abriu: false });
  vm.runInContext(cods, ctx); return ctx.abriu;
}

test('UTAC052: a abertura aparece uma vez por dia, volta no dia seguinte e respeita quem a desligou', { timeout: 10_000 }, () => {
  const guardado = {};
  assert.equal(abertura({ guardado }), true, '1.ª visita');
  assert.equal(abertura({ guardado, agora: '2026-12-24T23:59:00' }), false, '2.ª visita no mesmo dia');
  assert.equal(abertura({ guardado, agora: '2026-12-25T00:01:00' }), true, 'dia seguinte');
  assert.equal(abertura({ guardado, agora: '2026-12-25T09:00:00' }), false);
  assert.equal(abertura({ guardado: { 'opy-opening': 'off' } }), false, 'desligada');
  assert.equal(abertura({ rota: 'chat' }), false, 'só na home');
});

test('UTAC052: ?opening=1 mostra sempre e não gasta a vez do dia; sem armazenamento não abre a cada visita', { timeout: 10_000 }, () => {
  const guardado = {};
  assert.equal(abertura({ guardado, busca: '?opening=1' }), true); assert.deepEqual(guardado, {});
  assert.equal(abertura({ guardado: { 'opy-opening': 'off' }, busca: '?opening=1', rota: 'entrar' }), true);
  const bloqueado = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  assert.equal(abertura({ armazem: bloqueado }), false); assert.equal(abertura({ armazem: bloqueado, busca: '?opening=1' }), true);
  const cheio = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } };
  assert.equal(abertura({ armazem: cheio }), false, 'sem conseguir guardar o dia, abriria em todas as visitas');
});

test('UTAC052: «Não mostrar novamente» guarda a escolha e fecha a abertura; «Ativar abertura» volta a ligá-la', () => {
  const cods = entre("  const rotulo=()=>", "prefBtn.className='opy-opening-btn';"), guardado = {}; let fechos = 0, toque;
  const ctx = vm.createContext({ disabled: false, bar: {}, toast() {}, close: () => { fechos++; }, localStorage: { setItem: (k, v) => { guardado[k] = v; } }, button: (t, f) => { toque = f; return ctx.botao = { textContent: t }; } });
  vm.runInContext(cods, ctx); assert.equal(ctx.botao.textContent, 'Não mostrar novamente');
  toque(); assert.deepEqual([guardado['opy-opening'], fechos, ctx.botao.textContent], ['off', 1, 'Ativar abertura']);
  toque(); assert.deepEqual([guardado['opy-opening'], fechos, ctx.botao.textContent], ['on', 1, 'Não mostrar novamente']);
});
