// Suíte de validação automatizada — Base unificada c662905 (23/11) + Documento Mestre v1.7 (Onda 1 + Pantone + Recuperação).
// Executa contra store isolado em diretório temporário, sem tocar no banco legado nem em produção.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scryptSync, randomBytes } from 'node:crypto';

const dataDir = mkdtempSync(join(tmpdir(), 'opy-v17-test-'));
process.env.OPY_LOCAL_DATA_DIR = dataDir;
process.env.OPY_SESSION_SECRET = 'a'.repeat(48);
process.env.OPY_ADMIN_USERNAMES = 'admin_teste';
process.env.OPY_REGISTER_PER_HOUR = '5';
delete process.env.VERCEL;

const { normalizePhone, legacyPhoneToE164 } = await import('../../preview/server/phone.mjs');
const { hashPassword, checkPassword, needsRehash } = await import('../../preview/server/session.mjs');
const { codeAt } = await import('../../preview/server/totp.mjs');
const { contrastRatio, contrastWarnings } = await import('../../preview/server/auth-branding.mjs');
const { default: handler } = await import('../../preview/server/community.mjs');
const { readState, transact } = await import('../../preview/server/store.mjs');

test.after(() => {
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
});

function mockReq({ method = 'GET', url = '/api/community', body = undefined, cookie = '', ip = '203.0.113.10', host = 'localhost:8101' } = {}) {
  const headers = {
    host,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0',
    'x-forwarded-for': ip
  };
  if (cookie) headers.cookie = cookie;
  if (method === 'POST') headers.origin = `http://${host}`;
  return { method, url, headers, body, socket: { remoteAddress: ip } };
}

async function callApi(opts) {
  const req = mockReq(opts);
  const resHeaders = {};
  let chunks = [];
  const res = {
    statusCode: 200,
    setHeader(k, v) { resHeaders[k.toLowerCase()] = v; },
    end(chunk) { if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); }
  };
  await handler(req, res);
  const raw = Buffer.concat(chunks);
  let json = null;
  if ((resHeaders['content-type'] || '').includes('application/json')) {
    try { json = JSON.parse(raw.toString('utf8')); } catch {}
  }
  const setCookie = String(resHeaders['set-cookie'] || '');
  const cookiePair = setCookie.split(';')[0] || '';
  return { status: res.statusCode, headers: resHeaders, raw, json, cookie: cookiePair };
}

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('CADASTRO-004 & CADASTRO-008: telefone internacional E.164 e retrocompatibilidade BR', () => {
  assert.equal(normalizePhone('(11) 98765-4321', 'BR').e164, '+5511987654321');
  assert.equal(normalizePhone('912 345 678', 'PT').e164, '+351912345678');
  assert.equal(normalizePhone('923 456 789', 'AO').e164, '+244923456789');
  assert.equal(normalizePhone('55 1234 5678', 'MX').e164, '+525512345678');
  assert.equal(normalizePhone('(202) 555-0123', 'US').e164, '+12025550123');
  assert.equal(normalizePhone('+81 90 1234 5678', 'INTL').e164, '+819012345678');
  assert.equal(legacyPhoneToE164('11987654321'), '+5511987654321');
  assert.throws(() => normalizePhone('12345', 'BR'), /Brasil/);
  assert.throws(() => normalizePhone('1234', 'PT'), /Portugal/);
});

