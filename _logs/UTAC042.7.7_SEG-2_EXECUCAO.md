# UTAC 042.7.7 — SEG-2: execução

- **`.github/workflows/deploy.yml`:** passo «Só a ponta da main» nos jobs `ci` e `deploy`, logo a seguir ao checkout. O resto está igual.
- **`tests/opy/utac04277-deploy-guard.mjs`:** 9 testes. Corre o script extraído do próprio YAML contra repositórios git reais temporários, e confere a posição do passo e que nada o torna opcional.

## Mutação

Em cópias temporárias (a árvore de trabalho não foi tocada). Controlo sem mutação: verde. **16 de 16 mutantes apanhados:** sem guarda (nos dois jobs, só no `deploy`, só no `ci`), guarda depois do publicar, `continue-on-error`, `if: false`, comparação trocada, `origin/main` local, deixar passar sem ler a `main`, recusar sem `exit`, checkout com `ref: main`, publicar com `always()`, `deploy` sem `needs`, `deploy` com `always()`, `ls-remote` sem `refs/heads/`, scripts diferentes nos dois jobs.

O do `ls-remote` sobreviveu à 1.ª versão do teste; acrescentou-se o caso de um ramo `x/main`.

## Suíte local (Windows)

`gate-baseline`: ok. `tests/opy/*.mjs`: 6 falhas (`payments-v2`, `fotogravos`, `security`, `lgpd`, `multistore-full-e2e`, `shipping-multistore`), as mesmas com o `deploy.yml` da base. O `transcode` falhou uma vez com três partes da suíte em paralelo e passa sozinho.
