// UTAC 038.1b: os três tetos que ainda apagavam em silêncio — adminLog (2.000 em 7 módulos),
// follows (2.000 por pessoa, em account.mjs e community.mjs) e conexaoLikes (20.000 em conexao.mjs).
// Contrato igual ao do UTAC 037 (followEvents): teto explícito, aviso a 80% (uma vez por processo)
// e cada descarte escrito no log. Com os tetos antigos estes testes falham (ver GATE 7 no log).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { capList, capAdminLog, ADMIN_LOG_MAX, FOLLOWS_MAX, CONEXAO_LIKES_MAX, _resetCapWarns } from '../../preview/server/caps.mjs';
import * as admin from '../../preview/server/admin.mjs';
import { accountAction } from '../../preview/server/account.mjs';

const quiet = () => { const lines = []; const log = l => lines.push(l); log.lines = lines; return log; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('adminLog: o 2.001.º registro não apaga o 1.º (o slice(-2000) apagava em 7 módulos)', () => {
  _resetCapWarns();
  const state = { adminLog: many(2000, i => ({ id: `l${i}`, action: 'x' })) };
  admin.log(state, { id: 'u1', name: 'Chefe' }, 'admin_suspend', 'Ana', 'motivo');
  assert.equal(state.adminLog.length, 2001);
  assert.equal(state.adminLog[0].id, 'l0', 'o registro mais antigo continua lá');
  assert.equal(state.adminLog.at(-1).action, 'admin_suspend');
});

test('adminLog: no teto descarta o mais antigo e escreve no log; a 80% avisa uma vez', () => {
  _resetCapWarns();
  assert.equal(ADMIN_LOG_MAX, 50000);
  const log = quiet();
  const cheio = { adminLog: many(ADMIN_LOG_MAX + 1, i => ({ id: `l${i}` })) };
  capAdminLog(cheio, log);
  assert.equal(cheio.adminLog.length, ADMIN_LOG_MAX);
  assert.equal(cheio.adminLog[0].id, 'l1', 'descartou só o mais antigo');
  const descartes = log.lines.filter(l => /teto de 50000 atingido: 1/.test(l));
  assert.equal(descartes.length, 1, 'um descarte, uma linha de log');
  assert.match(descartes[0], /mais antigo\(s\) descartado\(s\)/);

  _resetCapWarns();
  const log2 = quiet();
  const quase = { adminLog: many(ADMIN_LOG_MAX * 0.8, i => ({ id: `l${i}` })) };
  capAdminLog(quase, log2);
  capAdminLog(quase, log2);
  assert.equal(log2.lines.length, 1, 'abaixo do teto não descarta; o aviso de 80% sai uma vez');
  assert.match(log2.lines[0], /40000 de 50000 \(80%\)/);
});

test('follows: seguir uma pessoa com 2.000 seguidores não apaga o mais antigo', () => {
  _resetCapWarns();
  assert.equal(FOLLOWS_MAX, 10000);
  const account = { id: 'alvo', name: 'Alvo', sessions: [] };
  const state = { accounts: [account], followEvents: [], followRequests: { 'id:alvo': ['id:fa'] }, follows: { fa: many(2000, i => `id:a${i}`) } };
  accountAction(state, account, { action: 'follow_request_accept', key: 'id:fa' }, 's1');
  assert.equal(state.follows.fa.length, 2001);
  assert.equal(state.follows.fa[0], 'id:a0');
  assert.equal(state.follows.fa.at(-1), 'id:alvo');
});

test('conexaoLikes: o 20.001.º «gostei» não apaga o 1.º', () => {
  _resetCapWarns();
  assert.equal(CONEXAO_LIKES_MAX, 100000);
  const likes = many(20000, i => ({ fromId: `f${i}`, toId: 't' }));
  capList(likes, CONEXAO_LIKES_MAX, { name: 'conexaoLikes', log: quiet() });
  assert.equal(likes.length, 20000, '20.000 está abaixo do novo teto: nada sai');
  assert.equal(likes[0].fromId, 'f0');
  const cheio = many(CONEXAO_LIKES_MAX + 2, i => ({ fromId: `f${i}`, toId: 't' }));
  const log = quiet();
  capList(cheio, CONEXAO_LIKES_MAX, { name: 'conexaoLikes', log });
  assert.equal(cheio.length, CONEXAO_LIKES_MAX);
  assert.equal(cheio[0].fromId, 'f2');
  assert.match(log.lines[0], /teto de 100000 atingido: 2/);
});

test('nenhum módulo guarda um teto próprio: os 7 do adminLog passam pelo caps.mjs', async () => {
  const modulos = ['admin.mjs', 'blogs-admin.mjs', 'communities-admin.mjs', 'guardiao.mjs', 'jobs-admin.mjs', 'opy-pages-admin.mjs', 'rbac.mjs'];
  for (const f of modulos) {
    const src = await readFile(new URL(`../../preview/server/${f}`, import.meta.url), 'utf8');
    assert.match(src, /import \{ capAdminLog \} from '\.\/caps\.mjs'/, `${f} importa capAdminLog`);
    assert.match(src, /capAdminLog\(state\)/, `${f} usa capAdminLog`);
    assert.doesNotMatch(src, /adminLog\s*(?:\.length\s*>\s*2000|=\s*state\.adminLog\.slice\()/, `${f} não corta adminLog por conta própria`);
  }
  for (const f of ['account.mjs', 'community.mjs']) {
    const src = await readFile(new URL(`../../preview/server/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\.\.\.list,\s*(?:toKey|key)\]\s*\.slice\(-2000\)/, `${f} não corta follows por conta própria`);
    assert.match(src, /capList\(\[\.\.\.list, (?:toKey|key)\], FOLLOWS_MAX/, `${f} usa o teto único de follows`);
  }
  const conexao = await readFile(new URL('../../preview/server/conexao.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(conexao, /conexaoLikes\.length\s*>\s*20000/, 'conexao.mjs não corta conexaoLikes em 20.000');
  assert.match(conexao, /capList\(state\.conexaoLikes, CONEXAO_LIKES_MAX/, 'conexao.mjs usa o teto único');
});
