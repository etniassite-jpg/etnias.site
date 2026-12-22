// UTAC 041 (dívida D-040-1): o aceite de pedido de amizade era um alternador — em community.mjs o
// ramo `myFriends.includes(key)` vinha antes do `incoming.includes(key)`, por isso aceitar o pedido
// de quem já era amigo removia a amizade dos dois lados e um pedido repetido desfazia a amizade.
// Contrato novo: 'friend' é idempotente («quero que sejamos amigos», nunca remove); remover é
// `friends: false` (o pill «Amigos ✓» do perfil) e cancelar um pedido enviado é `friends: false`.
// Sem o campo, o pedido continua a significar «quero que sejamos amigos» (idempotente).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';

// --- o handler verdadeiro, com o estado em memória (mesmo arranjo de amizade-teto-simetrico.mjs) ---
let state = initialState();
const media = new Map();
globalThis.opyIntegrationStore = {
  readState: async () => ({ data: structuredClone(state) }),
  transact: async update => { const draft = structuredClone(state); const result = update(draft); state = draft; return { data: structuredClone(state), result }; },
  saveMedia: async (id, bytes, type) => media.set(id, { bytes, type }),
  readMedia: async id => { const value = media.get(id); return value && { statusCode: 200, stream: new Blob([value.bytes]).stream(), blob: { contentType: value.type } }; },
  deleteMedia: async id => media.delete(id),
  archiveAvatar: post => post.avatar || ''
};
globalThis.opyIntegrationStore.archiveAvatar = post => post.avatar || '';
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/preview/server/community.mjs') && specifier === './store.mjs') return { url: 'opy-test:store', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'opy-test:store') return { format: 'module', source: 'export const {readState,transact,saveMedia,readMedia,deleteMedia,archiveAvatar}=globalThis.opyIntegrationStore; export const mediaFile = globalThis.opyIntegrationStore?.mediaFile || (async () => null); export const localDataDir = globalThis.opyIntegrationStore?.localDataDir || (() => ""); export const getStateVersion = globalThis.opyIntegrationStore?.getStateVersion || (() => 0); export const flushState = globalThis.opyIntegrationStore?.flushState || (async () => {});', shortCircuit: true };
    return next(url, context);
  }
});
process.env.OPY_SESSION_SECRET = 'integration-test-secret-isolated-2026-only';
const { default: handler } = await import('../../preview/server/community.mjs');
const host = '127.0.0.1:8199';
async function api(body, cookie = '') {
  const headers = {};
  const response = { statusCode: 200, setHeader: (name, value) => { headers[name.toLowerCase()] = value; }, end: value => { response.output = value; } };
  await handler({ method: body ? 'POST' : 'GET', url: '/api/community' + (body?.query || ''), headers: { cookie, origin: 'http://' + host, host }, body }, response);
  return { status: response.statusCode, cookie: headers['set-cookie']?.split(';')[0] || '', data: JSON.parse(response.output) };
}
const profile = name => ({ acceptTerms: true, action: 'register', username: name, name, password: 'Test-only-2026', googleKey: name + '@example.com', phone: '11912345678' });
const keyOf = name => `id:${state.accounts.find(a => a.username === name).id}`;
const tem = (dono, alvo) => (state.friends?.[dono] || []).includes(alvo);
const pedidos = dono => state.friendRequests?.[dono] || [];

const ana = await api(profile('ana.idem'));
const bia = await api(profile('bia.idem'));
const caio = await api(profile('caio.idem'));
assert.equal(ana.status, 200, 'ana registada'); assert.equal(bia.status, 200, 'bia registada'); assert.equal(caio.status, 200, 'caio registada');
const anaKey = keyOf('ana.idem'), biaKey = keyOf('bia.idem'), caioKey = keyOf('caio.idem');

test('aceitar pedido normal cria a amizade dos dois lados', async () => {
  state.friends = {}; state.friendRequests = {};
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'pedido enviado');
  assert.deepEqual(pedidos(biaKey), [anaKey], 'o pedido ficou pendente em quem recebeu');
  assert.equal(tem(anaKey, biaKey), false, 'quem pediu ainda não é amigo');
  assert.equal((await api({ action: 'friend', authorKey: anaKey }, bia.cookie)).status, 200, 'aceite');
  assert.equal(tem(anaKey, biaKey), true, 'ana tem bia');
  assert.equal(tem(biaKey, anaKey), true, 'bia tem ana');
  assert.deepEqual(pedidos(biaKey), [], 'o pedido aceite saiu da lista');
});

