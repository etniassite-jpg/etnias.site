(function (TW) {
  'use strict';

  var canvas = document.getElementById('turiawara-canvas');
  var ctx = canvas.getContext('2d');

  var state = 'start'; // start | playing | paused | gameover
  var rafId = null;
  var lastTime = 0;
  var matchStartTime = 0;
  var elapsedRun = 0;
  var popups = [];
  var settings = TW.offline.getSettings();

  var els = {
    screenStart: document.getElementById('screen-start'),
    screenGame: document.getElementById('screen-game'),
    modalPause: document.getElementById('modal-pause'),
    modalHowto: document.getElementById('modal-howto'),
    modalRecords: document.getElementById('modal-records'),
    modalSettings: document.getElementById('modal-settings'),
    screenGameover: document.getElementById('screen-gameover'),
    hudLives: document.getElementById('hud-lives'),
    hudDistance: document.getElementById('hud-distance'),
    hudCoins: document.getElementById('hud-coins'),
    hudScore: document.getElementById('hud-score'),
    hudBiome: document.getElementById('hud-biome'),
    hudSpeed: document.getElementById('hud-speed')
  };

  function resizeCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = canvas.parentElement.getBoundingClientRect();
    var w = Math.max(320, Math.floor(rect.width));
    var h = Math.max(240, Math.floor(rect.height));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h };
  }

  function getGroundY(h) {
    return Math.floor(h * 0.78);
  }

  function addPopup(x, y, text, color) {
    popups.push({ x: x, y: y, text: text, color: color || '#fde047', life: 0.75 });
  }

  function updateHud(speedMode) {
    var hearts = '';
    for (var i = 0; i < TW.scoring.maxLives; i++) {
      hearts += '<span class="tw-heart' + (i >= TW.scoring.lives ? ' lost' : '') + '">❤️</span>';
    }
    els.hudLives.innerHTML = hearts;
    els.hudDistance.textContent = Math.floor(TW.scoring.distanceMeters) + ' m';
    els.hudCoins.textContent = String(TW.scoring.coins);
    els.hudScore.textContent = String(TW.scoring.getTotalScore());
    els.hudBiome.textContent = TW.environments.getHudLabel();
    els.hudSpeed.dataset.mode = speedMode;
    els.hudSpeed.textContent = speedMode === 'fast' ? '⚡ Acelerado' : speedMode === 'slow' ? '🐢 Reduzido' : '⚡ Normal';
  }

  function startMatch() {
    state = 'playing';
    els.screenStart.hidden = true;
    els.screenGame.hidden = false;
    els.modalPause.hidden = true;
    els.screenGameover.hidden = true;

    var size = resizeCanvas();
    var groundY = getGroundY(size.h);

    TW.environments.reset();
    TW.scoring.reset();
    TW.arrows.reset();
    TW.coins.reset();
    TW.obstacles.reset();
    TW.hunters.reset();
    TW.player.reset(groundY);
    popups = [];
    elapsedRun = 0;
    matchStartTime = performance.now();
    lastTime = matchStartTime;

    TW.controls.updateTouchVisibility(settings.touch);
    updateHud('normal');
    TW.integration.announceStart();

    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function pauseMatch() {
    if (state !== 'playing') return;
    state = 'paused';
    els.modalPause.hidden = false;
  }

  function resumeMatch() {
    if (state !== 'paused') return;
    state = 'playing';
    els.modalPause.hidden = true;
    lastTime = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function endMatch() {
    state = 'gameover';
    TW.audio.gameover();

    var dist = Math.floor(TW.scoring.distanceMeters);
    var coins = TW.scoring.coins;
    var score = TW.scoring.getTotalScore();
    var match = {
      matchId: 'tw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      score: score,
      distance: dist,
      coins: coins,
      hunters: TW.scoring.huntersNeutralized,
      durationSec: Math.max(1, Math.round(elapsedRun)),
      playedAt: new Date().toISOString()
    };

    var saved = TW.offline.saveMatchLocal(match);
    document.getElementById('go-distance').textContent = dist + ' m';
    document.getElementById('go-coins').textContent = String(coins);
    document.getElementById('go-score').textContent = String(score);
    document.getElementById('go-best').textContent = saved.records.bestScore + ' pts';
    document.getElementById('go-new-record').hidden = !saved.isNewRecord;
    document.getElementById('go-sync-status').textContent = navigator.onLine ? 'Sincronizando...' : 'Salvo offline';
    els.screenGameover.hidden = false;

    refreshStartSummary();

    var goRankEl = document.getElementById('go-ranking-list');
    if (goRankEl) goRankEl.innerHTML = '<div class="tw-rank-item">Atualizando ranking...</div>';

    TW.integration.submitScore(match).then(function (res) {
      document.getElementById('go-sync-status').textContent = res.synced ? 'Publicado no seu feed ✓' : 'Salvo localmente (offline)';
      return TW.integration.fetchRanking();
    }).then(function (rankRes) {
      if (!goRankEl) return;
      var rows = (rankRes && rankRes.ranking) || [];
      if (!rows.length) {
        goRankEl.innerHTML = '<div class="tw-rank-item">Sem ranking online no momento (offline).</div>';
        return;
      }
      goRankEl.innerHTML = rows.slice(0, 5).map(function (r, idx) {
        return '<div class="tw-rank-item"><span>#' + (idx + 1) + ' ' + escapeHtml(r.name || 'Guerreiro(a)') + '</span><strong>' + Number(r.score || 0) + ' pts · ' + Number(r.distance || 0) + ' m</strong></div>';
      }).join('');
    });
  }

  function handlePlayerHit() {
    if (!TW.player.hurt()) return;
    var left = TW.scoring.loseLife();
    addPopup(TW.player.x + 20, TW.player.y - 12, '-1 ❤️', '#f87171');
    if (left <= 0) {
      endMatch();
    }
  }

  function loop(now) {
    if (state !== 'playing') return;
    var minStep = settings.fps === 30 ? 1 / 32 : 0;
    var rawDt = (now - lastTime) / 1000;
    if (minStep && rawDt < minStep) {
      rafId = requestAnimationFrame(loop);
      return;
    }
    lastTime = now;
    var dt = Math.min(0.05, Math.max(0.001, rawDt));
    elapsedRun += dt;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.width / dpr;
    var h = canvas.height / dpr;
    var groundY = getGroundY(h);

    // Gentle progressive base speed + speed mode
    var baseSpeed = Math.min(410, 215 + TW.scoring.distanceMeters * 0.08);
    var speedMode = 'normal';
    var speedPx = baseSpeed;
    if (TW.controls.state.fast) {
      speedMode = 'fast';
      speedPx = baseSpeed * 1.42;
    } else if (TW.controls.state.slow) {
      speedMode = 'slow';
      speedPx = baseSpeed * 0.58;
    }

    TW.scoring.addDistance((speedPx * dt) / 38);
    TW.environments.update(TW.scoring.distanceMeters, speedPx, dt);
    TW.player.update(dt, groundY, TW.controls.state);
    TW.arrows.update(dt, w);

    var pBox = TW.player.getHitbox();
    TW.coins.update(dt, speedPx, w, groundY, pBox, function () {
      TW.scoring.addCoin();
      TW.audio.coin();
      addPopup(TW.player.x + 26, TW.player.y - 8, '+20', '#facc15');
    }, function () {
      var healed = TW.scoring.healLife();
      TW.audio.heal();
      addPopup(TW.player.x + 26, TW.player.y - 12, healed ? '+1 ❤️' : '❤️ +30', '#fb7185');
    });

    var biomeId = TW.environments.current().id;
    TW.obstacles.update(dt, speedPx, w, groundY, TW.player, biomeId, speedMode, {
      onHit: handlePlayerHit,
      onCleared: function () {
        TW.scoring.addObstacleCleared();
      }
    });

    TW.hunters.update(dt, speedPx, w, groundY, TW.scoring.distanceMeters, biomeId, TW.player, TW.arrows.list, {
      onHit: handlePlayerHit,
      onCleared: function () {
        TW.scoring.addObstacleCleared();
      },
      onNeutralize: function () {
        TW.scoring.addHunterNeutralized();
        TW.audio.hunterDown();
        addPopup(TW.player.x + 90, groundY - 88, '+50 🏹', '#34d399');
      }
    });

    // Update popups
    for (var i = popups.length - 1; i >= 0; i--) {
      popups[i].y -= 36 * dt;
      popups[i].life -= dt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }

    // Draw frame
    ctx.clearRect(0, 0, w, h);
    TW.environments.draw(ctx, w, h, groundY, TW.obstacles.waterSegments);
    TW.coins.draw(ctx, elapsedRun);
    TW.obstacles.draw(ctx, groundY);
    TW.hunters.draw(ctx);
    TW.arrows.draw(ctx);
    TW.player.draw(ctx);

    // Speed lines when accelerating
    if (speedMode === 'fast') {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
      ctx.lineWidth = 2;
      for (var sl = 0; sl < 5; sl++) {
        var sy = 60 + ((sl * 73 + Math.floor(elapsedRun * 90)) % Math.max(80, groundY - 70));
        var sx = w - ((elapsedRun * 900 + sl * 190) % (w + 140));
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 65, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (var p = 0; p < popups.length; p++) {
      var pop = popups[p];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pop.life / 0.75);
      ctx.font = 'bold 16px sans-serif';
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    updateHud(speedMode);
    if (state === 'playing') {
      rafId = requestAnimationFrame(loop);
    }
  }

  function refreshStartSummary() {
    var rec = TW.offline.getRecords();
    document.getElementById('best-summary-label').textContent = 'Recorde: ' + rec.bestScore + ' pts';
  }

  function openRecordsModal() {
    var rec = TW.offline.getRecords();
    document.getElementById('rec-best-score').textContent = String(rec.bestScore);
    document.getElementById('rec-best-dist').textContent = rec.bestDistance + ' m';
    document.getElementById('rec-best-coins').textContent = String(rec.bestCoins);
    els.modalRecords.hidden = false;

    var listEl = document.getElementById('ranking-list');
    listEl.innerHTML = '<div class="tw-rank-item">Carregando ranking...</div>';
    TW.integration.fetchRanking().then(function (res) {
      var rows = (res && res.ranking) || [];
      if (!rows.length) {
        listEl.innerHTML = '<div class="tw-rank-item">Nenhum recorde online registrado ainda (ou modo offline).</div>';
        return;
      }
      listEl.innerHTML = rows.map(function (r, idx) {
        return '<div class="tw-rank-item"><span>#' + (idx + 1) + ' ' + escapeHtml(r.name || 'Guerreiro(a)') + '</span><strong>' + Number(r.score || 0) + ' pts · ' + Number(r.distance || 0) + ' m</strong></div>';
      }).join('');
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function bindUI() {
    document.getElementById('btn-play').addEventListener('click', startMatch);
    document.getElementById('btn-retry').addEventListener('click', startMatch);
    document.getElementById('btn-restart-pause').addEventListener('click', startMatch);
    document.getElementById('btn-pause').addEventListener('click', pauseMatch);
    document.getElementById('btn-resume').addEventListener('click', resumeMatch);

    document.getElementById('btn-quit-menu').addEventListener('click', function () {
      state = 'start';
      els.modalPause.hidden = true;
      els.screenGame.hidden = true;
      els.screenStart.hidden = false;
      refreshStartSummary();
    });

    document.getElementById('btn-howto').addEventListener('click', function () {
      els.modalHowto.hidden = false;
    });
    document.getElementById('btn-records').addEventListener('click', openRecordsModal);
    document.getElementById('btn-gameover-records').addEventListener('click', openRecordsModal);
    document.getElementById('btn-settings').addEventListener('click', function () {
      els.modalSettings.hidden = false;
    });
    document.getElementById('btn-pause-settings').addEventListener('click', function () {
      els.modalSettings.hidden = false;
    });

    document.getElementById('btn-back-etnias').addEventListener('click', TW.integration.goBackToEtnias);
    document.getElementById('btn-gameover-etnias').addEventListener('click', TW.integration.goBackToEtnias);
    var shareCurrentRecord = function (btnEl) {
      var rec = TW.offline.getRecords();
      if (btnEl) btnEl.textContent = 'Compartilhando...';
      TW.integration.submitScore({
        matchId: 'share_' + Date.now(),
        score: rec.bestScore || 0,
        distance: rec.bestDistance || 0,
        coins: rec.bestCoins || 0,
        hunters: 0,
        durationSec: 1,
        manualShare: true
      }).then(function (res) {
        if (btnEl) btnEl.textContent = res.synced ? '✓ Compartilhado no feed!' : 'Conecte-se para compartilhar';
        setTimeout(function () {
          if (btnEl) btnEl.textContent = '📢 Compartilhar recorde';
        }, 2800);
      });
    };
    var shareStartBtn = document.getElementById('btn-share-record');
    if (shareStartBtn) shareStartBtn.addEventListener('click', function () { shareCurrentRecord(shareStartBtn); });
    var shareGoBtn = document.getElementById('btn-gameover-share');
    if (shareGoBtn) shareGoBtn.addEventListener('click', function () { shareCurrentRecord(shareGoBtn); });
    var hudBackBtn = document.getElementById('btn-hud-back');
    if (hudBackBtn) hudBackBtn.addEventListener('click', TW.integration.goBackToEtnias);

    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-close-modal'));
        if (target) target.hidden = true;
      });
    });

    var muteBtn = document.getElementById('btn-mute');
    var soundChk = document.getElementById('set-sound');
    var touchSel = document.getElementById('set-touch');
    var fpsSel = document.getElementById('set-fps');

    soundChk.checked = settings.sound;
    touchSel.value = settings.touch;
    fpsSel.value = String(settings.fps);
    TW.audio.setEnabled(settings.sound);
    muteBtn.textContent = settings.sound ? '🔊' : '🔇';

    function applySettings() {
      settings.sound = soundChk.checked;
      settings.touch = touchSel.value;
      settings.fps = Number(fpsSel.value) || 60;
      TW.offline.saveSettings(settings);
      TW.audio.setEnabled(settings.sound);
      muteBtn.textContent = settings.sound ? '🔊' : '🔇';
      TW.controls.updateTouchVisibility(settings.touch);
    }

    soundChk.addEventListener('change', applySettings);
    touchSel.addEventListener('change', applySettings);
    fpsSel.addEventListener('change', applySettings);
    muteBtn.addEventListener('click', function () {
      soundChk.checked = !soundChk.checked;
      applySettings();
    });

    var touchToggleBtn = document.getElementById('btn-touch-toggle');
    if (touchToggleBtn) {
      touchToggleBtn.addEventListener('click', function () {
        var tc = document.getElementById('touch-controls');
        var nextShow = tc ? tc.hidden : true;
        touchSel.value = nextShow ? 'always' : 'off';
        applySettings();
      });
    }

    window.addEventListener('resize', function () {
      if (state === 'playing' || state === 'paused') {
        resizeCanvas();
        TW.controls.updateTouchVisibility(settings.touch);
      }
    });
  }

  // Boot
  TW.offline.registerSW();
  TW.controls.init({
    onJump: function () {
      if (state === 'playing') TW.player.jump();
    },
    onShoot: function () {
      if (state === 'playing') TW.player.shoot();
    },
    onPause: function () {
      if (state === 'playing') pauseMatch();
      else if (state === 'paused') resumeMatch();
    }
  });
  TW.integration.init(function (name) {
    document.getElementById('player-name-label').textContent = name;
  });
  refreshStartSummary();
  bindUI();
  TW.assets.loadAll();
})(window.Turiawara = window.Turiawara || {});
