(() => {
'use strict';

// Uploader fragmentado (Multipart/Chunked) com retomada automática, progresso em tempo real,
// cancelamento e acompanhamento de compressão/otimização de vídeo (até 2 GB / 4K / 8K -> 1080p).

const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024;
const MAX_CHUNK_RETRIES = 6;

function makeFingerprint(file) {
  const safeName = String(file.name || 'video').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return `${safeName}_${file.size}_${file.lastModified || 0}`.slice(0, 120);
}

function fmtSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  return (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB';
}

function waitOnline(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Envio cancelado.', 'AbortError'));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      window.removeEventListener('online', finish);
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    const onAbort = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      window.removeEventListener('online', finish);
      reject(new DOMException('Envio cancelado.', 'AbortError'));
    };
    const t = setTimeout(finish, ms);
    window.addEventListener('online', finish, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function putChunkXhr(url, blob, { onBytes, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Envio cancelado.', 'AbortError'));
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.withCredentials = true;
    xhr.timeout = 120_000;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    const onAbort = () => { try { xhr.abort(); } catch {} reject(new DOMException('Envio cancelado.', 'AbortError')); };
    signal?.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => signal?.removeEventListener('abort', onAbort);

    xhr.upload.onprogress = e => {
      if (e.lengthComputable) onBytes?.(e.loaded);
    };
    xhr.onerror = () => { cleanup(); reject(Object.assign(new Error('Conexão interrompida durante o envio.'), { retryable: true })); };
    xhr.ontimeout = () => { cleanup(); reject(Object.assign(new Error('Tempo esgotado ao enviar parte do vídeo.'), { retryable: true })); };
    xhr.onload = () => {
      cleanup();
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      const err = new Error(data.error || `Falha no envio (HTTP ${xhr.status}).`);
      err.status = xhr.status;
      err.retryable = xhr.status === 429 || xhr.status >= 500;
      reject(err);
    };
    xhr.send(blob);
  });
}

async function jsonFetch(url, { method = 'GET', body = null, signal = null } = {}) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Não foi possível concluir o envio.');
    err.status = res.status;
    err.retryable = res.status === 429 || res.status >= 500;
    throw err;
  }
  return data;
}

