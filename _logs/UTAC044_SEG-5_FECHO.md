# UTAC 044 · SEG-5 · Fecho (23/12/2026)

**Estado:** fechado com a integração deste documento na `main`. Produção = `42fc0c67`.

## Estado por frente

| Frente | Resultado | Detalhe |
|---|---|---|
| A · INP do `/guardiao/` | trocas de tela: p95 752 → **72 ms**. Controlos do mapa: 656 → **344 ms**, acima do alvo de 200 (D-044-1) | SEG-2 |
| B · lock do gerador no gate (A3) | feito | SEG-3 |
| C · `Vary: Accept` nas imagens (A7) | feito | SEG-3 |
| D · página inicial com sessão (A9) | **não medida** (D-044-2) | abaixo |
| E · `apple-touch-icon` em WebP | feito: 13 512 → 3 746 B | SEG-3 |
| F · testes do PR #95 | feito: 10 testes; fecha D-046-10 | SEG-4 |
| Validador | aprovado com ressalvas. Os 2 defeitos de código que achou foram corrigidos e testados, sem 2.ª validação | SEG-5_VALIDADOR |

As medições da frente A são locais, com CPU 4x e dados sintéticos. Nenhuma foi feita num telemóvel.

## Merge

PR #118 integrado em 2026-12-23T09:00:52Z, commit `42fc0c67`, com os 9 checks obrigatórios verdes e sem usar o bypass. A árvore do merge é igual à do commit que o CI validou (`9ade4cd3`).

## Deploy

Run 51292914874 (`workflow_dispatch`), CI verde sobre `42fc0c67`, aprovado no environment `production` e publicado entre 09:08:43Z e 09:10:37Z. **Produção = `main` = `42fc0c67`.** O teste de fumaça passou à 1.ª tentativa.

| Verificação pública | antes (`ba39540d`, 09:04Z) | depois (`42fc0c67`, 09:11Z) |
|---|---|---|
| `/api/health` | `ba39540d` | `42fc0c67` |
| `apple-touch-icon.png` com `Accept: image/webp` | PNG, 13 512 B, sem `Vary: Accept` | WebP, 3 746 B, com `Vary: Accept` |
| `apple-touch-icon.png` com `Accept: image/png` | sem `Vary: Accept` | PNG, 13 512 B, com `Vary: Accept` |
| a mesma imagem, resposta 304 | sem `Vary: Accept` | com `Vary: Accept` |
| `sw.js` | v85 | v88 |
| `guardiao-map.js` | igual ao blob de `ba39540d` | igual ao blob de `42fc0c67` |

Foi o primeiro deploy com a cópia de `payments.sqlite` e `shipping.sqlite` (PR #113): as duas com `integrity_check=ok` e sha256 igual. A D-040-3 continua aberta no registo, para o fecho do UTAC 043.

O `/guardiao/` pede sessão, por isso o INP não foi medido em produção.

Este documento entra na `main` depois do deploy, porque o `deploy.yml` só publica a ponta da `main`. Por isso a `main` fica à frente da produção, só em documentos.

## A9: tamanho da página inicial com sessão

**Não medida nesta sessão** (D-044-2). Para medir, com sessão iniciada em etnias.site: abrir a consola (F12), Ctrl+Shift+R, esperar 10 segundos sem rolar a página e colar:

```js
await (async()=>{const n=performance.getEntriesByType('navigation')[0],t=[n,...performance.getEntriesByType('resource')],b=t.reduce((s,e)=>s+e.transferSize,0),z=t.filter(e=>!e.transferSize).length,c=(await(await fetch('/api/health')).json()).commit;return `A9: ${b} bytes (${(b/1024).toFixed(1)} KiB) | ${t.length} pedidos, ${z} a zero | commit ${c}`})()
```

O Ctrl+Shift+R é obrigatório. Num recarregamento normal, o service worker responde com a cache e o `transferSize` é 0. Medições de teste:

| Onde | forçado | normal |
|---|---|---|
| local, com sessão sintética | 1 055 759 B | 54 014 B |
| produção, sem sessão (`ba39540d`) | 123 512 B | 17 371 B |

O valor local não serve de resposta, porque os dados são sintéticos. O comando do enunciado dava os mesmos números, mas falha se a app tiver mudado o endereço da página.

## Dívida

- **Abertas:** D-044-1 (`+` e `−` do mapa), D-044-2 (A9), D-044-3 («Denunciar» mostra o conteúdo mais tarde), D-044-4 (partilha de recorde do Turiawara) e D-046-16 (Run B na VPS por aplicar).
- **Fechadas:** D-046-8 e D-046-10.
