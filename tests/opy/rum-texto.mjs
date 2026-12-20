// UTAC 042.6.1 (validador R1, regra L6) — o texto não pode prometer mais do que o código faz. O POST /api/rum passa pelo
// registo técnico do servidor (IP + horário, poucos dias) e a linha guarda dia + hora cheia: nesse período os números são
// pseudónimos, não anónimos. Nem a /privacidade/ nem o aviso podem dizer que «não se ligam a você».
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ler = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('/privacidade/#desempenho: diz que guarda dia e hora, chama os números de pseudônimos e não promete anonimato', () => {
  const li = ler('preview/legal.php').match(/<li id="desempenho">[\s\S]*?<\/li>/)?.[0] || '';
  assert.match(li, /hora cheia/);
  assert.match(li, /pseudônimos/);
  assert.doesNotMatch(li, /não se ligam a você|anonimizad|anônimos? e/i);
});

test('aviso e interruptor: não dizem «sem identificar você»', () => {
  assert.doesNotMatch(ler('preview/rum.js'), /sem identificar você/);
});
