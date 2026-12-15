/* Etnias.site 2.0 — Serviço Central de Sons (window.OpySounds) */
(function () {
  'use strict';

  let ctx = null;
  let runtime = null;
  let openingPlayed = false;
  let openingArmed = false;
  const lastPlayed = new Map();
  const audioCache = new Map();

  function ensureCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function unlockSilentBuffer(c) {
    try {
      const b = c.createBuffer(1, 1, 22050);
      const src = c.createBufferSource();
      src.buffer = b;
      src.connect(c.destination);
      src.start(0);
    } catch {}
  }

  function isMainMediaPlaying() {
    for (const m of document.querySelectorAll('video, audio')) {
      if (!m.paused && !m.ended && m.readyState > 2 && !m.muted) return true;
    }
    if (document.getElementById('live-viewer')?.open || document.getElementById('call-screen')?.open) return true;
    return false;
  }

  function playPreset(preset, vol) {
    const c = ensureCtx();
    if (!c) return false;
    if (c.state === 'suspended') {
      c.resume().then(() => renderPreset(c, preset, vol)).catch(() => {});
      return true;
    }
    return renderPreset(c, preset, vol);
  }

  function renderPreset(c, preset, vol) {
    const now = c.currentTime;
    const master = c.createGain();
    master.gain.setValueAtTime(Math.max(0.01, Math.min(1, vol)), now);
    master.connect(c.destination);

    const tone = (freq, start, dur, type = 'sine', peak = 0.35, endFreq = freq) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + start + dur);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.linearRampToValueAtTime(peak, now + start + Math.min(0.04, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(g); g.connect(master);
      osc.start(now + start); osc.stop(now + start + dur + 0.02);
    };

    const noiseBurst = (start, dur, filterFreq, q, peak) => {
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const filt = c.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(filterFreq, now + start);
      filt.Q.setValueAtTime(q, now + start);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.linearRampToValueAtTime(peak, now + start + Math.min(0.06, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      src.connect(filt); filt.connect(g); g.connect(master);
      src.start(now + start); src.stop(now + start + dur + 0.02);
    };

    switch (preset) {
      case 'maraca_ring':
        for (let i = 0; i < 5; i++) noiseBurst(i * 0.085, 0.065, 4200 + (i % 2) * 850, 2.6, 0.48 - i * 0.04);
        tone(320, 0.01, 0.12, 'triangle', 0.12, 240);
        break;
      case 'nature_forest':
        noiseBurst(0, 3.4, 900, 0.7, 0.12);
        tone(1480, 0.35, 0.18, 'sine', 0.14, 1980);
        tone(1760, 0.58, 0.16, 'sine', 0.12, 1320);
        tone(1640, 1.45, 0.22, 'sine', 0.13, 2100);
        tone(1920, 1.72, 0.18, 'sine', 0.11, 1520);
        break;
      case 'nature_water':
        noiseBurst(0, 3.2, 650, 0.6, 0.16);
        tone(528, 0.25, 0.8, 'sine', 0.08, 440);
        break;
      case 'flute_soft':
        tone(523.25, 0.05, 0.55, 'sine', 0.18, 523.25);
        tone(587.33, 0.55, 0.5, 'sine', 0.18, 587.33);
        tone(659.25, 1.0, 0.9, 'sine', 0.2, 659.25);
        break;
      case 'chat_send':
        tone(440, 0, 0.11, 'sine', 0.22, 660);
        break;
      case 'chat_receive':
        tone(523.25, 0, 0.12, 'sine', 0.22);
        tone(783.99, 0.09, 0.18, 'sine', 0.22);
        break;
      case 'connect_tone':
        tone(440, 0, 0.16, 'triangle', 0.2);
        tone(554.37, 0.11, 0.16, 'triangle', 0.2);
        tone(659.25, 0.22, 0.24, 'triangle', 0.22);
        break;
      case 'alert_soft':
        tone(340, 0, 0.12, 'triangle', 0.22, 260);
        break;
      case 'transition_soft':
        tone(392, 0, 0.16, 'sine', 0.14, 523.25);
        break;
      case 'click_soft':
        tone(720, 0, 0.06, 'sine', 0.15, 480);
        break;
      case 'interact_chime':
      default:
        tone(587.33, 0, 0.14, 'sine', 0.2, 783.99);
        break;
    }
    return true;
  }

  function playAsset(asset, vol) {
    if (!asset) return false;
    if (asset.url) {
      try {
        let a = audioCache.get(asset.url);
        if (!a) {
          a = new Audio(asset.url);
          a.preload = 'auto';
          audioCache.set(asset.url, a);
        }
        const clone = a.cloneNode();
        clone.volume = Math.max(0, Math.min(1, vol));
        const p = clone.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        return true;
      } catch {
        return playPreset(asset.preset || 'interact_chime', vol);
      }
    }
    return playPreset(asset.preset || 'interact_chime', vol);
  }

  function prefAllows(evId, modId, prefs) {
    if (!prefs) return true;
    if (prefs.enabled === false) return false;
    if (modId === 'opening' && prefs.opening === false) return false;
    if (modId === 'maraca' && prefs.maraca === false) return false;
    if (modId === 'chat' && prefs.messages === false) return false;
    if (modId === 'feed' && prefs.feed === false) return false;
    if (modId === 'momentos' && prefs.momentos === false) return false;
    if ((evId === 'nav_tab' || modId === 'banners') && prefs.navigation === false) return false;
    if (evId === 'register_success' && prefs.confirmation === false) return false;
    return true;
  }

  function play(eventId, opts = {}) {
    if (!runtime) return false;
    const g = runtime.global || {};
    const prefs = runtime.prefs || {};
    if (!opts.force && (!g.enabled || prefs.enabled === false)) return false;
    const ev = runtime.events?.[eventId];
    if (!ev) return false;
    if (!opts.force && !ev.enabled) return false;
    const mod = runtime.modules?.[ev.moduleId];
    if (!opts.force && mod && !mod.enabled) return false;
    if (!opts.force && !prefAllows(eventId, ev.moduleId, prefs)) return false;

    const now = Date.now();
    const cd = opts.force ? 0 : (ev.cooldownMs ?? 400);
    if (cd > 0 && now - (lastPlayed.get(eventId) || 0) < cd) return false;

    let vol = (g.masterVolume ?? 0.7) * (prefs.masterVolume ?? 1) * (mod?.volume ?? 1) * (ev.volume ?? 0.7);
    if (isMainMediaPlaying()) {
      if (ev.priority === 'low' && !opts.force) return false;
      vol *= 0.35;
    }

    const asset = runtime.library?.[ev.soundId];
    if (!asset) return false;
    lastPlayed.set(eventId, now);
    return playAsset(asset, Math.max(0.04, Math.min(1, vol)));
  }

  function playOpening() {
    if (openingPlayed || !runtime?.global?.openingEnabled) return;
    const ok = play('opening_platform');
    if (ok && (!ctx || ctx.state === 'running')) {
      openingPlayed = true;
      return;
    }
    if (openingArmed) return;
    openingArmed = true;
    const arm = () => {
      document.removeEventListener('pointerdown', arm, true);
      document.removeEventListener('keydown', arm, true);
      if (!openingPlayed) {
        openingPlayed = true;
        play('opening_platform');
      }
    };
    document.addEventListener('pointerdown', arm, true);
    document.addEventListener('keydown', arm, true);
  }

  window.OpySounds = {
    configure(nextRuntime) {
      if (nextRuntime && typeof nextRuntime === 'object') runtime = nextRuntime;
    },
    getRuntime() { return runtime; },
    play,
    playOpening,
    previewAsset(asset, volume = 0.75) {
      return playAsset(asset, volume);
    },
    previewEvent(eventId) {
      return play(eventId, { force: true });
    }
  };

  function armAudioUnlock() {
    const events = ['touchstart', 'touchend', 'click', 'pointerdown', 'keydown'];
    const unlock = () => {
      const c = ensureCtx();
      if (!c) return;
      unlockSilentBuffer(c);
      c.resume().then(() => {
        if (c.state === 'running') {
          for (const ev of events) document.removeEventListener(ev, unlock, true);
        }
      }).catch(() => {});
    };
    for (const ev of events) document.addEventListener(ev, unlock, { capture: true, passive: true });
  }

  function bootstrapSounds() {
    armAudioUnlock();
    if (runtime) return;
    fetch('/api/community?view=sounds', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data || runtime) return;
        window.OpySounds.configure(data);
        const route = document.body?.dataset?.previewRoute || '';
        if (route !== 'admin' && route !== 'entrar') playOpening();
      })
      .catch(() => {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrapSounds);
  else bootstrapSounds();
})();
