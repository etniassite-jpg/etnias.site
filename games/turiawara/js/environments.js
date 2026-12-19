(function (TW) {
  'use strict';

  var BIOMES = [
    { id: 'floresta', name: 'Floresta fechada', ground: '#3e2718', grass: '#2f8f46' },
    { id: 'rios', name: 'Lagos e rios', ground: '#4a3520', grass: '#359457' },
    { id: 'macacos', name: 'Região dos macacos', ground: '#462c1a', grass: '#479c43' },
    { id: 'capivaras', name: 'Região das capivaras', ground: '#4f3620', grass: '#4d9b4a' },
    { id: 'piranhas', name: 'Travessia das piranhas', ground: '#382416', grass: '#2a7f4f' },
    { id: 'cacadores', name: 'Trilhas com caçadores', ground: '#3b2416', grass: '#4e7330' },
    { id: 'onca', name: 'Floresta da onça-pintada', ground: '#3a2114', grass: '#3a6e32' },
    { id: 'densa', name: 'Vegetação densa', ground: '#2e1d12', grass: '#1f7039' }
  ];

  var CYCLES = [
    { id: 'dia', label: '☀️ Dia', skyTop: '#1d6fa5', skyBot: '#7dd3fc', tint: 'rgba(255, 255, 220, 0.04)' },
    { id: 'tarde', label: '🌇 Tarde', skyTop: '#6b21a8', skyBot: '#fb923c', tint: 'rgba(251, 146, 60, 0.14)' },
    { id: 'noite', label: '🌙 Noite', skyTop: '#040914', skyBot: '#172554', tint: 'rgba(15, 23, 42, 0.34)' },
    { id: 'chuva', label: '⛈️ Chuva', skyTop: '#0f172a', skyBot: '#334155', tint: 'rgba(15, 23, 42, 0.28)' }
  ];

  // Deterministic stars & raindrops
  var STARS = [];
  for (var s = 0; s < 42; s++) {
    STARS.push({ x: (s * 97) % 1000 / 1000, y: (s * 53) % 600 / 1000, r: 1 + (s % 2) });
  }
  var RAINDROPS = [];
  for (var r = 0; r < 95; r++) {
    RAINDROPS.push({ x: Math.random(), y: Math.random(), len: 12 + Math.random() * 14, speed: 520 + Math.random() * 260 });
  }

  TW.environments = {
    biomes: BIOMES,
    cycles: CYCLES,
    currentIndex: 0,
    cycleIndex: 0,
    scrollFar: 0,
    scrollMid: 0,
    scrollNear: 0,
    lightningTimer: 2.5,
    lightningFlash: 0,
    lightningX: 0.5,

    reset: function () {
      this.currentIndex = 0;
      this.cycleIndex = 0;
      this.scrollFar = 0;
      this.scrollMid = 0;
      this.scrollNear = 0;
      this.lightningTimer = 2.2;
      this.lightningFlash = 0;
    },

    update: function (distanceMeters, speedPx, dt) {
      this.currentIndex = Math.floor(distanceMeters / 160) % BIOMES.length;
      // Rotate Dia -> Tarde -> Noite -> Chuva every 85 meters
      this.cycleIndex = Math.floor(distanceMeters / 85) % CYCLES.length;

      this.scrollFar = (this.scrollFar + speedPx * 0.16 * dt) % 2000;
      this.scrollMid = (this.scrollMid + speedPx * 0.42 * dt) % 2000;
      this.scrollNear = (this.scrollNear + speedPx * dt) % 2000;

      if (this.currentCycle().id === 'chuva') {
        for (var i = 0; i < RAINDROPS.length; i++) {
          var drop = RAINDROPS[i];
          drop.y += (drop.speed * dt) / 480;
          drop.x -= (140 * dt) / 900;
          if (drop.y > 1) {
            drop.y = -0.05;
            drop.x = Math.random();
          }
          if (drop.x < 0) drop.x += 1;
        }
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningFlash = 1;
          this.lightningX = 0.2 + Math.random() * 0.65;
          this.lightningTimer = 2.2 + Math.random() * 3.0;
          if (TW.audio && TW.audio.thunder) TW.audio.thunder();
        }
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
      }
    },

    current: function () {
      return BIOMES[this.currentIndex];
    },

    currentCycle: function () {
      return CYCLES[this.cycleIndex];
    },

    getHudLabel: function () {
      return this.currentCycle().label + ' · ' + this.current().name;
    },

    draw: function (ctx, w, h, groundY, waterSegments) {
      var b = this.current();
      var cyc = this.currentCycle();
      var t = performance.now() * 0.001;

      // Sky gradient
      var grad = ctx.createLinearGradient(0, 0, 0, groundY);
      grad.addColorStop(0, cyc.skyTop);
      grad.addColorStop(1, cyc.skyBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, groundY);

      // Celestial bodies & weather backdrop
      if (cyc.id === 'dia') {
        // Sun
        ctx.save();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
        ctx.beginPath();
        ctx.arc(w * 0.82, groundY * 0.24, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(w * 0.82, groundY * 0.24, 28, 0, Math.PI * 2);
        ctx.fill();
        // Soft clouds
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        for (var cl = 0; cl < 3; cl++) {
          var cx0 = ((w + 180) - ((this.scrollFar * 0.5 + cl * 320) % (w + 180)));
          var cy0 = 42 + cl * 26;
          ctx.beginPath();
          ctx.arc(cx0, cy0, 22, 0, Math.PI * 2);
          ctx.arc(cx0 + 22, cy0 - 6, 26, 0, Math.PI * 2);
          ctx.arc(cx0 + 46, cy0, 20, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (cyc.id === 'tarde') {
        // Setting orange sun near horizon
        ctx.save();
        ctx.fillStyle = 'rgba(251, 146, 60, 0.36)';
        ctx.beginPath();
        ctx.arc(w * 0.74, groundY * 0.64, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fdba74';
        ctx.beginPath();
        ctx.arc(w * 0.74, groundY * 0.64, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (cyc.id === 'noite') {
        // Stars
        ctx.save();
        for (var st = 0; st < STARS.length; st++) {
          var star = STARS[st];
          ctx.fillStyle = 'rgba(255, 255, 255,' + (0.45 + 0.5 * Math.sin(t * 2 + st)) + ')';
          ctx.beginPath();
          ctx.arc(star.x * w, star.y * groundY, star.r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Moon
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(w * 0.8, groundY * 0.22, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = cyc.skyTop;
        ctx.beginPath();
        ctx.arc(w * 0.8 + 9, groundY * 0.22 - 5, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (cyc.id === 'chuva') {
        // Dark storm clouds
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        for (var sc = 0; sc < 5; sc++) {
          var scx = (sc * (w / 4) - (this.scrollFar * 0.4) % (w / 4));
          ctx.beginPath();
          ctx.arc(scx, 26, 44, 0, Math.PI * 2);
          ctx.arc(scx + 38, 22, 52, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Forest backdrop image parallax if loaded
      if (TW.assets.bgForest) {
        ctx.save();
        ctx.globalAlpha = cyc.id === 'noite' ? 0.18 : 0.28;
        var img = TW.assets.bgForest;
        var scale = groundY / img.height;
        var drawW = img.width * scale;
        var offset = -(this.scrollFar % drawW);
        for (var x = offset; x < w; x += drawW) {
          ctx.drawImage(img, x, 0, drawW, groundY);
        }
        ctx.restore();
      }

      // Distant trees (parallax mid using official tree sprite sheet if loaded)
      var step = 155;
      var midOff = -(this.scrollMid % step);
      var trees = TW.assets.treeFrames;
      if (trees && trees.length) {
        ctx.save();
        ctx.globalAlpha = cyc.id === 'noite' ? 0.55 : 0.88;
        var ti = 0;
        for (var tx = midOff - step; tx < w + step; tx += step) {
          var tf = trees[ti % trees.length];
          var th = 138 + (ti % 3) * 18;
          var tw = th * (tf.width / Math.max(1, tf.height));
          ctx.drawImage(tf, tx, groundY - th + 6, tw, th);
          ti++;
        }
        ctx.restore();
      } else {
        ctx.fillStyle = cyc.id === 'noite' ? 'rgba(4, 12, 24, 0.72)' : 'rgba(8, 28, 16, 0.48)';
        for (var tx2 = midOff - step; tx2 < w + step; tx2 += step) {
          var trunkH = 120 + ((Math.abs(Math.floor(tx2 + this.scrollMid)) % 3) * 28);
          ctx.fillRect(tx2 + 18, groundY - trunkH, 22, trunkH);
          ctx.beginPath();
          ctx.arc(tx2 + 29, groundY - trunkH, 48, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Canopy top foliage
      ctx.fillStyle = 'rgba(12, 42, 22, 0.72)';
      ctx.fillRect(0, 0, w, 24);
      for (var cx = -(this.scrollMid % 90) - 90; cx < w + 90; cx += 90) {
        ctx.beginPath();
        ctx.arc(cx + 45, 22, 34, 0, Math.PI);
        ctx.fill();
      }

      // Cycle atmospheric tint
      ctx.fillStyle = cyc.tint;
      ctx.fillRect(0, 0, w, groundY);

      // Fireflies at night
      if (cyc.id === 'noite') {
        ctx.save();
        for (var ff = 0; ff < 10; ff++) {
          var fx = ((ff * 137 + t * 28) % w);
          var fy = groundY - 24 - ((ff * 47) % 120) + Math.sin(t * 3 + ff) * 10;
          ctx.fillStyle = 'rgba(190, 242, 100,' + (0.4 + 0.5 * Math.sin(t * 5 + ff)) + ')';
          ctx.beginPath();
          ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Ground earth
      ctx.fillStyle = b.ground;
      ctx.fillRect(0, groundY, w, h - groundY);

      // Grass strip
      ctx.fillStyle = b.grass;
      ctx.fillRect(0, groundY, w, 12);

      // Trail texture pebbles & grass tufts
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      var nearOff = -(this.scrollNear % 80);
      for (var gx = nearOff; gx < w + 80; gx += 80) {
        ctx.fillRect(gx, groundY + 22, 26, 4);
        ctx.fillRect(gx + 42, groundY + 38, 16, 3);
        // Grass tuft
        ctx.fillStyle = b.grass;
        ctx.beginPath();
        ctx.moveTo(gx + 10, groundY + 2);
        ctx.lineTo(gx + 14, groundY - 7);
        ctx.lineTo(gx + 18, groundY + 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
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

      // Rain streaks & lightning bolts in rainstorm cycle
      if (cyc.id === 'chuva') {
        ctx.save();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (var d = 0; d < RAINDROPS.length; d++) {
          var dr = RAINDROPS[d];
          var dx = dr.x * w;
          var dy = dr.y * groundY;
          ctx.moveTo(dx, dy);
          ctx.lineTo(dx - 5, dy + dr.len);
        }
        ctx.stroke();

        if (this.lightningFlash > 0) {
          // Bright flash overlay
          ctx.fillStyle = 'rgba(224, 242, 254,' + (this.lightningFlash * 0.42) + ')';
          ctx.fillRect(0, 0, w, groundY);
          // Jagged lightning bolt
          if (this.lightningFlash > 0.45) {
            var lx = this.lightningX * w;
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(lx, 0);
            ctx.lineTo(lx - 18, groundY * 0.25);
            ctx.lineTo(lx + 14, groundY * 0.48);
            ctx.lineTo(lx - 12, groundY * 0.78);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
