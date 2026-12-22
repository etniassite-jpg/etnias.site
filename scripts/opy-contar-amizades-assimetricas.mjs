#!/usr/bin/env node
// UTAC 041 (dívida D-040-1): contagem SÓ DE LEITURA das amizades assimétricas e das listas acima
// do teto. O corte antigo (`.slice(-200)` de um lado só) deixou em produção pares em que A tem B na
// lista e B não tem A. Este script NÃO repara nada: só conta, para o operador decidir.
//
// Regras de segurança:
//  - abre o SQLite com readOnly + PRAGMA query_only (duas travas) e só faz SELECT;
//  - não abre um banco WAL sem -wal/-shm (abrir criaria ficheiros em /data);
//  - não escreve nada em disco;
//  - nada de PII na saída: as contas saem como fingerprint (sha256 do key, 12 hex), nunca o id,
//    o username ou o e-mail.
//
// Uso: node scripts/opy-contar-amizades-assimetricas.mjs [--db /data/community.sqlite] [--amostra 8]
// Também pode ser corrido com o estado em JSON: --estado <community.json> (mesma saída).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// node:sqlite é CJS-style; require evita carregá-lo quando só se usa contarAmizades().
const require = createRequire(import.meta.url);

export const FRIENDS_MAX = 200;
const fp = key => createHash('sha256').update(String(key)).digest('hex').slice(0, 12);

// Listas de amigos/pedidos a partir das duas formas possíveis do estado.
function listasDe(mapas) {
  const friends = new Map(), requests = new Map();
  for (const [dono, lista] of Object.entries(mapas.friends || {})) if (Array.isArray(lista)) friends.set(dono, lista);
  for (const [dono, lista] of Object.entries(mapas.friendRequests || {})) if (Array.isArray(lista)) requests.set(dono, lista);
  return { friends, requests };
}

/**
 * Conta as assimetrias de `friends`/`friendRequests` num estado já carregado.
 * @param {{friends?: object, friendRequests?: object, accounts?: Array<{id: string}>}} estado
 * @param {{amostra?: number, contasConhecidas?: Set<string>}} [opcoes]
 */
export function contarAmizades(estado, { amostra = 8, contasConhecidas } = {}) {
  const { friends, requests } = listasDe(estado || {});
  const conhecidas = contasConhecidas || new Set((estado?.accounts || []).map(a => `id:${a.id}`));

  let direcionadas = 0, mutuas = 0, assimetricas = 0, autoAmizade = 0, chavesDesconhecidas = 0;
  let listasComDuplicados = 0, duplicados = 0;
  const acimaDoTeto = [];
  const contasAssimetricas = new Set();
  const amostraAssimetricas = [];
  const paresVistos = new Set();

  for (const [dono, lista] of friends) {
    direcionadas += lista.length;
    if (lista.length > FRIENDS_MAX) acimaDoTeto.push({ conta: fp(dono), amigos: lista.length });
    const vistos = new Set();
    for (const alvo of lista) {
      if (alvo === dono) autoAmizade++;
      if (vistos.has(alvo)) { duplicados++; }
      else if (conhecidas.size && !conhecidas.has(alvo)) chavesDesconhecidas++;
      vistos.add(alvo);
    }
    if (vistos.size !== lista.length) listasComDuplicados++;

    for (const alvo of vistos) {
      if (alvo === dono) continue;
      const lado = friends.get(alvo) || [];
      const reciproco = lado.includes(dono);
      const chavePar = dono < alvo ? `${dono}|${alvo}` : `${alvo}|${dono}`;
      if (reciproco) {
        if (!paresVistos.has(chavePar)) { paresVistos.add(chavePar); mutuas++; }
      } else {
        assimetricas++;
        contasAssimetricas.add(dono);
        if (amostraAssimetricas.length < amostra) amostraAssimetricas.push({ de: fp(dono), para: fp(alvo) });
      }
    }
  }
  acimaDoTeto.sort((a, b) => b.amigos - a.amigos);

  // Pedidos pendentes: só interessa o que aponta para uma amizade que já existe (o caso que o
  // aceite antigo removia) ou que não faz sentido (pedido para conta inexistente/dono repetido).
  let pedidosTotal = 0, pedidosParaJaAmigos = 0, pedidosDuplicados = 0, pedidosDeContaInexistente = 0, pedidosCruzados = 0, pedidosDeSiProprio = 0;
  const amostraPedidos = [];
  for (const [dono, lista] of requests) {
    pedidosTotal += lista.length;
    const vistos = new Set();
    for (const pedinte of lista) {
      if (vistos.has(pedinte)) { pedidosDuplicados++; continue; }
      vistos.add(pedinte);
      if (conhecidas.size && !conhecidas.has(pedinte)) pedidosDeContaInexistente++;
      // O dono do pedido já tem o pedinte como amigo: aceitar pelo código antigo apagava a amizade.
      if ((friends.get(dono) || []).includes(pedinte)) {
        pedidosParaJaAmigos++;
        if (amostraPedidos.length < amostra) amostraPedidos.push({ dono: fp(dono), pedinte: fp(pedinte) });
      }
      if (pedinte === dono) { pedidosDeSiProprio++; continue; }
      // Pedido nos dois sentidos (A pediu a B e B pediu a A).
      if ((requests.get(pedinte) || []).includes(dono)) pedidosCruzados++;
    }
  }

  const contasComLista = friends.size;
  return {
    contasComLista,
    contasConhecidas: conhecidas.size || null,
    amizadesDirecionadas: direcionadas,
    paresMutuos: mutuas,
    paresAssimetricos: assimetricas,
    contasAssimetricas: contasAssimetricas.size,
    contasAcimaDoTeto: acimaDoTeto.length,
    maiorLista: acimaDoTeto.length ? acimaDoTeto[0].amigos : (friends.size ? Math.max(...[...friends.values()].map(l => l.length)) : 0),
    excessoAcimaDoTeto: acimaDoTeto.reduce((n, c) => n + (c.amigos - FRIENDS_MAX), 0),
    listasComDuplicados,
    duplicados,
    autoAmizade,
    chavesDesconhecidas,
    pedidosTotal,
    pedidosParaJaAmigos,
    pedidosDuplicados,
    pedidosDeContaInexistente,
    pedidosCruzados,
    pedidosDeSiProprio,
    amostraAcimaDoTeto: acimaDoTeto.slice(0, amostra),
    amostraAssimetricas,
    amostraPedidos
  };
}

