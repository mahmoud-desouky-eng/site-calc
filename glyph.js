/* قارئ الأرقام من الصور: محرك محلي بالكامل، بيشتغل من غير إنترنت خالص.
   بيقرا الأرقام الإنجليزية (0123456789) والعربية (٠١٢٣٤٥٦٧٨٩) والعلامات الحسابية
   من صورة مطبوعة، ويرجّع لكل رقم درجة ثقة عشان تعرف اللي محتاج تصحيح.
   v2: القوالب بتتبني وقت التشغيل من خطوط الجهاز (canvas) بأوزان وميل مختلف،
   والمطابقة بالارتباط المعياري على شبكة 16x16، وتقسيم/دمج الأشكال بيتختار بأفضل مجموع للسطر. */
(function (root) {
'use strict';

var G = 16;                                  /* شبكة المقارنة */
var DIG = '0123456789٠١٢٣٤٥٦٧٨٩';
var OPS = '+-×÷=()%/.,';
var LETTERS = 'acdefhkmnprtuvwxyACEFHKLMNPQRTUVWXY';  /* حروف مش شبه الأرقام: بتتحط عشان ترفض الكلام */
var SMALL = { '٠': 1, '.': 1, ',': 1, '٥': 2 };      /* العلامات اللي بتبقى صغيرة في السطر */
var FONTS = ['sans-serif', 'serif', 'monospace', 'Roboto', 'Noto Sans', 'Noto Serif', 'Noto Naskh Arabic',
  'Noto Sans Arabic', 'Droid Sans', 'Droid Sans Mono', 'Droid Arabic Naskh', 'Arial', 'Tahoma', 'Verdana',
  'Times New Roman', 'Courier New', 'Georgia', 'Segoe UI', 'Helvetica'];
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
    var sy = Math.round(y - (x - W / 2) * t);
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
  list.lab = lab;
  return list;
}


/* ---------------- قوالب الأرقام من خطوط الجهاز ---------------- */
var PARTNER = { '0': '٥', '٥': '0', '9': '٩', '٩': '9', '.': '٠', '٠': '.' };
function isArabicDigit(ch) { return ch >= '٠' && ch <= '٩'; }
function scriptOf(ch) { return isArabicDigit(ch) ? 'A' : (/[0-9]/.test(ch) ? 'L' : ''); }

/* عدد الفتحات المقفولة (زي جوف الـ 0 و 6 و 8 و 9) من قناع حبر w*h */
function holeCount(m, w, h) {
  if (w < 5 || h < 5) return 0;
  var seen = new Uint8Array(w * h), st = [], i, j, k, cnt = 0, minA = 0.03 * w * h;
  function push(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    k = y * w + x;
    if (seen[k] || m[k]) return;
    seen[k] = 1; st.push(k);
  }
  for (i = 0; i < w; i++) { push(i, 0); push(i, h - 1); }
  for (j = 0; j < h; j++) { push(0, j); push(w - 1, j); }
  while (st.length) { k = st.pop(); var x = k % w, y = (k / w) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
  for (k = 0; k < w * h; k++) {
    if (m[k] || seen[k]) continue;
    var a = 0; st.push(k); seen[k] = 1;
    while (st.length) {
      var q = st.pop(); a++;
      var qx = q % w, qy = (q / w) | 0;
      push(qx + 1, qy); push(qx - 1, qy); push(qx, qy + 1); push(qx, qy - 1);
    }
    if (a >= minA) cnt++;
  }
  return cnt;
}
/* شبكة G*G محفوظ فيها نسبة العرض للطول، بعد تنعيم خفيف عشان تتحمّل فرق سمك الخط */
function gridOfMask(m, w, h) {
  var s = Math.max(w, h) / G, gw = w / s, gh = h / s, ox = (G - gw) / 2, oy = (G - gh) / 2;
  var raw = new Float32Array(G * G), i, j, x, y;
  for (j = 0; j < G; j++) {
    var sy0 = (j - oy) * s, sy1 = sy0 + s;
    if (sy1 <= 0 || sy0 >= h) continue;
    sy0 = Math.max(0, sy0); sy1 = Math.min(h, sy1);
    var ya = Math.floor(sy0), yb = Math.max(ya + 1, Math.ceil(sy1));
    for (i = 0; i < G; i++) {
      var sx0 = (i - ox) * s, sx1 = sx0 + s;
      if (sx1 <= 0 || sx0 >= w) continue;
      sx0 = Math.max(0, sx0); sx1 = Math.min(w, sx1);
      var xa = Math.floor(sx0), xb = Math.max(xa + 1, Math.ceil(sx1)), sum = 0, c = 0;
      for (y = ya; y < yb && y < h; y++) for (x = xa; x < xb && x < w; x++) { sum += m[y * w + x]; c++; }
      raw[j * G + i] = c ? sum / c : 0;
    }
  }
  var t = new Float32Array(G * G), out = new Float32Array(G * G), k = [1, 2, 1];
  for (j = 0; j < G; j++) for (i = 0; i < G; i++) {
    var a = 0, b = 0;
    for (var d = -1; d <= 1; d++) { var xx = i + d; if (xx >= 0 && xx < G) { a += k[d + 1] * raw[j * G + xx]; b += k[d + 1]; } }
    t[j * G + i] = a / b;
  }
  for (j = 0; j < G; j++) for (i = 0; i < G; i++) {
    var a2 = 0, b2 = 0;
    for (var d2 = -1; d2 <= 1; d2++) { var yy = j + d2; if (yy >= 0 && yy < G) { a2 += k[d2 + 1] * t[yy * G + i]; b2 += k[d2 + 1]; } }
    out[j * G + i] = a2 / b2;
  }
  return center(out);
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
function maskBox(pix, S) {            /* pix: قايمة إحداثيات الحبر [x,y,...] */
  var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, i;
  for (i = 0; i < pix.length; i += 2) {
    if (pix[i] < x0) x0 = pix[i]; if (pix[i] > x1) x1 = pix[i];
    if (pix[i + 1] < y0) y0 = pix[i + 1]; if (pix[i + 1] > y1) y1 = pix[i + 1];
  }
  var w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h);
  for (i = 0; i < pix.length; i += 2) m[(pix[i + 1] - y0) * w + pix[i] - x0] = 1;
  return { m: m, w: w, h: h };
}
function buildTemplates() {
  if (tpl) return tpl;
  var metas = [], vecs = [], seen = {};
  var S = 130, FS = 90, c = canvas(S, S), cx = c.getContext('2d');
  var chars = (DIG + OPS + LETTERS).split(''), SK = [0, 0.2, -0.2];
  var WTS = [['400', 0], ['700', 0], ['700', 3.5]];
  for (var f = 0; f < FONTS.length; f++) {
    for (var w = 0; w < WTS.length; w++) {
      for (var gi = 0; gi < chars.length; gi++) {
        var ch = chars[gi], isL = LETTERS.indexOf(ch) >= 0;
        if (isL && (w === 2 || f > 3 || f === 0 && false)) continue;       /* الحروف: خطوط قليلة تكفي للرفض */
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, S, S);
        cx.fillStyle = '#000'; cx.strokeStyle = '#000'; cx.textBaseline = 'alphabetic'; cx.direction = 'ltr';
        cx.font = WTS[w][0] + ' ' + FS + 'px "' + FONTS[f] + '", ' + (f === 2 || f === 9 || f === 15 ? 'monospace' : f === 1 || f === 5 || f === 14 || f === 16 ? 'serif' : 'sans-serif');
        cx.fillText(ch, 20, 100);
        if (WTS[w][1]) { cx.lineWidth = WTS[w][1]; cx.lineJoin = 'round'; cx.strokeText(ch, 20, 100); }
        var d = cx.getImageData(0, 0, S, S).data, pix = [], x, y;
        for (y = 0; y < S; y++) for (x = 0; x < S; x++) if (d[(y * S + x) * 4] < 128) { pix.push(x, y); }
        if (pix.length < 8) continue;
        var base = maskBox(pix, S);
        if (base.w < 2 || base.h < 2) continue;
        var holes = holeCount(base.m, base.w, base.h);
        for (var si = 0; si < SK.length; si++) {
          if (isL && si) continue;
          var mb = base;
          if (SK[si]) {
            var p2 = new Array(pix.length), mid = (S) / 2;
            for (var q = 0; q < pix.length; q += 2) { p2[q] = Math.round(pix[q] + (100 - pix[q + 1]) * SK[si]); p2[q + 1] = pix[q + 1]; }
            /* ملّي الفجوات اللي بتطلع من القص */
            mb = maskBox(p2, S);
            var m3 = mb.m, ww = mb.w, hh = mb.h, fill = new Uint8Array(m3), xx, yy;
            for (yy = 0; yy < hh; yy++) for (xx = 1; xx < ww - 1; xx++) if (!m3[yy * ww + xx] && m3[yy * ww + xx - 1] && m3[yy * ww + xx + 1]) fill[yy * ww + xx] = 1;
            mb = { m: fill, w: ww, h: hh };
          }
          var v = gridOfMask(mb.m, mb.w, mb.h), key = ch + ':';
          for (var kk = 0; kk < v.length; kk += 2) key += Math.round(v[kk] * 12) + ',';
          if (seen[key]) continue;
          seen[key] = 1;
          vecs.push(v);
          metas.push({ ch: ch, asp: Math.log(mb.w / mb.h), holes: holes, small: SMALL[ch] || 0, letter: isL ? 1 : 0 });
        }
      }
    }
  }
  var arr = new Float32Array(vecs.length * G * G);
  for (var t = 0; t < vecs.length; t++) arr.set(vecs[t], t * G * G);
  tpl = { arr: arr, meta: metas, n: vecs.length };
  return tpl;
}

/* ---------------- تمييز الشكل ---------------- */
/* بيرجّع كل الدرجات لكل حرف، عشان نختار بالسياق (إنجليزي/عربي) بعدين */
function scoreGlyph(m, w, h, hRel) {
  var T = buildTemplates(), v = gridOfMask(m, w, h), asp = Math.log(w / h), holes = holeCount(m, w, h);
  var N = G * G, tab = {}, ltab = {}, i, k;
  var small = hRel < 0.62;
  for (i = 0; i < T.n; i++) {
    var mt = T.meta[i];
    if (small ? !mt.small : (mt.small === 1)) continue;
    var s = 0, off = i * N;
    for (k = 0; k < N; k++) s += v[k] * T.arr[off + k];
    s -= 0.08 * Math.abs(asp - mt.asp);
    if (holes !== mt.holes && !mt.small) s -= 0.07;
    var tb = mt.letter ? ltab : tab;
    if (!(mt.ch in tb) || s > tb[mt.ch]) tb[mt.ch] = s;
  }
  return { tab: tab, ltab: ltab };
}
function pickBest(tab, ltab, allowed) {
  var rank = [], c;
  for (c in tab) if (!allowed || allowed(c)) rank.push([c, tab[c]]);
  rank.sort(function (a, b) { return b[1] - a[1]; });
  var bestLetter = -1;
  for (c in ltab) if (ltab[c] > bestLetter) bestLetter = ltab[c];
  return { rank: rank, bestLetter: bestLetter };
}
function decide(sc) {
  var p = pickBest(sc.tab, sc.ltab);
  var rank = p.rank;
  if (!rank.length) return { ch: '?', conf: 0, score: 0, alts: [], tab: sc.tab };
  var best = rank[0][1], ch = rank[0][0], second = -1, i;
  for (i = 1; i < rank.length; i++) { if (rank[i][0] === PARTNER[ch]) continue; second = rank[i][1]; break; }
  if (second < 0) second = best - 0.3;
  var conf = (best - second) / 0.10;
  if (conf > 1) conf = 1; if (conf < 0) conf = 0;
  if (p.bestLetter > best + 0.01) { ch = '?'; conf = 0; }               /* شكل حرف مش رقم */
  else if (p.bestLetter > best - 0.02) conf = Math.min(conf, 0.4);
  if (best < 0.70) { ch = '?'; conf = 0; }                               /* مش شكل رقم معروف */
  else if (best < 0.78) conf *= 0.7;
  var alts = [];
  for (i = 1; i < rank.length && alts.length < 3; i++) alts.push(rank[i][0]);
  return { ch: ch, conf: conf, score: best, alts: alts, tab: sc.tab };
}

/* فحص الشكل قبل المطابقة: الشرطة، النقطة، الصفر العربي، والخمسة العربية */
function barCountM(m, w, h) {
  var prev = 0, cnt = 0, y, x;
  for (y = 0; y < h; y++) {
    var n = 0;
    for (x = 0; x < w; x++) if (m[y * w + x]) n++;
    var on = n > 0.5 * w ? 1 : 0;
    if (on && !prev) cnt++;
    prev = on;
  }
  return cnt;
}
function preRule(m, w, h, rel, lh, bot) {
  if (h <= 0.45 * lh && w >= 1.5 * h) {
    if (w < 0.2 * lh) return { ch: '?', conf: 0, score: 0.3, alts: [], skip: true };
    if (h < 0.2 * lh && (rel > 0.82 || rel < 0.2)) return { ch: '?', conf: 0, score: 0.3, alts: [], skip: true };   /* خط جدول متقطع تحت أو فوق الأرقام: مش ناقص */
    if (barCountM(m, w, h) >= 2) return { ch: '=', conf: 0.8, score: 1, alts: ['-'] };
    return { ch: '-', conf: 0.9, score: 1, alts: ['=', '.'] };
  }
  if (h <= 0.24 * lh || (h <= 0.34 * lh && w >= 0.75 * h && w <= 1.6 * h && rel > 0.62 && bot <= 1.04 && !holeCount(m, w, h))) {
    if (holeCount(m, w, h)) return { ch: '٥', conf: 0.5, score: 1, alts: ['0', '٠'] };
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
        A.area += B.area; A.ids = A.ids.concat(B.ids);
        list.splice(b, 1); merged = true; break outer;
      }
    }
  }
  return list;
}

