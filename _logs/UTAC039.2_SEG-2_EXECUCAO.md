# UTAC 039.2 — SEG-2: correção simétrica — 2026-12-21

## 1. O que mudou (2 ficheiros + 1 teste)

| ficheiro | mudança |
|---|---|
| `preview/server/caps.mjs` | `FRIENDS_MAX = 200`, `FRIEND_REQUESTS_MAX = 200` e `capFriends(state, keys, { log })` |
| `preview/server/community.mjs` | aceitar amizade deixa de usar `.slice(-200)` e passa a chamar `capFriends(state, [myKey, key])`; pedir amizade passa a usar `capList([...outgoing, myKey], FRIEND_REQUESTS_MAX, { name: 'friendRequests' })` |
| `tests/opy/amizade-teto-simetrico.mjs` | testes novos (ver SEG-3) |

## 2. `capFriends` — o que faz

```js
export function capFriends(state, keys, { log = console.warn } = {}) {
  state.friends ||= {};
  for (const dono of keys) {
    const lista = state.friends[dono];
    if (!Array.isArray(lista)) continue;
    const over = lista.length - FRIENDS_MAX;
    if (over > 0) {
      const cortadas = lista.splice(0, over);           // tira as MAIS ANTIGAS, não as mais novas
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
```

- **Simetria:** para cada lado que passa de 200, a amizade que sai é retirada também da lista da outra
  pessoa (e só ela; o resto da lista dela fica).
- **Ordem:** `splice(0, over)` — sai a mais antiga. **Não** se usa `lista.length = teto` (apagaria as mais novas).
- **Log:** uma linha por descarte e uma por corte bilateral; o aviso a 80% sai **uma vez por processo**
  (mesmo `avisados` do `capList`), com o texto `[friends] N de 200 (80%)`.
- **Sem PII:** as linhas de log não levam `id:` de conta nem nomes.

## 3. Handler (`community.mjs`, caso `'friend'`, aceite)

```js
} else if (incoming.includes(key)) {
  state.friendRequests[myKey] = incoming.filter(k => k !== key);
  // UTAC 039.2: teto 200 simétrico — quem sai da lista de um sai também da do outro (logado em caps.mjs).
  if (!myFriends.includes(key)) state.friends[myKey] = [...myFriends, key];
  if (!theirFriends.includes(myKey)) state.friends[key] = [...theirFriends, myKey];
  capFriends(state, [myKey, key]);
  pushNotice = { ... };
```

Pedir amizade (o outro `else`):

```js
state.friendRequests[key] = capList([...outgoing, myKey], FRIEND_REQUESTS_MAX, { name: 'friendRequests' });
```

Era `.slice(-200)`: agora o teto é o mesmo (200), mas o descarte vai para o log. **Desvio declarado:**
o spec pedia `friends`; incluí o corte irmão de `friendRequests` porque é a terceira linha da mesma tabela
do inventário e o critério era «nenhum corte cego sobra». Continua em 200.

## 4. O que NÃO mudou

- `chat.mjs` (038.2), o banco/esquema (039.1) e o Guardião (038): intactos. `git diff --stat` no PR: só os 2 módulos + o teste.
- O teto de `friends` continua **200** (R18-1). Nenhuma migração: as listas já existentes em produção
  continuam como estão e só são cortadas, já de forma simétrica, quando alguém aceitar uma amizade nova.
- `preview/server/caps.mjs` manteve `capList` e o texto dos tetos do 038.1b (os testes `tetos-listas.mjs` passam).
