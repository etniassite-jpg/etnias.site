(function (TW) {
  'use strict';

  TW.physics = {
    intersects: function (a, b) {
      return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
      );
    },

    insetBox: function (box, px, py) {
      var ix = px || 0;
      var iy = py != null ? py : ix;
      return {
        x: box.x + ix,
        y: box.y + iy,
        w: Math.max(4, box.w - ix * 2),
        h: Math.max(4, box.h - iy * 2)
      };
    }
  };
})(window.Turiawara = window.Turiawara || {});
