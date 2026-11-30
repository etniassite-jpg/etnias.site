// Módulo Sons e Identidade Sonora (Etnias.site 2.0 — Maloca dos Caciques → Sons e Áudios).
import { randomUUID } from 'node:crypto';
import { effectivePerms, touchAdminAccess } from './rbac.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const plain = (v, max = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
const clamp01 = (v, def = 0.7) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, Math.round(n * 100) / 100)) : def;
};

export const SOUND_CATEGORIES = ['natureza', 'flauta', 'maraca', 'interacao', 'alerta', 'transicao', 'outro'];
export const SOUND_PRIORITIES = ['high', 'normal', 'low'];
export const SOUND_PREF_KEYS = ['enabled', 'maraca', 'notifications', 'messages', 'feed', 'momentos', 'navigation', 'confirmation', 'opening', 'nature', 'flute'];

const DEFAULT_MODULES = [
  { id: 'opening', label: 'Abertura da plataforma', enabled: true, volume: 0.65 },
  { id: 'register', label: 'Cadastro de usuário', enabled: true, volume: 0.7 },
  { id: 'maraca', label: 'Maracá e notificações', enabled: true, volume: 0.8 },
  { id: 'chat', label: 'Chat e mensagens', enabled: true, volume: 0.75 },
  { id: 'feed', label: 'Feed e interações', enabled: true, volume: 0.65 },
  { id: 'profiles', label: 'Perfis pessoais', enabled: true, volume: 0.65 },
  { id: 'momentos', label: 'Momentos', enabled: true, volume: 0.6 },
  { id: 'videos', label: 'Vídeos', enabled: true, volume: 0.6 },
  { id: 'lives', label: 'Lives e eventos', enabled: true, volume: 0.8 },
  { id: 'banners', label: 'Banners, janelas e abas', enabled: true, volume: 0.55 },
  { id: 'communities', label: 'Comunidades e grupos', enabled: true, volume: 0.65 },
  { id: 'market', label: 'Mercado', enabled: true, volume: 0.65 },
  { id: 'events', label: 'Eventos', enabled: true, volume: 0.65 },
  { id: 'jobs', label: 'Empregos', enabled: true, volume: 0.65 },
  { id: 'saberes', label: 'Saberes', enabled: true, volume: 0.65 },
  { id: 'etnia', label: 'Inteligência Artificial IAra', enabled: true, volume: 0.65 },
  { id: 'settings', label: 'Configurações', enabled: true, volume: 0.6 }
];

