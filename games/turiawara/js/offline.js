(function (TW) {
  'use strict';

  var KEY_RECORDS = 'turiawara_records_v1';
  var KEY_QUEUE = 'turiawara_pending_sync_v1';
  var KEY_SETTINGS = 'turiawara_settings_v1';

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  TW.offline = {
    registerSW: function () {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      }
    },

    getRecords: function () {
      return readJson(KEY_RECORDS, {
        bestScore: 0,
        bestDistance: 0,
        bestCoins: 0,
        history: []
      });
    },

    saveMatchLocal: function (match) {
      var rec = this.getRecords();
      var isNewRecord = match.score > rec.bestScore;
      if (match.score > rec.bestScore) rec.bestScore = match.score;
      if (match.distance > rec.bestDistance) rec.bestDistance = match.distance;
      if (match.coins > rec.bestCoins) rec.bestCoins = match.coins;
      rec.history.unshift(match);
      if (rec.history.length > 12) rec.history.length = 12;
      writeJson(KEY_RECORDS, rec);
      return { records: rec, isNewRecord: isNewRecord };
    },

    queuePendingSync: function (match) {
      var q = readJson(KEY_QUEUE, []);
      q.push(match);
      if (q.length > 25) q = q.slice(-25);
      writeJson(KEY_QUEUE, q);
    },

    getPendingSync: function () {
      return readJson(KEY_QUEUE, []);
    },

    clearPendingMatch: function (matchId) {
      var q = readJson(KEY_QUEUE, []).filter(function (m) { return m.matchId !== matchId; });
      writeJson(KEY_QUEUE, q);
    },

    getSettings: function () {
      return readJson(KEY_SETTINGS, {
        sound: true,
        touch: 'auto',
        fps: 60
      });
    },

    saveSettings: function (settings) {
      writeJson(KEY_SETTINGS, settings);
    }
  };
})(window.Turiawara = window.Turiawara || {});