/* ---------------- تقسيم السطر لأشكال: دمج المكسور وفصل الملزوق ---------------- */
function inSet(set, l) { return l > 0 && set[l] === 1; }

/* أماكن فصل ممكنة جوّه شكل عريض (أعمدة حبرها قليل) */
function cutCols(p, lh, lab, W) {
  var w = p.x1 - p.x0 + 1, h = p.y1 - p.y0 + 1, cnt = new Int32Array(w), x, y;
  for (x = 0; x < w; x++) for (y = p.y0; y <= p.y1; y++) if (inSet(p.set, lab[y * W + p.x0 + x])) cnt[x]++;
  var lo = Math.ceil(0.18 * lh), cand = [];
  for (x = lo; x < w - lo; x++) {
    var l = cnt[x - 1], r = cnt[x + 1];
    if (cnt[x] <= 0.34 * h && cnt[x] <= l && cnt[x] <= r && (cnt[x] < l || cnt[x] < r || x === lo)) cand.push([x, cnt[x]]);
  }
  cand.sort(function (a, b) { return a[1] - b[1]; });
  var pick = [];
  cand.forEach(function (c) {
    if (pick.length >= 5) return;
    for (var i = 0; i < pick.length; i++) if (Math.abs(pick[i] - c[0]) < 0.22 * lh) return;
    pick.push(c[0]);
  });
  pick.sort(function (a, b) { return a - b; });
  return pick.map(function (c) { return p.x0 + c; });
}