const DEFAULT_LIBRARY = [
  { id: 'snd-nature-forest', name: 'Floresta e Pássaros', category: 'natureza', description: 'Ambientação natural suave de mata e pássaros (abertura).', preset: 'nature_forest', format: 'preset/webaudio', durationSec: 4, defaultVolume: 0.6, active: true, originAuth: 'Identidade sonora nativa Etnias.site (síntese natural)' },
  { id: 'snd-nature-water', name: 'Água Corrente e Vento', category: 'natureza', description: 'Som suave de água corrente e brisa natural.', preset: 'nature_water', format: 'preset/webaudio', durationSec: 4, defaultVolume: 0.55, active: true, originAuth: 'Identidade sonora nativa Etnias.site (síntese natural)' },
  { id: 'snd-flute-opt', name: 'Flauta Opcional', category: 'flauta', description: 'Toque melódico opcional de flauta natural.', preset: 'flute_soft', format: 'preset/webaudio', durationSec: 3, defaultVolume: 0.55, active: true, originAuth: 'Referência opcional configurável pela organização' },
  { id: 'snd-maraca-ring', name: 'Balanço do Maracá', category: 'maraca', description: 'Som característico de chacoalhada do Maracá para avisos.', preset: 'maraca_ring', format: 'preset/webaudio', durationSec: 0.6, defaultVolume: 0.8, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-click-soft', name: 'Clique Suave', category: 'interacao', description: 'Toque leve para seleções, abas e botões.', preset: 'click_soft', format: 'preset/webaudio', durationSec: 0.12, defaultVolume: 0.5, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-interact', name: 'Som de Interação', category: 'interacao', description: 'Toque curto para curtidas e comentários.', preset: 'interact_chime', format: 'preset/webaudio', durationSec: 0.25, defaultVolume: 0.65, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-chat-send', name: 'Envio de Mensagem', category: 'interacao', description: 'Toque breve ascendente ao enviar mensagem no chat.', preset: 'chat_send', format: 'preset/webaudio', durationSec: 0.2, defaultVolume: 0.6, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-chat-receive', name: 'Recebimento de Mensagem', category: 'interacao', description: 'Toque distinto ao receber nova mensagem no chat.', preset: 'chat_receive', format: 'preset/webaudio', durationSec: 0.3, defaultVolume: 0.75, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-connect', name: 'Som de Conexão', category: 'transicao', description: 'Toque de boas-vindas, seguidores e amizades.', preset: 'connect_tone', format: 'preset/webaudio', durationSec: 0.45, defaultVolume: 0.7, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-alert-soft', name: 'Alerta Discreto', category: 'alerta', description: 'Aviso suave para erros de preenchimento ou falhas.', preset: 'alert_soft', format: 'preset/webaudio', durationSec: 0.25, defaultVolume: 0.65, active: true, originAuth: 'Identidade sonora nativa Etnias.site' },
  { id: 'snd-transition', name: 'Transição Suave', category: 'transicao', description: 'Som leve para abertura/fechamento de janelas e banners.', preset: 'transition_soft', format: 'preset/webaudio', durationSec: 0.22, defaultVolume: 0.5, active: true, originAuth: 'Identidade sonora nativa Etnias.site' }
];