test('aceitar pedido de quem já é amigo mantém a amizade dos dois lados (não remove)', async () => {
  state.friends = {}; state.friendRequests = {};
  // Estado real de produção depois do corte antigo: são amigos e ficou um pedido pendente do mesmo par.
  state.friends[anaKey] = [biaKey]; state.friends[biaKey] = [anaKey];
  state.friendRequests[anaKey] = [biaKey];
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'aceite');
  assert.equal(tem(anaKey, biaKey), true, 'ana continua com bia');
  assert.equal(tem(biaKey, anaKey), true, 'bia continua com ana');
  assert.deepEqual(pedidos(anaKey), [], 'o pedido pendente foi limpo');
  // E aceitar outra vez (pedido repetido) continua a não remover nada.
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'aceite repetido');
  assert.equal(tem(anaKey, biaKey), true, 'ana continua com bia depois do repetido');
  assert.equal(tem(biaKey, anaKey), true, 'bia continua com ana depois do repetido');
});

test('aceite reafirma o lado que faltava (amizade assimétrica do corte antigo)', async () => {
  state.friends = {}; state.friendRequests = {};
  state.friends[anaKey] = [biaKey]; // só ana tem bia (corte antigo de um lado)
  state.friendRequests[anaKey] = [biaKey];
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'aceite');
  assert.equal(tem(anaKey, biaKey), true, 'ana tem bia');
  assert.equal(tem(biaKey, anaKey), true, 'bia passou a ter ana (lado que faltava)');
  assert.deepEqual(pedidos(anaKey), [], 'o pedido pendente foi limpo');
});

test('pedido repetido a quem já é amigo não desfaz nada (idempotente sem campo friends)', async () => {
  state.friends = {}; state.friendRequests = {};
  state.friends[anaKey] = [biaKey]; state.friends[biaKey] = [anaKey];
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'pedido repetido (sem campo)');
  assert.equal(tem(anaKey, biaKey), true, 'ana continua com bia');
  assert.equal(tem(biaKey, anaKey), true, 'bia continua com ana');
  assert.deepEqual(pedidos(anaKey), [], 'não criou pedido para quem já é amigo');
  assert.deepEqual(pedidos(biaKey), [], 'não criou pedido do outro lado');
  assert.equal((await api({ action: 'friend', authorKey: biaKey, friends: true }, ana.cookie)).status, 200, 'pedido repetido (friends: true)');
  assert.equal(tem(anaKey, biaKey), true, 'ana continua com bia com friends: true');
  assert.equal(tem(biaKey, anaKey), true, 'bia continua com ana com friends: true');
});

test('pedido repetido com pedido já pendente não duplica nem cancela', async () => {
  state.friends = {}; state.friendRequests = {};
  await api({ action: 'friend', authorKey: biaKey }, ana.cookie);
  await api({ action: 'friend', authorKey: biaKey }, ana.cookie);
  assert.deepEqual(pedidos(biaKey), [anaKey], 'um pedido só');
  assert.equal((await api({ action: 'friend', authorKey: biaKey }, ana.cookie)).status, 200, 'terceiro pedido');
  assert.deepEqual(pedidos(biaKey), [anaKey], 'continua um pedido só (não cancela nem duplica)');
});

test('friends: false desfaz a amizade dos dois lados (pill «Amigos ✓») e repetir é no-op', async () => {
  state.friends = {}; state.friendRequests = {};
  state.friends[anaKey] = [biaKey]; state.friends[biaKey] = [anaKey];
  assert.equal((await api({ action: 'friend', authorKey: biaKey, friends: false }, ana.cookie)).status, 200, 'desfazer');
  assert.equal(tem(anaKey, biaKey), false, 'saiu da ana');
  assert.equal(tem(biaKey, anaKey), false, 'saiu da bia');
  assert.equal((await api({ action: 'friend', authorKey: biaKey, friends: false }, ana.cookie)).status, 200, 'desfazer outra vez');
  assert.equal(tem(anaKey, biaKey), false, 'continua sem amizade');
  assert.equal(tem(biaKey, anaKey), false, 'continua sem amizade do outro lado');
});

test('friends: false cancela o pedido enviado e não cria amizade', async () => {
  state.friends = {}; state.friendRequests = {};
  await api({ action: 'friend', authorKey: caioKey }, ana.cookie);
  assert.deepEqual(pedidos(caioKey), [anaKey], 'pedido pendente');
  assert.equal((await api({ action: 'friend', authorKey: anaKey, friends: false }, caio.cookie)).status, 200, 'cancelar');
  assert.deepEqual(pedidos(caioKey), [], 'o pedido saiu');
  assert.equal(tem(anaKey, caioKey), false, 'ninguém ficou amigo');
  assert.equal(tem(caioKey, anaKey), false, 'ninguém ficou amigo do outro lado');
});

test('friends: false também limpa o pedido pendente do par que se desfaz', async () => {
  state.friends = {}; state.friendRequests = {};
  state.friends[anaKey] = [biaKey]; state.friends[biaKey] = [anaKey];
  state.friendRequests[anaKey] = [biaKey];
  assert.equal((await api({ action: 'friend', authorKey: biaKey, friends: false }, ana.cookie)).status, 200, 'desfazer');
  assert.equal(tem(anaKey, biaKey), false, 'amizade desfeita');
  assert.deepEqual(pedidos(anaKey), [], 'o pedido pendente também saiu');
});