function segmentLine(parts, lh, top, ctx) {
  var lab = ctx.lab, W = ctx.W, atoms = [];
  parts.sort(function (a, b) { return a.x0 - b.x0; });
  parts.forEach(function (p, bi) {
    p.set = {};
    p.ids.forEach(function (id) { p.set[id] = 1; });
    var w = p.x1 - p.x0 + 1, h = p.y1 - p.y0 + 1;
    var cuts = (w > 0.8 * lh && h > 0.5 * lh) ? cutCols(p, lh, lab, W) : [];
    var xs = [p.x0], i;
    cuts.forEach(function (c) { xs.push(c + 1); });
    xs.push(p.x1 + 1);
    for (i = 0; i + 1 < xs.length; i++) {
      var ax0 = xs[i], ax1 = xs[i + 1] - 1, y0 = 1e9, y1 = -1, x, y;
      for (x = ax0; x <= ax1; x++) for (y = p.y0; y <= p.y1; y++) if (inSet(p.set, lab[y * W + x])) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (y1 < 0) continue;
      atoms.push({ set: p.set, ids: p.ids, x0: ax0, x1: ax1, y0: y0, y1: y1, blob: bi, part: xs.length > 2 });
    }
  });
  var n = atoms.length, memo = {};
  function hyp(i, j) {
    var key = i * 64 + j;
    if (memo[key]) return memo[key];
    var set = {}, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, k;
    for (k = i; k <= j; k++) {
      var a = atoms[k];
      for (var id in a.set) set[id] = 1;
      if (a.x0 < x0) x0 = a.x0; if (a.x1 > x1) x1 = a.x1;
      if (a.y0 < y0) y0 = a.y0; if (a.y1 > y1) y1 = a.y1;
    }
    var w = x1 - x0 + 1, h = y1 - y0 + 1, m = new Uint8Array(w * h), x, y;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) if (inSet(set, lab[(y0 + y) * W + x0 + x])) m[y * w + x] = 1;
    var rel = ((y0 + y1) / 2 - top) / lh;
    var r = preRule(m, w, h, rel, lh, (y1 - top) / lh);
    if (!r && j - i === 2 && w >= 0.8 * h && w <= 1.7 * h) {        /* علامة النسبة %: حلقتين وشرطة مايلة بينهم */
      var A = atoms[i], B = atoms[j], ringOf = function (at) {
        var aw = at.x1 - at.x0 + 1, ah = at.y1 - at.y0 + 1, am = new Uint8Array(aw * ah), xx, yy;
        for (yy = 0; yy < ah; yy++) for (xx = 0; xx < aw; xx++) if (inSet(at.set, lab[(at.y0 + yy) * W + at.x0 + xx])) am[yy * aw + xx] = 1;
        return holeCount(am, aw, ah) > 0 && ah < 0.8 * h && aw < 0.6 * w;
      };
      if (ringOf(A) && ringOf(B) && A.y0 <= y0 + 0.15 * h && B.y1 >= y1 - 0.15 * h) r = { ch: '%', conf: 0.9, score: 1.2, alts: [], tab: {}, pct: true };
    }
    if (!r) {
      var hr = h / lh;
      r = decide(scoreGlyph(m, w, h, hr));
      r.sc2 = null;
    }
    var partial = false;
    for (k = i; k <= j; k++) if (atoms[k].part) partial = true;
    if (partial && !r.pct && ((r.ch && '()/%+-×÷='.indexOf(r.ch) >= 0) || (h < 0.6 * lh && r.ch !== '.' && r.ch !== ','))) { r = { ch: '?', conf: 0, score: 0.3, alts: [], tab: r.tab }; }
    if (partial && !r.pct && r.ch !== '?' && (r.score || 0) < 0.9) { r.conf = Math.min(r.conf, 0.4); }   /* شكل متقسّم بدرجة مش عالية: يتعلّم مشكوك فيه */
    var out = { partial: partial, r: r, x0: x0, y0: y0, x1: x1, y1: y1, w: w, h: h, rel: rel, ok: true };
    memo[key] = out;
    return out;
  }
  var V = [0], from = [-1], j, k, TAU = 0.55;
  for (j = 1; j <= n; j++) {
    var bestV = -1e9, bestK = j - 1;
    for (k = j - 1; k >= 0 && j - k <= 4; k--) {
      if (k < j - 1) {                                    /* دمج: لازم متجاورين ومجموع العرض معقول */
        var a = atoms[k + (j - 1 - k)], gapOk = true, q;
        for (q = k; q < j - 1; q++) if (atoms[q + 1].x0 - atoms[q].x1 - 1 > 0.12 * lh) gapOk = false;
        if (!gapOk) break;
        if (atoms[j - 1].x1 - atoms[k].x0 + 1 > 1.35 * lh) break;
      }
      var hy = hyp(k, j - 1);
      var s = hy.r.score || 0, gain = (hy.r.ch === '?' ? Math.min(s, 0.5) : s) - TAU;
      if (k < j - 1) gain -= 0.03;
      if (hy.partial) gain -= 0.18;                       /* الفصل جوّه شكل واحد محتاج دليل أقوى */                        /* تفضيل الأشكال المنفصلة لو الدرجة قريبة */
      if (V[k] + gain > bestV) { bestV = V[k] + gain; bestK = k; }
    }
    V[j] = bestV; from[j] = bestK;
  }
  var res = [];
  for (j = n; j > 0; j = from[j]) res.push(hyp(from[j], j - 1));
  res.reverse();
  return res;
}

