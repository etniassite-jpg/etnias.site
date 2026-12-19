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
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(h.x + h.w * 0.5, h.y + h.h, 20, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Backpack
        ctx.fillStyle = '#5c4033';
        ctx.beginPath();
        ctx.roundRect(h.x + 28, h.y + 22, 12, 22, 4);
        ctx.fill();

        // Legs (animated stride)
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(h.x + 11 + step, h.y + 45, 9, 23, 4);
        ctx.roundRect(h.x + 24 - step, h.y + 45, 9, 23, 4);
        ctx.fill();
        // Boots
        ctx.fillStyle = '#1e1b18';
        ctx.fillRect(h.x + 9 + step, h.y + 63, 12, 5);
        ctx.fillRect(h.x + 22 - step, h.y + 63, 12, 5);

        // Vest / Torso
        ctx.fillStyle = '#3f6212';
        ctx.beginPath();
        ctx.roundRect(h.x + 9, h.y + 21, 26, 26, 6);
        ctx.fill();
        ctx.fillStyle = '#65a30d';
        ctx.fillRect(h.x + 11, h.y + 24, 9, 14);

        // Head
        ctx.fillStyle = '#fed7aa';
        ctx.beginPath();
        ctx.arc(h.x + 21, h.y + 13, 10, 0, Math.PI * 2);
        ctx.fill();
        // Eye & brow
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(h.x + 14, h.y + 10, 5, 2);
        ctx.fillRect(h.x + 15, h.y + 13, 3, 3);

        // Hat
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.roundRect(h.x + 6, h.y + 2, 30, 6, 3);
        ctx.roundRect(h.x + 11, h.y - 8, 20, 11, 4);
        ctx.fill();

        // Rifle pointing left
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(h.x - 14, h.y + 28, 28, 5);
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.roundRect(h.x + 10, h.y + 27, 14, 7, 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
