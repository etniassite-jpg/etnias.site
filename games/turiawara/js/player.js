(function (TW) {
  'use strict';

  TW.player = {
    x: 90,
    y: 0,
    w: 66,
    h: 82,
    vy: 0,
    grounded: true,
    ducking: false,
    onVine: null,
    vineTimer: 0,
    shootAnimTimer: 0,
    shootCooldown: 0,
    invulnTimer: 0,
    animTime: 0,

    reset: function (groundY) {
      this.x = 90;
      this.w = 66;
      this.h = 82;
      this.y = groundY - this.h;
      this.vy = 0;
      this.grounded = true;
      this.ducking = false;
      this.onVine = null;
      this.vineTimer = 0;
      this.shootAnimTimer = 0;
      this.shootCooldown = 0;
      this.invulnTimer = 0;
      this.animTime = 0;
    },

    jump: function () {
      if (this.onVine) {
        this.onVine = null;
        this.vy = -560;
        this.grounded = false;
        TW.audio.jump();
        return;
      }
      if (this.grounded) {
        this.vy = -680;
        this.grounded = false;
        this.ducking = false;
        TW.audio.jump();
      }
    },

    grabVine: function (vine) {
      this.onVine = vine;
      this.vineTimer = 0.72;
      this.vy = 0;
      this.grounded = false;
    },

    shoot: function () {
      if (this.shootCooldown > 0) return false;
      this.shootCooldown = 0.34;
      this.shootAnimTimer = 0.28;
      TW.arrows.spawn(this.x + this.w - 6, this.y + (this.ducking ? 22 : 28));
      TW.audio.shoot();
      return true;
    },

    hurt: function () {
      if (this.invulnTimer > 0) return false;
      this.invulnTimer = 1.6;
      TW.audio.hit();
      return true;
    },

    getHitbox: function () {
      if (this.ducking) {
        return { x: this.x, y: this.y + 26, w: this.w, h: this.h - 26 };
      }
      return { x: this.x, y: this.y, w: this.w, h: this.h };
    },

    update: function (dt, groundY, input) {
      this.animTime += dt;
      if (this.shootCooldown > 0) this.shootCooldown -= dt;
      if (this.shootAnimTimer > 0) this.shootAnimTimer -= dt;
      if (this.invulnTimer > 0) this.invulnTimer -= dt;

      if (this.onVine) {
        this.vineTimer -= dt;
        var tipX = this.onVine.anchorX + Math.sin(this.onVine.angle) * this.onVine.length;
        var tipY = this.onVine.anchorY + Math.cos(this.onVine.angle) * this.onVine.length;
        this.x = Math.max(60, Math.min(220, tipX - this.w * 0.5));
        this.y = tipY - 12;
        if (this.vineTimer <= 0) {
          this.onVine = null;
          this.vy = -340;
        }
        return;
      }

      // Gently return x to home position
      if (this.x > 90) {
        this.x = Math.max(90, this.x - 140 * dt);
      }

      this.ducking = Boolean(input.duck && this.grounded);

      if (!this.grounded) {
        this.vy += 1680 * dt;
        this.y += this.vy * dt;
        if (this.y + this.h >= groundY) {
          this.y = groundY - this.h;
          this.vy = 0;
          this.grounded = true;
        }
      } else {
        this.y = groundY - this.h;
      }
    },

    draw: function (ctx) {
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0) {
        ctx.save();
        ctx.globalAlpha = 0.4;
      } else {
        ctx.save();
      }

      var hf = TW.assets.heroFrames;
      var sprite = null;
      if (this.onVine && hf.vine.length) {
        sprite = hf.vine[Math.floor(this.animTime * 8) % hf.vine.length];
      } else if (this.shootAnimTimer > 0 && hf.shoot.length) {
        sprite = hf.shoot[Math.min(hf.shoot.length - 1, Math.floor((0.28 - this.shootAnimTimer) * 14))];
      } else if (this.ducking && hf.duck) {
        sprite = hf.duck;
      } else if (hf.run.length) {
        sprite = hf.run[Math.floor(this.animTime * 11) % hf.run.length];
      }

      if (sprite) {
        var drawH = this.ducking ? this.h * 0.72 : this.h;
        var drawY = this.ducking ? this.y + (this.h - drawH) : this.y;
        var aspect = sprite.width / Math.max(1, sprite.height);
        var drawW = drawH * aspect;
        // Ground shadow when running or jumping
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(this.x + drawW * 0.48, drawY + drawH - 2, drawW * 0.36, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.drawImage(sprite, this.x, drawY, drawW, drawH);
      } else {
        ctx.fillStyle = '#d97706';
        ctx.fillRect(this.x, this.y, this.w, this.h);
      }

      ctx.restore();
    }
  };
})(window.Turiawara = window.Turiawara || {});