test('CADASTRO-002, 004, 008 + LGPD: termos obrigatórios, cadastro BR/internacional, unicidade e troca segura de contatos', async () => {
  const noTerms = await callApi({
    method: 'POST', ip: '198.51.100.1',
    body: { action: 'register', name: 'Sem Termos', username: 'sem_termos', password: 'Password123!', country: 'BR', googleKey: 'semtermos@etnias.test' }
  });
  assert.equal(noTerms.status, 400);

  const rAdmin = await callApi({
    method: 'POST', ip: '198.51.100.1',
    body: {
      action: 'register', name: 'Admin Teste', username: 'admin_teste', password: 'Password123!',
      country: 'BR', googleKey: 'admin@etnias.test', phone: '(11) 91111-2222',
      primaryLanguage: 'Português', otherLanguages: 'Guarani, Espanhol', acceptTerms: true
    }
  });
  assert.equal(rAdmin.status, 200);
  assert.equal(rAdmin.json.me.phone, '+5511911112222');
  assert.equal(rAdmin.json.me.country, 'BR');
  assert.equal(rAdmin.json.me.primaryLanguage, 'Português');

  const rPt = await callApi({
    method: 'POST', ip: '198.51.100.2',
    body: {
      action: 'register', name: 'Maria Lisboa', username: 'maria_pt', password: 'Password123!',
      country: 'PT', googleKey: 'maria@lisboa.test', phone: '912 345 678',
      primaryLanguage: 'Português', acceptTerms: true
    }
  });
  assert.equal(rPt.status, 200);
  assert.equal(rPt.json.me.phone, '+351912345678');
  assert.equal(rPt.json.me.country, 'PT');
  const mariaId = rPt.json.me.id;

  const dupEmail = await callApi({
    method: 'POST', ip: '198.51.100.3',
    body: { action: 'register', name: 'Outro', username: 'outro_user', password: 'Password123!', country: 'US', googleKey: 'maria@lisboa.test', phone: '2025550199', acceptTerms: true }
  });
  assert.equal(dupEmail.status, 409);

  const badPw = await callApi({
    method: 'POST', cookie: rPt.cookie,
    body: { action: 'contact_update', email: 'maria.nova@lisboa.test', phone: '913 456 789', country: 'PT', password: 'WrongPassword!' }
  });
  assert.equal(badPw.status, 403);

  const okUpdate = await callApi({
    method: 'POST', cookie: rPt.cookie,
    body: { action: 'contact_update', email: 'maria.nova@lisboa.test', phone: '913 456 789', country: 'PT', password: 'Password123!' }
  });
  assert.equal(okUpdate.status, 200);
  assert.equal(okUpdate.json.me.id, mariaId);
  assert.equal(okUpdate.json.me.phone, '+351913456789');
  assert.equal(okUpdate.json.me.googleKey, 'maria.nova@lisboa.test');
  assert.ok(okUpdate.cookie && okUpdate.cookie !== rPt.cookie, 'Sessão deve rotacionar ao alterar contatos');
});

test('SEGURANÇA-001, 002, 003, 005: upgrade hash N=65536, 2FA c662905 + renovação de códigos reserva e rate-limit', async () => {
  const salt = randomBytes(16);
  const v1Hash = scryptSync('LegacyPass123!', salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  const legacyStored = { salt: salt.toString('hex'), hash: v1Hash };
  assert.equal(checkPassword('LegacyPass123!', legacyStored), true);
  assert.equal(needsRehash(legacyStored), true);
  assert.equal(needsRehash(hashPassword('StrongPass123!')), false);

  await transact(state => {
    state.accounts.push({
      id: '11111111-1111-4111-8111-111111111111', username: 'legado_v1', name: 'Conta Legada',
      password: legacyStored, googleKey: 'legado@etnias.test', phone: '11933334444', createdAt: Date.now() - 100000
    });
  });

  const loginV1 = await callApi({ method: 'POST', ip: '198.51.100.20', body: { action: 'login', username: 'legado_v1', password: 'LegacyPass123!' } });
  assert.equal(loginV1.status, 200);
  const upgraded = (await readState()).data.accounts.find(a => a.username === 'legado_v1');
  assert.equal(needsRehash(upgraded.password), false);

  const setup = await callApi({ method: 'POST', cookie: loginV1.cookie, body: { action: 'totp_setup' } });
  assert.equal(setup.status, 200);
  assert.ok(setup.json.totp.uri.startsWith('otpauth://totp/'));

  const otherDev = await callApi({ method: 'POST', ip: '198.51.100.22', body: { action: 'login', username: 'legado_v1', password: 'LegacyPass123!' } });
  assert.equal(otherDev.status, 200);

  const stepNow = Math.floor(Date.now() / 30000);
  const codeNow = codeAt(setup.json.totp.secret, stepNow);
  const enabled = await callApi({ method: 'POST', cookie: loginV1.cookie, body: { action: 'totp_enable', code: codeNow } });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.json.totp.backupCodes.length, 8);
  assert.equal((await callApi({ method: 'GET', cookie: otherDev.cookie })).status, 401, 'Outras sessões devem ser encerradas ao ativar 2FA');

  // Renovar códigos reserva (Onda 1)
  const regen = await callApi({ method: 'POST', cookie: loginV1.cookie, body: { action: 'totp_recovery_regenerate', password: 'LegacyPass123!' } });
  assert.equal(regen.status, 200);
  assert.equal(regen.json.totp.backupCodes.length, 8);

  // Login sem código deve exigir 2FA (c662905 needsCode=true)
  const noCode = await callApi({ method: 'POST', ip: '198.51.100.21', body: { action: 'login', username: 'legado_v1', password: 'LegacyPass123!' } });
  assert.equal(noCode.status, 401);
  assert.equal(noCode.json.needsCode, true);

  // Login com novo código reserva funciona uma vez
  const backupOk = await callApi({ method: 'POST', ip: '198.51.100.21', body: { action: 'login', username: 'legado_v1', password: 'LegacyPass123!', code: regen.json.totp.backupCodes[0] } });
  assert.equal(backupOk.status, 200);
  const backupReuse = await callApi({ method: 'POST', ip: '198.51.100.21', body: { action: 'login', username: 'legado_v1', password: 'LegacyPass123!', code: regen.json.totp.backupCodes[0] } });
  assert.equal(backupReuse.status, 401);

  // Rate-limit no register (5/hora -> 6º retorna 429)
  for (let i = 0; i < 5; i++) {
    const r = await callApi({ method: 'POST', ip: '203.0.113.99', body: { action: 'register', name: `Bot ${i}`, username: `bot_rl_${i}`, password: 'Password123!', country: 'US', googleKey: `bot${i}@test.org`, phone: `202555010${i}`, acceptTerms: true } });
    assert.equal(r.status, 200);
  }
  const blocked = await callApi({ method: 'POST', ip: '203.0.113.99', body: { action: 'register', name: 'Bot 6', username: 'bot_rl_6', password: 'Password123!', country: 'US', googleKey: 'bot6@test.org', phone: '2025550106', acceptTerms: true } });
  assert.equal(blocked.status, 429);
});

