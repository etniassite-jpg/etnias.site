// Sanitização de entrada (XSS) aplicada ao corpo de TODA ação POST, antes de qualquer módulo (community, chat, pages, mercado…)
// ler o texto e gravá-lo no banco. Sem dependência externa: reaproveita o plainText() e acrescenta o que ele não cobre.
//  - <script>, <style>, <iframe>, <object>, <embed>, <noscript>, <template> saem COM o conteúdo;
//  - as demais tags saem (plainText); entidades codificadas (&lt;script&gt;) são decodificadas e limpas de novo, até estabilizar;
//  - "javascript:", "vbscript:", "livescript:" e "data:text/html" perdem o esquema;
//  - atributos de evento soltos (onclick=, onerror= …) perdem o "=".
//  - um "<" que sobre colado a uma letra ("<scr", "x<y") ganha um espaço ("< scr"), para não poder abrir tag.
// Texto comum ("a < b", "<3", "Tom & Jerry") passa intacto. Campos que não são texto de pessoa (senhas, códigos, tokens, sinalização
// WebRTC, mídia em base64, SVG — que tem o svg-safe próprio) NÃO são tocados: alterá-los quebraria login, chamadas ou anexos.
//
// DOIS CONTEXTOS (UTAC1.1, Frente E): o mesmo texto precisa de réguas diferentes conforme onde vai ser usado.
//  * sanitizeText(v)          → contexto ATRIBUTO/HTML (o de sempre). Um "<" colado a letra vira "< " mesmo sem ">" — é o que
//                               impede "<img src=x" de abrir tag quando o valor cai num innerHTML.
//  * sanitizeText(v, 'text')  → contexto TEXTO PURO de pessoa (renderizado com textContent). Segue o tokenizador do navegador:
//                               só uma sequência com "<" + letra/"!"/"?" E um ">" de fecho é markup; "x<y", "a < b", "x<3" e
//                               "2 < 3 < 4" ficam INTACTOS. "JavaScript: a linguagem" também fica: esquema só cai quando o ":" é
//                               seguido de algo que não seja espaço (é endereço, não prosa).
import { plainText } from './plain-text.mjs';

const BLOCK_OPEN = /<\s*(script|style|iframe|object|embed|noscript|template)\b/gi;
const TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/i;
// Tag completa (com ">" de fecho). Usada no modo texto: sem ">" o navegador não abre tag, devolve o "<" como texto.
const TAG_SEQ = /<\/?[a-z!?][^<>]*>/gi;
// SEG4: remover TODA sequencia "<letra ... >" destruia prosa legitima - "se x<y e y>0 entao" virava "se x0 entao",
// "a<b e c>d" virava "ad", "use <Enter> para confirmar" perdia o <Enter>. No modo texto so e markup o que traz
// sinal de atributo/fecho ("=" ou "/", de que todo XSS precisa: onerror=, href=, <svg/onload) ou o nome de um
// elemento perigoso. Tags cosmeticas sem atributo (<b>, <i>, <Enter>) ficam como texto - num textContent nao fazem nada.
const RISKY_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'applet', 'frameset', 'frame', 'svg', 'math',
  'img', 'image', 'video', 'audio', 'source', 'track', 'link', 'meta', 'base', 'form', 'input', 'button', 'textarea',
  'select', 'option', 'marquee', 'template', 'noscript', 'plaintext', 'xmp', 'isindex', 'keygen', 'details', 'dialog',
  'slot', 'portal',
  // SEG4-2: entram em RCDATA/raw text e engolem o resto do documento ate ao fecho (ou ate ao fim).
  'title', 'noembed', 'noframes', 'listing', 'pre']);
function looksLikeMarkup(seq) {
  if (/[=/\\]/.test(seq.slice(1))) return true;         // atributo, fecho, "svg/onload" ou escape "<b\\script>"
  const m = /^<\/?([a-z][a-z0-9-]*)/i.exec(seq);
  return !!m && RISKY_TAGS.has(m[1].toLowerCase());
}
const SCHEME = /(?:java|vb|live)\s*script\s*:|data\s*:\s*text\/html/gi;
// No modo texto o esquema só é perigoso quando cola no resto (javascript:alert(1)); "JavaScript: a linguagem" é prosa.
const SCHEME_TEXT = /(?:java|vb|live)\s*script\s*:(?=[^\s]|$)/gi;
const DATA_HTML = /data\s*:\s*text\/html/gi;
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

function clean(value, plain) {
  let s = value;
  for (let i = 0; i < 6; i++) {
    const prev = s;
    s = stripBlocks(s);
    // SEG4-2: "<!--" sem fecho transforma o resto do documento em comentario. No texto puro, sai.
    s = plain ? s.replace(/<!--/g, '').replace(TAG_SEQ, m => (looksLikeMarkup(m) ? '' : m)) : plainText(s);
    // Só decodifica entidades quando isso revela marcação ativa — "Tom &amp; Jerry" fica como veio.
    if (!plain && s.includes('&')) {
      const decoded = decodeEntities(s);
      if (TAG.test(decoded) || (SCHEME.test(decoded) && !SCHEME.test(s))) s = decoded;
      SCHEME.lastIndex = 0;
    }
    s = s.replace(plain ? SCHEME_TEXT : SCHEME, '').replace(HANDLER, m => m.replace(/\s*=$/, ''));
    if (plain) s = s.replace(DATA_HTML, '');
    if (s === prev) break;
  }
  // Resto de tag que não fechou ("<scr", "<img src=x" sem ">"): um espaço depois do "<" impede o navegador de abrir uma tag.
  // No modo texto NÃO se aplica: é o que preserva "x<y" — e, sem ">", o navegador também não abre tag ali.
  return plain ? s : s.replace(/<(?=[a-z!/?])/gi, '< ');
}

