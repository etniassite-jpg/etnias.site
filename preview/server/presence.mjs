// Presença (PRESENÇA-001): online é automático, pela atividade recente (cache local + sincronização opcional via Redis).
// Disponibilidade é escolha da pessoa: '' (livre), 'busy' (ocupado, azul) ou 'dnd' (não incomodar, vermelho).
// Offline não mostra nada: ocupado/não incomodar só aparecem enquanto a pessoa está online.
const ONLINE_MS = 150_000;
const seen = new Map();
let redisBridge = null;
export const AVAILABILITY = ['', 'busy', 'dnd'];
export function setPresenceRedisBridge(bridge) { redisBridge = bridge || null; }
export function touchPresence(accountId, now = Date.now()) {
  if (!accountId) return;
  seen.set(accountId, now);
  if (redisBridge?.touchPresenceRedis) {
    redisBridge.touchPresenceRedis(accountId, now, Math.ceil((ONLINE_MS + 10_000) / 1000)).catch(() => {});
  }
}
export async function syncPresenceFromRedis(accountIds) {
  if (!redisBridge?.readPresenceRedis || !accountIds?.length) return;
  const map = await redisBridge.readPresenceRedis(accountIds).catch(() => null);
  if (!map) return;
  for (const [id, ts] of map.entries()) {
    const prev = seen.get(id) || 0;
    if (ts > prev) seen.set(id, ts);
  }
}
export function presenceOf(account, now = Date.now()) {
  const at = account && seen.get(account.id);
  if (!at || now - at > ONLINE_MS) return '';
  return account.availability === 'busy' || account.availability === 'dnd' ? account.availability : 'online';
}
// Só das pessoas que aparecem na resposta (autores do feed, diretório, conversas).
export function presenceMap(keys, accountsById, now = Date.now()) {
  const out = {};
  for (const key of keys) {
    if (!String(key).startsWith('id:')) continue;
    const p = presenceOf(accountsById.get(key.slice(3)), now);
    if (p) out[key] = p;
  }
  return out;
}
