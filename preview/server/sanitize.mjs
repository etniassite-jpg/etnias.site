// Sanitização de entrada (XSS) aplicada ao corpo de TODA ação POST, antes de qualquer módulo (community, chat, pages, mercado…)
// ler o texto e gravá-lo no banco. Sem dependência externa: reaproveita o plainText() e acrescenta o que ele não cobre.
//  - <script>, <style>, <iframe>, <object>, <embed>, <noscript>, <template> saem COM o conteúdo;
//  - as demais tags saem (plainText); entidades codificadas (&lt;script&gt;) são decodificadas e limpas de novo, até estabilizar;
//  - "javascript:", "vbscript:", "livescript:" e "data:text/html" perdem o esquema;
//  - atributos de evento soltos (onclick=, onerror= …) perdem o "=".
//  - um "<" que sobre colado a uma letra ("<scr", "x<y") ganha um espaço ("< scr"), para não poder abrir tag.
// Texto comum ("a < b", "<3", "Tom & Jerry") passa intacto. Campos que não são texto de pessoa (senhas, códigos, tokens, sinalização
// WebRTC, mídia em base64, SVG — que tem o svg-safe próprio) NÃO são tocados: alterá-los quebraria login, chamadas ou anexos.
import { plainText } from './plain-text.mjs';

const BLOCK_OPEN = /<\s*(script|style|iframe|object|embed|noscript|template)\b/gi;
const TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i;
const SCHEME = /(?:java|vb|live)\s*script\s*:|data\s*:\s*text\/html/gi;
const HANDLER = /\bon[a-z]{3,}\s*=/gi;
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', colon: ':', tab: '\t', newline: '\n' };

// Tira <script>…</script> (e os outros blocos) com o conteúdo; um bloco aberto sem fechamento leva o resto do texto.
// Varredura linear (SEG4): o par de regex anterior com [\s\S]*? recomeçava do zero a cada abertura sem fechamento — 224 KB de
// "<script" levavam ~21 s com o servidor parado. Aqui cada busca continua de onde a anterior parou.
function stripBlocks(s) {
  let out = '', from = 0, m;
  BLOCK_OPEN.lastIndex = 0;
  while ((m = BLOCK_OPEN.exec(s))) {
    const gt = s.indexOf('>', BLOCK_OPEN.lastIndex);
    if (gt < 0) break;                                   // sem ">" adiante, nenhuma abertura chega a ser tag
    out += s.slice(from, m.index);
    const close = new RegExp(`<\\s*/\\s*${m[1]}\\s*>`, 'gi');
    close.lastIndex = gt + 1;
    if (!close.exec(s)) { BLOCK_OPEN.lastIndex = 0; return out; }
    from = BLOCK_OPEN.lastIndex = close.lastIndex;
  }
  BLOCK_OPEN.lastIndex = 0;
  return out + s.slice(from);
}

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);?/gi, (whole, ent) => {
    const e = ent.toLowerCase();
    if (e[0] === '#') {
      const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return Object.hasOwn(NAMED, e) ? NAMED[e] : whole;
  });
}

export function sanitizeText(value) {
  if (typeof value !== 'string' || value === '') return value;
  let s = value;
  for (let i = 0; i < 6; i++) {
    const prev = s;
    s = stripBlocks(s);
    s = plainText(s);
    // Só decodifica entidades quando isso revela marcação ativa — "Tom &amp; Jerry" fica como veio.
    if (s.includes('&')) {
      const decoded = decodeEntities(s);
      if (TAG.test(decoded) || (SCHEME.test(decoded) && !SCHEME.test(s))) s = decoded;
      SCHEME.lastIndex = 0;
    }
    s = s.replace(SCHEME, '').replace(HANDLER, m => m.replace(/\s*=$/, ''));
    if (s === prev) break;
  }
  // Resto de tag que não fechou ("<scr", "<img src=x" sem ">"): um espaço depois do "<" impede o navegador de abrir uma tag.
  return s.replace(/<(?=[a-z!/?])/gi, '< ');
}

// Chaves cujo valor não é texto de pessoa e por isso não passa pela limpeza (nem o que estiver dentro delas).
// 'next' é a senha nova do password_change (SEG4): limpá-la gravava outra senha e a pessoa não entrava mais.
export const SKIP_KEYS = new Set(['password', 'newPassword', 'current', 'next', 'currentPassword', 'code', 'token', 'sdp', 'candidate', 'offer',
  'answer', 'subscription', 'endpoint', 'data', 'svg', 'googleKey', 'key']);

export function sanitizeBody(value, depth = 0) {
  if (depth > 12 || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = typeof value[i] === 'string' ? sanitizeText(value[i]) : sanitizeBody(value[i], depth + 1);
    return value;
  }
  for (const k of Object.keys(value)) {
    if (SKIP_KEYS.has(k)) continue;
    const v = value[k];
    value[k] = typeof v === 'string' ? sanitizeText(v) : sanitizeBody(v, depth + 1);
  }
  return value;
}
