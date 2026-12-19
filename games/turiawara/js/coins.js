(function (TW) {
  'use strict';

  TW.coins = {
    list: [],
    hearts: [],
    timer: 0,
    heartTimer: 9,

    reset: function () {
      this.list = [];
      this.hearts = [];
      this.timer = 0.8;
      this.heartTimer = 9;
    },

    spawnPattern: function (canvasW, groundY) {
      var kind = Math.floor(Math.random() * 4);
      var i;
      if (kind === 0) {
        for (i = 0; i < 4; i++) {
          this.list.push({ x: canvasW + 40 + i * 38, y: groundY - 34, r: 12, taken: false });
        }
      } else if (kind === 1) {
        for (i = 0; i < 5; i++) {
          var arc = Math.sin((i / 4) * Math.PI) * 76;
          this.list.push({ x: canvasW + 40 + i * 36, y: groundY - 40 - arc, r: 12, taken: false });
        }
      } else if (kind === 2) {
        for (i = 0; i < 3; i++) {
          this.list.push({ x: canvasW + 40 + i * 40, y: groundY - 125, r: 12, taken: false });
        }
      } else {
        this.list.push({ x: canvasW + 50, y: groundY - 90, r: 13, taken: false });
        this.list.push({ x: canvasW + 90, y: groundY - 90, r: 13, taken: false });
      }
    },

    spawnHeart: function (canvasW, groundY) {
      var high = Math.random() < 0.5;
      this.hearts.push({
        x: canvasW + 60,
        y: high ? groundY - 110 : groundY - 42,
        r: 15,
        taken: false
      });
    },

    update: function (dt, speedPx, canvasW, groundY, playerBox, onCollect, onHeart) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.spawnPattern(canvasW, groundY);
        this.timer = 1.6 + Math.random() * 1.4;
      }

      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.spawnHeart(canvasW, groundY);
        this.heartTimer = 11 + Math.random() * 8;
      }

      for (var i = this.list.length - 1; i >= 0; i--) {
        var c = this.list[i];
        c.x -= speedPx * dt;
        var box = { x: c.x - c.r, y: c.y - c.r, w: c.r * 2, h: c.r * 2 };
        if (!c.taken && TW.physics.intersects(playerBox, box)) {
          c.taken = true;
          onCollect();
        }
        if (c.taken || c.x < -40) {
          this.list.splice(i, 1);
        }
      }

      for (var h = this.hearts.length - 1; h >= 0; h--) {
        var ht = this.hearts[h];
        ht.x -= speedPx * dt;
        var hBox = { x: ht.x - ht.r, y: ht.y - ht.r, w: ht.r * 2, h: ht.r * 2 };
        if (!ht.taken && TW.physics.intersects(playerBox, hBox)) {
          ht.taken = true;
          if (onHeart) onHeart();
        }
        if (ht.taken || ht.x < -40) {
          this.hearts.splice(h, 1);
        }
      }
    },

    draw: function (ctx, timeSec) {
      var spin = Math.abs(Math.cos(timeSec * 5));
      for (var i = 0; i < this.list.length; i++) {
        var c = this.list[i];
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(Math.max(0.35, spin), 1);
        ctx.beginPath();
        ctx.arc(0, 0, c.r, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#b45309';
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-2, -6, 4, 12);
        ctx.restore();
      }

      // Collectible life hearts
      var pulse = 1 + Math.sin(timeSec * 6) * 0.1;
      for (var h = 0; h < this.hearts.length; h++) {
        var ht = this.hearts[h];
        var hy = ht.y + Math.sin(timeSec * 4 + h) * 4;
        ctx.save();
        ctx.translate(ht.x, hy);
        ctx.scale(pulse, pulse);
        // Soft glow
        ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        // Heart shape
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.bezierCurveTo(-14, -2, -12, -13, 0, -5);
        ctx.bezierCurveTo(12, -13, 14, -2, 0, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
