/* قارئ الأرقام من الصور: محرك محلي بالكامل، بيشتغل من غير إنترنت خالص.
   بيقرا الأرقام الإنجليزية (0123456789) والعربية (٠١٢٣٤٥٦٧٨٩) والعلامات الحسابية
   من صورة مطبوعة، ويرجّع لكل رقم درجة ثقة عشان تعرف اللي محتاج تصحيح. */
(function (root) {
'use strict';

var G = 20;                                  /* شبكة المقارنة */
var CHARS = ('0123456789' + '٠١٢٣٤٥٦٧٨٩' + '+-×÷=()%/.,').split('');
var SMALL = { '٠': 1, '.': 1, ',': 1, '٥': 1 };   /* العلامات اللي بتبقى صغيرة في السطر */
var FONTS = ['Roboto', 'Noto Sans', 'Noto Naskh Arabic', 'Noto Sans Arabic',
  'Droid Sans', 'Droid Arabic Naskh', 'Arial', 'Tahoma', 'sans-serif', 'serif'];
var tpl = null;

/* ---------------- أدوات ---------------- */
function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function integral(g, W, H) {
  var s = new Float64Array((W + 1) * (H + 1)), x, y, row;
  for (y = 1; y <= H; y++) {
    row = 0;
    for (x = 1; x <= W; x++) { row += g[(y - 1) * W + x - 1]; s[y * (W + 1) + x] = s[(y - 1) * (W + 1) + x] + row; }
  }
  return s;
}
function boxSum(I, W, x0, y0, x1, y1) {
  var s = W + 1;
  return I[(y1 + 1) * s + x1 + 1] - I[y0 * s + x1 + 1] - I[(y1 + 1) * s + x0] + I[y0 * s + x0];
}
function median(a) {
  if (!a.length) return 0;
  var b = a.slice().sort(function (x, y) { return x - y; });
  return b[Math.floor(b.length / 2)];
}

/* ---------------- تحويل الصورة لحبر/خلفية ---------------- */
/* عتبة محلية (Sauvola) بعد إزالة أثر الإضاءة والظل — أهم خطوة في دقة القراءة */
function binarize(gray, W, H) {
  var n = W * H, i, sum = 0;
  for (i = 0; i < n; i++) sum += gray[i];
  var g = gray;
  if (sum / n < 110) {                        /* نص فاتح على خلفية غامقة */
    g = new Float32Array(n);
    for (i = 0; i < n; i++) g[i] = 255 - gray[i];
  }
  var sq = new Float32Array(n);
  for (i = 0; i < n; i++) sq[i] = g[i] * g[i];
  var I = integral(g, W, H), I2 = integral(sq, W, H);
  var r = Math.max(10, Math.round(Math.min(W, H) / 11));
  var k = 0.22, R = 128, out = new Uint8Array(n), y, x;
  for (y = 0; y < H; y++) {
    var y0 = y - r < 0 ? 0 : y - r, y1 = y + r > H - 1 ? H - 1 : y + r;
    for (x = 0; x < W; x++) {
      var x0 = x - r < 0 ? 0 : x - r, x1 = x + r > W - 1 ? W - 1 : x + r;
      var cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
      var s1 = boxSum(I, W, x0, y0, x1, y1), s2 = boxSum(I2, W, x0, y0, x1, y1);
      var m = s1 / cnt, v = s2 / cnt - m * m, sd = v > 0 ? Math.sqrt(v) : 0;
      var p = g[y * W + x];
      if (sd < 9) { out[y * W + x] = 0; continue; }        /* منطقة سادة: مفيش حبر */
      var t = m * (1 + k * (sd / R - 1));
      out[y * W + x] = p < t ? 1 : 0;
    }
  }
  return out;
}

/* ---------------- ميل الصورة ---------------- */
function estimateSkew(ink, W, H) {
  var step = Math.max(1, Math.round(Math.max(W, H) / 650));
  var pts = [], x, y;
  for (y = 0; y < H; y += step) for (x = 0; x < W; x += step) if (ink[y * W + x]) pts.push([x / step, y / step]);
  if (pts.length < 80) return 0;
  var h = Math.floor(H / step) + 2, best = 0, bestV = -1, a;
  for (a = -12; a <= 12; a += 1.5) {
    var t = Math.tan(a * Math.PI / 180), hist = new Float32Array(h), s = 0, s2 = 0, i;
    for (i = 0; i < pts.length; i++) {
      var yy = Math.round(pts[i][1] + pts[i][0] * t);
      if (yy >= 0 && yy < h) hist[yy]++;
    }
    for (i = 0; i < h; i++) { s += hist[i]; s2 += hist[i] * hist[i]; }
    var v = s2 / pts.length - Math.pow(s / pts.length, 2);
    if (v > bestV) { bestV = v; best = a; }
  }
  return best;
}
function shear(ink, W, H, ang) {
  var t = Math.tan(ang * Math.PI / 180), out = new Uint8Array(W * H), x, y;
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    var sy = Math.round(y + (x - W / 2) * t);
    out[y * W + x] = (sy >= 0 && sy < H) ? ink[sy * W + x] : 0;
  }
  return out;
}

/* ---------------- مكوّنات متصلة ---------------- */
function components(ink, W, H) {
  var lab = new Int32Array(W * H), list = [], stack = new Int32Array(W * H), p, x, y;
  for (p = 0; p < W * H; p++) {
    if (!ink[p] || lab[p]) continue;
    var id = list.length + 1, sp = 0, c = { x0: W, y0: H, x1: 0, y1: 0, area: 0 };
    stack[sp++] = p; lab[p] = id;
    while (sp) {
      var q = stack[--sp]; x = q % W; y = (q / W) | 0;
      c.area++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x > 0 && ink[q - 1] && !lab[q - 1]) { lab[q - 1] = id; stack[sp++] = q - 1; }
      if (x < W - 1 && ink[q + 1] && !lab[q + 1]) { lab[q + 1] = id; stack[sp++] = q + 1; }
      if (y > 0 && ink[q - W] && !lab[q - W]) { lab[q - W] = id; stack[sp++] = q - W; }
      if (y < H - 1 && ink[q + W] && !lab[q + W]) { lab[q + W] = id; stack[sp++] = q + W; }
      if (x > 0 && y > 0 && ink[q - W - 1] && !lab[q - W - 1]) { lab[q - W - 1] = id; stack[sp++] = q - W - 1; }
      if (x < W - 1 && y > 0 && ink[q - W + 1] && !lab[q - W + 1]) { lab[q - W + 1] = id; stack[sp++] = q - W + 1; }
      if (x > 0 && y < H - 1 && ink[q + W - 1] && !lab[q + W - 1]) { lab[q + W - 1] = id; stack[sp++] = q + W - 1; }
      if (x < W - 1 && y < H - 1 && ink[q + W + 1] && !lab[q + W + 1]) { lab[q + W + 1] = id; stack[sp++] = q + W + 1; }
    }
    list.push(c);
    if (list.length > 3000) break;
  }
  return list;
}

