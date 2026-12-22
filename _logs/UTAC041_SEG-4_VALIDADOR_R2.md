# UTAC 041 — SEG-4: validador adversarial — 2026-12-22

Duas rondas, cada uma por um validador separado de quem escreveu o código, só de leitura no repo.

| ronda | commit | veredicto |
|---|---|---|
| 1 | `ad809815` | **REFUTADO** (10 achados: 1 bloqueante, 3 médios, 5 baixos, 1 observação) |
| 2 | `889fabd0` | **APROVADO COM RESSALVAS** (4 baixas, 5 observações; nada bloqueante, alto ou médio) |

## 1. Achados da ronda 1 e o que foi feito

| # | achado | estado |
|---|---|---|
| 1 bloqueante | a amostra da contagem era reversível (sha256 de um id derivável) e ia para um artifact público | **fechado**: `--amostra 0` no `medir-vps.yml`; fingerprint HMAC com chave aleatória por execução |
| 2 médio | o import deixou de ser idempotente acima de 200 | **fechado**: não acrescenta a quem está no teto, e o corte corre antes de acrescentar |
| 3 médio | aceitar o pedido de quem já é amigo podia cortar essa amizade | **fechado**: só corta quando a amizade muda, e o par aceite vai para o fim das duas listas |
| 4 médio | o teste de «cancelar pedido enviado» testava a recusa | **fechado**: quem cancela é quem pediu |
| 5 baixo | mutantes sobreviventes | **parcial**: ver D-041-3 |
| 6 baixo | `friends:false` não limpava amizade pela metade | **fechado** |
| 7 baixo | aba aberta com o JS antigo: «desfazer» e «cancelar» não fazem nada até recarregar | **aceite, sem alteração**: passa ao recarregar |
| 8 baixo | causa de raiz da Frente C mal descrita | **corrigido na §4** |
| 9 baixo | a contagem não separava casos | **fechado** em `map_entries`; parcial no fallback `kv_root` (D-041-2) |
| 10 obs. | C e D por concluir, `DIVIDA.md` por atualizar | D e `DIVIDA.md` feitos (SEG-5); C adiada |

Os achados 2 e 3 tinham um resto que a primeira correção não cobria. Cada um foi provado com um teste
vermelho antes de ser corrigido: aceitar uma amizade **pela metade** com lista acima de 200 cortava o
próprio par, e um corte podia abrir uma vaga que só a 2.ª execução do import preenchia.

## 2. O que a ronda 2 mediu

- Import: 600 estados aleatórios × 3 execuções, 0 mudanças na 2.ª e na 3.ª. A mesma sonda em `ad809815` falhou em 109.
- Aceite: 1500 estados no handler real, já fundido com a main: 0 pares perdidos, 0 pares duplicados, 0 listas
  acima de 200 depois de um aceite novo. Controlo com o código antigo: 415 pares perdidos.
- `friends:false`: nas 1500 execuções nunca sobrou amizade nem pedido (código antigo: 298).
- Saída do passo do `medir-vps.yml`: só contagens; nenhum id nem fingerprint em 8 bancos sintéticos.
- Mutantes: 20 mortos e 7 vivos, em 27.

## 3. Ressalvas aceites (R18-2: baixas, registar e seguir)

1. Zero falso possível na contagem com `kv_root` inválido ou valores que não são lista → **D-041-2**.
2. 7 mutantes vivos → **D-041-3**.
3. `capFriends` com duplicados na lista cria amizade pela metade (anterior a este UTAC) → **D-041-4**.
4. Logs desatualizados → §4.
5. Observações sem ação: auto-follow no legado entraria 2 vezes (o gerador exclui auto-follows); o import não
   repara um par assimétrico se o lado em falta estiver cheio; contas que o legado não toca não são cortadas;
   `friends: 'false'` em texto vale como pedido (o site envia booleano).

## 4. Correções aos logs anteriores

- **SEG-1 §3**: dizia que o checkout aborta «com o index já escrito». É falso: em `CODIGO/etnias.site` não existe
  `.git/index`, e as 16 776 linhas `D ` vêm dessa falta. O erro «Filename too long» sem `core.longpaths` foi reproduzido
  num clone novo; que tenha sido isso a esvaziar a pasta em 07/12 é a causa **provável**, não provada (o valor da altura
  não ficou registado; hoje está a `true`).
- **SEG-2**: a amostra já não é `sha256(key)`; é HMAC com chave efémera, e o pipeline não emite amostra.
- **SEG-3**: os números são de `ad809815`. A frase de que o teto «não parte a idempotência» era falsa nesse commit, e o teste
  do `outgoing` não o cobria. Em `889fabd0`: `amizade-idempotente` 12/12, `import-legacy-teto` 4/4, `contar-amizades-assimetricas` 5/5.

## 5. Não provado

O pill num navegador; a entrega real do push «Amizade aceita»; o 403 de conta bloqueada em execução (só lido);
`friends:false` contra conta desativada.
