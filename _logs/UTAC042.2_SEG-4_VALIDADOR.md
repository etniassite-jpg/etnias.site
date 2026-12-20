# UTAC 042.2 — SEG-4 Validador adversarial, 3.ª ronda (UTAC 042.2.1, Frente D)

Data: 2026-12-19, ~05:00–05:09Z.

**Validador.** Subagente separado, só de leitura (Claude Code, Opus 5.5), instruído a refutar. Proibido de
fazer push, commit, editar o repo, disparar ou aprovar workflows. Escrevia só no próprio scratch.

**Escopo (R18-3).** Só o **gate do health**. O resto do 042.2 foi confirmado ao dígito nas rondas 1 e 2
(`UTAC042.2_SEG-3_VALIDACAO.md` §D.4 e §D.9).

Objeto: `main` = `8cb5e806` (commits `ad30601b`, `c673d9dc` e `8cb5e806`). Runs `50445087706` (deploy)
e `50445999888` (robustez).

## Veredito: **APROVADO COM RESSALVAS**

O validador concluiu que o mecanismo funciona e está provado em produção. As ressalvas são duas: uma
limitação nova que não estava declarada (⚠️1) e horas imprecisas no SEG-2 (⚠️2).

| # | Achado | Tratamento |
|---|---|---|
| ⚠️1 | O health passou a dizer «o último commit que o `publicar.sh` gravou», não «o commit da imagem». Um `up -d --build` externo a partir de outras fontes, com o compose de `main`, mentiria (`8cb5e806` com outro código), onde antes dava `null`. O rollback para uma imagem construída por fora também. Não estava declarado | **Declarado** em `UTAC042.2.1_SEG-2_EXECUCAO.md` §C.4.1 e no fecho. A correção robusta (commit gravado na imagem no build) **é decisão do operador** e fica como pendência P-1 do SEG-5. O código validado não foi alterado depois da ronda |
| ⚠️2 | Horas do SEG-2 tiradas da sonda local (relógio ~6 s adiantado). Fim real do deploy 04:55:31Z, não ~04:55:51Z. Início do job 04:54:45Z, não 04:54:49Z. Fim da robustez 04:57:57Z, não ~04:58:06Z | **Corrigido** com `gh api …/runs/<id>/jobs`. O desvio do relógio foi medido pelo executor: 05:09:16 local = 05:09:11 `Date` do servidor. A nota está no SEG-2 §C.2 |
| ℹ️3 | Falha parcial do `up -d --build` (opy recriado, outro serviço falha) deixa o arquivo com o sha antigo, e um `up -d` externo a seguir mentiria | Declarado (SEG-2 §C.4.2). Pendência P-3 |
| ℹ️4 | Se o arquivo for substituído por uma pasta (o docker cria-a no lugar de um arquivo apagado), `[ -e ]` aceita-a e o `echo >` falha **depois** do `up`, sem teste de fumaça nem rollback | Declarado (SEG-2 §C.4.3). Pendência P-3: trocar por `[ -f ]` |
| ℹ️5 | Nenhum passo do pipeline confere `health.commit == COMMIT`. Já vinha de antes | Declarado (SEG-2 §C.4.4). Pendência P-3 |
| ℹ️6 | O workflow temporário continua em `main`, protegido pelo revisor e pela palavra RECRIAR | Pendência P-2 (remover ou manter, decisão do operador) |

## Confirmado sem refutação (o validador refez as medições, não leu as do executor)

**Produção:**
- 6 amostras entre 05:00:50 e 05:02:08Z, mais 12 pares health + `/entrar/` às 05:06Z, deram todas
  `{"ok":true,"commit":"8cb5e806"}` e `preview.js?v=079df35555v1`.
- O `preview.js` servido com `identity` tem 385 521 B e 0 CR, `Ver a abertura` uma vez e
  `vid.autoplay=true` zero vezes.
- É **igual byte a byte** a `git show main:preview/preview.js` (`cmp`, sha256 `2ec3837e…`).

**Lógica do health** (`opy-preview-server.mjs:152-166`):
- env com um caminho → lê o arquivo;
- arquivo vazio → `null`;
- conteúdo que não é sha → `null`.

**`docker compose config` v5.8.1 com o overlay `vps-caddy`:**
- unset ou vazio → o caminho;
- `=8cb5e806` → o sha;
- o mount `bind`, `read_only: true`, sobrevive à junção;
- é um arquivo só, e nenhum serviço monta `/srv/casa-opy` inteiro.

**Run `50445087706`:**
- backup 037 `22M, integrity_check=ok, sha256 igual`;
- `códigos por tentativa …: 1:200/200/401`;
- `Pronto: 8cb5e806`.

**Run `50445999888`:**
- o compose da VPS tem o mesmo sha256 do blob (`237a70ce…`);
- `ARQUIVO=8cb5e806 (regular file 644)` e `ENVFILE_LINHAS_COMMIT_NO_AR=0`;
- o contentor foi recriado (`6b8cc6d39c9c` → `405f6e590494`); a env passou de `8cb5e806` ao caminho;
  o mount tem `rw=false`;
- ANTES = DEPOIS = ARQUIVO = `8cb5e806`.
- A lógica do veredito **não é vazia**: um jq que falhe dá `"null"` e reprova; um id vazio ou igual
  reprova; um `up` falhado deixa `DEPOIS_ID` vazio e reprova.
- **Nenhum segredo no log**: o host aparece como `***`.

**Arnês 8.3, corrido pelo validador sobre o `publicar.sh` de `main`:**
- rollback → `COMMIT_NO_AR=<anterior>` e o arquivo é reposto;
- sem cópia → o arquivo fica vazio;
- build falhado → o arquivo mantém o anterior.

**Afirmações dos SEG que conferem:**
- `publicar.sh:79` em `b6474bb7`;
- ids, horas de arranque (04:55:22Z e 04:57:47Z) e sha256;
- `medir-vps` `50439263192` (`e3030261`);
- a deriva das 04:47Z: `preview.js` 404 935 B / 4 300 CR; `preview.css` 538 623 B / 5 532 CR / blob de 533 091.

Arquivos de trabalho do validador: `scratchpad/validador/`. É temporário; os logs dos runs também estão
em `utac042/out/u04221/`.

## Leitura do critério da Frente D

O critério do enunciado era «validador APROVADO, sem ressalvas no gate do health». **Não se cumpre à
letra.**
- O veredito é APROVADO COM RESSALVAS.
- O ⚠️2 está corrigido.
- O ⚠️1 está declarado, que é a correção mínima indicada pelo próprio validador. Mas é uma limitação de
  desenho, que só desaparece com a P-1.

Não declaro APROVADO limpo.
