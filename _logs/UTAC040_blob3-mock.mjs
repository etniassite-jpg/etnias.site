// UTAC 040 — verificação funcional de store.mjs contra @vercel/blob (put/get/del) com
// MockAgent do undici (sem rede, sem token real). Uso: node _blobcheck.mjs  (cwd = preview/)
import { MockAgent, setGlobalDispatcher } from 'undici';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_storeutac040_fake-secret';
delete process.env.OPY_LOCAL_DATA_DIR;
delete process.env.VERCEL;

const STORE = 'storeutac040';
const HOST = `https://${STORE}.private.blob.vercel-storage.com`;
const API = 'https://vercel.com';

const agent = new MockAgent();
agent.disableNetConnect();
setGlobalDispatcher(agent);

const blobs = new Map();
const calls = [];
let etagSeq = 0;

const api = agent.get(API);
api.intercept({ method: 'PUT', path: p => p.startsWith('/api/blob/?pathname=') }).reply(opts => {
  const pathname = new URL('https://x' + opts.path).searchParams.get('pathname');
  const body = typeof opts.body === 'string' ? opts.body : (opts.body instanceof Uint8Array ? Buffer.from(opts.body).toString('utf8') : '<stream>');
  const etag = `e${++etagSeq}`;
  blobs.set(pathname, { body, etag, contentType: opts.headers['x-content-type'] || 'application/octet-stream' });
  calls.push({ op: 'PUT', pathname, ifMatch: opts.headers['x-if-match'] || null, allowOverwrite: opts.headers['x-allow-overwrite'] || null, addRandomSuffix: opts.headers['x-add-random-suffix'] || null, cacheControl: opts.headers['x-cache-control-max-age'] || null, bytes: body.length });
  const url = `${HOST}/${pathname}`;
  return { statusCode: 200, data: JSON.stringify({ url, downloadUrl: url + '?download=1', pathname, contentType: 'application/json', contentDisposition: 'inline', etag }) };
}).persist();
api.intercept({ method: 'POST', path: '/api/blob/delete' }).reply(opts => {
  const urls = JSON.parse(opts.body || '{}').urls || [];
  const pathnames = urls.map(u => String(u).replace(HOST + '/', '').replace('https://blob.vercel-storage.com/', ''));
  calls.push({ op: 'DELETE', pathnames });
  for (const p of pathnames) blobs.delete(p);
  return { statusCode: 200, data: '{}' };
}).persist();

const pool = agent.get(HOST);
pool.intercept({ method: 'GET', path: p => p.startsWith('/opy-v2/') }).reply(opts => {
  const pathname = opts.path.split('?')[0].slice(1);
  const b = blobs.get(pathname);
  calls.push({ op: 'GET', pathname, query: opts.path.includes('?') ? opts.path.split('?')[1] : '', found: !!b });
  if (!b) return { statusCode: 404, data: 'not found' };
  return { statusCode: 200, data: b.body, responseOptions: { headers: { 'content-type': b.contentType, etag: b.etag, 'cache-control': 'public', 'last-modified': 'Tue, 22 Dec 2026 19:00:00 GMT', 'content-length': String(Buffer.byteLength(b.body)) } } };
}).persist();

let ok = 0, fail = 0;
const check = (nome, cond, extra = '') => { if (cond) { ok++; console.log('PASS ' + nome + (extra ? ' — ' + extra : '')); } else { fail++; console.log('FAIL ' + nome + (extra ? ' — ' + extra : '')); } };

const pkg = JSON.parse(readFileSync(join(process.cwd(), 'node_modules/@vercel/blob/package.json'), 'utf8'));
console.log('@vercel/blob instalado: ' + pkg.version);

const store = await import(pathToFileURL(join(process.cwd(), 'server/store.mjs')).href);

// 1. GET (pathname) inexistente -> 404 -> estado inicial
const s0 = await store.readState();
check('get: 404 devolve estado inicial e etag null', s0.etag === null && s0.data.version === 2, 'etag=' + s0.etag + ' posts=' + s0.data.posts.length);

// 2. PUT sem etag (transact: 1.ª escrita)
let t1;
try { t1 = await store.transact(d => { d.limits = { ...d.limits, marca: 1 }; return { n: 1 }; }); } catch (e) { console.error('TRAN8SACT ERR', e && e.message, e && e.cause && (e.cause.message || e.cause)); process.exit(3); }
const put1 = calls.filter(c => c.op === 'PUT').pop();
check('put: 1.ª escrita sem if-match e com access=private + allowOverwrite=0', put1 && put1.ifMatch === null && put1.allowOverwrite === '0' && put1.addRandomSuffix === '0', JSON.stringify(put1));
check('put: cacheControlMaxAge=60 (x-cache-control-max-age)', put1 && put1.cacheControl === '60', String(put1 && put1.cacheControl));
check('put: transact devolve o resultado do update', t1.result && t1.result.n === 1);

// 3. GET (pathname) existente -> etag do header sem o prefixo W/
const s1 = await store.readState();
check('get: lê o estado escrito e o etag chega limpo (sem W/)', s1.etag === 'e1' && s1.data.limits.marca === 1, 'etag=' + JSON.stringify(s1.etag));

// 4. PUT condicional (if-match) na 2.ª escrita
await store.transact(d => { d.limits.marca = 2; return null; });
const put2 = calls.filter(c => c.op === 'PUT').pop();
check('put: 2.ª escrita leva x-if-match com o etag lido', put2 && put2.ifMatch === 'e1', JSON.stringify(put2));

// 5. mídia: saveMedia (put bytes) / readMedia (get) / deleteMedia (del)
await store.saveMedia('m1', Buffer.from('ola-mundo'), 'image/png');
const putm = calls.filter(c => c.op === 'PUT').pop();
check('put: saveMedia grava opy-v2/media/m1', putm.pathname === 'opy-v2/media/m1' && putm.bytes > 0, JSON.stringify(putm));
const got = await store.readMedia('m1');
const texto = got ? await new Response(got.stream).text() : null;
const getm = calls.filter(c => c.op === 'GET').pop();
check('get: readMedia devolve o conteúdo e pede cache=0 (useCache false)', texto === 'ola-mundo' && /cache=0/.test(getm.query || ''), 'query=' + JSON.stringify(getm.query) + ' texto=' + JSON.stringify(texto));
await store.deleteMedia('m1');
const del = calls.filter(c => c.op === 'DELETE').pop();
check('del: deleteMedia envia o pathname para /delete', del && del.pathnames[0] === 'opy-v2/media/m1', JSON.stringify(del));
const got2 = await store.readMedia('m1');
check('get: depois do del o blob já não existe (404 -> null)', got2 === null);

console.log('\nchamadas: ' + calls.map(c => c.op + ' ' + (c.pathname || c.pathnames)).join(' | '));
console.log('\nRESULTADO @vercel/blob ' + pkg.version + ': ' + ok + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
