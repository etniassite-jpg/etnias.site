// UTAC 038.1b: tetos de listas em memória. Eram slice(-N) espalhados por 10 sítios: apagavam em silêncio
// e a produção já estava no teto (adminLog 2.000 em 7 módulos, follows 2.000 por pessoa, conexaoLikes 20.000).
// Mesmo padrão do UTAC 037 (followEvents): teto explícito, aviso a 80% (uma vez por processo) e cada descarte no log.

export const ADMIN_LOG_MAX = 50000;
export const FOLLOWS_MAX = 10000;
export const CONEXAO_LIKES_MAX = 100000;
export const FRIENDS_MAX = 200;
export const FRIEND_REQUESTS_MAX = 200;

const avisados = new Set();
export const _resetCapWarns = () => { avisados.clear(); };

// Corta a lista NO LUGAR (splice) — o sqlite-store grava a diferença em vez de comparar a lista inteira.
// Devolve a própria lista, para quem precisa de atribuir (state.follows[id] = capList([...])).
// utac = origem do teto, só para o log dizer a verdade (achado do validador do 039.2).
export function capList(list, max, { name, log = console.warn, utac = '038.1b' } = {}) {
  if (!Array.isArray(list)) return list;
  const over = list.length - max;
  if (over > 0) {
    list.splice(0, over);
    log(`[${name}] teto de ${max} atingido: ${over} registro(s) mais antigo(s) descartado(s) (UTAC ${utac}).`);
  } else if (!avisados.has(name) && list.length >= max * 0.8) {
    avisados.add(name);
    log(`[${name}] ${list.length} de ${max} (80%): o teto está próximo (UTAC ${utac}).`);
  }
  return list;
}

// adminLog é do log de moderação: 7 módulos escrevem nele. Um só teto, um só aviso.
export function capAdminLog(state, log = console.warn) {
  state.adminLog ||= [];
  return capList(state.adminLog, ADMIN_LOG_MAX, { name: 'adminLog', log });
}

// UTAC 039.2: friends tinha teto 200 com slice(-200) de um lado só — a amizade mais antiga saía da
// lista de quem aceitava e continuava na lista da outra pessoa. Aqui o teto é dos dois lados: quem
// sai de uma lista sai também da outra, e cada corte (e o aviso a 80%) vai para o log.
// keys = as contas envolvidas na amizade nova (ex.: [myKey, key]).
export function capFriends(state, keys, { log = console.warn } = {}) {
  state.friends ||= {};
  for (const dono of keys) {
    const lista = state.friends[dono];
    if (!Array.isArray(lista)) continue;
    const over = lista.length - FRIENDS_MAX;
    if (over > 0) {
      const cortadas = lista.splice(0, over);
      log(`[friends] teto de ${FRIENDS_MAX} atingido: ${over} amizade(s) mais antiga(s) descartada(s) (UTAC 039.2).`);
      for (const cortada of cortadas) {
        const lado = state.friends[cortada];
        if (Array.isArray(lado) && lado.includes(dono)) {
          state.friends[cortada] = lado.filter(k => k !== dono);
          log(`[friends] corte simétrico: a amizade cortada saiu também da lista da outra pessoa (UTAC 039.2).`);
        }
      }
    } else if (!avisados.has('friends') && lista.length >= FRIENDS_MAX * 0.8) {
      avisados.add('friends');
      log(`[friends] ${lista.length} de ${FRIENDS_MAX} (80%): o teto está próximo (UTAC 039.2).`);
    }
  }
  return state.friends;
}
