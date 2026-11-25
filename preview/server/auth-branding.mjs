// Personalização do cadastro e login pelo painel administrativo (ADMIN-LOGIN-001 a ADMIN-LOGIN-004).
// Textos independentes por idioma, cores hex validadas com checagem de contraste WCAG AA,
// imagens com transparência/enquadramento/comportamento mobile + fallback sólido, rascunho, publicação e histórico.
import { randomUUID } from 'node:crypto';

export const brandingActions = [
  'admin_branding_save_draft',
  'admin_branding_upload',
  'admin_branding_publish',
  'admin_branding_restore',
  'admin_branding_reset'
];

export const TEXT_FIELDS = [
  ['title', 'Título principal', 120],
  ['subtitle', 'Subtítulo', 240],
  ['welcomeMessage', 'Mensagem de boas-vindas', 240],
  ['institutionalText', 'Texto institucional', 500],
  ['guidance', 'Orientações de acesso', 300],
  ['helperEmail', 'Mensagem auxiliar do e-mail', 160],
  ['helperPhone', 'Mensagem auxiliar do telefone', 160],
  ['helperPassword', 'Mensagem auxiliar da senha', 160],
  ['registerCta', 'Chamada para cadastro', 80],
  ['recoveryInstructions', 'Instruções de recuperação de conta', 320]
];

export const DEFAULT_BRANDING = {
  texts: {
    'pt-BR': {
      title: 'Etnias, a rede social dos povos indígenas',
      subtitle: 'A aldeia digital dos povos indígenas do Brasil: publique, converse, aprenda e fortaleça sua comunidade.',
      welcomeMessage: '',
      institutionalText: '',
      guidance: 'Tinha conta no Etnias? Entre com o mesmo usuário e senha.',
      helperEmail: 'Informe um e-mail válido para acesso e recuperação.',
      helperPhone: 'Escolha o país e informe seu número no formato local ou internacional.',
      helperPassword: 'No mínimo 8 caracteres.',
      registerCta: 'Criar conta',
      recoveryInstructions: 'Esqueceu a senha? Fale com a equipe do Etnias para receber uma senha provisória.'
    }
  },
  colors: {
    pageBg: '#f6f0e8',
    formBg: '#fffdf9',
    inputBg: '#f2eae0',
    buttonBg: '#b84a27',
    buttonText: '#ffffff',
    titleColor: '#31261d',
    textColor: '#31261d',
    linkColor: '#8a5d36',
    overlayColor: '#31261d'
  },
  media: {
    backgroundImageId: '',
    sideImageId: '',
    logoImageId: '',
    overlayOpacity: 0.35,
    imageFit: 'cover',
    imagePosition: 'center',
    mobileBehavior: 'compact'
  }
};

const COLOR_KEYS = Object.keys(DEFAULT_BRANDING.colors);
const FITS = ['cover', 'contain'];
const POSITIONS = ['center', 'top', 'bottom', 'left', 'right'];
const MOBILE_MODES = ['show', 'compact', 'hide'];
const HEX = /^#[0-9a-fA-F]{6}$/;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function plainText(value, max) {
  if (typeof value !== 'string') return '';
  // Remove caracteres de controle mantendo quebras simples se houver; texto sempre é renderizado via textContent.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relação de contraste WCAG 2.1 entre duas cores hexadecimais (1.0 a 21.0). */