const DEFAULT_EVENTS = [
  // Abertura e Cadastro
  { id: 'opening_platform', name: 'Abertura da plataforma', moduleId: 'opening', category: 'natureza', soundId: 'snd-nature-forest', enabled: true, volume: 0.6, priority: 'normal', cooldownMs: 30000, repeat: 1, condition: 'Ao entrar quando permitido pelo navegador' },
  { id: 'register_open', name: 'Abrir cadastro', moduleId: 'register', category: 'natureza', soundId: 'snd-nature-water', enabled: true, volume: 0.55, priority: 'low', cooldownMs: 5000, repeat: 1, condition: 'Ao abrir aba Criar conta' },
  { id: 'register_type', name: 'Iniciar preenchimento', moduleId: 'register', category: 'interacao', soundId: 'snd-click-soft', enabled: false, volume: 0.35, priority: 'low', cooldownMs: 3000, repeat: 1, condition: 'Toque opcional no primeiro campo' },
  { id: 'register_select', name: 'Selecionar opção', moduleId: 'register', category: 'interacao', soundId: 'snd-click-soft', enabled: true, volume: 0.45, priority: 'low', cooldownMs: 120, repeat: 1, condition: 'Ao escolher opção no cadastro' },
  { id: 'register_success', name: 'Cadastro concluído', moduleId: 'register', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.75, priority: 'high', cooldownMs: 1000, repeat: 1, condition: 'Somente após confirmação do servidor' },
  { id: 'register_error', name: 'Erro de preenchimento', moduleId: 'register', category: 'alerta', soundId: 'snd-alert-soft', enabled: true, volume: 0.6, priority: 'normal', cooldownMs: 800, repeat: 1, condition: 'Validação ou erro retornado' },
  { id: 'register_close', name: 'Fechar cadastro', moduleId: 'register', category: 'transicao', soundId: 'snd-transition', enabled: true, volume: 0.45, priority: 'low', cooldownMs: 400, repeat: 1, condition: 'Transição ao fechar ou alternar para Entrar' },

  // Maracá e Notificações
  { id: 'maraca_new', name: 'Nova notificação (Maracá)', moduleId: 'maraca', category: 'maraca', soundId: 'snd-maraca-ring', enabled: true, volume: 0.8, priority: 'normal', cooldownMs: 2500, repeat: 1, condition: 'Acompanha animação de balanço do Maracá' },
  { id: 'maraca_like', name: 'Notificação de curtida', moduleId: 'maraca', category: 'interacao', soundId: 'snd-interact', enabled: true, volume: 0.6, priority: 'normal', cooldownMs: 2500, repeat: 1, condition: 'Controle anti-repetição ativo' },
  { id: 'maraca_comment', name: 'Notificação de comentário', moduleId: 'maraca', category: 'interacao', soundId: 'snd-interact', enabled: true, volume: 0.7, priority: 'normal', cooldownMs: 2000, repeat: 1, condition: 'Novo comentário' },
  { id: 'maraca_reply', name: 'Notificação de resposta', moduleId: 'maraca', category: 'interacao', soundId: 'snd-interact', enabled: true, volume: 0.7, priority: 'normal', cooldownMs: 2000, repeat: 1, condition: 'Variação de interação' },
  { id: 'maraca_mention', name: 'Menção (@)', moduleId: 'maraca', category: 'alerta', soundId: 'snd-connect', enabled: true, volume: 0.75, priority: 'high', cooldownMs: 1500, repeat: 1, condition: 'Toque de destaque' },
  { id: 'maraca_follow', name: 'Novo seguidor', moduleId: 'maraca', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.7, priority: 'normal', cooldownMs: 2000, repeat: 1, condition: 'Som de conexão' },
  { id: 'maraca_friend', name: 'Pedido de amizade', moduleId: 'maraca', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.75, priority: 'normal', cooldownMs: 2000, repeat: 1, condition: 'Som de conexão' },
  { id: 'maraca_momento', name: 'Reação aos Momentos', moduleId: 'maraca', category: 'interacao', soundId: 'snd-click-soft', enabled: true, volume: 0.6, priority: 'normal', cooldownMs: 2000, repeat: 1, condition: 'Toque curto' },
  { id: 'maraca_live_invite', name: 'Convite para live', moduleId: 'maraca', category: 'alerta', soundId: 'snd-connect', enabled: true, volume: 0.85, priority: 'high', cooldownMs: 2000, repeat: 1, condition: 'Convite recebido' },
  { id: 'maraca_live_start', name: 'Live iniciada', moduleId: 'maraca', category: 'alerta', soundId: 'snd-maraca-ring', enabled: true, volume: 0.85, priority: 'high', cooldownMs: 3000, repeat: 1, condition: 'Aviso específico' },

  // Chat
  { id: 'chat_send', name: 'Mensagem enviada', moduleId: 'chat', category: 'interacao', soundId: 'snd-chat-send', enabled: true, volume: 0.6, priority: 'low', cooldownMs: 250, repeat: 1, condition: 'Diferente do som de recebimento' },
  { id: 'chat_receive', name: 'Mensagem recebida', moduleId: 'chat', category: 'interacao', soundId: 'snd-chat-receive', enabled: true, volume: 0.75, priority: 'normal', cooldownMs: 1200, repeat: 1, condition: 'Nova mensagem recebida' },
  { id: 'chat_delivered', name: 'Mensagem entregue', moduleId: 'chat', category: 'interacao', soundId: 'snd-click-soft', enabled: false, volume: 0.35, priority: 'low', cooldownMs: 500, repeat: 1, condition: 'Leitura sem som por padrão' },
  { id: 'chat_audio_send', name: 'Envio de áudio', moduleId: 'chat', category: 'interacao', soundId: 'snd-chat-send', enabled: true, volume: 0.6, priority: 'low', cooldownMs: 400, repeat: 1, condition: 'Ao enviar áudio' },
  { id: 'chat_audio_receive', name: 'Recebimento de áudio', moduleId: 'chat', category: 'interacao', soundId: 'snd-chat-receive', enabled: true, volume: 0.75, priority: 'normal', cooldownMs: 1200, repeat: 1, condition: 'Novo áudio recebido' },
  { id: 'chat_new', name: 'Nova conversa', moduleId: 'chat', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.65, priority: 'normal', cooldownMs: 1000, repeat: 1, condition: 'Início de conversa' },
  { id: 'chat_error', name: 'Erro no envio', moduleId: 'chat', category: 'alerta', soundId: 'snd-alert-soft', enabled: true, volume: 0.7, priority: 'high', cooldownMs: 800, repeat: 1, condition: 'Falha ao enviar mensagem' },

  // Feed e Perfis e Momentos e Banners
  { id: 'feed_like', name: 'Curtida no Feed', moduleId: 'feed', category: 'interacao', soundId: 'snd-interact', enabled: true, volume: 0.55, priority: 'low', cooldownMs: 450, repeat: 1, condition: 'Não repetir em excesso em sequência' },
  { id: 'feed_comment', name: 'Comentário no Feed', moduleId: 'feed', category: 'interacao', soundId: 'snd-chat-send', enabled: true, volume: 0.55, priority: 'low', cooldownMs: 400, repeat: 1, condition: 'Comentário enviado' },
  { id: 'feed_publish', name: 'Publicação concluída', moduleId: 'feed', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.7, priority: 'normal', cooldownMs: 800, repeat: 1, condition: 'Após publicação salva no servidor' },
  { id: 'feed_save', name: 'Salvar publicação', moduleId: 'feed', category: 'interacao', soundId: 'snd-click-soft', enabled: true, volume: 0.45, priority: 'low', cooldownMs: 300, repeat: 1, condition: 'Ao salvar' },
  { id: 'profile_follow', name: 'Seguir perfil', moduleId: 'profiles', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.6, priority: 'low', cooldownMs: 400, repeat: 1, condition: 'Ao seguir alguém' },
  { id: 'profile_friend_accept', name: 'Aceitar amizade', moduleId: 'profiles', category: 'transicao', soundId: 'snd-connect', enabled: true, volume: 0.7, priority: 'normal', cooldownMs: 500, repeat: 1, condition: 'Amizade aceita' },
  { id: 'momentos_open', name: 'Abrir Momentos', moduleId: 'momentos', category: 'transicao', soundId: 'snd-transition', enabled: true, volume: 0.45, priority: 'low', cooldownMs: 500, repeat: 1, condition: 'Não competir com áudio do vídeo' },
  { id: 'momentos_react', name: 'Reagir a Momento', moduleId: 'momentos', category: 'interacao', soundId: 'snd-interact', enabled: true, volume: 0.5, priority: 'low', cooldownMs: 500, repeat: 1, condition: 'Reduzir se vídeo estiver tocando' },
  { id: 'banner_main', name: 'Banner principal / campanha', moduleId: 'banners', category: 'transicao', soundId: 'snd-transition', enabled: false, volume: 0.4, priority: 'low', cooldownMs: 10000, repeat: 1, condition: 'Não reproduzir automaticamente de forma intrusiva' },
  { id: 'popup_open', name: 'Abertura de janela / pop-up', moduleId: 'banners', category: 'transicao', soundId: 'snd-transition', enabled: true, volume: 0.4, priority: 'low', cooldownMs: 350, repeat: 1, condition: 'Transição suave' },
  { id: 'nav_tab', name: 'Navegação / abas', moduleId: 'banners', category: 'interacao', soundId: 'snd-click-soft', enabled: true, volume: 0.35, priority: 'low', cooldownMs: 180, repeat: 1, condition: 'Clique suave em abas' }
];

