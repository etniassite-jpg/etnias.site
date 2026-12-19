(function (TW) {
  'use strict';

  TW.coins = {
    list: [],
    timer: 0,

    reset: function () {
      this.list = [];
      this.timer = 0.8;
    },

    spawnPattern: function (canvasW, groundY) {
      var kind = Math.floor(Math.random() * 4);
      var i;
      if (kind === 0) {
        // Ground sequence
        for (i = 0; i < 4; i++) {
          this.list.push({ x: canvasW + 40 + i * 38, y: groundY - 34, r: 12, taken: false });
        }
      } else if (kind === 1) {
        // Jump arc
        for (i = 0; i < 5; i++) {
          var arc = Math.sin((i / 4) * Math.PI) * 76;
          this.list.push({ x: canvasW + 40 + i * 36, y: groundY - 40 - arc, r: 12, taken: false });
        }
      } else if (kind === 2) {
        // High suspended row
        for (i = 0; i < 3; i++) {
          this.list.push({ x: canvasW + 40 + i * 40, y: groundY - 125, r: 12, taken: false });
        }
      } else {
        // Single high-value cluster
        this.list.push({ x: canvasW + 50, y: groundY - 90, r: 13, taken: false });
        this.list.push({ x: canvasW + 90, y: groundY - 90, r: 13, taken: false });
      }
    },

    update: function (dt, speedPx, canvasW, groundY, playerBox, onCollect) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.spawnPattern(canvasW, groundY);
        this.timer = 1.6 + Math.random() * 1.4;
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
    }
  };
})(window.Turiawara = window.Turiawara || {});
