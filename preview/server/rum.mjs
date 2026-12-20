// UTAC 042.6 — Medição de desempenho real (RUM), só com consentimento (LGPD art. 7, I). POST /api/rum grava em rum.sqlite,
// separado do community.sqlite. Decisões do operador (R18, _logs/UTAC042.6_SEG-1_MEDICAO.md): sem IP, sem país, sem id de
// pessoa, sem cookie; retenção de 90 dias com purga de hora em hora; DAU pela marca «1.º envio do dia» que o navegador põe.
// O IP só existe em memória, como chave do limite de envios (throttle.mjs); o User-Agent cru nunca é gravado (só a família).
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tooMany, note, clientIp } from './throttle.mjs';

export const RUM_CONSENTIMENTO = 'rum-v1';
export const RUM_RETENCAO_DIAS = 90;
export const RUM_MAX_CORPO = 2048;
const LIMITE = 30, JANELA = 10 * 60_000; // por IP (em memória): 30 envios a cada 10 min
const HORA = 3600_000;
// Validador R1: o /api/rum é público e sem sessão. Teto global de linhas por hora (rodar endereços reais não enche o disco)
// e limite por /64 em IPv6 (uma ligação recebe um /64 inteiro; contar por endereço dava 2^64 chaves ao mesmo aparelho).
export const RUM_MAX_POR_HORA = 2000;
let cota = { hora: -1, n: 0 };
export function chaveIp(ip) {
  const s = String(ip || '?').trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  if (!s.includes(':')) return s;
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(s)) return s.slice(7);
  const [a, b = ''] = s.split('::'), A = a ? a.split(':') : [], B = b ? b.split(':') : [];
  const g = s.includes('::') ? [...A, ...Array(Math.max(0, 8 - A.length - B.length)).fill('0'), ...B] : A;
  return g.slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':') + '::/64';
}
// Rotas que o page.php conhece (data-preview-route) e as páginas legais; o resto vira «outra» (nada de caminhos livres).
export const RUM_ROTAS = new Set(['home', 'entrar', 'etnia', 'iara', 'search', 'conexao', 'suggested-groups', 'suggested-pages', 'blogs', 'products', 'events', 'movies', 'jobs', 'funding', 'games', 'terms', 'messages', 'notifications', 'account', 'profile', 'admin', 'help', 'saved-posts', 'albums', 'memories', 'joined_groups', 'liked-pages', 'setting', 'saberes', 'guardiao', 'fotografos', 'musica', 'doar', 'privacidade', 'termos', 'offline']);
const METRICAS = { lcp: 120_000, fcp: 120_000, inp: 60_000, ttfb: 120_000, cls: 50, nav: 120_000 }; // nav = saída da página anterior → LCP desta // teto plausível; fora disso = null

