// Incremental SQLite WAL persistence backed by Node 22 built-in `node:sqlite`.
// Keeps the exact readState() / transact() contract of local-store.mjs so all 60+ server modules work unchanged,
// while reducing writes from full 13.2 MB JSON.stringify (~830 ms) to targeted row-level SQLite WAL writes (< 2 ms).
import { mkdir, readFile, stat, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createLocalStore } from './local-store.mjs';
import { migrate, coreCounts, countsMatch, countsText, userVersion } from './migrations.mjs';
import { coreRowsFromDb, coreRowsFromState } from './core-tables.mjs';

const ROW_LISTS = new Set(['posts', 'accounts', 'dms', 'followEvents', 'communities', 'chatGroups']);
const ROW_MAPS = new Set(['follows', 'friends', 'etnia', 'chatPreferences', 'pushSubscriptions', 'friendRequests']);
const VOLATILE_KEYS = new Set(['chatTyping']);
const POS_STEP = 1024;
const RAW = Symbol('opy.raw');

const unwrap = v => (v && typeof v === 'object' && v[RAW]) ? v[RAW] : v;

function itemIdOf(collection, item, fallbackIdx) {
  if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) return item.id;
  if (collection === 'followEvents' && item && typeof item === 'object') {
    const k = `${item.fromKey || item.from || ''}|${item.toKey || item.to || ''}|${item.at || item.createdAt || fallbackIdx}`;
    return k;
  }
  return `__idx_${fallbackIdx}_${randomUUID()}`;
}

