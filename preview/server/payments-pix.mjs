// Etnias Pagamentos 2.0 — Gerador Pix EMVCo (BACEN), QR Code SVG nativo (ISO/IEC 18004),
// criptografia AES-256-GCM para dados bancários/sensíveis e adaptador preparado para futuras APIs bancárias.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// --- 1. Criptografia AES-256-GCM para dados bancários e chaves sensíveis (§13) ---
function deriveEncKey(secret) {
  const base = String(secret || process.env.OPY_PAYMENTS_ENC_KEY || process.env.OPY_SESSION_SECRET || 'etnias-pagamentos-dev-fallback-key');
  return createHash('sha256').update(`etnias-pagamentos-v2:${base}`).digest();
}

export function encryptSensitive(plainText, secret) {
  const str = String(plainText ?? '');
  if (!str) return '';
  const key = deriveEncKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function decryptSensitive(value, secret) {
  const str = String(value ?? '');
  if (!str) return '';
  if (!str.startsWith('enc:v1:')) return str;
  const parts = str.slice(7).split('.');
  if (parts.length !== 3) return '';
  try {
    const key = deriveEncKey(secret);
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskPixKey(key) {
  const s = String(key || '').trim();
  if (s.length <= 6) return s ? '***' : '';
  return `${s.slice(0, 3)}•••${s.slice(-3)}`;
}

// --- 2. Gerador Pix BR Code padrão EMVCo / BACEN (CRC16-CCITT) (§6) ---
function asciiSafe(str, max) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .\-/@+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function tlv(id, value) {
  const v = String(value ?? '');
  const len = String(Buffer.byteLength(v, 'utf8')).padStart(2, '0');
  return `${id}${len}${v}`;
}

export function crc16Ccitt(payload) {
  let crc = 0xFFFF;
  const buf = Buffer.from(String(payload), 'utf8');
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixBrCode({ pixKey, receiverName, receiverCity, amountCents, txid, description = '' }) {
  let key = String(pixKey || '').trim();
  if (!key) return '';
  // Padrão BACEN EMVCo: chaves CNPJ/CPF devem ir apenas com dígitos (14 ou 11 dígitos)
  if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(key) || /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(key)) {
    key = key.replace(/\D/g, '');
  }
  const name = asciiSafe(receiverName || 'ETNIAS TECNOLOGIA', 25) || 'ETNIAS TECNOLOGIA';
  const city = asciiSafe(receiverCity || 'BRASILIA', 15) || 'BRASILIA';
  const cleanTxid = String(txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const desc = asciiSafe(description, 40);

  const gui = tlv('00', 'br.gov.bcb.pix');
  const keyField = tlv('01', key);
  const descField = desc ? tlv('02', desc) : '';
  const mai = tlv('26', gui + keyField + descField);

  const parts = [
    tlv('00', '01'),              // Payload Format Indicator
    mai,                          // Merchant Account Information (Pix)
    tlv('52', '0000'),            // Merchant Category Code
    tlv('53', '986'),             // Currency BRL (986)
    ...(Number(amountCents) > 0 ? [tlv('54', (Number(amountCents) / 100).toFixed(2))] : []),
    tlv('58', 'BR'),              // Country Code
    tlv('59', name),              // Merchant Name
    tlv('60', city),              // Merchant City
    tlv('62', tlv('05', cleanTxid)) // Additional Data Field (txid)
  ];
  const body = `${parts.join('')}6304`;
  return `${body}${crc16Ccitt(body)}`;
}

// --- 3. Gerador QR Code SVG puro (ISO/IEC 18004, Byte Mode, ECC-L/M, versões 1–14) ---
// Sem dependências externas nem serviços de terceiros — 100% compatível com CSP restrita.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const out = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ out[0];
    for (let j = 0; j < ecLen - 1; j++) out[j] = out[j + 1];
    out[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) out[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return out;
}

// Tabela ECC Level L (suficiente para Pix em tela e suporta até 458 bytes na versão 14)
// [version, totalCodewords, ecPerBlock, blocksG1, dataPerBlockG1, blocksG2, dataPerBlockG2, alignCoords]
const QR_VERSIONS_L = [
  null,
  [1, 26, 7, 1, 19, 0, 0, []],
  [2, 44, 10, 1, 34, 0, 0, [6, 18]],
  [3, 70, 15, 1, 55, 0, 0, [6, 22]],
  [4, 100, 20, 1, 80, 0, 0, [6, 26]],
  [5, 134, 26, 1, 108, 0, 0, [6, 30]],
  [6, 172, 18, 2, 68, 0, 0, [6, 34]],
  [7, 196, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 242, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 292, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 346, 18, 2, 68, 2, 69, [6, 28, 50]],
  [11, 404, 20, 4, 81, 0, 0, [6, 30, 54]],
  [12, 466, 24, 2, 92, 2, 93, [6, 32, 58]],
  [13, 532, 26, 4, 107, 0, 0, [6, 34, 62]],
  [14, 581, 30, 3, 115, 1, 116, [6, 26, 46, 66]]
];

function computeFormatBits(mask) {
  // ECC Level L = 01 (bits 4..3), mask = 3 bits (2..0)
  const data = (0b01 << 3) | (mask & 0b111);
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
  return (ver << 12) | rem;
}

export function encodeQrMatrix(text) {
  const bytes = Buffer.from(String(text || ''), 'utf8');
  let spec = null;
  for (let v = 1; v < QR_VERSIONS_L.length; v++) {
    const s = QR_VERSIONS_L[v];
    const capBytes = s[3] * s[4] + s[5] * s[6];
    const headerBits = v <= 9 ? 4 + 8 : 4 + 16;
    if (Math.ceil((headerBits + bytes.length * 8) / 8) <= capBytes) {
      spec = s;
      break;
    }
  }
  if (!spec) throw new Error('Conteúdo excede a capacidade máxima do QR Code.');

  const [ver, , ecLen, b1, d1, b2, d2, align] = spec;
  const totalDataBytes = b1 * d1 + b2 * d2;
  const bits = [];
  const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalDataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xEC, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }
  const dataCw = new Uint8Array(totalDataBytes);
  for (let i = 0; i < totalDataBytes; i++) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i * 8 + j];
    dataCw[i] = val;
  }

  // Split blocks and compute RS ECC
  const blocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const blk = dataCw.subarray(offset, offset + d1);
    blocks.push(blk);
    eccBlocks.push(rsRemainder(blk, ecLen));
    offset += d1;
  }
  for (let i = 0; i < b2; i++) {
    const blk = dataCw.subarray(offset, offset + d2);
    blocks.push(blk);
    eccBlocks.push(rsRemainder(blk, ecLen));
    offset += d2;
  }

  // Interleave
  const codewords = [];
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of blocks) if (i < blk.length) codewords.push(blk[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const ecc of eccBlocks) codewords.push(ecc[i]);
  }

  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Uint8Array(size));
  const fn = Array.from({ length: size }, () => new Uint8Array(size));
  const setFn = (r, c, v) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mat[r][c] = v ? 1 : 0;
    fn[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (
          r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        );
        setFn(tr + r, tc + c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of align) {
    for (const ac of align) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
          setFn(ar + r, ac + c, dark);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { setFn(8, i, 0); setFn(i, 8, 0); }
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, 0);
    setFn(size - 1 - i, 8, 0);
  }
  setFn(size - 8, 8, 1);

  // Version info (ver >= 7)
  if (ver >= 7) {
    const vBits = computeVersionBits(ver);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >> i) & 1;
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // Place data bits (zigzag) + mask 0 ((r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = (((size - 1 - right) >> 1) % 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? (size - 1 - vert) : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (fn[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        const masked = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
        mat[r][c] = masked;
      }
    }
  }

  // Write format bits
  const fBits = computeFormatBits(maskId);
  for (let i = 0; i <= 5; i++) mat[8][i] = (fBits >> (14 - i)) & 1;
  mat[8][7] = (fBits >> 8) & 1;
  mat[8][8] = (fBits >> 7) & 1;
  mat[7][8] = (fBits >> 6) & 1;
  for (let i = 9; i < 15; i++) mat[14 - i][8] = (fBits >> (14 - i)) & 1;
  for (let i = 0; i < 8; i++) mat[8][size - 1 - i] = (fBits >> i) & 1;
  for (let i = 0; i < 7; i++) mat[size - 7 + i][8] = (fBits >> (14 - i)) & 1;

  return mat;
}

