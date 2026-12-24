# UTAC 053 · B — Abertura vira convite; publicações fora da tela não custam (24/12/2026)

Base `1bae2f08`. Medido em local, Chrome sem janela, dados sintéticos. Nada foi medido em produção.

## 1. O que mudou

- **Convite** (`preview.js`, `initOpeningVideo`): faixa pequena sob o cabeçalho, uma vez por dia. Sai aos 5 s ou ao rolar. O rato
  ou o foco param o relógio; ao sair, ele recomeça. O `<video>` só é criado no toque, em tela cheia e com o foco no botão de fechar.
- **Cartões** (`preview.css`): `content-visibility:auto` nas publicações, só onde o navegador segura a rolagem
  (`overflow-anchor`; o Safari fica como estava). Com o menu `⋯` ou a bandeja abertos, o cartão deixa de cortar: por `:has()` e,
  nos navegadores sem ele, pela classe `menu-aberto`.
- **Altura real**: o navegador guarda a de cada cartão já visto (`auto`). Quando o feed se refaz, o `preview.js` passa a altura do
  cartão antigo ao novo (`--card-height`).
- `entrar.js` e `entrar.css` regenerados pelo gerador, que não mudou: sem isso o `gate-baseline` reprova (2 limites, medido).

## 2. Provas

| O que se provou | Resultado |
|---|---|
| `tests/opy/utac053-abertura.mjs` | 11 de 11 (antes 2 de 11) |
| Mutações: repor cada defeito e ver o teste falhar | 16 de 16 |
| Tamanho do convite (390×844) | 370×56 px, 6 % da tela; no computador, 2 % |
| Saltos de layout com o convite a entrar e a sair | 0 |
| Menu `⋯` que sai 64 px do cartão (75 no computador) | inteiro; sem a saída, cortado |
| Bandeja que sai 199 px do cartão | inteira; sem a saída, cortada |
| Altura de 5 cartões depois de saírem da tela | igual à real, em telemóvel e computador |
| Salto ao carregar mais publicações | 0 px, igual à `main` |
| `preview.js` / `preview.css` no git | 399 976 B / 529 343 B (tetos 400 000 / 530 000) |

**Defeito apanhado a meio:** com a primeira versão, carregar mais publicações fazia a tela saltar 3013 px, com os 11 testes verdes.
O feed troca todos os cartões e o navegador esquecia as alturas. Está corrigido e com teste.

**Toque até à pintura** (telemóvel, CPU 4x, mediana de 3, uma ronda por lado): menu da publicação 136 → 72 ms, fechar o menu
192 → 120, abrir o menu 264 → 232, curtir 224 → 200. Abrir o menu e curtir continuam acima da meta de 150 ms: Frente C.

**Suíte completa:** as falhas que não são `TODO` existem também na `main` ou vêm do espaço em `Projeto Etniais` (`stickers.mjs` e o teste
do vídeo passam num caminho sem espaço). O teste do `gate-baseline` lê o commit, por isso só passa depois dele.

## 3. Diferenças em relação ao enunciado

| Enunciado | O que ficou | Porquê |
|---|---|---|
| Ler `offsetHeight` ao fim de desenhar cada cartão | Ler só quando o feed se refaz | Um cartão que ainda não apareceu mede o valor provisório, e ler 30 seguidos força o layout que se quer evitar |
| `contain-intrinsic-size: auto var(--card-height, 500px)` | `0 auto 500px`, e outra regra para quem tem `--card-height` | O teste exige a primeira forma; a segunda desconta a margem interna do cartão |
| Fechar aos 5 s só pelos eventos | Eventos e confirmação de `:hover`/`:focus-within` ao fim | O rato pode sair com o foco do teclado ainda no convite |
| `touchstart` ou `click` | Só `click` | `touchstart` abriria o vídeo a quem começa a rolar em cima do botão |
| Manter `openingLaunched` e `openingPending` | Saíram | Serviam para esperar pelos dados; a variante do vídeo decide-se agora no toque |
| Commit com 3 ficheiros | Mais `entrar.js`, `entrar.css` e este log | Sem os dois primeiros o CI reprova |

## 4. Por fechar

- O ramo ainda não pode ir para a `main`: `tests/opy/utac053-sw.mjs` corre no CI e tem 7 testes vermelhos até à Frente E.
- As imagens dos cartões passam a carregar mais perto da tela. Falta ver o efeito ao rolar depressa num telemóvel real.
- Validação adversarial por outro agente: Frente F.
