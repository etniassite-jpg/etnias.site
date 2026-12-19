// UTAC 038.1b: tetos de listas em memória. Eram slice(-N) espalhados por 10 sítios: apagavam em silêncio
// e a produção já estava no teto (adminLog 2.000 em 7 módulos, follows 2.000 por pessoa, conexaoLikes 20.000).
// Mesmo padrão do UTAC 037 (followEvents): teto explícito, aviso a 80% (uma vez por processo) e cada descarte no log.

export const ADMIN_LOG_MAX = 50000;
export const FOLLOWS_MAX = 10000;
export const CONEXAO_LIKES_MAX = 100000;

const avisados = new Set();
export const _resetCapWarns = () => { avisados.clear(); };

// Corta a lista NO LUGAR (splice) — o sqlite-store grava a diferença em vez de comparar a lista inteira.
// Devolve a própria lista, para quem precisa de atribuir (state.follows[id] = capList([...])).
export function capList(list, max, { name, log = console.warn } = {}) {
  if (!Array.isArray(list)) return list;
  const over = list.length - max;
  if (over > 0) {
    list.splice(0, over);
    log(`[${name}] teto de ${max} atingido: ${over} registro(s) mais antigo(s) descartado(s) (UTAC 038.1b).`);
  } else if (!avisados.has(name) && list.length >= max * 0.8) {
    avisados.add(name);
    log(`[${name}] ${list.length} de ${max} (80%): o teto está próximo (UTAC 038.1b).`);
  }
  return list;
}

// adminLog é do log de moderação: 7 módulos escrevem nele. Um só teto, um só aviso.
export function capAdminLog(state, log = console.warn) {
  state.adminLog ||= [];
  return capList(state.adminLog, ADMIN_LOG_MAX, { name: 'adminLog', log });
}
