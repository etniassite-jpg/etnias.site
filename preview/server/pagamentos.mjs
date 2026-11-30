// Infraestrutura de pagamentos (MEGA-UTAC4) — SÓ O CONTRATO, sem gateway real.
// Ligado apenas com PAGAMENTOS_MODO=mock; em qualquer outro caso as rotas respondem 503 (produção fica igual).
//
// Cobrança (POST /api/community, com sessão):
//   { action: 'pagamento_criar', method: 'pix' | 'cartao', target: { type: 'mercado' | 'coletas', id }, amountCents,
//     card?: { token, installments } }   → { pagamento }
//   Cartão: só o TOKEN do gateway. Número, CVV ou validade no corpo são recusados (não passam por este servidor).
//   Pix: devolve copiaECola e qrCode (o mesmo texto; a tela desenha o QR) com validade de 30 minutos.
//   { action: 'pagamento_status', id } → { pagamento } (só quem pagou)
//
// Webhook (POST /api/webhook/pagamento, sem sessão, chamado pelo gateway):
//   Cabeçalhos: x-pagamento-timestamp (ms) e x-pagamento-assinatura = "sha256=" + HMAC-SHA256(`${timestamp}.${corpo cru}`,
//   PAGAMENTOS_WEBHOOK_SECRET) em hex. Mais de 5 minutos de diferença = recusado (reenvio antigo).
//   Corpo: { transactionId, status: 'pago' | 'recusado' | 'expirado' | 'estornado', paidAmountCents? }
//   Atualiza o pedido (state.payments) ligado ao anúncio do Mercado ou à campanha de Coletas. Idempotente.
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { transact } from './store.mjs';
import { legacyItem } from './areas.mjs';
import { marketStatus } from './mercado.mjs';

export const paymentActions = ['pagamento_criar', 'pagamento_status'];
export const PAYMENT_STATUS = ['pendente', 'pago', 'recusado', 'expirado', 'estornado'];
const TRANSITIONS = { pendente: ['pago', 'recusado', 'expirado'], pago: ['estornado'], recusado: [], expirado: [], estornado: [] };
const MIN_CENTS = 100, MAX_CENTS = 1_000_000, MAX_PENDING_PER_USER = 10, PIX_TTL_MS = 30 * 60_000;
const MAX_WEBHOOK_BYTES = 64 * 1024, WEBHOOK_SKEW_MS = 5 * 60_000;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
export const paymentsEnabled = (env = process.env) => env.PAGAMENTOS_MODO === 'mock';
const listOf = state => (state.payments ||= []);

export function paymentView(p) {
  return {
    id: p.id, transactionId: p.transactionId, method: p.method, status: p.status, amountCents: p.amountCents, currency: 'BRL',
    target: p.target, createdAt: p.createdAt, updatedAt: p.updatedAt, mock: true,
    ...(p.method === 'pix' ? { pix: p.pix } : { card: { brand: p.card?.brand || '', last4: p.card?.last4 || '', installments: p.card?.installments || 1 } })
  };
}
function checkTarget(state, me, target) {
  if (!target || typeof target !== 'object') fail(400, 'Diga o que está sendo pago.');
  const id = String(target.id ?? '');
  if (target.type === 'mercado') {
    const x = (state.market || []).find(l => l.id === id);
    if (!x) fail(404, 'Este anúncio não existe mais.');
    if (x.sellerId === me.id) fail(400, 'Quem anunciou não paga o próprio anúncio.');
    if (marketStatus(x) !== 'ativo') fail(409, 'Este anúncio não está mais ativo.');
    return { type: 'mercado', id };
  }
  if (target.type === 'coletas') {
    if (!/^\d+$/.test(id) || !legacyItem('coletas', Number(id))) fail(404, 'Esta campanha não existe mais.');
    return { type: 'coletas', id };
  }
  fail(400, 'Pagamento só para anúncio do Mercado ou campanha de Coletas.');
}
// Pix "copia e cola" de mentira, marcado como MOCK: o formato real (BR Code/EMV) vem do gateway.
const mockPix = (txid, cents) => `MOCK-PIX|txid=${txid}|valor=${(cents / 100).toFixed(2)}|BRL|ETNIAS`;