let aberto = null;
export function rumDb(dir) {
  if (aberto?.dir === dir) return aberto.db;
  aberto?.db.close();
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'rum.sqlite'));
  // UTAC 042.6.1: o DDL do 042.6 declarava «nav» duas vezes (família do navegador e métrica de navegação) e o CREATE falhava
  // («duplicate column name»); o handle ficava aberto e o Windows dava EBUSY na limpeza. Se o DDL falhar, fecha e relança.
  // Validador R3: secure_delete zera o conteúdo das linhas apagadas pela purga (sem isto os bytes ficavam nas páginas livres).
  try { db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS rum_events (
      id INTEGER PRIMARY KEY, dia TEXT NOT NULL, hora INTEGER NOT NULL, rota TEXT NOT NULL,
      navegador TEXT NOT NULL, so TEXT NOT NULL, movel INTEGER NOT NULL,
      lcp REAL, fcp REAL, inp REAL, cls REAL, ttfb REAL, nav REAL,
      primeira_do_dia INTEGER NOT NULL DEFAULT 0, midia_pedidos INTEGER, midia_cache INTEGER, consentimento TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS rum_events_hora ON rum_events(hora);`); } catch (e) { db.close(); throw e; }
  aberto = { dir, db };
  return db;
}
export function fecharRumDb() { aberto?.db.close(); aberto = null; cota = { hora: -1, n: 0 }; }

// Família do navegador e do sistema a partir do User-Agent do pedido (o cliente não escolhe estes campos).
export function resumoUA(ua = '') {
  const s = String(ua);
  const nav = /SamsungBrowser/.test(s) ? 'samsung' : /Edg\//.test(s) ? 'edge' : /OPR\/|Opera/.test(s) ? 'opera' : /Firefox\//.test(s) ? 'firefox'
    : /Chrome\/|CriOS/.test(s) ? 'chrome' : /Safari\//.test(s) ? 'safari' : 'outro';
  const so = /Android/.test(s) ? 'android' : /iPhone|iPad|iPod/.test(s) ? 'ios' : /Windows/.test(s) ? 'windows' : /Mac OS X/.test(s) ? 'macos' : /Linux/.test(s) ? 'linux' : 'outro';
  return { navegador: nav, so, movel: /Mobile|Android|iPhone|iPad/.test(s) ? 1 : 0 };
}
const diaBrasilia = now => new Date(now - 3 * HORA).toISOString().slice(0, 10); // America/Sao_Paulo (UTC-3, sem horário de verão)
const numero = (v, teto) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= teto) ? Math.round(v * 1000) / 1000 : null;
const contagem = v => (Number.isInteger(v) && v >= 0 && v <= 10_000) ? v : null;

// Só os campos conhecidos passam; qualquer outro (e-mail, id, URL…) é ignorado. Devolve null se faltar o consentimento.
export function linhaRum(body, ua, now = Date.now()) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || body.consentimento !== RUM_CONSENTIMENTO) return null;
  const m = body.metricas && typeof body.metricas === 'object' ? body.metricas : {};
  const { navegador, so, movel } = resumoUA(ua);
  return {
    dia: diaBrasilia(now), hora: Math.floor(now / HORA) * HORA, rota: RUM_ROTAS.has(body.rota) ? body.rota : 'outra', navegador, so, movel,
    lcp: numero(m.lcp, METRICAS.lcp), fcp: numero(m.fcp, METRICAS.fcp), inp: numero(m.inp, METRICAS.inp), cls: numero(m.cls, METRICAS.cls), ttfb: numero(m.ttfb, METRICAS.ttfb), nav: numero(m.nav, METRICAS.nav),
    primeira_do_dia: body.primeiraDoDia === true ? 1 : 0, midia_pedidos: contagem(body.midia?.pedidos), midia_cache: contagem(body.midia?.cache), consentimento: RUM_CONSENTIMENTO
  };
}

export async function handleRum(req, res, { dataDir, now = Date.now(), maxPorHora = RUM_MAX_POR_HORA }) {
  const fim = (status, headers = {}) => { res.writeHead(status, { 'Cache-Control': 'no-store', ...headers }); res.end(); };
  if (req.method !== 'POST') return fim(405, { Allow: 'POST' });
  // Só o próprio site envia (navigator.sendBeacon manda Origin em POST); pedidos de outros sites ou sem Origin saem aqui.
  const host = String(req.headers.host || '');
  const origem = String(req.headers.origin || '');
  if (!host || (origem !== `https://${host}` && origem !== `http://${host}`)) return fim(403);
  const chave = 'rum:' + chaveIp(clientIp(req));
  if (tooMany(chave, LIMITE, JANELA, now)) return fim(429, { 'Retry-After': '600' });
  if (Number(req.headers['content-length'] || 0) > RUM_MAX_CORPO) return fim(413, { Connection: 'close' });
  const partes = []; let tamanho = 0;
  for await (const c of req) { tamanho += c.length; if (tamanho > RUM_MAX_CORPO) { fim(413, { Connection: 'close' }); return req.destroy(); } partes.push(c); }
  note(chave, JANELA, now);
  let body; try { body = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { return fim(400); }
  const linha = linhaRum(body, req.headers['user-agent'], now);
  if (!linha) return fim(400);
  const h = Math.floor(now / HORA);
  // Validador R2: a cota nasce das linhas da hora no banco (reiniciar o app na mesma hora não abre outra cota inteira).
  if (cota.hora !== h) cota = { hora: h, n: Number(rumDb(dataDir).prepare('SELECT COUNT(*) n FROM rum_events WHERE hora = ?').get(h * HORA).n) };
  if (cota.n >= maxPorHora) return fim(429, { 'Retry-After': '3600' });
  cota.n++;
  const cols = Object.keys(linha);
  rumDb(dataDir).prepare(`INSERT INTO rum_events (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(c => linha[c]));
  return fim(204);
}

// Purga da retenção: apaga o que tem mais de RUM_RETENCAO_DIAS. Devolve quantas linhas saíram.
// UTAC 042.6.1: sem rum.sqlite (nenhum envio com consentimento) não há o que purgar e o ficheiro não é criado. O banco nasce
// no 1.º envio (criá-lo no arranque deixava o rum.sqlite aberto em todo o servidor de teste e o Windows dava EBUSY na limpeza).
export function purgeRum(dataDir, now = Date.now()) {
  if (!existsSync(join(dataDir, 'rum.sqlite'))) return 0;
  const db = rumDb(dataDir);
  const n = Number(db.prepare('DELETE FROM rum_events WHERE hora < ?').run(now - RUM_RETENCAO_DIAS * 24 * HORA).changes);
  // Validador R4: o secure_delete zera as páginas do banco, mas cópias anteriores delas (com as linhas agora purgadas) ficavam no
  // rum.sqlite-wal até o WAL dar a volta (o checkpoint automático não trunca). Depois de uma purga que apagou linhas, trunca o WAL.
  // Validador R5: em TODAS as purgas, e não só nas que apagaram linhas: se um leitor (ex.: rum-analise.mjs) tinha uma transação
  // aberta no instante da purga, o TRUNCATE devolve busy=1 e os bytes ficavam no -wal/banco até outra purga com linhas (dias,
  // com pouco tráfego). Assim a hora seguinte repete-o. Sem nada no -wal é quase grátis.
  db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
  return n;
}
