// UTAC 041 (dívida D-040-1): a contagem de pares assimétricos é a prova que o operador pediu antes de
// decidir a reparação. O teste monta um community.sqlite com o MESMO formato de produção (map_entries
// com collection 'friends'/'friendRequests', list_items 'accounts') e confere as contagens, a amostra
// sem PII (só fingerprints de 12 hex) e que abrir em readOnly não cria nem altera ficheiros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { contarAmizades, lerDoSqlite } from '../../scripts/opy-contar-amizades-assimetricas.mjs';

const ID = n => `id:00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('contarAmizades: pares assimétricos, contas acima de 200, duplicados e pedidos para já amigos', () => {
  const friends = {
    [ID(1)]: [ID(2), ID(3)],          // 1↔2 é mútuo; 1→3 é assimétrico (3 não tem 1)
    [ID(2)]: [ID(1)],                 // 2 fecha o par com 1
    [ID(3)]: [],                      // 3 existe, não tem 1
    [ID(4)]: [ID(5), ID(5), ID(4)],   // 4: duplicado de 5 e auto-amizade
    [ID(5)]: []                       // 5 não tem 4 (4→5 assimétrico)
  };
  const friendRequests = {
    [ID(3)]: [ID(7)],                 // 3 pediu... quer dizer: 7 pediu a 3
    [ID(1)]: [ID(2)],                 // pedido de 2 a 1 que JÁ é amigo (o caso que o aceite antigo apagava)
    [ID(9)]: [ID(9)]                  // pedido de si próprio + dono inexistente no mapa de friends
  };
  const estado = { friends, friendRequests };
  const out = contarAmizades(estado, {
    contasConhecidas: new Set([ID(1), ID(2), ID(3), ID(4), ID(5), ID(7), ID(9)])
  });

  assert.equal(out.contasComLista, 5);
  assert.equal(out.amizadesDirecionadas, 2 + 1 + 0 + 3 + 0, 'soma de todas as listas');
  assert.equal(out.paresMutuos, 1, 'só 1↔2 é par mútuo');
  assert.equal(out.paresAssimetricos, 2, '1→3 e 4→5 ficaram pela metade');
  assert.equal(out.paresAssimetricosSemConta, 0, 'os dois alvos têm conta');
  assert.equal(out.linhasInvalidas, 0);
  assert.equal(out.contasAssimetricas, 2, 'as contas 1 e 4 são as que têm amizade pela metade');
  assert.equal(out.duplicados, 1, 'o 5 repetido na lista de 4 conta uma vez');
  assert.equal(out.listasComDuplicados, 1);
  assert.equal(out.autoAmizade, 1, 'a conta 4 tem-se a si própria na lista');
  assert.equal(out.contasAcimaDoTeto, 0, 'nenhuma lista acima de 200 neste estado');
  assert.equal(out.pedidosTotal, 3);
  assert.equal(out.pedidosParaJaAmigos, 1, 'o pedido de 2 a 1 é para quem já é amigo');
  assert.equal(out.pedidosCruzados, 0);
  assert.equal(out.pedidosDeSiProprio, 1, 'o pedido de 9 a 9 não é um pedido cruzado');
  assert.equal(out.pedidosDeContaInexistente, 0);

  // Amostra sem PII: só fingerprints de 12 hex, nunca o id.
  assert.equal(out.amostraAssimetricas.length, 2);
  for (const par of out.amostraAssimetricas) {
    assert.match(par.de, /^[0-9a-f]{12}$/);
    assert.match(par.para, /^[0-9a-f]{12}$/);
  }
  // HMAC com chave efémera: quem conhece o id não consegue recalcular o fingerprint (achado 1 do validador).
  const sha = k => createHash('sha256').update(k).digest('hex').slice(0, 12);
  assert.notEqual(out.amostraAssimetricas[0].de, sha(ID(1)), 'o fingerprint não é o sha256 simples do id');
  assert.notEqual(out.amostraAssimetricas[0].para, sha(ID(3)));
  const texto = JSON.stringify(out);
  assert.equal(/id:00000000/.test(texto), false, 'a saída não leva nenhum id de conta');
  assert.equal(out.amostraPedidos.length, 1);
  assert.match(out.amostraPedidos[0].dono, /^[0-9a-f]{12}$/);
});

test('contarAmizades: lista acima de 200 é contada com o excesso somado', () => {
  const amigos = Array.from({ length: 230 }, (_, i) => ID(1000 + i));
  const friends = { [ID(1)]: amigos };
  const out = contarAmizades({ friends });
  assert.equal(out.contasAcimaDoTeto, 1);
  assert.equal(out.maiorLista, 230);
  assert.equal(out.excessoAcimaDoTeto, 30, '230 − 200');
  assert.equal(out.amostraAcimaDoTeto[0].amigos, 230);
  assert.match(out.amostraAcimaDoTeto[0].conta, /^[0-9a-f]{12}$/, 'conta acima do teto também sai como fingerprint');
  assert.equal(out.paresAssimetricos, 230, 'sem o outro lado no mapa, todas contam como assimétricas');
});

test('contarAmizades: par assimétrico com conta inexistente é contado à parte', () => {
  const friends = { [ID(1)]: [ID(2), ID(8)], [ID(2)]: [] }; // 8 não tem conta
  const out = contarAmizades({ friends }, { contasConhecidas: new Set([ID(1), ID(2)]) });
  assert.equal(out.paresAssimetricos, 2, 'o total inclui os dois');
  assert.equal(out.paresAssimetricosSemConta, 1, 'só 1→8 aponta para conta inexistente');
});

test('lerDoSqlite: lê map_entries em readOnly e não cria nem altera ficheiros (nada escrito)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-assimetria-'));
  const dbPath = join(dir, 'community.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE map_entries (collection TEXT NOT NULL, entry_key TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (collection, entry_key));
    CREATE TABLE list_items (collection TEXT NOT NULL, item_id TEXT NOT NULL, pos INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (collection, item_id));
    CREATE TABLE kv_root (key TEXT PRIMARY KEY, json TEXT NOT NULL);
  `);
  const ins = db.prepare('INSERT INTO map_entries (collection, entry_key, json) VALUES (?, ?, ?)');
  ins.run('friends', ID(1), JSON.stringify([ID(2)]));
  ins.run('friends', ID(2), JSON.stringify([]));
  ins.run('friendRequests', ID(2), JSON.stringify([ID(1)]));
  ins.run('friends', ID(3), '{json partido');
  const addAcc = db.prepare('INSERT INTO list_items (collection, item_id, pos, json) VALUES (?, ?, ?, ?)');
  for (const n of [1, 2]) addAcc.run('accounts', ID(n).slice(3), n, JSON.stringify({ id: ID(n).slice(3), name: 'x' }));
  db.close();
  // Conexão fechada limpa deixa -wal/-shm removidos; a leitura exige a conexão viva (como em produção).
  const keep = new DatabaseSync(dbPath);
  keep.exec("PRAGMA journal_mode = WAL; INSERT INTO kv_root (key, json) VALUES ('__teste__', '{}')");
  const antes = (await readdir(dir)).sort();
  const { estado, contasConhecidas, linhasInvalidas } = lerDoSqlite(dbPath);
  const out = contarAmizades(estado, { contasConhecidas, linhasInvalidas });
  assert.equal(out.linhasInvalidas, 1, 'a linha com JSON inválido é contada, não ignorada em silêncio');
  assert.equal(out.paresAssimetricos, 1, '1 tem 2 e 2 não tem 1');
  assert.equal(out.pedidosParaJaAmigos, 0, 'o pedido é de 1 a 2: 2 não tem 1 como amigo');
  assert.equal(out.contasConhecidas, 2, 'as contas vieram do list_items');

  // Tal como o medir-vps.yml: o script entra por stdin, com --amostra 0 ⇒ só contagens, nenhuma amostra.
  const script = readFileSync(new URL('../../scripts/opy-contar-amizades-assimetricas.mjs', import.meta.url));
  const correr = amostra => spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-', '--db', dbPath, '--amostra', amostra], { input: script, encoding: 'utf8' });
  const cli = correr('0');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /^RESUMO assimetria friends: pares_assimetricos=1 pares_sem_conta=0 .*linhas_invalidas=1$/m);
  const json = JSON.parse(cli.stdout.slice(cli.stdout.indexOf('{')));
  for (const k of ['amostraAcimaDoTeto', 'amostraAssimetricas', 'amostraPedidos']) assert.deepEqual(json[k], [], `--amostra 0 deixa ${k} vazia`);
  assert.doesNotMatch(cli.stdout, /"[0-9a-f]{12}"/, 'nenhum fingerprint na saída');
  // Controlo positivo: com --amostra 1 a amostra aparece, e muda a cada execução (chave efémera).
  const [x, y] = [correr('1'), correr('1')].map(r => r.stdout.match(/"[0-9a-f]{12}"/)?.[0]);
  assert.ok(x && y, 'com amostra 1 há fingerprints');
  assert.notEqual(x, y, 'fingerprints não se cruzam entre execuções');
  const depois = (await readdir(dir)).sort();
  assert.deepEqual(depois, antes, 'ler não criou nem removeu ficheiros no diretório do banco');
  assert.ok((await stat(dbPath)).size > 0, 'o banco continua no disco');
  keep.close();
});

test('lerDoSqlite: sem -wal/-shm recusa abrir (não cria ficheiros em /data)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-assimetria-semwal-'));
  const dbPath = join(dir, 'community.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE map_entries (collection TEXT, entry_key TEXT, json TEXT)');
  db.close();
  assert.throws(() => lerDoSqlite(dbPath), /sem -wal\/-shm/);
});
