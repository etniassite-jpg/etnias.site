// UTAC 042.6.1 (validador R2, regra L6) — a /privacidade/ diz onde retirar o consentimento também a quem não tem conta
// (Configurações exige conta; o /entrar/ tem o interruptor no rodapé).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('/privacidade/#desempenho: diz como retirar sem conta', () => {
  const li = readFileSync(new URL('../../preview/legal.php', import.meta.url), 'utf8').match(/<li id="desempenho">[\s\S]*?<\/li>/)?.[0] || '';
  assert.match(li, /sem conta, no rodapé da página de entrada/);
});
