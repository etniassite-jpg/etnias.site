# UTAC 042.2 — SEG-5 Fecho formal (inclui o UTAC 042.2.1)

Data: 2026-12-19. Em produção: `8cb5e806`.
- **Código do 042.2:** `3d1fb217`, `9a5a7fc0`, `079e80c1`, `f1c91c14`.
- **Fecho do health (042.2.1):** `ad30601b`, `c673d9dc`, `8cb5e806`.
- Todos os commits levam `[skip actions]`. O deploy foi feito por `workflow_dispatch`, que inclui o
  backup do 037.

## 1. Checklist do 042.2 (Frentes A–D)

| Critério | Estado | Evidência |
|---|---|---|
| A · 47 `.png.webp` versionados (273 186 B) e o export copia-os | ✅ | SEG-2 §A; rondas 1 e 2 |
| B · vídeo on-tap: 0 B na 1.ª visita, CTA, sem autoplay | ✅ em produção agora: `preview.js` = blob de `main` byte a byte, `cta=1`, `autoplay=0` | 3.ª ronda (`cmp`, sha256 `2ec3837e…`) |
| C · feed −91,8 % (6 590,1 → 538,1 KiB); `/entrar/` sem regressão (13 pedidos, 302–317 KiB) | ✅ | SEG-2 §C; rondas 1 e 2 |
| D · deploy pelo pipeline + rollback 037 provado | ✅ | SEG-3 §D.2 (rollback real no run `50437039765`); deploy `50445087706` com backup `integrity_check=ok` |
| D · `/api/health` com o commit novo **e** que se mantém depois de um `up -d` externo | ✅ | 042.2.1 SEG-2 §C.2 e §C.3: o run `50445999888` recriou o opy sem `COMMIT_NO_AR` e o health ficou `8cb5e806` antes e depois (VEREDITO=APROVADO) |
| Validador adversarial | ⚠️ **APROVADO COM RESSALVAS** (3.ª ronda) | `UTAC042.2_SEG-4_VALIDADOR.md`: ⚠️2 corrigido; ⚠️1 declarado e na pendência P-1 |

## 2. Checklist do 042.2.1 (enunciado)

| Item | Estado |
|---|---|
| `compose.yaml` com o default de `COMMIT_NO_AR` (Frente A) | ✅ `ad30601b`, **mais o mount `:ro` do arquivo** (decisão D-1 do operador: a linha sozinha não funcionava, SEG-1 §2) |
| `publicar.sh`: o teste de fumaça regista os 3 códigos; o rollback repõe o `COMMIT_NO_AR` (Frente B) | ✅ `c673d9dc`, e já se viu em produção a linha `1:200/200/401` |
| Deploy verde + `/api/health` com o commit novo + robusto a um `up -d` externo (Frente C) | ✅ runs `50445087706` e `50445999888` (decisão D-2: workflow temporário) |
| Validador da 3.ª ronda APROVADO (Frente D) | ⚠️ **APROVADO COM RESSALVAS**. Não é o «APROVADO» limpo do enunciado (ver SEG-4, última secção) |
| `_logs/UTAC042.2_SEG-4_VALIDADOR.md` + `SEG-5_FECHO.md` versionados (Frente E) | ✅ commit deste fecho |
| `_logs/UTAC042.1_SEG-1.md` escrito (Frente E, preparação) | ✅ (marcado «preparado, não aberto») |
| 042.2 FECHADO FORMALMENTE | ✅ **fechado, com a ressalva ⚠️1 declarada**. Se o operador quiser um APROVADO limpo, isso passa pela P-1 e por uma 4.ª ronda |

## 3. Decisões do operador neste fecho

D-1 (mount `:ro`), D-2 (workflow de robustez) e R18-1 a R18-4. Estão no
`UTAC042.2.1_SEG-1.md` §4.

## 4. Pendências (nenhuma tocada aqui)