// Lê friends/friendRequests do SQLite em modo readOnly (map_entries; fallback kv_root em bancos antigos).
export function lerDoSqlite(dbPath) {
  if (!existsSync(dbPath)) throw new Error(`banco não existe: ${dbPath}`);
  if (!existsSync(dbPath + '-wal') || !existsSync(dbPath + '-shm')) {
    throw new Error('banco WAL sem -wal/-shm (nenhuma conexão aberta): não abro para não criar ficheiros');
  }
  // Import tardio: este módulo também corre fora do Node com node:sqlite.
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = 1');
    const mapas = { friends: {}, friendRequests: {} };
    const linhas = db.prepare("SELECT collection, entry_key, json FROM map_entries WHERE collection IN ('friends','friendRequests')").all();
    for (const { collection, entry_key, json } of linhas) {
      try { mapas[collection][entry_key] = JSON.parse(json); } catch { /* linha inválida: ignorada */ }
    }
    // Bancos anteriores ao esquema por mapas guardavam tudo em kv_root.
    if (!linhas.length) {
      for (const k of ['friends', 'friendRequests']) {
        const row = db.prepare('SELECT json FROM kv_root WHERE key = ?').get(k);
        if (row) { try { mapas[k] = JSON.parse(row.json) || {}; } catch { /* ignora */ } }
      }
    }
    const contas = new Set();
    try {
      for (const row of db.prepare('SELECT item_id, json FROM list_items WHERE collection = ?').all('accounts')) {
        let id = row.item_id;
        try { id = JSON.parse(row.json).id || row.item_id; } catch { /* usa item_id */ }
        if (id) contas.add(`id:${id}`);
      }
    } catch { /* sem list_items/accounts: fica sem a lista de contas conhecidas */ }
    return { estado: mapas, contasConhecidas: contas };
  } finally {
    db.close();
  }
}

function main() {
  const args = process.argv.slice(2);
  const opt = (nome, omissao) => { const i = args.indexOf(nome); return i >= 0 && args[i + 1] ? args[i + 1] : omissao; };
  const dbPath = opt('--db', '/data/community.sqlite');
  const estadoPath = opt('--estado');
  const amostra = Number(opt('--amostra', '8')) || 8;
  let estado, contasConhecidas;
  if (estadoPath) { estado = JSON.parse(readFileSync(estadoPath, 'utf8')); }
  else { ({ estado, contasConhecidas } = lerDoSqlite(dbPath)); }
  const out = contarAmizades(estado, { amostra, contasConhecidas });
  console.log(`RESUMO assimetria friends: pares_assimetricos=${out.paresAssimetricos} contas_assimetricas=${out.contasAssimetricas} contas_acima_200=${out.contasAcimaDoTeto} excesso=${out.excessoAcimaDoTeto} pedidos_para_ja_amigos=${out.pedidosParaJaAmigos} duplicados=${out.duplicados}`);
  console.log(JSON.stringify(out, null, 1));
}

// Corre como CLI quando é o ficheiro chamado, e também quando chega por stdin
// (`docker exec -i <container> node --input-type=module -` < este ficheiro), que é o caminho do pipeline read-only.
const porStdin = process.argv[1] === undefined || process.argv[1] === '-';
if (porStdin || fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(); } catch (erro) { console.error(erro.message); process.exit(1); }
}
