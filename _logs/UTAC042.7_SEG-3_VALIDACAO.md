# UTAC042.7 — SEG-3: validação do construtor (antes × depois)

- **Data:** 2026-12-20, 07:07Z–07:30Z.
- **Provas:** em `C:\Users\Moltbot\utac042\u0427\out\`, fora do repo.

## 1. Browser, servidor local fresco, dados sintéticos, 1 conta `@example.invalid`, contexto isolado
| medida | ANTES: código de produção (aec83a62 = dace9c84), :8127 | DEPOIS: `a8272de0`, servidor fresco :8129 |
|---|---|---|
| `#community-error` em `/` | «root.querySelector is not a function» (3/3) | **null** |
| `#story-list` | «Carregando stories…», 0 pills | «+ Seu story · Compartilhe o primeiro story…», 1 pill |
| `#preview-feed article` | **0** | **30** |
| `#community-connection` | «Conexão indisponível · tente atualizar» | null. O rail mostra «Comunidades para você · Para participar…» |
| rotas com sessão sem erro | **0/10** | **10/10** (`/ /grupos/ /perfil/ /chat/ /eventos/ /mercado/ /notificacoes/ /configuracoes/ /salvos/ /guardiao/`) |
| exceções na página | o TypeError, apanhado pelo `refresh()` | 0. O `initScript` regista `error` e `unhandledrejection` |
| `aria-label` do link de mensagens | não pintado, porque o render aborta antes | «Mensagens», ou seja, o `paintUnread` correu sobre o elemento real |
| capturas | `antes-8127.png` | `depois-a8272de0-8129.png` |

Notas:
- Nos dois estados aparecem 2 × 404 na consola durante a sonda por iframes. Não aparecem no log do servidor, não mudam com o fix e não foram investigados.
- Contagem > 0 (balão «1»): coberta pelo teste unitário (`a chamada REAL de render() … 1 → 0`) e pelo caso C3 do validador.

## 2. Suíte completa — `node --test tests/opy/*.mjs` (HI1 do 042.6: corrida desta vez)
- **Local (Windows), `a8272de0`, 07:07Z–07:09Z:** 336 testes. 321 pass, **6 fail**, 8 todo (UTAC037, já existiam), 1 skip. Saída em `out/suite-completa.tap`.
- **A/B dos 6 ficheiros com falha, cada um isolado, base `dace9c84` (`wt-utac042.7-base`) contra fix** (`out/ab-6-ficheiros.txt`):

| ficheiro | base dace9c84 | fix a8272de0 | causa |
|---|---|---|---|
| fotogravos.mjs | 0/1 | 0/1 | EPERM ao apagar o tmp (Windows) |
| multistore-full-e2e.mjs | 0/1 | 0/1 | EPERM no tmp e input do ffmpeg |
| payments-v2.mjs | 1/2 | 1/2 | EPERM no tmp |
| shipping-multistore.mjs | 0/1 | 0/1 | EPERM no tmp |
| video-pipeline.mjs | 3/4 | 3/4 | ffmpeg: síntese libx264 8K falha |
| uxfix.mjs | **24/24** | **24/24** | o 503 da corrida completa é intermitente: registo «Não foi possível acessar a comunidade agora» com carga em paralelo |

As falhas locais são as mesmas antes e depois. São do ambiente Windows e não deste UTAC.

- **CI do PR #28** (Linux, runs 50594867769 / 50594867764): **lint ✅ build ✅ unit ✅ gate-baseline ✅**. Estes são os 4 obrigatórios, e o `unit` é a suíte completa.
- O `audit` ❌ já falhava antes: também falha em `aec83a62` (main, run 50579296304) e nos runs do 042.5. Fica fora deste UTAC (036.3).

## 3. Cache / service worker depois do deploy
- O `?v=` do `preview.js` é o md5 do conteúdo, calculado no export (`export-opy-preview.php:120-132`). O fix muda o conteúdo e por isso o URL. O SW (`opy-shell-v62`) guarda por URL, logo o ficheiro novo entra como *miss* e vem da rede.
- As páginas são *network-first* com 4 s de tolerância. Com rede mais lenta do que isso, o HTML antigo em cache ainda pode carregar o JS antigo uma vez. O C5 do validador confirma este ponto de forma independente.