/* ---------------- قوالب الأرقام من خطوط الجهاز ---------------- */
function inkBox(d, W, H) {
  var x0 = W, y0 = H, x1 = -1, y1 = -1, x, y;
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    if (d[(y * W + x) * 4] < 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  return { x0: x0, y0: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function gridOf(test, box, g) {
  var out = new Float32Array(g * g), i, j;
  for (j = 0; j < g; j++) {
    var ya = box.y0 + Math.floor(j * box.h / g), yb = box.y0 + Math.max(Math.floor((j + 1) * box.h / g), Math.floor(j * box.h / g) + 1);
    for (i = 0; i < g; i++) {
      var xa = box.x0 + Math.floor(i * box.w / g), xb = box.x0 + Math.max(Math.floor((i + 1) * box.w / g), Math.floor(i * box.w / g) + 1);
      var s = 0, c = 0, y, x;
      for (y = ya; y < yb && y < box.y0 + box.h; y++) for (x = xa; x < xb && x < box.x0 + box.w; x++) { s += test(x, y) ? 1 : 0; c++; }
      out[j * g + i] = c ? s / c : 0;
    }
  }
  return out;
}
function dilate(bm) {
  var out = new Float32Array(bm.length), g = G, i, j, di, dj;
  for (j = 0; j < g; j++) for (i = 0; i < g; i++) {
    var m = 0;
    for (dj = -1; dj <= 1; dj++) for (di = -1; di <= 1; di++) {
      var y = j + dj, x = i + di;
      if (y >= 0 && y < g && x >= 0 && x < g && bm[y * g + x] > m) m = bm[y * g + x];
    }
    out[j * g + i] = m;
  }
  return out;
}
function erode(bm) {
  var out = new Float32Array(bm.length), g = G, i, j, di, dj;
  for (j = 0; j < g; j++) for (i = 0; i < g; i++) {
    var m = 1;
    for (dj = -1; dj <= 1; dj++) for (di = -1; di <= 1; di++) {
      var y = j + dj, x = i + di;
      if (y < 0 || y >= g || x < 0 || x >= g) continue;
      if (bm[y * g + x] < m) m = bm[y * g + x];
    }
    out[j * g + i] = m;
  }
  return out;
}
function center(bm) {
  var n = bm.length, i, m = 0, s = 0, v = new Float32Array(n);
  for (i = 0; i < n; i++) m += bm[i];
  m /= n;
  for (i = 0; i < n; i++) { v[i] = bm[i] - m; s += v[i] * v[i]; }
  s = Math.sqrt(s) || 1;
  for (i = 0; i < n; i++) v[i] /= s;
  return v;
}
function buildTemplates() {
  if (tpl) return tpl;
  tpl = [];
  var S = 120, FS = 86, c = canvas(S, S), cx = c.getContext('2d');
  for (var f = 0; f < FONTS.length; f++) {
    for (var w = 0; w < 2; w++) {
      for (var gi = 0; gi < CHARS.length; gi++) {
        var ch = CHARS[gi];
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, S, S);
        cx.fillStyle = '#000'; cx.textBaseline = 'alphabetic'; cx.direction = 'ltr';
        cx.font = (w ? '700 ' : '400 ') + FS + 'px "' + FONTS[f] + '", sans-serif';
        cx.fillText(ch, 14, 100);
        var d = cx.getImageData(0, 0, S, S).data;
        var box = inkBox(d, S, S);
        if (!box || box.w < 3 || box.h < 3) continue;
        var base = gridOf(function (x, y) { return d[(y * S + x) * 4] < 128; }, box, G);
        var asp = Math.log(box.w / box.h);
        var variants = [base, dilate(base), erode(base)];
        for (var vi = 0; vi < variants.length; vi++) {
          tpl.push({ ch: ch, v: center(variants[vi]), asp: asp, small: SMALL[ch] ? 1 : 0 });
        }
      }
    }
  }
  return tpl;
}

/* ---------------- تمييز الرقم ---------------- */
function classify(bm, asp, hRel) {
  var t = buildTemplates(), v = center(bm), scores = {}, i, k;
  for (i = 0; i < t.length; i++) {
    var tp = t[i];
    if (hRel < 0.55 && !tp.small) continue;
    if (hRel >= 0.55 && tp.small) continue;
    var s = 0;
    for (k = 0; k < v.length; k++) s += v[k] * tp.v[k];
    s -= 0.18 * Math.abs(asp - tp.asp);
    if (!(tp.ch in scores) || s > scores[tp.ch]) scores[tp.ch] = s;
  }
  var rank = [];
  for (var c2 in scores) rank.push([c2, scores[c2]]);
  rank.sort(function (a, b) { return b[1] - a[1]; });
  if (!rank.length) return { ch: '?', conf: 0, score: 0, alts: [] };
  var best = rank[0][1], second = rank.length > 1 ? rank[1][1] : best - 0.3;
  var ch = rank[0][0];
  var conf = (best - second) / 0.12;
  if (conf > 1) conf = 1;
  if (conf < 0) conf = 0;
  if (best < 0.66) { ch = '?'; conf = 0; }          /* مش شكل رقم معروف */
  else if (best < 0.70) conf *= 0.7;                 /* مطابقة ضعيفة: ثقة أقل */
  var alts = [];
  for (i = 1; i < rank.length && alts.length < 3; i++) alts.push(rank[i][0]);
  return { ch: ch, conf: conf, score: best, alts: alts };
}

/* فحص الشكل قبل المطابقة: الشرطة، النقطة، الصفر العربي، والخمسة العربية */
function hasHole(c, ink, W) {
  var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
  if (w < 5 || h < 5) return false;
  var seen = new Uint8Array(w * h), q = [], i, j;
  for (i = 0; i < w; i++) { q.push([i, 0]); q.push([i, h - 1]); }
  for (j = 0; j < h; j++) { q.push([0, j]); q.push([w - 1, j]); }
  var bg = 0;
  while (q.length) {
    var p = q.pop(), x = p[0], y = p[1];
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    var k = y * w + x;
    if (seen[k]) continue;
    seen[k] = 1;
    if (ink[(c.y0 + y) * W + c.x0 + x]) continue;
    bg++;
    q.push([x + 1, y]); q.push([x - 1, y]); q.push([x, y + 1]); q.push([x, y - 1]);
  }
  var inside = 0;
  for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (!seen[j * w + i] && !ink[(c.y0 + j) * W + c.x0 + i]) inside++;
  return inside > 0.06 * w * h;
}
function barCount(c, ink, W) {
  var h = c.y1 - c.y0 + 1, w = c.x1 - c.x0 + 1, prev = 0, cnt = 0, y, x;
  for (y = c.y0; y <= c.y1; y++) {
    var n = 0;
    for (x = c.x0; x <= c.x1; x++) if (ink[y * W + x]) n++;
    var on = n > 0.5 * w ? 1 : 0;
    if (on && !prev) cnt++;
    prev = on;
  }
  return cnt;
}
function preRule(c, lh, lineTop, ink, W) {
  var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, rel = ((c.y0 + c.y1) / 2 - lineTop) / lh;
  if (h <= 0.45 * lh && w >= 1.5 * h) {
    if (barCount(c, ink, W) >= 2) return { ch: '=', conf: 0.8, score: 1, alts: ['-'] };
    return { ch: '-', conf: 0.9, score: 1, alts: ['=', '.'] };
  }
  if (h <= 0.24 * lh) {
    if (hasHole(c, ink, W)) return { ch: '٥', conf: 0.5, score: 1, alts: ['0', '٠'] };
    return { ch: rel > 0.62 ? '.' : '٠', conf: 0.5, score: 1, alts: [rel > 0.62 ? '٠' : '.', ','] };
  }
  return null;
}

/* ---------------- تجميع السطور والأرقام ---------------- */
function groupLines(comps, medH) {
  var sorted = comps.slice().sort(function (a, b) { return (a.y0 + a.y1) - (b.y0 + b.y1); });
  var lines = [];
  sorted.forEach(function (c) {
    var cy = (c.y0 + c.y1) / 2, placed = false;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var ov = Math.min(ln.y1, c.y1) - Math.max(ln.y0, c.y0);
      if (ov > 0.35 * Math.min(ln.y1 - ln.y0, c.y1 - c.y0) && Math.abs(cy - ln.cy) < 0.75 * medH) {
        ln.c.push(c); ln.y0 = Math.min(ln.y0, c.y0); ln.y1 = Math.max(ln.y1, c.y1); ln.cy = (ln.y0 + ln.y1) / 2;
        placed = true; break;
      }
    }
    if (!placed) lines.push({ c: [c], y0: c.y0, y1: c.y1, cy: cy });
  });
  return lines;
}
function mergeParts(list, medH) {
  var merged = true;
  while (merged) {
    merged = false;
    outer:
    for (var a = 0; a < list.length; a++) for (var b = a + 1; b < list.length; b++) {
      var A = list[a], B = list[b];
      var ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1;
      var wa = A.x1 - A.x0 + 1, wb = B.x1 - B.x0 + 1;
      var vgap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
      var hgap = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1);
      var stacked = ox > 0.45 * Math.min(wa, wb) && vgap >= -0.15 * medH && vgap <= 0.4 * medH &&
        ((A.y1 - A.y0 + 1) < 0.75 * medH || (B.y1 - B.y0 + 1) < 0.75 * medH);
      var broken = hgap >= 0 && hgap <= 0.05 * medH && Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) > 0.4 * Math.min(A.y1 - A.y0, B.y1 - B.y0);
      if (stacked || broken) {
        A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1);
        A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1);
        A.area += B.area;
        list.splice(b, 1); merged = true; break outer;
      }
    }
  }
  return list;
}
function splitWide(c, lineH, W, ink) {
  var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
  if (w < 1.35 * lineH) return [c];
  var bestX = -1, bestV = 1e9, x, y;
  var lo = Math.floor(c.x0 + 0.3 * w), hi = Math.ceil(c.x0 + 0.7 * w);
  for (x = lo; x <= hi; x++) {
    var cnt = 0;
    for (y = c.y0; y <= c.y1; y++) if (ink[y * W + x]) cnt++;
    if (cnt < bestV) { bestV = cnt; bestX = x; }
  }
  if (bestX < 0 || bestV > 0.12 * h) return [c];
  var A = { x0: c.x0, y0: c.y0, x1: bestX, y1: c.y1, area: 0 }, B = { x0: bestX + 1, y0: c.y0, x1: c.x1, y1: c.y1, area: 0 };
  if (A.x1 - A.x0 < 3 || B.x1 - B.x0 < 3) return [c];
  return splitWide(A, lineH, W, ink).concat(splitWide(B, lineH, W, ink));
}

