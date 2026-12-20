(function (TW) {
  'use strict';

  TW.controls = {
    state: {
      duck: false,
      fast: false,
      slow: false
    },
    touchMode: 'auto',

    init: function (handlers) {
      var self = this;

      window.addEventListener('keydown', function (e) {
        if (e.code === 'Space' || e.code === 'ArrowUp') {
          e.preventDefault();
          handlers.onJump();
        } else if (e.code === 'ArrowDown') {
          e.preventDefault();
          self.state.duck = true;
        } else if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
          self.state.fast = true;
        } else if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
          self.state.slow = true;
        } else if (e.code === 'KeyX') {
          e.preventDefault();
          handlers.onShoot();
        } else if (e.code === 'KeyP' || e.code === 'Escape') {
          handlers.onPause();
        }
      });

      window.addEventListener('keyup', function (e) {
        if (e.code === 'ArrowDown') self.state.duck = false;
        if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') self.state.fast = false;
        if (e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight') self.state.slow = false;
      });

      function bindHold(id, prop) {
        var el = document.getElementById(id);
        if (!el) return;
        var setOn = function (ev) {
          ev.preventDefault();
          self.state[prop] = true;
          el.classList.add('active');
        };
        var setOff = function (ev) {
          ev.preventDefault();
          self.state[prop] = false;
          el.classList.remove('active');
        };
        el.addEventListener('pointerdown', setOn);
        el.addEventListener('pointerup', setOff);
        el.addEventListener('pointercancel', setOff);
        el.addEventListener('pointerleave', setOff);
      }

      function bindTap(id, fn) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('pointerdown', function (ev) {
          ev.preventDefault();
          el.classList.add('active');
          fn();
        });
        var clear = function () { el.classList.remove('active'); };
        el.addEventListener('pointerup', clear);
        el.addEventListener('pointercancel', clear);
      }

      bindHold('touch-duck', 'duck');
      bindHold('touch-fast', 'fast');
      bindHold('touch-slow', 'slow');
      bindTap('touch-jump', handlers.onJump);
      bindTap('touch-shoot', handlers.onShoot);
    },

    updateTouchVisibility: function (mode) {
      this.touchMode = mode || 'auto';
      var el = document.getElementById('touch-controls');
      if (!el) return;
      if (this.touchMode === 'always') {
        el.hidden = false;
      } else if (this.touchMode === 'off') {
        el.hidden = true;
      } else {
        var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.innerWidth <= 1024;
        el.hidden = !isTouch;
      }
    }
  };
})(window.Turiawara = window.Turiawara || {});