export function ensureSounds(state) {
  if (!state.sounds || typeof state.sounds !== 'object') {
    const now = Date.now();
    state.sounds = {
      global: { enabled: true, masterVolume: 0.7, openingEnabled: true, openingDurationSec: 4, fluteEnabled: false, updatedAt: now },
      modules: DEFAULT_MODULES.map(m => ({ ...m })),
      library: DEFAULT_LIBRARY.map(s => ({ ...s, mediaId: '', createdAt: now, updatedAt: now, versions: [] })),
      events: DEFAULT_EVENTS.map(e => ({ ...e, builtin: true, createdAt: now, updatedAt: now })),
      auditLog: []
    };
  }
  const s = state.sounds;
  s.global ||= { enabled: true, masterVolume: 0.7, openingEnabled: true, openingDurationSec: 4, fluteEnabled: false, updatedAt: Date.now() };
  s.modules ||= DEFAULT_MODULES.map(m => ({ ...m }));
  s.library ||= DEFAULT_LIBRARY.map(x => ({ ...x, mediaId: '', createdAt: Date.now(), updatedAt: Date.now(), versions: [] }));
  s.events ||= DEFAULT_EVENTS.map(e => ({ ...e, builtin: true }));
  s.auditLog ||= [];
  return s;
}

export function soundPrefsOf(account) {
  const p = account?.soundPrefs || {};
  return {
    enabled: p.enabled !== false,
    masterVolume: clamp01(p.masterVolume, 0.7),
    maraca: p.maraca !== false,
    notifications: p.notifications !== false,
    messages: p.messages !== false,
    feed: p.feed !== false,
    momentos: p.momentos !== false,
    navigation: p.navigation !== false,
    confirmation: p.confirmation !== false,
    opening: p.opening !== false,
    nature: p.nature !== false,
    flute: !!p.flute,
    preferredOpeningId: plain(p.preferredOpeningId, 80) || 'snd-nature-forest'
  };
}

