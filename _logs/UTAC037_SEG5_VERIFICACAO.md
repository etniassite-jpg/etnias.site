# UTAC 037 — SEG5 Verificação (CI final, deploy, health, ruleset)

Data: 2026-12-18 (21:25 −03:00). Tudo o que está abaixo foi lido no `gh` e no endpoint público. Nada foi corrido à mão na VPS.

## 5.1 CI final do PR #10: `testes`, run 50412487877, head `2b19e6ea`
| Job | Resultado |
|---|---|
| lint | ✅ success |
| build | ✅ success |
| **unit** | ✅ **success**. O resumo do log: `# tests 195 · # pass 182 · # fail 0 · # cancelled 0 · # skipped 7 · # todo 6` |
| audit | ❌ failure. Já estava vermelho antes do UTAC 037 (crítico/alto) e fica fora do escopo |

O run mostra «failure» no topo só por causa do audit, que não é check obrigatório (ver 5.4).

**A evolução do unit:**

| Run | Head | Testes | Pass | Fail | Todo | Skipped | Exit |
|---|---|---|---|---|---|---|---|
| 50404274266 (baseline, PR #9) | `06877310` | 179 | 155 | **19** | 0 | 5 | ❌ |
| 50410803079 | `10cce3b7` | 194 | 181 | 0 | 7 | 6 | ❌ (atividade assíncrona do todo do chat-races) |
| 50411783079 | `919c6a6e` | 194 | 181 | 0 | 6 | 7 | ✅ |
| **50412487877** | **`2b19e6ea`** | **195** | **182** | **0** | **6** | **7** | ✅ |
| 50413892150 (push na main) | `ee8d3f17` | 195 | 182 | 0 | 6 | 7 | ✅ |

⚠️ **Os números certos são 6 todo e 7 skipped.** O enunciado do fecho dizia «7 todo, 6 skip», mas esse era o 1.º run (`10cce3b7`). Em `919c6a6e` o todo do chat-races passou a skip, e em `2b19e6ea` entrou mais 1 teste (as guardas do shell do A3).

**Os 6 todo no log (pendências do UTAC 037):**
- chat: «mesmo milissegundo» (`joinedAfter`)
- chat: «só contatos»
- coleta: 2 testes, §§6-7-14-17 e §§8-12-18-21
- market-v11: o roteiro
- realtime-flows: o E2E tempo real

**Os 7 skipped:**
- 2 do UTAC 037: chat-races (envio otimista) e image-variants (falta o ffmpeg no runner).
- 5 que já existiam, todos por falta do FFmpeg: transcodificação, vídeo leve ponta a ponta, 4K HEVC, upload fragmentado e Momentos.

## 5.2 Merge e deploy
- **PR #10:** MERGED às 23:53:54Z por RamonBaretec. O merge commit é **`ee8d3f17`** e leva os 5 commits `12b1f9ad` (B), `a22f20d6` (A), `10cce3b7` (C), `919c6a6e` (fix) e `2b19e6ea` (validador). A árvore de `ee8d3f17` é igual à de `2b19e6ea` (`git diff --quiet`).
- **`deploy`, run 50413892159 (push na main, `ee8d3f17`):** o job `deploy-production` deu ✅ success (23:54:47Z → 23:55:50Z). As linhas do log que importam:
  ```
  2/5 Guardando o que vai ser trocado (imagem, compose e banco)…
     ponto de volta: 20261218-235513 (imagem casa-opy:antes-20261218-235513)
  /tmp/opy-rollback-20261218-235513.sqlite: integrity_check=ok
     community.sqlite guardado: 22M, integrity_check=ok, sha256 igual
  3/5 Enviando ee8d3f17 para root@***…
  4/5 Subindo os containers…
  5/5 Teste de fumaça (somente leitura)…
  Pronto: ee8d3f17 no ar. Confira https://etnias.site/ (ponto de volta 20261218-235513).
  ```
- **A Frente A correu em produção pela primeira vez, mas só o backup.** O `VACUUM INTO` do banco vivo, o `integrity_check=ok` e a comparação do sha256 correram na VPS, e a cópia de 22 MB ficou em `deploys/20261218-235513/`.
- ⚠️ **O restauro não correu em produção.** O deploy passou e não houve rollback. Isto inclui o mv do trio para `.depois-<stamp>`, o cp, o check e o `exit 3`. Continua provado só localmente (6/6 mais as guardas estáticas) e com o `docker` falso do validador.

## 5.3 /api/health em produção
```
$ curl -sS https://etnias.site/api/health
{"ok":true,"commit":"ee8d3f17"}
HTTP 200 | application/json        (2026-12-19T00:25:23Z)
```
O corpo traz o commit e é JSON, por isso não é o fallback da SPA.

## 5.4 Ruleset `main-protection` (id 29784472)
Lido por `gh api repos/etniassite-jpg/etnias.site/rulesets/29784472`:
- **Estado:** `enforcement: active`. Alvo: `refs/heads/main`. `updated_at`: 2026-12-18T21:19:35−03:00. A mudança foi feita pelo operador na UI.
- **required_status_checks:** **`lint`, `build`, `unit`** (`unit` com `integration_id` 15368), com `strict_required_status_checks_policy: true`. O `audit` não é obrigatório.
- **Outras regras:**
  - `pull_request` com 1 aprovação e `dismiss_stale_reviews_on_push`;
  - `deletion`;
  - `non_fast_forward`.
- **Bypass:** `current_user_can_bypass: "always"` para RamonBaretec, ou seja, o bypass está preservado. A lista `bypass_actors` vem `null` porque a conta não é admin do repo e a API não a mostra.

## 5.5 Veredito do SEG5
**VERDE** em tudo o que era obrigatório: unit, lint, build, deploy e health. Ficam 2 coisas por provar:
- o restauro real na VPS;
- o audit, que já estava vermelho antes e fica fora do escopo.
