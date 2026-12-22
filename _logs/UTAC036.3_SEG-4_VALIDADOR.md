# UTAC 036.3 — SEG-4: validador adversarial — 2026-12-21

## Quem validou

Agente **separado**, contexto próprio, instruído a **refutar** (prompt em
`_logs/UTAC036.3_validador_prompt.md`, saída crua em `_logs/UTAC036.3_validador_saida.txt`).
Claude Code CLI (`claude -p --model opus`), numa ronda, read-only: não alterou nenhum ficheiro do
repo (`git status` só com os logs deste UTAC) e as sondas dele escreveram apenas em temporários do
Windows. Correu ~9 min, já em cima do merge (`5cff5df9`) e com o deploy de `169d5f94` feito a meio.

## Veredito: **APROVADO COM RESSALVAS**

Achou 8 ressalvas, nenhuma bloqueia o resultado; **três são correções aos meus documentos** (C3/C4/C8
"refutados em parte") e foram aplicadas nos SEG-1..SEG-3.

| # | gravidade | achado | destino |
|---|---|---|---|
| 1 | correção | `cross-spawn` **é carregado no arranque**: `store.mjs:3` → blob → `@vercel/oidc` → `token-util.js` → `cli-exec` → `execa` → `cross-spawn`. A frase do SEG-1 ("que o cliente HTTP do blob não usa") vale para a execução, não para o carregamento. O 7.1.1 carrega bem e o `execa` executou um comando com ele | **corrigido** no SEG-1 §2 e SEG-2 §3 |
| 2 | correção | o override do `zod` **limpa o audit mas não remove o código vulnerável**: `@vercel/cli-config/dist/index.js` traz o zod 4.1.11 **embutido** (`version={4,1,11}`) e não faz `require('zod')`; o `zod@4.6.7` nunca é carregado. "0 vulnerabilidades" não prova a remoção | **corrigido** no SEG-1 §2 e SEG-2 §1/§3; **pendência** no SEG-5 §5 (o fix real é `@vercel/blob@3.x`) |
| 3 | correção | o SEG-2 dizia que `@vercel/blob@3.0.1` "não fecha o problema": falso — o 3.0.1 pede `@vercel/oidc@^6.0.4`, fora das faixas vulneráveis (oidc 3.6.0–4.0.5, cli-config ≤0.3.5) e é a correção que o npm propõe. Evitar o major continua válido como decisão, mas por outra razão | **corrigido** no SEG-2 §1 |
| 4 | correção | SEG-3 §2: o `video-pipeline` passou 4/4 numa corrida do validador (é intermitente); e a prova 2 omitia que o teste importa `helpers-server.mjs`, que arranca o servidor da app (carrega `store.mjs`/blob) | **corrigido** no SEG-3 §2 |
| 5 | menor | `UTAC036.3_aplicar-ruleset.sh`: o PUT enviava um JSON fixo sem comparar com o estado atual (podia sobrepor uma alteração de outra pessoa) e a linha do GET truncava `antes.json` antes de o GET terminar | **corrigido**: o script passou a escrever o `antes` de forma atómica e a **abortar** se o estado atual (com `audit` acrescentado) não for igual ao JSON; testado com 3 cenários (igual → segue; 2 aprovações → para; check `e2e` extra → para) |
| 6 | nota | SEG-3 §3 citava o run do commit anterior (`12aaacc8`) | **corrigido**: tabela com os 3 runs (`12aaacc8`, `5cff5df9`, `169d5f94`) e os números do `unit` em CI (`491/476/0/7/8`) |
| 7 | nota | o comentário acima do job `audit` em `.github/workflows/testes.yml` diz que ele está "FORA dos checks obrigatórios" — fica falso quando o ruleset for aplicado | **pendência** no SEG-5 §5 (mudar o comentário no PR do ruleset; não mexi em código neste PR) |
| 8 | nota | contexto do pedido desatualizado: produção já estava em `169d5f94` (deploy 50942077052 `success`) | registado no SEG-5 |

## O que o validador tentou e não conseguiu refutar

- **C1** (`npm audit --omit=dev --audit-level=high` → 0, exit 0; `npm ls` 7.1.1 e 4.6.7): não refutado.
- **C2** (só dois nós do lock mudaram; blob/oidc/cli-config/cli-exec/execa/undici intactos): não refutado
  (comparação nó a nó, 50 entradas nos dois lados).
- **C4** (o blob continua a funcionar): `import` do `store.mjs` OK e `put`/`del`/`list` contra um servidor
  HTTP local falso → `put ok`, `del ok`, `list ok`. Não testou `get` real, upload multipart nem OIDC real.
- **C5** (sem regressão): runs 50941743835 e 50942077062 com `fail 0`; dos 8 ficheiros locais que falham,
  `security` passou 9/9, quatro com `EPERM` e dois com `%20`.
- **C6** (JSON do ruleset = atual + `audit`): `isDeepStrictEqual` sem o `audit` → igual; único acréscimo
  `{"context":"audit","integration_id":15368}`; restantes regras, `conditions` e `bypass_actors` iguais.
- **C7** (script só faz GET+PUT e recusa outra conta): não refutado; `bash -n` OK; um só PUT, nenhum DELETE.

## O que o validador não verificou

- O PUT do ruleset (às 01:17 UTC ainda não estava aplicado: `lint, build, unit, gate-baseline`).
- Os `bypass_actors` contra o ficheiro do 042.2.2 (o GET como RamonBaretec não os mostra).
- A suíte local completa (não a repetiu: 471/454/8 não reconfirmado).
- `get`/upload multipart/OIDC reais do blob.

## Ações tomadas depois da ronda

- Logs SEG-1, SEG-2 e SEG-3 corrigidos nos pontos 1–4 e 6 (as frases falsas ficam assinaladas como
  corrigidas, não apagadas).
- Script do ruleset endurecido (ponto 5) e retestado.
- Pendências 2 e 7 passadas ao SEG-5 §5; o resto é anterior a este UTAC.
