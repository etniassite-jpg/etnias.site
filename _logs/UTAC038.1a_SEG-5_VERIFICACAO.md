# UTAC 038.1a — SEG-5 (VERIFICAÇÃO) — 2026-12-19

HEAD verificado: `394c2f51` (branch `feat/utac038.1-release`, PR #24).

## gate-baseline
`bash scripts/gate-baseline.sh` → **23 ok / 0 FALHOU** ("gate-baseline: tudo dentro dos limites.").
Inclui os 14 checks do 042.1 (bundle do /entrar/, blobs, CTA, webp/vídeo) e os 9 do 042.4 (polling 15/30 s,
gpoll 30 s com WS, refresh 30 s, guardas isConnected, backoff do pusher).

## Suite (por ficheiro; 71 ficheiros, 4 em paralelo)
**325 testes · 299 pass · 19 fail** — `_logs/UTAC038.1a_suite-triagem.txt`.

### Ambiente (9) — não são regressões
| ficheiro | causa |
|---|---|
| events.mjs, feed-bar-campaigns.mjs, jobs.mjs, security.mjs | EBUSY unlink `payments.sqlite*` (Windows) |
| fotogravos.mjs, multistore-full-e2e.mjs, payments-v2.mjs, shipping-multistore.mjs | EPERM rmSync temp (Windows) |
| transcode.mjs | ffmpeg/ffprobe ausente — "vídeo deveria encolher: 8988158 vs 8988158" |

### Reais remanescentes (declaradas, NÃO verdes)
| ficheiro | teste | nota |
|---|---|---|
| homologacao.mjs | evento nasce pendente / criador apaga; webhook de pagamento | `Evento não encontrado.` (rota de eventos de membro) e TypeError no webhook |
| mega-utac4.mjs | mercado 10 fotos; eventos (membro cria pendente…); pagamentos (Pix/cartão/webhook) | três features do release não reconciliadas no módulo |
| uxfix.mjs | A1/P1-2 (meta com 2 canais), C4/P2-8 (nomes acessíveis, paintUnread), A2 (admins/roster de conta em exclusão) | `preview.js`/`/entrar` do merge ficaram com o lado da main |
| ronda3.mjs | F5 (staff global em comunidade privada), F4b (foto de perfil de conta em exclusão) | F5 é conflito semântico com o portão de aprovação de comunidade nova da main — **escalado (R18 #4)**, não decidido |

## Prova do R18 A′
- ad-hoc (16 asserções, 5 casos do spec) — PASS.
- `tests/opy/extras.mjs` 6/6 · `tests/opy/admin.mjs` 7/7 · `tests/opy/core-security.mjs` 12/12.
- `tests/opy/comment-media.mjs` 1/1 · `tests/opy/correcoes-gerencia.mjs` 1/1 · `tests/opy/chat.mjs` 13/13 pass (2 todo).

## Git
- `MERGE_HEAD` consumido nos dois merges (`ee90d59b`, `c2d755d8`); sem marcadores de conflito em `preview/`, `scripts/`,
  `tests/`, `public_html/`.
- `extras.mjs` byte-a-byte igual a `origin/main`; `phpMailer_config.php` idem.