// mode 'text' = texto puro de pessoa (textContent). Qualquer outro valor mantém o comportamento de atributo/HTML de sempre.
export function sanitizeText(value, mode) {
  if (typeof value !== 'string' || value === '') return value;
  return clean(value, mode === 'text');
}

// Texto puro de pessoa, para quem preferir o nome explícito.
export const sanitizePlainText = value => sanitizeText(value, 'text');

// Chaves cujo valor não é texto de pessoa e por isso não passa pela limpeza (nem o que estiver dentro delas).
// Cada uma com o motivo — a lista é auditada (UTAC1.1, Frente D); sem motivo, a chave não entra.
export const SKIP_KEYS = new Set([
  'password',        // senha em claro no registo/login — limpar mudaria a senha e ninguém entraria
  'newPassword',     // par novo da troca de senha
  'currentPassword', // par atual da troca de senha
  'current',         // alias usado por password_change (o "atual")
  'next',            // alias usado por password_change (o "novo") — SEG4: limpar gravava outra senha
  'code',            // código de verificação/recuperação (alfabeto próprio, validado por igualdade)
  'token',           // token de sessão, de recuperação e de push — opaco, comparado por igualdade
  'googleKey',       // HMAC do e-mail Google (nunca o e-mail em claro) — opaco
  'key',             // chave de push (p256dh/auth) e chaves internas de protocolo — opaco
  'sdp',             // sinalização WebRTC: SDP é protocolo, não texto de pessoa
  'candidate',       // sinalização WebRTC: candidato ICE
  'offer',           // sinalização WebRTC: oferta
  'answer',          // sinalização WebRTC: resposta
  'subscription',    // objeto de inscrição push (endpoint + keys)
  'endpoint',        // URL do endpoint de push
  'svg',             // SVG tem sanitizador próprio (svg-safe.mjs) — aqui só se corromperia o desenho
]);

// 'data' saiu da lista acima de propósito (UTAC1.1): era o único skip que escondia TEXTO de pessoa (submissions.data e
// pedidos da IARA usam a chave). Agora só escapa quando é, de facto, binário — base64 de imagem/áudio/vídeo — porque
// limpar bytes corrompe o anexo. Qualquer outro valor em 'data' é tratado como texto normal.
export const isBinaryBlob = v => typeof v === 'string' && (/^data:[^,]*;base64,/i.test(v) || (v.length >= 200 && /^[A-Za-z0-9+/\r\n=]+$/.test(v)));

// Chaves que PRECISAM de limpeza mesmo quando o nome sugere "metadado". Não é usada para decidir nada: existe para o teste
// e para quem lê o código saber que estas nunca podem entrar em SKIP_KEYS (nome de arquivo vira alt text, legenda é texto
// de pessoa, alt é descrição de imagem, bio/título/descrição são texto livre).
export const SIM_SANITIZE = new Set(['name', 'caption', 'alt', 'text', 'bio', 'title', 'description', 'synopsis', 'subject', 'body', 'reason', 'message', 'location', 'username']);

// P2-1 (UTAC UX-FIX) — DÍVIDA ACTIVA, NÃO É BUG A CORRIGIR AQUI.
// O hook de entrada (community.mjs, chamada `sanitizeBody(body)` sem textKeys) limpa todo o body em MODO ATRIBUTO. Efeito
// medido HOJE em produção: `x<y` vira `x< y` e «se x<y e y>0 entao» vira «se x0 entao» — PERDA DE PROSA do
// utilizador, sem aviso, em publicações, comentários e mensagens. Não é cosmético.
// O modo TEXTO (`sanitizeText(v,'text')`, abaixo) resolve-o e está coberto: tests/opy/utac1-1.mjs (29 testes,
// incl. «sanitizeText(text): prosa legítima passa INTACTA»), entregue no UTAC1.1 (e0ec9f10; SEG4b 11026844).
// LIGAR O MODO TEXTO NO HOOK FOI ADIADO POR DECISÃO DO OPERADOR: body.text serve publicação, comentário E mensagem
// direta ao mesmo tempo, logo ligar aqui muda a régua dos três de uma vez. Fica para o merge da release/2026-11-30.
// Até lá, P2-1 está PARCIALMENTE FECHADO: a infra está pronta e testada, o hook não — a perda de prosa continua
// ACTIVA em produção. Quem ler isto não deve assumir que a perda parou.
// Ver tests/opy/utac1-1.mjs ("sanitizeText(text): prosa legítima passa INTACTA") e docs/SANITIZE.md.
export function sanitizeBody(value, depth = 0, textKeys = null) {
  if (depth > 12 || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = typeof value[i] === 'string' ? sanitizeText(value[i]) : sanitizeBody(value[i], depth + 1, textKeys);
    return value;
  }
  for (const k of Object.keys(value)) {
    if (SKIP_KEYS.has(k)) continue;
    const v = value[k];
    if (k === 'data' && isBinaryBlob(v)) continue;
    // textKeys é opt-in: sem ela, o comportamento é exatamente o de antes. Quem quiser o contexto texto puro num campo
    // (body.text de post, comentário, bio, nome…) passa a lista — a decisão de ligar isso no hook é do operador.
    const plain = !!textKeys && (textKeys.has ? textKeys.has(k) : textKeys.includes?.(k));
    value[k] = typeof v === 'string' ? sanitizeText(v, plain ? 'text' : undefined) : sanitizeBody(v, depth + 1, textKeys);
  }
  return value;
}