export function createSqliteStore(directory, initialState) {
  // Reutiliza exatamente os mesmos métodos binários/cache de mídia do local-store.mjs (zero duplicação).
  const mediaDelegate = createLocalStore(directory, initialState);
  const dbPath = join(directory, 'community.sqlite');
  const legacyJsonPath = join(directory, 'community.json');

  let db = null;
  let stmts = null;
  let pending = Promise.resolve();
  let cache = null;
  let stateVersion = 1;
  let coreReady = false; // UTAC 038.3: as tabelas relacionais existem e batem com o list_items
  // Rastreia { id -> pos } por coleção ROW_LISTS para suportar unshift/push/delete em O(1) linhas no SQLite.
  const listTrack = new Map(); // col -> { idByObj: WeakMap<obj, string>, posById: Map<string, number>, minPos: number, maxPos: number }

  function ensureDb() {
    if (db) return db;
    db = new DatabaseSync(dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA cache_size = -16000;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS kv_root (
        key TEXT PRIMARY KEY,
        json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS list_items (
        collection TEXT NOT NULL,
        item_id TEXT NOT NULL,
        pos INTEGER NOT NULL,
        json TEXT NOT NULL,
        PRIMARY KEY (collection, item_id)
      );
      CREATE INDEX IF NOT EXISTS idx_list_order ON list_items (collection, pos);
      CREATE TABLE IF NOT EXISTS map_entries (
        collection TEXT NOT NULL,
        entry_key TEXT NOT NULL,
        json TEXT NOT NULL,
        PRIMARY KEY (collection, entry_key)
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    stmts = {
      getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
      setMeta: db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'),
      allRoot: db.prepare('SELECT key, json FROM kv_root'),
      upsertRoot: db.prepare('INSERT OR REPLACE INTO kv_root (key, json) VALUES (?, ?)'),
      delRoot: db.prepare('DELETE FROM kv_root WHERE key = ?'),
      allList: db.prepare('SELECT item_id, pos, json FROM list_items WHERE collection = ? ORDER BY pos ASC'),
      upsertList: db.prepare('INSERT OR REPLACE INTO list_items (collection, item_id, pos, json) VALUES (?, ?, ?, ?)'),
      updateListJson: db.prepare('UPDATE list_items SET json = ? WHERE collection = ? AND item_id = ?'),
      updateListPos: db.prepare('UPDATE list_items SET pos = ? WHERE collection = ? AND item_id = ?'),
      delListItem: db.prepare('DELETE FROM list_items WHERE collection = ? AND item_id = ?'),
      clearList: db.prepare('DELETE FROM list_items WHERE collection = ?'),
      allMap: db.prepare('SELECT entry_key, json FROM map_entries WHERE collection = ?'),
      upsertMap: db.prepare('INSERT OR REPLACE INTO map_entries (collection, entry_key, json) VALUES (?, ?, ?)'),
      delMapKey: db.prepare('DELETE FROM map_entries WHERE collection = ? AND entry_key = ?'),
      clearMap: db.prepare('DELETE FROM map_entries WHERE collection = ?')
    };
    prepareCore();
    return db;
  }

  // UTAC 038.3: leva o esquema à versão atual e confere as tabelas. O app lê o estado do list_items/kv_root, que a
  // migração não altera: se ela falhar, a transação é desfeita, o erro fica no log e o app sobe como antes.
  function prepareCore() {
    coreReady = false;
    try {
      const t0 = performance.now();
      const { from, to, counts } = migrate(db);
      const now = counts || coreCounts(db);
      coreReady = countsMatch(now);
      const line = `community.sqlite: user_version ${from} -> ${to}, tabela/JSON ${countsText(now)}, ${Math.round(performance.now() - t0)} ms`;
      if (!coreReady) console.error(`ERRO ${line}: tabelas fora de sincronia, a leitura fica no JSON`);
      else if (counts) console.log(line);
    } catch (err) {
      console.error(`ERRO migração do community.sqlite desfeita (user_version ${userVersion(db)}), a leitura fica no JSON: ${err.message}`);
    }
  }

  // Leitura dupla: tabelas relacionais, ou o JSON quando elas não estão disponíveis. Mesmo formato de linha nos dois.
  async function readCore(table, where = {}) {
    await pending;
    const { data } = await readState();
    const fromState = () => coreRowsFromState(data, table, where); // recusa também tabela, coluna ou filtro inválidos
    if (!coreReady || !db) return fromState();
    try { return coreRowsFromDb(db, table, where); }
    catch (err) { const rows = fromState(); console.error(`ERRO leitura de ${table} nas tabelas, respondido pelo JSON: ${err.message}`); return rows; }
  }

  function writeFullStateToDb(data) {
    ensureDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DELETE FROM kv_root; DELETE FROM list_items; DELETE FROM map_entries;');
      listTrack.clear();
      for (const [k, v] of Object.entries(data)) {
        if (VOLATILE_KEYS.has(k) || v === undefined) continue;
        if (ROW_LISTS.has(k) && Array.isArray(v)) {
          const idByObj = new WeakMap();
          const posById = new Map();
          const usedIds = new Set();
          let minPos = 0, maxPos = -POS_STEP;
          for (let i = 0; i < v.length; i++) {
            const item = v[i];
            let id = itemIdOf(k, item, i);
            while (usedIds.has(id)) id = `${id}#${i}`;
            usedIds.add(id);
            const pos = i * POS_STEP;
            if (i === 0) minPos = pos;
            maxPos = pos;
            if (item && typeof item === 'object') idByObj.set(item, id);
            posById.set(id, pos);
            stmts.upsertList.run(k, id, pos, JSON.stringify(item));
          }
          listTrack.set(k, { idByObj, posById, minPos, maxPos });
        } else if (ROW_MAPS.has(k) && v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [ek, ev] of Object.entries(v)) {
            if (ev === undefined) continue;
            stmts.upsertMap.run(k, ek, JSON.stringify(ev));
          }
        } else {
          stmts.upsertRoot.run(k, JSON.stringify(v));
        }
      }
      stmts.setMeta.run('initialized', '1');
      stmts.setMeta.run('schema_version', '1');
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }
  }

  function loadStateFromDb() {
    ensureDb();
    const out = {};
    listTrack.clear();
    for (const row of stmts.allRoot.all()) {
      out[row.key] = JSON.parse(row.json);
    }
    for (const col of ROW_LISTS) {
      const rows = stmts.allList.all(col);
      if (!rows.length && col in out && !Array.isArray(out[col])) continue;
      const arr = [];
      const idByObj = new WeakMap();
      const posById = new Map();
      let minPos = rows.length ? rows[0].pos : 0;
      let maxPos = rows.length ? rows[rows.length - 1].pos : -POS_STEP;
      for (let i = 0; i < rows.length; i++) {
        const parsed = JSON.parse(rows[i].json);
        arr.push(parsed);
        if (parsed && typeof parsed === 'object') idByObj.set(parsed, rows[i].item_id);
        posById.set(rows[i].item_id, rows[i].pos);
      }
      out[col] = arr;
      listTrack.set(col, { idByObj, posById, minPos, maxPos });
    }
    for (const col of ROW_MAPS) {
      const rows = stmts.allMap.all(col);
      if (!rows.length && col in out && (!out[col] || typeof out[col] !== 'object' || Array.isArray(out[col]))) continue;
      const obj = {};
      for (const r of rows) obj[r.entry_key] = JSON.parse(r.json);
      out[col] = obj;
    }
    return out;
  }

  async function readState() {
    if (cache) return { data: cache, etag: null, version: stateVersion };
    await mkdir(directory, { recursive: true, mode: 0o700 });
    ensureDb();
    const initRow = stmts.getMeta.get('initialized');
    if (initRow?.value === '1') {
      cache = loadStateFromDb();
    } else {
      // Migração automática e segura a partir de community.json (mantendo backup intacto).
      let seed = null;
      try {
        const raw = await readFile(legacyJsonPath, 'utf8');
        seed = JSON.parse(raw);
        const bakPath = join(directory, 'community.json.pre-sqlite-backup');
        const bakExists = await stat(bakPath).catch(() => null);
        if (!bakExists) await copyFile(legacyJsonPath, bakPath).catch(() => {});
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        seed = initialState();
      }
      if (seed && typeof seed === 'object' && 'chatTyping' in seed) delete seed.chatTyping;
      writeFullStateToDb(seed);
      cache = loadStateFromDb();
    }
    stateVersion++;
    return { data: cache, etag: null, version: stateVersion };
  }

  function createTracker(rawRoot) {
    const dirtyRootKeys = new Set();
    const deletedRootKeys = new Set();
    const dirtyListStructure = new Set();
    const dirtyListItems = new Map(); // col -> Set<rawObj>
    const dirtyMapKeys = new Map(); // col -> Set<entryKey>
    const replacedMaps = new Set();

    const markListItem = (col, rawObj) => {
      if (!dirtyListItems.has(col)) dirtyListItems.set(col, new Set());
      dirtyListItems.get(col).add(rawObj);
    };
    const markMapKey = (col, ek) => {
      if (!dirtyMapKeys.has(col)) dirtyMapKeys.set(col, new Set());
      dirtyMapKeys.get(col).add(ek);
    };

    function wrapDeep(target, onMutate, cacheMap) {
      if (!target || typeof target !== 'object') return target;
      const raw = unwrap(target);
      const hit = cacheMap.get(raw);
      if (hit) return hit;
      const p = new Proxy(raw, {
        get(t, prop, recv) {
          if (prop === RAW) return t;
          const val = Reflect.get(t, prop, t);
          if (typeof val === 'function') {
            return function (...args) {
              const unwrappedArgs = args.map(unwrap);
              // Métodos mutadores em arrays/objetos passam pelo proxy `p` para disparar set/deleteProperty.
              return val.apply(p, unwrappedArgs);
            };
          }
          if (val && typeof val === 'object') return wrapDeep(val, onMutate, cacheMap);
          return val;
        },
        set(t, prop, value) {
          const clean = unwrap(value);
          const ok = Reflect.set(t, prop, clean);
          onMutate();
          return ok;
        },
        deleteProperty(t, prop) {
          const ok = Reflect.deleteProperty(t, prop);
          onMutate();
          return ok;
        }
      });
      cacheMap.set(raw, p);
      return p;
    }

    function wrapList(col, rawArr) {
      const itemProxyCache = new WeakMap();
      const arrProxy = new Proxy(rawArr, {
        get(t, prop) {
          if (prop === RAW) return t;
          const val = Reflect.get(t, prop, t);
          if (typeof val === 'function') {
            if (['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin'].includes(String(prop))) {
              return function (...args) {
                const cleanArgs = args.map(unwrap);
                const res = Array.prototype[prop].apply(t, cleanArgs);
                dirtyListStructure.add(col);
                if (prop === 'push' || prop === 'unshift') {
                  for (const a of cleanArgs) if (a && typeof a === 'object') markListItem(col, a);
                } else if (prop === 'splice') {
                  for (const a of cleanArgs.slice(2)) if (a && typeof a === 'object') markListItem(col, a);
                }
                return res;
              };
            }
            if (prop === 'indexOf' || prop === 'lastIndexOf' || prop === 'includes') {
              return function (...args) {
                return Array.prototype[prop].apply(t, args.map(unwrap));
              };
            }
            return function (...args) {
              return val.apply(arrProxy, args.map(unwrap));
            };
          }
          if (val && typeof val === 'object' && typeof prop === 'string' && /^\d+$/.test(prop)) {
            const rawItem = unwrap(val);
            let ip = itemProxyCache.get(rawItem);
            if (!ip) {
              const deepCache = new WeakMap();
              ip = wrapDeep(rawItem, () => markListItem(col, rawItem), deepCache);
              itemProxyCache.set(rawItem, ip);
            }
            return ip;
          }
          return val;
        },
        set(t, prop, value) {
          const clean = unwrap(value);
          const ok = Reflect.set(t, prop, clean);
          dirtyListStructure.add(col);
          if (clean && typeof clean === 'object' && /^\d+$/.test(String(prop))) markListItem(col, clean);
          return ok;
        },
        deleteProperty(t, prop) {
          const ok = Reflect.deleteProperty(t, prop);
          dirtyListStructure.add(col);
          return ok;
        }
      });
      return arrProxy;
    }

    function wrapMap(col, rawObj) {
      const entryCache = new WeakMap();
      return new Proxy(rawObj, {
        get(t, prop) {
          if (prop === RAW) return t;
          const val = Reflect.get(t, prop, t);
          if (val && typeof val === 'object' && typeof prop === 'string') {
            return wrapDeep(val, () => markMapKey(col, prop), entryCache);
          }
          return val;
        },
        set(t, prop, value) {
          const clean = unwrap(value);
          const ok = Reflect.set(t, prop, clean);
          if (typeof prop === 'string') markMapKey(col, prop);
          return ok;
        },
        deleteProperty(t, prop) {
          const ok = Reflect.deleteProperty(t, prop);
          if (typeof prop === 'string') markMapKey(col, prop);
          return ok;
        }
      });
    }

    const topProxyCache = new Map();
    const rootProxy = new Proxy(rawRoot, {
      get(t, prop) {
        if (prop === RAW) return t;
        const val = Reflect.get(t, prop, t);
        if (typeof prop !== 'string' || !val || typeof val !== 'object') return val;
        if (VOLATILE_KEYS.has(prop)) return val;
        const existing = topProxyCache.get(prop);
        if (existing && existing.raw === val) return existing.proxy;
        let proxy;
        if (ROW_LISTS.has(prop) && Array.isArray(val)) {
          proxy = wrapList(prop, val);
        } else if (ROW_MAPS.has(prop) && !Array.isArray(val)) {
          proxy = wrapMap(prop, val);
        } else {
          proxy = wrapDeep(val, () => { dirtyRootKeys.add(prop); deletedRootKeys.delete(prop); }, new WeakMap());
        }
        topProxyCache.set(prop, { raw: val, proxy });
        return proxy;
      },
      set(t, prop, value) {
        let clean = unwrap(value);
        if (typeof prop === 'string' && !VOLATILE_KEYS.has(prop)) {
          if (ROW_LISTS.has(prop) && Array.isArray(clean)) {
            clean = clean.map(unwrap);
          } else if (ROW_MAPS.has(prop) && clean && typeof clean === 'object' && !Array.isArray(clean)) {
            const unwrappedMap = {};
            for (const [ek, ev] of Object.entries(clean)) unwrappedMap[ek] = unwrap(ev);
            clean = unwrappedMap;
          }
        }
        const ok = Reflect.set(t, prop, clean);
        if (typeof prop === 'string' && !VOLATILE_KEYS.has(prop)) {
          topProxyCache.delete(prop);
          deletedRootKeys.delete(prop);
          if (ROW_LISTS.has(prop) && Array.isArray(clean)) {
            dirtyListStructure.add(prop);
            // Novo array atribuído (ex: state.posts = state.posts.filter(...)): verifica estrutura e itens novos.
          } else if (ROW_MAPS.has(prop) && clean && typeof clean === 'object' && !Array.isArray(clean)) {
            replacedMaps.add(prop);
          } else {
            dirtyRootKeys.add(prop);
          }
        }
        return ok;
      },
      deleteProperty(t, prop) {
        const ok = Reflect.deleteProperty(t, prop);
        if (typeof prop === 'string' && !VOLATILE_KEYS.has(prop)) {
          topProxyCache.delete(prop);
          deletedRootKeys.add(prop);
          dirtyRootKeys.delete(prop);
        }
        return ok;
      }
    });

    return {
      rootProxy,
      hasChanges: () =>
        dirtyRootKeys.size > 0 ||
        deletedRootKeys.size > 0 ||
        dirtyListStructure.size > 0 ||
        dirtyListItems.size > 0 ||
        dirtyMapKeys.size > 0 ||
        replacedMaps.size > 0,
      dirtyRootKeys,
      deletedRootKeys,
      dirtyListStructure,
      dirtyListItems,
      dirtyMapKeys,
      replacedMaps
    };
  }

  function syncListIncremental(col, arr, dirtyItemSet, structuralChanged) {
    let track = listTrack.get(col);
    if (!track) {
      track = { idByObj: new WeakMap(), posById: new Map(), minPos: 0, maxPos: -POS_STEP };
      listTrack.set(col, track);
    }

    if (!structuralChanged) {
      // Caminho ultrarrápido (ex: curtir post, comentar, renovar sessão): 1 único UPDATE por item modificado!
      for (const rawItem of dirtyItemSet) {
        const id = track.idByObj.get(rawItem);
        if (id && track.posById.has(id)) {
          stmts.updateListJson.run(JSON.stringify(rawItem), col, id);
        } else {
          structuralChanged = true;
          break;
        }
      }
      if (!structuralChanged) return;
    }

    // Mudança estrutural (unshift, push, splice, filter, sort):
    // 1) Resolve IDs atuais sem re-stringificar itens inalterados.
    const nextIds = new Array(arr.length);
    const seenIds = new Set();
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      let id = (item && typeof item === 'object' && track.idByObj.get(item)) || itemIdOf(col, item, i);
      while (seenIds.has(id)) id = `${id}#${i}`;
      seenIds.add(id);
      nextIds[i] = id;
      if (item && typeof item === 'object') track.idByObj.set(item, id);
    }

    // 2) Remove do SQLite os IDs deletados.
    for (const oldId of [...track.posById.keys()]) {
      if (!seenIds.has(oldId)) {
        stmts.delListItem.run(col, oldId);
        track.posById.delete(oldId);
      }
    }

    // 3) Verifica se os itens já existentes mantiveram a ordem relativa crescente de `pos`.
    let prevPos = -Infinity;
    let existingInOrder = true;
    for (let i = 0; i < nextIds.length; i++) {
      const p = track.posById.get(nextIds[i]);
      if (p !== undefined) {
        if (p <= prevPos) { existingInOrder = false; break; }
        prevPos = p;
      }
    }

    if (existingInOrder) {
      // Caso comum (99%): push no fim, unshift no início ou delete — zero renumeração dos demais 6.780 itens!
      // Atribui `pos` apenas aos novos itens usando lacunas (minPos - POS_STEP ou maxPos + POS_STEP ou ponto médio).
      let needRenumber = false;
      for (let i = 0; i < nextIds.length; i++) {
        const id = nextIds[i];
        const existingPos = track.posById.get(id);
        if (existingPos !== undefined) {
          if (dirtyItemSet && dirtyItemSet.has(arr[i])) {
            stmts.updateListJson.run(JSON.stringify(arr[i]), col, id);
          }
          continue;
        }
        // Item novo: encontra vizinho anterior e próximo já posicionados.
        const leftPos = i > 0 ? track.posById.get(nextIds[i - 1]) : undefined;
        let rightPos;
        for (let j = i + 1; j < nextIds.length; j++) {
          const rp = track.posById.get(nextIds[j]);
          if (rp !== undefined) { rightPos = rp; break; }
        }
        let newPos;
        if (leftPos === undefined && rightPos === undefined) {
          newPos = 0;
        } else if (leftPos === undefined) {
          newPos = rightPos - POS_STEP;
        } else if (rightPos === undefined) {
          newPos = leftPos + POS_STEP;
        } else if (rightPos - leftPos >= 2) {
          newPos = Math.floor((leftPos + rightPos) / 2);
        } else {
          needRenumber = true;
          break;
        }
        track.posById.set(id, newPos);
        stmts.upsertList.run(col, id, newPos, JSON.stringify(arr[i]));
      }

      if (!needRenumber) {
        track.minPos = nextIds.length ? (track.posById.get(nextIds[0]) ?? 0) : 0;
        track.maxPos = nextIds.length ? (track.posById.get(nextIds[nextIds.length - 1]) ?? -POS_STEP) : -POS_STEP;
        return;
      }
    }

    // Fallback raro (reordenação completa / lacuna esgotada): renumera `pos` e grava apenas itens novos ou sujos.
    for (let i = 0; i < nextIds.length; i++) {
      const id = nextIds[i];
      const newPos = i * POS_STEP;
      const oldPos = track.posById.get(id);
      const isNew = oldPos === undefined;
      const isDirty = dirtyItemSet && dirtyItemSet.has(arr[i]);
      if (isNew || isDirty) {
        stmts.upsertList.run(col, id, newPos, JSON.stringify(arr[i]));
      } else if (oldPos !== newPos) {
        stmts.updateListPos.run(newPos, col, id);
      }
      track.posById.set(id, newPos);
    }
    track.minPos = 0;
    track.maxPos = nextIds.length ? (nextIds.length - 1) * POS_STEP : -POS_STEP;
  }

  function commitChanges(data, tracker) {
    if (!tracker.hasChanges()) return;
    ensureDb();
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const k of tracker.deletedRootKeys) {
        if (ROW_LISTS.has(k)) { stmts.clearList.run(k); listTrack.delete(k); }
        else if (ROW_MAPS.has(k)) { stmts.clearMap.run(k); }
        stmts.delRoot.run(k);
      }
      for (const k of tracker.dirtyRootKeys) {
        if (VOLATILE_KEYS.has(k)) continue;
        if (data[k] === undefined) stmts.delRoot.run(k);
        else stmts.upsertRoot.run(k, JSON.stringify(data[k]));
      }
      const listCols = new Set([...tracker.dirtyListStructure, ...tracker.dirtyListItems.keys()]);
      for (const col of listCols) {
        const arr = data[col];
        if (!Array.isArray(arr)) {
          stmts.clearList.run(col);
          listTrack.delete(col);
          if (arr !== undefined) stmts.upsertRoot.run(col, JSON.stringify(arr));
          continue;
        }
        syncListIncremental(col, arr, tracker.dirtyListItems.get(col) || null, tracker.dirtyListStructure.has(col));
      }
      for (const col of tracker.replacedMaps) {
        stmts.clearMap.run(col);
        const obj = data[col];
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          for (const [ek, ev] of Object.entries(obj)) {
            if (ev !== undefined) stmts.upsertMap.run(col, ek, JSON.stringify(ev));
          }
        }
      }
      for (const [col, keys] of tracker.dirtyMapKeys.entries()) {
        if (tracker.replacedMaps.has(col)) continue;
        const obj = data[col];
        if (!obj || typeof obj !== 'object') continue;
        for (const ek of keys) {
          if (ek in obj && obj[ek] !== undefined) stmts.upsertMap.run(col, ek, JSON.stringify(obj[ek]));
          else stmts.delMapKey.run(col, ek);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      cache = null;
      stateVersion++;
      throw err;
    }
  }

  function transact(update) {
    const operation = pending.then(async () => {
      const { data } = await readState();
      const tracker = createTracker(data);
      let result;
      try {
        result = update(tracker.rootProxy);
        if (tracker.hasChanges()) {
          commitChanges(data, tracker);
          stateVersion++;
        }
      } catch (error) {
        // Se houve mutação parcial em memória antes do erro, recarrega estado limpo do SQLite.
        if (tracker.hasChanges()) {
          cache = null;
          stateVersion++;
        }
        throw error;
      }
      return { data, result };
    });
    pending = operation.catch(() => {});
    return operation;
  }

  function flush() {
    if (!db) return Promise.resolve();
    try { db.exec('PRAGMA wal_checkpoint(PASSIVE)'); } catch {}
    return Promise.resolve();
  }

  function close() {
    if (!db) return;
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
    try { db.close(); } catch {}
    db = null;
    stmts = null;
  }

  return {
    readState,
    readCore,
    transact,
    flush,
    close,
    getStateVersion: () => stateVersion,
    saveMedia: mediaDelegate.saveMedia,
    readMedia: mediaDelegate.readMedia,
    mediaFile: mediaDelegate.mediaFile,
    deleteMedia: mediaDelegate.deleteMedia,
    directory
  };
}
