// Recuperação de senha e confirmação de contato por código de 6 dígitos (e-mail, WhatsApp ou webhook).
// Unifica o fluxo plugável por webhook (OPY_CODE_WEBHOOK_URL) da base 5750fbc1 com entrega direta via
// Brevo HTTP API (OPY_BREVO_API_KEY + OPY_EMAIL_FROM) e Meta WhatsApp Cloud API (OPY_WHATSAPP_TOKEN + OPY_WHATSAPP_PHONE_ID).
// Sem provedor configurado, nunca simula envio: informa honestamente e mantém a senha provisória pela equipe.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { legacyPhoneToE164, normalizePhone } from './phone.mjs';
import { wahaConfigured, sendWahaText } from './whatsapp.mjs';

export const CODE_MINUTES = 15;
export const MAX_ATTEMPTS = 5;
const OTP_TTL_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function recoveryChannelsStatus(env = process.env) {
  const webhook = !!String(env.OPY_CODE_WEBHOOK_URL || '').trim();
  const brevo = !!(String(env.OPY_BREVO_API_KEY || '').trim() && String(env.OPY_EMAIL_FROM || '').trim());
  const whatsappCloud = !!(String(env.OPY_WHATSAPP_TOKEN || '').trim() && String(env.OPY_WHATSAPP_PHONE_ID || '').trim());
  const whatsappWaha = wahaConfigured(env);
  return { email: brevo || webhook, whatsapp: whatsappCloud || whatsappWaha || webhook, webhook, brevo, whatsappCloud, whatsappWaha };
}

export const providerConfigured = (env = process.env) => {
  const c = recoveryChannelsStatus(env);
  return c.email || c.whatsapp || c.webhook;
};

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
const hashLegacyCode = (code, account, purpose, secret) => createHash('sha256').update(`${secret}|${account.id}|${purpose}|${code}`).digest();

// Contas importadas do Etnias 1.0 têm contato vindo do sistema antigo; as novas entram na recuperação após confirmar o contato.
export const eligibleForRecovery = account => !!(account.contactVerified || account.emailVerifiedAt || account.phoneVerifiedAt || account.legacyId != null) && !!contactOf(account);

export function contactOf(account) {
  if (account?.googleKey) return { channel: 'email', to: account.googleKey };
  if (account?.phone) return { channel: 'phone', to: account.phone };
  return null;
}

export function issueCode(account, purpose, secret, now = Date.now()) {
  const code = newCode();
  account.codes = { ...(account.codes || {}), [purpose]: { hash: hashLegacyCode(code, account, purpose, secret).toString('hex'), expiresAt: now + CODE_MINUTES * 60e3, attempts: 0, sentAt: now } };
  return code;
}

export function checkCode(account, purpose, code, secret, now = Date.now()) {
  const slot = account.codes?.[purpose];
  if (!slot) return 'none';
  if (now > slot.expiresAt) { delete account.codes[purpose]; return 'expired'; }
  if (slot.attempts >= MAX_ATTEMPTS) return 'locked';
  const ok = /^\d{6}$/.test(String(code || '')) && timingSafeEqual(hashLegacyCode(String(code), account, purpose, secret), Buffer.from(slot.hash, 'hex'));
  if (!ok) { slot.attempts++; return 'wrong'; }
  delete account.codes[purpose];
  return 'ok';
}

// Entrega via webhook (5750fbc1) ou, na falta de webhook, via Brevo / Meta WhatsApp Cloud API.
export async function deliverCode({ channel, to, code, purpose }, env = process.env, doFetch = fetch) {
  const status = recoveryChannelsStatus(env);
  if (status.webhook) {
    const text = purpose === 'recover'
      ? `Seu código para criar uma nova senha no Etnias: ${code}. Vale ${CODE_MINUTES} minutos. Não compartilhe.`
      : `Seu código para confirmar o contato no Etnias: ${code}. Vale ${CODE_MINUTES} minutos.`;
    try {
      const response = await doFetch(env.OPY_CODE_WEBHOOK_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', ...(env.OPY_CODE_WEBHOOK_TOKEN ? { authorization: `Bearer ${env.OPY_CODE_WEBHOOK_TOKEN}` } : {}) },
        body: JSON.stringify({ channel, to, purpose, code, text })
      });
      return response.ok;
    } catch { return false; }
  }
  const directChannel = channel === 'phone' ? 'whatsapp' : channel;
  if ((directChannel === 'email' && status.brevo) || (directChannel === 'whatsapp' && (status.whatsappCloud || status.whatsappWaha))) {
    try {
      const target = directChannel === 'whatsapp' ? (legacyPhoneToE164(to) || to) : to;
      await deliverRecoveryCode({ channel: directChannel, to: target, code, accountName: 'Participante' }, { env, fetchImpl: doFetch });
      return true;
    } catch { return false; }
  }
  return false;
}

