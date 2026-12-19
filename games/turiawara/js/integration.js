(function (TW) {
  'use strict';

  TW.integration = {
    playerName: 'Guerreiro(a)',
    playerHandle: '',
    isOnline: navigator.onLine,

    init: function (onPlayerUpdate) {
      var self = this;

      function updateNetStatus() {
        self.isOnline = navigator.onLine;
        var dot = document.getElementById('net-dot');
        if (dot) {
          dot.classList.toggle('offline', !self.isOnline);
        }
        if (self.isOnline) {
          self.flushPendingScores();
        }
      }

      window.addEventListener('online', updateNetStatus);
      window.addEventListener('offline', updateNetStatus);
      updateNetStatus();

      // Check query string override if provided
      try {
        var qs = new URLSearchParams(window.location.search);
        if (qs.get('player')) {
          self.playerName = qs.get('player').slice(0, 40);
          onPlayerUpdate(self.playerName);
        }
      } catch (e) {}

      // Fetch active Etnias session user if online
      if (navigator.onLine) {
        fetch('/api/community?view=bootstrap', { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            var u = data && (data.me || data.currentUser || data.user);
            if (u && (u.name || u.handle)) {
              self.playerName = u.name || u.handle;
              self.playerHandle = u.handle || '';
              onPlayerUpdate(self.playerName);
            }
          })
          .catch(function () {});
      }
    },

    announceStart: function () {
      if (!navigator.onLine) return Promise.resolve({ ok: false });
      try {
        if (sessionStorage.getItem('turiwara_announced_start')) {
          return Promise.resolve({ ok: true, skipped: true });
        }
        sessionStorage.setItem('turiwara_announced_start', '1');
      } catch (e) {}
      return fetch('/api/community', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'turiawara_announce',
          dedupKey: 'start_' + Date.now().toString(36)
        })
      })
        .then(function (r) { return r.ok ? r.json() : { ok: false }; })
        .catch(function () { return { ok: false }; });
    },

    submitScore: function (match) {
      var self = this;
      if (!navigator.onLine) {
        TW.offline.queuePendingSync(match);
        return Promise.resolve({ synced: false, reason: 'offline' });
      }
      return fetch('/api/community', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'turiawara_score_save',
          matchId: match.matchId,
          score: match.score,
          distance: match.distance,
          coins: match.coins,
          hunters: match.hunters,
          durationSec: match.durationSec,
          manualShare: Boolean(match.manualShare)
        })
      })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (res) {
          if (res && !res.error) {
            TW.offline.clearPendingMatch(match.matchId);
            return { synced: true, data: res };
          }
          return { synced: false };
        })
        .catch(function () {
          TW.offline.queuePendingSync(match);
          return { synced: false, reason: 'queued' };
        });
    },

    flushPendingScores: function () {
      var pending = TW.offline.getPendingSync();
      if (!pending.length) return;
      var self = this;
      pending.forEach(function (m) {
        self.submitScore(m);
      });
    },

    fetchRanking: function () {
      if (!navigator.onLine) {
        return Promise.resolve({ ok: false, ranking: [] });
      }
      return fetch('/api/community?view=turiawara_ranking', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : { ok: false, ranking: [] }; })
        .catch(function () { return { ok: false, ranking: [] }; });
    },

    goBackToEtnias: function () {
      if (window.parent && window.parent !== window) {
        try {
          window.parent.postMessage({ type: 'turiawara_back' }, '*');
          return;
        } catch (e) {}
      }
      window.location.href = '/jogos/';
    }
  };
})(window.Turiawara = window.Turiawara || {});