function assemble(ink, W, H) {
  var comps = components(ink, W, H);
  if (!comps.length) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'empty' };

  var hs = comps.filter(function (c) { return c.area >= 12; }).map(function (c) { return c.y1 - c.y0 + 1; });
  var medH = median(hs) || 0;
  if (medH < 10) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'small' };

  comps = comps.filter(function (c) {
    var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
    if (c.area < 4) return false;
    if (h < 0.10 * medH && w < 0.10 * medH) return false;      /* ذرة تراب */
    if (w > 0.95 * W) return false;                             /* خط أو إطار */
    return true;
  });
  if (!comps.length) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'empty' };

  var lines = groupLines(comps, medH), outLines = [], glyphs = [], tokens = [], total = 0, unknown = 0, digits = 0, confSum = 0, soFar = '';

  lines.forEach(function (ln) {
    var parts = mergeParts(ln.c.slice(), medH);
    var lh = median(parts.map(function (c) { return c.y1 - c.y0 + 1; })) || medH;
    var top = ln.y0;
    var pieces = [];
    parts.forEach(function (c) { pieces = pieces.concat(splitWide(c, lh, W, ink)); });
    pieces.sort(function (a, b) { return a.x0 - b.x0; });

    var items = [];
    pieces.forEach(function (c) {
      var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      var box = { x0: c.x0, y0: c.y0, w: w, h: h };
      var r = preRule(c, lh, top, ink, W);
      if (!r) {
        var bm = gridOf(function (x, y) { return ink[y * W + x] === 1; }, box, G);
        r = classify(bm, Math.log(w / h), h / lh);
      }
      /* حروف صغيرة أو أشكال مش مطبوعة بوضوح: ما نخمّنش رقم */
      if (/[0-9٠-٩]/.test(r.ch) && h / lh >= 0.55 && h / lh < 0.86 && (r.score || 0) < 0.86) { r.ch = '?'; r.conf = 0; }
      items.push({ c: c, r: r, w: w, h: h, rel: ((c.y0 + c.y1) / 2 - top) / lh });
    });

    /* سياق السطر: عربي ولا إنجليزي؟ بيحل التباس ٠/0 و ٥/0 */
    var arN = 0, laN = 0;
    items.forEach(function (it) {
      if (/[٠-٩]/.test(it.r.ch) && it.r.ch !== '٥') arN++;
      else if (/[0-9]/.test(it.r.ch) && it.r.ch !== '0') laN++;
    });
    var arLine = arN > laN;
    items.forEach(function (it) {
      var ch = it.r.ch;
      if (ch === '0' || ch === '٥') {
        ch = arLine ? '٥' : '0';
        if (ch !== it.r.ch) { it.r.alts = [it.r.ch].concat(it.r.alts || []).slice(0, 3); it.r.ch = ch; }
      }
      if (ch === '.' || ch === '٠') {
        /* في سطر عربي النقطة معناها صفر (٠) إلا لو نازلة تحت = فاصلة عشرية */
        ch = arLine && it.rel < 0.82 ? '٠' : '.';
        if (ch !== it.r.ch) { it.r.alts = [it.r.ch].concat(it.r.alts || []).slice(0, 3); it.r.ch = ch; }
      }
    });

    /* علامات لوحدها وسط كلام مش عملية حسابية: نشيلها */
    var isD = function (ch) { return /[0-9٠-٩]/.test(ch); };
    items.forEach(function (it, idx) {
      var ch = it.r.ch, L = items[idx - 1], R = items[idx + 1];
      if (ch === '-' || ch === '=') {
        if (!(L && R && isD(L.r.ch) && isD(R.r.ch))) { it.r.ch = '?'; it.r.conf = 0; }
      } else if (ch === '.' || ch === '٠' || ch === ',') {
        if (!((L && isD(L.r.ch)) || (R && isD(R.r.ch)))) { it.r.ch = '?'; it.r.conf = 0; }
      }
    });

    /* رقم لوحده وسط حروف = غالبًا حرف متقريء غلط */
    var words = [], cur = [];
    items.forEach(function (it) {
      if (cur.length && it.c.x0 - cur[cur.length - 1].c.x1 > 0.55 * lh) { words.push(cur); cur = []; }
      cur.push(it);
    });
    if (cur.length) words.push(cur);
    words.forEach(function (w) {
      if (w.length < 3) return;
      var d = 0, u = 0;
      w.forEach(function (it) { if (isD(it.r.ch)) d++; else if (it.r.ch === '?') u++; });
      if (d === 0 || d > u) return;
      w.forEach(function (it, i) {
        if (!isD(it.r.ch)) return;
        var L = w[i - 1], R = w[i + 1];
        if ((!L || L.r.ch === '?') && (!R || R.r.ch === '?')) { it.r.ch = '?'; it.r.conf = 0; }
      });
    });

    /* تجميع الأرقام الكاملة: 64,834,399.00 أو ١٧٬٥١١٬٠٧٢٫٣٦ كرقم واحد */
    var tcur = [], tprevX = null, tunsure = false;
    var flushTok = function () {
      if (tcur.length) {
        var str = tcur.map(function (it) { return it.r.ch === '?' ? '.' : it.r.ch; }).join('');
        var digs = (str.match(/[0-9٠-٩]/g) || []).length;
        if (digs >= 2 || (digs >= 1 && /[.,٫٬]/.test(str))) {
          var mn = 1;
          tcur.forEach(function (it) { if (isD(it.r.ch) && it.r.conf < mn) mn = it.r.conf; });
          if (tunsure) mn = Math.min(mn, 0.45);   /* فيها علامة مش متأكد منها: تتعلّم كرقم مشكوك فيه */
          tokens.push({ s: str, conf: mn, unsure: tunsure, x: tcur[0].c.x0, y: tcur[0].c.y0, h: tcur[0].h });
        }
      }
      tcur = []; tprevX = null; tunsure = false;
    };
    items.forEach(function (it) {
      var ch = it.r.ch;
      /* نقطة صغيرة تحت السطر وسط أرقام = فاصلة عشرية، حتى لو مش متأكد منها */
      var dotish = ch === '?' && (it.h / lh) < 0.40 && ((it.c.y0 + it.h / 2 - top) / lh) > 0.60;
      if (!/[0-9٠-٩.,٫٬]/.test(ch) && !dotish) { flushTok(); return; }
      if (tcur.length && it.c.x0 - tprevX > 0.45 * lh) flushTok();
      if (ch === '?') tunsure = true;
      tcur.push(it); tprevX = it.c.x1;
    });
    flushTok();

    var s = '', prevX = null;
    items.forEach(function (it) {
      var c = it.c, r = it.r, w = it.w, h = it.h;
      if (prevX !== null && c.x0 - prevX > 0.55 * lh) s += ' ';
      prevX = c.x1;
      total++;
      if (r.ch === '?') unknown++;
      if (/[0-9٠-٩]/.test(r.ch)) digits++;
      confSum += r.conf;
      glyphs.push({ ch: r.ch, conf: r.conf, alts: r.alts, sc: r.score || 0, hr: h / lh, index: soFar.length + s.length, x: c.x0, y: c.y0, w: w, h: h });
      s += r.ch;
    });
    outLines.push({ text: s, top: top });
    soFar += s + '\n';
  });

  var text = outLines.map(function (l) { return l.text; }).join('\n').replace(/\s+$/g, '');
  var meanConf = total ? confSum / total : 0;
  return {
    text: text,
    tokens: tokens, glyphs: glyphs, lines: outLines,
    ok: digits > 0 && unknown / Math.max(1, total) <= 0.25 && meanConf >= 0.45,
    digits: digits, unknown: unknown, total: total, conf: meanConf
  };
}

