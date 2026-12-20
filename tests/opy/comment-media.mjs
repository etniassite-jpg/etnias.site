import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initialState } from '../../preview/server/store.mjs';

// Exercise the real handler without any remote storage or recovered database.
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
const get = async (query, cookie) => { const response = { statusCode: 200, setHeader() {}, end(v) { this.output = v; } }; await handler({ method: 'GET', url: '/api/community?' + query, headers: { cookie, host } }, response); return JSON.parse(response.output); };
const profile = name => ({ acceptTerms: true, action: 'register', username: name, name, password: 'Test-only-2026', googleKey: name + '@example.com', phone: '11912345678' });
const ana = await api(profile('ana.tupi')), bia = await api(profile('bia_guarani')), caio = await api(profile('caio'));

// MEGA-UTAC3 A: comentário com foto (campo media), miniatura servida só a quem vê a publicação.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pub = await api({ action: 'publish', text: 'publicação aberta', audience: 'public' }, ana.cookie);
assert.equal(pub.status, 200);
const post = pub.data.posts.find(p => p.text === 'publicação aberta');
// 1) foto sem texto é aceita e volta como miniatura com URL própria
const r1 = await api({ action: 'comment', postId: post.id, text: '', media: [{ data: PNG, name: 'foto.png' }] }, bia.cookie);
assert.equal(r1.status, 200, JSON.stringify(r1.data));
const c1 = r1.data.posts.find(p => p.id === post.id).comments.at(-1);
assert.equal(c1.text, '');
assert.equal(c1.media.length, 1);
assert.match(c1.media[0].url, /^\/api\/media\?id=[a-f0-9-]{36}$/);
const mediaId = c1.media[0].id;
// 2) quem vê a publicação baixa a foto; anônimo também (publicação pública)
const fetchMedia = async cookie => { const response = { statusCode: 200, headers: {}, setHeader(n, v) { this.headers[n.toLowerCase()] = v; }, end(v) { this.output = v; }, write() { return true; }, on() {}, once() {}, emit() {} }; try { await handler({ method: 'GET', url: '/api/media?id=' + mediaId, headers: { cookie, host } }, response); } catch (e) { return { status: 'erro:' + e.message }; } return { status: response.statusCode }; };
assert.notEqual((await fetchMedia(caio.cookie)).status, 404, 'quem vê a publicação vê a foto do comentário');
// 3) publicação "Somente eu": foto de comentário fica privada
const priv = await api({ action: 'publish', text: 'só minha', audience: 'private' }, ana.cookie);
const pp = priv.data.posts.find(p => p.text === 'só minha');
const r2 = await api({ action: 'comment', postId: pp.id, text: 'nota', media: [{ data: PNG, name: 'p.png' }] }, ana.cookie);
assert.equal(r2.status, 200, JSON.stringify(r2.data));
const privId = r2.data.posts.find(p => p.id === pp.id).comments.at(-1).media[0].id;
const fetchAs = async (id, cookie) => { const response = { statusCode: 200, headers: {}, setHeader(n, v) { this.headers[n.toLowerCase()] = v; }, end(v) { this.output = v; }, write() { return true; }, on() {}, once() {}, emit() {} }; try { await handler({ method: 'GET', url: '/api/media?id=' + id, headers: { cookie, host } }, response); } catch {} return response.statusCode; };
assert.equal(await fetchAs(privId, bia.cookie), 404, 'foto de comentário em publicação privada não vaza');
// 4) validação: não-imagem, mais de 4 e formato inválido são recusados sem gravar nada
const before = media.size;
const r3 = await api({ action: 'comment', postId: post.id, text: 'x', media: [{ data: 'data:text/plain;base64,b2k=', name: 'a.txt' }] }, bia.cookie);
assert.equal(r3.status, 400);
const r4 = await api({ action: 'comment', postId: post.id, text: 'x', media: Array(5).fill({ data: PNG, name: 'f.png' }) }, bia.cookie);
assert.equal(r4.status, 400);
const r5 = await api({ action: 'comment', postId: post.id, text: 'x', media: 'nao-array' }, bia.cookie);
assert.equal(r5.status, 400);
assert.equal(media.size, before, 'recusa não deixa arquivo órfão');
// 5) comentário sem foto continua igual (sem campo media gravado)
const r6 = await api({ action: 'comment', postId: post.id, text: 'só texto' }, bia.cookie);
assert.equal(r6.status, 200);
assert.deepEqual(r6.data.posts.find(p => p.id === post.id).comments.at(-1).media, []);
assert.ok(!state.posts.find(p => p.id === post.id).comments.at(-1).media, 'nada novo no JSON de um comentário só de texto');
// 6) MEGA-UTAC3 (SEG4 ⚠️1) + UX-FIX Ronda 2 (2026-11-30): apagar o comentário apaga a foto DELE; as respostas de
//    terceiros SOBREVIVEM (promovidas ao nível do post), logo a foto delas também — senão o texto ficava sem imagem.
//    A garantia que se mantém é a que o MEGA-UTAC3 queria: nenhuma foto órfã no disco. Apagar a PUBLICAÇÃO continua a
//    levar tudo (comentários e respostas), e aí sim as fotos todas saem.
const r7 = await api({ action: 'comment', postId: post.id, text: 'apagar', media: [{ data: PNG, name: 'x.png' }] }, bia.cookie);
const c7 = r7.data.posts.find(p => p.id === post.id).comments.at(-1);
const r7b = await api({ action: 'comment', postId: post.id, text: 'resposta', replyTo: c7.id, media: [{ data: PNG, name: 'y.png' }] }, caio.cookie);
const reply7 = r7b.data.posts.find(p => p.id === post.id).comments.at(-1);
assert.ok(media.has(c7.media[0].id) && media.has(reply7.media[0].id));
assert.equal((await api({ action: 'comment_delete', postId: post.id, commentId: c7.id }, bia.cookie)).status, 200);
assert.ok(!media.has(c7.media[0].id), 'foto do comentário apagado sai do store');
assert.ok(media.has(reply7.media[0].id), 'a resposta de terceiro sobreviveu, logo a foto dela não pode ser recolhida');
const aposDelete = state.posts.find(p => p.id === post.id).comments.find(c => c.text === 'resposta');
assert.ok(aposDelete, 'a resposta de terceiro foi apagada junto com o comentário');
assert.ok(!aposDelete.parentId, 'a resposta ficou órfã');
assert.ok(media.has(mediaId), 'foto de outro comentário continua');
assert.equal((await api({ action: 'delete', postId: post.id }, ana.cookie)).status, 200);
assert.ok(!media.has(mediaId), 'apagar a publicação apaga as fotos dos comentários');
assert.ok(!media.has(reply7.media[0].id), 'apagar a publicação apaga também a foto da resposta');
console.log('comment-media: ok');
