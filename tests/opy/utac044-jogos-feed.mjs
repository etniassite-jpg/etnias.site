// UTAC 044 (frente F, D-046-10): testes do PR #95. Os jogos deixam de publicar sozinhos no feed geral; o recorde continua
// a ser guardado e a partilha manual continua a funcionar. Servidor: o handler verdadeiro, com o estado em memória.
// Cliente: o preview/jogos.js verdadeiro, com um DOM mínimo, a receber as mensagens que o jogo (iframe) envia.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';

let state = initialState();
globalThis.opyIntegrationStore = {
  readState: async () => ({ data: structuredClone(state) }),
  transact: async update => { const draft = structuredClone(state); const result = update(draft); state = draft; return { data: structuredClone(state), result }; },
  saveMedia: async () => {}, readMedia: async () => null, deleteMedia: async () => {}, archiveAvatar: post => post.avatar || ''
};
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:store', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:store') return { format: 'module', source: 'export const {readState,transact,saveMedia,readMedia,deleteMedia,archiveAvatar}=globalThis.opyIntegrationStore; export const mediaFile = async () => null; export const localDataDir = () => ""; export const getStateVersion = () => 0; export const flushState = async () => {};', shortCircuit: true };
    return next(url, context);
  }
});
process.env.OPY_SESSION_SECRET = 'integration-test-secret-isolated-2026-only';
const { default: handler } = await import('../../preview/server/community.mjs');
const host = '127.0.0.1:8199';
async function api(body, cookie = '') {
  const headers = {};
  const response = { statusCode: 200, setHeader: (name, value) => { headers[name.toLowerCase()] = value; }, end: value => { response.output = value; } };
  await handler({ method: 'POST', url: '/api/community', headers: { cookie, origin: 'http://' + host, host }, body }, response);
  return { status: response.statusCode, cookie: headers['set-cookie']?.split(';')[0] || '', data: JSON.parse(response.output) };
}
const conta = await api({ acceptTerms: true, action: 'register', username: 'ana.jogos', name: 'Ana Jogos', password: 'Test-only-2026', googleKey: 'ana.jogos@example.com', phone: '11912345678' });
assert.equal(conta.status, 200, JSON.stringify(conta.data));
const eu = state.accounts.find(a => a.username === 'ana.jogos').id;
const novos = async corpo => { // publica-se alguma coisa com este pedido? devolve os posts que apareceram
  const antes = new Set(state.posts.map(p => p.id));
  const r = await api(corpo, conta.cookie);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return state.posts.filter(p => !antes.has(p.id));
};
const placar = { code: 'AB12', status: 'finished', reason: '5 capturas', left: { name: 'Ana', side: 'onca', isWinner: true }, right: { name: 'Bia', side: 'cachorros' } };

test('turiawara_announce: começar a jogar não publica nada', async () => {
  assert.deepEqual(await novos({ action: 'turiawara_announce', dedupKey: 'm-inicio' }), []);
});

test('turiawara_score_save sem manualShare: guarda o recorde e não publica', async () => {
  assert.deepEqual(await novos({ action: 'turiawara_score_save', matchId: 'm-1', distance: 1000, coins: 10, score: 900 }), []);
  assert.deepEqual([state.turiawaraRecords[eu].score, state.turiawaraRecords[eu].distance, state.turiawaraRecords[eu].coins], [900, 1000, 10]);
});

test('turiawara_score_save: uma corrida pior não baixa o recorde, e também não publica', async () => {
  assert.deepEqual(await novos({ action: 'turiawara_score_save', matchId: 'm-2', manualShare: false, distance: 100, coins: 1, score: 50 }), []);
  assert.deepEqual([state.turiawaraRecords[eu].score, state.turiawaraRecords[eu].distance], [900, 1000]);
});

test('turiawara_score_save com manualShare: publica um post com o recorde', async () => {
  const posts = await novos({ action: 'turiawara_score_save', matchId: 'm-3', manualShare: true });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].authorId, eu);
  assert.match(posts[0].text, /Meu recorde no TURIWARA: 900 pts e 1000 m/);
});

