(function (TW) {
  'use strict';

  TW.obstacles = {
    list: [],
    waterSegments: [],
    vines: [],
    coconuts: [],
    jaguar: null,
    spawnTimer: 1.4,
    jaguarCooldown: 14,

    reset: function () {
      this.list = [];
      this.waterSegments = [];
      this.vines = [];
      this.coconuts = [];
      this.jaguar = null;
      this.spawnTimer = 1.4;
      this.jaguarCooldown = 14;
    },

    spawn: function (canvasW, groundY, biomeId, speedScale) {
      var roll = Math.random();
      var x = canvasW + 80;

      if (biomeId === 'piranhas' || (biomeId === 'rios' && roll < 0.45)) {
        // River with piranhas and overhead vine
        var segW = 220;
        this.waterSegments.push({ x: x, w: segW, y: groundY });
        this.vines.push({
          anchorX: x + segW * 0.42,
          anchorY: 18,
          length: Math.max(95, groundY - 145),
          angle: 0.35,
          grabbed: false
        });
        for (var p = 0; p < 2; p++) {
          this.list.push({
            type: 'piranha',
            x: x + 48 + p * 86,
            y: groundY - 12,
            baseY: groundY - 12,
            w: 44,
            h: 34,
            phase: p * 1.6,
            cleared: false
          });
        }
        this.spawnTimer = 2.1 / speedScale;
        return;
      }

      if (biomeId === 'rios' || roll < 0.18) {
        // Jacare in lake
        var lakeW = 190;
        this.waterSegments.push({ x: x, w: lakeW, y: groundY });
        this.list.push({
          type: 'jacare',
          x: x + 36,
          y: groundY - 28,
          w: 112,
          h: 34,
          cleared: false
        });
        this.spawnTimer = 1.9 / speedScale;
        return;
      }

      if (biomeId === 'macacos' || (roll >= 0.18 && roll < 0.38)) {
        if (Math.random() < 0.5) {
          // Monkey in tree throwing coconut
          this.list.push({
            type: 'monkey_tree',
            x: x,
            y: groundY - 155,
            w: 58,
            h: 58,
            threw: false,
            cleared: false
          });
        } else {
          // Band of monkeys on ground
          this.list.push({
            type: 'monkey_pack',
            x: x,
            y: groundY - 52,
            w: 92,
            h: 52,
            cleared: false
          });
        }
        this.spawnTimer = 1.7 / speedScale;
        return;
      }

      // Capivara on trail
      this.list.push({
        type: 'capivara',
        x: x,
        y: groundY - 48,
        w: 72,
        h: 48,
        cleared: false
      });
      this.spawnTimer = (1.5 + Math.random() * 0.7) / speedScale;
    },

    triggerJaguarChase: function (groundY) {
      if (this.jaguar) return;
      this.jaguar = {
        x: -110,
        y: groundY - 62,
        w: 108,
        h: 62,
        timer: 5.5,
        escaped: false
      };
      TW.audio.roar();
    },

    update: function (dt, speedPx, canvasW, groundY, player, biomeId, speedMode, callbacks) {
      var speedScale = Math.max(0.75, speedPx / 320);

      // Periodic Jaguar chase
      this.jaguarCooldown -= dt;
      if ((biomeId === 'onca' || this.jaguarCooldown <= 0) && !this.jaguar && this.jaguarCooldown <= 2) {
        this.triggerJaguarChase(groundY);
        this.jaguarCooldown = 18 + Math.random() * 10;
      }

      if (this.jaguar) {
        var j = this.jaguar;
        j.timer -= dt;
        // Jaguar closes in unless player accelerates
        if (speedMode === 'fast') {
          j.x -= 95 * dt;
        } else if (speedMode === 'slow') {
          j.x += 125 * dt;
        } else {
          j.x += 52 * dt;
        }
        j.y = groundY - j.h;

        var pBox = player.getHitbox();
        if (TW.physics.intersects(TW.physics.insetBox(pBox, 8, 8), TW.physics.insetBox(j, 14, 10))) {
          callbacks.onHit();
          j.x = -120;
          j.timer = 0;
        }
        if (j.timer <= 0 || j.x < -150) {
          if (j.x < player.x - 40 && !j.escaped) {
            callbacks.onCleared();
          }
          this.jaguar = null;
        }
      }

      // Spawn obstacles
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawn(canvasW, groundY, biomeId, speedScale);
      }

      // Move water segments
      for (var w = this.waterSegments.length - 1; w >= 0; w--) {
        var seg = this.waterSegments[w];
        seg.x -= speedPx * dt;
        if (seg.x + seg.w < -80) this.waterSegments.splice(w, 1);
      }

      // Move vines & check vine grab
      for (var v = this.vines.length - 1; v >= 0; v--) {
        var vine = this.vines[v];
        vine.anchorX -= speedPx * dt;
        vine.angle = Math.sin(performance.now() * 0.004) * 0.45;
        var tipX = vine.anchorX + Math.sin(vine.angle) * vine.length;
        var tipY = vine.anchorY + Math.cos(vine.angle) * vine.length;
        if (!player.onVine && !player.grounded && Math.abs(player.x + player.w * 0.5 - tipX) < 44 && Math.abs(player.y - tipY) < 52) {
          player.grabVine(vine);
          TW.audio.vine();
        }
        if (vine.anchorX < -120) this.vines.splice(v, 1);
      }

      var playerBox = TW.physics.insetBox(player.getHitbox(), 10, 8);

      // Update obstacles
      for (var i = this.list.length - 1; i >= 0; i--) {
        var o = this.list[i];
        o.x -= speedPx * dt;

        if (o.type === 'piranha') {
          o.phase += dt * 4.5;
          o.y = o.baseY - Math.max(0, Math.sin(o.phase)) * 68;
        } else if (o.type === 'monkey_tree' && !o.threw && o.x < canvasW * 0.72) {
          o.threw = true;
          this.coconuts.push({
            x: o.x + 12,
            y: o.y + 38,
            w: 22,
            h: 22,
            vx: -(speedPx * 0.35 + 140),
            vy: 150
          });
        }

        if (TW.physics.intersects(playerBox, TW.physics.insetBox(o, 8, 6))) {
          callbacks.onHit();
          o.cleared = true;
        }

        if (!o.cleared && o.x + o.w < player.x) {
          o.cleared = true;
          callbacks.onCleared();
        }

        if (o.x + o.w < -80) {
          this.list.splice(i, 1);
        }
      }

      // Update coconuts
      for (var c = this.coconuts.length - 1; c >= 0; c--) {
        var nut = this.coconuts[c];
        nut.x += nut.vx * dt;
        nut.y += nut.vy * dt;
        nut.vy += 420 * dt;
        if (nut.y + nut.h >= groundY) {
          nut.y = groundY - nut.h;
          nut.vy = -180;
        }
        if (TW.physics.intersects(playerBox, nut)) {
          callbacks.onHit();
          this.coconuts.splice(c, 1);
          continue;
        }
        if (nut.x < -50) this.coconuts.splice(c, 1);
      }
    },

    draw: function (ctx, groundY) {
      // Draw vines
      for (var v = 0; v < this.vines.length; v++) {
        var vine = this.vines[v];
        var tipX = vine.anchorX + Math.sin(vine.angle) * vine.length;
        var tipY = vine.anchorY + Math.cos(vine.angle) * vine.length;
        ctx.save();
        ctx.strokeStyle = '#65a30d';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(vine.anchorX, 0);
        ctx.quadraticCurveTo(vine.anchorX + 10, vine.length * 0.5, tipX, tipY);
        ctx.stroke();
        ctx.fillStyle = '#bef264';
        ctx.beginPath();
        ctx.arc(tipX, tipY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw obstacles
      for (var i = 0; i < this.list.length; i++) {
        var o = this.list[i];
        if (o.type === 'capivara') {
          if (TW.assets.capivara) {
            ctx.drawImage(TW.assets.capivara, o.x, o.y, o.w, o.h);
          } else {
            ctx.fillStyle = '#92400e';
            ctx.fillRect(o.x, o.y, o.w, o.h);
          }
        } else if (o.type === 'piranha') {
          if (TW.assets.piranha) {
            ctx.drawImage(TW.assets.piranha, o.x, o.y, o.w, o.h);
          } else {
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(o.x, o.y, o.w, o.h);
          }
        } else if (o.type === 'monkey_tree') {
          // Branch
          ctx.fillStyle = '#5c3a21';
          ctx.fillRect(o.x - 10, o.y + o.h - 8, 86, 12);
          if (TW.assets.macaco) {
            ctx.drawImage(TW.assets.macaco, o.x, o.y, o.w, o.h);
          }
        } else if (o.type === 'monkey_pack') {
          if (TW.assets.macaco) {
            ctx.drawImage(TW.assets.macaco, o.x, o.y, 48, 52);
            ctx.drawImage(TW.assets.macaco, o.x + 42, o.y + 4, 48, 48);
          }
        } else if (o.type === 'jacare') {
          drawJacare(ctx, o.x, o.y, o.w, o.h);
        }
      }

      // Draw coconuts
      for (var c = 0; c < this.coconuts.length; c++) {
        var nut = this.coconuts[c];
        ctx.save();
        ctx.fillStyle = '#5c3a21';
        ctx.beginPath();
        ctx.arc(nut.x + nut.w / 2, nut.y + nut.h / 2, nut.w / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Draw jaguar if active
      if (this.jaguar) {
        var j = this.jaguar;
        ctx.save();
        if (TW.assets.onca) {
          // Flip horizontally to face right while chasing
          ctx.translate(j.x + j.w, j.y);
          ctx.scale(-1, 1);
          ctx.drawImage(TW.assets.onca, 0, 0, j.w, j.h);
        } else {
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(j.x, j.y, j.w, j.h);
        }
        ctx.restore();

        // Warning badge
        ctx.save();
        ctx.fillStyle = 'rgba(220, 38, 38, 0.9)';
        ctx.fillRect(14, groundY - 140, 210, 28);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('🐆 ONÇA! Segure ACELERAR!', 24, groundY - 121);
        ctx.restore();
      }
    }
  };

  function drawJacare(ctx, x, y, w, h) {
    ctx.save();
    // Body
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.roundRect(x + 18, y + 10, w - 22, h - 12, 10);
    ctx.fill();
    // Scales
    ctx.fillStyle = '#166534';
    for (var sx = x + 28; sx < x + w - 16; sx += 14) {
      ctx.beginPath();
      ctx.moveTo(sx, y + 10);
      ctx.lineTo(sx + 6, y + 3);
      ctx.lineTo(sx + 12, y + 10);
      ctx.fill();
    }
    // Snout & teeth facing left
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(x, y + 14, 28, 12);
    ctx.fillStyle = '#fff';
    for (var tx = x + 3; tx < x + 24; tx += 6) {
      ctx.fillRect(tx, y + 23, 3, 4);
    }
    // Eye
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(x + 26, y + 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 25, y + 10, 2, 4);
    ctx.restore();
  }
})(window.Turiawara = window.Turiawara || {});
