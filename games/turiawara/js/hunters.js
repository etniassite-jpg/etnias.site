(function (TW) {
  'use strict';

  TW.hunters = {
    list: [],
    timer: 3.4,

    reset: function () {
      this.list = [];
      this.timer = 3.4;
    },

    spawn: function (canvasW, groundY, distanceMeters) {
      var count = distanceMeters > 450 && Math.random() < 0.4 ? 2 : 1;
      for (var i = 0; i < count; i++) {
        this.list.push({
          x: canvasW + 70 + i * 74,
          y: groundY - 68,
          w: 44,
          h: 68,
          neutralized: false,
          cleared: false,
          flash: 0
        });
      }
    },

    update: function (dt, speedPx, canvasW, groundY, distanceMeters, biomeId, player, arrows, callbacks) {
      this.timer -= dt;
      var rate = biomeId === 'cacadores' ? 2.4 : 4.2;
      if (this.timer <= 0) {
        this.spawn(canvasW, groundY, distanceMeters);
        this.timer = rate + Math.random() * 1.6;
      }

      var pBox = TW.physics.insetBox(player.getHitbox(), 10, 8);

      for (var i = this.list.length - 1; i >= 0; i--) {
        var h = this.list[i];
        h.x -= speedPx * dt;

        if (!h.neutralized) {
          // Check arrow hits
          for (var a = 0; a < arrows.length; a++) {
            var ar = arrows[a];
            if (ar.active && TW.physics.intersects(ar, h)) {
              ar.active = false;
              h.neutralized = true;
              h.flash = 0.35;
              callbacks.onNeutralize();
              break;
            }
          }
        }

        if (!h.neutralized && TW.physics.intersects(pBox, TW.physics.insetBox(h, 8, 6))) {
          callbacks.onHit();
          h.neutralized = true;
          h.flash = 0.25;
        }

        if (!h.neutralized && !h.cleared && h.x + h.w < player.x) {
          h.cleared = true;
          callbacks.onCleared();
        }

        if (h.neutralized) {
          h.flash -= dt;
        }

        if ((h.neutralized && h.flash <= 0) || h.x + h.w < -60) {
          this.list.splice(i, 1);
        }
      }
    },

    draw: function (ctx) {
      var t = performance.now() * 0.008;
      for (var i = 0; i < this.list.length; i++) {
        var h = this.list[i];
        var step = Math.sin(t + i) * 3;
        ctx.save();
        if (h.neutralized) {
          ctx.globalAlpha = Math.max(0, h.flash * 2.5);
        }
        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.ellipse(h.x + h.w * 0.5, h.y + h.h, 22, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        var hFrames = TW.assets.hunterFrames && TW.assets.hunterFrames.walk;
        if (hFrames && hFrames.length) {
          var frame = hFrames[Math.floor(performance.now() * 0.008 + i) % hFrames.length];
          var drawH = h.h + 4;
          var aspect = frame.width / Math.max(1, frame.height);
          var drawW = drawH * aspect;
          ctx.translate(h.x + h.w * 0.5 + drawW * 0.5, h.y - 4);
          ctx.scale(-1, 1);
          ctx.drawImage(frame, 0, 0, drawW, drawH);
          ctx.restore();
          continue;
        }

        // Fallback vector hunter if sprite not yet loaded

        // Backpack with rolled tarp
        ctx.fillStyle = '#4a3222';
        ctx.beginPath();
        ctx.roundRect(h.x + 28, h.y + 21, 14, 24, 5);
        ctx.fill();
        ctx.fillStyle = '#713f12';
        ctx.beginPath();
        ctx.roundRect(h.x + 29, h.y + 18, 12, 6, 3);
        ctx.fill();

        // Legs (animated stride)
        ctx.fillStyle = '#3f3f46';
        ctx.beginPath();
        ctx.roundRect(h.x + 11 + step, h.y + 45, 9, 21, 4);
        ctx.roundRect(h.x + 24 - step, h.y + 45, 9, 21, 4);
        ctx.fill();
        // Rugged boots
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.roundRect(h.x + 8 + step, h.y + 61, 13, 7, 2);
        ctx.roundRect(h.x + 21 - step, h.y + 61, 13, 7, 2);
        ctx.fill();

        // Camo / Khaki Jacket
        var vestGrad = ctx.createLinearGradient(h.x, h.y + 20, h.x, h.y + 46);
        vestGrad.addColorStop(0, '#65a30d');
        vestGrad.addColorStop(1, '#365314');
        ctx.fillStyle = vestGrad;
        ctx.beginPath();
        ctx.roundRect(h.x + 8, h.y + 20, 28, 27, 6);
        ctx.fill();
        // Ammo belt & buckle
        ctx.fillStyle = '#78350f';
        ctx.fillRect(h.x + 8, h.y + 39, 28, 5);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(h.x + 14, h.y + 39, 5, 5);

        // Head & beard
        ctx.fillStyle = '#fdba74';
        ctx.beginPath();
        ctx.arc(h.x + 21, h.y + 13, 10, 0, Math.PI * 2);
        ctx.fill();
        // Stubble / beard
        ctx.fillStyle = '#451a03';
        ctx.beginPath();
        ctx.arc(h.x + 18, h.y + 16, 7, 0.2, Math.PI - 0.1);
        ctx.fill();
        // Angry brow & eye
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.moveTo(h.x + 12, h.y + 8);
        ctx.lineTo(h.x + 19, h.y + 11);
        ctx.lineTo(h.x + 19, h.y + 13);
        ctx.lineTo(h.x + 12, h.y + 10);
        ctx.fill();
        ctx.fillRect(h.x + 14, h.y + 11, 3, 3);

        // Safari / Hunter Hat with red band
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.roundRect(h.x + 4, h.y + 2, 34, 6, 3);
        ctx.roundRect(h.x + 10, h.y - 9, 22, 12, 4);
        ctx.fill();
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(h.x + 10, h.y, 22, 3);

        // Detailed Rifle pointing left
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(h.x - 18, h.y + 28, 30, 4);
        // Scope
        ctx.fillStyle = '#334155';
        ctx.fillRect(h.x - 4, h.y + 24, 14, 3);
        // Wooden stock
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.roundRect(h.x + 8, h.y + 27, 16, 7, 2);
        ctx.fill();
        // Arm holding rifle
        ctx.fillStyle = '#fdba74';
        ctx.beginPath();
        ctx.arc(h.x + 12, h.y + 32, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
