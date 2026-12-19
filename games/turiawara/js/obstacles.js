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

    spawnCount: 0,

    reset: function () {
      this.list = [];
      this.waterSegments = [];
      this.vines = [];
      this.coconuts = [];
      this.jaguar = null;
      this.spawnTimer = 1.4;
      this.jaguarCooldown = 10;
      this.spawnCount = 0;
    },

    spawn: function (canvasW, groundY, biomeId, speedScale) {
      this.spawnCount += 1;
      var roll = Math.random();
      var x = canvasW + 80;

      // Guarantee early piranha river with rope (2nd) and monkey on vine throwing coconut (3rd)
      if (this.spawnCount === 2 || biomeId === 'piranhas' || roll < 0.22 || (biomeId === 'rios' && roll < 0.45)) {
        // River with piranhas and overhead rope/vine
        var segW = 240;
        this.waterSegments.push({ x: x, w: segW, y: groundY, hazard: true, hitDone: false });
        this.vines.push({
          anchorX: x + segW * 0.44,
          anchorY: 16,
          length: Math.max(95, groundY - 140),
          angle: 0.35,
          grabbed: false
        });
        for (var p = 0; p < 3; p++) {
          this.list.push({
            type: 'piranha',
            x: x + 36 + p * 74,
            y: groundY - 12,
            baseY: groundY - 12,
            w: 44,
            h: 34,
            phase: p * 1.4,
            cleared: false
          });
        }
        this.spawnTimer = 2.8 / speedScale;
        return;
      }

      if (biomeId === 'rios' || roll < 0.18) {
        // Larger lake with jacare (jump on jacare's back to bounce across; falling in water hurts)
        var lakeW = 290;
        this.waterSegments.push({ x: x, w: lakeW, y: groundY, hazard: true, hitDone: false });
        this.list.push({
          type: 'jacare',
          x: x + 76,
          y: groundY - 30,
          w: 124,
          h: 36,
          cleared: false
        });
        this.spawnTimer = 2.8 / speedScale;
        return;
      }

      if (this.spawnCount === 3 || biomeId === 'macacos' || (roll >= 0.36 && roll < 0.58)) {
        if (this.spawnCount === 3 || Math.random() < 0.65) {
          // Monkey hanging on a branch (galho) throwing a coconut
          this.list.push({
            type: 'monkey_tree',
            x: x,
            y: groundY - 158,
            branchY: groundY - 158,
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
        this.spawnTimer = 2.4 / speedScale;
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
      this.spawnTimer = (2.2 + Math.random() * 0.9) / speedScale;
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

      // Move water segments & check piranha river fall hazard
      for (var w = this.waterSegments.length - 1; w >= 0; w--) {
        var seg = this.waterSegments[w];
        seg.x -= speedPx * dt;
        if (seg.hazard && !seg.hitDone && player.grounded && !player.onVine) {
          var pcx = player.x + player.w * 0.5;
          if (pcx > seg.x + 14 && pcx < seg.x + seg.w - 14) {
            seg.hitDone = true;
            callbacks.onHit();
            player.vy = -440;
            player.grounded = false;
          }
        }
        if (seg.x + seg.w < -80) this.waterSegments.splice(w, 1);
      }

      // Move vines & check vine grab (generous radius for smooth rope jump)
      for (var v = this.vines.length - 1; v >= 0; v--) {
        var vine = this.vines[v];
        vine.anchorX -= speedPx * dt;
        vine.angle = Math.sin(performance.now() * 0.004) * 0.45;
        var tipX = vine.anchorX + Math.sin(vine.angle) * vine.length;
        var tipY = vine.anchorY + Math.cos(vine.angle) * vine.length;
        if (!player.onVine && !player.grounded && Math.abs(player.x + player.w * 0.5 - tipX) < 64 && Math.abs(player.y - tipY) < 78) {
          player.grabVine(vine);
          TW.audio.vine();
        }
        if (vine.anchorX < -120) this.vines.splice(v, 1);
      }

      var playerBox = TW.physics.insetBox(player.getHitbox(), 14, 12);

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

        if (o.knocked) {
          o.y += (o.vy || 0) * dt;
          o.vy = (o.vy || 0) + 650 * dt;
        } else if (TW.physics.intersects(playerBox, TW.physics.insetBox(o, 12, 8))) {
          if (o.type === 'piranha' && player.onVine) {
            o.cleared = true;
            continue;
          }
          var playerBottom = player.y + player.h;
          var landingOnTop = (o.type === 'capivara' || o.type === 'jacare') && player.vy >= -40 && (playerBottom - player.vy * dt <= o.y + 20);
          if (landingOnTop) {
            // Bounce off capybara or jacare's back without taking damage
            player.y = o.y - player.h;
            player.vy = o.type === 'jacare' ? -620 : -590;
            player.grounded = false;
            TW.audio.jump();
            if (!o.cleared) {
              o.cleared = true;
              callbacks.onCleared();
            }
          } else if (o.type === 'monkey_tree') {
            // Knock monkey off the branch without taking damage
            o.knocked = true;
            o.vy = -140;
            o.cleared = true;
            callbacks.onCleared();
          } else if (!o.bouncedFrom) {
            callbacks.onHit();
            o.cleared = true;
          }
        }

        if (!o.cleared && o.x + o.w < player.x) {
          o.cleared = true;
          callbacks.onCleared();
        }

        if ((o.knocked && o.y > groundY + 80) || o.x + o.w < -80) {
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
      // Draw vines / ropes
      for (var v = 0; v < this.vines.length; v++) {
        var vine = this.vines[v];
        var tipX = vine.anchorX + Math.sin(vine.angle) * vine.length;
        var tipY = vine.anchorY + Math.cos(vine.angle) * vine.length;
        ctx.save();
        // Rope shadow
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(vine.anchorX + 3, 0);
        ctx.quadraticCurveTo(vine.anchorX + 14, vine.length * 0.5, tipX + 3, tipY + 2);
        ctx.stroke();

        // Main braided forest rope
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(vine.anchorX, 0);
        ctx.quadraticCurveTo(vine.anchorX + 10, vine.length * 0.5, tipX, tipY);
        ctx.stroke();

        // Vine leaves accent
        ctx.strokeStyle = '#65a30d';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 10]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing grip knot
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(tipX, tipY, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Hint pill above rope
        if (!vine.grabbed && tipX > 120 && tipX < 620) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.beginPath();
          ctx.roundRect(tipX - 42, tipY - 30, 84, 18, 6);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Pule na corda!', tipX, tipY - 17);
        }
        ctx.restore();
      }

      // Draw obstacles
      var nowSec = performance.now() * 0.001;
      for (var i = 0; i < this.list.length; i++) {
        var o = this.list[i];
        var bob = Math.sin(nowSec * 9 + i) * 2.5;
        if (o.type === 'capivara') {
          if (TW.assets.capivara) {
            ctx.drawImage(TW.assets.capivara, o.x, o.y + bob * 0.6, o.w, o.h);
          } else {
            ctx.fillStyle = '#92400e';
            ctx.fillRect(o.x, o.y, o.w, o.h);
          }
        } else if (o.type === 'piranha') {
          var pf = TW.assets.piranhaFrames;
          if (pf && pf.length) {
            var pFrame = pf[Math.floor(nowSec * 9 + i) % pf.length];
            ctx.save();
            ctx.translate(o.x + o.w, o.y);
            ctx.scale(-1, 1);
            ctx.drawImage(pFrame, 0, 0, o.w, o.h);
            ctx.restore();
          } else if (TW.assets.piranha) {
            ctx.drawImage(TW.assets.piranha, o.x, o.y, o.w, o.h);
          } else {
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(o.x, o.y, o.w, o.h);
          }
        } else if (o.type === 'monkey_tree') {
          // Sturdy tree branch (galho) with leaves + monkey holding onto the branch
          var by = o.branchY != null ? o.branchY : o.y;
          ctx.save();
          // Branch bark
          ctx.fillStyle = '#5c3a21';
          ctx.beginPath();
          ctx.roundRect(o.x - 16, by + o.h - 14, 110, 14, 6);
          ctx.fill();
          ctx.fillStyle = '#784c2a';
          ctx.fillRect(o.x - 12, by + o.h - 12, 102, 4);
          // Branch leaves
          ctx.fillStyle = '#2f8f46';
          ctx.beginPath();
          ctx.arc(o.x + 76, by + o.h - 18, 12, 0, Math.PI * 2);
          ctx.arc(o.x + 90, by + o.h - 12, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          var mtFrames = TW.assets.monkeyFrames && TW.assets.monkeyFrames.throw;
          if (mtFrames && mtFrames.length) {
            var mf = mtFrames[Math.floor(nowSec * 7 + i) % mtFrames.length];
            ctx.save();
            ctx.translate(o.x + o.w, o.y + 4);
            ctx.scale(-1, 1);
            ctx.drawImage(mf, 0, 0, o.w, o.h);
            ctx.restore();
          } else if (TW.assets.macaco) {
            ctx.drawImage(TW.assets.macaco, o.x, o.y + 4, o.w, o.h);
          }
          if (!o.threw) {
            ctx.save();
            ctx.fillStyle = '#5c3a21';
            ctx.beginPath();
            ctx.arc(o.x + 10, o.y + 34, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        } else if (o.type === 'monkey_pack') {
          var mrFrames = TW.assets.monkeyFrames && TW.assets.monkeyFrames.run;
          if (mrFrames && mrFrames.length) {
            var mrf1 = mrFrames[Math.floor(nowSec * 10) % mrFrames.length];
            var mrf2 = mrFrames[Math.floor(nowSec * 10 + 2) % mrFrames.length];
            ctx.save();
            ctx.translate(o.x + 48, o.y + bob);
            ctx.scale(-1, 1);
            ctx.drawImage(mrf1, 0, 0, 48, 52);
            ctx.restore();
            ctx.save();
            ctx.translate(o.x + 90, o.y + 4 - bob);
            ctx.scale(-1, 1);
            ctx.drawImage(mrf2, 0, 0, 48, 48);
            ctx.restore();
          } else if (TW.assets.macaco) {
            ctx.drawImage(TW.assets.macaco, o.x, o.y + bob, 48, 52);
            ctx.drawImage(TW.assets.macaco, o.x + 42, o.y + 4 - bob, 48, 48);
          }
        } else if (o.type === 'jacare') {
          var jf = TW.assets.jacareFrames;
          if (jf && jf.length) {
            var jFrame = jf[Math.floor(nowSec * 7 + i) % jf.length];
            ctx.save();
            ctx.translate(o.x + o.w, o.y - 10 + Math.sin(nowSec * 4) * 1.5);
            ctx.scale(-1, 1);
            ctx.drawImage(jFrame, 0, 0, o.w, o.h + 12);
            ctx.restore();
          } else {
            drawJacare(ctx, o.x, o.y + Math.sin(nowSec * 4) * 1.5, o.w, o.h);
          }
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
        var of = TW.assets.oncaFrames;
        if (of && of.length) {
          var oFrame = of[Math.floor(nowSec * 12) % of.length];
          ctx.drawImage(oFrame, j.x, j.y - 6, j.w + 10, j.h + 8);
        } else {
          drawOncaPintada(ctx, j.x, j.y, j.w, j.h, groundY, nowSec);
        }

        // Warning badge
        ctx.save();
        ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
        ctx.beginPath();
        ctx.roundRect(14, groundY - 144, 232, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('🐆 ONÇA! Segure ⚡ ACELERAR!', 24, groundY - 125);
        ctx.restore();
      }
    }
  };

  function drawShadow(ctx, cx, cy, rx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawOncaPintada(ctx, x, y, w, h, groundY, t) {
    var stride = Math.sin(t * 20);
    var bounce = Math.abs(Math.cos(t * 20)) * 5;
    var cy = y - bounce;

    drawShadow(ctx, x + w * 0.52, groundY + 2, w * 0.46);

    ctx.save();
    // Dust particles behind paws
    ctx.fillStyle = 'rgba(217, 179, 130, 0.48)';
    for (var d = 0; d < 4; d++) {
      var dx = x - 6 - d * 11 + ((t * 45) % 10);
      var dy = groundY - 4 - d * 2.5;
      ctx.beginPath();
      ctx.arc(dx, dy, 4.5 - d * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Long spotted tail curving gracefully
    ctx.strokeStyle = '#d98218';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 14, cy + 20);
    ctx.bezierCurveTo(x - 8, cy + 6 + stride * 7, x - 18, cy + 26 + stride * 6, x - 24, cy + 16 + stride * 5);
    ctx.stroke();

    // Far-side legs (darker)
    ctx.fillStyle = '#a35b10';
    ctx.beginPath();
    ctx.roundRect(x + 16 - stride * 9, cy + 34, 11, 26, 5);
    ctx.roundRect(x + 70 + stride * 9, cy + 34, 11, 26, 5);
    ctx.fill();

    // Sleek muscular torso with cream underbelly
    var bodyGrad = ctx.createLinearGradient(x, cy + 10, x, cy + 46);
    bodyGrad.addColorStop(0, '#f5a623');
    bodyGrad.addColorStop(0.68, '#d97e16');
    bodyGrad.addColorStop(1, '#fef0d1');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(x + 14, cy + 24);
    ctx.bezierCurveTo(x + 26, cy + 8, x + 64, cy + 8, x + 84, cy + 18);
    ctx.bezierCurveTo(x + 88, cy + 34, x + 68, cy + 44, x + 46, cy + 42);
    ctx.bezierCurveTo(x + 24, cy + 42, x + 12, cy + 34, x + 14, cy + 24);
    ctx.fill();

    // Near-side legs with paws
    ctx.fillStyle = '#eb9820';
    ctx.beginPath();
    ctx.roundRect(x + 25 + stride * 10, cy + 36, 12, 26, 5);
    ctx.roundRect(x + 75 - stride * 10, cy + 35, 12, 27, 5);
    ctx.fill();
    ctx.fillStyle = '#fef0d1';
    ctx.beginPath();
    ctx.ellipse(x + 32 + stride * 10, cy + 61, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 82 - stride * 10, cy + 61, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Detailed Head, Ears, Snout, Fangs & Fierce Eyes
    ctx.fillStyle = '#f5a623';
    ctx.beginPath();
    ctx.ellipse(x + 90, cy + 19, 17, 13, 0.08, 0, Math.PI * 2);
    ctx.fill();
    // Rounded ears with dark tips
    ctx.fillStyle = '#d97e16';
    ctx.beginPath();
    ctx.arc(x + 79, cy + 7, 5.5, 0, Math.PI * 2);
    ctx.arc(x + 94, cy + 6, 5, 0, Math.PI * 2);
    ctx.fill();
    // Muzzle
    ctx.fillStyle = '#fef0d1';
    ctx.beginPath();
    ctx.ellipse(x + 102, cy + 22, 8.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Open mouth & fang
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(x + 101, cy + 26, 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x + 103, cy + 23);
    ctx.lineTo(x + 105, cy + 27);
    ctx.lineTo(x + 107, cy + 23);
    ctx.fill();
    // Nose
    ctx.fillStyle = '#1f140e';
    ctx.beginPath();
    ctx.arc(x + 108, cy + 19, 3, 0, Math.PI * 2);
    ctx.fill();
    // Fierce glowing amber eye
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(x + 95, cy + 15, 3.6, 2.4, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.fillRect(x + 95, cy + 13.5, 1.5, 3.2);

    // Rich jaguar rosettes
    var spots = [
      [x + 24, cy + 22, 4.4], [x + 38, cy + 18, 4.6], [x + 52, cy + 20, 4.8], [x + 66, cy + 18, 4.4],
      [x + 31, cy + 31, 4.2], [x + 46, cy + 31, 4.5], [x + 60, cy + 29, 4.2], [x + 74, cy + 28, 3.8]
    ];
    for (var s = 0; s < spots.length; s++) {
      ctx.strokeStyle = '#3b1f09';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(spots[s][0], spots[s][1], spots[s][2], 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#854414';
      ctx.beginPath();
      ctx.arc(spots[s][0], spots[s][1], 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawJacare(ctx, x, y, w, h) {
    ctx.save();
    var waterLine = y + h * 0.58;

    // Submerged legs & lower body
    ctx.fillStyle = '#0b3012';
    // Back & front submerged legs
    ctx.beginPath();
    ctx.moveTo(x + w * 0.72, waterLine);
    ctx.lineTo(x + w * 0.84, y + h + 6);
    ctx.lineTo(x + w * 0.74, y + h + 6);
    ctx.lineTo(x + w * 0.64, waterLine);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + w * 0.36, waterLine);
    ctx.lineTo(x + w * 0.44, y + h + 6);
    ctx.lineTo(x + w * 0.34, y + h + 6);
    ctx.lineTo(x + w * 0.28, waterLine);
    ctx.closePath();
    ctx.fill();

    // Main angular alligator silhouette facing left
    ctx.fillStyle = '#0f3f17';
    ctx.beginPath();
    // Tail tip on right -> dorsal ridges -> head -> snout on left -> lower jaw
    ctx.moveTo(x + w + 8, waterLine + 2);
    ctx.lineTo(x + w * 0.86, y + h * 0.38);
    // Dorsal spikes
    for (var s = 0; s < 5; s++) {
      var sx = x + w * (0.82 - s * 0.1);
      ctx.lineTo(sx - 5, y + h * 0.14);
      ctx.lineTo(sx - 11, y + h * 0.36);
    }
    // Brow ridge & snout facing left
    ctx.lineTo(x + w * 0.32, y + h * 0.06);
    ctx.lineTo(x + w * 0.22, y + h * 0.24);
    ctx.lineTo(x - 4, y + h * 0.32);
    ctx.lineTo(x - 2, waterLine - 2);
    // Mouth opening
    ctx.lineTo(x + w * 0.3, waterLine - 1);
    ctx.lineTo(x + w * 0.3, waterLine + 6);
    ctx.lineTo(x, waterLine + 5);
    ctx.lineTo(x + 2, waterLine + 11);
    ctx.lineTo(x + w * 0.92, waterLine + 11);
    ctx.closePath();
    ctx.fill();

    // Black dorsal triangles
    ctx.fillStyle = '#050b06';
    for (var t = 0; t < 4; t++) {
      var tx = x + w * (0.76 - t * 0.1);
      ctx.beginPath();
      ctx.moveTo(tx - 1, y + h * 0.36);
      ctx.lineTo(tx - 5, y + h * 0.2);
      ctx.lineTo(tx - 9, y + h * 0.36);
      ctx.closePath();
      ctx.fill();
    }

    // Sharp white teeth
    ctx.fillStyle = '#f8fafc';
    for (var kx = x + 3; kx < x + w * 0.28; kx += 7) {
      ctx.beginPath();
      ctx.moveTo(kx, waterLine - 2);
      ctx.lineTo(kx + 3, waterLine + 4);
      ctx.lineTo(kx + 6, waterLine - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Fierce white angled eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.24, y + h * 0.2);
    ctx.lineTo(x + w * 0.32, y + h * 0.18);
    ctx.lineTo(x + w * 0.29, y + h * 0.31);
    ctx.closePath();
    ctx.fill();

    // Crisp white water-line ripple
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 10, waterLine + 1);
    ctx.lineTo(x + w + 12, waterLine + 1);
    ctx.stroke();

    ctx.restore();
  }
})(window.Turiawara = window.Turiawara || {});