test('PERFIL-002 + Páginas c662905: criar página, delegar papel e Minhas Páginas em Configurações', async () => {
  const loginAdmin = await callApi({ method: 'POST', ip: '198.51.100.30', body: { action: 'login', username: 'admin_teste', password: 'Password123!' } });
  const loginMaria = await callApi({ method: 'POST', ip: '198.51.100.31', body: { action: 'login', username: 'maria_pt', password: 'Password123!' } });

  assert.equal((await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'page_create', name: 'Coletivo Audiovisual Indígena', category: 'Comunicação', tagline: 'Acervo e oficinas.', city: 'Manaus' } })).status, 200);
  const pageId = (await callApi({ method: 'GET', url: '/api/community?view=pages&scope=mine', cookie: loginAdmin.cookie })).json.pages[0]?.id;
  assert.ok(pageId);

  assert.equal((await callApi({ method: 'GET', url: '/api/community?view=account', cookie: loginAdmin.cookie })).json.managedPages.some(p => p.id === pageId && p.role === 'owner'), true);
  assert.equal((await callApi({ method: 'GET', url: '/api/community?view=account', cookie: loginMaria.cookie })).json.managedPages.some(p => p.id === pageId), false);
  assert.equal((await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'page_role', pageId, username: '@maria_pt', role: 'admin' } })).status, 200);
  assert.equal((await callApi({ method: 'GET', url: '/api/community?view=account', cookie: loginMaria.cookie })).json.managedPages.some(p => p.id === pageId && p.role === 'admin'), true);
});

