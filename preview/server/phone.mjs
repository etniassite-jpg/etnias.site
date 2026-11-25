// Catálogo de países e normalização telefônica internacional no padrão E.164 (CADASTRO-004 e CADASTRO-008).
// Mantém retrocompatibilidade com números brasileiros salvos sem +55 (10 ou 11 dígitos).

export const COUNTRIES = [
  { code: 'BR', name: 'Brasil', dial: '55', flag: '🇧🇷', min: 10, max: 11, placeholder: '(11) 90000-0000' },
  { code: 'PT', name: 'Portugal', dial: '351', flag: '🇵🇹', min: 9, max: 9, placeholder: '912 345 678' },
  { code: 'AO', name: 'Angola', dial: '244', flag: '🇦🇴', min: 9, max: 9, placeholder: '923 456 789' },
  { code: 'MX', name: 'México', dial: '52', flag: '🇲🇽', min: 10, max: 10, placeholder: '55 1234 5678' },
  { code: 'US', name: 'Estados Unidos', dial: '1', flag: '🇺🇸', min: 10, max: 10, placeholder: '(202) 555-0123' },
  { code: 'AR', name: 'Argentina', dial: '54', flag: '🇦🇷', min: 10, max: 11, placeholder: '11 1234-5678' },
  { code: 'BO', name: 'Bolívia', dial: '591', flag: '🇧🇴', min: 8, max: 8, placeholder: '71234567' },
  { code: 'CL', name: 'Chile', dial: '56', flag: '🇨🇱', min: 9, max: 9, placeholder: '9 1234 5678' },
  { code: 'CO', name: 'Colômbia', dial: '57', flag: '🇨🇴', min: 10, max: 10, placeholder: '300 123 4567' },
  { code: 'EC', name: 'Equador', dial: '593', flag: '🇪🇨', min: 9, max: 9, placeholder: '99 123 4567' },
  { code: 'PY', name: 'Paraguai', dial: '595', flag: '🇵🇾', min: 9, max: 9, placeholder: '981 123456' },
  { code: 'PE', name: 'Peru', dial: '51', flag: '🇵🇪', min: 9, max: 9, placeholder: '912 345 678' },
  { code: 'UY', name: 'Uruguai', dial: '598', flag: '🇺🇾', min: 8, max: 9, placeholder: '94 123 456' },
  { code: 'VE', name: 'Venezuela', dial: '58', flag: '🇻🇪', min: 10, max: 10, placeholder: '412 1234567' },
  { code: 'GF', name: 'Guiana Francesa', dial: '594', flag: '🇬🇫', min: 9, max: 9, placeholder: '694 12 34 56' },
  { code: 'GY', name: 'Guiana', dial: '592', flag: '🇬🇾', min: 7, max: 7, placeholder: '612 3456' },
  { code: 'SR', name: 'Suriname', dial: '597', flag: '🇸🇷', min: 7, max: 7, placeholder: '812 3456' },
  { code: 'CA', name: 'Canadá', dial: '1', flag: '🇨🇦', min: 10, max: 10, placeholder: '(416) 555-0199' },
  { code: 'ES', name: 'Espanha', dial: '34', flag: '🇪🇸', min: 9, max: 9, placeholder: '612 34 56 78' },
  { code: 'FR', name: 'França', dial: '33', flag: '🇫🇷', min: 9, max: 9, placeholder: '6 12 34 56 78' },
  { code: 'DE', name: 'Alemanha', dial: '49', flag: '🇩🇪', min: 10, max: 11, placeholder: '151 23456789' },
  { code: 'GB', name: 'Reino Unido', dial: '44', flag: '🇬🇧', min: 10, max: 10, placeholder: '7700 900123' },
  { code: 'IT', name: 'Itália', dial: '39', flag: '🇮🇹', min: 9, max: 10, placeholder: '312 345 6789' },
  { code: 'MZ', name: 'Moçambique', dial: '258', flag: '🇲🇿', min: 9, max: 9, placeholder: '82 123 4567' },
  { code: 'CV', name: 'Cabo Verde', dial: '238', flag: '🇨🇻', min: 7, max: 7, placeholder: '991 12 34' },
  { code: 'GW', name: 'Guiné-Bissau', dial: '245', flag: '🇬🇼', min: 9, max: 9, placeholder: '955 123 456' },
  { code: 'ST', name: 'São Tomé e Príncipe', dial: '239', flag: '🇸🇹', min: 7, max: 7, placeholder: '981 2345' },
  { code: 'TL', name: 'Timor-Leste', dial: '670', flag: '🇹🇱', min: 8, max: 8, placeholder: '7712 3456' },
  { code: 'AU', name: 'Austrália', dial: '61', flag: '🇦🇺', min: 9, max: 9, placeholder: '412 345 678' },
  { code: 'NZ', name: 'Nova Zelândia', dial: '64', flag: '🇳🇿', min: 8, max: 10, placeholder: '21 123 4567' },
  { code: 'JP', name: 'Japão', dial: '81', flag: '🇯🇵', min: 10, max: 10, placeholder: '90-1234-5678' },
  { code: 'INTL', name: 'Outro país (código internacional)', dial: '', flag: '🌐', min: 7, max: 15, placeholder: '+00 000000000' }
];

