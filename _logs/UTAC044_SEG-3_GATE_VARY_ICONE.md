# UTAC 044 · SEG-3 · Frentes B, C e E (23/12/2026)

- **B (A3):** `scripts/gerar-entrar-bundle/package-lock.json` é agora a 8.ª fonte com sha256 no cabeçalho de `preview/entrar.js` e `entrar.css`, no gerador e no gate. Bundles regenerados: o corpo não mudou, só o cabeçalho. Teste com commits soltos: lock alterado reprova (exit 1, «package-lock.json mudou»); com o lock certo, o limite passa.
- **C (A7):** `Vary: Accept` em todas as imagens negociáveis de `/assets/opy/`: PNG, WebP e 304. Provado contra o servidor real; o `opy.css` continua sem ele.
- **E:** `apple-touch-icon.png.webp`, 180×180, qualidade 90: 3 746 B contra 13 512 B do PNG. Sem mudança no HTML. Gerado com o ImageMagick 7.1.2, porque o `sharp` não está em `preview/node_modules`, ao contrário do que o spec dizia.

Mutação 2/2 RED (Vary retirado; lock retirado da lista do gate).

**Correção depois do 1.º CI (PR #118):** o `unit` reprovou porque `scripts/export-opy-preview.php` copia `/assets/opy/` por lista e o WebP novo não estava lá: em produção continuaria a sair o PNG. Localmente o teste passava porque o ficheiro tinha sido copiado à mão para o `dist`. Acrescentado o nome à lista. Este ficheiro não constava das autorizações do spec; é a alteração mínima para a frente E ter efeito.
