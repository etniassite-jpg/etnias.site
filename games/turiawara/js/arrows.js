(function (TW) {
  'use strict';

  TW.arrows = {
    list: [],

    reset: function () {
      this.list = [];
    },

    spawn: function (x, y) {
      this.list.push({
        x: x,
        y: y,
        w: 38,
        h: 8,
        vx: 760,
        active: true
      });
    },

    update: function (dt, canvasW) {
      for (var i = this.list.length - 1; i >= 0; i--) {
        var a = this.list[i];
        a.x += a.vx * dt;
        if (!a.active || a.x > canvasW + 60) {
          this.list.splice(i, 1);
        }
      }
    },

    draw: function (ctx) {
      for (var i = 0; i < this.list.length; i++) {
        var a = this.list[i];
        ctx.save();
        // Motion trail
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(a.x - 18, a.y + 4);
        ctx.lineTo(a.x + 12, a.y + 4);
        ctx.stroke();

        // Wooden shaft
        ctx.fillStyle = '#b45309';
        ctx.fillRect(a.x, a.y + 2, 28, 4);

        // Arrowhead
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(a.x + 38, a.y + 4);
        ctx.lineTo(a.x + 26, a.y - 1);
        ctx.lineTo(a.x + 26, a.y + 9);
        ctx.closePath();
        ctx.fill();

        // Feather fletching
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(a.x - 3, a.y, 7, 3);
        ctx.fillRect(a.x - 3, a.y + 5, 7, 3);
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