/* ---------------- معاينة الصورة اللي اتقرأت ---------------- */
function renderInk(ink, W, H) {
  var maxW = 420, sc = Math.min(1, maxW / W);
  var w = Math.max(1, Math.round(W * sc)), h = Math.max(1, Math.round(H * sc));
  var c = canvas(w, h), cx = c.getContext('2d'), img = cx.createImageData(w, h), d = img.data, x, y;
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    var v = ink[Math.min(H - 1, Math.round(y / sc)) * W + Math.min(W - 1, Math.round(x / sc))] ? 0 : 255;
    var i = (y * w + x) * 4;
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  return c;
}

/* ---------------- الواجهة ---------------- */
function readCanvas(src) {
  var t0 = Date.now();
  var sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
  if (!sw || !sh) return { text: '', ok: false, glyphs: [], digits: 0, unknown: 0, conf: 0, note: 'bad' };
  var sc = 1, big = Math.max(sw, sh), maxSide = 1800, minSide = 1000;
  if (big > maxSide) sc = maxSide / big;
  else if (big < minSide) sc = Math.min(3, minSide / big);
  var W = Math.max(8, Math.round(sw * sc)), H = Math.max(8, Math.round(sh * sc));
  var c = canvas(W, H), cx = c.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
  cx.drawImage(src, 0, 0, W, H);
  var d = cx.getImageData(0, 0, W, H).data;
  var n = W * H, gray = new Float32Array(n), i;
  for (i = 0; i < n; i++) gray[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;

  var ink = binarize(gray, W, H);
  var ang = estimateSkew(ink, W, H);
  if (Math.abs(ang) >= 1.2) ink = shear(ink, W, H, ang);
  var res = assemble(ink, W, H);
  res.skew = ang;
  res.ms = Date.now() - t0;
  res.ink = renderInk(ink, W, H);
  return res;
}

root.GlyphOCR = { readCanvas: readCanvas, buildTemplates: buildTemplates };
})(window);
