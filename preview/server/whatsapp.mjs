// Integração gratuita de WhatsApp via WAHA (WhatsApp HTTP API) em container Docker privado na VPS.
// Quando OPY_WHATSAPP_WAHA_URL está configurada, permite parear o número oficial do Etnias por QR Code
// no Painel Admin e enviar códigos/senhas provisórias automaticamente aos participantes via WhatsApp.

const DEFAULT_SESSION = 'default';

function wahaConfig(env = process.env) {
  const baseUrl = String(env.OPY_WHATSAPP_WAHA_URL || '').trim().replace(/\/+$/, '');
  const apiKey = String(env.OPY_WHATSAPP_WAHA_KEY || '').trim();
  const session = String(env.OPY_WHATSAPP_WAHA_SESSION || DEFAULT_SESSION).trim() || DEFAULT_SESSION;
  return { baseUrl, apiKey, session, configured: Boolean(baseUrl) };
}

export const wahaConfigured = (env = process.env) => wahaConfig(env).configured;

function wahaHeaders(apiKey, extra = {}) {
  return { ...(apiKey ? { 'X-Api-Key': apiKey } : {}), ...extra };
}

export function phoneToChatId(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) digits = '55' + digits;
  if (!digits || digits.length < 10) throw Object.assign(new Error('Número de WhatsApp inválido. Informe com DDI e DDD.'), { status: 400 });
  return `${digits}@c.us`;
}

async function resolveChatId(rawPhone, { baseUrl, apiKey, session }, fetchImpl = fetch) {
  const fallbackChatId = phoneToChatId(rawPhone);
  const digits = fallbackChatId.replace(/@.*/, '');
  const candidates = [digits];
  if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
    candidates.push(digits.slice(0, 4) + digits.slice(5));
  } else if (digits.startsWith('55') && digits.length === 12) {
    candidates.push(digits.slice(0, 4) + '9' + digits.slice(4));
  }
  for (const cand of candidates) {
    try {
      const res = await fetchImpl(`${baseUrl}/api/contacts/check-exists?phone=${encodeURIComponent(cand)}&session=${encodeURIComponent(session)}`, {
        signal: AbortSignal.timeout(6000),
        headers: wahaHeaders(apiKey)
      });
      if (res.ok) {
        const info = await res.json().catch(() => null);
        if (info?.numberExists && info?.chatId) return info.chatId;
      }
    } catch {}
  }
  return fallbackChatId;
}

export async function getWahaStatus(env = process.env, fetchImpl = fetch) {
  const { baseUrl, apiKey, session, configured } = wahaConfig(env);
  if (!configured) return { configured: false, status: 'UNCONFIGURED', me: null, qrDataUrl: null };
  try {
    const res = await fetchImpl(`${baseUrl}/api/sessions/${encodeURIComponent(session)}`, {
      signal: AbortSignal.timeout(6000),
      headers: wahaHeaders(apiKey)
    });
    if (res.status === 404) return { configured: true, status: 'STOPPED', me: null, qrDataUrl: null };
    if (!res.ok) return { configured: true, status: 'ERROR', error: `HTTP ${res.status}`, me: null, qrDataUrl: null };
    const data = await res.json();
    const status = String(data.status || 'UNKNOWN').toUpperCase();
    let qrDataUrl = null;
    if (status === 'SCAN_QR_CODE') {
      try {
        const qrRes = await fetchImpl(`${baseUrl}/api/${encodeURIComponent(session)}/auth/qr?format=image`, {
          signal: AbortSignal.timeout(6000),
          headers: wahaHeaders(apiKey, { Accept: 'image/png' })
        });
        if (qrRes.ok) {
          const buf = Buffer.from(await qrRes.arrayBuffer());
          qrDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        }
      } catch {}
    }
    return {
      configured: true,
      status,
      me: data.me ? { id: data.me.id || '', pushName: data.me.pushName || '' } : null,
      qrDataUrl
    };
  } catch (err) {
    return { configured: true, status: 'OFFLINE', error: err?.message || 'Sem conexão com o módulo WhatsApp', me: null, qrDataUrl: null };
  }
}