export function contrastRatio(hexA, hexB) {
  if (!HEX.test(hexA || '') || !HEX.test(hexB || '')) return 0;
  const l1 = luminance(hexA);
  const l2 = luminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/** Verifica pares críticos de leitura (WCAG AA >= 4.5:1) para alertar no painel administrativo. */
export function contrastWarnings(colors) {
  const c = { ...DEFAULT_BRANDING.colors, ...(colors || {}) };
  const checks = [
    ['Texto sobre formulário', c.textColor, c.formBg, 4.5],
    ['Título sobre fundo da página', c.titleColor, c.pageBg, 3.0],
    ['Texto do botão sobre cor do botão', c.buttonText, c.buttonBg, 4.5],
    ['Links sobre formulário', c.linkColor, c.formBg, 4.5],
    ['Texto sobre campos de entrada', c.textColor, c.inputBg, 4.5]
  ];
  return checks
    .map(([label, fg, bg, min]) => {
      const ratio = contrastRatio(fg, bg);
      return ratio < min ? { label, ratio, min, fg, bg } : null;
    })
    .filter(Boolean);
}

function normalizeConfig(input, fallback = DEFAULT_BRANDING) {
  const base = clone(fallback);
  const out = {
    texts: clone(base.texts),
    colors: { ...base.colors },
    media: { ...base.media }
  };

  if (input?.texts && typeof input.texts === 'object') {
    for (const [lang, entries] of Object.entries(input.texts)) {
      if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(lang) || !entries || typeof entries !== 'object') continue;
      const cleanLang = {};
      for (const [key, , max] of TEXT_FIELDS) {
        if (entries[key] !== undefined) cleanLang[key] = plainText(String(entries[key] ?? ''), max);
      }
      out.texts[lang] = { ...(out.texts[lang] || {}), ...cleanLang };
    }
  }

  if (input?.colors && typeof input.colors === 'object') {
    for (const key of COLOR_KEYS) {
      if (input.colors[key] === undefined) continue;
      const val = String(input.colors[key] || '').trim().toLowerCase();
      if (!HEX.test(val)) fail(400, `Cor inválida em "${key}". Use código hexadecimal como #b84a27.`);
      out.colors[key] = val;
    }
  }

  if (input?.media && typeof input.media === 'object') {
    const m = input.media;
    for (const idKey of ['backgroundImageId', 'sideImageId', 'logoImageId']) {
      if (m[idKey] !== undefined) {
        const v = String(m[idKey] || '').trim();
        if (v && !/^[a-f0-9-]{36}$/.test(v)) fail(400, 'Identificador de imagem inválido.');
        out.media[idKey] = v;
      }
    }
    if (m.overlayOpacity !== undefined) {
      const op = Number(m.overlayOpacity);
      if (!Number.isFinite(op) || op < 0 || op > 0.9) fail(400, 'A transparência da sobreposição deve ficar entre 0% e 90%.');
      out.media.overlayOpacity = Math.round(op * 100) / 100;
    }
    if (m.imageFit !== undefined) {
      if (!FITS.includes(m.imageFit)) fail(400, 'Enquadramento inválido.');
      out.media.imageFit = m.imageFit;
    }
    if (m.imagePosition !== undefined) {
      if (!POSITIONS.includes(m.imagePosition)) fail(400, 'Posição da imagem inválida.');
      out.media.imagePosition = m.imagePosition;
    }
    if (m.mobileBehavior !== undefined) {
      if (!MOBILE_MODES.includes(m.mobileBehavior)) fail(400, 'Escolha como a imagem aparece no celular.');
      out.media.mobileBehavior = m.mobileBehavior;
    }
  }

  return out;
}

function brandingState(state) {
  if (!state.authBranding || typeof state.authBranding !== 'object') {
    state.authBranding = {
      draft: clone(DEFAULT_BRANDING),
      published: clone(DEFAULT_BRANDING),
      version: 0,
      publishedAt: 0,
      publishedBy: '',
      draftUpdatedAt: 0,
      draftUpdatedBy: '',
      history: []
    };
  }
  state.authBranding.draft ||= clone(DEFAULT_BRANDING);
  state.authBranding.published ||= clone(DEFAULT_BRANDING);
  state.authBranding.history ||= [];
  return state.authBranding;
}

function attachMediaUrls(config) {
  const c = clone(config);
  const m = c.media || {};
  c.media = {
    ...DEFAULT_BRANDING.media,
    ...m,
    backgroundImageUrl: m.backgroundImageId ? `/api/media?id=${m.backgroundImageId}` : '',
    sideImageUrl: m.sideImageId ? `/api/media?id=${m.sideImageId}` : '',
    logoImageUrl: m.logoImageId ? `/api/media?id=${m.logoImageId}` : ''
  };
  return c;
}

function referencedIds(b) {
  const set = new Set();
  const add = cfg => {
    for (const k of ['backgroundImageId', 'sideImageId', 'logoImageId']) {
      if (cfg?.media?.[k]) set.add(cfg.media[k]);
    }
  };
  add(b.draft);
  add(b.published);
  for (const h of b.history || []) add(h.snapshot);
  return set;
}

/** IDs de imagens liberados para leitura pública na tela /entrar/. Nunca inclui anexos privados de usuários. */
export function publicBrandingMediaIds(state, { includeDraft = false } = {}) {
  const b = state?.authBranding;
  const set = new Set();
  if (!b) return set;
  const add = cfg => {
    for (const k of ['backgroundImageId', 'sideImageId', 'logoImageId']) {
      if (cfg?.media?.[k]) set.add(cfg.media[k]);
    }
  };
  add(b.published);
  if (includeDraft) {
    add(b.draft);
    for (const h of b.history || []) add(h.snapshot);
  }
  return set;
}

/** Visão pública (somente leitura) consumida pela tela /entrar/. */
export function publicBrandingView(state, { previewDraft = false, isAdmin = false } = {}) {
  const b = brandingState(state);
  const useDraft = previewDraft && isAdmin;
  const cfg = useDraft ? b.draft : b.published;
  return {
    config: attachMediaUrls(cfg),
    version: b.version || 0,
    publishedAt: b.publishedAt || 0,
    isDraft: useDraft
  };
}