const BY_CODE = new Map(COUNTRIES.map(c => [c.code, c]));
const BY_DIAL_DESC = COUNTRIES.filter(c => c.dial).sort((a, b) => b.dial.length - a.dial.length);

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

export function countryByCode(code) {
  const key = String(code || '').trim().toUpperCase();
  return BY_CODE.get(key) || null;
}

export function validCountry(code) {
  if (!code) return 'BR';
  const found = countryByCode(code);
  if (!found) fail(400, 'Selecione um país válido.');
  return found.code;
}

/**
 * Normaliza e valida um telefone para o formato E.164 (+<ddi><numero>).
 * Aceita número nacional + país selecionado ou número completo iniciado com "+".
 */
export function normalizePhone(value, countryCode = 'BR') {
  const raw = String(value || '').trim();
  if (!raw) fail(400, 'Informe o número de telefone.');
  const hasPlus = raw.startsWith('+') || raw.startsWith('00');
  const digits = raw.replace(/\D/g, '');
  if (!digits) fail(400, 'Informe o número de telefone.');

  const selected = countryByCode(countryCode) || BY_CODE.get('BR');

  // Entrada em formato internacional explícito (+... ou 00...) ou país genérico INTL.
  if (hasPlus || selected.code === 'INTL') {
    const clean = raw.startsWith('00') ? digits.slice(2) : digits;
    if (clean.length < 7 || clean.length > 15 || clean.startsWith('0')) {
      fail(400, 'Informe o telefone no formato internacional com código do país (ex.: +5511900000000 ou +351912345678).');
    }
    const matched = selected.dial && clean.startsWith(selected.dial)
      ? selected
      : BY_DIAL_DESC.find(c => clean.startsWith(c.dial));
    if (matched) {
      const national = clean.slice(matched.dial.length);
      validateNational(matched, national);
      return { e164: `+${matched.dial}${national}`, country: matched.code, dial: matched.dial };
    }
    return { e164: `+${clean}`, country: selected.code === 'INTL' ? 'INTL' : selected.code, dial: '' };
  }

  // Número informado com o país selecionado.
  let national = digits;
  if (selected.dial && national.startsWith(selected.dial) && national.length > selected.max) {
    national = national.slice(selected.dial.length);
  }
  // Remove 0 inicial comum em discagem local de alguns países (ex.: 011..., 06..., 07700...).
  if (national.startsWith('0') && national.length > selected.min) {
    national = national.slice(1);
  }
  validateNational(selected, national);
  const full = `${selected.dial}${national}`;
  if (full.length > 15) fail(400, 'O número de telefone excede o limite internacional (15 dígitos).');
  return { e164: `+${full}`, country: selected.code, dial: selected.dial };
}

function validateNational(country, national) {
  if (country.code === 'BR') {
    if (!/^[1-9][0-9]9?[0-9]{8}$/.test(national)) {
      fail(400, 'Para o Brasil (+55), informe DDD e número com 10 ou 11 dígitos.');
    }
    return;
  }
  if (national.length < country.min || national.length > country.max) {
    const range = country.min === country.max ? `${country.min} dígitos` : `de ${country.min} a ${country.max} dígitos`;
    fail(400, `Para ${country.name} (+${country.dial}), informe ${range} sem o código do país.`);
  }
}

/**
 * Converte um telefone já salvo no banco/JSON para E.164 de forma tolerante,
 * usado em comparações de unicidade e busca no login sem quebrar contas antigas.
 */
export function legacyPhoneToE164(stored) {
  const raw = String(stored || '').trim();
  if (!raw) return '';
  if (/^\+[1-9]\d{6,14}$/.test(raw)) return raw;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  if (digits.length >= 12 && digits.length <= 15) return `+${digits}`;
  return '';
}

/** Mascara telefone para exibição segura (ex.: +55 ••••••0000). */
export function maskPhone(e164) {
  const clean = legacyPhoneToE164(e164) || String(e164 || '');
  if (clean.length < 6) return clean;
  return `${clean.slice(0, 4)} ••••••${clean.slice(-4)}`;
}

/** Mascara e-mail para exibição segura (ex.: j***@gmail.com). */
export function maskEmail(email) {
  const raw = String(email || '').trim();
  const at = raw.indexOf('@');
  if (at <= 0) return raw;
  const local = raw.slice(0, at);
  const domain = raw.slice(at);
  return `${local[0]}${local.length > 2 ? '***' : '*'}${domain}`;
}