export async function startWahaSession(env = process.env, fetchImpl = fetch) {
  const { baseUrl, apiKey, session, configured } = wahaConfig(env);
  if (!configured) throw Object.assign(new Error('Módulo WhatsApp ainda não configurado no servidor.'), { status: 503 });
  const cur = await getWahaStatus(env, fetchImpl);
  if (cur.status === 'FAILED' || cur.status === 'SCAN_QR_CODE') {
    await fetchImpl(`${baseUrl}/api/sessions/${encodeURIComponent(session)}/stop`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: wahaHeaders(apiKey)
    }).catch(() => {});
  }
  const startRes = await fetchImpl(`${baseUrl}/api/sessions/${encodeURIComponent(session)}/start`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: wahaHeaders(apiKey, { 'Content-Type': 'application/json' })
  });
  if (startRes.status === 404) {
    await fetchImpl(`${baseUrl}/api/sessions`, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: wahaHeaders(apiKey, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name: session, start: true })
    });
  }
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 800));
    const st = await getWahaStatus(env, fetchImpl);
    if (st.status === 'SCAN_QR_CODE' || st.status === 'WORKING') return st;
  }
  return getWahaStatus(env, fetchImpl);
}

export async function logoutWahaSession(env = process.env, fetchImpl = fetch) {
  const { baseUrl, apiKey, session, configured } = wahaConfig(env);
  if (!configured) throw Object.assign(new Error('Módulo WhatsApp ainda não configurado no servidor.'), { status: 503 });
  await fetchImpl(`${baseUrl}/api/sessions/${encodeURIComponent(session)}/logout`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: wahaHeaders(apiKey, { 'Content-Type': 'application/json' })
  }).catch(() => {});
  return getWahaStatus(env, fetchImpl);
}

export const whatsappAdminActions = ['admin_whatsapp_status', 'admin_whatsapp_start', 'admin_whatsapp_logout', 'admin_whatsapp_test'];

export async function handleWhatsAppAdminAction({ body, env = process.env, fetchImpl = fetch }) {
  if (body.action === 'admin_whatsapp_status') return { whatsapp: await getWahaStatus(env, fetchImpl) };
  if (body.action === 'admin_whatsapp_start') return { whatsapp: await startWahaSession(env, fetchImpl) };
  if (body.action === 'admin_whatsapp_logout') return { whatsapp: await logoutWahaSession(env, fetchImpl) };
  if (body.action === 'admin_whatsapp_test') {
    const to = String(body.to || '').trim();
    const msg = String(body.message || 'Etnias: teste de conexão do módulo WhatsApp para envio de senha provisória.').trim().slice(0, 400);
    await sendWahaText(to, msg, env, fetchImpl);
    return { sent: true, whatsapp: await getWahaStatus(env, fetchImpl) };
  }
  throw Object.assign(new Error('Ação de WhatsApp desconhecida.'), { status: 400 });
}

export async function sendWahaText(phoneE164, text, env = process.env, fetchImpl = fetch) {
  const cfg = wahaConfig(env);
  const { baseUrl, apiKey, session, configured } = cfg;
  if (!configured) throw Object.assign(new Error('Módulo WhatsApp ainda não configurado no servidor.'), { status: 503 });
  const chatId = await resolveChatId(phoneE164, cfg, fetchImpl);
  const res = await fetchImpl(`${baseUrl}/api/sendText`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: wahaHeaders(apiKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ session, chatId, text: String(text || '') })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw Object.assign(new Error(`Falha ao enviar pelo WhatsApp (${res.status}). ${errText.slice(0, 120)}`), { status: 502 });
  }
  return res.json().catch(() => ({ ok: true }));
}