function addSoundAudit(s, actor, entry) {
  s.auditLog.unshift({
    id: randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Administração',
    createdAt: Date.now(),
    ...entry
  });
  if (s.auditLog.length > 400) s.auditLog.length = 400;
}

export function soundMedia(state, id) {
  const s = ensureSounds(state);
  const item = s.library.find(x => x.mediaId === id || x.versions?.some(v => v.mediaId === id));
  if (!item) return null;
  if (item.mediaId === id) return item.media || null;
  return item.versions?.find(v => v.mediaId === id)?.media || null;
}

export function soundsAdminView(state, viewer, env = process.env) {
  const s = ensureSounds(state);
  const perms = effectivePerms(state, viewer, env);
  if (!perms.sounds_view && !perms.sounds_manage) return null;
  const usageBySound = new Map();
  for (const ev of s.events) {
    if (!ev.soundId) continue;
    const arr = usageBySound.get(ev.soundId) || [];
    arr.push({ id: ev.id, name: ev.name, moduleId: ev.moduleId });
    usageBySound.set(ev.soundId, arr);
  }
  return {
    global: s.global,
    modules: s.modules,
    library: s.library.map(item => ({
      id: item.id, name: item.name, category: item.category, description: item.description,
      preset: item.preset || '', mediaId: item.mediaId || '',
      url: item.mediaId ? `/api/media?id=${item.mediaId}` : '',
      format: item.format, durationSec: item.durationSec, defaultVolume: item.defaultVolume,
      active: item.active !== false, originAuth: item.originAuth || '',
      createdAt: item.createdAt, updatedAt: item.updatedAt,
      usedBy: usageBySound.get(item.id) || [],
      versions: (item.versions || []).map(v => ({ id: v.id, format: v.format, replacedAt: v.replacedAt, replacedBy: v.replacedBy }))
    })),
    events: s.events,
    categories: SOUND_CATEGORIES,
    priorities: SOUND_PRIORITIES,
    auditLog: s.auditLog.slice(0, 150)
  };
}