export function paymentAction(state, me, body, now = Date.now(), env = process.env) {
  if (!paymentsEnabled(env)) fail(503, 'Pagamento online ainda não está disponível.');
  if (body.action === 'pagamento_status') {
    const p = listOf(state).find(x => x.id === body.id && x.payerId === me.id);
    if (!p) fail(404, 'Pagamento não encontrado.');
    return { pagamento: paymentView(p) };
  }
  // pagamento_criar
  if (!['pix', 'cartao'].includes(body.method)) fail(400, 'Escolha Pix ou cartão de crédito.');
  const amountCents = Number(body.amountCents);
  if (!Number.isInteger(amountCents) || amountCents < MIN_CENTS || amountCents > MAX_CENTS) fail(400, 'Valor entre R$ 1,00 e R$ 10.000,00, em centavos.');
  const target = checkTarget(state, me, body.target);
  if (listOf(state).filter(x => x.payerId === me.id && x.status === 'pendente').length >= MAX_PENDING_PER_USER) fail(409, `Você já tem ${MAX_PENDING_PER_USER} pagamentos pendentes.`);
  const id = randomUUID(), transactionId = 'mock_' + id.replace(/-/g, '');
  const p = { id, transactionId, payerId: me.id, method: body.method, amountCents, target, status: 'pendente', history: [{ status: 'pendente', at: now }], createdAt: now, updatedAt: now };
  if (body.method === 'pix') {
    const code = mockPix(transactionId, amountCents);
    p.pix = { copiaECola: code, qrCode: code, expiresAt: now + PIX_TTL_MS };
  } else {
    const card = body.card && typeof body.card === 'object' ? body.card : {};
    if (['number', 'cardNumber', 'pan', 'cvv', 'cvc', 'expiry', 'expMonth', 'expYear'].some(k => k in card)) fail(400, 'Nunca envie os dados do cartão: use o token gerado pelo gateway.');
    if (typeof card.token !== 'string' || !/^[\w-]{8,200}$/.test(card.token)) fail(400, 'Token do cartão inválido.');
    const installments = card.installments == null ? 1 : Number(card.installments);
    if (!Number.isInteger(installments) || installments < 1 || installments > 12) fail(400, 'Parcelas de 1 a 12.');
    // O token não é guardado: no gateway real ele é de uso único e vai direto na chamada de cobrança.
    p.card = { installments, brand: typeof card.brand === 'string' ? card.brand.slice(0, 20) : '', last4: /^\d{4}$/.test(card.last4 || '') ? card.last4 : '' };
  }
  listOf(state).push(p);
  return { pagamento: paymentView(p) };
}

// Assinatura do webhook (mock do formato que o gateway usará).
export function signWebhook(secret, timestamp, raw) {
  return 'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
}
export function verifyWebhook(secret, timestamp, signature, raw, now = Date.now()) {
  if (!secret || typeof signature !== 'string' || !/^\d{10,16}$/.test(String(timestamp || ''))) return false;
  if (Math.abs(now - Number(timestamp)) > WEBHOOK_SKEW_MS) return false;
  const want = Buffer.from(signWebhook(secret, timestamp, raw)), got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}
// Aplica a notificação ao pedido. Devolve o que mudou (ou unchanged quando é reenvio do mesmo estado).
export function applyWebhook(state, event, now = Date.now()) {
  if (!event || typeof event.transactionId !== 'string' || !PAYMENT_STATUS.includes(event.status) || event.status === 'pendente') fail(400, 'Notificação inválida.');
  const p = listOf(state).find(x => x.transactionId === event.transactionId);
  if (!p) fail(404, 'Transação desconhecida.');
  if (p.status === event.status) return { id: p.id, status: p.status, unchanged: true };
  if (!TRANSITIONS[p.status].includes(event.status)) fail(409, `Transição inválida: ${p.status} → ${event.status}.`);
  if (event.status === 'pago' && event.paidAmountCents != null && Number(event.paidAmountCents) !== p.amountCents) fail(409, 'Valor pago diferente do cobrado.');
  p.status = event.status; p.updatedAt = now; p.history.push({ status: event.status, at: now });
  // Reflexo no destino: total confirmado por campanha de Coletas e por anúncio do Mercado (o vendedor decide se marca vendido).
  if (event.status === 'pago' || event.status === 'estornado') {
    const sign = event.status === 'pago' ? 1 : -1;
    const bucket = p.target.type === 'coletas' ? (state.coletasArrecadado ||= {}) : (state.mercadoPago ||= {});
    bucket[p.target.id] = Math.max(0, (bucket[p.target.id] || 0) + sign * p.amountCents);
  }
  return { id: p.id, status: p.status };
}
// Rota HTTP do webhook. Lê o corpo cru (a assinatura é sobre os bytes exatos) e responde JSON curto.
export async function paymentWebhook(req, res, { env = process.env, store = { transact } } = {}) {
  const send = (status, obj) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return send(405, { error: 'Use POST.' });
  if (!paymentsEnabled(env) || !env.PAGAMENTOS_WEBHOOK_SECRET) return send(503, { error: 'Pagamentos desligados.' });
  const parts = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > MAX_WEBHOOK_BYTES) return send(413, { error: 'Corpo grande demais.' }); parts.push(chunk); }
  const raw = Buffer.concat(parts).toString('utf8');
  if (!verifyWebhook(env.PAGAMENTOS_WEBHOOK_SECRET, req.headers['x-pagamento-timestamp'], req.headers['x-pagamento-assinatura'], raw)) return send(401, { error: 'Assinatura inválida.' });
  let event; try { event = JSON.parse(raw); } catch { return send(400, { error: 'JSON inválido.' }); }
  try {
    let result;
    await store.transact(state => { result = applyWebhook(state, event); });
    return send(200, { ok: true, ...result });
  } catch (error) { return send(error.status || 500, { error: error.status ? error.message : 'Erro ao processar.' }); }
}