test('ADMIN-LOGIN-001..004 & INTERNACIONAL-007: personalização do login, WCAG, mídia pública isolada e histórico', async () => {
  assert.equal(contrastRatio('#ffffff', '#000000'), 21);
  assert.ok(contrastWarnings({ textColor: '#dddddd', formBg: '#ffffff' }).length >= 1);

  const loginAdmin = await callApi({ method: 'POST', ip: '198.51.100.40', body: { action: 'login', username: 'admin_teste', password: 'Password123!' } });
  const loginMaria = await callApi({ method: 'POST', ip: '198.51.100.41', body: { action: 'login', username: 'maria_pt', password: 'Password123!' } });

  assert.equal((await callApi({ method: 'POST', cookie: loginMaria.cookie, body: { action: 'admin_branding_save_draft', config: { colors: { pageBg: '#112233' } } } })).status, 403);

  assert.equal((await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'i18n_lang_add', code: 'gn', name: 'Guarani' } })).status, 200);
  assert.equal((await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'i18n_lang_toggle', code: 'gn', enabled: true } })).status, 200);

  const up = await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'admin_branding_upload', slot: 'background', media: { name: 'fundo.png', data: TINY_PNG_DATA_URL } } });
  assert.equal(up.status, 200);
  const bgId = up.json.branding.draft.media.backgroundImageId;
  assert.ok(bgId);

  assert.equal((await callApi({ method: 'GET', url: `/api/media?id=${bgId}` })).status, 401);

  assert.equal((await callApi({
    method: 'POST', cookie: loginAdmin.cookie,
    body: {
      action: 'admin_branding_save_draft',
      config: {
        texts: { 'pt-BR': { title: 'Bem-vindo à Grande Aldeia Digital', registerCta: 'Participar agora' }, gn: { title: 'Tereguahẽ porãite Etnias-pe' } },
        colors: { pageBg: '#f6f0e8', buttonBg: '#1f5c3e', buttonText: '#ffffff' },
        media: { overlayOpacity: 0.45, mobileBehavior: 'hide', imageFit: 'cover', imagePosition: 'top' }
      }
    }
  })).status, 200);

  const pub1 = await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'admin_branding_publish', reason: 'Campanha 2.0' } });
  assert.equal(pub1.status, 200);
  assert.equal(pub1.json.branding.version, 1);
  const v1Id = pub1.json.branding.history[0].id;

  const pubAfter = await callApi({ method: 'GET', url: '/api/community?view=auth_branding' });
  assert.equal(pubAfter.json.version, 1);
  assert.equal(pubAfter.json.config.texts.gn.title, 'Tereguahẽ porãite Etnias-pe');
  assert.equal(pubAfter.json.languages.some(l => l.code === 'gn' && l.badge === '🌐'), true);
  assert.equal((await callApi({ method: 'GET', url: `/api/media?id=${bgId}` })).status, 200);

  await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'admin_branding_publish', config: { colors: { buttonBg: '#7a2e1d' } }, reason: 'Teste v2' } });
  const restored = await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'admin_branding_restore', historyId: v1Id, reason: 'Voltar v1' } });
  assert.equal(restored.status, 200);
  assert.equal(restored.json.branding.published.colors.buttonBg, '#1f5c3e');
});

test('Login com Google (OAuth 2.0 + PKCE) + Recuperação por e-mail e WhatsApp (OTP)', async () => {
  process.env.OPY_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  process.env.OPY_GOOGLE_CLIENT_SECRET = 'test-client-secret';
  const { startGoogleAuth, handleGoogleCallback } = await import('../../preview/server/google-auth.mjs');
  const { createSession, addSession } = await import('../../preview/server/session.mjs');
  const { createTwoFactorChallenge } = await import('../../preview/server/totp.mjs');
  const { stampSession, reactivateOnLogin } = await import('../../preview/server/account.mjs');
  const { isSuspended } = await import('../../preview/server/admin.mjs');
  const { issueRecoveryCode, verifyAndConsumeRecoveryCode, deliverRecoveryCode } = await import('../../preview/server/recovery.mjs');

  const startHeaders = {};
  const startRes = { statusCode: 200, setHeader(k, v) { startHeaders[k.toLowerCase()] = v; }, end() {} };
  startGoogleAuth({ url: '/api/auth/google/start?next=%2Fconfiguracoes%2F', headers: { host: 'homolog.test', 'x-forwarded-proto': 'https' } }, startRes, { secret: process.env.OPY_SESSION_SECRET });
  assert.equal(startRes.statusCode, 302);
  const authUrl = new URL(startHeaders.location);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  const oauthCookie = String(startHeaders['set-cookie']).split(';')[0];

  const fakeFetch = async url => String(url).includes('oauth2.googleapis.com/token')
    ? { ok: true, async json() { return { access_token: 'tok-123' }; } }
    : { ok: true, async json() { return { sub: 'g-sub-999', email: 'novo.google@etnias.test', email_verified: true, name: 'Karuã Google' }; } };
  const okHeaders = {};
  const okRes = { statusCode: 200, setHeader(k, v) { okHeaders[k.toLowerCase()] = v; }, end() {} };
  await handleGoogleCallback(
    { url: `/api/auth/google/callback?code=validcode&state=${authUrl.searchParams.get('state')}`, headers: { host: 'homolog.test', 'x-forwarded-proto': 'https', cookie: oauthCookie, 'user-agent': 'Chrome/120' } },
    okRes,
    { secret: process.env.OPY_SESSION_SECRET, transact, createSession, cookieHeader: t => `opy_visitor=${t}`, createTwoFactorChallenge, stampSession, reactivateOnLogin, addSession, isSuspended, fetchImpl: fakeFetch }
  );
  assert.equal(okRes.statusCode, 302);
  assert.equal(okHeaders.location, '/configuracoes/');
  delete process.env.OPY_GOOGLE_CLIENT_ID;
  delete process.env.OPY_GOOGLE_CLIENT_SECRET;

  // Motor OTP E-mail + WhatsApp
  const envMock = { OPY_BREVO_API_KEY: 'brevo-test', OPY_EMAIL_FROM: 'no-reply@etnias.site', OPY_WHATSAPP_TOKEN: 'wa-tok', OPY_WHATSAPP_PHONE_ID: '12345' };
  const now = Date.now();
  const state = (await readState()).data;
  assert.equal(issueRecoveryCode(state, { channel: 'email', target: 'naoexiste@etnias.test', env: envMock, now }).deliver, null);
  const byEmail = issueRecoveryCode(state, { channel: 'email', target: 'admin@etnias.test', env: envMock, now });
  assert.ok(byEmail.deliver && /^\d{6}$/.test(byEmail.deliver.code));
  assert.throws(() => issueRecoveryCode(state, { channel: 'email', target: 'admin@etnias.test', env: envMock, now: now + 5000 }), /1 minuto/);
  const byWa = issueRecoveryCode(state, { channel: 'whatsapp', target: '(11) 91111-2222', country: 'BR', env: envMock, now: now + 70_000 });
  assert.equal(byWa.deliver.to, '+5511911112222');
  const deliv = await deliverRecoveryCode(byWa.deliver, { env: envMock, fetchImpl: async () => ({ ok: true, async json() { return { messages: [{ id: 'wamid.1' }] }; } }) });
  assert.equal(deliv.delivered, true);
  assert.equal(verifyAndConsumeRecoveryCode(state, { channel: 'whatsapp', target: '+5511911112222', code: byWa.deliver.code, now: now + 72_000 }).username, 'admin_teste');
  assert.throws(() => verifyAndConsumeRecoveryCode(state, { channel: 'whatsapp', target: '+5511911112222', code: byWa.deliver.code, now: now + 73_000 }), /inválido|expirado/);
});

