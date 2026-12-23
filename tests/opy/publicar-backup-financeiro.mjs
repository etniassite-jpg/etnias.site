// UTAC 043 (D-040-3): antes de publicar, o publicar.sh copia payments.sqlite e shipping.sqlite e pára se a cópia falhar.
// Corre o bloco REAL do publicar.sh em bash. Só o ssh e o docker são duplos: o ssh corre o comando neste computador e o
// docker traduz /data e /tmp para pastas de ensaio. O VACUUM INTO, o integrity_check e o sha256 são os verdadeiros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = readFileSync(new URL('../../deploy/opy/publicar.sh', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sqliteJs = script.match(/SQLITE_JS="\$\(cat <<'JS'\n[\s\S]*?\nJS\n\)"/)?.[0];
const bloco = script.match(/\nfor BANCO in payments shipping; do\n[\s\S]*?\ndone\n/)?.[0];
const px = p => p.replaceAll('\\', '/');

const DOCKER = `#!/usr/bin/env bash
[ "$1" = exec ] || exit 90; shift; [ "$1" = -i ] && shift; shift
[ -z "\${FALHA_DOCKER:-}" ] || exit 1
[ -z "\${DOCKER_MUDO:-}" ] || exit 0
a=(); for x in "$@"; do case "$x" in /tmp/opy-rollback-*) x="$ENSAIO/ctmp/\${x#/tmp/}";; *) x="\${x//\\/data\\//$ENSAIO/data/}";; esac; a+=("$x"); done
if [ "\${a[0]}" = cat ] && [ -n "\${CORTA:-}" ]; then head -c 100 "\${a[1]}"; exit 0; fi
if [ "\${a[0]}" = node ] && [ -n "\${INTEGRIDADE_RUIM:-}" ]; then "\${a[@]}" | sed "s/integrity_check=ok/integrity_check=row 1 missing/"; exit 2; fi
exec "\${a[@]}"
`;

function ensaio(t) {
  const dir = mkdtempSync(join(tmpdir(), 'opy-u043-'));
  const abertos = []; // fecham antes de apagar a pasta (no Windows um banco aberto impede o rm)
  t.after(() => { for (const db of abertos) db.close(); rmSync(dir, { recursive: true, force: true }); });
  for (const d of ['data', 'ctmp', 'bin', 'app/deploys/T1']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'bin/docker'), DOCKER, { mode: 0o755 });
  writeFileSync(join(dir, 'bin/ssh-falso'), '#!/usr/bin/env bash\nexec bash -c "$1"\n', { mode: 0o755 });
  return {
    dir, copia: n => join(dir, 'app/deploys/T1', `${n}.sqlite`),
    banco(n, linha) { // com a ligação aberta, a última linha vive só no -wal, como em produção
      const db = new DatabaseSync(join(dir, 'data', `${n}.sqlite`));
      db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE t (v TEXT)');
      db.prepare('INSERT INTO t VALUES (?)').run(linha);
      abertos.push(db);
    },
    corre(env = {}) {
      const sh = `set -euo pipefail\nexport PATH="$(cd "$ENSAIO/bin" && pwd):$PATH"\nSSH=(ssh-falso); APP="$ENSAIO/app"; STAMP=T1\n${sqliteJs}\n${bloco}\necho PUBLICARIA\n`;
      return spawnSync('bash', ['-s'], { input: sh, encoding: 'utf8', env: { ...process.env, ENSAIO: px(dir), MSYS_NO_PATHCONV: '1', ...env } });
    }
  };
}
const linhas = f => { const db = new DatabaseSync(f, { readOnly: true }); try { return db.prepare('SELECT v FROM t').all().map(r => r.v); } finally { db.close(); } };

test('o bloco existe, corre depois da cópia do community e antes de qualquer envio', () => {
  assert.ok(sqliteJs && bloco, 'blocos encontrados no publicar.sh');
  const i = script.indexOf(bloco);
  assert.ok(script.indexOf('backup /data/community.sqlite') < i && i < script.indexOf('rsync -az'));
});

test('os dois bancos vivos são copiados, incluindo o que só está no -wal', t => {
  const e = ensaio(t); e.banco('payments', 'pagamento-no-wal'); e.banco('shipping', 'envio-no-wal');
  const r = e.corre();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /PUBLICARIA/);
  assert.deepEqual(linhas(e.copia('payments')), ['pagamento-no-wal']);
  assert.deepEqual(linhas(e.copia('shipping')), ['envio-no-wal']);
  assert.deepEqual(readdirSync(join(e.dir, 'ctmp')), [], 'a cópia temporária no container é apagada');
});

test('banco ausente não impede a publicação e não deixa cópia vazia', t => {
  const e = ensaio(t); e.banco('payments', 'p');
  const r = e.corre();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /sem \/data\/shipping\.sqlite/);
  assert.equal(existsSync(e.copia('shipping')), false);
});

for (const mau of ['payments', 'shipping']) test(`${mau}.sqlite corrompido: nada é publicado`, t => {
  const e = ensaio(t);
  e.banco(mau === 'payments' ? 'shipping' : 'payments', 'bom');
  writeFileSync(join(e.dir, 'data', `${mau}.sqlite`), Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(8192, 0x5a)]));
  const r = e.corre();
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.match(r.stderr, new RegExp(`A cópia do ${mau}\\.sqlite falhou; nada foi publicado`));
  assert.doesNotMatch(r.stdout, /PUBLICARIA/);
});

test('cópia cortada (sha256 diferente), integrity_check a acusar, docker em erro ou docker mudo: nada é publicado', t => {
  const e = ensaio(t); e.banco('payments', 'p'); e.banco('shipping', 's');
  for (const env of [{ CORTA: '1' }, { INTEGRIDADE_RUIM: '1' }, { FALHA_DOCKER: '1' }, { DOCKER_MUDO: '1' }]) {
    const r = e.corre(env);
    assert.equal(r.status, 1, JSON.stringify(env) + r.stderr + r.stdout);
    assert.doesNotMatch(r.stdout, /PUBLICARIA/);
  }
});

test('a volta automática repõe o community.sqlite e nunca toca em payments nem shipping', () => {
  const volta = script.slice(script.indexOf('echo "Voltando para'));
  assert.match(volta, /cp \/b\/community\.sqlite \/data\/community\.sqlite/);
  const comandos = volta.split('\n').filter(l => !/^\s*(#|echo )/.test(l)).join('\n');
  assert.doesNotMatch(comandos, /payments|shipping|BANCO|\/b\/\*|\/data\/\*/, 'repor apagaria pagamentos confirmados na janela');
  assert.match(volta, /payments\.sqlite e shipping\.sqlite NÃO foram repostos[^\n]*deploys\/\$\{STAMP\}/, 'o log diz onde estão as cópias');
});