export function soundsRuntimeView(state, account) {
  const s = ensureSounds(state);
  const prefs = soundPrefsOf(account);
  const libMap = new Map(s.library.filter(x => x.active !== false).map(x => [x.id, {
    id: x.id,
    preset: x.preset || '',
    url: x.mediaId ? `/api/media?id=${x.mediaId}` : '',
    defaultVolume: x.defaultVolume ?? 0.7
  }]));
  const modMap = Object.fromEntries(s.modules.map(m => [m.id, { enabled: m.enabled !== false, volume: m.volume ?? 0.7 }]));
  return {
    global: s.global,
    modules: modMap,
    library: Object.fromEntries(libMap),
    events: Object.fromEntries(s.events.map(e => [e.id, {
      moduleId: e.moduleId,
      soundId: e.soundId,
      enabled: e.enabled !== false,
      volume: e.volume ?? 0.7,
      priority: e.priority || 'normal',
      cooldownMs: e.cooldownMs ?? 400,
      repeat: e.repeat ?? 1
    }])),
    prefs
  };
}

export const soundActions = [
  'sound_global_save', 'sound_module_save', 'sound_event_save',
  'sound_asset_save', 'sound_asset_toggle', 'sound_asset_delete', 'sound_asset_restore'
];
export const soundUploadActions = ['sound_asset_save'];

export async function soundsPrepareUpload(body, { mediaInput, saveMedia }) {
  if (!body?.media) return null;
  const up = mediaInput(body.media);
  if (!up || up.kind !== 'audio') fail(400, 'Envie um arquivo de áudio válido (OGG, MP3, WAV ou WebM).');
  await saveMedia(up.id, up.bytes, up.type);
  return { id: up.id, kind: 'audio', mime: up.type, name: up.name };
}

