// Login com Google via OAuth 2.0 + OpenID Connect com PKCE (S256) e cookie state assinado.
// Zero dependências externas: usa node:crypto e fetch nativo do Node 22.
// Só fica ativo quando OPY_GOOGLE_CLIENT_ID e OPY_GOOGLE_CLIENT_SECRET estão configurados no ambiente.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const OAUTH_COOKIE = 'opy_g_oauth';
const OAUTH_TTL_MS = 10 * 60 * 1000;

export function googleAuthConfig(env = process.env) {
  const clientId = String(env.OPY_GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(env.OPY_GOOGLE_CLIENT_SECRET || '').trim();
  return { enabled: !!(clientId && clientSecret), clientId, clientSecret };
}

function safeNext(value) {
  const v = String(value || '/');
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\') || v.includes('://')) return '/';
  return v;
}

function originOf(req) {
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const host = req.headers.host || '127.0.0.1:8101';
  return `${proto}://${host}`;
}

function secureFlag(env = process.env) {
  return env.VERCEL || env.NODE_ENV === 'production' ? '; Secure' : '';
}

function signCookieData(obj, secret) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(`opy-google-oauth-v1:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyCookieData(raw, secret, now = Date.now()) {
  if (typeof raw !== 'string' || !raw.includes('.')) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret).update(`opy-google-oauth-v1:${payload}`).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!obj || typeof obj.exp !== 'number' || obj.exp <= now) return null;
    return obj;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  const prefix = `${name}=`;
  return (req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(prefix))?.slice(prefix.length) || '';
}

function redirect(res, location, cookies = []) {
  res.statusCode = 302;
  if (cookies.length) res.setHeader('Set-Cookie', cookies.length === 1 ? cookies[0] : cookies);
  res.setHeader('Location', location);
  return res.end();
}

function uniqueUsername(accounts, email, name) {
  const baseRaw = (String(email || '').split('@')[0] || String(name || 'usuario'))
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9._]/g, '').replace(/^[._]+/, '');
  let base = baseRaw.slice(0, 18);
  if (base.length < 3) base = `user${base}`;
  const taken = new Set((accounts || []).map(a => (a.username || '').toLowerCase()));
  if (!taken.has(base)) return base;
  for (let i = 1; i < 1000; i++) {
    const candidate = `${base.slice(0, 20)}${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `u${randomBytes(4).toString('hex')}`;
}

export function startGoogleAuth(req, res, { secret, env = process.env, now = Date.now() }) {
  const cfg = googleAuthConfig(env);
  if (!cfg.enabled) return redirect(res, '/entrar/?auth_error=google_indisponivel');

  const reqUrl = new URL(req.url, originOf(req));
  const next = safeNext(reqUrl.searchParams.get('next') || '/');
  const state = randomBytes(16).toString('hex');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirectUri = `${originOf(req)}/api/auth/google/callback`;

  const token = signCookieData({ state, verifier, next, redirectUri, exp: now + OAUTH_TTL_MS }, secret);
  const cookie = `${OAUTH_COOKIE}=${token}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=600${secureFlag(env)}`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', cfg.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  return redirect(res, authUrl.toString(), [cookie]);
}

export async function handleGoogleCallback(req, res, {
  secret,
  transact,
  createSession,
  cookieHeader,
  createTwoFactorChallenge,
  stampSession,
  reactivateOnLogin,
  addSession,
  isSuspended,
  env = process.env,
  fetchImpl = fetch,
  now = Date.now()
}) {
  const clearOauthCookie = `${OAUTH_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(env)}`;
  const cfg = googleAuthConfig(env);
  if (!cfg.enabled) return redirect(res, '/entrar/?auth_error=google_indisponivel', [clearOauthCookie]);

  const reqUrl = new URL(req.url, originOf(req));
  if (reqUrl.searchParams.get('error')) {
    return redirect(res, '/entrar/?auth_error=google_cancelado', [clearOauthCookie]);
  }
  const code = reqUrl.searchParams.get('code') || '';
  const stateParam = reqUrl.searchParams.get('state') || '';
  const saved = verifyCookieData(readCookie(req, OAUTH_COOKIE), secret, now);
  if (!code || !saved || !stateParam || stateParam.length !== saved.state.length || !timingSafeEqual(Buffer.from(stateParam), Buffer.from(saved.state))) {
    return redirect(res, '/entrar/?auth_error=google_estado_invalido', [clearOauthCookie]);
  }

  let tokenJson, userinfo;
  try {
    const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: saved.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: saved.verifier
      }).toString()
    });
    tokenJson = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok || !tokenJson?.access_token) {
      return redirect(res, '/entrar/?auth_error=google_token_falhou', [clearOauthCookie]);
    }

    // Valida audience do id_token quando retornado pelo Google.
    if (tokenJson.id_token) {
      const parts = String(tokenJson.id_token).split('.');
      if (parts.length === 3) {
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        if (claims.aud !== cfg.clientId) {
          return redirect(res, '/entrar/?auth_error=google_token_invalido', [clearOauthCookie]);
        }
      }
    }

    const infoRes = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` }
    });
    userinfo = await infoRes.json().catch(() => null);
    if (!infoRes.ok || !userinfo?.sub || !userinfo?.email || userinfo.email_verified !== true) {
      return redirect(res, '/entrar/?auth_error=google_email_nao_verificado', [clearOauthCookie]);
    }
  } catch {
    return redirect(res, '/entrar/?auth_error=google_conexao', [clearOauthCookie]);
  }

  const sub = String(userinfo.sub);
  const email = String(userinfo.email).trim().toLowerCase();
  const displayName = String(userinfo.name || email.split('@')[0] || 'Participante').trim().slice(0, 40);
  const preIssuedId = randomUUID();
  const candidateSession = await createSession(preIssuedId, secret, now);
  stampSession(candidateSession.session, req.headers['user-agent'], now);

  let outcome;
  await transact(state => {
    state.accounts ||= [];
    let account = state.accounts.find(a => a.googleSub === sub)
      || state.accounts.find(a => (a.googleKey || '').toLowerCase() === email);

    if (account) {
      if (isSuspended(account, now)) { outcome = { kind: 'suspended' }; return; }
      account.googleSub = sub;
      if (!account.googleKey) account.googleKey = email;
      account.emailVerifiedAt ||= now;
      if (account.totp?.enabledAt || account.totp?.enabled) {
        outcome = { kind: 'twofa', accountId: account.id };
        return;
      }
      reactivateOnLogin(account);
      outcome = { kind: 'existing', accountId: account.id };
      return;
    }

    if (state.accounts.length >= (Number(env.OPY_MAX_ACCOUNTS) || 20000)) {
      outcome = { kind: 'limit' };
      return;
    }
    const username = uniqueUsername(state.accounts, email, displayName);
    account = {
      id: preIssuedId,
      username,
      name: displayName.length >= 2 ? displayName : 'Participante',
      password: null,
      googleKey: email,
      googleSub: sub,
      emailVerifiedAt: now,
      phone: '',
      country: 'BR',
      createdAt: now
    };
    addSession(account, candidateSession.session);
    state.accounts.push(account);
    outcome = { kind: 'created', token: candidateSession.token };
  });

  if (outcome.kind === 'suspended') return redirect(res, '/entrar/?auth_error=conta_suspensa', [clearOauthCookie]);
  if (outcome.kind === 'limit') return redirect(res, '/entrar/?auth_error=limite_contas', [clearOauthCookie]);
  if (outcome.kind === 'twofa') {
    const challenge = createTwoFactorChallenge(outcome.accountId, secret, now);
    const dest = `/entrar/?twofa=${encodeURIComponent(challenge)}&next=${encodeURIComponent(saved.next)}`;
    return redirect(res, dest, [clearOauthCookie]);
  }
  if (outcome.kind === 'created') {
    return redirect(res, saved.next, [clearOauthCookie, cookieHeader(outcome.token)]);
  }

  // Conta existente sem 2FA: emite sessão assinada para o accountId existente.
  const existingIssued = await createSession(outcome.accountId, secret, now);
  stampSession(existingIssued.session, req.headers['user-agent'], now);
  await transact(state => {
    const acc = (state.accounts || []).find(a => a.id === outcome.accountId);
    if (acc) addSession(acc, existingIssued.session);
  });
  return redirect(res, saved.next, [clearOauthCookie, cookieHeader(existingIssued.token)]);
}