/** Visão completa exibida no Centro de gestão (apenas administradores). */
export function adminBrandingView(state) {
  const b = brandingState(state);
  return {
    draft: attachMediaUrls(b.draft),
    published: attachMediaUrls(b.published),
    version: b.version || 0,
    publishedAt: b.publishedAt || 0,
    publishedBy: b.publishedBy || '',
    draftUpdatedAt: b.draftUpdatedAt || 0,
    draftUpdatedBy: b.draftUpdatedBy || '',
    warnings: contrastWarnings(b.draft.colors),
    defaults: attachMediaUrls(DEFAULT_BRANDING),
    textFields: TEXT_FIELDS.map(([key, label, max]) => ({ key, label, max })),
    history: (b.history || []).slice().reverse().map(h => ({
      id: h.id,
      version: h.version,
      publishedAt: h.publishedAt,
      byName: h.byName,
      reason: h.reason || ''
    }))
  };
}

export function brandingAction(state, actor, body, upload = null, now = Date.now()) {
  const b = brandingState(state);
  const beforeIds = referencedIds(b);

  if (body.action === 'admin_branding_save_draft') {
    b.draft = normalizeConfig(body.config || body, b.draft);
    b.draftUpdatedAt = now;
    b.draftUpdatedBy = actor.name;
    const afterIds = referencedIds(b);
    return {
      logAction: 'Rascunho de cadastro/login salvo',
      target: 'Tela /entrar/',
      removedIds: [...beforeIds].filter(id => !afterIds.has(id))
    };
  }

  if (body.action === 'admin_branding_upload') {
    const slotMap = { background: 'backgroundImageId', side: 'sideImageId', logo: 'logoImageId' };
    const slotKey = slotMap[body.slot];
    if (!slotKey) fail(400, 'Escolha imagem de fundo, imagem lateral ou logotipo.');
    if (body.remove) {
      b.draft.media[slotKey] = '';
    } else {
      if (!upload || upload.kind !== 'image') fail(400, 'Envie uma imagem PNG, JPG, WebP ou GIF de até 2 MB.');
      b.draft.media[slotKey] = upload.id;
    }
    b.draftUpdatedAt = now;
    b.draftUpdatedBy = actor.name;
    const afterIds = referencedIds(b);
    return {
      logAction: body.remove ? `Imagem removida do rascunho (${body.slot})` : `Imagem atualizada no rascunho (${body.slot})`,
      target: 'Tela /entrar/',
      removedIds: [...beforeIds].filter(id => !afterIds.has(id))
    };
  }

  if (body.action === 'admin_branding_publish') {
    const reason = plainText(String(body.reason || ''), 300);
    if (body.config) b.draft = normalizeConfig(body.config, b.draft);
    b.version = (b.version || 0) + 1;
    b.published = clone(b.draft);
    b.publishedAt = now;
    b.publishedBy = actor.name;
    b.history.push({
      id: randomUUID(),
      version: b.version,
      publishedAt: now,
      by: `id:${actor.id}`,
      byName: actor.name,
      reason,
      snapshot: clone(b.published)
    });
    if (b.history.length > 20) b.history = b.history.slice(-20);
    const afterIds = referencedIds(b);
    return {
      logAction: `Personalização de cadastro/login publicada (v${b.version})`,
      target: 'Tela /entrar/',
      reason,
      removedIds: [...beforeIds].filter(id => !afterIds.has(id))
    };
  }

  if (body.action === 'admin_branding_restore') {
    const entry = (b.history || []).find(h => h.id === body.historyId);
    if (!entry) fail(404, 'Versão não encontrada no histórico.');
    const reason = plainText(String(body.reason || ''), 300) || `Restaurada da v${entry.version}`;
    b.version = (b.version || 0) + 1;
    b.draft = clone(entry.snapshot);
    b.published = clone(entry.snapshot);
    b.publishedAt = now;
    b.publishedBy = actor.name;
    b.draftUpdatedAt = now;
    b.draftUpdatedBy = actor.name;
    b.history.push({
      id: randomUUID(),
      version: b.version,
      publishedAt: now,
      by: `id:${actor.id}`,
      byName: actor.name,
      reason,
      snapshot: clone(b.published)
    });
    if (b.history.length > 20) b.history = b.history.slice(-20);
    const afterIds = referencedIds(b);
    return {
      logAction: `Personalização restaurada para v${entry.version} (publicada como v${b.version})`,
      target: 'Tela /entrar/',
      reason,
      removedIds: [...beforeIds].filter(id => !afterIds.has(id))
    };
  }

  if (body.action === 'admin_branding_reset') {
    b.draft = clone(DEFAULT_BRANDING);
    b.draftUpdatedAt = now;
    b.draftUpdatedBy = actor.name;
    const afterIds = referencedIds(b);
    return {
      logAction: 'Rascunho de cadastro/login redefinido para o padrão',
      target: 'Tela /entrar/',
      removedIds: [...beforeIds].filter(id => !afterIds.has(id))
    };
  }

  fail(400, 'Ação de personalização desconhecida.');
}
