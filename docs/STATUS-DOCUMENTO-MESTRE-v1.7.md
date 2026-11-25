# Status Consolidado — Documento Mestre Etnias.site 2.0 (v1.7)

- **Data da consolidação:** 25/11/2026
- **Base unificada do repositório:** Branch oficial `seguranca-usabilidade-17-11` (`https://github.com/rooseveltsa/etnias.site`, commit **`c662905`**, 23/11/2026 — inclui todas as entregas de produção `5750fbc1` mais os 14 commits da equipe de 22–23/11) **+** entregas de 25/11: Identidade Visual Oficial (**Pantone Black 4 C `#31261D`**, **Pantone 729 C `#B07C4F`**, **Urucum `#B84A27`/`#C85630`**), alternância **Sol/Lua** em `/entrar/`, **Recuperação de senha por e-mail ou WhatsApp** logo abaixo do botão `Entrar`, Onda 1 expandida (`E.164`, `/admin/#branding`, `.set-nav`, `Minhas páginas`, `securityLog`) e **Login com Google** pronto e oculto até ativação.
- **Ambiente validado:** Homologação isolada em `https://homolog.179-66-136-125.sslip.io` (`casa-opy-homolog`, dados próprios em `/srv/casa-opy-homolog/data`, sem HTTP Basic Auth). **Produção na VPS (`casa-opy-opy-1`), domínio `etnias.site` e banco legado recuperado permanecem 100% intactos** (conforme `AGENTS.md`).
- **Critério de conclusão (Seção 2 e Seção 11):** Apenas itens implementados, aprovados em **toda a suíte automatizada (`tests/opy/*.mjs`, 30 arquivos, 0 falhas)** em container isolado `casa-opy:local` (`--network none`) **e** validados ponta a ponta no navegador real (0 erros de console/CSP) receberam o status **`concluído e validado`**.

---

## 1. Resumo executivo por onda

| Onda | Escopo | Status geral | Próximo passo |
| :--- | :--- | :--- | :--- |
| **Base Unificada (`c662905` + Onda 1 + Identidade Visual)** | Todas as entregas da equipe até 23/11 (`pages.mjs`, `pagina-publica`, `privacidade` comentários/stories/aprovar seguidores, `avisos` por tipo, `limite-envios` concorrente, `lgpd.mjs`, `extras.mjs`, `share.mjs`, `link-preview.mjs`, `transcode.mjs`, `presence.mjs`, `throttle.mjs`, `scrypt N=65536`, `totp`, `acceptTerms`, `admin` suspender/reativar comunidade e página, novo cabeçalho e botão `+`, enquetes no compositor) **+** entregas de 25/11 (identidade visual Pantone Dia/Noite, botão Sol/Lua em `/entrar/`, recuperação por e-mail/WhatsApp abaixo de `Entrar`, telefone internacional E.164 com 32 países, preferências de idioma, `/admin/#branding`, `/configuracoes/` com `.set-nav` + `Minhas páginas` + `securityLog`, Login com Google pronto e oculto) | **`concluído e validado` (repositório local + homologação isolada)** | Publicar na branch `seguranca-usabilidade-17-11` no GitHub e, após aprovação final, subir para produção com backup prévio |
| **Onda 2** | Ativação real dos provedores de envio (**Brevo** para e-mail, **Meta WhatsApp Cloud API** para WhatsApp), CAPTCHA adaptativo (`CADASTRO-006` / Turnstile) e ativação do **Login com Google** (`OPY_GOOGLE_CLIENT_ID`/`SECRET`) | **`em preparação` (código pronto, aguardando credenciais)** | Informar credenciais no `.env` do servidor |
| **Onda 3** | Banco relacional dedicado e isolado para a 2.0 (migrando `community.json`, sem tocar no banco legado) | **`especificado`** | Provisionamento do banco dedicado 2.0 |
| **Onda 4** | CPF sob demanda (`CADASTRO-003`), Nível 3 documental e revisão jurídica LGPD (Módulo 8) | **`a avaliar`** | Revisão jurídica especializada |

---

## 2. Matriz detalhada por código do Documento Mestre v1.7

