# UTAC 036 — SEG5/SEG6 CONSOLIDAÇÃO E FECHO (2026-12-17)

## Entregue
- Branch `feat/ci-cd` a partir de `origin/main` 41037673, PR **#3** → `main`:
  https://github.com/etniassite-jpg/etnias.site/pull/3
- `14b22901` feat(ci-cd): gate de CI bloqueante e /api/health com commit
- `2c5389af` fix(ci-cd): health só expõe SHA e playwright sai do gate (correções do SEG4)
- commit de fecho: este log + validador + saída do SEG6 + contexto actualizado

## Decisões do operador (R18)
| id | decisão |
|---|---|
| R18-a | `deploy.yml` fora do PR (UTAC próprio: medir VPS, criar environment `production` + secrets, decidir onde o `publicar.sh` roda). Ficou untracked na `development`. |
| R18-b | `publicar.sh` exporta `COMMIT_NO_AR=${COMMIT}` no `docker compose up`. |
| R18-c | `page.php` revertido (o export já faz `?v=` por md5). Diff do prior work em `_logs/UTAC036_page.php.prior-work.diff`. |
| R18-d | `npm audit` bloqueante em job `audit` próprio, fora dos checks obrigatórios. |
| R18-e | job `playwright` removido (os `.cjs` precisam de servidores em portas fixas). |
| R18-f | `/api/health` só expõe SHA hex 7-40; o resto vira `null`. |

## Provas
| gate | resultado |
|---|---|
| 1 medir | baseline 41037673 medido; desvio (prior work do Antigravity) declarado no SEG-1 |
| 2 não inventar | 2 pendências declaradas no contexto (TITULAR_LEGAL, DPO) |
| 3 escopo | diff main..feat/ci-cd = 5 arquivos autorizados (SEG6, com controle positivo) |
| 4 preservar | testes unitários idênticos main vs PR: 179 / 145 pass / 29 fail / 5 skip, mesmos nomes (validador) |
| 7 mutação | `?v=` (css alterado → muda), actionlint (`needs: buildx` → RED), health (sem regex → vaza → RED); restauração md5 idêntico |
| 8 bidirecional | health: SHA sai; arquivo/texto/ausente → `null` |
| 9 validador | worktree próprio, 2 rondas: APROVADO COM RESSALVAS → APROVADO |
| 10 commit | arquivos nomeados um a um, nunca `git add -A`; PDFs e `deploy.yml` fora |
| CI PR #3 (run 49989184852) | `build` ✅ `lint` ✅ `audit` ❌ (esperado, R18-d) `unit` ❌ **pré-existente**: 179 / 155 pass / 19 fail / 5 skip — idêntico à `main` 41037673 (run 49927584104); as 6 últimas execuções do `testes` na `main` falharam |

## Pendências (não executadas)
0. **Bloqueador da proteção da main:** o `unit` já falha na `main` (19 testes: chat-races, grupos, Direct, Coleta,
   `store.mjs` sem export `localDataDir` em community-integration/correcoes-gerencia, páginas, sinais, FFmpeg).
   Com `unit` obrigatório nada entra. Precisa de um UTAC de saneamento dos testes ANTES de aplicar a proteção.
1. Aplicar a proteção da `main` (`Desktop/BRANCH-PROTECTION-MAIN.md`) depois do CI verde; precisa de 2.º revisor.
2. UTAC de dependências: `cross-spawn` (critical), `@vercel/blob` 2.4.0 (major). Depois incluir `audit` nos obrigatórios.
3. UTAC do deploy automático (R18-a).
4. UTAC do Playwright no CI (R18-e).
5. Teste unitário para o campo `commit` do health (validador ℹ️4).
6. `commit:null` após `compose up` manual ou rollback (validador ℹ️3).
7. Pendências do contexto: TITULAR_LEGAL e DPO (Karuan).
8. Testes locais deixam `data/` não ignorado na raiz (pré-existente).
9. Dívida de ambiente: Node 26/PHP 8.4 local vs 22/8.2 no CI; sem Docker/WSL/bash locais.

## Limitações
`bash -n` do `publicar.sh` não rodou (MinGit sem bash) — revisão manual do validador. Build em container não rodou local.
R14: `AGENTS.md` não foi alterado (fora do escopo autorizado); as decisões ficam neste log e no relatório.
