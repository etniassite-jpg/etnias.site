# CONTEXTO DO PROJETO — Etnias.site

> Cópia preenchida do molde `~/.claude/skills/utac/references/contexto-PROJETO.md` (o molde não foi tocado).
> Criado em 2026-12-17 no UTAC INSTALL. Fontes: instruções do operador (Ramon) + medição do repo
> (`PRODUCT.md`, `AGENTS.md`, `.github/workflows/testes.yml`, `.github/workflows/deploy.yml`).
>
> **Pendências declaradas (2):** `TITULAR_LEGAL` e `DPO` — a confirmar com Karuan. Ficam com marcador
> explícito de propósito: o SEG-1 deve PARAR e pedi-las quando o UTAC precisar delas (GATE 2) —
> nunca preencher por suposição.

**Auto-contido:** quem lê o UTAC não precisa de abrir outro documento para saber onde está a trabalhar.

---

## 1. O produto (o que é, em 5 linhas)
Etnias.site: uma "grande aldeia digital" para pessoas da comunidade Etnias, povos indígenas,
organizações, projetos e criadores — convivência, conhecimento, cultura, economia e participação
comunitária. Projeto Opy Etnias 2.0 moderniza a navegação aproveitando os módulos atuais e
preservando os controles de acesso (fonte: `PRODUCT.md`).

**Critério de sucesso do negócio:** plataforma em produção com zero incidente de dados, usuários
ativos das comunidades, moderação funcional, Guardião em produção sem exposição de coordenadas
sensíveis.

- **Não é:** a EtnIA não é resposta livre sobre povos, ritos ou conhecimento restrito; responde só
  sobre o site e o projeto, com material aprovado (fonte: `AGENTS.md`, `PRODUCT.md`).
- **Glossário proibido (não usar na UI):** backend, deploy, pull request, PR, commit, branch, JSON,
  SQLite, endpoint.
- **Titular / entidade:** <TITULAR_LEGAL: confirmar com Karuan> — pendência declarada.

## 2. Plataforma técnica (onde os UTACs tocam)
- **Repo:** `C:\Users\viros\Documents\etnias.site` (remotos: `origin` →
  `github.com/etniassite-jpg/etnias.site`; `backup-etnias` → `github.com/Etnias-site/bekup-etnias`)
- **Branch padrão:** `main` (`cursor/banco-etnias-recuperado` é antiga e será trocada — operador).
- **Frontend / servidor Opy:** Node 22 sem framework (servidor Opy) em `preview/`; prévia gerada por
  `php scripts/export-opy-preview.php` → `preview/dist/public/`.
- **Legado:** PHP/WoWonder em `public_html/` (gera HTML; dois temas: `sunshine`, `wowonder`).
  Operador indica PHP 8.3; o CI (`testes.yml`) usa PHP 8.2.
- **Mobile:** Capacitor 8 em `apps/mobile`.
- **Base de dados:** SQLite parcial + JSON `community.json`. Não alterar o banco recuperado (`AGENTS.md`).
  **Migrações:** `scripts/schema.sql` (base atual do SQLite) + `deploy/migrations/` (a criar no UTAC 037).
- **Deploy:** `.github/workflows/deploy.yml` — push na `main` ou `workflow_dispatch` com `DEPLOY`,
  environment `production` com aprovação humana, via SSH; script `deploy/opy/publicar.sh`.
  Prévia pública: `https://casa-opy-preview.vercel.app` (não repor HTTP Basic Auth — `AGENTS.md`).
  Não alterar o domínio `etnias.site/pre` (`AGENTS.md`).

## 3. Suíte de testes (o número que o UTAC mede no GATE 1)
- **Comando canónico (igual ao CI, a partir da raiz do repo):**
  1. `php scripts/export-opy-preview.php`
  2. `npm ci --omit=dev --ignore-scripts` em `preview/`
  3. `tests/node_modules` → link para `preview/node_modules`
  4. `node --test tests/opy/*.mjs`
- **Playwright:** `tests/opy/*.cjs` (ex.: `browser.cjs`, `chat-browser.cjs`, `journeys-mobile.cjs`).
  Cada `.cjs` espera um servidor já no ar numa porta fixa (8101, 8117, 8097, 8098, 8140, 8191). Ainda **não** há
  job no CI (UTAC 036, R18-e: fica para UTAC próprio).