function assemble(ink, W, H, comps0) {
  var comps = comps0, lab = comps0.lab;
  if (!comps.length) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'empty' };
  comps.forEach(function (c, i) { c.ids = [i + 1]; });

  var hs = comps.filter(function (c) { return c.area >= 12; }).map(function (c) { return c.y1 - c.y0 + 1; }).sort(function (a, b) { return a - b; });
  var h90 = hs[Math.floor(hs.length * 0.9)] || 0;
  var medH = median(hs.filter(function (x) { return x >= 0.5 * h90; })) || 0;
  if (medH < 10) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'small' };

  comps = comps.filter(function (c) {
    var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
    if (c.area < 4) return false;
    if (h < 0.13 * medH && w < 0.13 * medH) return false;      /* ذرة تراب */
    if (w > 0.95 * W || h > 0.95 * H) return false;             /* خط أو إطار */
    if (Math.min(w, h) < 0.2 * medH && Math.max(w, h) > 2.5 * medH) return false;   /* خط جدول */
    if (h > 4 * medH || w > 8 * medH) return false;
    return true;
  });
  if (!comps.length) return { text: '', glyphs: [], lines: [], ok: false, digits: 0, unknown: 0, conf: 0, note: 'empty' };

  /* نقطة جوّه شكل تاني (زي نقطة الصفر في الخطوط الأحادية) تتضم له */
  var kept = [];
  comps.forEach(function (b) {
    for (var i = 0; i < comps.length; i++) {
      var a = comps[i];
      if (a === b || a.area <= b.area) continue;
      if (a.x0 <= b.x0 && a.x1 >= b.x1 && a.y0 <= b.y0 && a.y1 >= b.y1 && (a.y1 - a.y0) < 1.6 * medH && (a.x1 - a.x0) < 1.4 * medH) {
        a.ids = a.ids.concat(b.ids); a.area += b.area; return;
      }
    }
    kept.push(b);
  });
  comps = kept;

  var lines = groupLines(comps, medH);
  /* فاصلة نازلة تحت السطر ممكن تتفصل في سطر لوحدها: نرجّعها لسطرها */
  lines.sort(function (a, b) { return (a.y1 - a.y0) - (b.y1 - b.y0); });
  for (var li = 0; li < lines.length; li++) {
    var sm = lines[li], smH = sm.y1 - sm.y0 + 1, host = null;
    for (var lj = lines.length - 1; lj > li; lj--) {
      var hl = lines[lj], hH = hl.y1 - hl.y0 + 1, hx0 = 1e9, hx1 = -1;
      hl.c.forEach(function (c) { if (c.x0 < hx0) hx0 = c.x0; if (c.x1 > hx1) hx1 = c.x1; });
      var sx0 = 1e9, sx1 = -1;
      sm.c.forEach(function (c) { if (c.x0 < sx0) sx0 = c.x0; if (c.x1 > sx1) sx1 = c.x1; });
      if (smH < 0.5 * hH && sm.cy > hl.y0 + 0.5 * hH && sm.cy < hl.y1 + 0.5 * hH && sx0 >= hx0 && sx1 <= hx1) { host = hl; break; }
    }
    if (host) {
      host.c = host.c.concat(sm.c);
      host.y1 = Math.max(host.y1, sm.y1); host.y0 = Math.min(host.y0, sm.y0); host.cy = (host.y0 + host.y1) / 2;
      lines.splice(li, 1); li--;
    }
  }
  lines.sort(function (a, b) { return a.cy - b.cy; });
  var outLines = [], glyphs = [], tokens = [], total = 0, unknown = 0, digits = 0, confSum = 0, soFar = '';
  var ctx = { lab: lab, W: W };
  var isD = function (ch) { return /[0-9٠-٩]/.test(ch); };

  lines.forEach(function (ln) {
    var parts = mergeParts(ln.c.slice(), medH);
    var hsL = parts.map(function (c) { return c.y1 - c.y0 + 1; }).sort(function (a, b) { return a - b; });
    var hmax = hsL[Math.floor(hsL.length * 0.9)] || hsL[hsL.length - 1];
    var lh = median(hsL.filter(function (x) { return x >= 0.8 * hmax; })) || medH;
    var top = ln.y0;

    var segs = segmentLine(parts, lh, top, ctx), items = [];
    segs.forEach(function (sg) {
      var c = { x0: sg.x0, y0: sg.y0, x1: sg.x1, y1: sg.y1 };
      var r = sg.r;
      if (r.skip) return;
      /* حروف صغيرة أو أشكال مش مطبوعة بوضوح: ما نخمّنش رقم */
      var shortD = /[0-9٠-٩]/.test(r.ch) && sg.h / lh >= 0.55 && sg.h / lh < 0.85;
      if (shortD && r.ch !== '٥' && r.ch !== '0') { r.ch = '?'; r.conf = 0; shortD = false; }
      items.push({ c: c, r: r, w: sg.w, h: sg.h, rel: sg.rel, shortD: shortD });
    });

    /* سياق السطر: عربي ولا إنجليزي؟ بيحل التباس ٠/0 و ٥/0 و 9/٩ */
    var vA = 0, vL = 0;
    items.forEach(function (it) {
      var ch = it.r.ch, tab = it.r.tab;
      if (!tab || !isD(ch) || PARTNER[ch]) return;
      if (isArabicDigit(ch)) vA += it.r.conf + 0.2; else vL += it.r.conf + 0.2;
    });
    var arLine = vA > vL;
    var decided = vA !== vL;
    items.forEach(function (it) {
      var ch = it.r.ch, tab = it.r.tab;
      if (!tab || !PARTNER[ch] || ch === '?') return;
      var want = decided ? (arLine ? PARTNER[ch] in tab && isArabicDigit(PARTNER[ch]) ? PARTNER[ch] : ch : (isArabicDigit(ch) ? PARTNER[ch] : ch)) : (ch === '٥' || ch === '٩' ? PARTNER[ch] : ch);
      if (!decided && (ch === '٥' || ch === '٩') && (tab[ch] - tab[PARTNER[ch]]) > 0.04) want = ch;
      if (decided && tab[ch] - tab[want] > 0.06) want = ch;    /* الفرق كبير: صدّق الشكل */
      if (want !== ch) { it.r.alts = [ch].concat(it.r.alts || []).slice(0, 3); it.r.ch = want; }
    });
    items.forEach(function (it, idx) {
      if (!it.shortD) return;                      /* ٥ أقصر من الباقي: مقبولة بس جنب رقم عربي */
      var L = items[idx - 1], R = items[idx + 1];
      var nb = function (n) { return n && isArabicDigit(n.r.ch) && n.r.ch !== '٥' && n.r.ch !== '٠'; };
      if (!(it.r.ch === '٥' && (nb(L) || nb(R) || (L && L.r.ch === '٥' && !L.shortD) || (R && R.r.ch === '٥' && !R.shortD)))) { it.r.ch = '?'; it.r.conf = 0; }
    });
    items.forEach(function (it) {
      var ch = it.r.ch;
      if (ch === '.' || ch === '٠') {
        /* في سطر عربي النقطة معناها صفر (٠) إلا لو نازلة تحت = فاصلة عشرية */
        ch = arLine && it.rel < 0.82 ? '٠' : '.';
        if (ch !== it.r.ch) { it.r.alts = [it.r.ch].concat(it.r.alts || []).slice(0, 3); it.r.ch = ch; }
      }
    });

    /* علامات لوحدها وسط كلام مش عملية حسابية: نشيلها */
    items.forEach(function (it, idx) {
      var ch = it.r.ch, L = items[idx - 1], R = items[idx + 1];
      if (ch === '-' || ch === '=') {
        /* ناقص قبل رقم من غير رقم قبله = علامة سالب: نحتفظ بيها مع الرقم اللي بعدها */
        if (ch === '-' && R && isD(R.r.ch) && (!(L && isD(L.r.ch)) || it.c.x0 - L.c.x1 > 0.7 * lh) && R.c.x0 - it.c.x1 < 0.9 * lh && it.r.conf >= 0.5) it.neg = true;
        else if (!(L && R && isD(L.r.ch) && isD(R.r.ch))) { it.r.ch = '?'; it.r.conf = 0; }
      } else if (ch === '.' || ch === '٠' || ch === ',') {
        if (!((L && isD(L.r.ch)) || (R && isD(R.r.ch)))) { it.r.ch = '?'; it.r.conf = 0; }
      }
    });

    /* رقم لوحده وسط حروف = غالبًا حرف متقريء غلط */
    var words = [], cur = [];
    items.forEach(function (it) {
      if (cur.length && it.c.x0 - cur[cur.length - 1].c.x1 > 0.3 * lh) { words.push(cur); cur = []; }
      cur.push(it);
    });
    if (cur.length) words.push(cur);
    words.forEach(function (w) {
      if (w.length < 3) return;
      var d = 0, u = 0;
      w.forEach(function (it) { if (isD(it.r.ch)) d++; else if (it.r.ch === '?') u++; });
      if (d === 0 || d > u) return;
      if (u >= 4 && u >= 2 * d) { w.forEach(function (it) { if (isD(it.r.ch)) { it.r.ch = '?'; it.r.conf = 0; } }); return; }
      w.forEach(function (it, i) {
        if (!isD(it.r.ch)) return;
        var L = w[i - 1], R = w[i + 1];
        if ((!L || L.r.ch === '?') && (!R || R.r.ch === '?')) { it.r.ch = '?'; it.r.conf = 0; }
      });
    });

    /* تجميع الأرقام الكاملة: 64,834,399.00 أو ١٧٬٥١١٬٠٧٢٫٣٦ كرقم واحد */
    var gaps = [];
    for (var gi = 1; gi < items.length; gi++) if (isD(items[gi].r.ch) && isD(items[gi - 1].r.ch)) gaps.push(Math.max(0, items[gi].c.x0 - items[gi - 1].c.x1 - 1));
    var mg = gaps.length ? median(gaps) : 0.2 * lh;
    var thr = Math.min(0.6 * lh, Math.max(0.36 * lh, 2.4 * mg + 0.1 * lh));
    var tcur = [], tprevX = null, tunsure = false;
    var isSep = function (ch) { return /[.,٫٬]/.test(ch); };
    var flushTok = function () {
      /* ما نخلّيش الفاصلة تفضل في آخر الرقم */
      while (tcur.length && isSep(tcur[tcur.length - 1].r.ch)) { tcur.pop(); tunsure = true; }
      while (tcur.length && isSep(tcur[0].r.ch) && tcur.length > 1 && !(tcur[0].r.ch === '.' && isD(tcur[1].r.ch))) tcur.shift();
      if (tcur.length > 1 && tcur[0].r.ch === '.') {      /* نقطة بعد حرف (زي No. 7) مش فاصلة عشرية */
        var pi = items.indexOf(tcur[0]) - 1;
        if (pi >= 0 && items[pi].r.ch === '?') tcur.shift();
      }
      if (tcur.length) {
        var str = tcur.map(function (it) { return it.r.ch === '?' ? '.' : it.r.ch; }).join('');
        /* آخر فاصلة بعدها رقم أو اتنين بس = علامة عشرية مش فاصل آلاف */
        var lm = str.match(/^(.*)[,٫٬]([0-9٠-٩]{1,2})$/);
        if (lm && /[0-9٠-٩]/.test(lm[1])) str = lm[1] + '.' + lm[2];
        var digs = (str.match(/[0-9٠-٩]/g) || []).length;
        if (digs >= 1) {
          var mn = 1;
          tcur.forEach(function (it) { if (isD(it.r.ch) && it.r.conf < mn) mn = it.r.conf; });
          if (tunsure) mn = Math.min(mn, 0.45);   /* فيها علامة مش متأكد منها: تتعلّم كرقم مشكوك فيه */
          /* جيران الرقم: حرف عربي لازق فيه = الرقم جزء من كلام (مش مبلغ)، وشرطة مش مقروءة قبله = ممكن يكون سالب */
          var i0 = items.indexOf(tcur[0]), i1 = items.indexOf(tcur[tcur.length - 1]);
          var NL = items[i0 - 1], NR = items[i1 + 1], inText = false, bar = false, odd = false, g2, hr2;
          if (NL && NL.r.ch === '?') {
            g2 = tcur[0].c.x0 - NL.c.x1; hr2 = NL.h / lh;
            if (g2 < 0.9 * lh) { if (hr2 >= 0.4) inText = true; else odd = true; if (hr2 < 0.3 && NL.w / lh > 0.2 && NL.rel > 0.25 && NL.rel < 0.8) bar = true; }
          }
          if (NR && NR.r.ch === '?') {
            g2 = NR.c.x0 - tcur[tcur.length - 1].c.x1; hr2 = NR.h / lh;
            if (g2 < 0.9 * lh) { if (hr2 >= 0.4) inText = true; else odd = true; }
          }
          if (/^-?[0-9٠-٩]+$/.test(str)) {   /* رقم صحيح من غير فواصل ولا كسور في سطر فيه كلام: مش مبلغ مضمون */
            var near = items.some(function (o) { return o.r.ch === '?' && o.h / lh >= 0.4; });
            if (near) { inText = true; }
          }
          if (odd) mn = Math.min(mn, 0.45);   /* علامة مش مقروءة لازقة في الرقم: ممكن الرقم مقطوع */
          if (inText) mn = Math.min(mn, 0.3);
          if (bar) mn = Math.min(mn, 0.45);
          tokens.push({ s: str, conf: mn, unsure: tunsure || inText || bar || odd, text: inText, neg: str.charAt(0) === '-', x: tcur[0].c.x0, y: tcur[0].c.y0, h: tcur[0].c.y1 - tcur[0].c.y0 + 1 });
        }
      }
      tcur = []; tprevX = null; tunsure = false;
    };
    items.forEach(function (it, idx) {
      var ch = it.r.ch;
      /* نقطة صغيرة تحت السطر وسط أرقام = فاصلة عشرية، حتى لو مش متأكد منها */
      var dotish = ch === '?' && (it.h / lh) < 0.40 && it.rel > 0.60;
      if (!/[0-9٠-٩.,٫٬]/.test(ch) && !dotish && !it.neg) { flushTok(); return; }
      if (it.neg) flushTok();
      var gap = it.c.x0 - tprevX;
      var lim = (isSep(ch) || (tcur.length && isSep(tcur[tcur.length - 1].r.ch))) ? Math.max(thr, 0.7 * lh) : thr;
      if (tcur.length === 1 && tcur[0].neg) lim = Math.max(lim, 0.9 * lh);
      if (tcur.length && gap > lim) {
        var closeSplit = gap <= 0.9 * lh && /[0-9٠-٩]/.test(ch) && isD(tcur[tcur.length - 1].r.ch);
        if (closeSplit) tunsure = true;
        flushTok();
        if (closeSplit) { tunsure = true; if (tokens.length) { tokens[tokens.length - 1].unsure = true; tokens[tokens.length - 1].conf = Math.min(tokens[tokens.length - 1].conf, 0.45); } }
      }
      if (ch === '?') tunsure = true;
      if (tcur.length && isD(ch) && isD(tcur[tcur.length - 1].r.ch) && gap > 2.5 * mg + 0.08 * lh) tunsure = true;   /* فجوة مش طبيعية: ممكن فاصلة ضايعة */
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
function prepare(src, rect) {
  var sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
  if (!sw || !sh) return null;
  var sx = 0, sy = 0, cw = sw, ch = sh;
  if (rect && rect.w > 0 && rect.h > 0) {
    sx = Math.max(0, Math.min(sw - 8, Math.round(rect.x * sw)));
    sy = Math.max(0, Math.min(sh - 8, Math.round(rect.y * sh)));
    cw = Math.max(8, Math.min(sw - sx, Math.round(rect.w * sw)));
    ch = Math.max(8, Math.min(sh - sy, Math.round(rect.h * sh)));
  }
  var sc = 1, big = Math.max(cw, ch), maxSide = 1800, minSide = 1000;
  if (big > maxSide) sc = maxSide / big;
  else if (big < minSide) sc = Math.min(3, minSide / big);
  var W = Math.max(8, Math.round(cw * sc)), H = Math.max(8, Math.round(ch * sc));
  var c = canvas(W, H), cx = c.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
  cx.drawImage(src, sx, sy, cw, ch, 0, 0, W, H);
  var d = cx.getImageData(0, 0, W, H).data;
  var n = W * H, gray = new Float32Array(n), i;
  for (i = 0; i < n; i++) gray[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  var ink = binarize(gray, W, H);
  var ang = estimateSkew(ink, W, H);
  if (Math.abs(ang) >= 1.2) ink = shear(ink, W, H, ang); else ang = 0;
  return { ink: ink, W: W, H: H, ang: ang, sw: sw, sh: sh, sx: sx, sy: sy, cw: cw, ch: ch, sc: sc };
}

function readCanvas(src, rect) {
  var t0 = Date.now();
  var p = prepare(src, rect);
  if (!p) return { text: '', ok: false, glyphs: [], digits: 0, unknown: 0, conf: 0, note: 'bad' };
  var res = assemble(p.ink, p.W, p.H, components(p.ink, p.W, p.H));
  res.skew = p.ang;
  res.ms = Date.now() - t0;
  res.ink = renderInk(p.ink, p.W, p.H);
  return res;
}

/* تخمين عمود الأرقام: صفوف من 5 أرقام أو أكتر بنفس الارتفاع ومحاذية لبعض.
   بيرجّع مستطيل نسبي {x,y,w,h} على الصورة الأصلية، أو null لو مش لاقي حاجة واضحة. */
function guessRegion(src) {
  var p = prepare(src, null);
  if (!p) return null;
  var comps = components(p.ink, p.W, p.H).filter(function (c) { return c.area >= 6; });
  if (comps.length < 8) return null;
  var hs = comps.map(function (c) { return c.y1 - c.y0 + 1; }).sort(function (a, b) { return a - b; });
  var h90 = hs[Math.floor(hs.length * 0.9)] || 0;
  var medH = median(hs.filter(function (x) { return x >= 0.5 * h90; })) || 0;
  if (medH < 10) return null;
  comps = comps.filter(function (c) {
    var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
    return !(w > 0.95 * p.W || h > 0.95 * p.H || h > 4 * medH || w > 8 * medH || (Math.min(w, h) < 0.2 * medH && Math.max(w, h) > 2.5 * medH));
  });
  var lines = groupLines(comps, medH), runs = [];
  lines.forEach(function (ln) {
    var cs = ln.c.slice().sort(function (a, b) { return a.x0 - b.x0; });
    var hOf = function (c) { return c.y1 - c.y0 + 1; }, wOf = function (c) { return c.x1 - c.x0 + 1; };
    var i = 0;
    while (i < cs.length) {
      var h0 = hOf(cs[i]);
      if (h0 < 0.5 * medH || wOf(cs[i]) / h0 > 1.15) { i++; continue; }
      var run = [cs[i]], tl = [cs[i]], j = i + 1;
      while (j < cs.length) {
        var prev = run[run.length - 1], c = cs[j], g = c.x0 - prev.x1, hh = hOf(c);
        var mh = median(tl.map(hOf));
        if (g > 0.8 * mh) break;
        if (Math.abs(hh - mh) <= 0.14 * mh && wOf(c) / hh <= 1.15) { run.push(c); tl.push(c); j++; }
        else if (hh < 0.5 * mh) { run.push(c); j++; }
        else break;
      }
      var seps = 0, rb = Math.max.apply(null, tl.map(function (c) { return c.y1; })), rt = Math.min.apply(null, tl.map(function (c) { return c.y0; }));
      run.forEach(function (c) { if (tl.indexOf(c) < 0 && c.y0 >= rt + 0.5 * (rb - rt) && c.y1 <= rb + 0.35 * (rb - rt)) seps++; });
      if (tl.length >= 5 && seps >= 1) {
        var r = { x0: 1e9, y0: 1e9, x1: -1, y1: -1, n: tl.length, lh: median(tl.map(hOf)) };
        run.forEach(function (c) { r.x0 = Math.min(r.x0, c.x0); r.x1 = Math.max(r.x1, c.x1); r.y0 = Math.min(r.y0, c.y0); r.y1 = Math.max(r.y1, c.y1); });
        runs.push(r);
      }
      i = Math.max(j, i + 1);
    }
  });
  if (!runs.length) return null;
  var best = null, bestScore = -1;
  runs.forEach(function (a) {
    [['x1'], ['x0']].forEach(function (k) {
      var grp = runs.filter(function (b) { return Math.abs(b[k[0]] - a[k[0]]) < 2.2 * a.lh && Math.abs(b.lh - a.lh) < 0.25 * a.lh; });
      var sc = grp.reduce(function (t, b) { return t + b.n; }, 0);
      if (sc > bestScore) { bestScore = sc; best = grp; }
    });
  });
  var bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1, lh = best[0].lh;
  var gx0 = Math.min.apply(null, best.map(function (b) { return b.y0; })) - 1.5 * lh, gx1 = Math.max.apply(null, best.map(function (b) { return b.y1; })) + 1.5 * lh;
  var rows = runs.filter(function (b) { return Math.abs(b.lh - lh) < 0.25 * lh && b.y0 >= gx0 && b.y1 <= gx1; });
  if (rows.length >= best.length) best = rows;
  best.forEach(function (b) { bx0 = Math.min(bx0, b.x0); bx1 = Math.max(bx1, b.x1); by0 = Math.min(by0, b.y0); by1 = Math.max(by1, b.y1); });
  bx0 -= 0.7 * lh; bx1 += 0.7 * lh; by0 -= 0.6 * lh; by1 += 0.6 * lh;
  /* رجّع الإحداثيات من الصورة المعدّلة (بعد تصحيح الميل) للصورة الأصلية */
  var t = Math.tan(p.ang * Math.PI / 180), mid = p.W / 2;
  var oy0 = Math.min(by0 - (bx0 - mid) * t, by0 - (bx1 - mid) * t), oy1 = Math.max(by1 - (bx0 - mid) * t, by1 - (bx1 - mid) * t);
  var k = p.sc;
  var rx0 = Math.max(0, bx0 / k), rx1 = Math.min(p.cw, bx1 / k), ry0 = Math.max(0, oy0 / k), ry1 = Math.min(p.ch, oy1 / k);
  if (rx1 - rx0 < 8 || ry1 - ry0 < 8) return null;
  return { x: (p.sx + rx0) / p.sw, y: (p.sy + ry0) / p.sh, w: (rx1 - rx0) / p.sw, h: (ry1 - ry0) / p.sh };
}

root.GlyphOCR = { readCanvas: readCanvas, guessRegion: guessRegion, buildTemplates: buildTemplates };
})(window);
