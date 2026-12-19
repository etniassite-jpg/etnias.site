(function (TW) {
  'use strict';

  var BIOMES = [
    { id: 'floresta', name: 'Floresta fechada', skyTop: '#163826', skyBot: '#3b6e4c', ground: '#3e2718', grass: '#2f8f46', fog: 'rgba(134, 219, 152, 0.14)' },
    { id: 'rios', name: 'Lagos e rios', skyTop: '#153a47', skyBot: '#3b8291', ground: '#4a3520', grass: '#359457', fog: 'rgba(125, 211, 252, 0.14)' },
    { id: 'macacos', name: 'Região dos macacos', skyTop: '#1d4026', skyBot: '#568548', ground: '#462c1a', grass: '#479c43', fog: 'rgba(190, 242, 100, 0.12)' },
    { id: 'capivaras', name: 'Região das capivaras', skyTop: '#24472c', skyBot: '#739954', ground: '#4f3620', grass: '#4d9b4a', fog: 'rgba(254, 240, 138, 0.12)' },
    { id: 'piranhas', name: 'Travessia das piranhas', skyTop: '#132f3d', skyBot: '#296578', ground: '#382416', grass: '#2a7f4f', fog: 'rgba(56, 189, 248, 0.15)' },
    { id: 'cacadores', name: 'Trilhas com caçadores', skyTop: '#2c271b', skyBot: '#614a2f', ground: '#3b2416', grass: '#4e7330', fog: 'rgba(251, 191, 36, 0.10)' },
    { id: 'onca', name: 'Floresta da onça-pintada', skyTop: '#2a1d17', skyBot: '#693c23', ground: '#3a2114', grass: '#3a6e32', fog: 'rgba(249, 115, 22, 0.12)' },
    { id: 'densa', name: 'Vegetação densa', skyTop: '#0d261a', skyBot: '#245238', ground: '#2e1d12', grass: '#1f7039', fog: 'rgba(52, 211, 153, 0.14)' }
  ];

  TW.environments = {
    biomes: BIOMES,
    currentIndex: 0,
    scrollFar: 0,
    scrollMid: 0,
    scrollNear: 0,

    reset: function () {
      this.currentIndex = 0;
      this.scrollFar = 0;
      this.scrollMid = 0;
      this.scrollNear = 0;
    },

    update: function (distanceMeters, speedPx, dt) {
      this.currentIndex = Math.floor(distanceMeters / 160) % BIOMES.length;
      this.scrollFar = (this.scrollFar + speedPx * 0.16 * dt) % 2000;
      this.scrollMid = (this.scrollMid + speedPx * 0.42 * dt) % 2000;
      this.scrollNear = (this.scrollNear + speedPx * dt) % 2000;
    },

    current: function () {
      return BIOMES[this.currentIndex];
    },

    draw: function (ctx, w, h, groundY, waterSegments) {
      var b = this.current();

      // Sky gradient
      var grad = ctx.createLinearGradient(0, 0, 0, groundY);
      grad.addColorStop(0, b.skyTop);
      grad.addColorStop(1, b.skyBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, groundY);

      // Forest backdrop image parallax if loaded
      if (TW.assets.bgForest) {
        ctx.save();
        ctx.globalAlpha = 0.28;
        var img = TW.assets.bgForest;
        var scale = groundY / img.height;
        var drawW = img.width * scale;
        var offset = -(this.scrollFar % drawW);
        for (var x = offset; x < w; x += drawW) {
          ctx.drawImage(img, x, 0, drawW, groundY);
        }
        ctx.restore();
      }

      // Distant silhouette trees (parallax mid)
      ctx.fillStyle = 'rgba(8, 28, 16, 0.48)';
      var step = 130;
      var midOff = -(this.scrollMid % step);
      for (var tx = midOff - step; tx < w + step; tx += step) {
        var trunkH = 120 + ((Math.abs(Math.floor(tx + this.scrollMid)) % 3) * 28);
        ctx.fillRect(tx + 18, groundY - trunkH, 22, trunkH);
        ctx.beginPath();
        ctx.arc(tx + 29, groundY - trunkH, 48, 0, Math.PI * 2);
        ctx.fill();
      }

      // Canopy top foliage
      ctx.fillStyle = 'rgba(12, 42, 22, 0.72)';
      ctx.fillRect(0, 0, w, 24);
      for (var cx = -(this.scrollMid % 90) - 90; cx < w + 90; cx += 90) {
        ctx.beginPath();
        ctx.arc(cx + 45, 22, 34, 0, Math.PI);
        ctx.fill();
      }

      // Atmospheric mist
      ctx.fillStyle = b.fog;
      ctx.fillRect(0, groundY - 70, w, 70);

      // Ground earth
      ctx.fillStyle = b.ground;
      ctx.fillRect(0, groundY, w, h - groundY);

      // Grass strip
      ctx.fillStyle = b.grass;
      ctx.fillRect(0, groundY, w, 12);

      // Trail texture pebbles
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      var nearOff = -(this.scrollNear % 80);
      for (var gx = nearOff; gx < w + 80; gx += 80) {
        ctx.fillRect(gx, groundY + 22, 26, 4);
        ctx.fillRect(gx + 42, groundY + 38, 16, 3);
      }

      // Draw river / lake segments over ground
      if (waterSegments && waterSegments.length) {
        for (var i = 0; i < waterSegments.length; i++) {
          var seg = waterSegments[i];
          var wg = ctx.createLinearGradient(0, groundY, 0, h);
          wg.addColorStop(0, '#0ea5e9');
          wg.addColorStop(0.4, '#0369a1');
          wg.addColorStop(1, '#082f49');
          ctx.fillStyle = wg;
          ctx.fillRect(seg.x, groundY, seg.w, h - groundY);
          // Water ripples
          ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
          for (var rx = seg.x + 10; rx < seg.x + seg.w - 20; rx += 38) {
            ctx.fillRect(rx, groundY + 5, 18, 3);
          }
        }
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
