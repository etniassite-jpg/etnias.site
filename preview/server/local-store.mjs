import { mkdir, readFile, open, rename, unlink, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { purgeImageVariants } from './image-variants.mjs';

export function createLocalStore(directory, initialState) {
  let pending = Promise.resolve();
  const statePath = join(directory, 'community.json');
  // Estado em memória: um único processo serve tudo, então ler o arquivo a cada requisição só custaria
  // o parse de vários MB. O arquivo é a persistência; uma falha no update invalida o cache para reler do disco.
  let cache = null;
  let stateVersion = 1;
  let dirty = false;
  let flushTimer = null;
  let flushing = Promise.resolve();

  const flushDelayMs = () => Math.max(0, Number(process.env.OPY_STORE_FLUSH_MS || 0));

  async function readState() {
    if (cache) return { data: cache, etag: null, version: stateVersion };
    try { cache = JSON.parse(await readFile(statePath, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') cache = initialState(); else throw error; }
    // Indicador de digitação é volátil (fica em memória em chat.mjs) e não precisa inflar community.json.
    if (cache && typeof cache === 'object' && 'chatTyping' in cache) delete cache.chatTyping;
    stateVersion++;
    return { data: cache, etag: null, version: stateVersion };
  }
  async function atomicWrite(path, value) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = path + '.' + randomUUID() + '.tmp';
    // fsync antes do rename: uma queda de energia não deixa o arquivo de estado vazio.
    try { const fh = await open(temporary, 'w', 0o600); try { await fh.writeFile(value); await fh.sync(); } finally { await fh.close(); } await rename(temporary, path); }
    finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }
  async function persistSnapshot() {
    if (!dirty || !cache) return;
    if ('chatTyping' in cache) delete cache.chatTyping;
    dirty = false;
    const payload = JSON.stringify(cache);
    try {
      await atomicWrite(statePath, payload);
    } catch (error) {
      dirty = true;
      cache = null;
      stateVersion++;
      throw error;
    }
  }
  function flush() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    const run = flushing.then(() => persistSnapshot());
    flushing = run.catch(() => {});
    return run;
  }
  function scheduleFlush() {
    const delay = flushDelayMs();
    if (delay <= 0) return flush();
    if (!flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flush().catch(err => console.error('ERRO persistência coalescida:', err.message));
      }, delay);
      flushTimer.unref?.();
    }
    return Promise.resolve();
  }
  function transact(update, opts = {}) {
    // shortcut: um processo local serializa as escritas; usar banco para múltiplos servidores.
    const operation = pending.then(async () => {
      const { data } = await readState();
      const prevAccountsLen = Array.isArray(data.accounts) ? data.accounts.length : 0;
      let result;
      try {
        result = update(data);
        stateVersion++;
        dirty = true;
        const accountsChanged = Array.isArray(data.accounts) && data.accounts.length !== prevAccountsLen;
        if (opts?.immediate || accountsChanged || flushDelayMs() <= 0) {
          await flush();
        } else {
          scheduleFlush();
        }
      }
      catch (error) {
        // Erros esperados de validação/permissão (4xx via fail()) não corrompem escritas anteriores pendentes.
        if (!error?.status) {
          if (!dirty) cache = null;
          stateVersion++;
        }
        throw error;
      }
      return { data, result };
    });
    pending = operation.catch(() => {});
    return operation;
  }
  const getStateVersion = () => stateVersion;
  function mediaPath(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Identificador de anexo inválido.');
    return join(directory, 'media-' + id + '.json');
  }
  // Anexos novos ficam em binário (arquivo .bin + tipo no .type): sem os 33% extras do base64 e sem decodificar JSON a cada leitura.
  // Os antigos (media-<id>.json com base64) continuam sendo lidos; scripts/opy-media-binarize.mjs converte quando quiser.
  const binPath = id => mediaPath(id).replace(/\.json$/, '.bin');
  const typePath = id => mediaPath(id).replace(/\.json$/, '.type');
  async function saveMedia(id, bytes, type) {
    await atomicWrite(binPath(id), bytes); await atomicWrite(typePath(id), type);
    await unlink(mediaPath(id)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    forget(id);
  }
  // Cada anexo fica em disco como JSON com base64: ler e decodificar um vídeo de 40 MB a cada pedido de trecho (Range) seria lento.
  // Os últimos anexos lidos ficam decodificados em memória (até ~96 MB no total) e os pedidos seguintes saem daí.
  const recent = new Map(); let recentBytes = 0;
  const RECENT_LIMIT = 96 * 1024 * 1024;
  function remember(id, value) {
    if (value.buffer.length > RECENT_LIMIT / 2) return;
    recent.set(id, value); recentBytes += value.buffer.length;
    while (recentBytes > RECENT_LIMIT) { const [oldest, old] = recent.entries().next().value; recent.delete(oldest); recentBytes -= old.buffer.length; }
  }
  async function readMedia(id) {
    const hit = recent.get(id);
    if (hit) { recent.delete(id); recent.set(id, hit); return { statusCode: 200, blob: { contentType: hit.type }, buffer: hit.buffer, stream: new Blob([hit.buffer]).stream() }; }
    try {
      let buffer, type;
      try { [buffer, type] = [await readFile(binPath(id)), (await readFile(typePath(id), 'utf8')).trim()]; }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        const value = JSON.parse(await readFile(mediaPath(id), 'utf8'));
        buffer = Buffer.from(value.bytes, 'base64'); type = value.type;
      }
      remember(id, { type, buffer });
      return { statusCode: 200, blob: { contentType: type }, buffer, stream: new Blob([buffer]).stream() };
    } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  function forget(id) { const hit = recent.get(id); if (hit) { recent.delete(id); recentBytes -= hit.buffer.length; } }
  async function mediaFile(id) {
    try {
      const file = binPath(id);
      const [info, type] = await Promise.all([stat(file), readFile(typePath(id), 'utf8')]);
      if (!info.isFile()) return null;
      return { file, info, type: type.trim() };
    } catch { return null; }
  }
  async function deleteMedia(id) {
    forget(id);
    for (const path of [mediaPath(id), binPath(id), typePath(id)]) await unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await purgeImageVariants(directory, id);
  }
  return { readState, transact, flush, getStateVersion, saveMedia, readMedia, mediaFile, deleteMedia, directory };
}
