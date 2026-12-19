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
      for (var i = 0; i < this.list.length; i++) {
        var h = this.list[i];
        ctx.save();
        if (h.neutralized) {
          ctx.globalAlpha = Math.max(0, h.flash * 2.5);
        }
        // Hat
        ctx.fillStyle = '#78350f';
        ctx.fillRect(h.x + 8, h.y, 28, 7);
        ctx.fillRect(h.x + 12, h.y - 8, 20, 9);
        // Head
        ctx.fillStyle = '#fed7aa';
        ctx.fillRect(h.x + 13, h.y + 7, 18, 15);
        // Vest
        ctx.fillStyle = '#4d7c0f';
        ctx.fillRect(h.x + 9, h.y + 22, 26, 24);
        // Legs
        ctx.fillStyle = '#334155';
        ctx.fillRect(h.x + 10, h.y + 46, 9, 22);
        ctx.fillRect(h.x + 25, h.y + 46, 9, 22);
        // Rifle pointing left
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(h.x - 10, h.y + 28, 26, 5);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(h.x + 10, h.y + 28, 12, 7);
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
