# UTAC 036 — SEG-1 MEDIÇÃO (2026-12-17)

Nada foi alterado neste segmento. Cada número tem o comando que o produziu.

## -1.0 Contexto
- `_logs/contexto-PROJETO.md` lido. Guarda `<[a-z]...>` = 0.
- Pendências declaradas: `TITULAR_LEGAL`, `DPO` (Karuan). Não bloqueiam CI/CD.

## -1.1 Estado do repo
| item | medido | comando |
|---|---|---|
| baseline `origin/main` | `41037673e7e489024d80de7f965626038682619c` | `git fetch origin; git rev-parse origin/main` |
| branch local | `development` @ `a32a7b15` (= `origin/development`) | `git branch --show-current; git rev-parse HEAD` |
| development vs main | 0 atrás / 1 à frente (`a32a7b15`, só `public_html/assets/opy/bootstrap.php`) | `git rev-list --left-right --count`, `git show --stat` |
| PR #2 | OPEN, development→main, 1 arquivo: `bootstrap.php` | `gh pr list --head development` |
| `feat/ci-cd` | não existe (local nem remoto) | `git branch --list`, `git ls-remote` |
| gh | 2.105.0, conta `etniassite-jpg`, escopo `repo` | `gh auth status` |
| proteção da main | `protected: false` | `gh api .../branches/main` (GET) |
| environments GitHub | **nenhum** (`production` não existe) | `gh api .../environments` (GET) |
| secrets do repo | **nenhum** | `gh secret list` |

## -1.2 Caminhos nomeados
Os 5 arquivos do 036 existem, `_logs/contexto-PROJETO.md` existe, `Desktop/BRANCH-PROTECTION-MAIN.md` existe.
Diff vs HEAD: `testes.yml` +90/-11 · `compose.yaml` +1 · `page.php` +8/-2 · `opy-preview-server.mjs` +15/-1 · `deploy.yml` novo.

## -1.5 Disco
C: 225,1 GB livres.

## Desvio declarado (GATE 1)
Os 5 arquivos do 036 foram editados por sessão anterior (Antigravity), fora do framework UTAC.
SEG-1 mediu o estado real; SEG0-3 validou cada arquivo; correções só sob o método e com decisão do operador.

## Limitações
- Sem Docker/WSL2 local: build em container (`publicar.sh`) não roda aqui — só no CI.
- Node 26.15 local vs 22 no CI; PHP 8.4.28 local vs 8.2 no CI (dívida, não alinhada).

## -1.7 Veredito
**SEGUIR** para SEG0-3 (validação). Ver `UTAC036_SEG0-3_VALIDACAO.md` — que termina em **PARAR**.