export function generateQrSvg(text, { margin = 3, fg = '#182c34', bg = '#ffffff' } = {}) {
  const str = String(text || '').trim();
  if (!str) return '';
  const mat = encodeQrMatrix(str);
  const n = mat.length;
  const total = n + margin * 2;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) path += `M${c + margin},${r + margin}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR Code Pix"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${path}" fill="${fg}"/></svg>`;
}

export function generateQrDataUrl(text) {
  const svg = generateQrSvg(text);
  if (!svg) return '';
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

// --- 4. Adaptador de Provedor de Pagamentos (Preparado para expansão futura §1, §2.10, §17.10) ---
export function getPaymentProviderAdapter(mode = 'manual_pix_v1') {
  return {
    mode: String(mode || 'manual_pix_v1'),
    automated: false,
    supportsAutoConfirm: false,
    generateCharge({ pixKey, receiverName, receiverCity, amountCents, transactionCode, description }) {
      const payload = buildPixBrCode({ pixKey, receiverName, receiverCity, amountCents, txid: transactionCode, description });
      return {
        providerMode: 'manual_pix_v1',
        pixPayload: payload,
        qrSvgDataUrl: payload ? generateQrDataUrl(payload) : ''
      };
    },
    // Hooks reservados para futuras integrações (PSP/Open Finance/Webhooks) sem alterar o núcleo financeiro.
    async parseWebhookEvent() {
      throw Object.assign(new Error('Integração bancária automática desativada na fase manual (v1).'), { status: 501 });
    },
    async executeAutomatedPayout() {
      throw Object.assign(new Error('Repasse bancário automático desativado na fase manual (v1).'), { status: 501 });
    }
  };
}
