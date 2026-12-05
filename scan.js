/* مسح ورقة بالكاميرا: صورة كاملة الدقة، كشف حواف الورقة، تعديل الأركان بالإيد،
   تصحيح المنظور وتحسين التباين، وبعدين الصورة تروح لقارئ الأرقام. كله جوه الصفحة من غير رفع. */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var MAXSRC = 4096, MAXOUT = 3000, MINOUT = 2000, MAXUP = 3;

/* ---------- حسابات (من غير DOM، قابلة للاختبار) ---------- */
function otsu(hist, total) {
  var sum = 0, i;
  for (i = 0; i < 256; i++) sum += i * hist[i];
  var sB = 0, wB = 0, best = 0, th = 128;
  for (i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    var wF = total - wB; if (!wF) break;
    sB += i * hist[i];
    var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; th = i; }
  }
  return th;
}

function boxBlur(src, w, h, r) {            /* تمويه صندوقي بالمجاميع التراكمية */
  var out = new Float32Array(w * h), ii = new Float64Array((w + 1) * (h + 1)), x, y;
  for (y = 0; y < h; y++) {
    var rs = 0;
    for (x = 0; x < w; x++) { rs += src[y * w + x]; ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + rs; }
  }
  for (y = 0; y < h; y++) {
    var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (x = 0; x < w; x++) {
      var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      var s = ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0];
      out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/* بيرجّع 4 أركان [فوق-شمال، فوق-يمين، تحت-يمين، تحت-شمال] بنسب 0..1، و ok=false لو رجع للافتراضي */
function detectQuad(gray, w, h) {
  var fb = { ok: false, q: [[0.06, 0.06], [0.94, 0.06], [0.94, 0.94], [0.06, 0.94]] };
  var bl = boxBlur(gray, w, h, Math.max(2, Math.round(Math.min(w, h) / 90)));
  var hist = new Array(256).fill(0), i;
  for (i = 0; i < w * h; i++) hist[Math.max(0, Math.min(255, bl[i] | 0))]++;
  var th = otsu(hist, w * h);
  var best = null;
  [1, -1].forEach(function (pol) {            /* الورقة الأفتح من المكتب، أو العكس */
    var mask = new Uint8Array(w * h);
    for (i = 0; i < w * h; i++) mask[i] = (pol > 0 ? bl[i] > th : bl[i] <= th) ? 1 : 0;
    var lab = new Int32Array(w * h), stack = new Int32Array(w * h);
    for (var s = 0; s < w * h; s++) {
      if (!mask[s] || lab[s]) continue;
      var sp = 0, cnt = 0, id = s + 1, mnS = 1e9, mxS = -1e9, mnD = 1e9, mxD = -1e9, tl, br, tr, bl2, touch = 0;
      stack[sp++] = s; lab[s] = id;
      while (sp) {
        var p = stack[--sp], px = p % w, py = (p / w) | 0; cnt++;
        var a = px + py, d = px - py;
        if (a < mnS) { mnS = a; tl = [px, py]; } if (a > mxS) { mxS = a; br = [px, py]; }
        if (d > mxD) { mxD = d; tr = [px, py]; } if (d < mnD) { mnD = d; bl2 = [px, py]; }
        if (px === 0 || py === 0 || px === w - 1 || py === h - 1) touch++;
        if (px > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1; }
        if (px < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1; }
        if (py > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = id; stack[sp++] = p - w; }
        if (py < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = id; stack[sp++] = p + w; }
      }
      if (cnt < 0.15 * w * h || cnt > 0.97 * w * h) continue;
      var q = [tl, tr, br, bl2];
      var area = Math.abs(((q[0][0] * q[1][1] - q[1][0] * q[0][1]) + (q[1][0] * q[2][1] - q[2][0] * q[1][1]) + (q[2][0] * q[3][1] - q[3][0] * q[2][1]) + (q[3][0] * q[0][1] - q[0][0] * q[3][1])) / 2);
      var fill = cnt / Math.max(1, area);        /* الورقة مليانة الرباعي بتاعها */
      var sc = cnt * Math.min(1, fill) * (fill > 0.8 ? 1 : 0.4) * (touch > 0.3 * (w + h) ? 0.7 : 1);
      if (!best || sc > best.sc) best = { sc: sc, q: q, fill: fill };
    }
  });
  if (!best || best.fill < 0.7) return fb;
  var cxm = 0, cym = 0;
  best.q.forEach(function (p) { cxm += p[0] / 4; cym += p[1] / 4; });
  /* نشدّ الرباعي شوية لجوه عشان حافة المكتب ما تدخلش في الصورة */
  return { ok: true, q: best.q.map(function (p) { return [(p[0] + (cxm - p[0]) * 0.012) / w, (p[1] + (cym - p[1]) * 0.012) / h]; }) };
}

function solveH(src, dst) {                   /* هوموجرافي 8 معاملات: src -> dst */
  var A = [], b = [], i, j, k;
  for (i = 0; i < 4; i++) {
    var x = src[i][0], y = src[i][1], u = dst[i][0], v = dst[i][1];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (i = 0; i < 8; i++) {
    var mx = i;
    for (j = i + 1; j < 8; j++) if (Math.abs(A[j][i]) > Math.abs(A[mx][i])) mx = j;
    var t = A[i]; A[i] = A[mx]; A[mx] = t; var tb = b[i]; b[i] = b[mx]; b[mx] = tb;
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (j = i + 1; j < 8; j++) {
      var f = A[j][i] / A[i][i];
      for (k = i; k < 8; k++) A[j][k] -= f * A[i][k];
      b[j] -= f * b[i];
    }
  }
  var xs = new Array(8);
  for (i = 7; i >= 0; i--) {
    var s = b[i];
    for (j = i + 1; j < 8; j++) s -= A[i][j] * xs[j];
    xs[i] = s / A[i][i];
  }
  return xs;
}

function dist(a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); }

/* تصحيح المنظور: gray = Uint8Array بأبعاد sw*sh، q = أركان بالبكسل. بيرجّع { w, h, data } رمادي */
function warpGray(gray, sw, sh, q) {
  var ow = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), oh = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  var k = Math.min(1, MAXOUT / Math.max(ow, oh));
  ow = Math.max(16, Math.round(ow * k)); oh = Math.max(16, Math.round(oh * k));
  var H = solveH([[0, 0], [ow, 0], [ow, oh], [0, oh]], q);
  if (!H) return null;
  var out = new Uint8Array(ow * oh), x, y;
  for (y = 0; y < oh; y++) {
    for (x = 0; x < ow; x++) {
      var dn = H[6] * x + H[7] * y + 1;
      var sx = (H[0] * x + H[1] * y + H[2]) / dn, sy = (H[3] * x + H[4] * y + H[5]) / dn;
      if (sx < 0) sx = 0; else if (sx > sw - 1.001) sx = sw - 1.001;
      if (sy < 0) sy = 0; else if (sy > sh - 1.001) sy = sh - 1.001;
      var x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, p = y0 * sw + x0;
      var v = (gray[p] * (1 - fx) + gray[p + 1] * fx) * (1 - fy) + (gray[p + sw] * (1 - fx) + gray[p + sw + 1] * fx) * fy;
      out[y * ow + x] = v;
    }
  }
  return { w: ow, h: oh, data: out };
}

/* خلفية بيضا مسطّحة وحبر غامق: بنقسم على متوسط الإضاءة المحلي */
function flatten(img) {
  var n = img.w * img.h, f = new Float32Array(n), i;
  for (i = 0; i < n; i++) f[i] = img.data[i];
  var bg = boxBlur(f, img.w, img.h, Math.max(12, Math.round(Math.min(img.w, img.h) / 30)));
  for (i = 0; i < n; i++) {
    var r = f[i] / Math.max(8, bg[i] * 1.05);
    var v = (r - 0.5) / (0.95 - 0.5);
    img.data[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
  return img;
}

window.ScanCore = { detectQuad: detectQuad, warpGray: warpGray, flatten: flatten, solveH: solveH };

/* ---------- واجهة ---------- */
if (!$('shPhoto')) return;
var inp = document.createElement('input');
inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment'); inp.hidden = true; inp.id = 'fScan';
var btn = document.createElement('button');
btn.className = 'btn'; btn.id = 'pScan'; btn.textContent = 'مسح ورقة بالكاميرا (تظبيط الورقة)';
btn.style.cssText = 'width:100%;margin-top:8px';
var row = $('pCam') && $('pCam').parentNode;
if (row) { row.parentNode.insertBefore(inp, row.nextSibling); row.parentNode.insertBefore(btn, inp.nextSibling); }
btn.onclick = function () { inp.click(); };
/* نفس المحرر لصورة جاهزة من المعرض: input من غير capture */
var inpG = document.createElement('input');
inpG.type = 'file'; inpG.accept = 'image/*'; inpG.hidden = true; inpG.id = 'fScanG';
var btnG = document.createElement('button');
btnG.className = 'btn sec'; btnG.id = 'pScanG'; btnG.textContent = 'تظبيط ورقة من المعرض (زي السكانر)';
btnG.style.cssText = 'width:100%;margin-top:8px';
if (row) { row.parentNode.insertBefore(inpG, btn.nextSibling); row.parentNode.insertBefore(btnG, inpG.nextSibling); }
btnG.onclick = function () { inpG.click(); };

var st = null;   /* { gray, W, H, quad (نسب), disp, scale } */

function loadBitmap(f) {
  return new Promise(function (res, rej) {
    function viaImg() {
      var u = URL.createObjectURL(f), im = new Image();
      im.onload = function () { URL.revokeObjectURL(u); res(im); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('img')); };
      im.src = u;
    }
    if (window.createImageBitmap) createImageBitmap(f, { imageOrientation: 'from-image' }).then(res, viaImg); else viaImg();
  });
}

inp.onchange = function () { var f = inp.files && inp.files[0]; inp.value = ''; if (f) runScan(f); };
inpG.onchange = function () { var f = inpG.files && inpG.files[0]; inpG.value = ''; if (f) runScan(f); };
function runScan(f) {
  var state = $('pState'); if (state) state.textContent = 'بحمّل الصورة...';
  loadBitmap(f).then(function (bm) {
    var W0 = bm.width, H0 = bm.height, k = Math.min(1, MAXSRC / Math.max(W0, H0));
    var W = Math.round(W0 * k), H = Math.round(H0 * k);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bm, 0, 0, W, H);
    var d = cx.getImageData(0, 0, W, H).data, gray = new Uint8Array(W * H);
    for (var i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (d[j] * 77 + d[j + 1] * 151 + d[j + 2] * 28) >> 8;
    /* نسخة صغيرة للكشف */
    var sk = Math.min(1, 640 / Math.max(W, H)), sw = Math.max(8, Math.round(W * sk)), sh = Math.max(8, Math.round(H * sk));
    var sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
    sc.getContext('2d').drawImage(cv, 0, 0, sw, sh);
    var sd = sc.getContext('2d').getImageData(0, 0, sw, sh).data, sg = new Float32Array(sw * sh);
    for (i = 0, j = 0; i < sg.length; i++, j += 4) sg[i] = (sd[j] * 77 + sd[j + 1] * 151 + sd[j + 2] * 28) >> 8;
    var dq = detectQuad(sg, sw, sh);
    st = { gray: gray, W: W, H: H, quad: dq.q, auto: dq.ok, src: cv };
    if (state) state.textContent = '';
    openEditor();
  }).catch(function () {
    var e = $('pErr'); if (e) { e.textContent = 'مقدرتش أفتح الصورة. جرّب تصوّر تاني.'; e.style.display = 'block'; }
  });
}

var ov = null, hs = [], poly = null, pcv = null;
function openEditor() {
  closeEditor();
  ov = document.createElement('div'); ov.id = 'scanOv';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#05080d;display:flex;flex-direction:column;align-items:center;direction:rtl;font-family:inherit;color:#e8eef6;touch-action:none';
  var msg = document.createElement('div');
  msg.style.cssText = 'padding:10px 14px;font-size:14px;line-height:1.5;text-align:center';
  msg.id = 'scanMsg';
  msg.textContent = (st.auto ? 'لقيت حواف الورقة. اسحب أي ركن لو مش مظبوط، وبعدين دوس «اعتمد وصحّح».' : 'مقدرتش ألاقي حواف الورقة لوحدي. اسحب الأركان الأربعة على أطراف الورقة، وبعدين دوس «اعتمد وصحّح».');
  ov.appendChild(msg);
  var note = document.createElement('div');
  note.style.cssText = 'padding:0 14px 6px;font-size:12.5px;line-height:1.5;text-align:center;color:#9fb0c4';
  note.textContent = 'بيفرد الورقة وياخدها بأعلى دقة الكاميرا. لو رقم طلع غلط عدّله تحت زي العادي.';
  ov.appendChild(note);
  var box = document.createElement('div');
  box.style.cssText = 'position:relative;flex:1;width:100%;display:flex;align-items:center;justify-content:center;min-height:0';
  var availW = window.innerWidth - 24, availH = window.innerHeight - 170;
  var s = Math.min(availW / st.W, availH / st.H);
  var dw = Math.round(st.W * s), dh = Math.round(st.H * s);
  var wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative;width:' + dw + 'px;height:' + dh + 'px';
  pcv = document.createElement('canvas'); pcv.width = dw; pcv.height = dh;
  pcv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%';
  pcv.getContext('2d').drawImage(st.src, 0, 0, dw, dh);
  poly = document.createElement('canvas'); poly.width = dw; poly.height = dh;
  poly.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
  wrap.appendChild(pcv); wrap.appendChild(poly);
  st.dw = dw; st.dh = dh; hs = [];
  for (var i = 0; i < 4; i++) {
    (function (i) {
      var h = document.createElement('div');
      h.setAttribute('data-c', i);
      h.style.cssText = 'position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(245,165,36,.9);border:3px solid #111;touch-action:none;z-index:2';
      var drag = false;
      h.addEventListener('pointerdown', function (e) { drag = true; try { h.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
      h.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var bb = wrap.getBoundingClientRect();
        st.quad[i] = [Math.max(0, Math.min(1, (e.clientX - bb.left) / bb.width)), Math.max(0, Math.min(1, (e.clientY - bb.top) / bb.height))];
        place();
      });
      var up = function () { drag = false; };
      h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
      wrap.appendChild(h); hs.push(h);
    })(i);
  }
  box.appendChild(wrap); ov.appendChild(box);
  var bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:8px;padding:12px;width:100%;box-sizing:border-box';
  function mk(t, cls, fn) { var b = document.createElement('button'); b.className = 'btn' + (cls ? ' ' + cls : ''); b.textContent = t; b.style.flex = '1'; b.onclick = fn; bar.appendChild(b); return b; }
  mk('اعتمد وصحّح', '', apply).id = 'scanOk';
  mk('إلغاء', 'sec', closeEditor).id = 'scanCancel';
  ov.appendChild(bar);
  document.body.appendChild(ov);
  place();
}
function place() {
  var c = poly.getContext('2d'), dw = st.dw, dh = st.dh;
  c.clearRect(0, 0, dw, dh);
  c.strokeStyle = '#f5a524'; c.lineWidth = 3; c.fillStyle = 'rgba(245,165,36,.12)';
  c.beginPath();
  st.quad.forEach(function (p, i) { var x = p[0] * dw, y = p[1] * dh; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
  c.closePath(); c.fill(); c.stroke();
  hs.forEach(function (h, i) { h.style.left = st.quad[i][0] * dw + 'px'; h.style.top = st.quad[i][1] * dh + 'px'; });
}
function closeEditor() { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null; }

/* ترتيب الأركان بعد السحب، عشان لو اتبدّلوا الصورة ما تتقلبش */
function order(q) {
  var p = q.slice(), s = p.map(function (a) { return a[0] + a[1]; }), d = p.map(function (a) { return a[0] - a[1]; });
  return [p[s.indexOf(Math.min.apply(null, s))], p[d.indexOf(Math.max.apply(null, d))], p[s.indexOf(Math.max.apply(null, s))], p[d.indexOf(Math.min.apply(null, d))]];
}

function apply() {
  var ok = $('scanOk'); if (ok) { ok.disabled = true; ok.textContent = 'بصحّح...'; }
  setTimeout(function () {
    var q = order(st.quad).map(function (p) { return [p[0] * st.W, p[1] * st.H]; });
    var img = warpGray(st.gray, st.W, st.H, q);
    if (!img) { closeEditor(); return; }
    flatten(img);
    var cv = document.createElement('canvas'); cv.width = img.w; cv.height = img.h;
    var cx = cv.getContext('2d'), id = cx.createImageData(img.w, img.h);
    for (var i = 0, j = 0; i < img.data.length; i++, j += 4) { id.data[j] = id.data[j + 1] = id.data[j + 2] = img.data[i]; id.data[j + 3] = 255; }
    cx.putImageData(id, 0, 0);
    window.__scanOut = cv;
    cv.toBlob(function (b) {
      closeEditor();
      var f = new File([b], 'scan.png', { type: 'image/png' });
      if (window.CalcPhoto && window.CalcPhoto.load) window.CalcPhoto.load(f);
    }, 'image/png');
  }, 30);
}
})();
