// Etnias Entregas 2.0 — Cliente oficial da API Melhor Envio v2 + OAuth 2.0 + Consulta CEP (§14, §15, §19).
// Todas as chamadas externas ocorrem exclusivamente no servidor, sobre HTTPS, sem expor credenciais no navegador.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { decimalToCents, centsToDecimal } from './shipping-db.mjs';

export const MELHOR_ENVIO_BASES = {
  sandbox: 'https://sandbox.melhorenvio.com.br',
  production: 'https://melhorenvio.com.br'
};

// Escopos mínimos necessários conforme §14.3 e documentação oficial Melhor Envio
export const MELHOR_ENVIO_SCOPES = [
  'cart-read',
  'cart-write',
  'companies-read',
  'companies-write',
  'coupons-read',
  'coupons-write',
  'notifications-read',
  'orders-read',
  'products-read',
  'products-write',
  'purchases-read',
  'shipping-calculate',
  'shipping-cancel',
  'shipping-checkout',
  'shipping-companies',
  'shipping-generate',
  'shipping-preview',
  'shipping-print',
  'shipping-share',
  'shipping-tracking',
  'ecommerce-shipping',
  'users-read'
].join(' ');

export const ACCESS_TOKEN_TTL_MS = 30 * 864e5;  // 30 dias (§14)
export const REFRESH_TOKEN_TTL_MS = 45 * 864e5; // 45 dias (§14)
export const REFRESH_MARGIN_MS = 24 * 3600_000; // Renovar proativamente 24h antes de expirar

export function baseUrlFor(environment = 'sandbox') {
  if (process.env.MELHOR_ENVIO_API_BASE) {
    return String(process.env.MELHOR_ENVIO_API_BASE).replace(/\/+$/, '');
  }
  return environment === 'production' ? MELHOR_ENVIO_BASES.production : MELHOR_ENVIO_BASES.sandbox;
}