test('Reação Maracá + contador de notificações + preferência de push para reações', async () => {
  const { wantsPush } = await import('../../preview/server/account.mjs');
  assert.equal(wantsPush({ notifyPrefs: { reactions: false } }, 'react-abc'), false);
  assert.equal(wantsPush({ notifyPrefs: { reactions: true } }, 'react-abc'), true);

  const loginAdmin = await callApi({ method: 'POST', ip: '198.51.100.50', body: { action: 'login', username: 'admin_teste', password: 'Password123!' } });
  const loginMaria = await callApi({ method: 'POST', ip: '198.51.100.51', body: { action: 'login', username: 'maria_pt', password: 'Password123!' } });
  assert.equal(loginAdmin.status, 200);
  assert.equal(loginMaria.status, 200);

  const pub = await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'publish', text: 'Teste do botão maracá e notificações', audience: 'public' } });
  assert.equal(pub.status, 200);
  const postId = pub.json.posts.find(p => p.text === 'Teste do botão maracá e notificações')?.id;
  assert.ok(postId);

  const reactOn = await callApi({ method: 'POST', cookie: loginMaria.cookie, body: { action: 'react', postId, reaction: 'like' } });
  assert.equal(reactOn.status, 200);
  assert.equal(reactOn.json.touched.reaction, 'like');
  assert.equal(reactOn.json.touched.reactions.like, 1);

  const snapBefore = await callApi({ method: 'GET', cookie: loginAdmin.cookie });
  assert.ok(snapBefore.json.unreadNotifications >= 1, 'Reação de outra pessoa deve somar no contador de notificações');

  const seen = await callApi({ method: 'POST', cookie: loginAdmin.cookie, body: { action: 'notifications_seen' } });
  assert.equal(seen.status, 200);
  assert.equal(seen.json.unreadNotifications, 0, 'Marcar como visto zera o contador de notificações não acionáveis');

  const reactOff = await callApi({ method: 'POST', cookie: loginMaria.cookie, body: { action: 'react', postId, reaction: '' } });
  assert.equal(reactOff.status, 200);
  assert.equal(reactOff.json.touched.reaction, '');
});
