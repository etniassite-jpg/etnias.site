# UTAC 042.1 — SEG-1 (PREPARADO, não aberto): bundle e code-splitting do `/entrar/`

Estado: **preparado** durante o UTAC 042.2.1 (R18-4: «preparado agora»). Não abre antes do fecho
formal do 042.2 (`_logs/UTAC042.2_SEG-5_FECHO.md`). Nada do 042.1 foi tocado: nenhum ficheiro do
bundle, nenhum commit, nenhum deploy.

## 1. Números de partida (com a fonte de cada um)

| Métrica | Valor | Fonte / quando |
|---|---|---|
| `/entrar/` transferido | **301,7–316,7 KiB**, 13 pedidos | 042 Frente A §A.2 (produção, Chrome, cache fria); 042.2 §D.3 confirma 302/317 KiB com o código de `main` |
| `/entrar/` LCP | **3 544 ms** (FCP = LCP) | 042 SEG-2 / Frente A (produção); 042.2 §D.3 re-mediu **3 636 ms** |
| `preview.js` | 385 521 B (blob de `main`); 117 KiB em zstd | `git cat-file -s`; 042 SEG-3 §1 |
| `preview.css` | **524 363 B** (blob de `main`), 5 466 linhas | `git cat-file -s HEAD:preview/preview.css` (19/12, 042.2.1) |
| teto do servidor Node | `STATIC_CACHE_MAX_FILE_BYTES = 524 288` | `scripts/opy-preview-server.mjs:23`; acima disso `:351` → `sendFile` sem `compressText` |
| compressão em produção | o **Caddy** comprime o `preview.css`: zstd **113 421 B**, gzip **110 031 B**, identity 538 623 B | `curl -H 'Accept-Encoding: …'` às ~04:48Z de 19/12 (ver a nota de deriva abaixo) |

**Correção da premissa «preview.css 530 KB acima do teto»:**
- Em `main`, o ficheiro tem 524 363 B, **75 B acima** do teto. Os ~530 KB são o tamanho no checkout
  Windows com CRLF (529 829 B).
- O teto só decide se o **Node** comprime. Em produção, quem comprime é o Caddy, à frente do Node.
- O FCP local de ~5 s (042.2 §D.6, pendência 4) é portanto um efeito do **loopback sem Caddy**. Não se
  transfere tal e qual para produção.
- O 042.1 tem de medir os dois caminhos em separado.

**Nota de deriva (19/12, 04:22–04:48Z):** às 04:48Z produção servia de novo o branch
`fix/dockerfile-docs-realtime`:
- `preview.js?v=27e9e8291e`: 404 935 B, CRLF, sem CTA, com autoplay;
- `preview.css`: 538 623 B = o blob do branch (533 091 B) mais um CR por linha (5 532 linhas).

Os números do 042.1 só valem medidos sobre o código de `main` em produção. **Re-medir no SEG-1 real,
depois de confirmar o que está no ar** (comparar `preview.js?v=`, tamanho e CR com o blob de `main`).

## 2. Alvos (aprovados no 042, SEG-3 §E.5 item 1)

| Alvo | Fase 1 | Fase 2 |
|---|---|---|
| `/entrar/` transferido | **≤ 120 KiB** | **≤ 50 KiB**, só com página dedicada (com o shell atual sobram ~75–91 KiB sem `preview.js/css`: fontes, ícones, opy.css, logo, HTML) |
| LCP `/entrar/` (produção) | **< 2 500 ms** | — |

## 3. O que o 042.1 vai ter de decidir (R18 a formular na abertura)

1. Ferramenta de split: Vite/esbuild ou *split* manual por rota.
2. CSS crítico inline e o resto do `preview.css` adiado, ou um CSS dedicado ao `/entrar/`.
3. Minificar `preview.css`/`preview.js` no `export-opy-preview.php`. Mexe no build que o 042.2 acabou de
   estabilizar (os `.webp` e os mp4 entram no export).
4. Subir o teto `STATIC_CACHE_MAX_FILE_BYTES` ou deixar a compressão só com o Caddy. Só afeta o local,
   ver §1.
5. Página dedicada para a fase 2 (≤ 50 KiB): entra no 042.1 ou num derivado próprio?

## 4. Dependências e riscos conhecidos

- **Deriva de produção** (trilha concorrente a publicar por SSH): sem a regra «só `main` publica»
  (opção (a), pendência de processo), qualquer medição em produção pode medir o branch errado.
  O SEG-1 real começa por verificar o que está servido.
- 042.0 (instrumentação) e 042.3 (polling) vêm depois do 042.1, pela ordem aprovada.
- RUM/analytics ficam fora (042.5, LGPD).