function buildHeaders(accessToken, userAgentEmail = 'contato@etnias.site') {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': `Etnias Entregas 2.0 (${String(userAgentEmail || 'contato@etnias.site').trim()})`
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

async function meRequest({ environment = 'sandbox', path, method = 'GET', accessToken = '', body = null, userAgentEmail = 'contato@etnias.site', fetchImpl = globalThis.fetch, timeoutMs = 15000 }) {
  const url = `${baseUrlFor(environment)}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method,
      headers: buildHeaders(accessToken, userAgentEmail),
      ...(body !== null ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    if (!res.ok) {
      const msg = json?.message || json?.error_description || json?.error || (typeof json?.errors === 'object' ? Object.values(json.errors).flat().join('; ') : '') || `Erro HTTP ${res.status} na API do Melhor Envio.`;
      const err = Object.assign(new Error(String(msg)), {
        status: res.status === 401 ? 401 : (res.status >= 500 ? 502 : res.status),
        upstreamStatus: res.status,
        upstreamBody: json,
        retryable: res.status === 429 || res.status >= 500
      });
      throw err;
    }
    return json;
  } catch (err) {
    if (err?.upstreamStatus) throw err;
    throw Object.assign(new Error(`API Melhor Envio indisponível: ${err?.message || 'falha de rede'}`), {
      status: 503,
      upstreamStatus: 0,
      retryable: true
    });
  } finally {
    clearTimeout(timer);
  }
}

// --- 1. OAuth 2.0 (§14) ---
export function buildAuthorizeUrl({ environment = 'sandbox', clientId, redirectUri, state, scope = MELHOR_ENVIO_SCOPES }) {
  const base = baseUrlFor(environment);
  const qs = new URLSearchParams({
    client_id: String(clientId || ''),
    redirect_uri: String(redirectUri || ''),
    response_type: 'code',
    scope,
    state: String(state || '')
  });
  return `${base}/oauth/authorize?${qs.toString()}`;
}

export async function exchangeAuthorizationCode({ environment = 'sandbox', clientId, clientSecret, redirectUri, code, userAgentEmail, fetchImpl, now = Date.now() }) {
  const data = await meRequest({
    environment,
    path: '/oauth/token',
    method: 'POST',
    userAgentEmail,
    fetchImpl,
    body: {
      grant_type: 'authorization_code',
      client_id: String(clientId),
      client_secret: String(clientSecret),
      redirect_uri: String(redirectUri),
      code: String(code)
    }
  });
  const expiresInMs = Number(data?.expires_in) > 0 ? Number(data.expires_in) * 1000 : ACCESS_TOKEN_TTL_MS;
  return {
    tokenType: data.token_type || 'Bearer',
    accessToken: String(data.access_token || ''),
    refreshToken: String(data.refresh_token || ''),
    expiresAt: now + expiresInMs,
    refreshExpiresAt: now + REFRESH_TOKEN_TTL_MS,
    obtainedAt: now
  };
}

export async function refreshAccessToken({ environment = 'sandbox', clientId, clientSecret, refreshToken, userAgentEmail, fetchImpl, now = Date.now() }) {
  const data = await meRequest({
    environment,
    path: '/oauth/token',
    method: 'POST',
    userAgentEmail,
    fetchImpl,
    body: {
      grant_type: 'refresh_token',
      client_id: String(clientId),
      client_secret: String(clientSecret),
      refresh_token: String(refreshToken)
    }
  });
  const expiresInMs = Number(data?.expires_in) > 0 ? Number(data.expires_in) * 1000 : ACCESS_TOKEN_TTL_MS;
  return {
    tokenType: data.token_type || 'Bearer',
    accessToken: String(data.access_token || ''),
    refreshToken: String(data.refresh_token || refreshToken),
    expiresAt: now + expiresInMs,
    refreshExpiresAt: now + REFRESH_TOKEN_TTL_MS,
    obtainedAt: now
  };
}

// --- 2. Cotação de frete em tempo real (§5) ---
export async function calculateFreight({ environment, accessToken, userAgentEmail, fromPostalCode, toPostalCode, products = [], pkg = null, options = {}, services = '', fetchImpl }) {
  const payload = {
    from: { postal_code: String(fromPostalCode || '').replace(/\D/g, '') },
    to: { postal_code: String(toPostalCode || '').replace(/\D/g, '') },
    options: {
      receipt: !!options.receipt,
      own_hand: !!options.ownHand
    }
  };
  if (services) payload.services = String(services);
  if (Array.isArray(products) && products.length) {
    payload.products = products.map(p => ({
      id: String(p.id || ''),
      width: Number(p.width),
      height: Number(p.height),
      length: Number(p.length),
      weight: Number(p.weight),
      insurance_value: Number(p.insuranceValue || 0),
      quantity: Math.max(1, Math.trunc(Number(p.quantity || 1)))
    }));
  } else if (pkg) {
    payload.package = {
      height: Number(pkg.height),
      width: Number(pkg.width),
      length: Number(pkg.length),
      weight: Number(pkg.weight)
    };
    if (options.insuranceValue > 0) payload.options.insurance_value = Number(options.insuranceValue);
  }

  const raw = await meRequest({
    environment,
    path: '/api/v2/me/shipment/calculate',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: payload
  });

  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : (raw && typeof raw === 'object' ? [raw] : []));
  return list
    .filter(item => item && !item.error && (item.custom_price != null || item.price != null))
    .map(item => {
      const priceCents = decimalToCents(item.custom_price ?? item.price);
      const deliveryTime = Math.max(1, Math.trunc(Number(item.custom_delivery_time ?? item.delivery_time ?? 0) || 1));
      const packages = Array.isArray(item.packages) ? item.packages : [];
      return {
        serviceId: String(item.id),
        serviceName: String(item.name || ''),
        companyId: String(item.company?.id || ''),
        companyName: String(item.company?.name || 'Transportadora'),
        companyPicture: String(item.company?.picture || ''),
        price: centsToDecimal(priceCents),
        priceCents,
        currency: item.currency || 'R$',
        deliveryTime,
        deliveryRange: item.custom_delivery_range || item.delivery_range || { min: deliveryTime, max: deliveryTime },
        packagesCount: packages.length || 1,
        additionalServices: item.additional_services || {},
        raw: item
      };
    })
    .filter(opt => opt.priceCents > 0)
    .sort((a, b) => a.priceCents - b.priceCents);
}

// --- 3. Fluxo de Compra, Geração, Impressão e Cancelamento de Etiquetas (§8) ---
export async function addShipmentToCart({ environment, accessToken, userAgentEmail, payload, fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/cart',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: payload
  });
}

export async function checkoutShipments({ environment, accessToken, userAgentEmail, orderIds = [], fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/shipment/checkout',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: { orders: orderIds.map(String) }
  });
}

export async function generateShipmentLabels({ environment, accessToken, userAgentEmail, orderIds = [], fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/shipment/generate',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: { orders: orderIds.map(String) }
  });
}

export async function printShipmentLabels({ environment, accessToken, userAgentEmail, orderIds = [], mode = 'private', fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/shipment/print',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: { mode, orders: orderIds.map(String) }
  });
}

export async function cancelMelhorEnvioShipment({ environment, accessToken, userAgentEmail, providerOrderId, reasonId = '2', description = 'Cancelamento solicitado pelo sistema Etnias Entregas', fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/shipment/cancel',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: {
      order: {
        id: String(providerOrderId),
        reason_id: String(reasonId),
        description: String(description).slice(0, 200)
      }
    }
  });
}

export async function trackMelhorEnvioShipments({ environment, accessToken, userAgentEmail, orderIds = [], fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/shipment/tracking',
    method: 'POST',
    accessToken,
    userAgentEmail,
    fetchImpl,
    body: { orders: orderIds.map(String) }
  });
}

export async function getMelhorEnvioBalance({ environment, accessToken, userAgentEmail, fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me/balance',
    method: 'GET',
    accessToken,
    userAgentEmail,
    fetchImpl
  });
}

export async function getMelhorEnvioProfile({ environment, accessToken, userAgentEmail, fetchImpl }) {
  return await meRequest({
    environment,
    path: '/api/v2/me',
    method: 'GET',
    accessToken,
    userAgentEmail,
    fetchImpl
  });
}

export async function getMelhorEnvioCompanies({ environment, accessToken, userAgentEmail, fetchImpl }) {
  const raw = await meRequest({
    environment,
    path: '/api/v2/me/shipment/companies',
    method: 'GET',
    accessToken,
    userAgentEmail,
    fetchImpl
  });
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : []);
  return list.map(c => ({
    id: String(c.id || ''),
    name: String(c.name || ''),
    picture: String(c.picture || ''),
    services: Array.isArray(c.services) ? c.services.map(s => ({ id: String(s.id || ''), name: String(s.name || '') })) : []
  })).filter(c => c.name);
}

// --- 4. Mapeamento fiel de eventos/status do Melhor Envio para os 13 estados internos (§11) ---
export function mapProviderStatusToInternal(providerStatus = '', eventText = '') {
  const st = String(providerStatus || '').toLowerCase().trim();
  const ev = String(eventText || '').toLowerCase().trim();

  if (st === 'canceled' || st === 'cancelled' || st === 'order.cancelled' || ev.includes('cancelad')) return 'cancelado';
  if (st === 'delivered' || st === 'order.delivered' || ev.includes('entregue ao destinat')) return 'entregue';
  if (st === 'undelivered' || st === 'order.undelivered' || ev.includes('não entregue') || ev.includes('nao entregue') || ev.includes('devolvid') || ev.includes('devolução')) {
    return ev.includes('devol') ? 'devolucao' : 'problema_no_envio';
  }
  if (ev.includes('saiu para entrega') || ev.includes('out for delivery')) return 'saiu_para_entrega';
  if (ev.includes('tentativa de entrega') || ev.includes('carteiro não atendido') || ev.includes('destinatário ausente')) return 'tentativa_de_entrega';
  if (st === 'suspended' || st === 'paused' || st === 'order.suspended' || st === 'order.paused' || ev.includes('extravio') || ev.includes('avariad') || ev.includes('roub')) return 'problema_no_envio';
  if (ev.includes('em trânsito') || ev.includes('em transito') || ev.includes('encaminhado') || ev.includes('transferência') || ev.includes('transferencia')) return 'em_transito';
  if (st === 'posted' || st === 'order.posted' || ev.includes('postado') || ev.includes('objeto coletado')) return 'postado';
  if (st === 'generated' || st === 'order.generated') return 'etiqueta_gerada';
  if (st === 'released' || st === 'order.released') return 'aguardando_etiqueta';
  if (st === 'pending' || st === 'order.pending') return 'aguardando_preparacao';
  return null;
}

// --- 5. Verificação opcional de assinatura de webhook (X-ME-Signature) ---
export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  const sec = String(secret || '').trim();
  if (!sec) return true; // Sem segredo configurado: aceita apenas se payload válido + deduplicação
  const sig = String(signatureHeader || '').trim();
  if (!sig) return false;
  try {
    const expectedB64 = createHmac('sha256', sec).update(rawBody).digest('base64');
    const expectedHex = createHmac('sha256', sec).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(sig);
    for (const cand of [expectedB64, expectedHex]) {
      const candBuf = Buffer.from(cand);
      if (sigBuf.length === candBuf.length && timingSafeEqual(sigBuf, candBuf)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

// --- 6. Consulta de CEP pelo servidor (§3.3) com cache em memória ---
const cepCache = new Map();
const CEP_TTL_MS = 24 * 3600_000;

export async function lookupPostalCode(rawCep, { fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const cep = String(rawCep || '').replace(/\D/g, '');
  if (cep.length !== 8) {
    throw Object.assign(new Error('Informe um CEP válido com 8 dígitos.'), { status: 400 });
  }
  const hit = cepCache.get(cep);
  if (hit && hit.expiresAt > now) return hit.data;

  // Permite endpoint local de CEP em testes automatizados
  const customBase = process.env.OPY_CEP_API_BASE ? String(process.env.OPY_CEP_API_BASE).replace(/\/+$/, '') : '';
  const urls = customBase
    ? [`${customBase}/${cep}.json`]
    : [`https://viacep.com.br/ws/${cep}/json/`, `https://brasilapi.com.br/api/cep/v1/${cep}`];

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) continue;
      const j = await res.json();
      if (j?.erro) continue;
      const out = {
        postalCode: `${cep.slice(0, 5)}-${cep.slice(5)}`,
        digits: cep,
        street: String(j.logradouro || j.street || '').trim(),
        neighborhood: String(j.bairro || j.neighborhood || '').trim(),
        city: String(j.localidade || j.city || '').trim(),
        state: String(j.uf || j.state || '').trim().toUpperCase()
      };
      if (out.city && out.state) {
        cepCache.set(cep, { data: out, expiresAt: now + CEP_TTL_MS });
        if (cepCache.size > 2000) cepCache.clear();
        return out;
      }
    } catch {
      // tenta próximo provedor
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    postalCode: `${cep.slice(0, 5)}-${cep.slice(5)}`,
    digits: cep,
    street: '',
    neighborhood: '',
    city: '',
    state: '',
    manualRequired: true
  };
}
