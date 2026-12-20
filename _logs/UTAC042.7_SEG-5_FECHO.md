# UTAC042.7 — SEG-5: fecho

**Estado: FECHADO.** Falta só a confirmação visual do operador com sessão (ver §3).

## 1. Entrega
- **PR #28:** squash `1b23c9c1`, sem `[skip actions]`, sem `--admin`. Leva 3 commits:
  - `a8272de0`: fix de 1 linha, cabeçalho do bundle e teste;
  - `8f94b7d8`: patch V-1 do validador;
  - `b7df9388`: logs SEG-1..4.
- **CI do PR** em `b7df9388`: lint ✅, build ✅, unit ✅, gate-baseline ✅.
  - O unit corre 336 testes: 321 pass, **0 fail**, 7 skip e 8 todo. Os 3 testes novos são o ok 268–270.
  - O `audit` ❌ já falhava antes (aec83a62, 036.3) e não é obrigatório.
- **Validador:** 1 ronda, **APROVADO COM RESSALVAS** (SEG-4). O V-1 foi corrigido pelo validador e aplicado sem alterações.

## 2. Deploy (R18-2 / R18-2b)
| passo | valor |
|---|---|
| run do deploy.yml | 50598605845 (headSha `1b23c9c1`) |
| job `ci` (lint + gate + build + unit) | success |
| aprovação do environment production (id 31108779405) via API | 07:53:38Z (RamonBaretec, R18-2b) |
| `deploy-production` | success, às 07:54:47Z |
| `/api/health` | `{"ok":true,"commit":"1b23c9c1"}` = SHA do merge ✅ |
| `preview.js` servido (`/assets/preview.js?v=1a6e4ff385`) | 200 · 393 596 B · sha256 `4b5fd89b…` = blob `1b23c9c1:preview/preview.js` · `paintUnread(chatHeaderLink(),` presente 1×, forma antiga 0× |
| `?v=` esperado | `1a6e4ff385` = md5[0:10] do blob LF. O C5 do validador previu o mesmo valor; antes era `284901482a` |
| `/entrar/` de produção, sem sessão, Chrome isolado | `entrar.js?v=6285628f84`, cabeçalho `preview/preview.js=4b5fd89b…`, formulário presente, **0 erros/avisos** na consola |
| duração do P1 em produção | 04:14:42Z → 07:54:47Z (≈ 3h40) |

## 3. Não medido por mim (declarado)
- **Feed com sessão EM PRODUÇÃO** (stories, publicações, sem erro vermelho): não tenho sessão e criar conta seria escrever em produção.
  - Prova indireta: o JS servido é byte a byte igual ao JS corrigido, que local deu 10/10 rotas sem erro, 30 publicações e stories.
  - **Fica para o operador confirmar** no próprio ecrã.
- **O `?v=` que o HTML da app referencia:** só é visível com sessão, porque as rotas da app fazem 307 → /entrar/.
- **Utilizadores com o SW v62 e rede > 4 s ou offline:** recebem o HTML e o JS antigos uma última vez e ficam corrigidos no carregamento seguinte (C5). APK não verificado.

## 4. Achados registados (fora do escopo, R18-5/7) → para UTAC próprio
| id | sev. | achado |
|---|---|---|
| A-5 | **P2 produção** | `marketStatusLabel` não está declarado. O merge `ee90d59b` apagou a função e deixou o uso em `areaDetail` (:2333, `x.member`). O detalhe dos anúncios de membro em /mercado/ deve dar ReferenceError. Não corrido em runtime |
| A-6 | P3 | `commentPhotos` não está declarado (:947, listener `input` do comentário). Só lança com o campo vazio, porque com texto o `&&` faz curto-circuito |
| A-7 | P3 | `readCommentPhoto` está aninhado em `openCommentsSheet` e é usado em `renderPost` (:955). Escolher uma foto no formulário de comentário dá ReferenceError. Não corrido. Pré-existente |
| A-1/A-8 | P3 | o `catch` do `refresh()` mostra qualquer erro de render como «Conexão indisponível» e engole o stack. As sondas «sem erros na consola» ficam cegas |
| A-2 | info | `openInboxPopover` nunca é ligado ao clique na main. Não é regressão |
| A-3 | — | LAB do 042.6 nas rotas com sessão medido com o feed vazio. Ver a lista do 042.6.1 |
| A-4 | P2 processo | o CI não tem *smoke* de browser com sessão. O 038.1a fechou com o render() partido |
| A-6b | higiene | a suíte cria `data/payments.sqlite` e `data/shipping.sqlite` na raiz do repo, e `data/` **não está no .gitignore** (um `git add -A` commitava-os). Removidos no fecho |
| A-9 | info | na home, o aria-label do autor diz «Abrir perfil de undefined» (dados sintéticos?). Não investigado |
| V-2 | baixa | o teste novo rejeita formas corretas (const local, `function chatHeaderLink`). Falha do lado seguro |

## 5. Lista do 042.6.1 (acrescento do operador)
- Re-medir a Fase 0 do 042.6 nas 4 rotas com sessão (`/ /chat/ /guardiao/ /mercado/`) e na navegação entre páginas, já com o render() corrigido.
- O `utac042.6/rum` faz rebase sobre `1b23c9c1` e volta a correr a suíte completa. O branch herda o bug: `f9c714d5` contém a linha antiga.

## 6. Higiene no fecho
- **Servidores locais:** os que eu lancei (:8127, :8129) e os do validador (:8150–8153) foram parados pelo id da tarefa.
- **Worktrees temporários:** `wt-utac042.7-base` e `wt-utac042.7-val`, com as junctions retiradas antes de remover.
- **Mantém-se:** o `wt-utac042.7` (branch `utac042.7/stories`, já mergeado). O `wt-utac042.6` não foi tocado.
- **Provas, fora do repo:**
  - `C:\Users\Moltbot\utac042\u0427\out\`;
  - `C:\Users\Moltbot\utac042\u0427\pos\`;
  - `C:\Users\Moltbot\utac042\u0427v\`.
- **Incidente processual (validador):** o valor de um cookie de uma conta sintética local (:8150, servidor já parado) apareceu uma vez na saída de uma ferramenta. Não é de produção e não foi gravado em ficheiros. O script foi corrigido.
