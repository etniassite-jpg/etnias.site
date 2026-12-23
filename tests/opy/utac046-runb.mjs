// UTAC 046 — RUN B. O comportamento (donos, portão, sshd) prova-se em scripts/utac046-runb/ensaio-*.sh, como root num runner.
// Aqui ficam as regras que têm de continuar verdadeiras no repo depois de os scripts temporários saírem da main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('todos os rsync do publicar.sh entregam os ficheiros como root:root', () => {
  const envios = ler('deploy/opy/publicar.sh').split('\n').filter(l => !l.startsWith('#') && /\brsync -a/.test(l));
  assert.equal(envios.length, 2);
  for (const l of envios) assert.match(l, /\brsync -a\w* --chown=root:root /);
});

test('o rsync da gaiola tem limite de inatividade e limite total', () => {
  const g = ler('deploy/opy/gate-deploy.sh');
  assert.match(g, /\n  args=\(\/usr\/bin\/rsync --server .* --no-devices --no-specials --timeout=\d+ \/in\/\)\n/);
  assert.match(g, /\n  timeout -k \d+ \d+ chroot "\$JAIL" "\$\{args\[@\]\}"; rc=\$\?\n/);
  assert.equal(g.match(/^\s*chroot /gm), null);
});
