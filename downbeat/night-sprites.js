/*! night-sprites.js — "Downbeat" pixel kit. Original handcrafted art, procedurally drawn from an indexed palette. No dependencies. Canvas 2D. */
/* oxlint-disable curly, eqeqeq, no-constant-condition, no-empty, no-unused-vars, no-var, object-shorthand, prefer-arrow-callback, unicorn/consistent-function-scoping, unicorn/numeric-separators-style, unicorn/prefer-number-properties, unicorn/prefer-string-slice -- Standalone procedural art kit. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NightSprites = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* ---------- palette: one night ramp, five material ramps ---------- */
  var PAL_LIST = [
    ["ink", "#120d1f"],
    ["n0", "#1a1330"],
    ["n1", "#2a1f4a"],
    ["n2", "#3d2f6b"],
    ["n3", "#5a4a8f"],
    ["n4", "#8776b8"],
    ["bone0", "#f7efd8"],
    ["bone1", "#dccba5"],
    ["bone2", "#a8977a"],
    ["gold0", "#ffe680"],
    ["gold1", "#f5b835"],
    ["gold2", "#c47a22"],
    ["gold3", "#7a4416"],
    ["red0", "#ff8561"],
    ["red1", "#d9414d"],
    ["red2", "#8f2247"],
    ["red3", "#4e1236"],
    ["teal0", "#9ff5da"],
    ["teal1", "#3cc7b2"],
    ["teal2", "#1f8390"],
    ["teal3", "#174a63"],
    ["leaf0", "#c1ec6e"],
    ["leaf1", "#6fc24c"],
    ["leaf2", "#2f8046"],
    ["leaf3", "#1b4a3c"],
    ["steel0", "#eef3fb"],
    ["steel1", "#b2bfd8"],
    ["steel2", "#6f80a8"],
    ["steel3", "#414a74"],
    ["skin0", "#ffd7ae"],
    ["skin1", "#e89f78"],
    ["skin2", "#a65e5c"],
    ["mag0", "#ffa6e4"],
    ["mag1", "#d658c4"],
    ["mag2", "#80308f"],
    ["mag3", "#47195f"],
    ["brn0", "#c98e58"],
    ["brn1", "#8c5538"],
    ["brn2", "#4d2b2e"],
    ["white", "#ffffff"],
  ];
  var PAL = {},
    C = {},
    RGB = [[0, 0, 0]];
  PAL_LIST.forEach(function (p, i) {
    PAL[p[0]] = p[1];
    C[p[0]] = i + 1;
    RGB.push([
      parseInt(p[1].substr(1, 2), 16),
      parseInt(p[1].substr(3, 2), 16),
      parseInt(p[1].substr(5, 2), 16),
    ]);
  });

  /* ---------- indexed pixel buffer with hero-space origin ---------- */
  function Buf(w, h, ox, oy) {
    this.w = w;
    this.h = h;
    this.ox = ox || 0;
    this.oy = oy || 0;
    this.d = new Uint8Array(w * h);
  }
  var P = Buf.prototype;
  P.px = function (x, y, c) {
    x = Math.round(x) + this.ox;
    y = Math.round(y) + this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = c;
  };
  P.get = function (x, y) {
    x = Math.round(x) + this.ox;
    y = Math.round(y) + this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.d[y * this.w + x];
  };
  P.rect = function (x, y, w, h, c) {
    x = Math.round(x);
    y = Math.round(y);
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.px(x + i, y + j, c);
  };
  /* fillrect with soft bevel: light top/left, dark bottom/right */
  P.box = function (x, y, w, h, ramp) {
    this.rect(x, y, w, h, ramp[1]);
    this.rect(x, y, w, 1, ramp[0]);
    this.rect(x, y, 1, h, ramp[0]);
    this.rect(x, y + h - 1, w, 1, ramp[2]);
    this.rect(x + w - 1, y, 1, h, ramp[2]);
  };
  P.ell = function (cx, cy, rx, ry, c) {
    var x0 = Math.floor(cx - rx),
      x1 = Math.ceil(cx + rx),
      y0 = Math.floor(cy - ry),
      y1 = Math.ceil(cy + ry);
    for (var y = y0; y < y1; y++)
      for (var x = x0; x < x1; x++) {
        var dx = (x + 0.5 - cx) / rx,
          dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.px(x, y, c);
      }
  };
  var BAY = [
    [0, 2],
    [3, 1],
  ];
  /* shaded ellipse. ramp = [hi, mid, lo, dark]; light from upper-left; dither on the band edge */
  P.ellS = function (cx, cy, rx, ry, ramp, lx, ly) {
    lx = lx == null ? -0.55 : lx;
    ly = ly == null ? -0.75 : ly;
    var x0 = Math.floor(cx - rx),
      x1 = Math.ceil(cx + rx),
      y0 = Math.floor(cy - ry),
      y1 = Math.ceil(cy + ry);
    for (var y = y0; y < y1; y++)
      for (var x = x0; x < x1; x++) {
        var dx = (x + 0.5 - cx) / rx,
          dy = (y + 0.5 - cy) / ry,
          r2 = dx * dx + dy * dy;
        if (r2 > 1) continue;
        var bay = (BAY[y & 1][x & 1] / 4) * 0.22;
        var lum = (dx * lx + dy * ly) * 0.9 - r2 * 0.28 + bay;
        var c =
          lum > 0.28 ? ramp[0] : lum > -0.12 ? ramp[1] : lum > -0.5 ? ramp[2] : ramp[3] || ramp[2];
        this.px(x, y, c);
      }
  };
  P.poly = function (pts, c) {
    var minY = 1e9,
      maxY = -1e9,
      i;
    for (i = 0; i < pts.length; i++) {
      minY = Math.min(minY, pts[i][1]);
      maxY = Math.max(maxY, pts[i][1]);
    }
    for (var y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      var yy = y + 0.5,
        xs = [];
      for (i = 0; i < pts.length; i++) {
        var a = pts[i],
          b = pts[(i + 1) % pts.length];
        if ((a[1] <= yy && b[1] > yy) || (b[1] <= yy && a[1] > yy))
          xs.push(a[0] + ((yy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort(function (p, q) {
        return p - q;
      });
      for (i = 0; i + 1 < xs.length; i += 2) {
        for (var x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) this.px(x, y, c);
      }
    }
  };
  P.line = function (x0, y0, x1, y1, c, t) {
    t = t || 1;
    var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
    var h = t / 2;
    for (var i = 0; i <= n; i++) {
      var x = x0 + ((x1 - x0) * i) / n,
        y = y0 + ((y1 - y0) * i) / n;
      if (t <= 1) this.px(x, y, c);
      else {
        var sx = Math.round(x - h),
          sy = Math.round(y - h);
        for (var j = 0; j < t; j++)
          for (var k = 0; k < t; k++) {
            if (t >= 4 && (j === 0 || j === t - 1) && (k === 0 || k === t - 1)) continue;
            this.px(sx + k, sy + j, c);
          }
      }
    }
  };
  /* shaded limb: dark body, mid inset, light edge toward upper-left */
  P.limb = function (x0, y0, x1, y1, t, ramp) {
    this.line(x0, y0, x1, y1, ramp[2], t);
    if (t >= 3) {
      this.line(x0 - 0.5, y0 - 0.5, x1 - 0.5, y1 - 0.5, ramp[1], t - 1);
      if (t >= 4) this.line(x0 - 1, y0 - 1, x1 - 1, y1 - 1, ramp[0], 1);
    } else this.line(x0, y0, x1, y1, ramp[1], t - 1 > 0 ? t - 1 : 1);
  };
  P.rr = function (cx, cy, w, h, deg, c) {
    /* rotated rect centered, long axis = w along angle */
    var a = (deg * Math.PI) / 180,
      ca = Math.cos(a),
      sa = Math.sin(a),
      hw = w / 2,
      hh = h / 2;
    var pts = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ].map(function (p) {
      return [cx + p[0] * ca - p[1] * sa, cy + p[0] * sa + p[1] * ca];
    });
    this.poly(pts, c);
  };
  P.outline = function (c, diag) {
    var w = this.w,
      h = this.h,
      d = this.d,
      o = new Uint8Array(d);
    for (var y = 0; y < h; y++)
      for (var x = 0; x < w; x++) {
        if (d[y * w + x]) continue;
        var n =
          (x > 0 && d[y * w + x - 1]) ||
          (x < w - 1 && d[y * w + x + 1]) ||
          (y > 0 && d[(y - 1) * w + x]) ||
          (y < h - 1 && d[(y + 1) * w + x]);
        if (!n && diag)
          n =
            (x > 0 && y > 0 && d[(y - 1) * w + x - 1]) ||
            (x < w - 1 && y > 0 && d[(y - 1) * w + x + 1]) ||
            (x > 0 && y < h - 1 && d[(y + 1) * w + x - 1]) ||
            (x < w - 1 && y < h - 1 && d[(y + 1) * w + x + 1]);
        if (n) o[y * w + x] = c;
      }
    this.d = o;
  };
  P.mirror = function () {
    var m = new Buf(this.w, this.h, this.w - this.ox, this.oy);
    for (var y = 0; y < this.h; y++)
      for (var x = 0; x < this.w; x++) m.d[y * this.w + (this.w - 1 - x)] = this.d[y * this.w + x];
    return m;
  };
  P.stamp = function (src, x, y) {
    /* copy src buffer (opaque only) at hero-space x,y of its top-left */
    for (var j = 0; j < src.h; j++)
      for (var i = 0; i < src.w; i++) {
        var v = src.d[j * src.w + i];
        if (v) this.px(x + i, y + j, v);
      }
  };

  /* ---------- canvas plumbing (nearest-neighbour, cached) ---------- */
  var canvasFactory = function (w, h) {
    if (typeof OffscreenCanvas !== "undefined" && typeof document === "undefined")
      return new OffscreenCanvas(w, h);
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };
  function toCanvas(buf, flash, tintMap) {
    var cv = canvasFactory(buf.w, buf.h),
      cx = cv.getContext("2d"),
      img = cx.createImageData(buf.w, buf.h),
      D = img.data;
    var f = flash || 0;
    for (var i = 0; i < buf.d.length; i++) {
      var v = buf.d[i];
      if (!v) continue;
      var c = RGB[v],
        r = c[0],
        g = c[1],
        b = c[2];
      if (f > 0) {
        r += (255 - r) * f;
        g += (255 - g) * f;
        b += (255 - b) * f;
      }
      D[i * 4] = r;
      D[i * 4 + 1] = g;
      D[i * 4 + 2] = b;
      D[i * 4 + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    return cv;
  }
  var CACHE = {};
  function blit(ctx, cv, ax, ay, x, y, scale, flip, alpha) {
    scale = scale || 1;
    var w = cv.width,
      h = cv.height;
    var dx = Math.round(x - (flip ? w - ax : ax) * scale),
      dy = Math.round(y - ay * scale);
    var prevS = ctx.imageSmoothingEnabled,
      prevA = ctx.globalAlpha;
    ctx.imageSmoothingEnabled = false;
    if (alpha != null) ctx.globalAlpha = prevA * alpha;
    if (flip) {
      ctx.save();
      ctx.translate(dx + w * scale, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(cv, 0, 0, w * scale, h * scale);
      ctx.restore();
    } else ctx.drawImage(cv, dx, dy, w * scale, h * scale);
    ctx.globalAlpha = prevA;
    ctx.imageSmoothingEnabled = prevS;
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function mixO(a, b, t) {
    var o = {},
      k;
    for (k in a) o[k] = a[k];
    for (k in b) {
      var av = a[k];
      if (typeof b[k] === "number" && typeof av === "number") o[k] = av + (b[k] - av) * t;
      else if (Array.isArray(b[k]) && Array.isArray(av))
        o[k] = [lerp(av[0], b[k][0], t), lerp(av[1], b[k][1], t)];
      else o[k] = b[k];
    }
    return o;
  }
  function eIn(t) {
    return t * t;
  }
  function eOut(t) {
    return 1 - (1 - t) * (1 - t);
  }
  function eIO(t) {
    return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  }
  function eBack(t) {
    var s = 1.9;
    t = t - 1;
    return t * t * ((s + 1) * t + s) + 1;
  }
  function q(p, n) {
    return Math.round(clamp(p == null ? 0 : p, 0, 1) * n);
  }
  function ik(sx, sy, hx, hy, l1, l2, dir) {
    /* elbow for 2-bone arm/leg; dir = +1/-1 bend side */
    var dx = hx - sx,
      dy = hy - sy,
      d = Math.sqrt(dx * dx + dy * dy),
      m = Math.min(d, l1 + l2 - 0.01);
    var a = (l1 * l1 - l2 * l2 + m * m) / (2 * m),
      hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var ux = dx / (d || 1),
      uy = dy / (d || 1);
    return [sx + ux * a - uy * hh * dir, sy + uy * a + ux * hh * dir, sx + ux * m, sy + uy * m];
  }
  function dither(x, y, t) {
    return BAY[y & 1][x & 1] / 4 < t;
  }
  /* ---------- heroes: keyframed rigs, drawn pixel by pixel ---------- */
  var HERO = { w: 48, h: 48, ax: 24, ay: 46 };
  var HEROES = {}; /* role -> {base, kf:{}, draw(b,P,weapon), tip(P,weapon), top} */

  function bounceCurve(b) {
    /* crouch px: plant ON the beat, spring up, hang, anticipate */
    if (b < 0.18) return lerp(2.4, -1.2, eOut(b / 0.18));
    if (b < 0.6) return lerp(-1.2, -0.3, (b - 0.18) / 0.42);
    return lerp(-0.3, 1.2, eIn((b - 0.6) / 0.4));
  }
  function heroParams(role, pose, action, p, beat) {
    var H = HEROES[role],
      K = H.kf,
      ans = action === "answer";
    var idle = K.idle,
      W = ans ? K.aWind : K.wind,
      X = ans ? K.aHit : K.hit,
      o;
    if (pose === "recoil") pose = "recover";
    if (pose === "idle") {
      o = mixO(idle, {}, 0);
      var bn = bounceCurve(beat);
      o.cy += bn * (H.bounce || 1);
      o.trail = -bn * 0.8;
      o.hdy = (o.hdy || 0) + Math.round(bn * 0.3);
    } else if (pose === "windup") {
      o = mixO(idle, W, eIn(clamp(p, 0, 1)));
      o.cy += lerp(bounceCurve(beat) * 0.5, 0, p);
      o.trail = lerp(0, 1.5, p);
      o.sm = 0;
    } else if (pose === "contact") {
      var over = mixO(W, X, 1.14);
      o = mixO(over, X, eOut(clamp(p * 3, 0, 1)));
      o.sm = p < 0.4 ? 1 - p / 0.4 : 0;
      o.trail = lerp(-2, -0.5, p);
    } else if (pose === "recover") {
      o = mixO(X, idle, eIO(clamp(p, 0, 1)));
      o.sm = 0;
      o.trail = lerp(-0.5, 0, p);
    } else if (pose === "guard") {
      o = mixO(idle, K.guard, eOut(clamp(p * 3, 0, 1)));
      o.cy += bounceCurve(beat) * 0.35;
      o.trail = 0;
    } else if (pose === "hurt") {
      o = mixO(K.hurt, idle, eOut(clamp(p, 0, 1)));
      o.trail = lerp(-2.5, 0, p);
    } else if (pose === "down") {
      o = mixO(K.hurt, K.down, eOut(clamp(p * 2.5, 0, 1)));
      o.trail = 0;
    } else if (pose === "cheer") {
      o = mixO(idle, K.cheer, 1);
      o.cy += bounceCurve(beat) * 1.3;
      o.trail = -bounceCurve(beat);
    } else {
      o = mixO(idle, {}, 0);
    }
    return o;
  }
  function renderHero(role, weapon, pose, action, p, beat, flip) {
    var P = heroParams(role, pose, action, p, beat);
    var b = new Buf(HERO.w, HERO.h, HERO.ax, HERO.ay);
    HEROES[role].draw(b, P, weapon, pose);
    b.outline(C.ink);
    return b;
  }
  function heroSprite(role, weapon, pose, action, p, beat, flash, flip) {
    if (pose === "recoil") pose = "recover";
    var dyn = pose === "idle" || pose === "guard" || pose === "cheer" || pose === "windup";
    var pq = pose === "idle" ? 0 : q(p, pose === "guard" ? 3 : 10);
    var bq = dyn ? Math.round((beat || 0) * 12) % 12 : 0;
    if (pose === "windup") bq = Math.round((beat || 0) * 4) % 4;
    var fq = flash >= 0.75 ? 1 : flash >= 0.3 ? 0.4 : 0;
    var key =
      "h|" + role + "|" + weapon + "|" + pose + "|" + action + "|" + pq + "|" + bq + "|" + fq;
    var e = CACHE[key];
    if (!e) {
      var b = renderHero(
        role,
        weapon,
        pose,
        action,
        pq / (pose === "guard" ? 3 : 10),
        bq / (pose === "windup" ? 4 : 12),
        false,
      );
      e = CACHE[key] = { cv: toCanvas(b, fq) };
    }
    return e.cv;
  }
  function shadowBlob(ctx, x, y, w, scale, a) {
    var rows = [0.55, 0.9, 1, 0.9, 0.55],
      s = scale || 1;
    var pa = ctx.globalAlpha;
    ctx.fillStyle = "rgba(18,13,31," + 0.45 * (a == null ? 1 : a) + ")";
    for (var i = 0; i < 5; i++) {
      var rw = Math.round(w * rows[i]) * s;
      if (i % 2 === 0) {
        rw = Math.round((w * rows[i]) / 2) * 2 * s;
      }
      ctx.fillRect(
        Math.round(x - rw / 2),
        Math.round(y + (i - 2) * s * 0.9),
        rw,
        Math.ceil(s * 0.9),
      );
    }
    ctx.globalAlpha = pa;
  }
  function smearArc(b, cx, cy, R, a0, a1, w, c1, c2) {
    /* swoosh crescent: thick->thin, two tones */
    var n = 14;
    for (var i = 0; i < n; i++) {
      var t0 = i / n,
        t1 = (i + 1) / n,
        A0 = (lerp(a0, a1, t0) * Math.PI) / 180,
        A1 = (lerp(a0, a1, t1) * Math.PI) / 180;
      var th = Math.max(1, Math.round(w * t0));
      b.line(
        cx + Math.cos(A0) * R,
        cy + Math.sin(A0) * R,
        cx + Math.cos(A1) * R,
        cy + Math.sin(A1) * R,
        i > n * 0.55 ? c1 : c2,
        th,
      );
    }
  }
  /* ---- TANK: broad, plumed, shield-first. Silhouette = wide shoulders + kite shield + big hammer ---- */
  (function () {
    var STEEL = [C.steel0, C.steel1, C.steel2, C.steel3],
      GOLD = [C.gold0, C.gold1, C.gold2, C.gold3],
      RED = [C.red0, C.red1, C.red2, C.red3];
    var base = {
      cy: 0,
      lx: 0,
      h: [8, -15],
      g: [-1, -16],
      gs: 1,
      sk: 0,
      wa: -68,
      hdx: 0,
      hdy: 0,
      ff: 5,
      bf: -5,
      fl: 0,
      trail: 0,
      sm: 0,
      glow: 0,
    };
    function K(o) {
      return mixO(base, o, 1);
    }
    var kf = {
      idle: base,
      wind: K({
        cy: 2,
        lx: -3,
        h: [-5, -26],
        wa: -160,
        g: [-4, -14],
        ff: 6,
        bf: -7,
        hdx: -1,
        hdy: 1,
      }),
      hit: K({ cy: 1, lx: 4, h: [4, -17], wa: 48, g: [-3, -15], ff: 8, bf: -7, hdx: 2, hdy: 1 }),
      aWind: K({
        cy: 1.5,
        lx: -3,
        g: [-6, -15],
        gs: 1,
        sk: 0,
        h: [-1, -11],
        wa: -120,
        ff: 6,
        bf: -7,
        hdx: -1,
      }),
      aHit: K({
        cy: 0.5,
        lx: 3,
        g: [9, -15],
        gs: 1.3,
        sk: -2,
        h: [1, -11],
        wa: -125,
        ff: 8,
        bf: -6,
        hdx: 1,
        glow: 1,
      }),
      guard: K({ cy: 1.5, lx: 1, g: [5, -15.5], gs: 1.2, h: [-1, -11], wa: -125, ff: 6, bf: -6 }),
      hurt: K({
        cy: 2,
        lx: -4,
        hdx: -2,
        hdy: 1,
        h: [3, -12],
        wa: -30,
        g: [-5, -14],
        ff: 3,
        bf: -7,
      }),
      down: K({
        cy: 7,
        lx: -5,
        hdx: -3,
        hdy: 3,
        h: [6, -6],
        wa: 78,
        g: [-6, -9],
        ff: 5,
        bf: -9,
        gs: 0.9,
      }),
      cheer: K({ cy: 0, h: [7, -33], wa: -82, g: [-6, -31], gs: 0.85, hdy: -1 }),
    };

    function drawBlade(b, hx, hy, a, P) {
      var ca = Math.cos((a * Math.PI) / 180),
        sa = Math.sin((a * Math.PI) / 180),
        nx = -sa,
        ny = ca;
      function at(d, s) {
        return [hx + ca * d + nx * s, hy + sa * d + ny * s];
      }
      b.line(hx - ca * 3, hy - sa * 3, hx + ca * 2, hy + sa * 2, C.brn2, 2);
      var cg = at(3, 0);
      b.line(cg[0] + nx * 3.5, cg[1] + ny * 3.5, cg[0] - nx * 3.5, cg[1] - ny * 3.5, C.gold1, 2);
      b.poly([at(4, -2.4), at(21, -2), at(25, 0), at(21, 2), at(4, 2.4)], C.steel1);
      b.poly([at(5, -2), at(21, -1.6), at(24, 0), at(5, 0)], C.steel0);
      b.line(at(6, 0.5)[0], at(6, 0.5)[1], at(22, 0.3)[0], at(22, 0.3)[1], C.steel2, 1);
      b.px(cg[0], cg[1], C.gold0);
    }
    function drawMaul(b, hx, hy, a, P) {
      var ca = Math.cos((a * Math.PI) / 180),
        sa = Math.sin((a * Math.PI) / 180),
        nx = -sa,
        ny = ca;
      var tipx = hx + ca * 10,
        tipy = hy + sa * 10;
      b.line(hx - ca * 5, hy - sa * 5, tipx, tipy, C.brn2, 3);
      b.line(hx - ca * 5 - 0.6, hy - sa * 5 - 0.6, tipx - 0.6, tipy - 0.6, C.brn0, 1);
      b.line(hx - ca * 5, hy - sa * 5, hx - ca * 5 + ca, hy - sa * 5 + sa, C.gold1, 3);
      var cx = hx + ca * 12.5,
        cy = hy + sa * 12.5;
      b.rr(cx, cy, 11, 8, a + 90, C.steel3);
      b.rr(cx - 0.3, cy - 0.5, 10, 7, a + 90, C.steel1);
      b.rr(cx - 1, cy - 1.2, 6, 3, a + 90, C.steel0);
      b.rr(cx + nx * 5, cy + ny * 5, 2, 8, a + 90, C.gold1);
      b.rr(cx - nx * 5, cy - ny * 5, 2, 8, a + 90, C.gold2);
      b.px(cx, cy, C.gold0);
    }
    function drawShield(b, P) {
      var sx = P.g[0],
        sy = P.g[1],
        s = P.gs,
        sk = P.sk;
      function pt(x, y) {
        return [sx + x * s + sk * (y / 8), sy + y * s];
      }
      b.poly([pt(-6, -8), pt(6, -8), pt(6.5, 0), pt(0, 9), pt(-6.5, 0)], C.steel3);
      b.poly([pt(-5, -7), pt(5, -7), pt(5.5, -0.5), pt(0, 7.5), pt(-5.5, -0.5)], C.steel1);
      b.poly([pt(-4, -6), pt(4, -6), pt(4.4, -1), pt(0, 6), pt(-4.4, -1)], C.red1);
      b.poly([pt(-4, -6), pt(0, -6), pt(0, 6), pt(-4.4, -1)], C.red2);
      b.poly([pt(0, -6), pt(4, -6), pt(4.4, -1), pt(0, 6)], C.red1);
      b.line(pt(-4, -5.4)[0], pt(-4, -5.4)[1], pt(4, -5.4)[0], pt(4, -5.4)[1], C.red0, 1);
      var c = pt(0, -1.5);
      b.ellS(c[0], c[1], 3, 3, [C.gold0, C.gold1, C.gold2, C.gold3]);
      b.px(c[0], c[1], C.white);
      if (P.glow > 0) {
        b.px(c[0] - 4, c[1] - 4, C.white);
        b.px(c[0] + 4, c[1] - 4, C.white);
        b.px(c[0], c[1] + 5 * s, C.white);
      }
    }
    function draw(b, P, weapon, pose) {
      var cy = P.cy,
        lx = P.lx,
        hipY = -11 + cy,
        hx0 = lx * 0.25,
        trail = P.trail;
      /* legs */
      function leg(hipx, fx, fy, front) {
        var e = ik(hipx, hipY, fx, fy - 2, 6, 6, 1);
        b.limb(hipx, hipY, e[0], e[1], 4, STEEL);
        b.limb(e[0], e[1], e[2], e[3], 4, STEEL);
        b.px(e[0] + 1, e[1], C.gold1);
        b.rect(fx - 3, fy - 3, 7, 3, C.brn2);
        b.rect(fx - 3, fy - 3, 6, 1, C.brn1);
        b.rect(fx + 3, fy - 2, 1, 2, C.brn2);
      }
      leg(hx0 - 2.5, P.bf, 0, false);
      /* tabard behind torso */
      var tw = trail * 0.6;
      b.poly(
        [
          [hx0 - 6, hipY - 3],
          [hx0 + 6, hipY - 3],
          [hx0 + 7 + tw * -0.4, hipY + 6],
          [hx0 + 1, hipY + 8],
          [hx0 - 7 + tw, hipY + 6],
        ],
        C.red2,
      );
      leg(hx0 + 2.5, P.ff, -P.fl, true);
      b.poly(
        [
          [hx0 - 5, hipY - 3],
          [hx0 + 5, hipY - 3],
          [hx0 + 6 + tw * -0.3, hipY + 5],
          [hx0 + 1, hipY + 7],
          [hx0 - 6 + tw, hipY + 5],
        ],
        C.red1,
      );
      b.line(hx0 - 4 + tw * 0.8, hipY + 5.5, hx0 + 5 - tw * 0.3, hipY + 5.5, C.gold1, 1);
      b.rect(hx0 - 1, hipY - 2, 2, 8, C.red2);
      /* torso: shoulders at lx, waist at hx0 */
      var shY = -23 + cy,
        sx = lx;
      b.poly(
        [
          [sx - 7, shY],
          [sx + 7, shY],
          [hx0 + 5.5, hipY],
          [hx0 - 5.5, hipY],
        ],
        C.steel2,
      );
      b.poly(
        [
          [sx - 6, shY + 0.5],
          [sx + 6, shY + 0.5],
          [hx0 + 4.5, hipY - 1],
          [hx0 - 4.5, hipY - 1],
        ],
        C.steel1,
      );
      b.poly(
        [
          [sx - 6, shY + 0.5],
          [sx + 1, shY + 0.5],
          [hx0 + 0, hipY - 1],
          [hx0 - 4.5, hipY - 1],
        ],
        C.steel0,
      );
      b.rect(hx0 - 5, hipY - 2, 10, 2, C.gold2);
      b.rect(hx0 - 1, hipY - 2, 2, 2, C.gold0);
      b.poly(
        [
          [sx - 1, shY + 2],
          [sx + 3, shY + 2],
          [hx0 + 1.5, hipY - 3],
          [hx0 - 1.5, hipY - 3],
        ],
        C.red1,
      );
      b.line(sx - 1, shY + 5, sx + 1, shY + 7, C.red0, 1);
      /* head */
      var hx = sx + 1 + P.hdx,
        hy = shY - 7 + P.hdy;
      b.ellS(hx, hy, 5.5, 6, STEEL);
      b.rect(hx - 1, hy - 1, 7, 3, C.ink);
      b.rect(hx + 1, hy - 1, 2, 1, C.gold0);
      b.rect(hx + 4, hy - 1, 2, 1, C.gold0);
      b.rect(hx + 2, hy + 2, 1, 4, C.steel3);
      b.rect(hx - 4, hy + 1, 3, 4, C.steel2);
      b.rect(hx - 1, hy - 6, 2, 3, C.steel2); /* ridge */
      /* plume */
      for (var i = 0; i < 7; i++) {
        var px = hx - 1 - i * 2 - trail * (i / 6) * 1.2,
          py = hy - 7 + Math.sin(i * 0.55) * -2.6 + i * 0.7 + (i / 6) * Math.max(0, -trail) * 0.5;
        b.ell(px, py, 3.2 - i * 0.25, 2.8 - i * 0.2, C.red1);
        b.ell(px - 0.5, py - 1, 2.0 - i * 0.2, 1.4, C.red0);
      }
      b.rect(hx - 1, hy - 8, 3, 2, C.gold1);
      /* pauldrons */
      b.ellS(sx - 6.5, shY + 0.5, 4.3, 4, STEEL);
      b.ell(sx - 6.5, shY + 3.5, 1, 1, C.gold1);
      b.ellS(sx + 6.5, shY + 0.5, 4.6, 4.2, STEEL);
      b.px(sx + 6, shY + 4, C.gold0);
      b.rect(sx + 3, shY - 3, 8, 1, C.gold1);
      /* off arm + shield */
      var sh = [sx - 4, shY + 3],
        eg = ik(sh[0], sh[1], P.g[0] - 1, P.g[1] + 2, 6, 6, -1);
      b.limb(sh[0], sh[1], eg[0], eg[1], 3, STEEL);
      b.limb(eg[0], eg[1], eg[2], eg[3], 3, STEEL);
      if (weapon === "twin") {
        var offAngle = -135 + (P.g[0] + 1) * 19;
        drawMaul(b, P.g[0] - 1, P.g[1] + 2, offAngle, P);
      } else {
        drawShield(b, P);
      }
      /* weapon arm */
      var shw = [sx + 5, shY + 3],
        ew = ik(shw[0], shw[1], P.h[0], P.h[1], 6, 6, -1);
      if (P.sm > 0) {
        if (weapon === "blade") smearArc(b, shw[0], shw[1] + 2, 22, -120, 40, 6, C.white, C.steel1);
        else smearArc(b, shw[0], shw[1] + 2, 20, -140, 50, 7, C.white, C.steel1);
      }
      (weapon === "blade" ? drawBlade : drawMaul)(b, P.h[0], P.h[1], P.wa, P);
      b.limb(shw[0], shw[1], ew[0], ew[1], 3, STEEL);
      b.limb(ew[0], ew[1], ew[2], ew[3], 3, STEEL);
      b.ell(P.h[0], P.h[1], 2.3, 2.3, C.steel1);
      b.px(P.h[0] - 1, P.h[1] - 1, C.steel0);
    }
    function tip(P, weapon) {
      var a = (P.wa * Math.PI) / 180,
        L = weapon === "blade" ? 25 : 19;
      return { x: P.h[0] + Math.cos(a) * L, y: P.h[1] + Math.sin(a) * L };
    }
    HEROES.tank = {
      kf: kf,
      draw: draw,
      tip: tip,
      top: function (P) {
        return -43 + P.cy;
      },
      bounce: 1,
    };
  })();
  /* ---- HEALER: tall hooded cantor in an A-line robe, big lantern staff. Silhouette = triangle + pole + glowing orb ---- */
  (function () {
    var TEAL = [C.teal0, C.teal1, C.teal2, C.teal3],
      BONE = [C.bone0, C.bone1, C.bone2, C.brn1],
      GOLD = [C.gold0, C.gold1, C.gold2, C.gold3];
    var base = {
      cy: 0,
      lx: 0,
      h: [9, -15],
      g: [-3, -17],
      wa: -90,
      hdx: 0,
      hdy: 0,
      ff: 3,
      bf: -3,
      trail: 0,
      sm: 0,
      glow: 0.25,
      open: 0,
    };
    function K(o) {
      return mixO(base, o, 1);
    }
    var kf = {
      idle: base,
      wind: K({
        cy: 1.5,
        lx: -3,
        h: [-3, -21],
        wa: -145,
        g: [-2, -17],
        hdx: -1,
        glow: 0.4,
        ff: 4,
        bf: -5,
      }),
      hit: K({
        cy: 0.5,
        lx: 4,
        h: [3, -20],
        wa: 15,
        g: [-1, -19],
        hdx: 2,
        hdy: 1,
        glow: 0.8,
        ff: 5,
        bf: -4,
      }),
      aWind: K({ cy: 1, lx: -1, h: [4, -19], g: [2, -20], wa: -80, glow: 0.55, hdy: 1, open: 0 }),
      aHit: K({
        cy: -2.5,
        lx: 1,
        h: [7, -29],
        g: [-2, -29],
        wa: -72,
        glow: 1,
        hdy: -1,
        open: 1,
        ff: 3,
        bf: -3,
      }),
      guard: K({ cy: 1, lx: 1, h: [8, -17], g: [3, -19], wa: -82, glow: 0.45 }),
      hurt: K({
        cy: 2,
        lx: -4,
        hdx: -2,
        hdy: 1,
        h: [5, -12],
        wa: -50,
        g: [-6, -15],
        glow: 0,
        ff: 2,
        bf: -5,
      }),
      down: K({
        cy: 6,
        lx: -3,
        hdx: -2,
        hdy: 4,
        h: [9, -11],
        wa: -80,
        g: [-2, -10],
        glow: 0,
        ff: 3,
        bf: -6,
      }),
      cheer: K({ cy: 0, h: [8, -31], g: [-4, -31], wa: -80, glow: 1, open: 1 }),
    };
    function V(a) {
      a *= Math.PI / 180;
      return [Math.cos(a), Math.sin(a)];
    }
    function lantern(b, x, y, glow) {
      var r = 2 + glow * 1.6;
      if (glow > 0.5) {
        b.ell(x, y, r + 3, r + 3, C.teal3);
      }
      b.rect(x - 2, y - 4, 5, 1, C.gold1);
      b.rect(x - 3, y - 3, 7, 6, C.gold2);
      b.rect(x - 2, y - 2, 5, 4, C.ink);
      b.ell(x + 0.5, y, r, r, C.teal1);
      b.ell(x, y - 0.5, r * 0.55, r * 0.55, C.teal0);
      b.px(x - 0.5, y - 1, C.white);
      b.rect(x - 2, y + 3, 5, 1, C.gold1);
      b.px(x + 0.5, y + 4, C.gold2);
      b.rect(x - 3, y - 3, 1, 6, C.gold1);
      if (glow > 0.7) {
        b.px(x - r - 4, y, C.teal0);
        b.px(x + r + 4, y, C.teal0);
        b.px(x, y - r - 5, C.teal0);
        b.px(x, y + r + 5, C.teal0);
        b.px(x + r + 2, y - r - 2, C.white);
        b.px(x - r - 2, y - r - 2, C.white);
      }
    }
    function staff(b, P) {
      var d = V(P.wa),
        hx = P.h[0],
        hy = P.h[1];
      var tx = hx + d[0] * 20,
        ty = hy + d[1] * 20,
        bx = hx - d[0] * 11,
        by = hy - d[1] * 11;
      b.line(bx, by, tx, ty, C.brn2, 3);
      b.line(bx - 0.6, by - 0.6, tx - 0.6, ty - 0.6, C.brn0, 1);
      b.line(hx - d[0] * 3, hy - d[1] * 3, hx + d[0] * 3, hy + d[1] * 3, C.gold2, 3);
      b.line(tx, ty, tx + 3, ty - 1, C.gold2, 2);
      b.line(tx + 3, ty - 1, tx + 4, ty + 3, C.gold2, 2);
      lantern(b, tx + 4, ty + 6, P.glow);
    }
    function censer(b, P) {
      var d = V(P.wa),
        hx = P.h[0],
        hy = P.h[1],
        L = 12;
      var cx = hx + d[0] * L,
        cy = hy + d[1] * L;
      if (P.sm > 0) smearArc(b, hx - 4, hy - 3, 17, -150, 30, 6, C.white, C.teal0);
      for (var i = 1; i < 8; i++) {
        var t = i / 8,
          sag = Math.sin(t * Math.PI) * 1.4;
        b.px(hx + d[0] * L * t, hy + d[1] * L * t + sag, C.gold1);
      }
      b.rect(hx - 1, hy - 1, 3, 3, C.gold2);
      b.ellS(cx, cy + 1, 4.6, 4.6, GOLD);
      b.rect(cx - 3, cy - 1, 7, 1, C.gold3);
      b.px(cx - 1, cy + 1, C.ink);
      b.px(cx + 1, cy + 2, C.ink);
      b.px(cx - 2, cy + 3, C.ink);
      b.px(cx + 2, cy, C.ink);
      b.rect(cx - 1, cy - 5, 3, 2, C.gold2);
      b.px(cx, cy - 6, C.gold1);
      b.px(cx, cy - 8 - (P.glow > 0.5 ? 1 : 0), C.bone0);
      b.px(cx + 1, cy - 10, C.bone1);
      b.px(cx - 1, cy - 12, C.bone0);
      if (P.glow > 0.7) {
        b.px(cx + 5, cy - 3, C.teal0);
        b.px(cx - 5, cy - 2, C.teal0);
        b.px(cx + 3, cy - 7, C.white);
      }
    }
    function draw(b, P, weapon) {
      var cy = P.cy,
        lx = P.lx,
        sw = P.trail * 0.7,
        shY = -22 + cy,
        waistY = -12 + cy;
      /* hem feet */
      b.rect(P.bf - 2, -2, 5, 2, C.brn2);
      b.rect(P.ff - 1, -2, 5, 2, C.brn2);
      b.rect(P.ff + 3, -1, 1, 1, C.brn2);
      /* robe */
      var hemY = -1 - Math.max(0, -cy) * 0;
      b.poly(
        [
          [lx - 5, shY],
          [lx + 5, shY],
          [lx * 0.3 + 5, waistY],
          [8 + sw, hemY],
          [-9 + sw, hemY],
          [lx * 0.3 - 5, waistY],
        ],
        C.teal2,
      );
      b.poly(
        [
          [lx - 4.5, shY + 0.5],
          [lx + 4.5, shY + 0.5],
          [lx * 0.3 + 4.5, waistY],
          [7 + sw, hemY - 0.5],
          [-8 + sw, hemY - 0.5],
          [lx * 0.3 - 4.5, waistY],
        ],
        C.teal1,
      );
      b.poly(
        [
          [lx - 4.5, shY + 0.5],
          [lx - 1, shY + 0.5],
          [lx * 0.3 - 1.5, waistY],
          [-2.5 + sw, hemY - 0.5],
          [-8 + sw, hemY - 0.5],
          [lx * 0.3 - 4.5, waistY],
        ],
        C.teal0,
      );
      b.poly(
        [
          [lx * 0.3 + 2, waistY],
          [lx * 0.3 + 4.5, waistY],
          [7 + sw, hemY - 0.5],
          [3 + sw, hemY - 0.5],
        ],
        C.teal2,
      );
      for (var i = 0; i < 4; i++) {
        b.px(-5 + i * 4 + sw, hemY - 1 - (i % 2), C.teal3);
      }
      b.rect(-8 + sw, hemY - 1, 16, 1, C.gold1);
      b.rect(-8 + sw, hemY, 16, 1, C.gold2);
      b.rect(lx * 0.3 - 5, waistY - 1, 10, 2, C.bone1);
      b.rect(lx * 0.3 - 1, waistY - 1, 2, 5, C.bone0);
      b.px(lx * 0.3, waistY + 4, C.gold1);
      b.line(lx * 0.3 + 0.5, waistY + 2, 0.5 + sw * 0.6, hemY - 2, C.gold1, 1);
      /* mantle (white collar) */
      b.ellS(lx, shY + 0.5, 6.3, 2.8, BONE);
      /* head: hood */
      var hx = lx + 1 + P.hdx,
        hy = shY - 6 + P.hdy;
      b.poly(
        [
          [hx - 5, hy + 2],
          [hx - 8 - P.trail * 0.4, hy + 6 + Math.max(0, P.trail) * 0.3],
          [hx - 4, hy + 5],
        ],
        C.teal2,
      );
      b.ellS(hx, hy, 5.6, 6.3, TEAL);
      b.poly(
        [
          [hx - 2, hy - 6],
          [hx + 1, hy - 10 - Math.max(0, -P.hdy)],
          [hx + 3, hy - 5],
        ],
        C.teal1,
      );
      b.ell(hx + 2.6, hy + 0.3, 3.4, 3.9, C.ink);
      b.ell(hx + 3.1, hy + 1, 2.6, 3, C.n1);
      b.rect(hx + 2, hy, 2, 2, C.teal0);
      b.px(hx + 4, hy - 0.5, C.white);
      b.rect(hx + 5, hy + 0.5, 1, 2, C.teal0);
      b.rect(hx - 4, hy - 4, 8, 1, C.gold1);
      b.px(hx, hy - 8, C.gold0);
      /* off-hand arm (back) */
      var s1 = [lx - 3, shY + 2],
        eg = ik(s1[0], s1[1], P.g[0], P.g[1], 5.5, 5.5, -1);
      b.limb(s1[0], s1[1], eg[0], eg[1], 3, TEAL);
      b.limb(eg[0], eg[1], eg[2], eg[3], 3, TEAL);
      b.ell(eg[2], eg[3], 2.7, 2.2, C.bone0);
      b.rect(eg[2] - 2, eg[3] - 3, 5, 1, C.bone1);
      if (P.open > 0.5) {
        b.px(P.g[0] - 2, P.g[1] - 5, C.teal0);
        b.px(P.g[0] + 1, P.g[1] - 6, C.white);
        b.px(P.g[0], P.g[1] - 4, C.teal0);
      }
      /* weapon */
      if (weapon === "censer") censer(b, P);
      else staff(b, P);
      /* front arm */
      var s2 = [lx + 3, shY + 2],
        ew = ik(s2[0], s2[1], P.h[0], P.h[1], 5.5, 5.5, -1);
      b.limb(s2[0], s2[1], ew[0], ew[1], 3, TEAL);
      b.limb(ew[0], ew[1], ew[2], ew[3], 3, TEAL);
      b.ell(ew[2], ew[3], 2.3, 2.3, C.skin0);
      b.rect(ew[2] - 2.5, ew[3] - 3, 5, 2, C.bone0);
      if (P.open > 0.5) {
        b.px(P.h[0] + 2, P.h[1] - 5, C.teal0);
        b.px(P.h[0] + 3, P.h[1] - 7, C.white);
      }
    }
    function tip(P, weapon) {
      var d = V(P.wa),
        L = weapon === "censer" ? 13 : 24;
      return { x: P.h[0] + d[0] * L, y: P.h[1] + d[1] * L };
    }
    HEROES.healer = {
      kf: kf,
      draw: draw,
      tip: tip,
      top: function (P) {
        return -44 + P.cy;
      },
      bounce: 0.9,
    };
  })();
  /* ---- ARCHER: lean, forward-leaning, wide hat + trailing scarf + big recurve. Silhouette = hat brim + long bow arc + streaming scarf ---- */
  (function () {
    var LEAF = [C.leaf0, C.leaf1, C.leaf2, C.leaf3],
      BRN = [C.brn0, C.brn1, C.brn2, C.ink],
      GOLD = [C.gold0, C.gold1, C.gold2, C.gold3];
    var base = {
      cy: 0,
      lx: 1,
      g: [10, -17],
      e: 0,
      ba: 0,
      hdx: 0,
      hdy: 0,
      ff: 4,
      bf: -5,
      fl: 0,
      trail: 0,
      sm: 0,
      glow: 0,
      nock: 0,
      up: 0,
    };
    function K(o) {
      return mixO(base, o, 1);
    }
    var kf = {
      idle: base,
      wind: K({ cy: 2, lx: -1, g: [10, -19], e: 1, nock: 1, ff: 6, bf: -7, hdx: 0 }),
      hit: K({ cy: 0.5, lx: 2, g: [11, -19], e: 0, nock: 0, ff: 6, bf: -6, hdx: 1, sm: 0 }),
      aWind: K({ cy: 2.5, lx: -2, g: [10, -20], e: 1.25, nock: 1, glow: 1, ba: -6, ff: 6, bf: -8 }),
      aHit: K({
        cy: 0,
        lx: 3,
        g: [11, -21],
        e: 0,
        nock: 0,
        glow: 1,
        ba: -12,
        ff: 7,
        bf: -6,
        hdx: 1,
        hdy: -1,
      }),
      guard: K({ cy: 1.5, lx: 0, g: [9, -16], e: 0.4, nock: 1, ff: 5, bf: -6 }),
      hurt: K({ cy: 2, lx: -4, hdx: -2, hdy: 1, g: [6, -13], e: 0, ba: 30, ff: 2, bf: -6 }),
      down: K({ cy: 8, lx: -5, hdx: -3, hdy: 3, g: [9, -5], e: 0, ba: 70, ff: 4, bf: -9 }),
      cheer: K({ cy: 0, g: [9, -33], e: 0, ba: -20, hdy: -1 }),
    };
    function rot(g, ba, u, v) {
      var a = (ba * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a);
      return [g[0] + u * c - v * s, g[1] + u * s + v * c];
    }
    function bow(b, P, weapon) {
      var g = P.g,
        ba = P.ba,
        d = P.e * 5.2,
        i,
        p,
        q2;
      if (weapon === "crossbow") {
        /* stock + prod, held side-on, prod across forward */
        var s0 = rot(g, ba, -9, 1),
          s1 = rot(g, ba, 6, -1);
        b.line(s0[0], s0[1], s1[0], s1[1], C.brn2, 4);
        b.line(s0[0] - 0.5, s0[1] - 1, s1[0] - 0.5, s1[1] - 1, C.brn0, 1);
        var pa = rot(g, ba, 4, -9),
          pb = rot(g, ba, 4, 9),
          pm = rot(g, ba, 6 - d * 0.0, 0);
        b.line(pa[0], pa[1], pm[0] + 2, pm[1], C.steel2, 3);
        b.line(pm[0] + 2, pm[1], pb[0], pb[1], C.steel2, 3);
        b.line(pa[0] - 0.5, pa[1] - 0.5, pm[0] + 1.5, pm[1] - 0.5, C.steel0, 1);
        var sa = rot(g, ba, 4, -9),
          sb = rot(g, ba, 4, 9),
          sm2 = rot(g, ba, 4 - Math.min(d, 5.5), 0);
        b.line(sa[0], sa[1], sm2[0], sm2[1], C.bone0, 1);
        b.line(sm2[0], sm2[1], sb[0], sb[1], C.bone0, 1);
        b.rect(g[0] - 1, g[1], 3, 5, C.brn1);
        if (P.nock) {
          var n0 = rot(g, ba, 4 - Math.min(d, 5.5), -2),
            n1 = rot(g, ba, 15, -2);
          bolt(b, n0, n1, P);
        }
        return;
      }
      var top = rot(g, ba, 0, -14),
        bot = rot(g, ba, 0, 14),
        prev = top;
      for (i = 1; i <= 14; i++) {
        var v = -14 + i * 2,
          u = 4.2 * (1 - (v / 14) * (v / 14));
        p = rot(g, ba, u, v);
        b.line(prev[0], prev[1], p[0], p[1], C.brn2, 3);
        prev = p;
      }
      prev = top;
      for (i = 1; i <= 14; i++) {
        v = -14 + i * 2;
        u = 4.2 * (1 - (v / 14) * (v / 14));
        p = rot(g, ba, u - 0.8, v);
        b.line(prev[0], prev[1], p[0], p[1], C.brn0, 1);
        prev = p;
      }
      b.rect(g[0] - 1, g[1] - 3, 4, 6, C.gold2);
      b.rect(g[0], g[1] - 2, 1, 4, C.gold0);
      b.px(top[0], top[1] - 1, C.gold1);
      b.px(bot[0], bot[1] + 1, C.gold1);
      var nk = rot(g, ba, -d, 0);
      b.line(top[0], top[1], nk[0], nk[1], C.bone0, 1);
      b.line(nk[0], nk[1], bot[0], bot[1], C.bone0, 1);
      if (P.nock) {
        var tp = rot(g, ba, 6, 0);
        bolt(b, nk, tp, P);
      } else if (P.sm > 0 || true) {
        /* idle: arrow held in off-position at hip is not drawn; keep string only */
      }
    }
    function bolt(b, a0, a1, P) {
      b.line(a0[0], a0[1], a1[0], a1[1], C.bone1, 1);
      var dx = a1[0] - a0[0],
        dy = a1[1] - a0[1],
        L = Math.sqrt(dx * dx + dy * dy) || 1,
        ux = dx / L,
        uy = dy / L;
      b.line(a0[0] - uy * 1.5, a0[1] + ux * 1.5, a0[0] + ux * 2, a0[1] + uy * 2, C.red1, 1);
      b.line(a0[0] + uy * 1.5, a0[1] - ux * 1.5, a0[0] + ux * 2, a0[1] + uy * 2, C.red1, 1);
      var hs = P.glow > 0.5 ? 3 : 2;
      b.poly(
        [
          [a1[0] + ux * 3, a1[1] + uy * 3],
          [a1[0] - uy * hs, a1[1] + ux * hs],
          [a1[0] + uy * hs, a1[1] - ux * hs],
        ],
        P.glow > 0.5 ? C.gold0 : C.steel1,
      );
      if (P.glow > 0.5) {
        b.px(a1[0] + ux * 5, a1[1] + uy * 5, C.white);
        b.px(a1[0] - uy * 4, a1[1] + ux * 4, C.gold0);
        b.px(a1[0] + uy * 4, a1[1] - ux * 4, C.gold0);
      }
    }
    function draw(b, P, weapon) {
      var cy = P.cy,
        lx = P.lx,
        hipY = -13 + cy,
        shY = -24 + cy,
        hx0 = lx * 0.3,
        tr = P.trail;
      /* quiver (behind) */
      b.rr(-5 + lx * 0.6, shY + 4, 14, 5, 62, C.brn2);
      b.rr(-5.5 + lx * 0.6, shY + 3.5, 13, 3, 62, C.brn1);
      b.px(-9 + lx * 0.6, shY - 2, C.red1);
      b.px(-10 + lx * 0.6, shY - 3, C.bone0);
      b.px(-8 + lx * 0.6, shY - 3, C.red1);
      b.px(-9 + lx * 0.6, shY - 4, C.bone0);
      b.px(-7 + lx * 0.6, shY - 2, C.bone0);
      /* legs */
      function leg(hipx, fx, fy) {
        var e = ik(hipx, hipY, fx, fy - 2, 6, 6, 1);
        b.limb(hipx, hipY, e[0], e[1], 3, BRN);
        b.limb(e[0], e[1], e[2], e[3], 3, LEAF);
        b.rect(fx - 2, fy - 4, 6, 4, C.brn2);
        b.rect(fx - 2, fy - 4, 5, 1, C.brn0);
        b.rect(fx + 3, fy - 2, 1, 2, C.brn2);
      }
      leg(hx0 - 1.5, P.bf, 0);
      leg(hx0 + 2, P.ff, -P.fl);
      /* jerkin */
      b.poly(
        [
          [lx - 4.5, shY],
          [lx + 4.5, shY],
          [hx0 + 4, hipY],
          [hx0 - 4, hipY],
        ],
        C.leaf2,
      );
      b.poly(
        [
          [lx - 4, shY + 0.5],
          [lx + 4, shY + 0.5],
          [hx0 + 3.5, hipY],
          [hx0 - 3.5, hipY],
        ],
        C.leaf1,
      );
      b.poly(
        [
          [lx - 4, shY + 0.5],
          [lx, shY + 0.5],
          [hx0, hipY],
          [hx0 - 3.5, hipY],
        ],
        C.leaf0,
      );
      b.rect(hx0 - 4, hipY - 2, 8, 2, C.brn1);
      b.rect(hx0 - 1, hipY - 2, 3, 2, C.gold1);
      b.poly(
        [
          [hx0 - 4, hipY],
          [hx0 + 4, hipY],
          [hx0 + 5 - tr * 0.3, hipY + 4],
          [hx0 - 5 - tr * 0.3, hipY + 4],
        ],
        C.leaf2,
      );
      b.line(lx - 3, shY + 1, hx0 + 3, hipY - 2, C.brn1, 1); /* baldric */
      /* scarf: streams behind, lags the bounce */
      var sx0 = lx - 3,
        sy0 = shY;
      for (var i = 0; i < 6; i++) {
        var t = i / 5,
          sxp = sx0 - i * 2 - Math.max(0, -tr) * 0.6 * t,
          syp = sy0 + t * 2 + Math.sin(t * 4 + tr * 0.8) * 1.5 + tr * t * 0.7 + (i > 3 ? 2 : 0);
        b.rect(sxp - 1, syp, 3, 3 - (i > 3 ? 1 : 0), i % 2 ? C.gold1 : C.gold0);
      }
      b.rect(lx - 3, shY - 2, 6, 3, C.gold1);
      b.rect(lx - 3, shY - 2, 6, 1, C.gold0);
      /* head */
      var hx = lx + 1 + P.hdx,
        hy = shY - 6 + P.hdy;
      b.ellS(hx, hy, 4.4, 4.6, [C.skin0, C.skin0, C.skin1, C.skin2]);
      b.rect(hx + 1, hy - 0.5, 1, 2, C.ink);
      b.rect(hx + 3, hy - 0.5, 1, 2, C.ink);
      b.px(hx + 4, hy + 2, C.red1);
      b.rect(hx - 4, hy - 3, 4, 5, C.brn1);
      /* hat: wide brim, tilted, feather */
      b.ell(hx + 0.5, hy - 3, 9, 2.2, C.leaf3);
      b.ell(hx + 0.5, hy - 3.7, 8.2, 1.7, C.leaf2);
      b.rect(hx - 7, hy - 4, 6, 1, C.leaf1);
      b.poly(
        [
          [hx - 4, hy - 3.5],
          [hx + 4, hy - 3.5],
          [hx + 2.5, hy - 9],
          [hx - 3, hy - 9.5],
        ],
        C.leaf2,
      );
      b.poly(
        [
          [hx - 4, hy - 3.5],
          [hx - 0.5, hy - 3.5],
          [hx - 1, hy - 9.5],
          [hx - 3, hy - 9.5],
        ],
        C.leaf1,
      );
      b.rect(hx - 4, hy - 5, 8, 1, C.brn1);
      for (i = 0; i < 6; i++) {
        b.px(
          hx - 4 - i * 1.4 + (tr * 0.2 * i) / 5,
          hy - 8 - i * 0.2 + Math.sin(i * 0.9) * 1.1 - 1,
          i % 2 ? C.red1 : C.red0,
        );
        b.px(hx - 4 - i * 1.4, hy - 7 - i * 0.2 + Math.sin(i * 0.9) * 1.1 - 1, C.red2);
      }
      /* back arm to string, front arm to bow */
      var bd = P.e * 5.2,
        bowG = P.g,
        nk = rot(bowG, P.ba, -bd, 0);
      var shb = [lx - 2, shY + 2],
        hand2 = P.nock ? nk : [hx0 + 2, hipY + 2];
      var eb = ik(shb[0], shb[1], hand2[0], hand2[1], 5.5, 5.5, 1);
      b.limb(shb[0], shb[1], eb[0], eb[1], 3, LEAF);
      b.limb(eb[0], eb[1], eb[2], eb[3], 3, LEAF);
      b.ell(eb[2], eb[3], 2.1, 2.1, C.skin1);
      bow(b, P, weapon);
      var shf = [lx + 3, shY + 2],
        ef = ik(shf[0], shf[1], bowG[0] - 1, bowG[1], 5.5, 5.5, -1);
      b.limb(shf[0], shf[1], ef[0], ef[1], 3, LEAF);
      b.limb(ef[0], ef[1], ef[2], ef[3], 3, LEAF);
      b.ell(ef[2] + 1, ef[3], 2.2, 2.2, C.skin0);
      b.rect(ef[0] - 1, ef[1] - 1, 2, 3, C.brn1);
      if (P.sm > 0 && false) {
      }
    }
    function tip(P, weapon) {
      var a = (P.ba * Math.PI) / 180;
      return { x: P.g[0] + 8 * Math.cos(a), y: P.g[1] + 8 * Math.sin(a) };
    }
    HEROES.archer = {
      kf: kf,
      draw: draw,
      tip: tip,
      top: function (P) {
        return -40 + P.cy;
      },
      bounce: 1.1,
    };
  })();
  /* ---- BOSS 1 · THE PENDULUM WARDEN (id 'warden', alias 'gate'): tall brass bell-golem, upright rectangle silhouette,
   slams a metronome-weight hammer. Lit crown lamps = count-in. Chest window pendulum swings on the beats. ---- */
  var BOSS = { w: 128, h: 112, ax: 64, ay: 110 };
  var BOSSES = {};
  (function () {
    var BR = [C.gold0, C.gold1, C.gold2, C.gold3],
      FE = [C.steel1, C.steel2, C.steel3, C.n1],
      DK = [C.steel2, C.steel3, C.n1, C.ink];
    var base = {
      cy: 0,
      lean: 0,
      H: [-30, -42],
      W: [-40, -9],
      hdx: 0,
      hdy: 0,
      glow: 0.12,
      step: 0,
      sw: 0,
      dizzy: 0,
      crack: 0,
      sm: 0,
      dead: 0,
      tilt: 0,
    };
    function K(o) {
      return mixO(base, o, 1);
    }
    var kf = {
      idle: base,
      countin: K({ cy: 1.5, H: [-31, -48], W: [-40, -17], glow: 0.3, hdy: 1 }),
      wind: K({ cy: 3, lean: 5, H: [-26, -72], W: [-31, -104], glow: 1, hdy: 1, step: 3, hdx: 1 }),
      hit: K({ cy: 6, lean: -9, H: [-36, -50], W: [-50, -13], glow: 1, hdx: -3, hdy: 3, step: -3 }),
      hurt: K({ cy: 1, lean: 7, hdx: 3, hdy: -2, H: [-27, -40], W: [-37, -8], glow: 0, tilt: 1 }),
      stagger: K({
        cy: 8,
        lean: 10,
        hdy: 6,
        H: [-24, -32],
        W: [-31, -4],
        dizzy: 1,
        glow: 0,
        step: 2,
      }),
      dead: K({
        cy: 30,
        lean: 8,
        hdy: 18,
        H: [-18, -16],
        W: [-28, -4],
        glow: 0,
        crack: 1,
        dead: 1,
      }),
    };
    function params(pose, p, beat, count, aim, bi) {
      var o,
        ay = aim && aim.y != null ? aim.y : 0,
        ax = aim && aim.x != null ? aim.x : -1;
      p = clamp(p || 0, 0, 1);
      if (pose === "idle") {
        o = mixO(base, {}, 0);
        var bn = bounceCurve(beat);
        o.cy += bn * 0.8;
        o.glow = 0.12 + 0.2 * Math.max(0, 1 - beat * 3);
      } else if (pose === "countin") {
        o = mixO(base, kf.countin, 1);
        o.H = [kf.countin.H[0], -42 - count * 1.8];
        o.W = [-40, -9 - count * 2.4];
        o.cy = 0.8 + count * 0.5 + bounceCurve(beat) * 0.6;
        o.glow = 0.2 + count * 0.16;
      } else if (pose === "windup") {
        var from = mixO(base, kf.countin, 1);
        from.H = [-31, -50];
        from.W = [-40, -17];
        o = mixO(from, kf.wind, eIn(p));
      } else if (pose === "impact") {
        var over = mixO(kf.wind, kf.hit, 1.12);
        o = mixO(over, kf.hit, eOut(clamp(p * 3, 0, 1)));
        o.sm = p < 0.45 ? 1 - p / 0.45 : 0;
      } else if (pose === "recoil" || pose === "recover") o = mixO(kf.hit, base, eIO(p));
      else if (pose === "hurt") o = mixO(kf.hurt, base, eOut(p));
      else if (pose === "stagger") {
        o = mixO(base, kf.stagger, eOut(clamp(p * 3, 0, 1)));
        o.cy += Math.sin((bi + beat) * Math.PI * 2) * 0.8;
      } else if (pose === "defeat") {
        o = mixO(base, kf.dead, eIn(p));
        o.crack = clamp(p * 2.5, 0, 1);
        o.dead = p;
      } else o = mixO(base, {}, 0);
      o.ex = clamp(ax, -1, 1);
      o.ey = clamp(ay, -1, 1);
      o.count = count || 0;
      o.cnt = pose === "countin" ? count : pose === "windup" ? 4 : 0;
      o.sw =
        Math.cos(Math.PI * (bi + beat)) *
        (pose === "stagger" || pose === "defeat" ? 0.3 : 1) *
        (pose === "impact" ? 0.4 : 1);
      if (pose === "windup") o.sw = Math.cos(Math.PI * (bi + beat)) * (1 - p) + p * 1;
      return o;
    }
    function band(b, poly, x0, x1) {
      /* vertical brass banding: light left, dark right */
    }
    function draw(b, P, pose) {
      var cy = P.cy,
        lean = P.lean,
        i;
      var topX = lean * 0.55,
        shY = -62 + cy;
      /* far arm: dangling iron arm with bell-fist */
      var fa = [22 + lean * 0.4, shY + 4],
        fh = [26 + lean * 0.3 + (pose === "windup" ? 4 : 0), -36 + cy * 0.4];
      b.limb(fa[0], fa[1], fh[0], fh[1], 7, DK);
      b.ellS(fh[0] + 1, fh[1] + 3, 7, 7, BR);
      b.ell(fh[0] + 1, fh[1] + 5, 3, 2.5, C.ink);
      b.rect(fh[0] - 6, fh[1] - 1, 14, 2, C.gold3);
      /* legs: two pillars with stagger */
      function leg(x, st, left) {
        var top = -26 + cy,
          fx = x + st;
        b.poly(
          [
            [x - 7, top],
            [x + 7, top],
            [fx + 8, -6],
            [fx - 8, -6],
          ],
          C.steel3,
        );
        b.poly(
          [
            [x - 6, top],
            [x + 5, top],
            [fx + 6, -6],
            [fx - 7, -6],
          ],
          C.steel2,
        );
        b.poly(
          [
            [x - 6, top],
            [x - 1, top],
            [fx - 2, -6],
            [fx - 7, -6],
          ],
          C.steel1,
        );
        b.rect(fx - 6, -14 + cy * 0.5, 12, 2, C.steel3);
        b.box(fx - 10, -6, 20, 6, [C.steel1, C.steel2, C.steel3]);
        b.rect(fx - 9, -5, 3, 1, C.steel0);
        b.px(fx - 7, -3, C.gold1);
        b.px(fx + 6, -3, C.gold1);
      }
      leg(-14, P.step * 0.6, true);
      leg(14, -P.step * 0.3, false);
      /* bell torso */
      var lw = -22,
        rw = 22;
      function torso(inset, c) {
        b.poly(
          [
            [lw + inset, -20 + cy],
            [rw - inset, -20 + cy],
            [rw - 7 - inset + topX * 0.4, shY],
            [topX + 15 - inset, shY - 3],
            [topX - 15 + inset, shY - 3],
            [lw + 7 + inset + topX * 0.4, shY],
          ],
          c,
        );
      }
      torso(0, C.gold3);
      torso(1, C.gold2);
      b.poly(
        [
          [lw + 1, -21 + cy],
          [-4, -21 + cy],
          [-4 + topX * 0.4, shY - 2],
          [topX - 14, shY - 2],
          [lw + 8 + topX * 0.4, shY],
        ],
        C.gold1,
      );
      b.poly(
        [
          [lw + 1, -21 + cy],
          [-12, -21 + cy],
          [-12 + topX * 0.4, shY - 2],
          [topX - 14, shY - 2],
          [lw + 8 + topX * 0.4, shY],
        ],
        C.gold0,
      );
      b.poly(
        [
          [8, -21 + cy],
          [rw - 1, -21 + cy],
          [rw - 8 + topX * 0.4, shY],
          [topX + 8, shY - 3],
        ],
        C.gold2,
      );
      b.poly(
        [
          [15, -21 + cy],
          [rw - 1, -21 + cy],
          [rw - 8 + topX * 0.4, shY],
          [topX + 13, shY - 3],
        ],
        C.gold3,
      );
      /* bell lip + bands */
      b.rect(lw - 3, -25 + cy, 50, 5, C.gold2);
      b.rect(lw - 3, -25 + cy, 50, 1, C.gold0);
      b.rect(lw - 3, -21 + cy, 50, 1, C.gold3);
      for (i = 0; i < 6; i++) b.px(lw + i * 9 + 1, -23 + cy, C.gold0);
      var by1 = -52 + cy;
      b.rect(lw + 5 + topX * 0.3, by1, 34, 3, C.gold2);
      b.rect(lw + 5 + topX * 0.3, by1, 34, 1, C.gold0);
      b.rect(lw + 5 + topX * 0.3, by1 + 2, 34, 1, C.gold3);
      /* chest window with pendulum */
      var wx = topX * 0.3,
        wTop = -49 + cy,
        wBot = -29 + cy;
      b.rect(wx - 8, wTop - 1, 17, wBot - wTop + 3, C.gold3);
      b.ell(wx + 0.5, wTop + 1, 8, 6, C.gold3);
      b.rect(wx - 6, wTop, 13, wBot - wTop + 1, C.ink);
      b.ell(wx + 0.5, wTop + 1, 6.4, 5, C.ink);
      b.rect(wx - 5, wTop + 1, 11, wBot - wTop - 1, C.n1);
      b.ell(wx + 0.5, wTop + 1.5, 5.4, 4.2, C.n1);
      if (P.glow > 0.3) {
        b.rect(wx - 5, wBot - 6, 11, 6, C.red3);
        b.rect(wx - 5, wBot - 3, 11, 3, C.red2);
      }
      var pvx = wx + 0.5,
        pvy = wTop - 1,
        pwx = pvx + P.sw * 4.5,
        pwy = wBot - 5;
      b.line(pvx, pvy, pwx, pwy, C.steel1, 1);
      b.ell(pwx, pwy, 3, 3, P.glow > 0.6 ? C.red1 : C.gold1);
      b.ell(pwx - 0.5, pwy - 0.5, 1.5, 1.5, P.glow > 0.6 ? C.red0 : C.gold0);
      b.px(pvx, pvy, C.gold0);
      /* cracks */
      if (P.crack > 0) {
        var n = Math.round(P.crack * 6),
          cr = [
            [0, -60],
            [-3, -55],
            [1, -50],
            [-2, -44],
            [2, -38],
            [-1, -32],
            [3, -26],
          ];
        for (i = 0; i < n && i < cr.length - 1; i++) {
          b.line(
            cr[i][0] + wx + 9,
            cr[i][1] + cy,
            cr[i + 1][0] + wx + 9,
            cr[i + 1][1] + cy,
            C.ink,
            1,
          );
          if (i % 2) b.px(cr[i][0] + wx + 10, cr[i][1] + cy, C.white);
        }
        for (i = 0; i < n; i++) b.px(-18 + i * 3, -30 + cy - (i % 3) * 5, C.ink);
      }
      /* shoulders */
      b.ellS(lw + 3 + lean * 0.7, shY + 1, 10.5, 8.5, BR);
      b.ellS(rw - 3 + lean * 0.5, shY + 1, 9.5, 8, BR);
      for (i = 0; i < 4; i++) {
        b.px(lw - 1 + lean * 0.7 + i * 3, shY - 8 + (i === 1 || i === 2 ? -1 : 0), C.gold0);
      }
      b.rect(lw - 6 + lean * 0.7, shY - 7, 3, 4, C.steel1);
      b.px(lw - 5 + lean * 0.7, shY - 9, C.steel0); /* spike */
      b.rect(rw - 1 + lean * 0.5, shY - 6, 3, 3, C.steel2);
      b.px(rw + lean * 0.5, shY - 8, C.steel1);
      /* head */
      var hx = topX - 1 + P.hdx,
        hy = shY - 18 + P.hdy + (P.dead || 0) * 0;
      b.rect(hx - 5, hy + 7, 11, 5, C.steel3); /* neck */
      /* horns */
      b.poly(
        [
          [hx - 8, hy - 6],
          [hx - 12, hy - 14],
          [hx - 17, hy - 20],
          [hx - 14, hy - 12],
          [hx - 11, hy - 5],
        ],
        C.steel2,
      );
      b.poly(
        [
          [hx + 8, hy - 6],
          [hx + 12, hy - 12],
          [hx + 15, hy - 17],
          [hx + 13, hy - 10],
          [hx + 10, hy - 4],
        ],
        C.steel3,
      );
      b.px(hx - 16, hy - 19, C.steel0);
      b.px(hx - 13, hy - 13, C.steel1);
      /* helm: angular, heavy brow, deep visor */
      var hp = [
        [hx - 12, hy + 3],
        [hx - 10, hy - 8],
        [hx + 10, hy - 8],
        [hx + 12, hy + 3],
        [hx + 8, hy + 11],
        [hx - 8, hy + 11],
      ];
      b.poly(hp, C.steel3);
      b.poly(
        [
          [hx - 11, hy + 2],
          [hx - 9, hy - 7],
          [hx + 9, hy - 7],
          [hx + 10, hy + 2],
          [hx + 7, hy + 10],
          [hx - 7, hy + 10],
        ],
        C.steel2,
      );
      b.poly(
        [
          [hx - 11, hy + 2],
          [hx - 9, hy - 7],
          [hx - 1, hy - 7],
          [hx - 3, hy + 9],
          [hx - 7, hy + 10],
        ],
        C.steel1,
      );
      b.poly(
        [
          [hx - 12, hy - 3],
          [hx + 9, hy - 1],
          [hx + 10, hy + 3],
          [hx - 12, hy + 3],
        ],
        C.ink,
      );
      b.line(hx - 12, hy - 5, hx + 8, hy - 2, C.steel3, 2);
      var eyeOn = !(P.dead > 0.1 || P.dizzy),
        ey = hy + 0.5 + Math.round(P.ey * 1.5),
        exx = hx - 10 + Math.round((P.ex + 1) * 0.5);
      if (eyeOn) {
        var hot = P.glow > 0.55,
          ec = hot ? C.red0 : C.gold0;
        b.rect(exx - 1, ey - 1, 8, 3, hot ? C.red2 : C.gold3);
        b.rect(exx, ey - 0.5, 6, 2, ec);
        b.px(exx, ey, C.white);
        b.px(exx + 1, ey - 1, C.white);
        b.rect(exx + 7, ey, 5, 1, hot ? C.red1 : C.gold1);
        if (hot) {
          b.px(exx - 2, ey - 2, C.red1);
          b.px(exx - 3, ey, C.red2);
          b.px(exx - 2, ey + 2, C.red2);
        }
      } else {
        b.px(exx + 1, ey - 1, C.n3);
        b.px(exx + 3, ey + 1, C.n3);
        b.px(exx + 3, ey - 1, C.n3);
        b.px(exx + 1, ey + 1, C.n3);
        b.px(exx + 7, ey - 1, C.n3);
        b.px(exx + 9, ey + 1, C.n3);
      }
      b.rect(hx - 10, hy + 5, 20, 1, C.steel3);
      for (i = 0; i < 5; i++) b.rect(hx - 8 + i * 4, hy + 6, 2, 4, C.ink);
      b.rect(hx - 1, hy - 8, 2, 5, C.steel1);
      /* crown with count-in lamps */
      b.rect(hx - 11, hy - 11, 22, 3, C.gold2);
      b.rect(hx - 11, hy - 11, 22, 1, C.gold0);
      b.rect(hx - 11, hy - 9, 22, 1, C.gold3);
      var lamp = [hx - 9.5, hx - 3.5, hx + 2.5, hx + 8.5];
      for (i = 0; i < 4; i++) {
        var lx = lamp[i],
          lit = P.cnt > i,
          ly = hy - 17 - (i === 1 || i === 2 ? 1 : 0);
        b.rect(lx + 0.5, ly + 3, 1, 4, C.gold3);
        b.rect(lx - 1, ly - 2, 4, 5, C.ink);
        if (lit) {
          b.rect(lx - 1, ly - 2, 4, 5, C.gold1);
          b.rect(lx, ly - 1, 2, 3, C.gold0);
          b.px(lx, ly - 1, C.white);
          b.px(lx - 2, ly, C.gold1);
          b.px(lx + 3, ly, C.gold1);
          b.px(lx + 0.5, ly - 3, C.gold1);
          if (P.cnt === 4) {
            b.px(lx - 3, ly - 1, C.red0);
            b.px(lx + 4, ly - 1, C.red0);
            b.px(lx + 0.5, ly - 4, C.red0);
          }
        } else {
          b.rect(lx, ly - 1, 2, 3, C.n3);
          b.px(lx, ly - 1, C.n4);
        }
      }

      /* dizzy stars */
      if (P.dizzy) {
        for (i = 0; i < 3; i++) {
          var a = (i / 3) * 6.28 + P.sw * 1.2;
          var sx = hx + Math.cos(a) * 12,
            sy = hy - 20 + Math.sin(a) * 2.5;
          b.rect(sx, sy, 2, 2, C.gold0);
          b.px(sx - 1, sy + 0.5, C.gold1);
          b.px(sx + 2, sy + 0.5, C.gold1);
          b.px(sx + 0.5, sy - 1, C.white);
        }
      }
      /* near arm + pendulum hammer */
      var sh = [lw + 4 + lean * 0.7, shY + 4],
        el = ik(sh[0], sh[1], P.H[0] + 1, P.H[1], 15, 15, -1);
      if (P.sm > 0) smearArc(b, sh[0] - 4, sh[1] + 2, 46, -150, 55, 7, C.white, C.gold0);
      var rodA = P.H,
        wt = P.W;
      var dx = wt[0] - rodA[0],
        dy = wt[1] - rodA[1],
        L = Math.sqrt(dx * dx + dy * dy) || 1,
        ux = dx / L,
        uy = dy / L;
      b.line(rodA[0] - ux * 5, rodA[1] - uy * 5, wt[0], wt[1], C.steel3, 5);
      b.line(rodA[0] - ux * 5 - 0.6, rodA[1] - uy * 5 - 0.6, wt[0] - 0.6, wt[1] - 0.6, C.steel1, 2);
      for (i = 1; i < 5; i++) {
        var t = i / 5;
        b.rect(rodA[0] + dx * t - 2, rodA[1] + dy * t - 2, 4, 3, i % 2 ? C.gold2 : C.steel2);
      }
      var big = P.glow > 0.8 ? 1 : 0;
      b.ell(wt[0], wt[1], 13, 12.5, C.ink);
      b.ellS(wt[0], wt[1], 12, 11.5, BR);
      b.ell(wt[0] + 0.5, wt[1] + 0.5, 6.3, 6, C.gold3);
      b.ellS(wt[0], wt[1], 5.5, 5.3, [C.steel1, C.steel2, C.steel3, C.n1]);
      b.ell(wt[0], wt[1], 2.8, 2.8, big ? C.red1 : C.gold2);
      b.ell(wt[0] - 0.4, wt[1] - 0.4, 1.4, 1.4, big ? C.red0 : C.gold0);
      b.px(wt[0] - 1, wt[1] - 1, C.white);
      for (i = 0; i < 8; i++) {
        var aa = (i * Math.PI) / 4;
        b.px(wt[0] + Math.cos(aa) * 9.8, wt[1] + Math.sin(aa) * 9.4, i % 2 ? C.gold3 : C.gold0);
      }
      b.limb(sh[0], sh[1], el[0], el[1], 7, DK);
      b.limb(el[0], el[1], el[2], el[3], 7, DK);
      b.rect(el[2] - 3, el[3] - 4, 8, 3, C.gold1);
      b.ellS(el[2], el[3], 5, 5, BR);
    }
    function meta(P) {
      return {
        tipX: P.W[0],
        tipY: P.W[1],
        hitX: -56,
        hitY: -4,
        headY: -96 + P.cy,
        eyeX: P.lean * 0.55 - 10,
        eyeY: -80 + P.cy,
      };
    }
    BOSSES.warden = { params: params, draw: draw, meta: meta, shadow: 44 };
    BOSSES.gate = BOSSES.warden;
  })();
  function bossSprite(name, pose, p, beat, count, aim, bi, flash) {
    if (pose === "recoil") pose = "recover";
    var B = BOSSES[name];
    var dyn = pose === "idle" || pose === "countin" || pose === "stagger" || pose === "defeat";
    var pq = pose === "idle" || pose === "countin" ? 0 : q(p, 12);
    var bq = dyn || pose === "windup" ? Math.round((beat || 0) * 12) % 12 : 0;
    if (pose === "windup") bq = Math.round((beat || 0) * 4) % 4;
    var cq = clamp(Math.round(count || 0), 0, 4);
    var ax = aim && aim.x != null ? clamp(aim.x, -1, 1) : -1,
      ay = aim && aim.y != null ? clamp(aim.y, -1, 1) : 0;
    var axq = Math.round(ax * 2) / 2,
      ayq = Math.round(ay * 2) / 2,
      biq = (bi || 0) & 1;
    var fq = flash >= 0.75 ? 1 : flash >= 0.3 ? 0.4 : 0;
    var key =
      "b|" +
      name +
      "|" +
      pose +
      "|" +
      pq +
      "|" +
      bq +
      "|" +
      cq +
      "|" +
      axq +
      "|" +
      ayq +
      "|" +
      biq +
      "|" +
      fq;
    var e = CACHE[key];
    if (!e) {
      var P = B.params(
        pose,
        pq / 12,
        pose === "windup" ? bq / 4 : bq / 12,
        cq,
        { x: axq, y: ayq },
        biq,
      );
      var b = new Buf(BOSS.w, BOSS.h, BOSS.ax, BOSS.ay);
      B.draw(b, P, pose);
      b.outline(C.ink);
      e = CACHE[key] = { cv: toCanvas(b, fq) };
    }
    return e.cv;
  }
  /* ---- BOSS 2 · THE LANTERN MOTH (id 'moth'): wide low butterfly silhouette, flapping on the pulse, glowing segmented abdomen
   = count-in, forelegs/eyes aim at target, dives to slash. Hover height ~46px; shadow on ground. ---- */
  (function () {
    var MAG = [C.mag0, C.mag1, C.mag2, C.mag3],
      FUR = [C.bone0, C.bone1, C.bone2, C.brn1];
    var base = { bx: 0, by: 0, L: 0.25, fl: 0, glow: 0.15, ant: 0, dead: 0, dizzy: 0, eyeShut: 0 };
    function K(o) {
      return mixO(base, o, 1);
    }
    var kf = {
      idle: base,
      countin: K({ L: 0.55, by: 2, glow: 0.4 }),
      wind: K({ bx: 10, by: -8, L: 1, fl: -1, glow: 1, ant: 1 }),
      hit: K({ bx: -12, by: 11, L: 0.75, fl: 1, glow: 1, ant: -1 }),
      hurt: K({ bx: 9, by: -3, L: 0.9, fl: -0.4, glow: 0, eyeShut: 1 }),
      stagger: K({ bx: 2, by: 26, L: -0.7, fl: 0, glow: 0, ant: -1, dizzy: 1 }),
      dead: K({ bx: 4, by: 42, L: -0.25, fl: 0, glow: 0, ant: -1, dead: 1, eyeShut: 1 }),
    };
    function params(pose, p, beat, count, aim, bi) {
      var o,
        ay = aim && aim.y != null ? aim.y : 0,
        ax = aim && aim.x != null ? aim.x : -1;
      p = clamp(p || 0, 0, 1);
      var flap = -Math.cos(beat * Math.PI * 2);
      if (pose === "idle") {
        o = mixO(base, {}, 0);
        o.L = 0.15 + flap * 0.75;
        o.by = flap * 2.5;
        o.ant = Math.sin(beat * Math.PI * 2) * 0.5;
        o.glow = 0.15 + 0.25 * Math.max(0, 1 - beat * 3);
      } else if (pose === "countin") {
        o = mixO(base, kf.countin, 1);
        o.L = 0.45 + flap * 0.4;
        o.by = 2 + flap * 2;
        o.glow = 0.25 + count * 0.15;
      } else if (pose === "windup") {
        var from = mixO(base, kf.countin, 1);
        from.L = 0.5;
        o = mixO(from, kf.wind, eIn(p));
        o.L += Math.sin(beat * Math.PI * 2) * 0.1 * (1 - p);
      } else if (pose === "impact") {
        var over = mixO(kf.wind, kf.hit, 1.1);
        o = mixO(over, kf.hit, eOut(clamp(p * 3, 0, 1)));
        o.sm = p < 0.45 ? 1 - p / 0.45 : 0;
      } else if (pose === "recoil" || pose === "recover") {
        o = mixO(kf.hit, base, eIO(p));
        o.L += Math.sin(p * 9) * 0.15 * p;
      } else if (pose === "hurt") o = mixO(kf.hurt, base, eOut(p));
      else if (pose === "stagger") {
        o = mixO(base, kf.stagger, eOut(clamp(p * 3, 0, 1)));
        o.L += -0.15 + Math.sin(beat * Math.PI * 4) * 0.3;
      } else if (pose === "defeat") {
        o = mixO(base, kf.dead, eIn(p));
        o.L = lerp(0.15, -0.25, eOut(p));
        o.dead = p;
        o.glow = 0;
      } else o = mixO(base, {}, 0);
      o.ex = clamp(ax, -1, 1);
      o.ey = clamp(ay, -1, 1);
      o.cnt = pose === "countin" ? count : pose === "windup" ? 4 : 0;
      o.sm = o.sm || 0;
      return o;
    }
    var WING = [
      [26, 0.3],
      [24, 0.7],
      [14, 0.95],
      [3, 1.0],
      [-6, 0.9],
      [-12, 0.97],
      [-22, 0.78],
      [-30, 0.84],
      [-40, 0.62],
      [-50, 0.52],
      [-58, 0.3],
      [-64, 0.14],
    ];
    var HIND = [
      [18, 0.4],
      [6, 0.78],
      [-6, 0.92],
      [-18, 0.8],
      [-30, 1.3],
      [-36, 0.9],
      [-48, 0.74],
      [-58, 0.5],
      [-66, 0.2],
    ];
    function wingPts(px, py, th, R, tbl, sgn) {
      return tbl.map(function (t) {
        var a = ((th + sgn * t[0]) * Math.PI) / 180;
        return [px + Math.cos(a) * R * t[1], Math.min(-1, py + Math.sin(a) * R * t[1])];
      });
    }
    function wing(b, px, py, th, R, tbl, sgn, spots, dark) {
      var pts = wingPts(px, py, th, R, tbl, sgn);
      pts = [[px, py]].concat(pts);
      b.poly(pts, dark ? C.mag3 : C.mag2);
      var inner = pts.map(function (p, i) {
        return i === 0 ? p : [px + (p[0] - px) * 0.86, py + (p[1] - py) * 0.86];
      });
      b.poly(inner, dark ? C.mag2 : C.mag1);
      var inner2 = pts.map(function (p, i) {
        return i === 0 ? p : [px + (p[0] - px) * 0.55, py + (p[1] - py) * 0.55];
      });
      b.poly(inner2, dark ? C.mag1 : C.mag0);
      for (var i = 2; i < pts.length - 1; i += 2)
        b.line(px, py, px + (pts[i][0] - px) * 0.9, py + (pts[i][1] - py) * 0.9, C.mag3, 1);
      for (i = 1; i < pts.length - 1; i++) {
        b.px(pts[i][0], pts[i][1], C.mag0);
      }
      for (var j = 0; j < pts.length - 1; j += 1) {
        var m = [(pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2];
        b.px(px + (m[0] - px) * 0.93, py + (m[1] - py) * 0.93, C.bone0);
      }
      if (spots) {
        var a = ((th + sgn * 8) * Math.PI) / 180,
          sx = px + Math.cos(a) * R * 0.66,
          sy = py + Math.sin(a) * R * 0.66;
        b.ell(sx, sy, 6.5, 6.5, C.mag3);
        b.ell(sx, sy, 5.4, 5.4, C.gold1);
        b.ell(sx, sy, 4, 4, C.red1);
        b.ell(sx, sy, 2.6, 2.6, C.ink);
        b.px(sx - 1, sy - 1, C.white);
        b.px(sx + 1, sy + 1, C.teal0);
        var a2 = ((th - sgn * 30) * Math.PI) / 180,
          qx = px + Math.cos(a2) * R * 0.5,
          qy = py + Math.sin(a2) * R * 0.5;
        b.ell(qx, qy, 2.5, 2.5, C.mag3);
        b.ell(qx, qy, 1.6, 1.6, C.gold0);
      }
    }
    function hash(x, y) {
      return ((x * 73856093) ^ (y * 19349663)) & 255;
    }
    function fuzzEll(b, cx, cy, rx, ry) {
      b.ellS(cx, cy, rx, ry, FUR);
      for (var a = 0; a < 20; a++) {
        var t = (a / 20) * 6.283,
          x = cx + Math.cos(t) * (rx + 0.6),
          y = cy + Math.sin(t) * (ry + 0.6);
        if (hash(Math.round(x), Math.round(y)) < 150) b.px(x, y, C.bone1);
      }
    }
    function antenna(b, hx, hy, dir, sway) {
      var pts = [
        [hx, hy],
        [hx - 4 * dir, hy - 7],
        [hx - 10 * dir - sway * 2, hy - 13 - sway],
        [hx - 18 * dir - sway * 5, hy - 16 - sway * 2 + sway * 3],
      ];
      for (var i = 0; i < 3; i++)
        b.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], C.mag3, 1);
      for (i = 1; i < 4; i++) {
        var p = pts[i];
        b.line(p[0], p[1], p[0] - 2 * dir, p[1] - 3, C.mag1, 1);
        b.line(p[0], p[1], p[0] + 2 * dir, p[1] - 2, C.mag1, 1);
      }
      b.px(pts[3][0] - 1, pts[3][1] - 1, C.mag0);
    }
    function draw(b, P, pose) {
      var cx = P.bx,
        cy = -50 + P.by,
        i;
      var Lw = P.L * 52,
        R = 56;
      /* hindwings (behind, with tails) */
      wing(b, cx - 4, cy + 4, 180 + P.L * 25 - 38, R * 0.72, HIND, 1, false, true);
      wing(b, cx + 4, cy + 4, -P.L * 25 + 38, R * 0.72, HIND, -1, false, true);
      /* forewings */
      wing(b, cx - 5, cy - 3, 180 + P.L * 52, R, WING, 1, true, false);
      wing(b, cx + 5, cy - 3, -P.L * 52, R, WING, -1, true, false);
      /* abdomen: segments hang to the right/back, count lights from top */
      var seg = [
        [cx + 3, cy + 9, 5.5, 6],
        [cx + 5, cy + 17, 5, 5.5],
        [cx + 6, cy + 24, 4.4, 5],
        [cx + 6, cy + 30, 3.8, 4.4],
      ];
      for (i = 0; i < 4; i++) {
        var lit = P.cnt > i,
          s = seg[i];
        b.ellS(s[0], s[1], s[2], s[3], FUR);
        b.rect(s[0] - s[2] + 1, s[1] + s[3] - 1.5, s[2] * 2 - 1, 1, C.brn1);
        if (lit) {
          b.ell(s[0], s[1], s[2] - 2, s[3] - 2, C.gold1);
          b.ell(s[0], s[1] - 0.5, s[2] - 3.4, s[3] - 3.4, C.gold0);
          b.px(s[0] - 1, s[1] - 1, C.white);
          if (P.cnt === 4) {
            b.px(s[0] - s[2] - 1, s[1], C.red0);
            b.px(s[0] + s[2] + 1, s[1], C.red0);
          }
        } else {
          b.rect(s[0] - 1, s[1] - 1, 3, 2, C.mag3);
          b.px(s[0] - 1, s[1] - 1, C.mag2);
        }
      }
      /* lantern lure: stalk forward-down from abdomen tip, big glowing bulb */
      var lx = cx - 6,
        ly = cy + 38;
      b.line(seg[3][0], seg[3][1] + 4, lx + 1, ly - 3, C.mag3, 1);
      b.line(seg[3][0] - 0.5, seg[3][1] + 4, lx + 1, ly - 4, C.mag1, 1);
      var gr = 4.2 + P.glow * 3;
      if (P.glow > 0.35) b.ell(lx, ly, gr + 3, gr + 3, C.teal3);
      b.ell(lx, ly, gr + 1, gr + 1, C.teal2);
      b.ell(lx, ly, gr, gr, C.teal1);
      b.ell(lx - 0.5, ly - 0.5, gr * 0.62, gr * 0.62, C.teal0);
      b.px(lx - 1, ly - 1, C.white);
      b.px(lx - 2, ly - 1, C.white);
      b.rect(lx - 3, ly - gr - 3, 7, 2, C.gold2);
      b.rect(lx - 2, ly - gr - 4, 5, 1, C.gold1);
      if (P.glow > 0.7) {
        b.px(lx - gr - 5, ly, C.teal0);
        b.px(lx + gr + 5, ly, C.teal0);
        b.px(lx, ly + gr + 5, C.teal0);
        b.px(lx + gr + 3, ly + gr + 3, C.white);
        b.px(lx - gr - 3, ly + gr + 3, C.white);
      }
      /* thorax */
      fuzzEll(b, cx, cy, 8.5, 11);
      /* legs: forelegs reach toward target */
      var aimY = P.ey * 7,
        rest = [
          [cx - 7, cy + 17],
          [cx - 2, cy + 21],
        ];
      var reach = [
        cx - 6 + (-46 - cx + 6) * Math.max(0, P.fl),
        cy + 18 + (-12 + aimY * 0.6 - (cy + 18)) * Math.max(0, P.fl),
      ];
      var cock = [cx - 4, cy - 20 + (P.fl < 0 ? 0 : 0)];
      var tgt =
        P.fl < 0
          ? [cx - 12 + P.fl * 6, cy - 4 + P.fl * 14]
          : [lerp(rest[0][0], reach[0], P.fl), lerp(rest[0][1], reach[1], P.fl)];
      var el = ik(cx - 5, cy + 5, tgt[0], tgt[1], 11, 11, P.fl > 0.5 ? 1 : -1);
      b.limb(cx - 5, cy + 5, el[0], el[1], 4, [C.bone0, C.bone1, C.brn1]);
      b.limb(el[0], el[1], el[2], el[3], 3, [C.bone0, C.bone1, C.brn1]);
      b.poly(
        [
          [el[2] - 1, el[3] - 3],
          [el[2] - 5, el[3] + 1],
          [el[2] - 2, el[3] + 6],
          [el[2] + 1, el[3] + 2],
        ],
        C.bone0,
      );
      b.px(el[2] - 5, el[3] + 1, C.ink);
      b.px(el[2] - 3, el[3] + 3, C.white);
      var el2 = ik(cx + 5, cy + 6, cx + 12, cy + 22, 8, 8, 1);
      b.limb(cx + 5, cy + 6, el2[0], el2[1], 2, [C.bone0, C.bone1, C.brn1]);
      b.limb(el2[0], el2[1], el2[2], el2[3], 2, [C.bone0, C.bone1, C.brn1]);
      var el3 = ik(cx + 1, cy + 8, cx - 4 + P.fl * -3, cy + 24, 8, 8, -1);
      b.limb(cx + 1, cy + 8, el3[0], el3[1], 2, [C.bone0, C.bone1, C.brn1]);
      b.limb(el3[0], el3[1], el3[2], el3[3], 2, [C.bone0, C.bone1, C.brn1]);
      /* head */
      var hx = cx - 8 + P.ex * -1 * 0,
        hy = cy - 11 + Math.round(P.ey * 1);
      b.ell(hx, hy, 8, 6.5, C.mag3);
      fuzzEll(b, hx, hy + 0.5, 7, 5.8);
      var ex = hx - 3 + Math.round(P.ex * 0.5),
        ey = hy - 0.5 + Math.round(P.ey * 1.2);
      var hot = P.glow > 0.55;
      if (!P.eyeShut) {
        b.ell(ex, ey, 4.6, 4.2, C.ink);
        b.ell(ex, ey, 4, 3.6, hot ? C.red1 : C.gold1);
        b.ell(ex - 0.5, ey - 0.4, 2.6, 2.2, hot ? C.red0 : C.gold0);
        b.rect(ex - 0.5 + Math.round(P.ex * -0.5), ey - 3, 1, 6, C.ink);
        b.px(ex - 2, ey - 2, C.white);
        b.ell(ex + 7, ey + 0.5, 3.1, 3, C.ink);
        b.ell(ex + 7, ey + 0.5, 2.5, 2.4, hot ? C.red1 : C.gold1);
        b.px(ex + 6, ey - 0.5, C.white);
      } else {
        b.rect(ex - 3, ey, 6, 1, C.ink);
        b.rect(ex + 4, ey + 0.5, 3, 1, C.ink);
        if (P.dead > 0.3) {
          b.px(ex - 2, ey - 1, C.n3);
          b.px(ex, ey + 1, C.n3);
          b.px(ex - 2, ey + 1, C.n3);
          b.px(ex, ey - 1, C.n3);
        }
      }
      b.poly(
        [
          [hx - 8, hy + 2],
          [hx - 14, hy + 6],
          [hx - 9, hy + 5],
        ],
        C.bone1,
      );
      antenna(b, hx - 3, hy - 5, 1, P.ant + Math.sin(P.by) * 0.3);
      antenna(b, hx + 3, hy - 6, -1, P.ant);
      if (P.dizzy) {
        for (i = 0; i < 3; i++) {
          var a = (i / 3) * 6.283 + P.L,
            sx = hx + Math.cos(a) * 13,
            sy = hy - 14 + Math.sin(a) * 3;
          b.rect(sx, sy, 2, 2, C.gold0);
          b.px(sx - 1, sy + 0.5, C.gold1);
          b.px(sx + 2, sy + 0.5, C.gold1);
          b.px(sx + 0.5, sy - 1, C.white);
        }
      }
      if (P.sm > 0) smearArc(b, cx - 22, cy - 24, 40, 40, 150, 10, C.white, C.mag0);
    }
    function meta(P) {
      return {
        tipX: -46,
        tipY: -12,
        hitX: -46,
        hitY: -14,
        headY: -66 + P.by,
        eyeX: P.bx - 11,
        eyeY: -61 + P.by,
      };
    }
    BOSSES.moth = { params: params, draw: draw, meta: meta, shadow: 36 };
  })();
  /* ---------- 3x5 pixel font ---------- */
  var FONT = {};
  (function () {
    var rows = {
      A: "010101111101101",
      B: "110101110101110",
      C: "011100100100011",
      D: "110101101101110",
      E: "111100110100111",
      F: "111100110100100",
      G: "011100101101011",
      H: "101101111101101",
      I: "111010010010111",
      J: "001001001101010",
      K: "101101110101101",
      L: "100100100100111",
      M: "101111111101101",
      N: "110101101101101",
      O: "010101101101010",
      P: "110101110100100",
      Q: "010101101110011",
      R: "110101110101101",
      S: "011100010001110",
      T: "111010010010010",
      U: "101101101101111",
      V: "101101101101010",
      W: "101101111111101",
      X: "101101010101101",
      Y: "101101010010010",
      Z: "111001010100111",
      0: "111101101101111",
      1: "010110010010111",
      2: "110001010100111",
      3: "110001010001110",
      4: "101101111001001",
      5: "111100110001110",
      6: "011100111101111",
      7: "111001010010010",
      8: "111101111101111",
      9: "111101111001110",
      "+": "000010111010000",
      "-": "000000111000000",
      "!": "010010010000010",
      "?": "110001010000010",
      ":": "000010000010000",
      ".": "000000000000010",
      "/": "001001010100100",
      "<": "001010100010001",
      ">": "100010001010100",
      " ": "000000000000000",
      "%": "101001010100101",
      "*": "101010111010101",
      "(": "010100100100010",
      ")": "010001001001010",
      ",": "000000000010100",
      "'": "010010000000000",
      "=": "000111000111000",
      _: "000000000000111",
      "[": "110100100100110",
      "]": "011001001001011",
      ";": "000010000010100",
    };
    for (var k in rows) FONT[k] = rows[k];
  })();
  function textWidth(str) {
    return str.length * 4 - 1;
  }
  function drawText(ctx, str, x, y, o) {
    o = o || {};
    var s = o.scale || 1,
      col = o.color || PAL.bone0,
      ol = o.outline === false ? null : o.outlineColor || PAL.ink;
    str = String(str).toUpperCase();
    var w = textWidth(str),
      ax = o.align === "center" ? -Math.floor((w * s) / 2) : o.align === "right" ? -w * s : 0;
    var pass = ol
      ? [
          [ol, true],
          [col, false],
        ]
      : [[col, false]];
    for (var pi = 0; pi < pass.length; pi++) {
      ctx.fillStyle = pass[pi][0];
      for (var i = 0; i < str.length; i++) {
        var g = FONT[str[i]] || FONT["?"],
          gx = Math.round(x + ax + i * 4 * s);
        for (var j = 0; j < 15; j++)
          if (g[j] === "1") {
            var px = gx + (j % 3) * s,
              py = Math.round(y) + Math.floor(j / 3) * s;
            if (pass[pi][1]) {
              ctx.fillRect(px - s, py, s * 3, s);
              ctx.fillRect(px, py - s, s, s * 3);
            } else ctx.fillRect(px, py, s, s);
          }
      }
    }
  }

  /* ---------- ability glyphs: 16x16 art in a 20x20 cell (2px margin for halo/outline) ---------- */
  var GLYPH = { w: 20, h: 20, cx: 10, cy: 10 };
  var G = {};
  function gPlateRound(b) {
    b.ell(8, 8, 7.4, 7.4, C.bone1);
    b.ell(8, 8, 6.4, 6.4, C.n1);
    b.ell(8, 7.6, 6.4, 5.8, C.n2);
  }
  function gPlateShield(b) {
    b.poly(
      [
        [1, 2],
        [15, 2],
        [15, 9],
        [12, 13],
        [8, 16],
        [4, 13],
        [1, 9],
      ],
      C.gold2,
    );
    b.poly(
      [
        [2, 3],
        [14, 3],
        [14, 8.6],
        [11.4, 12],
        [8, 14.6],
        [4.6, 12],
        [2, 8.6],
      ],
      C.n1,
    );
    b.poly(
      [
        [2, 3],
        [14, 3],
        [14, 7],
        [2, 7],
      ],
      C.n2,
    );
    b.rect(2, 2, 12, 1, C.gold0);
  }
  G.maul = function (b) {
    gPlateRound(b);
    b.line(4.5, 12, 10, 6.5, C.brn0, 2);
    b.rr(10.5, 6, 6, 4, 45, C.steel1);
    b.rr(10.2, 5.7, 4, 2, 45, C.steel0);
    b.px(4, 12, C.gold1);
    b.px(5, 13, C.gold2);
  };
  G.blade = function (b) {
    gPlateRound(b);
    b.line(4, 12.5, 11.5, 5, C.steel0, 2);
    b.px(12, 4, C.steel0);
    b.px(12, 5, C.steel1);
    b.line(4, 9.5, 7, 12.5, C.gold1, 2);
    b.px(3, 13, C.brn1);
    b.px(4, 13, C.brn1);
  };
  G.staff = function (b) {
    gPlateRound(b);
    b.line(5, 13, 9.5, 4.5, C.brn0, 2);
    b.ell(11, 5.5, 2.6, 2.6, C.teal1);
    b.ell(10.6, 5, 1.2, 1.2, C.teal0);
    b.px(10, 4, C.white);
    b.rect(9, 2.5, 3, 1, C.gold1);
  };
  G.censer = function (b) {
    gPlateRound(b);
    b.line(8, 2.8, 8, 7, C.gold2, 1);
    b.ellS(8, 9.5, 3.1, 3.1, [C.gold0, C.gold1, C.gold2, C.gold3]);
    b.px(7, 9, C.ink);
    b.px(9, 10, C.ink);
    b.px(8, 11.5, C.ink);
    b.px(10, 4, C.bone0);
    b.px(11, 3, C.bone1);
  };
  G.bow = function (b) {
    gPlateRound(b);
    for (var i = 0; i <= 10; i++) {
      var v = -5 + i,
        u = 3 * (1 - (v / 5.5) * (v / 5.5));
      b.px(7 + u, 8 + v, C.brn0);
      b.px(7 + u - 1, 8 + v, C.brn1);
    }
    b.line(6, 3, 6, 13, C.bone0, 1);
    b.line(4, 8, 12, 8, C.steel0, 1);
    b.px(12, 8, C.white);
    b.px(11, 7, C.steel1);
    b.px(11, 9, C.steel1);
  };
  G.crossbow = function (b) {
    gPlateRound(b);
    b.line(3.5, 8.5, 11, 8.5, C.brn0, 2);
    b.line(10, 4, 10, 13, C.steel1, 1);
    b.px(11, 4, C.steel0);
    b.px(11, 12, C.steel0);
    b.line(6, 4.5, 6, 12.5, C.bone0, 1);
    b.line(5, 8, 13, 8, C.steel0, 1);
    b.px(13, 8, C.white);
  };
  G.ward = function (b) {
    gPlateShield(b);
    b.poly(
      [
        [4.5, 4.5],
        [11.5, 4.5],
        [11.5, 8.4],
        [8, 12.6],
        [4.5, 8.4],
      ],
      C.steel1,
    );
    b.poly(
      [
        [5.4, 5.4],
        [8, 5.4],
        [8, 11],
        [5.4, 8],
      ],
      C.steel0,
    );
    b.poly(
      [
        [8, 5.4],
        [10.6, 5.4],
        [10.6, 8],
        [8, 11],
      ],
      C.steel2,
    );
    b.px(8, 8, C.gold0);
  };
  G.heal = function (b) {
    gPlateShield(b);
    b.rect(6.5, 4.5, 3, 8, C.teal0);
    b.rect(4, 7, 8, 3, C.teal0);
    b.rect(7, 5, 2, 7, C.teal1);
    b.rect(4.5, 7.6, 7, 2, C.teal1);
    b.px(7, 7, C.white);
    b.px(11, 4, C.white);
    b.px(12, 5, C.teal0);
  };
  G.break = function (b) {
    gPlateShield(b);
    b.poly(
      [
        [4, 4.5],
        [8, 3.8],
        [12, 4.5],
        [11, 9],
        [8, 12.6],
        [5, 9],
      ],
      C.steel2,
    );
    b.line(8, 3.8, 7, 7, C.ink, 1);
    b.line(7, 7, 9, 9, C.ink, 1);
    b.line(9, 9, 8, 12.5, C.ink, 1);
    b.poly(
      [
        [7, 5],
        [9.5, 5],
        [8.3, 11.5],
      ],
      C.gold0,
    );
    b.px(8, 4, C.white);
    b.px(5, 10, C.red0);
    b.px(11, 10, C.red0);
  };
  G.target = function (b) {
    var c = C.white,
      d = C.gold1;
    function br(x, y, sx, sy) {
      b.rect(x, y, 4, 1, c);
      b.rect(x, y, 1, 4, c);
      b.px(x + sx * 1, y + sy * 1, d);
    }
    br(1, 1, 1, 1);
    b.rect(11, 1, 4, 1, c);
    b.rect(14, 1, 1, 4, c);
    b.rect(1, 14, 4, 1, c);
    b.rect(1, 11, 1, 4, c);
    b.rect(11, 14, 4, 1, c);
    b.rect(14, 11, 1, 4, c);
    b.rect(7, 7, 2, 2, d);
    b.px(7, 7, c);
  };
  G.you = function (b) {
    b.poly(
      [
        [1, 3],
        [15, 3],
        [8, 14],
      ],
      C.gold1,
    );
    b.poly(
      [
        [3, 4],
        [13, 4],
        [8, 12],
      ],
      C.gold0,
    );
    b.poly(
      [
        [5, 5],
        [11, 5],
        [8, 9.5],
      ],
      C.white,
    );
    b.rect(1, 2, 14, 1, C.gold2);
  };
  G.echo = function (b) {
    b.ell(4, 8, 1.8, 1.8, C.teal0);
    for (var r = 0; r < 3; r++) {
      var R = 4 + r * 3.4;
      for (var a = -45; a <= 45; a += 9) {
        var ra = (a * Math.PI) / 180;
        b.px(4 + Math.cos(ra) * R, 8 + Math.sin(ra) * R, r % 2 ? C.teal1 : C.teal0);
        b.px(4 + Math.cos(ra) * R, 8 + Math.sin(ra) * R + 1, r % 2 ? C.teal2 : C.teal1);
      }
    }
  };
  G.chain = function (b) {
    function link(x, y, w, h, c) {
      b.ell(x, y, w, h, c);
      b.ell(x, y, w - 1.6, h - 1.6, 0);
    }
    link(5.6, 8, 4.6, 3.4, C.steel1);
    link(10.4, 8, 4.6, 3.4, C.steel0);
    b.rect(7.6, 6.7, 1, 2.6, C.steel1);
  };
  G.cashout = function (b) {
    b.ellS(8, 8, 7, 7, [C.gold0, C.gold1, C.gold2, C.gold3]);
    b.ell(8, 8, 5, 5, C.gold1);
    b.ell(8, 7.6, 4.4, 4.2, C.gold0);
    b.poly(
      [
        [8, 3.5],
        [9.4, 7],
        [13, 7.2],
        [10.2, 9.4],
        [11.2, 12.8],
        [8, 10.8],
        [4.8, 12.8],
        [5.8, 9.4],
        [3, 7.2],
        [6.6, 7],
      ],
      C.white,
    );
    b.px(8, 8, C.gold1);
  };
  G.parry = function (b) {
    b.line(2, 2, 14, 14, C.steel0, 2);
    b.line(14, 2, 2, 14, C.steel1, 2);
    b.rect(7, 7, 2, 2, C.white);
    b.px(8, 1, C.gold0);
    b.px(8, 14, C.gold0);
    b.px(1, 8, C.gold0);
    b.px(14, 8, C.gold0);
    b.px(5, 5, C.gold1);
    b.px(10, 10, C.gold1);
  };
  G.late = function (b) {
    b.poly(
      [
        [3, 3],
        [8, 8],
        [3, 13],
        [3, 10.5],
        [5.4, 8],
        [3, 5.5],
      ],
      C.red0,
    );
    b.poly(
      [
        [8, 3],
        [13, 8],
        [8, 13],
        [8, 10.5],
        [10.4, 8],
        [8, 5.5],
      ],
      C.red1,
    );
    b.rect(14, 3, 1, 10, C.bone0);
  };
  G.early = function (b) {
    b.poly(
      [
        [13, 3],
        [8, 8],
        [13, 13],
        [13, 10.5],
        [10.6, 8],
        [13, 5.5],
      ],
      C.gold0,
    );
    b.poly(
      [
        [8, 3],
        [3, 8],
        [8, 13],
        [8, 10.5],
        [5.6, 8],
        [8, 5.5],
      ],
      C.gold1,
    );
    b.rect(1, 3, 1, 10, C.bone0);
  };
  var GLYPH_NAMES = Object.keys(G);
  function glyphSprite(name, variant) {
    var key = "g|" + name + "|" + variant,
      e = CACHE[key];
    if (e) return e;
    var b = new Buf(GLYPH.w, GLYPH.h, 2, 2);
    G[name](b);
    var sil = new Buf(GLYPH.w, GLYPH.h, 2, 2);
    sil.d = new Uint8Array(b.d);
    var out;
    if (variant === "hot") {
      b.outline(C.white, true);
      b.outline(C.ink);
    } else if (variant === "hit") {
      b.outline(C.gold0, true);
      b.outline(C.white);
      b.outline(C.ink);
    } else {
      b.outline(C.ink);
    }
    if (variant === "miss") {
      b.line(1, 1, 14, 14, C.ink, 3);
      b.line(14, 1, 1, 14, C.ink, 3);
      b.line(1, 1, 14, 14, C.red1, 1);
      b.line(14, 1, 1, 14, C.red1, 1);
      b.line(2, 1, 14, 13, C.red0, 1);
    }
    out = CACHE[key] = { cv: toCanvas(b, variant === "hit" ? 0.35 : 0) };
    return out;
  }
  /* ---------- procedural pixel fx (drawn straight to ctx at pixel granularity) ---------- */
  function fxPx(ctx, x, y, w, h, col, s) {
    ctx.fillStyle = col;
    ctx.fillRect(
      Math.round(x),
      Math.round(y),
      Math.max(1, Math.round(w * s)),
      Math.max(1, Math.round(h * s)),
    );
  }
  function drawFx(ctx, name, x, y, p, o) {
    o = o || {};
    var s = o.scale || 1,
      fl = o.flip ? -1 : 1;
    p = clamp(p, 0, 1);
    var Px = function (dx, dy, c, w, h) {
      fxPx(
        ctx,
        x + dx * fl * s - (fl < 0 ? ((w || 1) - 1) * s : 0),
        y + dy * s,
        w || 1,
        h || 1,
        c,
        s,
      );
    };
    var i, a, r;
    var pa = ctx.globalAlpha;
    if (name === "spark") {
      /* contact burst */
      var len = 3 + eOut(p) * 14,
        th = p < 0.5 ? 2 : 1,
        col = p < 0.25 ? PAL.white : p < 0.6 ? PAL.gold0 : PAL.gold1;
      for (i = 0; i < 8; i++) {
        a = (i * Math.PI) / 4 + 0.2;
        var L = len * (i % 2 ? 0.6 : 1),
          st = p * 5;
        for (var k = st; k < L; k += 1)
          Px(Math.cos(a) * k, Math.sin(a) * k, k > L * 0.7 ? PAL.gold1 : col, th, th);
      }
      if (p < 0.3) {
        Px(-3, -3, PAL.white, 6, 6);
        Px(-5, -1, PAL.white, 10, 2);
        Px(-1, -5, PAL.white, 2, 10);
      }
    } else if (name === "ring") {
      r = 3 + eOut(p) * 20;
      var n = Math.round(r * 5);
      for (i = 0; i < n; i++) {
        a = (i / n) * 6.283;
        if (i % 2 && p > 0.6) continue;
        Px(
          Math.cos(a) * r,
          Math.sin(a) * r,
          p < 0.5 ? PAL.white : PAL.steel1,
          p < 0.5 ? 3 : 2,
          p < 0.5 ? 3 : 2,
        );
      }
      if (p < 0.5) {
        r *= 0.7;
        for (i = 0; i < n; i++) {
          a = (i / n) * 6.283;
          if (i % 3) continue;
          Px(Math.cos(a) * r, Math.sin(a) * r, PAL.gold0);
        }
      }
    } else if (name === "shock") {
      /* ground ripple: flattened rings + debris */
      for (var ring = 0; ring < 2; ring++) {
        r = 4 + eOut(Math.max(0, p - ring * 0.12)) * 44;
        var nn = Math.round(r * 3);
        for (i = 0; i < nn; i++) {
          a = (i / nn) * 6.283;
          if (ring && i % 2) continue;
          var yy = Math.sin(a) * r * 0.22;
          if (p > 0.55 && i % 3 === 0) continue;
          Px(
            Math.cos(a) * r,
            yy,
            ring ? PAL.gold1 : p < 0.4 ? PAL.white : PAL.bone1,
            2,
            ring ? 1 : 2,
          );
        }
      }
      for (i = 0; i < 7; i++) {
        var dx = (i - 3) * 5,
          h = Math.sin(Math.min(1, p * 1.4) * 3.14) * (10 + ((i * 7) % 9));
        Px(dx * (0.6 + p), -h, i % 2 ? PAL.bone2 : PAL.bone1, 2, 2);
      }
    } else if (name === "dust") {
      for (i = 0; i < 6; i++) {
        var d = (i - 2.5) * 5 * (0.4 + p),
          up = Math.sin(p * 2.2) * (3 + (i % 3) * 2),
          sz = Math.max(1, Math.round((8 - p * 6.5) * (1 - (i % 2) * 0.3)));
        Px(d - 1, -up - sz - 1, PAL.ink, sz + 2, sz + 2);
        Px(d, -up - sz, i % 2 ? PAL.bone2 : PAL.bone1, sz, sz);
        if (sz > 2) Px(d, -up - sz, PAL.bone0, sz - 2, 1);
      }
    } else if (name === "heal") {
      for (i = 0; i < 7; i++) {
        var ph = (p + i * 0.137) % 1,
          hx = Math.sin(i * 2.1 + p * 5) * (6 + (i % 3) * 3),
          hy = -ph * 30 - (i % 2) * 4,
          c = i % 3 ? PAL.teal0 : PAL.white;
        if (p > 0.75 && i % 2) continue;
        if (i % 2 === 0) {
          Px(hx - 2, hy, c, 5, 1);
          Px(hx, hy - 2, c, 1, 5);
          Px(hx - 1, hy - 1, PAL.teal1, 3, 3);
          Px(hx - 2, hy, c, 5, 1);
          Px(hx, hy - 2, c, 1, 5);
        } else Px(hx, hy, PAL.teal1, 3, 3);
      }
      if (p < 0.4) {
        r = 4 + p * 30;
        for (i = 0; i < 24; i++) {
          a = (i / 24) * 6.283;
          Px(Math.cos(a) * r, Math.sin(a) * r * 0.4, PAL.teal0);
        }
      }
    } else if (name === "ward") {
      /* dome of shield facets */
      r = 11 + eOut(Math.min(1, p * 3)) * 5;
      var vis = p < 0.7 || Math.floor(p * 30) % 2;
      if (vis)
        for (i = 0; i <= 28; i++) {
          a = Math.PI + (i / 28) * Math.PI;
          var cx2 = Math.cos(a) * r,
            cy2 = Math.sin(a) * r * 1.15;
          Px(cx2, cy2 - 4, p < 0.3 ? PAL.white : PAL.gold0, 2, 2);
          if (i % 4 === 0) {
            Px(cx2 * 0.6, cy2 * 0.6 - 4, PAL.steel1);
          }
        }
      if (p < 0.5)
        for (i = 0; i < 5; i++) {
          Px(-r + (i * r) / 2, -4 - r * 0.8 * Math.sin((i / 4) * 3.14), PAL.steel0, 2, 2);
        }
    } else if (name === "arrow") {
      var dx2 = o.dx == null ? 90 : o.dx,
        dy2 = o.dy == null ? 0 : o.dy,
        t = eIn(p) * 0.35 + p * 0.65,
        ax = dx2 * t,
        ay = dy2 * t - Math.sin(t * 3.14) * 6;
      var ang = Math.atan2(dy2 * 0.1 - Math.cos(t * 3.14) * 6 * 0.1, dx2);
      for (i = 0; i < 12; i++)
        Px(
          ax - i * 2 * Math.cos(ang),
          ay - i * 2 * Math.sin(ang) - 0,
          i < 4 ? PAL.white : i < 8 ? PAL.leaf0 : PAL.leaf2,
          i < 6 ? 2 : 1,
          1,
        );
      Px(ax - 1, ay - 1, PAL.bone0, 12, 2);
      Px(ax + 8, ay - 2, PAL.steel0, 3, 4);
      Px(ax + 10, ay - 1, PAL.white, 3, 2);
      Px(ax - 12, ay - 3, PAL.red1, 3, 2);
      Px(ax - 12, ay + 1, PAL.red1, 3, 2);
    } else if (name === "echo") {
      for (i = 0; i < 3; i++) {
        var rr2 = 4 + eOut(clamp(p * 1.2 - i * 0.12, 0, 1)) * 24;
        if (p * 1.2 - i * 0.12 <= 0) continue;
        for (a = -0.9; a <= 0.9; a += 0.15)
          Px(
            Math.cos(a) * rr2,
            Math.sin(a) * rr2,
            i === 0 ? PAL.white : i === 1 ? PAL.teal0 : PAL.teal1,
            3,
            3,
          );
      }
    }
    ctx.globalAlpha = pa;
  }
  /* ---------- stages: 320x180 logical, layered, parallax-ready (static layers cached 352 wide: 16px margin each side) ---------- */
  var STAGE = { w: 320, h: 180, floorY: 132, margin: 16, lanes: [142, 152, 162], bossY: 152 };
  var STAGES = {};
  function sbuf() {
    return new Buf(352, 180, 16, 0);
  }
  function rnd(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function bandFill(b, y0, y1, cols, ditherH) {
    var n = cols.length,
      h = (y1 - y0) / n;
    for (var y = y0; y < y1; y++)
      for (var x = -16; x < 336; x++) {
        var f = (y - y0) / h,
          i = Math.min(n - 1, Math.floor(f)),
          fr = f - i,
          c = cols[i];
        if (
          i < n - 1 &&
          fr > 1 - ditherH / h &&
          dither(x + 16, y, (fr - (1 - ditherH / h)) / (ditherH / h))
        )
          c = cols[i + 1];
        b.px(x, y, c);
      }
  }
  function dither2(b, x0, y0, x1, y1, c, dens) {
    for (var y = y0; y < y1; y++)
      for (var x = x0; x < x1; x++) if (dither(x + 16, y, dens)) b.px(x, y, c);
  }
  function circ(b, cx, cy, r, c) {
    b.ell(cx, cy, r, r, c);
  }

  /* ===================== FOUNDRY (vs. Pendulum Warden) ===================== */
  STAGES.foundry = (function () {
    var S = {};
    S.sky = function () {
      var b = sbuf();
      bandFill(b, 0, 132, [C.n0, C.n1, C.n1, C.n2, C.red3, C.red2], 7);
      /* brick courses */
      for (var y = 6; y < 132; y += 8)
        for (var x = -16; x < 336; x++) {
          if (dither(x + 16, y, 0.35)) b.px(x, y, C.n0);
        }
      var r = rnd(7);
      for (var j = 0; j < 80; j++) {
        var bx = Math.floor(r() * 352) - 16,
          by = Math.floor(r() * 16) * 8 + 7;
        if (by < 124) {
          b.px(bx, by - 8, C.n0);
          b.px(bx, by - 9, C.n0);
        }
      }
      /* tall arched windows, lit */
      [
        [38, 40],
        [92, 40],
      ].forEach(function (w) {
        var x = w[0],
          y = w[1];
        b.rect(x - 11, y + 20, 22, 50, C.n0);
        b.ell(x, y + 20, 11, 20, C.n0);
        b.rect(x - 9, y + 20, 18, 48, C.gold3);
        b.ell(x, y + 20, 9, 17.5, C.gold3);
        b.rect(x - 8, y + 22, 16, 44, C.gold2);
        b.ell(x, y + 20, 8, 16, C.gold2);
        b.rect(x - 8, y + 44, 16, 22, C.red1);
        b.rect(x - 8, y + 56, 16, 10, C.red2);
        dither2(b, x - 8, y + 36, x + 8, y + 52, C.red1, 0.5);
        b.rect(x - 1, y + 4, 2, 64, C.n0);
        b.rect(x - 9, y + 36, 18, 2, C.n0);
        b.rect(x - 9, y + 54, 18, 2, C.n0);
        b.rect(x - 7, y + 24, 3, 8, C.gold1);
        b.px(x + 3, y + 28, C.gold0);
      });
      /* clock-rose window */
      var cx = 214,
        cy = 62;
      circ(b, cx, cy, 40, C.n0);
      circ(b, cx, cy, 38, C.gold3);
      circ(b, cx, cy, 35, C.gold2);
      circ(b, cx, cy, 32, C.n0);
      circ(b, cx, cy, 30, C.gold3);
      circ(b, cx, cy, 28, C.red2);
      circ(b, cx, cy, 20, C.red1);
      dither2(b, cx - 28, cy - 28, cx + 28, cy + 28, C.gold2, 0.0);
      for (var i = 0; i < 12; i++) {
        var a = (i * Math.PI) / 6;
        b.line(
          cx + Math.cos(a) * 12,
          cy + Math.sin(a) * 12,
          cx + Math.cos(a) * 28,
          cy + Math.sin(a) * 28,
          C.n0,
          2,
        );
        var tx = cx + Math.cos(a) * 31.5,
          ty = cy + Math.sin(a) * 31.5;
        b.rect(tx - 1, ty - 1, 3, 3, i % 3 === 0 ? C.gold0 : C.gold1);
      }
      circ(b, cx, cy, 11, C.gold3);
      circ(b, cx, cy, 9, C.gold1);
      circ(b, cx - 1, cy - 1, 6, C.gold0);
      dither2(b, cx - 20, cy - 20, cx + 20, cy + 20, C.red0, 0);
      return toCanvas(b);
    };
    S.far = function () {
      var b = sbuf(),
        r = rnd(11);
      /* furnace stacks on the horizon */
      var x = -16;
      while (x < 336) {
        var w = 14 + Math.floor(r() * 22),
          h = 18 + Math.floor(r() * 30),
          top = 132 - h;
        b.rect(x, top, w, h + 2, C.red3);
        b.rect(x, top, w, 1, C.red2);
        b.rect(x + w - 2, top, 2, h + 2, C.n1);
        if (r() > 0.4) {
          var cw = 4 + Math.floor(r() * 3);
          b.rect(x + 3, top - 12, cw, 12, C.red3);
          b.rect(x + 3, top - 12, cw, 1, C.red2);
          b.rect(x + 3 - 1, top - 13, cw + 2, 2, C.n1);
        }
        for (var k = 0; k < 3; k++)
          if (r() > 0.4) {
            b.rect(x + 2 + k * 5, top + 6 + (k % 2) * 6, 3, 4, C.gold1);
            b.px(x + 2 + k * 5, top + 6 + (k % 2) * 6, C.gold0);
          }
        b.rect(x + 2, 132 - 6, w - 4, 4, C.red1);
        b.rect(x + 3, 132 - 5, w - 6, 2, C.red0); /* furnace mouth */
        x += w + 2 + Math.floor(r() * 6);
      }
      /* smoke */
      for (var j = 0; j < 5; j++) {
        var sx = Math.floor(r() * 320),
          sy = 66 + Math.floor(r() * 30);
        dither2(b, sx, sy, sx + 26, sy + 10, C.n2, 0.4);
      }
      /* gantry */
      b.rect(-16, 84, 352, 2, C.n0);
      for (var gx = -16; gx < 336; gx += 12) {
        b.line(gx, 84, gx + 6, 96, C.n0, 1);
        b.line(gx + 6, 96, gx + 12, 84, C.n0, 1);
      }
      b.rect(-16, 96, 352, 1, C.n0);
      return toCanvas(b);
    };
    S.mid = function () {
      var b = sbuf();
      /* lintel with truss + hanging banners */
      b.rect(-16, 0, 352, 11, C.n0);
      b.rect(-16, 11, 352, 2, C.n2);
      b.rect(-16, 13, 352, 1, C.ink);
      for (var tx = -16; tx < 336; tx += 10) {
        b.line(tx, 11, tx + 5, 2, C.n1, 1);
        b.line(tx + 5, 2, tx + 10, 11, C.n1, 1);
      }
      [
        [112, 12, 24],
        [286 - 24, 12, 24],
      ].forEach(function (bn) {
        b.poly(
          [
            [bn[0], bn[1]],
            [bn[0] + 16, bn[1]],
            [bn[0] + 16, bn[1] + bn[2]],
            [bn[0] + 8, bn[1] + bn[2] - 6],
            [bn[0], bn[1] + bn[2]],
          ],
          C.red2,
        );
        b.rect(bn[0], bn[1], 16, 2, C.gold2);
        b.rect(bn[0] + 6, bn[1] + 6, 4, 8, C.gold1);
        b.px(bn[0] + 7, bn[1] + 8, C.gold0);
      });
      function column(x, w) {
        b.rect(x, 0, w, 132, C.n1);
        b.rect(x, 0, w, 132, C.n1);
        b.rect(x, 0, 3, 132, C.n3);
        b.rect(x + 3, 0, 4, 132, C.n2);
        b.rect(x + w - 5, 0, 5, 132, C.n0);
        for (var y = 10; y < 132; y += 20) {
          b.rect(x, y, w, 2, C.n0);
          b.rect(x, y + 2, 3, 1, C.n4);
        }
        b.rect(x - 4, 0, w + 8, 12, C.n2);
        b.rect(x - 4, 0, w + 8, 2, C.n4);
        b.rect(x - 4, 10, w + 8, 2, C.n0);
        b.rect(x - 5, 120, w + 10, 12, C.n2);
        b.rect(x - 5, 120, w + 10, 2, C.n4);
        b.rect(x - 5, 130, w + 10, 2, C.n0);
        dither2(b, x + 7, 12, x + w - 5, 120, C.n0, 0.18);
      }
      column(-2, 26);
      column(294, 26);
      /* pipes */
      b.rect(-16, 104, 352, 5, C.brn2);
      b.rect(-16, 104, 352, 1, C.brn0);
      b.rect(-16, 108, 352, 1, C.ink);
      for (var px = 40; px < 300; px += 70) {
        b.rect(px, 101, 5, 11, C.gold2);
        b.rect(px, 101, 5, 1, C.gold0);
        b.rect(px, 111, 5, 1, C.gold3);
        b.rect(px - 1, 99, 7, 2, C.gold3);
      }
      /* hanging lantern chains */
      [68, 258].forEach(function (x) {
        b.rect(x, 0, 1, 46, C.n0);
        for (var y = 2; y < 46; y += 3) b.px(x - 1, y, C.n3);
        b.rect(x - 5, 46, 11, 2, C.gold2);
        b.rect(x - 6, 48, 13, 12, C.gold3);
        b.rect(x - 5, 49, 11, 10, C.n0);
        b.rect(x - 4, 60, 9, 2, C.gold2);
        b.rect(x - 1, 62, 3, 3, C.gold3);
        b.rect(x - 6, 54, 1, 1, C.gold0);
      });
      /* chain swag & bell */
      return toCanvas(b);
    };
    S.floor = function () {
      var b = sbuf();
      b.rect(-16, 132, 352, 48, C.n1);
      for (var y = 132; y < 180; y++)
        for (var x = -16; x < 336; x++) {
          if (dither(x + 16, y, (y - 132) / 90)) b.px(x, y, C.n0);
        }
      /* perspective grid */
      var ys = [132, 135, 139, 145, 153, 164, 179];
      ys.forEach(function (y, i) {
        b.rect(-16, y, 352, 1, i === 0 ? C.n3 : C.n2);
      });
      for (var k = -9; k <= 9; k++) {
        var fx = 160 + k * 22,
          tx = 160 + k * 8;
        b.line(tx, 132, fx + k * 12, 180, C.n2, 1);
      }
      /* stage platform: brass-rimmed slab */
      b.poly(
        [
          [52, 138],
          [268, 138],
          [300, 176],
          [20, 176],
        ],
        C.n2,
      );
      b.poly(
        [
          [54, 139],
          [266, 139],
          [296, 174],
          [24, 174],
        ],
        C.n3,
      );
      b.poly(
        [
          [54, 139],
          [266, 139],
          [270, 146],
          [50, 146],
        ],
        C.n4,
      );
      for (var j = 0; j < 7; j++) {
        var ty = 146 + j * 4.2;
        b.rect(
          Math.round(lerp(50, 22, (ty - 139) / 36)),
          ty,
          Math.round(lerp(220, 276, (ty - 139) / 36)),
          1,
          C.n2,
        );
      }
      b.line(52, 138, 20, 176, C.gold1, 1);
      b.line(268, 138, 300, 176, C.gold1, 1);
      b.line(20, 176, 300, 176, C.gold2, 2);
      b.rect(52, 138, 216, 1, C.gold0);
      for (var m = 0; m < 9; m++) {
        var mx = 60 + m * 25;
        b.px(mx, 141, C.gold0);
      }
      dither2(b, 52, 150, 268, 174, C.n2, 0.12);
      return toCanvas(b);
    };
    S.front = function () {
      var b = sbuf(),
        r = rnd(3);
      /* big gear bottom-left */
      var gx = 6,
        gy = 192;
      for (var i = 0; i < 16; i++) {
        var a = (i * Math.PI) / 8;
        b.rr(gx + Math.cos(a) * 38, gy + Math.sin(a) * 38, 10, 7, (a * 180) / Math.PI, C.n0);
      }
      circ(b, gx, gy, 36, C.n0);
      circ(b, gx, gy, 30, C.n1);
      circ(b, gx, gy, 12, C.n0);
      circ(b, gx, gy, 6, C.n2);
      for (i = 0; i < 6; i++) {
        a = (i * Math.PI) / 3 + 0.3;
        b.line(
          gx + Math.cos(a) * 12,
          gy + Math.sin(a) * 12,
          gx + Math.cos(a) * 30,
          gy + Math.sin(a) * 30,
          C.n0,
          4,
        );
      }
      b.line(gx - 30, gy - 24, gx - 22, gy - 30, C.n3, 1);
      /* right valve + pipe */
      b.rect(300, 150, 30, 30, C.n0);
      b.rect(302, 152, 3, 28, C.n2);
      b.rect(296, 146, 38, 6, C.n0);
      b.rect(298, 147, 34, 1, C.n2);
      circ(b, 316, 168, 6, C.n1);
      b.rect(314, 160, 4, 16, C.n0);
      b.rect(308, 166, 16, 4, C.n0);
      /* top corner chains */
      for (i = 0; i < 4; i++) {
        b.rect(8 + i * 6, 0, 1, 12 + i * 8 - i * i, C.n0);
        b.rect(302 - i * 5, 0, 1, 10 + i * 9 - i, C.n0);
      }
      /* vignette */
      for (var y = 0; y < 180; y++)
        for (var x = -16; x < 336; x++) {
          var dx = Math.abs(x - 160) / 176,
            dy = Math.abs(y - 90) / 100,
            v = dx * dx * 0.7 + dy * dy * 0.7;
          if (v > 0.62 && dither(x + 16, y, (v - 0.62) * 1.2)) b.px(x, y, C.ink);
        }
      return toCanvas(b);
    };
    S.dyn = {
      sky: function (R, o) {
        /* clock hand ticks each bar-beat */
        var cx = 214,
          cy = 62,
          a = (((o.bar || 0) + (o.beat || 0) * 0.15) / 4) * Math.PI * 2 - Math.PI / 2;
        var step = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
        for (var i = 4; i < 26; i += 1)
          R(cx + Math.cos(step) * i, cy + Math.sin(step) * i, 2, 2, i > 22 ? PAL.white : PAL.gold0);
        var b2 = step - 1.9;
        for (i = 3; i < 14; i++) R(cx + Math.cos(b2) * i, cy + Math.sin(b2) * i, 2, 2, PAL.gold1);
      },
      far: function (R, o) {
        var t = o.t || 0;
        for (var i = 0; i < 8; i++) {
          var f = Math.sin(t * 7 + i * 2.3) > 0.2 ? PAL.red0 : PAL.red1;
          R(20 + i * 38, 128, 3, 2, f);
        }
      },
      mid: function (R, o) {
        var t = o.t || 0,
          pulse = Math.max(0, 1 - (o.beat || 0) * 2.5);
        [68, 258].forEach(function (x, i) {
          var fl = Math.sin(t * 9 + i * 3) > 0.1 ? 1 : 0;
          R(x - 3, 50, 7, 8, PAL.gold1);
          R(x - 2, 51, 5, 6, PAL.gold0);
          R(x - 1 + fl, 52, 3, 4, PAL.white);
          if (pulse > 0.3) {
            R(x - 6, 48, 13, 2, PAL.gold0);
            R(x - 8, 54, 2, 2, PAL.gold1);
            R(x + 7, 54, 2, 2, PAL.gold1);
          }
          for (var k = 0; k < 4; k++) R(x - 10 + k * 5 + fl, 66 + (k % 2), 1, 1, PAL.gold3);
        });
      },
      floor: function (R, o) {
        var bar = (o.bar || 0) & 3,
          pulse = Math.max(0, 1 - (o.beat || 0) * 2.2);
        for (var m = 0; m < 4; m++) {
          var lit = m === bar;
          var x = 60 + m * 52;
          R(x, 141, 44, 1, lit ? PAL.gold0 : PAL.gold2);
          if (lit && pulse > 0) {
            R(x, 142, 44, 1, PAL.gold1);
            R(x + 10, 143, 24, 1, PAL.gold2);
          }
        }
        R(52, 138, 216, 1, pulse > 0.4 ? PAL.white : PAL.gold0);
      },
      front: function (R, o) {
        var t = o.t || 0;
        for (var i = 0; i < 14; i++) {
          var ph = (t * 0.22 + i * 0.071) % 1,
            x = 40 + ((i * 53) % 260) + Math.sin(t * 2 + i) * 6,
            y = 176 - ph * 160;
          R(x, y, 1, 1, ph < 0.5 ? PAL.gold0 : PAL.red0);
          if (i % 3 === 0) R(x, y + 1, 1, 1, PAL.red1);
        }
      },
    };
    return S;
  })();

  /* ===================== GROTTO (vs. Lantern Moth) ===================== */
  STAGES.grotto = (function () {
    var S = {};
    S.sky = function () {
      var b = sbuf(),
        r = rnd(5);
      bandFill(b, 0, 132, [C.n0, C.n1, C.n2, C.teal3, C.teal2], 8);
      for (var i = 0; i < 90; i++) {
        var x = Math.floor(r() * 352) - 16,
          y = Math.floor(r() * 100);
        b.px(x, y, r() > 0.8 ? C.bone0 : C.n4);
      }
      /* moon */
      var mx = 92,
        my = 50;
      circ(b, mx, my, 46, C.n2);
      dither2(b, mx - 46, my - 46, mx + 46, my + 46, C.n3, 0.0);
      for (var y2 = my - 46; y2 < my + 46; y2++)
        for (var x2 = mx - 46; x2 < mx + 46; x2++) {
          var d = Math.hypot(x2 - mx, y2 - my);
          if (d < 46 && d > 30 && dither(x2 + 16, y2, (46 - d) / 16)) b.px(x2, y2, C.n3);
          if (d < 38 && d > 28 && dither(x2 + 16, y2, ((38 - d) / 10) * 0.8)) b.px(x2, y2, C.teal3);
        }
      circ(b, mx, my, 27, C.bone2);
      circ(b, mx, my, 26, C.bone1);
      circ(b, mx - 1, my - 1, 24, C.bone0);
      [
        [-9, -6, 5],
        [8, 7, 4],
        [-3, 12, 3],
        [10, -10, 3],
      ].forEach(function (c) {
        circ(b, mx + c[0], my + c[1], c[2], C.bone1);
        circ(b, mx + c[0] - 1, my + c[1] - 1, c[2] - 1.5, C.bone0);
      });
      dither2(b, mx + 4, my - 24, mx + 26, my + 24, C.bone1, 0.25);
      for (i = 0; i < 6; i++)
        dither2(
          b,
          Math.floor(r() * 300) - 10,
          20 + Math.floor(r() * 70),
          60 + Math.floor(r() * 60),
          22 + Math.floor(r() * 70),
          C.n2,
          0.0,
        );
      [
        [140, 30, 70],
        [230, 58, 60],
        [20, 92, 80],
      ].forEach(function (c) {
        for (var q = 0; q < 3; q++)
          dither2(b, c[0], c[1] + q * 2, c[0] + c[2] - q * 14, c[1] + q * 2 + 1, C.n3, 0.7);
      });
      return toCanvas(b);
    };
    S.far = function () {
      var b = sbuf(),
        r = rnd(21);
      function ridge(base, amp, col, seed, step) {
        var rr = rnd(seed),
          h = base;
        for (var x = -16; x < 336; x += step) {
          var nh = base - amp * rr();
          b.poly(
            [
              [x, h],
              [x + step, nh],
              [x + step, 132],
              [x, 132],
            ],
            col,
          );
          h = nh;
        }
      }
      ridge(100, 44, C.n2, 1, 9);
      dither2(b, -16, 84, 336, 124, C.n3, 0.0);
      ridge(114, 36, C.n1, 2, 11);
      /* ruined spires with lit windows */
      [
        [170, 70],
        [250, 84],
        [24, 90],
      ].forEach(function (t) {
        b.rect(t[0] - 7, t[1], 14, 132 - t[1], C.n1);
        b.poly(
          [
            [t[0] - 8, t[1]],
            [t[0], t[1] - 22],
            [t[0] + 8, t[1]],
          ],
          C.n1,
        );
        b.rect(t[0] - 7, t[1], 2, 132 - t[1], C.n2);
        b.rect(t[0] - 1, t[1] + 8, 3, 5, C.gold1);
        b.px(t[0], t[1] + 8, C.gold0);
        b.rect(t[0] - 1, t[1] + 22, 3, 5, C.gold2);
      });
      /* mist */
      for (var y = 104; y < 134; y += 3) dither2(b, -16, y, 336, y + 2, C.teal3, 0.0);
      for (y = 112; y < 134; y++)
        for (var x = -16; x < 336; x++) if (dither(x + 16, y, (y - 112) / 34)) b.px(x, y, C.teal2);
      return toCanvas(b);
    };
    S.mid = function () {
      var b = sbuf(),
        r = rnd(9);
      function shroom(x, base, h, cw, ch, cap, spot) {
        b.rect(x - 4, base - h, 8, h, C.bone2);
        b.rect(x - 4, base - h, 3, h, C.bone1);
        b.rect(x + 2, base - h, 2, h, C.brn1);
        b.ell(x, base - h + 2, cw, ch, C.mag3);
        b.ell(x, base - h + 1, cw - 1.5, ch - 1.5, cap[1]);
        b.ellS(x, base - h + 0.5, cw - 1.5, ch - 2, [cap[0], cap[1], cap[2], cap[3]]);
        b.rect(x - cw, base - h + 2, cw * 2, 3, C.mag3);
        b.rect(x - cw + 2, base - h + 3, cw * 2 - 4, 1, C.teal1);
        for (var i = 0; i < 6; i++) {
          var sx = x - cw * 0.6 + r() * cw * 1.2,
            sy = base - h - ch * 0.5 + r() * ch * 0.8;
          b.rect(sx, sy, 2, 2, spot);
          b.px(sx, sy, C.white);
        }
        for (i = 0; i < cw; i += 3) b.px(x - cw + 1 + i * 2, base - h + 6, C.teal0);
      }
      shroom(38, 132, 40, 32, 18, [C.mag0, C.mag1, C.mag2, C.mag3], C.bone0);
      shroom(292, 132, 28, 22, 13, [C.teal0, C.teal1, C.teal2, C.teal3], C.bone0);
      shroom(318, 132, 16, 13, 8, [C.mag0, C.mag1, C.mag2, C.mag3], C.bone0);
      shroom(8, 132, 14, 12, 7, [C.teal0, C.teal1, C.teal2, C.teal3], C.bone0);
      /* ruined arch behind boss */
      var ax = 206;
      b.rect(ax - 36, 62, 12, 70, C.n2);
      b.rect(ax + 24, 62, 12, 70, C.n2);
      b.ell(ax, 62, 36, 26, C.n2);
      b.ell(ax, 64, 24, 24, 0);
      b.rect(ax - 24, 64, 48, 70, 0);
      b.rect(ax - 36, 62, 3, 70, C.n3);
      b.rect(ax + 33, 62, 3, 70, C.n1);
      b.rect(ax - 24, 100, 48, 32, 0);
      b.rect(ax - 36, 62, 12, 70, C.n2);
      b.rect(ax - 36, 62, 3, 70, C.n3);
      b.rect(ax - 27, 62, 3, 70, C.n1);
      for (var i = 0; i < 4; i++) {
        b.rect(ax - 36, 72 + i * 15, 12, 1, C.n1);
        b.rect(ax + 24, 72 + i * 15, 12, 1, C.n1);
      }
      b.poly(
        [
          [ax - 36, 62],
          [ax - 12, 36],
          [ax - 8, 40],
          [ax - 24, 62],
        ],
        C.n2,
      );
      b.poly(
        [
          [ax + 36, 62],
          [ax + 14, 38],
          [ax + 10, 42],
          [ax + 24, 62],
        ],
        C.n2,
      );
      b.rect(ax + 6, 38, 8, 6, 0);
      for (i = 0; i < 14; i++) b.rect(ax - 36 + ((i * 5) % 70), 62 + ((i * 7) % 50), 2, 2, C.leaf2);
      for (i = 0; i < 8; i++) {
        b.rect(ax - 34 + i * 9, 40 + (i % 3) * 3, 1, 14 + (i % 4) * 6, C.leaf3);
        b.px(ax - 34 + i * 9, 54 + (i % 4) * 6, C.leaf1);
      }
      /* hanging vines top */
      for (i = 0; i < 12; i++) {
        var vx = 20 + i * 27 + (i % 3) * 5,
          vl = 14 + ((i * 11) % 22);
        b.rect(vx, 0, 1, vl, C.leaf3);
        for (var k = 2; k < vl; k += 5) b.px(vx + (k % 2 ? 1 : -1), k, C.leaf2);
        b.px(vx, vl, C.leaf1);
      }
      return toCanvas(b);
    };
    S.floor = function () {
      var b = sbuf(),
        r = rnd(13);
      b.rect(-16, 132, 352, 48, C.teal3);
      for (var y = 132; y < 180; y++)
        for (var x = -16; x < 336; x++) if (dither(x + 16, y, (y - 132) / 70)) b.px(x, y, C.n1);
      for (var i = 0; i < 40; i++) {
        var rx = Math.floor(r() * 350) - 16,
          ry = 134 + Math.floor(r() * 44),
          rl = 6 + Math.floor(r() * 18);
        b.rect(rx, ry, rl, 1, C.teal2);
      }
      /* stone stage island */
      b.ell(160, 153, 150, 22, C.n0);
      b.ell(160, 151, 148, 20, C.n2);
      b.ell(160, 149, 144, 17, C.n3);
      b.ell(160, 148, 138, 14, C.n2);
      dither2(b, 40, 140, 280, 166, C.n3, 0.2);
      for (i = 0; i < 18; i++) {
        var a = (i / 18) * 6.283;
        b.px(160 + Math.cos(a) * 140, 149 + Math.sin(a) * 16, C.leaf1);
        b.px(160 + Math.cos(a) * 141, 150 + Math.sin(a) * 17, C.leaf2);
      }
      for (i = 0; i < 12; i++) {
        var q = (i / 12) * 6.283;
        var px = 160 + Math.cos(q) * 118,
          py = 149 + Math.sin(q) * 12;
        b.rect(px - 1, py, 3, 2, C.n1);
      }
      for (i = 0; i < 30; i++) {
        b.px(30 + Math.floor(r() * 260), 140 + Math.floor(r() * 24), r() > 0.5 ? C.n4 : C.n1);
      }
      /* rim light along front edge */
      for (var xx = 24; xx < 296; xx++) {
        var yy = 149 + 16.5 * Math.sqrt(Math.max(0, 1 - Math.pow((xx - 160) / 140, 2)));
        b.px(xx, yy + 1, C.teal1);
      }
      return toCanvas(b);
    };
    S.front = function () {
      var b = sbuf(),
        r = rnd(4);
      function fern(x, y, dir, n, len) {
        for (var i = 0; i < n; i++) {
          var a = ((-80 + (i * 30) / (n / 5) - 10 + (dir > 0 ? 0 : 0)) * Math.PI) / 180;
          var a2 = dir > 0 ? -(i / n) * 1.9 - 0.2 : -Math.PI + (i / n) * 1.9 + 0.2;
          var L = len * (0.7 + 0.5 * Math.sin((i / n) * 3.1));
          for (var k = 0; k < L; k++) {
            var px = x + Math.cos(a2) * k,
              py = y + Math.sin(a2) * k + (k * k) / (L * 3.5);
            b.rect(px, py, 2, 2, k > L * 0.8 ? C.leaf3 : C.ink);
            if (k % 3 === 0) {
              b.px(px, py - 2, C.leaf3);
              b.px(px + dir, py + 2, C.leaf3);
            }
          }
        }
      }
      fern(-4, 186, 1, 11, 44);
      fern(332, 186, -1, 11, 44);
      fern(40, 190, 1, 6, 26);
      fern(300, 190, -1, 6, 26);
      for (var i = 0; i < 9; i++) {
        var x = 6 + i * 4,
          h = 14 + ((i * 7) % 16);
        b.line(x, 182, x + (i % 2 ? 2 : -2), 182 - h, C.ink, 1);
        b.px(x + (i % 2 ? 2 : -2), 182 - h, C.leaf3);
      }
      for (i = 0; i < 8; i++) {
        var x2 = 290 + i * 5,
          h2 = 12 + ((i * 5) % 18);
        b.line(x2, 182, x2 + (i % 2 ? -2 : 2), 182 - h2, C.ink, 1);
        b.rect(x2 + (i % 2 ? -3 : 2), 182 - h2 - 2, 2, 3, C.brn2);
      }
      for (var y = 0; y < 180; y++)
        for (var xx = -16; xx < 336; xx++) {
          var dx = Math.abs(xx - 160) / 176,
            dy = Math.abs(y - 90) / 100,
            v = dx * dx * 0.7 + dy * dy * 0.7;
          if (v > 0.62 && dither(xx + 16, y, (v - 0.62) * 1.2)) b.px(xx, y, C.ink);
        }
      return toCanvas(b);
    };
    S.dyn = {
      sky: function (R, o) {
        var t = o.t || 0;
        for (var i = 0; i < 18; i++) {
          var x = (i * 97 + 13) % 320,
            y = (i * 53 + 7) % 90;
          if (Math.sin(t * 3 + i * 1.7) > 0.4) {
            R(x, y, 1, 1, PAL.white);
            R(x - 1, y, 3, 1, PAL.n4);
            R(x, y - 1, 1, 3, PAL.n4);
          }
        }
      },
      far: function (R, o) {
        var t = o.t || 0;
        for (var i = 0; i < 5; i++)
          R(((t * 3 + i * 70) % 360) - 20, 112 + (i % 3) * 5, 22, 1, PAL.teal1);
      },
      mid: function (R, o) {
        var pulse = Math.max(0, 1 - (o.beat || 0) * 2);
        [
          [38, 132, 40, 32],
          [292, 132, 28, 22],
        ].forEach(function (m, i) {
          R(m[0] - m[3], m[1] - m[2] + 7, m[3] * 2, 1, pulse > 0.3 ? PAL.teal0 : PAL.teal1);
          if (pulse > 0.5) R(m[0] - m[3] + 3, m[1] - m[2] + 8, m[3] * 2 - 6, 1, PAL.teal2);
        });
      },
      floor: function (R, o) {
        var t = o.t || 0,
          bar = (o.bar || 0) & 3,
          pulse = Math.max(0, 1 - (o.beat || 0) * 2.2);
        for (var i = 0; i < 12; i++) {
          var q = (i / 12) * 6.283,
            px = 160 + Math.cos(q) * 118,
            py = 149 + Math.sin(q) * 12;
          var lit = Math.floor(i / 3) === bar;
          R(px - 1, py, 3, 2, lit ? (pulse > 0.2 ? PAL.white : PAL.teal0) : PAL.teal2);
          if (lit) R(px, py - 1, 1, 1, PAL.teal0);
        }
        for (var j = 0; j < 7; j++) {
          var rx = 26 + j * 44 + Math.sin(t * 1.6 + j) * 3,
            ry = 170 + (j % 3) * 3;
          R(rx, ry, 12 + (j % 2) * 6, 1, PAL.teal1);
          R(rx + 3, ry + 1, 8, 1, PAL.teal2);
        }
        for (j = 0; j < 4; j++)
          R(44 + Math.sin(t * 2 + j * 2) * 3 + j * 3, 138 + j * 4, 8 - j, 1, PAL.bone0);
      },
      front: function (R, o) {
        var t = o.t || 0;
        for (var i = 0; i < 16; i++) {
          var x = 30 + ((i * 71) % 270) + Math.sin(t * 0.8 + i * 2) * 14,
            y = 40 + ((i * 37) % 130) + Math.cos(t * 0.7 + i) * 8,
            on = Math.sin(t * 2.4 + i * 1.9) > -0.2;
          if (on) {
            R(x, y, 1, 1, PAL.gold0);
            R(x - 1, y, 3, 1, PAL.gold3);
            R(x, y - 1, 1, 3, PAL.gold3);
          }
        }
      },
    };
    return S;
  })();
  var STAGE_PAR = { sky: 0.1, far: 0.25, mid: 0.55, floor: 0, front: 1.2 };
  function stageLayer(ctx, theme, layer, o) {
    o = o || {};
    var S = STAGES[theme];
    if (!S) throw new Error("unknown stage " + theme);
    var sc = o.scale || 1,
      ox = Math.round(o.x || 0),
      oy = Math.round(o.y || 0),
      pan = o.pan || 0;
    var key = "s|" + theme + "|" + layer,
      e = CACHE[key] || (CACHE[key] = { cv: S[layer]() });
    var px = Math.round(pan * 6 * STAGE_PAR[layer]);
    var prev = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(e.cv, ox - (STAGE.margin - px) * sc, oy, 352 * sc, 180 * sc);
    ctx.imageSmoothingEnabled = prev;
    var R = function (x, y, w, h, col) {
      ctx.fillStyle = col;
      ctx.fillRect(
        ox + Math.round((x + px) * sc),
        oy + Math.round(y * sc),
        Math.max(1, Math.round(w * sc)),
        Math.max(1, Math.round(h * sc)),
      );
    };
    if (S.dyn[layer]) S.dyn[layer](R, o);
  }
  var NS = {};
  NS.PAL = PAL;
  NS._C = C;
  NS._Buf = Buf;
  NS._toCanvas = toCanvas;
  NS._HEROES = HEROES;
  NS._heroSprite = heroSprite;
  NS.drawHero = function (ctx, role, x, y, o) {
    o = o || {};
    var sc = o.scale || 1,
      pose = o.pose || "idle",
      action = o.action || "weapon";
    var weapon = o.weapon || { tank: "maul", healer: "staff", archer: "bow" }[role];
    var flash = o.flash || 0;
    if (pose === "hurt" && o.p != null)
      flash = Math.max(flash, o.p < 0.12 ? 1 : o.p < 0.3 ? 0.4 : 0);
    var cv = heroSprite(role, weapon, pose, action, o.p, o.beat, flash);
    if (o.shadow !== false) shadowBlob(ctx, x, y, 22, sc, o.alpha);
    blit(ctx, cv, HERO.ax, HERO.ay, x, y, sc, !!o.flip, o.alpha);
    if (o.you) {
      var H = HEROES[role],
        Pm = heroParams(role, pose, action, o.p || 0, o.beat || 0),
        top = H.top(Pm),
        bob = Math.round((o.beat || 0) < 0.5 ? 0 : 1),
        ty = y + (top - 13) * sc - bob * sc;
      var cvY = glyphSprite("you", "idle").cv;
      blit(ctx, cvY, GLYPH.cx, GLYPH.cy, x, ty, sc, false, null);
      drawText(ctx, "YOU", x, ty - 17 * sc, {
        scale: Math.max(1, sc),
        align: "center",
        color: PAL.gold0,
      });
      ctx.fillStyle = PAL.ink;
      ctx.fillRect(x - 15 * sc, y + 1 * sc, 30 * sc, 3 * sc);
      ctx.fillStyle = PAL.gold0;
      ctx.fillRect(x - 14 * sc, y + 2 * sc, 8 * sc, sc);
      ctx.fillRect(x + 6 * sc, y + 2 * sc, 8 * sc, sc);
    }
  };
  NS.drawBoss = function (ctx, name, x, y, o) {
    o = o || {};
    var sc = o.scale || 1,
      pose = o.pose || "idle",
      B = BOSSES[name];
    var flash = o.flash || 0;
    if (pose === "hurt" && o.p != null)
      flash = Math.max(flash, o.p < 0.12 ? 1 : o.p < 0.3 ? 0.4 : 0);
    var cv = bossSprite(name, pose, o.p, o.beat, o.count, o.aim, o.beatIndex, flash);
    if (o.shadow !== false) shadowBlob(ctx, x, y, B.shadow, sc, o.alpha);
    blit(ctx, cv, BOSS.ax, BOSS.ay, x, y, sc, !!o.flip, o.alpha);
  };
  NS.drawGlyph = function (ctx, name, cx, cy, o) {
    o = o || {};
    if (!G[name]) throw new Error("unknown glyph " + name);
    var st = o.state || "idle",
      sc = o.scale || 1,
      variant =
        st === "hot"
          ? Math.floor((o.t || 0) * 6) & 1
            ? "hot"
            : "idle"
          : st === "hit"
            ? "hit"
            : st === "miss"
              ? "miss"
              : "idle";
    if (st === "hot" && !(Math.floor((o.t || 0) * 6) & 1)) variant = "hot";
    var cv = glyphSprite(name, st === "hot" ? "hot" : variant).cv;
    var pa = ctx.globalAlpha;
    if (st === "miss") ctx.globalAlpha = pa * 0.55;
    var bob = st === "hot" ? (Math.floor((o.t || 0) * 6) & 1) * -1 : 0;
    blit(ctx, cv, GLYPH.cx, GLYPH.cy, cx, cy + bob * sc, sc, false, null);
    ctx.globalAlpha = pa;
  };
  NS.drawText = drawText;
  NS.textWidth = textWidth;
  NS.drawKey = function (ctx, key, cx, cy, o) {
    o = o || {};
    var sc = o.scale || 1,
      k = String(key).toUpperCase();
    var pressed = !!o.pressed,
      w = 13,
      h = 13,
      x = Math.round(cx - (w * sc) / 2),
      y = Math.round(cy - (h * sc) / 2 + (pressed ? sc : 0));
    if (o.glyph)
      NS.drawGlyph(ctx, o.glyph, cx, cy - 15 * sc, { scale: sc, state: o.state, t: o.t });
    function R(a, b2, c, d, col) {
      ctx.fillStyle = col;
      ctx.fillRect(x + a * sc, y + b2 * sc, c * sc, d * sc);
    }
    R(0, 1, 13, 12, PAL.ink);
    R(1, 0, 11, 14, PAL.ink);
    if (!pressed) {
      R(1, 11, 11, 2, PAL.bone2);
      R(1, 12, 11, 1, PAL.brn1);
    }
    R(1, 1, 11, pressed ? 11 : 10, pressed ? PAL.bone1 : PAL.bone0);
    R(1, 1, 11, 1, PAL.white);
    R(1, 1, 1, 9, PAL.white);
    drawText(ctx, k, x + 5 * sc, y + 4 * sc, { scale: sc, color: PAL.ink, outline: false });
  };
  NS.drawStageLayer = stageLayer;
  NS.drawStage = function (ctx, theme, o) {
    o = o || {};
    ["sky", "far", "mid", "floor", "front"].forEach(function (l) {
      stageLayer(ctx, theme, l, o);
    });
  };
  NS.drawFx = drawFx;
  NS.getMeta = function (kind, name, o) {
    o = o || {};
    if (kind === "hero") {
      var H = HEROES[name],
        weapon = o.weapon || { tank: "maul", healer: "staff", archer: "bow" }[name],
        P = heroParams(name, o.pose || "idle", o.action || "weapon", o.p || 0, o.beat || 0),
        t = H.tip(P, weapon);
      return { tipX: t.x, tipY: t.y, hitX: t.x, hitY: t.y, headY: H.top(P) };
    }
    var B = BOSSES[name],
      P2 = B.params(
        o.pose === "recoil" ? "recover" : o.pose || "idle",
        o.p || 0,
        o.beat || 0,
        o.count || 0,
        o.aim,
        o.beatIndex || 0,
      ),
      m = B.meta(P2);
    return m;
  };
  NS.SIZE = {
    hero: { w: HERO.w, h: HERO.h, ax: HERO.ax, ay: HERO.ay },
    boss: { w: BOSS.w, h: BOSS.h, ax: BOSS.ax, ay: BOSS.ay },
    glyph: 16,
    glyphCell: { w: GLYPH.w, h: GLYPH.h, cx: GLYPH.cx, cy: GLYPH.cy },
    stage: { w: STAGE.w, h: STAGE.h, floorY: STAGE.floorY, lanes: STAGE.lanes, bossY: STAGE.bossY },
  };
  NS.heroes = ["tank", "healer", "archer"];
  NS.weapons = {
    tank: ["maul", "blade"],
    healer: ["staff", "censer"],
    archer: ["bow", "crossbow"],
  };
  NS.answers = { tank: "ward", healer: "heal", archer: "break" };
  NS.bosses = ["warden", "moth"];
  NS.bossAlias = { gate: "warden" };
  NS.stages = ["foundry", "grotto"];
  NS.glyphs = GLYPH_NAMES;
  NS.warmup = function () {
    var poses = ["idle", "windup", "contact", "recover", "guard", "hurt", "down", "cheer"],
      r,
      w,
      a,
      i,
      p;
    NS.heroes.forEach(function (role) {
      NS.weapons[role].forEach(function (wp) {
        poses.forEach(function (ps) {
          ["weapon", "answer"].forEach(function (ac) {
            for (i = 0; i <= 10; i++) heroSprite(role, wp, ps, ac, i / 10, i / 12, 0);
          });
        });
      });
    });
    NS.bosses.forEach(function (bn) {
      ["idle", "windup", "impact", "recover", "hurt", "stagger", "defeat"].forEach(function (ps) {
        for (i = 0; i <= 12; i++) bossSprite(bn, ps, i / 12, i / 12, 0, { x: -1, y: 0 }, 0, 0);
      });
      for (i = 0; i <= 4; i++)
        for (var j = 0; j < 12; j++) bossSprite(bn, "countin", 0, j / 12, i, { x: -1, y: 0 }, 0, 0);
    });
    NS.stages.forEach(function (st) {
      ["sky", "far", "mid", "floor", "front"].forEach(function (l) {
        var k = "s|" + st + "|" + l;
        if (!CACHE[k]) CACHE[k] = { cv: STAGES[st][l]() };
      });
    });
    NS.glyphs.forEach(function (g) {
      ["idle", "hot", "hit", "miss"].forEach(function (v) {
        glyphSprite(g, v);
      });
    });
  };
  NS.setCanvasFactory = function (f) {
    canvasFactory = f;
  };
  NS.clearCache = function () {
    for (var k in CACHE) delete CACHE[k];
  };
  NS.VERSION = "1.0.0";
  return NS;
});