- **Testes PHP:** `php tests/opy/navigation.php`
- **Lint:** `node --check` em `preview/`, `scripts/`, `tests/` (`*.mjs`, `*.js`, `*.cjs`), salvo se
  `preview/package.json` tiver script `lint`. Workflows: `actionlint`.
- **Baseline esperado:** declarado pelo operador: 126 unit passando, 45 falhas de ambiente (`bcryptjs` e
  `web-push` ausentes). **Medido no UTAC 036 (2026-12-17, Windows, Node 26, depois de `npm ci` em `preview/`):**
  179 testes · 145 pass · 29 fail · 5 skipped em `origin/main` 41037673 — falhas de ambiente Windows (EBUSY/EPERM
  no sqlite temporário, ffmpeg ausente). Os testes deixam uma pasta `data/` não ignorada na raiz. Actualizar só com medição.
  **Medido no CI (Ubuntu, Node 22, run 49927584104 em `main` 41037673):** 179 · 155 pass · **19 fail** · 5 skipped —
  o `unit` já falha na `main` (falhas reais de testes, não de ambiente).
- **CI (UTAC 036):** jobs `unit`, `lint`, `build` candidatos a obrigatórios; `audit` bloqueante mas fora dos
  obrigatórios (R18-d). Só tornar `unit` obrigatório depois de sanear as 19 falhas.
- **Portões de recurso:** Docker/WSL2 indisponíveis nesta máquina (sem admin) — o build em
  container do `publicar.sh` é validado só no CI.
- **Como se prova a mutação (GATE 7):** não existe script centralizado; cada UTAC define a mutação
  ad-hoc conforme o GATE 7. Script futuro previsto: `scripts/prova-mutacao.mjs` (criar no UTAC 041).

## 4. Logs e relatórios (GATE 14 — versionado)
- **Logs por segmento:** `_logs/UTAC<NNN>_SEG*.md` dentro do repo.
- **Relatório de fecho:** `Desktop\UTAC<NNN>-RELATORIO.md` + `_logs/UTAC<NNN>_SEG*.md`.
- **Registo de dívida técnica:** `_logs/DIVIDA.md` (a criar no primeiro UTAC que registrar dívida).
- Relatórios de auditoria anteriores: `audit-reports/`.

## 5. Dados sensíveis e LGPD
- **Dados pessoais tratados:** nome, @, email, telefone, bio, localização (cidade/UF), fotos,
  mensagens DM, coordenadas GPS (Guardião), dados de pagamento (Pix, Stripe, PayPal), dados de sessão
  (`accountId`, `sessionId`, `expiresAt`).
- **Nunca em log, chat, relatório ou commit:** senhas, tokens de sessão, CPF, email completo em log de
  erro, coordenadas GPS exatas, conteúdo de DM, chaves de API (Pusher, VAPID, Stripe, PayPal), chaves
  SSH de deploy, segredos (`.env`, `config.json`).
- **DPO / encarregado:** <DPO: confirmar com Karuan> — pendência declarada.

## 6. Autorizações típicas deste projeto
- **Autoriza por omissão:** `preview/`, `scripts/`, `public_html/assets/opy/`, `tests/opy/`, `_logs/`,
  `deploy/`, `.github/workflows/`.
- **Proíbe (sem autorização explícita):**
  - `public_html/nodejs/`, `public_html/sources/`, `public_html/assets/libraries/`;
  - banco recuperado e domínio `etnias.site/pre`;
  - push direto na `main`; deploy sem aprovação;
  - commitar segredos (`.env`, `config.json`);
  - alterar regras de negócio fora do escopo do spec;
  - repor HTTP Basic Auth na prévia.

## 7. Stop conditions próprias deste projeto
- Tocar em dados do contrato (`desenvolvimento.json`) → PARAR.
- Tocar em produção → PARAR.
- Alterar auth/LGPD fora do escopo declarado no spec → PARAR.
- Mexer no banco recuperado → PARAR.
- Docker/WSL2 indisponível nesta máquina → não contornar; registar e deixar o build para o CI.