| Código | Módulo | Status oficial | Evidência de validação |
| :--- | :--- | :--- | :--- |
| **CADASTRO-001** | Cadastro | `em desenvolvimento` | Cadastro aceita e-mail e/ou telefone E.164 por país + aceite obrigatório de Termos/Privacidade (`c662905`); faltam confirmação real por provedor (Onda 2) e documento sob demanda (Onda 4) |
| **CADASTRO-002** | Cadastro | **`concluído e validado`** | UUID imutável (`account.id`), bloqueio de duplicidade de usuário e e-mail (`409`), suporte preservado a telefone compartilhado familiar (`tests/opy/privacidade.mjs`), e `contact_update` com senha atual + rotação de sessão |
| **CADASTRO-003** | Cadastro | `a avaliar` | Não coletado no cadastro inicial; aguarda revisão jurídica e banco dedicado |
| **CADASTRO-004** | Cadastro | **`concluído e validado`** | Cadastro internacional validado com Portugal (`+351912345678`), Angola, México, EUA e DDI livre sem exigir DDD brasileiro |
| **CADASTRO-005** | Cadastro | `em desenvolvimento` | Motor OTP unificado: webhook (`c662905`), Brevo HTTP API e Meta WhatsApp Cloud API prontos e testados (`tests/opy/recovery.mjs` + `v17-onda1.mjs`); aguarda credenciais no `.env` |
| **CADASTRO-006** | Cadastro | `em desenvolvimento` | Rate-limit por IP e identidade (`throttle.mjs`, `429`) + aceite de termos validados; falta Turnstile (Onda 2) |
| **CADASTRO-007** | Cadastro | `em desenvolvimento` | Nível 3 manual independente de plano (`planos.mjs`) e Nível 2 com TOTP + 8 códigos reserva (`totp.mjs`) ativos; faltam Nível 1 automático e Passkeys |
| **CADASTRO-008** | Cadastro | **`concluído e validado`** | Seletor com 32 países (bandeira + nome + DDI automático), placeholder dinâmico e armazenamento E.164 |
| **INTERNACIONAL-004** | Idiomas | **`concluído e validado`** | País, idioma principal, idioma da interface e outros idiomas validados no cadastro e em `/configuracoes/#idioma` |
| **INTERNACIONAL-005** | Idiomas | **`concluído e validado`** | Seletor visível em `/entrar/`, menu OPY e `/configuracoes/#idioma` com `🇧🇷` (pt-BR) e `🌐` para idiomas sem país único/indígenas |
| **INTERNACIONAL-006** | Idiomas | `em teste/homologação` | Catálogos centralizados (`source.json`, `en.json`, `es.json`) ativos (`tests/opy/i18n.mjs`); falta incorporar strings novas da Onda 1 nas traduções EN/ES |
| **INTERNACIONAL-007** | Idiomas | `em teste/homologação` | Cadastro de línguas indígenas (testado com `gn` Guarani), badge `🌐`, tradutores comunitários e revisão/aprovação testados; aguarda validação com comunidades falantes |
| **ADMIN-LOGIN-001** | Admin Login | **`concluído e validado`** | Editor de 10 textos independentes por idioma em `/admin/#branding` refletido publicamente em `/entrar/` |
| **ADMIN-LOGIN-002** | Admin Login | **`concluído e validado`** | 9 cores com seletor + hex sincronizado + 2 presets oficiais Pantone Dia/Noite, checagem WCAG AA e upload validado de fundo/lateral/logo |
| **ADMIN-LOGIN-003** | Admin Login | **`concluído e validado`** | Modo mobile (`show`/`compact`/`hide`), sobreposição e fallback sólido validados com contraste coerente Dia/Noite |
| **ADMIN-LOGIN-004** | Admin Login | **`concluído e validado`** | Pré-visualização Desktop × 375px, rascunho isolado, publicação versionada, histórico com autor/motivo e restauração validados |
| **PERFIL-001** | Perfil/Config | `em desenvolvimento` | Fluxo **"Esqueceu sua senha? Recuperar senha por e-mail ou WhatsApp"** abaixo do botão `Entrar` validado na interface e em testes (`recovery_request`/`recovery_confirm` + aviso honesto sem credenciais); aguarda chaves Brevo/WhatsApp |
| **PERFIL-002** | Perfil/Config | **`concluído e validado`** | Módulo completo de Páginas (`c662905/pages.mjs` + publicação como Página + `/paginas/`) integrado à seção **Minhas páginas** em `/configuracoes/#paginas` com ACL (`owner`/`admin`/`mod`) |
| **PERFIL-003** | Perfil/Config | **`concluído e validado`** | `/configuracoes/` unificado com barra de navegação sticky (`.set-nav`), `@`, contato E.164, privacidade (`c662905`: comentários, stories, aprovar seguidores), avisos por tipo, 2FA TOTP, idiomas, páginas, aparência Pantone e LGPD (`Baixar meus dados`) |
| **SEGURANÇA-001** | Segurança | **`concluído e validado`** | `scrypt` assíncrono `N=65536` (`session.mjs`) com upgrade transparente no login (bcrypt legado e `scrypt N=16384`) |
| **SEGURANÇA-002** | Segurança | **`concluído e validado`** | TOTP RFC 6238 (anti-replay, janela ±1) + 8 códigos reserva de uso único + renovação (`totp_recovery_regenerate`) + etapa `login_2fa` |
| **SEGURANÇA-003** | Segurança | **`concluído e validado`** | Rate-limit em memória (`throttle.mjs`) em `register`, `login`, `login_2fa`, `recovery_*`, ações autenticadas e limite concorrente de envios grandes (`2/conta`, `16/total`) |
| **SEGURANÇA-004** | Segurança | `em desenvolvimento` | Motor de códigos OTP de 6 dígitos (TTL 10 min, uso único, HMAC-SHA256, 5 tentativas, cooldown 60s, não-enumeração) testado; aguarda credenciais de envio |
| **SEGURANÇA-005** | Segurança | **`concluído e validado`** | HTTPS, cookies `HttpOnly`/`SameSite=Lax`/`Secure`, sessão deslizante 30 dias, revogação de outros aparelhos em `password_change`/`totp_*` e rotação de sessão em `contact_update` |
| **SEGURANÇA-006** | Segurança | `em desenvolvimento` | Notificação de alteração de senha e entrada em aparelho novo no Maracá, push, `securityLog` e e-mail (Brevo quando configurado) implementados |
| **Módulo 8** | Privacidade/LGPD | `em teste/homologação` | Base `c662905` (`lgpd.mjs`: aceite obrigatório de Termos/Privacidade, exportação de dados art. 18, consentimento sensível art. 11, expurgo automático 30 dias) preservada e testada (`tests/opy/lgpd.mjs`); aguarda revisão jurídica final |