test('turiawara_score_save: o mesmo matchId não publica duas vezes', async () => {
  assert.deepEqual(await novos({ action: 'turiawara_score_save', matchId: 'm-3', manualShare: true }), []);
});

test('tupan_announce sem manualShare: não publica nem gasta a chave de repetição', async () => {
  assert.deepEqual(await novos({ action: 'tupan_announce', dedupKey: 'end-AB12', text: 'Ana venceu Bia', scoreboard: placar }), []);
  assert.ok(!(state.tupanNotifications || []).some(n => n.id === 'end-AB12'), 'a chave ficou gasta: a partilha manual a seguir seria ignorada');
});

test('tupan_announce com manualShare: publica o placar uma vez', async () => {
  const pedido = { action: 'tupan_announce', manualShare: true, dedupKey: 'end-AB12', text: 'Ana venceu Bia', scoreboard: placar };
  const posts = await novos(pedido);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].text, 'Ana venceu Bia');
  assert.notEqual(posts[0].authorId, eu, 'o placar é assinado pela conta do jogo, não por quem partilha');
  assert.equal(posts[0].tupanScoreboard?.code, 'AB12');
  assert.deepEqual(await novos(pedido), [], 'repetido com a mesma chave');
});

test('tupan_announce com manualShare e sem texto: não publica', async () => {
  assert.deepEqual(await novos({ action: 'tupan_announce', manualShare: true, dedupKey: 'vazio', text: '   ' }), []);
});

// --- cliente ---
const ORIGEM = 'https://tupan.179-66-136-125.sslip.io';
async function jogos() {
  const pedidos = [], avisos = [], ouvintes = [];
  const no = () => ({ dataset: {}, style: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, addEventListener() {}, append() {}, remove() {}, querySelector: () => null, querySelectorAll: () => [] });
  const shell = no();
  const armazem = { getItem: () => null, setItem() {}, removeItem() {} };
  const window = { OpyShared: { make: no, button: no, api: async () => ({}), change: async c => { pedidos.push(c); }, toast: t => avisos.push(t), showError: t => avisos.push(t), state: {} }, addEventListener: (tipo, fn) => { if (tipo === 'message') ouvintes.push(fn); } };
  vm.runInNewContext(await readFile(new URL('../../preview/jogos.js', import.meta.url), 'utf8'), {
    window, location: { search: '', origin: 'https://etnias.test', pathname: '/jogos/' }, URLSearchParams, localStorage: armazem, sessionStorage: armazem,
    document: { querySelector: s => (s === '.opy-game-shell' ? shell : null), body: no() }, navigator: {}, setTimeout() {}, setInterval() {}, encodeURIComponent
  });
  assert.ok(ouvintes.length > 0, 'o jogos.js não registou o ouvinte de mensagens');
  return { pedidos, avisos, envia: async (data, origin = ORIGEM) => { for (const fn of ouvintes) await fn({ origin, data }); } };
}

test('jogos.js: início e fim de partida não fazem pedido nenhum', async () => {
  const j = await jogos();
  await j.envia({ type: 'etnias:tupan-started', code: 'AB12', hostName: 'Ana', guestName: 'Bia' });
  await j.envia({ type: 'etnias:tupan-result', code: 'AB12', winnerName: 'Ana', loserName: 'Bia', winnerSide: 'onca' });
  assert.deepEqual(j.pedidos, []);
});

test('jogos.js: o botão de partilhar continua a publicar o convite, e só vindo da origem do jogo', async () => {
  const j = await jogos();
  await j.envia({ type: 'etnias:tupan-share', code: 'AB12', side: 'onca' }, 'https://outro.test');
  assert.deepEqual(j.pedidos, []);
  await j.envia({ type: 'etnias:tupan-share', code: 'AB12', side: 'onca' });
  assert.equal(j.pedidos.length, 1);
  assert.equal(j.pedidos[0].action, 'publish');
  assert.match(j.pedidos[0].text, /https:\/\/etnias\.test\/jogos\/\?sala=AB12/);
});