// --- Fluxo dedicado de recuperação por e-mail ou WhatsApp (Onda 1 / PERFIL-001 / SEGURANÇA-004) ---
function hashOtp(code, saltHex) {
  return createHmac('sha256', Buffer.from(saltHex, 'hex')).update(`opy-otp-v1:${code}`).digest('hex');
}

function verifyOtp(code, saltHex, expectedHex) {
  const actual = Buffer.from(hashOtp(code, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function normalizeRecoveryTarget(channel, rawTarget, country = 'BR') {
  if (channel === 'email') {
    const email = String(rawTarget || '').trim().toLowerCase();
    if (!email || email.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail(400, 'Informe um endereço de e-mail válido.');
    }
    return email;
  }
  if (channel === 'whatsapp') {
    return normalizePhone(rawTarget, country).e164;
  }
  fail(400, 'Escolha recuperar por e-mail ou WhatsApp.');
}

function findAccountByTarget(state, channel, normalizedTarget, expectedAccountId = '') {
  const accounts = state.accounts || [];
  return accounts.find(acc => {
    if (expectedAccountId && acc.id !== expectedAccountId) return false;
    if (channel === 'email') return (acc.googleKey || '').toLowerCase() === normalizedTarget;
    if (channel === 'whatsapp') return legacyPhoneToE164(acc.phone) === normalizedTarget;
    return false;
  }) || null;
}

function isContactEligible(account, channel, env = process.env) {
  if (String(env.OPY_REQUIRE_VERIFIED_RECOVERY || '') === '1') {
    if (account.contactVerified || account.legacyId != null) {
      return channel === 'email' ? !!account.googleKey : !!legacyPhoneToE164(account.phone);
    }
    return channel === 'email' ? !!account.emailVerifiedAt : !!account.phoneVerifiedAt;
  }
  return channel === 'email' ? !!account.googleKey : !!legacyPhoneToE164(account.phone);
}

export function issueRecoveryCode(state, { channel, target, country = 'BR', accountId = '', env = process.env, now = Date.now() }) {
  const channels = recoveryChannelsStatus(env);
  if (!channels[channel]) {
    const label = channel === 'email' ? 'e-mail (Brevo)' : 'WhatsApp (Meta Cloud API)';
    fail(503, `O envio automático por ${label} ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.`);
  }
  const normalized = normalizeRecoveryTarget(channel, target, country);
  state.recoveryCodes ||= {};
  for (const [id, entry] of Object.entries(state.recoveryCodes)) {
    if (!entry || entry.expiresAt <= now) delete state.recoveryCodes[id];
  }
  const account = findAccountByTarget(state, channel, normalized, accountId);
  if (!account || !isContactEligible(account, channel, env)) {
    return { normalized, deliver: null };
  }
  const existing = state.recoveryCodes[account.id];
  if (existing && now - existing.createdAt < COOLDOWN_MS) {
    fail(429, 'Aguarde 1 minuto antes de solicitar outro código.');
  }
  const code = newCode();
  const salt = randomBytes(16).toString('hex');
  state.recoveryCodes[account.id] = {
    channel,
    target: normalized,
    salt,
    hash: hashOtp(code, salt),
    createdAt: now,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    used: false
  };
  return {
    normalized,
    deliver: { channel, to: normalized, code, accountName: account.name || 'Participante' }
  };
}

export function verifyAndConsumeRecoveryCode(state, { channel, target, country = 'BR', code, accountId = '', now = Date.now() }) {
  const normalized = normalizeRecoveryTarget(channel, target, country);
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) fail(400, 'Informe o código numérico de 6 dígitos.');
  state.recoveryCodes ||= {};
  const account = findAccountByTarget(state, channel, normalized, accountId);
  const entry = account ? state.recoveryCodes[account.id] : null;
  if (!account || !entry || entry.used || entry.channel !== channel || entry.target !== normalized) {
    fail(400, 'Código inválido ou expirado. Solicite um novo código.');
  }
  if (entry.expiresAt <= now) {
    delete state.recoveryCodes[account.id];
    fail(400, 'Este código expirou. Solicite um novo código.');
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    delete state.recoveryCodes[account.id];
    fail(429, 'Limite de tentativas atingido para este código. Solicite um novo código.');
  }
  if (!verifyOtp(cleanCode, entry.salt, entry.hash)) {
    entry.attempts += 1;
    if (entry.attempts >= MAX_ATTEMPTS) delete state.recoveryCodes[account.id];
    fail(400, 'Código incorreto. Confira os 6 dígitos e tente novamente.');
  }
  entry.used = true;
  delete state.recoveryCodes[account.id];
  return account;
}

export async function deliverRecoveryCode({ channel, to, code, accountName }, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  if (channel === 'email' && status.brevo) {
    const apiKey = String(env.OPY_BREVO_API_KEY || '').trim();
    const fromEmail = String(env.OPY_EMAIL_FROM || '').trim();
    const fromName = String(env.OPY_EMAIL_FROM_NAME || 'Etnias').trim();
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: to, name: accountName }],
        subject: 'Seu código de recuperação de senha — Etnias',
        textContent: `Olá, ${accountName}.\n\nUse este código temporário para redefinir sua senha no Etnias: ${code}\n\nO código vale por 10 minutos e funciona uma única vez. Nunca compartilhe este código.\nSe você não pediu esta recuperação, ignore esta mensagem.`
      })
    });
    if (!res.ok) fail(502, 'Não foi possível enviar o e-mail de recuperação agora. Tente novamente em instantes.');
    return { delivered: true };
  }
  if (channel === 'whatsapp' && status.whatsappWaha && !status.whatsappCloud) {
    const body = `Etnias: seu código temporário de recuperação é *${code}*. Vale por 10 minutos e funciona uma única vez. Não compartilhe com ninguém.`;
    try {
      await sendWahaText(to, body, env, fetchImpl);
      return { delivered: true };
    } catch {
      fail(502, 'Não foi possível enviar o código pelo WhatsApp agora. Verifique se o WhatsApp oficial do Etnias está conectado.');
    }
  }
  if (channel === 'whatsapp' && status.whatsappCloud) {
    const token = String(env.OPY_WHATSAPP_TOKEN || '').trim();
    const phoneId = String(env.OPY_WHATSAPP_PHONE_ID || '').trim();
    const template = String(env.OPY_WHATSAPP_AUTH_TEMPLATE || '').trim();
    const lang = String(env.OPY_WHATSAPP_AUTH_LANG || 'pt_BR').trim();
    const digits = to.replace(/\D/g, '');
    const payload = template
      ? {
          messaging_product: 'whatsapp',
          to: digits,
          type: 'template',
          template: {
            name: template,
            language: { code: lang },
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
            ]
          }
        }
      : {
          messaging_product: 'whatsapp',
          to: digits,
          type: 'text',
          text: { body: `Etnias: seu código temporário de recuperação é ${code}. Vale por 10 minutos e funciona uma única vez.` }
        };
    const res = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) fail(502, 'Não foi possível enviar o código pelo WhatsApp agora. Tente novamente em instantes.');
    return { delivered: true };
  }
  if (status.webhook) {
    const ok = await deliverCode({ channel: channel === 'whatsapp' ? 'phone' : channel, to, code, purpose: 'recover' }, env, fetchImpl);
    if (!ok) fail(502, 'Não foi possível enviar o código de recuperação agora. Tente novamente em instantes.');
    return { delivered: true };
  }
  fail(503, 'O envio automático ainda não está configurado neste servidor.');
}

export async function notifyPasswordChanged(account, channel, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  try {
    if (channel === 'email' && status.brevo && account.googleKey) {
      await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'api-key': String(env.OPY_BREVO_API_KEY).trim(), 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { name: String(env.OPY_EMAIL_FROM_NAME || 'Etnias').trim(), email: String(env.OPY_EMAIL_FROM).trim() },
          to: [{ email: account.googleKey, name: account.name || 'Participante' }],
          subject: 'Sua senha no Etnias foi alterada',
          textContent: `Olá, ${account.name || 'Participante'}.\n\nConfirmamos que a senha da sua conta no Etnias foi redefinida com sucesso. Se você não reconhece esta alteração, entre em contato imediatamente com a equipe do Etnias.`
        })
      });
    }
  } catch {
    // Falha na notificação secundária não desfaz a troca já confirmada.
  }
}
