/* قارئ الأرقام العربية المطبوعة (٠-٩) والعلامات الحسابية من الصورة، بدون إنترنت.
   بيقارن شكل كل رقم بأشكال مرسومة من خطوط الجهاز. الخط اليدوي مش مدعوم. */
(function (root) {
'use strict';
var N = 16;
var GLYPHS = '١٢٣٤٥٦٧٨٩+−×÷=()٪/';
var MAP = { '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '−': '-', '٪': '%' };
var FONTS = ['Noto Naskh Arabic', 'Noto Sans Arabic', 'Noto Kufi Arabic', 'Droid Arabic Naskh', 'Roboto', 'Arial', 'Tahoma', 'Segoe UI', 'sans-serif', 'serif'];
var templates = null;

function bitmapOf(bin, W, box) {
  var w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1, out = new Float32Array(N * N);
  for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
    var xa = box.x0 + Math.floor(i * w / N), xb = box.x0 + Math.max(Math.floor((i + 1) * w / N), Math.floor(i * w / N) + 1);
    var ya = box.y0 + Math.floor(j * h / N), yb = box.y0 + Math.max(Math.floor((j + 1) * h / N), Math.floor(j * h / N) + 1);
    var s = 0, c = 0;
    for (var y = ya; y < yb; y++) for (var x = xa; x < xb; x++) { s += bin(x, y) ? 1 : 0; c++; }
    out[j * N + i] = c ? s / c : 0;
  }
  return out;
}
function bboxOfCanvas(cv) {
  var cx = cv.getContext('2d'), d = cx.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height;
  var x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 100 || d[(y * W + x) * 4] < 128) { if (d[(y * W + x) * 4] < 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return x1 < 0 ? null : { x0: x0, y0: y0, x1: x1, y1: y1, d: d, W: W };
}
function buildTemplates() {
  if (templates) return templates;
  templates = [];
  var cv = document.createElement('canvas'); cv.width = 120; cv.height = 120;
  var cx = cv.getContext('2d');
  FONTS.forEach(function (f) {
    [400, 700].forEach(function (wt) {
      for (var g = 0; g < GLYPHS.length; g++) {
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, 120, 120); cx.fillStyle = '#000';
        cx.font = wt + ' 80px "' + f + '", sans-serif'; cx.textBaseline = 'alphabetic'; cx.direction = 'ltr';
        cx.fillText(GLYPHS[g], 20, 90);
        var bb = bboxOfCanvas(cv); if (!bb) continue;
        var bin = function (x, y) { return bb.d[(y * bb.W + x) * 4] < 128; };
        var w = bb.x1 - bb.x0 + 1, h = bb.y1 - bb.y0 + 1;
        if (w < 3 || h < 3) continue;
        templates.push({ ch: GLYPHS[g], bm: bitmapOf(bin, bb.W, bb), asp: Math.log(w / h) });
      }
    });
  });
  return templates;
}
function classify(bm, asp) {
  var best = 1e9, ch = '?', t = buildTemplates();
  for (var k = 0; k < t.length; k++) {
    var s = 0, tb = t[k].bm;
    for (var i = 0; i < N * N; i++) { var d = bm[i] - tb[i]; s += d * d; }
    s = s / (N * N) + 0.12 * Math.pow(asp - t[k].asp, 2);
    if (s < best) { best = s; ch = t[k].ch; }
  }
  return { ch: ch, dist: best };
}
function otsu(gray, n) {
  var h = new Array(256).fill(0), i; for (i = 0; i < n; i++) h[gray[i]]++;
  var sum = 0; for (i = 0; i < 256; i++) sum += i * h[i];
  var sB = 0, wB = 0, mx = 0, th = 128;
  for (i = 0; i < 256; i++) { wB += h[i]; if (!wB) continue; var wF = n - wB; if (!wF) break; sB += i * h[i]; var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > mx) { mx = v; th = i; } }
  return th;
}
/* canvas: صورة (أبيض/أسود أو ملونة). بترجع {text, ok, glyphs, unknown} */
function readCanvas(src) {
  var sc = Math.min(1, 1100 / Math.max(src.width, src.height));
  var W = Math.max(1, Math.round(src.width * sc)), H = Math.max(1, Math.round(src.height * sc));
  var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  var cx = cv.getContext('2d'); cx.drawImage(src, 0, 0, W, H);
  var d = cx.getImageData(0, 0, W, H).data, gray = new Uint8Array(W * H), i;
  for (i = 0; i < W * H; i++) gray[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
  var th = otsu(gray, W * H), dark = 0;
  for (i = 0; i < W * H; i++) if (gray[i] < th) dark++;
  var inv = dark > W * H * 0.5;
  var fg = new Uint8Array(W * H);
  for (i = 0; i < W * H; i++) fg[i] = (inv ? gray[i] >= th : gray[i] < th) ? 1 : 0;
  var lab = new Int32Array(W * H), comps = [], stack = new Int32Array(W * H);
  for (var p = 0; p < W * H; p++) {
    if (!fg[p] || lab[p]) continue;
    var id = comps.length + 1, sp = 0, c = { x0: W, y0: H, x1: 0, y1: 0, n: 0, id: id };
    stack[sp++] = p; lab[p] = id;
    while (sp) {
      var q = stack[--sp], x = q % W, y = (q / W) | 0;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x > 0 && fg[q - 1] && !lab[q - 1]) { lab[q - 1] = id; stack[sp++] = q - 1; }
      if (x < W - 1 && fg[q + 1] && !lab[q + 1]) { lab[q + 1] = id; stack[sp++] = q + 1; }
      if (y > 0 && fg[q - W] && !lab[q - W]) { lab[q - W] = id; stack[sp++] = q - W; }
      if (y < H - 1 && fg[q + W] && !lab[q + W]) { lab[q + W] = id; stack[sp++] = q + W; }
    }
    comps.push(c);
    if (comps.length > 4000) return { text: '', ok: false, glyphs: 0, unknown: 0 };
  }
  comps = comps.filter(function (c) { return c.n >= 6 && (c.x1 - c.x0 + 1) < W * 0.9; });
  if (!comps.length) return { text: '', ok: false, glyphs: 0, unknown: 0 };
  var hs = comps.map(function (c) { return c.y1 - c.y0 + 1; }).sort(function (a, b) { return a - b; });
  var Hm = hs[Math.floor(hs.length * 0.75)] || hs[hs.length - 1];
  if (Hm < 14) return { text: '', ok: false, glyphs: 0, unknown: 0 };
  /* دمج الأجزاء المتراكبة (÷ = ٪) */
  var merged = true;
  while (merged) {
    merged = false;
    outer: for (var a = 0; a < comps.length; a++) for (var b = a + 1; b < comps.length; b++) {
      var A = comps[a], B = comps[b];
      var ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1, wa = A.x1 - A.x0 + 1, wb = B.x1 - B.x0 + 1;
      var gap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
      if (ox > 0.5 * Math.min(wa, wb) && gap < 0.45 * Hm && gap > -Hm * 0.2 && (A.y1 - A.y0 + 1 < 0.75 * Hm || B.y1 - B.y0 + 1 < 0.75 * Hm)) {
        A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1); A.n += B.n; A.parts = (A.parts || 1) + (B.parts || 1);
        comps.splice(b, 1); merged = true; break outer;
      }
    }
  }
  comps.forEach(function (c) { c.cy = (c.y0 + c.y1) / 2; });
  comps.sort(function (a, b) { return a.cy - b.cy; });
  var lines = [];
  comps.forEach(function (c) {
    var ln = lines[lines.length - 1];
    if (ln && c.cy <= ln.y1 + 0.35 * Hm && c.cy >= ln.y0 - 0.35 * Hm) { ln.c.push(c); ln.y0 = Math.min(ln.y0, c.y0); ln.y1 = Math.max(ln.y1, c.y1); }
    else lines.push({ c: [c], y0: c.y0, y1: c.y1 });
  });
  var total = 0, unknown = 0, digits = 0, out = [];
  lines.forEach(function (ln) {
    ln.c.sort(function (a, b) { return a.x0 - b.x0; });
    var top = ln.y0, bot = ln.y1, lh = Math.max(bot - top + 1, Hm * 0.8), s = '', prevX = null;
    ln.c.forEach(function (c) {
      var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, ch;
      if (prevX !== null && c.x0 - prevX > 0.7 * Hm) s += ' ';
      prevX = c.x1;
      var rel = (c.cy - top) / lh;
      if (h < 0.5 * Hm && w < 0.5 * Hm && w / h < 1.8 && w / h > 0.5 && !c.parts) { /* نقطة: صفر عربي (٠) أو فاصلة عشرية */
        ch = rel > 0.72 ? '.' : '0'; total++; if (ch === '0') digits++; s += ch; return;
      }
      if (h < 0.3 * Hm && w >= 0.4 * Hm && !c.parts) {
        if (rel > 0.3 && rel < 0.75 && w / h > 2) { s += '-'; total++; }
        return;
      }
      var bin = function (x, y) { return x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && fg[y * W + x] === 1; };
      var r = classify(bitmapOf(bin, W, c), Math.log(w / h));
      total++;
      if (r.dist > 0.2) { unknown++; s += '?'; return; }
      ch = MAP[r.ch] || r.ch; if (/[0-9]/.test(ch)) digits++; s += ch;
    });
    out.push(s);
  });
  return { text: out.join('\n'), ok: total > 0 && digits > 0 && unknown / total <= 0.2, glyphs: total, unknown: unknown, digits: digits };
}
root.GlyphOCR = { readCanvas: readCanvas, buildTemplates: buildTemplates };
})(window);
