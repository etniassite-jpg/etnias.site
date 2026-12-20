(function (TW) {
  'use strict';

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function chromaKeyWhite(img, threshold) {
    if (!img) return null;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    var data = g.getImageData(0, 0, c.width, c.height);
    var d = data.data;
    var t = threshold || 212;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], gr = d[i + 1], b = d[i + 2];
      var minC = Math.min(r, gr, b);
      var maxC = Math.max(r, gr, b);
      if ((r >= t && gr >= t && b >= t) || (minC >= 200 && (maxC - minC) <= 28)) {
        d[i + 3] = 0;
      }
    }
    g.putImageData(data, 0, 0);
    return trimCanvas(c);
  }

  function chromaKeyCorner(img, tolerance) {
    if (!img) return null;
    var c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    var data = g.getImageData(0, 0, c.width, c.height);
    var d = data.data;
    var br = d[0], bg = d[1], bb = d[2];
    var tol = tolerance || 42;
    for (var i = 0; i < d.length; i += 4) {
      var dr = Math.abs(d[i] - br);
      var dg = Math.abs(d[i + 1] - bg);
      var db = Math.abs(d[i + 2] - bb);
      if (dr <= tol && dg <= tol && db <= tol) {
        d[i + 3] = 0;
      }
    }
    g.putImageData(data, 0, 0);
    return c;
  }

  function trimCanvas(src) {
    var g = src.getContext('2d');
    var w = src.width, h = src.height;
    var data = g.getImageData(0, 0, w, h).data;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return src;
    var out = document.createElement('canvas');
    out.width = maxX - minX + 1;
    out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(src, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function sliceGridCell(sheet, col, row, cols, rows, padTopPct) {
    var cw = Math.floor(sheet.width / cols);
    var ch = Math.floor(sheet.height / rows);
    var padTop = Math.floor(ch * (padTopPct !== undefined ? padTopPct : 0.05));
    var c = document.createElement('canvas');
    c.width = cw;
    c.height = ch - padTop;
    c.getContext('2d').drawImage(sheet, col * cw, row * ch + padTop, cw, c.height, 0, 0, cw, c.height);
    return trimCanvas(c);
  }

  TW.assets = {
    ready: false,
    bgForest: null,
    piranha: null,
    onca: null,
    capivara: null,
    macaco: null,
    heroFrames: {
      run: [],
      shoot: [],
      duck: null,
      vine: [],
      hit: []
    },
    hunterFrames: {
      walk: [],
      aim: []
    },
    monkeyFrames: {
      throw: [],
      run: []
    },
    jacareFrames: [],
    piranhaFrames: [],
    treeFrames: [],
    oncaFrames: [],
    loadAll: function () {
      var self = this;
      return Promise.all([
        loadImage('./assets/backgrounds/forest-bg.jpg'),
        loadImage('./assets/animals/piranha.png'),
        loadImage('./assets/animals/onca.jpg'),
        loadImage('./assets/animals/capivara.png'),
        loadImage('./assets/animals/macaco.jpg'),
        loadImage('./assets/characters/hero-sheet.jpg'),
        loadImage('./assets/hunters/hunter-sheet.jpg'),
        loadImage('./assets/animals/monkey-sheet.jpg'),
        loadImage('./assets/animals/jacare-sheet.jpg'),
        loadImage('./assets/animals/piranha-sheet.jpg'),
        loadImage('./assets/backgrounds/trees-sheet.jpg'),
        loadImage('./assets/animals/onca-sheet.jpg')
      ]).then(function (imgs) {
        self.bgForest = imgs[0];
        self.piranha = chromaKeyWhite(imgs[1], 235);
        self.onca = chromaKeyWhite(imgs[2], 232);
        self.capivara = chromaKeyWhite(imgs[3], 235);
        self.macaco = chromaKeyWhite(imgs[4], 230);

        if (imgs[5]) {
          var sheet = chromaKeyCorner(imgs[5], 44);
          var cols = 7;
          var rows = 5;
          var c;
          for (c = 0; c < 6; c++) {
            self.heroFrames.run.push(sliceGridCell(sheet, c, 1, cols, rows, 0.05));
          }
          for (c = 0; c < 4; c++) {
            self.heroFrames.shoot.push(sliceGridCell(sheet, c, 2, cols, rows, 0.16));
          }
          self.heroFrames.duck = sliceGridCell(sheet, 5, 2, cols, rows);
          for (c = 0; c < 4; c++) {
            self.heroFrames.vine.push(sliceGridCell(sheet, c, 3, cols, rows));
          }
          for (c = 0; c < 4; c++) {
            self.heroFrames.hit.push(sliceGridCell(sheet, c, 4, cols, rows));
          }
        }
        if (imgs[6]) {
          var hSheet = chromaKeyWhite(imgs[6], 205);
          if (hSheet) {
            for (var hc = 0; hc < 8; hc++) {
              self.hunterFrames.walk.push(sliceGridCell(hSheet, hc, 0, 8, 6, 0.02));
              self.hunterFrames.aim.push(sliceGridCell(hSheet, hc, 1, 8, 6, 0.02));
            }
          }
        }
        if (imgs[7]) {
          var mSheet = chromaKeyWhite(imgs[7], 220);
          if (mSheet) {
            for (var mc = 1; mc <= 6; mc++) self.monkeyFrames.throw.push(sliceGridCell(mSheet, mc, 1, 8, 6, 0.08));
            for (var mr = 0; mr <= 5; mr++) self.monkeyFrames.run.push(sliceGridCell(mSheet, mr, 2, 8, 6, 0.08));
          }
        }
        if (imgs[8]) {
          var jSheet = chromaKeyWhite(imgs[8], 220);
          if (jSheet) {
            for (var jc = 0; jc < 6; jc++) self.jacareFrames.push(sliceGridCell(jSheet, jc, 1, 8, 6, 0.08));
          }
        }
        if (imgs[9]) {
          var pSheet = chromaKeyWhite(imgs[9], 220);
          if (pSheet) {
            for (var pc = 0; pc < 6; pc++) self.piranhaFrames.push(sliceGridCell(pSheet, pc, 2, 8, 6, 0.08));
          }
        }
        if (imgs[10]) {
          var tSheet = chromaKeyWhite(imgs[10], 220);
          if (tSheet) {
            for (var tc = 0; tc < 6; tc++) self.treeFrames.push(sliceGridCell(tSheet, tc, 1, 8, 6, 0.05));
          }
        }
        if (imgs[11]) {
          var oSheet = chromaKeyWhite(imgs[11], 205);
          if (oSheet) {
            for (var oc = 0; oc < 7; oc++) self.oncaFrames.push(sliceGridCell(oSheet, oc, 2, 8, 6, 0.03));
          }
        }
        self.ready = true;
      });
    }
  };
})(window.Turiawara = window.Turiawara || {});