async function uploadFile(file, {
  kind = 'video',
  context = 'momentos',
  chunkSize = DEFAULT_CHUNK_SIZE,
  waitForReady = true,
  signal = null,
  onProgress = null
} = {}) {
  if (!file) throw new Error('Selecione um arquivo válido.');
  const fingerprint = makeFingerprint(file);

  onProgress?.({ phase: 'init', percent: 0, label: 'Preparando envio…' });
  const session = await jsonFetch('/api/uploads/init', {
    method: 'POST',
    signal,
    body: {
      name: file.name,
      type: file.type || '',
      size: file.size,
      kind,
      context,
      chunkSize,
      fingerprint
    }
  });

  const uploadId = session.uploadId;
  const partSize = session.chunkSize || chunkSize;
  const totalChunks = session.totalChunks;
  let uploadedSet = new Set(session.uploadedChunks || []);

  const cancelRemote = async () => {
    try { await fetch(`/api/uploads/${uploadId}`, { method: 'DELETE', credentials: 'same-origin' }); } catch {}
  };

  if (signal) {
    signal.addEventListener('abort', () => { cancelRemote(); }, { once: true });
  }

  const uploadedBytesBase = () => {
    let total = 0;
    for (const idx of uploadedSet) {
      total += idx === totalChunks - 1 ? (file.size - idx * partSize) : partSize;
    }
    return total;
  };

  if (session.resumed && uploadedSet.size > 0) {
    const pct = Math.min(99, Math.round((uploadedBytesBase() / file.size) * 100));
    onProgress?.({
      phase: 'uploading',
      percent: pct,
      resumed: true,
      uploadId,
      label: `Retomando envio… ${pct}% (${fmtSize(uploadedBytesBase())} / ${fmtSize(file.size)})`
    });
  }

  for (let i = 0; i < totalChunks; i++) {
    if (uploadedSet.has(i)) continue;
    if (signal?.aborted) throw new DOMException('Envio cancelado.', 'AbortError');

    const start = i * partSize;
    const end = Math.min(file.size, start + partSize);
    const blob = file.slice(start, end);
    let sent = false;

    for (let attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
      try {
        const baseBytes = uploadedBytesBase();
        await putChunkXhr(`/api/uploads/${uploadId}/chunk?index=${i}`, blob, {
          signal,
          onBytes: loaded => {
            const current = Math.min(file.size, baseBytes + loaded);
            const pct = Math.min(99, Math.round((current / file.size) * 100));
            onProgress?.({
              phase: 'uploading',
              percent: pct,
              uploadId,
              label: `Enviando… ${pct}% (${fmtSize(current)} / ${fmtSize(file.size)})`
            });
          }
        });
        uploadedSet.add(i);
        sent = true;
        break;
      } catch (err) {
        if (err.name === 'AbortError' || signal?.aborted) throw err;
        if (!err.retryable || attempt === MAX_CHUNK_RETRIES) throw err;
        const pct = Math.round((uploadedBytesBase() / file.size) * 100);
        onProgress?.({
          phase: 'reconnecting',
          percent: pct,
          uploadId,
          label: navigator.onLine === false
            ? `Conexão perdida (${pct}%). Aguardando internet para retomar…`
            : `Instabilidade na rede (${pct}%). Retomando envio (${attempt}/${MAX_CHUNK_RETRIES})…`
        });
        await waitOnline(Math.min(12_000, 1500 * attempt), signal);
        // Reconcilia partes já gravadas no servidor antes de reenviar.
        try {
          const st = await jsonFetch(`/api/uploads/${uploadId}/status`, { signal });
          if (Array.isArray(st.uploadedChunks)) uploadedSet = new Set(st.uploadedChunks);
          if (uploadedSet.has(i)) { sent = true; break; }
        } catch {}
      }
    }
    if (!sent) throw new Error('Não foi possível retomar o envio após várias tentativas. Tente novamente para continuar de onde parou.');
  }

  onProgress?.({ phase: 'validating', percent: 100, uploadId, label: 'Validando arquivo no servidor…' });
  const completed = await jsonFetch(`/api/uploads/${uploadId}/complete`, { method: 'POST', signal });

  if (kind !== 'video' || !waitForReady || completed.status === 'ready') {
    onProgress?.({ phase: 'ready', percent: 100, uploadId, mediaId: completed.mediaId, label: 'Arquivo pronto!' });
    return completed;
  }

  // Acompanha compressão/otimização assíncrona no worker separado.
  const mediaId = completed.mediaId;
  onProgress?.({ phase: 'processing', percent: 2, uploadId, mediaId, label: 'Otimizando e comprimindo vídeo…' });

  while (true) {
    if (signal?.aborted) throw new DOMException('Envio cancelado.', 'AbortError');
    await waitOnline(1200, signal);
    let st;
    try {
      st = await jsonFetch(`/api/uploads/${mediaId}/status`, { signal });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      continue;
    }
    const pct = Math.max(0, Math.min(100, Number(st.processingProgress || 0)));
    if (st.status === 'ready') {
      const saved = st.result?.reductionPct > 0 ? ` (${st.result.tier} · -${st.result.reductionPct}%)` : '';
      onProgress?.({ phase: 'ready', percent: 100, uploadId, mediaId, result: st.result, label: `Vídeo otimizado e pronto${saved}!` });
      return { ...completed, status: 'ready', result: st.result };
    }
    if (st.status === 'failed') {
      throw new Error(st.error || 'Não foi possível processar este vídeo. Tente outro arquivo.');
    }
    onProgress?.({
      phase: 'processing',
      percent: pct,
      uploadId,
      mediaId,
      label: st.status === 'queued'
        ? 'Vídeo na fila de otimização…'
        : `Otimizando e comprimindo vídeo… ${pct}%`
    });
  }
}

window.OpyUploader = {
  uploadFile,
  fmtSize,
  cancel: async uploadId => {
    if (!uploadId) return;
    try { await fetch(`/api/uploads/${uploadId}`, { method: 'DELETE', credentials: 'same-origin' }); } catch {}
  }
};
})();