export function soundAction(state, actor, body, env = process.env, upload = null) {
  const perms = effectivePerms(state, actor, env);
  if (!perms.sounds_manage) fail(403, 'Sem permissão para gerenciar o Gerenciador Central de Sons.');
  const s = ensureSounds(state);
  const now = Date.now();
  touchAdminAccess(state, actor.id, now);

  switch (body.action) {
    case 'sound_global_save': {
      const oldState = JSON.stringify(s.global);
      if (body.reset) {
        s.global = { enabled: true, masterVolume: 0.7, openingEnabled: true, openingDurationSec: 4, fluteEnabled: false, updatedAt: now };
      } else {
        if (typeof body.enabled === 'boolean') s.global.enabled = body.enabled;
        if (body.masterVolume !== undefined) s.global.masterVolume = clamp01(body.masterVolume, s.global.masterVolume);
        if (typeof body.openingEnabled === 'boolean') s.global.openingEnabled = body.openingEnabled;
        if (body.openingDurationSec !== undefined) s.global.openingDurationSec = Math.max(1, Math.min(10, Number(body.openingDurationSec) || 4));
        if (typeof body.fluteEnabled === 'boolean') s.global.fluteEnabled = body.fluteEnabled;
        s.global.updatedAt = now;
      }
      addSoundAudit(s, actor, { action: 'global_updated', configChanged: 'global', oldState, newState: JSON.stringify(s.global), oldFile: '—', newFile: '—' });
      return {};
    }

    case 'sound_module_save': {
      const id = plain(body.id, 60);
      const mod = s.modules.find(m => m.id === id);
      if (!mod) fail(404, 'Módulo sonoro não encontrado.');
      const oldState = `${mod.enabled ? 'Ativo' : 'Inativo'} (${Math.round((mod.volume ?? 0.7) * 100)}%)`;
      if (typeof body.enabled === 'boolean') mod.enabled = body.enabled;
      if (body.volume !== undefined) mod.volume = clamp01(body.volume, mod.volume);
      const newState = `${mod.enabled ? 'Ativo' : 'Inativo'} (${Math.round((mod.volume ?? 0.7) * 100)}%)`;
      addSoundAudit(s, actor, { action: 'module_updated', configChanged: `módulo:${mod.id}`, oldState, newState, oldFile: '—', newFile: '—' });
      return {};
    }

    case 'sound_event_save': {
      const id = plain(body.id, 80).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (!id || id.length < 2) fail(400, 'Informe um identificador válido para o evento.');
      const existing = s.events.find(e => e.id === id);
      const soundId = plain(body.soundId, 80);
      if (soundId && !s.library.some(x => x.id === soundId)) fail(400, 'Arquivo de som não encontrado na biblioteca.');
      const priority = SOUND_PRIORITIES.includes(body.priority) ? body.priority : 'normal';
      const moduleId = plain(body.moduleId, 60) || existing?.moduleId || 'banners';
      if (!s.modules.some(m => m.id === moduleId)) {
        s.modules.push({ id: moduleId, label: plain(body.moduleLabel, 60) || moduleId, enabled: true, volume: 0.65 });
      }
      if (!existing) {
        // Novos eventos integrados dinamicamente começam desativados até serem configurados (Seção 8).
        const created = {
          id,
          name: plain(body.name, 100) || id,
          moduleId,
          category: SOUND_CATEGORIES.includes(body.category) ? body.category : 'interacao',
          soundId,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : false,
          volume: clamp01(body.volume, 0.65),
          priority,
          cooldownMs: Math.max(0, Math.min(60000, Number(body.cooldownMs) || 400)),
          repeat: Math.max(1, Math.min(5, Number(body.repeat) || 1)),
          condition: plain(body.condition, 200),
          builtin: false,
          createdAt: now,
          updatedAt: now
        };
        s.events.push(created);
        addSoundAudit(s, actor, { action: 'event_created', eventId: id, configChanged: `evento:${id}`, oldState: '—', newState: created.enabled ? 'Ativo' : 'Desativado', oldFile: '—', newFile: soundId || '—' });
        return { eventId: id };
      }
      const oldState = `${existing.enabled ? 'Ativo' : 'Desativado'} · ${existing.soundId || '—'}`;
      if (body.name !== undefined) existing.name = plain(body.name, 100) || existing.name;
      if (body.soundId !== undefined) existing.soundId = soundId;
      if (typeof body.enabled === 'boolean') existing.enabled = body.enabled;
      if (body.volume !== undefined) existing.volume = clamp01(body.volume, existing.volume);
      if (body.priority !== undefined) existing.priority = priority;
      if (body.cooldownMs !== undefined) existing.cooldownMs = Math.max(0, Math.min(60000, Number(body.cooldownMs) || 0));
      if (body.repeat !== undefined) existing.repeat = Math.max(1, Math.min(5, Number(body.repeat) || 1));
      if (body.condition !== undefined) existing.condition = plain(body.condition, 200);
      existing.updatedAt = now;
      addSoundAudit(s, actor, { action: 'event_updated', eventId: id, configChanged: `evento:${id}`, oldState, newState: `${existing.enabled ? 'Ativo' : 'Desativado'} · ${existing.soundId || '—'}`, oldFile: '—', newFile: existing.soundId || '—' });
      return { eventId: id };
    }

    case 'sound_asset_save': {
      const name = plain(body.name, 100);
      if (name.length < 2) fail(400, 'Informe o nome do som.');
      const category = SOUND_CATEGORIES.includes(body.category) ? body.category : 'interacao';
      const existing = body.id ? s.library.find(x => x.id === String(body.id)) : null;
      if (body.id && !existing) fail(404, 'Som não encontrado na biblioteca.');
      if (upload && upload.kind !== 'audio') fail(400, 'Envie um arquivo de áudio válido (OGG, MP3, WAV ou WebM).');

      if (!existing) {
        const id = 'snd-' + randomUUID().slice(0, 8);
        const created = {
          id, name, category,
          description: plain(body.description, 300),
          preset: plain(body.preset, 40) || 'interact_chime',
          mediaId: upload ? upload.id : '',
          ...(upload ? { media: upload } : {}),
          format: upload ? (upload.mime || 'audio/*') : 'preset/webaudio',
          durationSec: Math.max(0.1, Math.min(30, Number(body.durationSec) || 1)),
          defaultVolume: clamp01(body.defaultVolume, 0.7),
          active: body.active !== false,
          originAuth: plain(body.originAuth, 240),
          createdAt: now, updatedAt: now, versions: []
        };
        s.library.unshift(created);
        addSoundAudit(s, actor, { action: 'asset_created', soundId: id, configChanged: name, oldState: '—', newState: 'Ativo', oldFile: '—', newFile: upload ? upload.name : created.preset });
        return { soundId: id };
      }

      const oldFile = existing.media?.name || existing.preset || '—';
      if (upload) {
        existing.versions ||= [];
        existing.versions.unshift({
          id: randomUUID(),
          mediaId: existing.mediaId || '',
          media: existing.media || null,
          preset: existing.preset || '',
          format: existing.format,
          replacedAt: now,
          replacedBy: actor.name || 'Administração'
        });
        if (existing.versions.length > 10) existing.versions.length = 10;
        existing.mediaId = upload.id;
        existing.media = upload;
        existing.format = upload.mime || 'audio/*';
      }
      existing.name = name;
      existing.category = category;
      if (body.description !== undefined) existing.description = plain(body.description, 300);
      if (body.defaultVolume !== undefined) existing.defaultVolume = clamp01(body.defaultVolume, existing.defaultVolume);
      if (body.durationSec !== undefined) existing.durationSec = Math.max(0.1, Math.min(30, Number(body.durationSec) || existing.durationSec));
      if (body.originAuth !== undefined) existing.originAuth = plain(body.originAuth, 240);
      if (typeof body.active === 'boolean') existing.active = body.active;
      existing.updatedAt = now;
      addSoundAudit(s, actor, { action: upload ? 'asset_replaced' : 'asset_updated', soundId: existing.id, configChanged: existing.name, oldState: 'Ativo', newState: existing.active ? 'Ativo' : 'Inativo', oldFile, newFile: upload ? upload.name : oldFile });
      return { soundId: existing.id };
    }

    case 'sound_asset_toggle': {
      const item = s.library.find(x => x.id === String(body.id || ''));
      if (!item) fail(404, 'Som não encontrado.');
      const old = item.active !== false ? 'Ativo' : 'Inativo';
      item.active = !(item.active !== false);
      item.updatedAt = now;
      addSoundAudit(s, actor, { action: 'asset_toggled', soundId: item.id, configChanged: item.name, oldState: old, newState: item.active ? 'Ativo' : 'Inativo', oldFile: item.media?.name || item.preset, newFile: item.media?.name || item.preset });
      return {};
    }

    case 'sound_asset_delete': {
      const id = String(body.id || '');
      const idx = s.library.findIndex(x => x.id === id);
      if (idx < 0) fail(404, 'Som não encontrado.');
      const used = s.events.filter(e => e.soundId === id);
      if (used.length) fail(409, `Este som está em uso por ${used.length} evento(s). Substitua nos eventos antes de excluir.`);
      const [removed] = s.library.splice(idx, 1);
      addSoundAudit(s, actor, { action: 'asset_deleted', soundId: id, configChanged: removed.name, oldState: 'Ativo', newState: 'Excluído', oldFile: removed.media?.name || removed.preset, newFile: '—' });
      return {};
    }

    case 'sound_asset_restore': {
      const item = s.library.find(x => x.id === String(body.soundId || ''));
      const ver = item?.versions?.find(v => v.id === String(body.versionId || ''));
      if (!item || !ver) fail(404, 'Versão anterior não encontrada.');
      const oldFile = item.media?.name || item.preset || '—';
      item.versions.unshift({ id: randomUUID(), mediaId: item.mediaId || '', media: item.media || null, preset: item.preset || '', format: item.format, replacedAt: now, replacedBy: actor.name || 'Administração' });
      item.mediaId = ver.mediaId || '';
      item.media = ver.media || null;
      item.preset = ver.preset || item.preset;
      item.format = ver.format || 'preset/webaudio';
      item.updatedAt = now;
      addSoundAudit(s, actor, { action: 'asset_restored', soundId: item.id, configChanged: item.name, oldState: 'Atual', newState: 'Versão restaurada', oldFile, newFile: item.media?.name || item.preset || '—' });
      return {};
    }

    default:
      fail(400, 'Ação de sons desconhecida.');
  }
}
