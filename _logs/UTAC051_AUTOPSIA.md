# UTAC 051 · Frente A · Autópsia arquitetural do carregamento (24/12/2026)

Base: `1f76178b` (`origin/main`). O código de `preview/`, `public_html/`, `scripts/` e `deploy/` é igual
ao que está em produção (`998ce75e`): zero ficheiros de diferença. Nenhum código foi alterado.

> **Nota de origem.** O enunciado da sessão 2 dava este documento como já escrito. Não existia em git nem
> em disco: só havia notas de trabalho. Foi escrito agora, com os números das notas voltados a medir.

## 1. O que a home carrega

| Tipo | Ficheiros | Bruto | Em produção (zstd 3) | Minificado + zstd 3 |
|---|---|---|---|---|
| CSS (bloqueia o desenho) | 5 | 651 KB | **137 KB** (`preview.css`: 109) | 121 KB |
| JS | 19 (1 síncrono, 18 `defer`) | 829 KB | **265 KB** (`preview.js`: 121) | 214 KB |

KB = 1000 B. Fonte: `out/estatico.json`. A compressão zstd 3 foi calibrada contra o `preview.css` servido
em produção (111 923 B). Produção comprime no Caddy com zstd ou gzip; **não serve Brotli**.

`preview.css` nasceu em 07/11/2026 com 32 KB e chegou a 528 KB em 190 commits. O maior salto foi de
161 KB, em `4f896929` (30/11). A purga conservadora por rota deixa 2 623 das 4 501 regras na home.

## 2. Quem depende de quem

Análise sintática (acorn) dos 19 scripts da home, por símbolo, com verificação de guardas:

- `preview.js` é o centro: 8 scripts dependem dele e ele depende de `ui`, `payments-ui`, `shipping-ui`,
  `video-uploader` e `realtime`.
- **Há três dependências circulares.** `preview.js` usa símbolos de scripts que só carregam depois:

| Usa | Declarado em | Onde | Risco |
|---|---|---|---|
| `liveUi` | `live.js` | `render()`, linha 2498, **em todo desenho** | **falha hoje** (ver §3) |
| `liveBlock` | `live.js` | linha 936, publicação com live ativa | falha se houver live no feed |
| `OpyVideos.grid` | `videos.js` | linha 2686, grade de vídeos | falha no primeiro desenho dessa vista |
| `openLiveViewer` | `live.js` | só em clique | baixo |
| `OpyCreator` | `creator.js` | com guarda `?:` | nenhum |

## 3. Defeito encontrado: em rede lenta o feed não desenha

`ReferenceError: liveUi is not defined`, em `render` (`preview.js:2498`), chamado por `refresh`
(`preview.js:3160`). Se a resposta de `/api/community` chega antes de o `live.js` executar, o desenho
aborta: a API respondeu 200, mas o ecrã fica com **zero publicações** e o aviso «Falha ao desenhar a
tela · recarregue a página».

- Em 3G simulado (1 Mbps, 300 ms, cache vazia): falhou em todas as cargas do teste dirigido.
- **Não recupera sozinho**: 61 s depois continua sem publicações.
- O código está assim desde 08/11/2026 (`c8d9976c`).
- É independente das otimizações, mas condiciona-as: **adiar scripts sem corrigir isto leva a falha a
  todas as redes.** Fica como D-051-1.

## 4. O que cobre a home

- **Tela de abertura** (`#opy-opening-splash`): ecrã inteiro, aparece em **todo** carregamento de `/`
  até a pessoa a desativar. Fecha com «Pular» ou sozinha ao fim de 8 s.
- **Banner RUM**: só para quem ainda não respondeu. É criado pelo `rum.js`, o sétimo script `defer`.

As medições do UTAC 050 e da sessão 1 usaram contas novas: mediram a abertura e o banner, não o feed.
O toque do arnês caía num botão tapado pela abertura, e daí vêm os 1,2–2,3 s. **Esse número não é o INP da
home em uso normal.** Ver `UTAC051_CENARIOS.md`.

## 5. Restrições que qualquer fase tem de respeitar

| Restrição | Consequência |
|---|---|
| CSP `style-src 'self'; script-src 'self'`, sem nonce nem hash (`buildCsp`) | `<style>` inline, `<script>` inline e `onload=` são bloqueados. CSS crítico só em ficheiro |
| `scripts/vigia-producao.sh` compara `preview.js` e `preview.css` servidos com o blob do git, byte a byte | Minificar no build faz a vigia dizer DIVERGENTE. Tem de mudar no mesmo PR |
| `gate-baseline`: `preview.js` 399 692 de 400 000 B; `preview.css` 527 871 de 530 000 B | Só cabem mais 308 B no `preview.js` |
| O bundle do `/entrar/` guarda o sha de `preview.js`, `preview.css`, `opy.css`, `i18n.js`, `theme.js` e do ramo `entrar` do `page.php` | Mexer num deles obriga a regenerar `entrar.js` e `entrar.css` |
| O build é PHP (`export-opy-preview.php`), sem passo Node; `deploy/**`, `tests/**` e workflows pedem assinatura | Minificar exige ferramenta nova no build e assinatura do operador |
| `theme.js` é síncrono de propósito | Aplica o tema antes do primeiro desenho; com `defer` haveria clarão no modo escuro. São 1,4 KB: **não mexer** |

## 6. Como repetir

Ferramentas fora do repositório, em `C:\Users\Moltbot\utac051\tools`: `estatico.mjs` (pesos e purga),
`deps.cjs` (dependências), `erro2.cjs` (defeito do §3), `recupera.cjs` (recuperação) e `proxy.mjs` (rede).
