(function (TW) {
  'use strict';

  var ctx = null;
  var enabled = true;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function tone(freqStart, freqEnd, duration, type, gainVal) {
    var c = ensureCtx();
    if (!c) return;
    var now = c.currentTime;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(gainVal || 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  TW.audio = {
    setEnabled: function (val) {
      enabled = Boolean(val);
    },
    isEnabled: function () {
      return enabled;
    },
    jump: function () {
      tone(240, 520, 0.14, 'triangle', 0.15);
    },
    vine: function () {
      tone(320, 440, 0.12, 'sine', 0.12);
    },
    shoot: function () {
      tone(680, 220, 0.11, 'sawtooth', 0.1);
    },
    coin: function () {
      tone(740, 1180, 0.1, 'sine', 0.13);
    },
    hit: function () {
      tone(170, 55, 0.24, 'square', 0.18);
    },
    hunterDown: function () {
      tone(380, 760, 0.16, 'triangle', 0.14);
    },
    roar: function () {
      tone(130, 75, 0.32, 'sawtooth', 0.15);
    },
    gameover: function () {
      tone(300, 110, 0.45, 'triangle', 0.16);
    },
    thunder: function () {
      tone(95, 38, 0.55, 'sawtooth', 0.11);
    },
    heal: function () {
      tone(520, 880, 0.18, 'sine', 0.14);
    }
  };
})(window.Turiawara = window.Turiawara || {});
