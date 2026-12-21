# UTAC 042.7.7 — SEG-4: validador

Agente independente, 2 rondas, só leitura; mutações em cópias temporárias.

| ronda | commit | veredito |
|---|---|---|
| 1 | `7102f23a` | diff correto; reprovado como fecho até o alcance da guarda ficar declarado e o teste apertado |
| 2 | `168e21ba` | **aprovado** |

## Ronda 1

- **Script da guarda contra o repositório real:** ponta da `main` → passa; `2cfb7ba8` e `97c1c8d4` → recusados; origem inexistente → recusa.
- **Alcance:** a guarda vale para os runs criados a partir do merge. Os textos passaram a dizê-lo.
- **Teste (médio):** 10 mutantes contornavam a guarda sem lhe tocar (job novo, `env`, `defaults`, `concurrency`…). O teste passou a fixar essa estrutura.
- **Menores:** entre a guarda e o `publicar.sh` passam cerca de 10 s, sem recuo possível só com Actions, por causa da `concurrency`; relançar um run para repor a produção deixa de servir, usa-se *Run workflow*.

## Ronda 2

- Os 10 mutantes da ronda 1: todos apanhados. A guarda não mudou entre os dois commits.
- 10 mutantes novos: 5 apanhados, 5 sobrevivem. Três são menores e exigem edição deliberada (chaves YAML entre aspas, download dentro do passo da chave); dois são informativos e não causam recuo. Ficam por tratar: quem pode editar o YAML também pode editar o teste.