| ID | Pendência | Origem |
|---|---|---|
| P-1 | **O health mostra o arquivo, não a imagem.** Gravar o commit na imagem no build (arquivo em `/app` ou build-arg) e fazer o health preferi-lo. Assim um `up -d --build` externo com outras fontes deixa de anunciar o commit de `main`. Precisa de desenho aprovado | 3.ª ronda ⚠️1 |
| P-2 | `verify-health-robustness.yml` continua em `main`: remover, ou manter como verificação manual (protegido pelo revisor e por RECRIAR) | D-2 / 3.ª ronda ℹ️6 |
| P-3 | Pequenos no `publicar.sh`. Nenhum foi feito, para não mexer no código validado: (a) `[ -e ]` → `[ -f ]` antes do `up` (ℹ️4); (b) falha parcial do `up -d --build` deixa o arquivo com o sha antigo (ℹ️3); (c) teste de fumaça a conferir `health.commit == COMMIT` (ℹ️5); (d) teste de regressão versionado para 8.2/8.3 em `tests/opy` (hoje a prova é o arnês em `utac042/tools/u04221/`) | 3.ª ronda e SEG-2 §B |
| P-4 | **Deploy fora do pipeline (opção a).** Duas derivas a 19/12 (03:38–03:43Z e 04:22–04:47Z) publicaram `fix/dockerfile-docs-realtime` com CRLF. O `publicar.sh` desse branch **não tem o backup sqlite do 037** e traz o compose sem mount. Precisa da regra «só `main` publica» | 042.2 §D.6.3; 042.2.1 SEG-1 §3.2 |
| P-5 | O rollback restaura o banco a partir da cópia e perde as escritas feitas na janela do deploy falhado | 042.2 §D.6.2 (continua) |
| P-6 | Causa da falha da tentativa 1 (run `50437039765`): indeterminada. A partir de agora o log mostra os 3 códigos, por isso uma próxima falha já fica explicada | 042.2 §D.2 |

## 5. O que não foi medido (declarado)

- **Um `up -d --build` externo a partir de outras fontes.** O teste C.3 recriou com a mesma imagem.
  É precisamente o caso da P-1.
- **O rollback com o mount em produção.** Foi provado no arnês, não na VPS. O rollback real do 042.2 foi
  anterior ao mount.

## 6. Próximo

**042.1** (bundle e code-splitting do `/entrar/`), a partir de `_logs/UTAC042.1_SEG-1.md`. Antes de
medir, confirmar que produção está a servir `main`.

## 7. Fecho SEM ressalvas (UTAC 042.2.2, 2026-12-19 ~07:30Z)

A 4.ª ronda do validador (`UTAC042.2_SEG-4_VALIDADOR_R4.md`) deu **APROVADO LIMPO**: os 6 pontos não foram refutados e não há ⚠️.

O que resolveu as pendências da 3.ª ronda:
- **⚠️1 / P-1:** o health mostra o `GIT_COMMIT` da imagem. Um `up -d --build` externo sem o arg dá `null` (run Actions `50453612875`, caso K1).
- **P-2:** o `verify-health-robustness.yml` fica (decisão do operador).
- **P-3:** (a) e (c) feitos; (b) deixou de ter efeito com a P-1; (d) fica pendente.
- **P-4:** ruleset aplicado pelo dono às 07:09:50Z, com 0 aprovações, checks `lint`/`build`/`unit`/`gate-baseline` strict, deletion e non_fast_forward, e bypass só do RamonBaretec. O environment só aceita `main` (run `50453721675`), e o deploy tem `needs: ci`. Não se criou CODEOWNERS (decisão do operador).

Em produção: `f5109702`, deploy `50456760299` com backup 037 ok.

O registo da execução e dos deploys (SEG-2 e SEG-3 do 042.2.2) está em `UTAC042.2.2_HANDOFF.md` §1. Lá estão também os dois falsos negativos de rede, a causa medida e o custo P-5.

**042.2 FECHADO FORMALMENTE, SEM RESSALVAS.**

**Pendências declaradas:** HANDOFF §3 (P-C5, P-rede, P-5, P-res, P-3d, P-gates, P-app, P-audit, P-dup, P-self, P-admin, HI), mais as notas ℹ️ novas da R4:
- **N1:** `lint` e `build` estão no ruleset sem `integration_id`. Um status falso de uma conta com write satisfá-los-ia. Prendê-los ao app 15368 exige o dono.
- **N2:** a vigia só compara o `preview.js`, por isso uma deriva só de servidor ou de CSS dá ALINHADO. Corrige a frase da P-res.
- **N3:** os checks literais do gate-baseline (variações de autoplay ou de CTA) passam.
- **N4:** a sonda depende agora do SSH (risco residual de P-5).
- **N5:** um teste de regressão do SONDA tem de o passar por pipe.

**Próximo:** o 042.1 está pronto para abrir (`_logs/UTAC042.1_SEG-1.md`, preparado, não aberto). Os `_logs/UTAC042.3_SEG-1.md` e `_SEG-4.md` ficam para o 042.3.