---

## 3. Evidências de testes (Módulo 9)

1. **Exportação estática (`etnias-php:8.3 php scripts/export-opy-preview.php`):**
   - **31 páginas estáticas exportadas** sem banco nem mídia privada.
2. **Suíte automatizada completa (`tests/opy/*.mjs`, container isolado `casa-opy:local` com `--network none`):**
   - `node --check` aprovado em `scripts/opy-preview-server.mjs`, todos os módulos `preview/server/*.mjs`, `preview/middleware.js` e assets `preview.js`, `admin.js`, `i18n.js`.
   - **30/30 arquivos em `tests/opy/*.mjs` aprovados (`0` falhas):** `admin.mjs`, `calls.mjs`, `chat-races.mjs`, `chat.mjs`, `communities-links.mjs`, `communities.mjs`, `community-integration.mjs`, `correcoes-gerencia.mjs`, `etnia.mjs`, `extras.mjs`, `groupcalls.mjs`, `i18n.mjs`, `import-legacy.mjs`, `legacy-media.mjs`, `lgpd.mjs`, `limite-envios.mjs`, `live.mjs`, `local-store.mjs`, `mentions-community-chat.mjs`, `pages.mjs`, `pagina-publica.mjs`, `privacidade.mjs`, `push.mjs`, `recovery.mjs`, `saberes-mercado.mjs`, `security.mjs`, `share.mjs`, `storage-tools.mjs`, `transcode.mjs` e `v17-onda1.mjs`.
3. **Validação E2E no navegador real (`https://homolog.179-66-136-125.sslip.io`):**
   - **0 erros de console** e **0 violações de CSP** em `/entrar/`, `/` e `/configuracoes/`.
   - Alternância Modo Claro ↔ Modo Escuro pelo botão **Sol/Lua** (`#welcome-theme-toggle`) validada em `/entrar/` com contraste preservado.
   - Botão *"Esqueceu sua senha? Recuperar senha por e-mail ou WhatsApp"* validado abaixo de `Entrar` com canais E-mail e WhatsApp.
   - Botão Google confirmado oculto (`googleEnabled: false`).
   - Cadastro real (`teste_c662905`) com aceite de Termos + DDI E.164 (`+5511988776655`), feed `/` com cabeçalho/botão `+`/enquete da base `c662905` em Pantone Claro e Escuro, e `/configuracoes/` unificado (`.set-nav`, Privacidade `c662905`, Avisos, 2FA, Contato E.164, Idioma e país, Minhas páginas e LGPD) validados com HTTP 200.
