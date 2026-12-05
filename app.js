(function () {
'use strict';
var C = window.Calc;
var $ = function (id) { return document.getElementById(id); };
var LS = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
var S = { expr: '', res: null, justEq: false, mem: LS.get('calc.mem', 0), hist: LS.get('calc.hist', []), notes: LS.get('calc.notes', []),
  set: Object.assign({ indic: false, speak: false, vib: true }, LS.get('calc.set', {})) };

function toast(t) { var el = $('toast'); el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = 'none'; }, 1800); }
function vib() { if (S.set.vib && navigator.vibrate) try { navigator.vibrate(8); } catch (e) {} }
function fnum(n) { return C.fmt(n, S.set.indic); }

/* ---------- لوحة الأرقام ---------- */
var KEYS = [
  ['C', 'C', 'fn'], ['(', '(', 'fn'], [')', ')', 'fn'], ['÷', '/', 'op'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*', 'op'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['−', '-', 'op'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'],
  ['%', '%', 'fn'], ['0', '0'], ['.', '.'], ['=', '=', 'eq']
];
KEYS.forEach(function (k) {
  var b = document.createElement('button');
  b.className = 'k ' + (k[2] || ''); b.textContent = k[0]; b.setAttribute('data-k', k[1]);
  if (k[1] === 'C') b.setAttribute('aria-label', 'مسح الكل');
  $('keys').appendChild(b);
});
$('keys').addEventListener('click', function (e) {
  var b = e.target.closest('.k'); if (!b) return; vib(); press(b.getAttribute('data-k'));
});
var OPS = '+-*/';
function press(k) {
  if (k === 'C') { S.expr = ''; S.res = null; S.justEq = false; return render(); }
  if (k === '=') return equals();
  if (S.justEq) {
    if (OPS.indexOf(k) >= 0 || k === '%') S.expr = C.rawNum(S.res) + '';
    else if (k !== ')') S.expr = '';
    S.justEq = false;
  }
  var last = S.expr.slice(-1);
  if (OPS.indexOf(k) >= 0) {
    if (!S.expr) { if (k === '-') S.expr = '-'; else if (S.res !== null && k !== '-') S.expr = C.rawNum(S.res) + k; return render(); }
    if (OPS.indexOf(last) >= 0) {
      if (k === '-' && (last === '*' || last === '/')) S.expr += k;
      else S.expr = S.expr.replace(/[+\-*\/]+$/, '') + k;
    } else if (last === '(' && k !== '-') { /* تجاهل */ }
    else S.expr += k;
  } else if (k === '.') {
    var m = /[\d.]*$/.exec(S.expr)[0];
    if (m.indexOf('.') >= 0) return;
    S.expr += (m === '' ? '0.' : '.');
  } else if (k === '%') {
    if (/[\d)%]$/.test(S.expr)) S.expr += '%';
  } else if (k === '(') {
    if (/[\d)%]$/.test(S.expr)) S.expr += '*';
    S.expr += '(';
  } else if (k === ')') {
    var o = (S.expr.match(/\(/g) || []).length, c = (S.expr.match(/\)/g) || []).length;
    if (o > c && /[\d)%]$/.test(S.expr)) S.expr += ')';
  } else { /* رقم */
    if (last === ')' || last === '%') S.expr += '*';
    S.expr += k;
  }
  render();
}
function del() { vib(); if (S.justEq) { S.justEq = false; } S.expr = S.expr.slice(0, -1); render(); }
$('bDel').addEventListener('click', del);
var delTimer; $('bDel').addEventListener('contextmenu', function (e) { e.preventDefault(); S.expr = ''; render(); });

function tryEval(e) {
  var t = e.replace(/[+\-*\/^]+$/, '');
  var open = (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
  while (open-- > 0) t += ')';
  return C.evaluate(t);
}
function render(errMsg) {
  var el = $('res');
  $('ex').textContent = C.showExpr(S.expr, S.set.indic);
  $('ex').scrollLeft = $('ex').scrollWidth;
  el.className = 'res';
  if (errMsg) { el.textContent = errMsg; el.classList.add('err'); }
  else if (S.justEq && S.res !== null) el.textContent = fnum(S.res);
  else if (!S.expr) el.textContent = S.res !== null ? fnum(S.res) : (S.set.indic ? '٠' : '0');
  else {
    try {
      var v = tryEval(S.expr);
      if (/[+\-*\/^%(]/.test(S.expr.replace(/^-/, ''))) { el.textContent = fnum(v); el.classList.add('live'); }
      else el.textContent = '';
    } catch (e) { el.textContent = ''; }
  }
  $('memi').textContent = S.mem ? 'M' : '';
}
function equals() {
  if (!S.expr) return;
  try {
    var v = tryEval(S.expr);
    pushHist(S.expr, v);
    S.res = v; S.justEq = true; render();
  } catch (e) { render(e.message); }
}
function pushHist(expr, v) {
  S.hist.unshift({ e: expr, r: C.rawNum(v), t: Date.now() });
  S.hist = S.hist.slice(0, 100); LS.set('calc.hist', S.hist);
}
/* ---------- ذاكرة ونسخ ومشاركة ---------- */
function curVal() {
  if (S.justEq && S.res !== null) return S.res;
  if (S.expr) { try { return tryEval(S.expr); } catch (e) { return null; } }
  return S.res;
}
$('mMC').onclick = function () { S.mem = 0; LS.set('calc.mem', 0); render(); toast('اتمسحت الذاكرة'); };
$('mMR').onclick = function () { if (!S.mem) return toast('الذاكرة فاضية'); if (S.justEq) { S.expr = ''; S.justEq = false; } var l = S.expr.slice(-1); if (/[\d)%]/.test(l)) S.expr += '*'; S.expr += C.rawNum(S.mem); render(); };
function memAdd(sign) { var v = curVal(); if (v === null) return toast('اكتب رقم الأول'); S.mem = parseFloat((S.mem + sign * v).toPrecision(12)); LS.set('calc.mem', S.mem); render(); toast('الذاكرة: ' + fnum(S.mem)); }
$('mMP').onclick = function () { memAdd(1); };
$('mMM').onclick = function () { memAdd(-1); };
function resultText() { var v = curVal(); return v === null ? '' : C.rawNum(v); }
$('bCopy').onclick = function () {
  var t = resultText(); if (!t) return toast('مفيش ناتج');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('اتنسخ: ' + t); }, function () { toast('مقدرتش أنسخ'); });
  else toast('النسخ مش متاح');
};
$('bShare').onclick = function () {
  var t = resultText(); if (!t) return toast('مفيش ناتج');
  var txt = (S.expr ? C.showExpr(S.expr) + ' = ' : '') + t;
  if (navigator.share) navigator.share({ text: txt }).catch(function () {});
  else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast('اتنسخ'); });
};
$('bNote').onclick = function () {
  var v = curVal(); if (v === null) return toast('مفيش عملية تتحفظ');
  var name = '';
  try { name = window.prompt('اسم الملاحظة (اختياري)', '') || ''; } catch (e) {}
  S.notes.unshift({ n: name, e: S.expr || C.rawNum(v), r: C.rawNum(v), t: Date.now() });
  LS.set('calc.notes', S.notes); toast('اتحفظت في الملاحظات');
};

/* ---------- الشاشات ---------- */
function open(id) { $(id).classList.add('open'); }
function close(id) { $(id).classList.remove('open'); }
document.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = function () { stopVoice(); b.closest('.sheet').classList.remove('open'); }; });
function listItem(main, sub, tag, onUse, onDel) {
  var d = document.createElement('div'); d.className = 'it';
  var t = document.createElement('div'); t.className = 't';
  t.innerHTML = '<b></b><i></i>'; t.firstChild.textContent = main; t.lastChild.textContent = sub;
  t.onclick = onUse; d.appendChild(t);
  var m = document.createElement('div'); m.className = 'm'; m.textContent = tag || ''; d.appendChild(m);
  var x = document.createElement('button'); x.className = 'ib'; x.textContent = '×'; x.setAttribute('aria-label', 'حذف'); x.onclick = onDel; d.appendChild(x);
  return d;
}
function ago(t) { var m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'دلوقتي'; if (m < 60) return m + ' د'; var h = Math.round(m / 60); if (h < 24) return h + ' س'; return Math.round(h / 24) + ' يوم'; }
function drawHist() {
  var box = $('hList'); box.innerHTML = '';
  if (!S.hist.length) { box.innerHTML = '<div class="hint" style="text-align:center">مفيش عمليات لسه</div>'; return; }
  S.hist.forEach(function (h, i) {
    box.appendChild(listItem(fnum(+h.r), C.showExpr(h.e, S.set.indic), ago(h.t), function () { S.expr = h.e; S.res = +h.r; S.justEq = true; render(); close('shHist'); },
      function () { S.hist.splice(i, 1); LS.set('calc.hist', S.hist); drawHist(); }));
  });
}
$('bHist').onclick = function () { drawHist(); open('shHist'); };
$('hClear').onclick = function () { S.hist = []; LS.set('calc.hist', S.hist); drawHist(); };
function drawNotes() {
  var box = $('nList'); box.innerHTML = '';
  if (!S.notes.length) { box.innerHTML = '<div class="hint" style="text-align:center">مفيش ملاحظات محفوظة</div>'; return; }
  S.notes.forEach(function (n, i) {
    box.appendChild(listItem(fnum(+n.r), (n.n ? n.n + ' : ' : '') + C.showExpr(n.e, S.set.indic), ago(n.t), function () { S.expr = n.e; S.res = +n.r; S.justEq = true; render(); close('shNotes'); },
      function () { S.notes.splice(i, 1); LS.set('calc.notes', S.notes); drawNotes(); }));
  });
}
$('bNotes').onclick = function () { drawNotes(); open('shNotes'); };
$('bSet').onclick = function () { $('sIndic').checked = S.set.indic; $('sSpeak').checked = S.set.speak; $('sVib').checked = S.set.vib; open('shSet'); };
['sIndic:indic', 'sSpeak:speak', 'sVib:vib'].forEach(function (p) {
  var a = p.split(':'); $(a[0]).onchange = function () { S.set[a[1]] = this.checked; LS.set('calc.set', S.set); render(); };
});

/* ---------- الصوت ---------- */
var rec = null, listening = false;
function stopVoice() { if (rec && listening) { try { rec.stop(); } catch (e) {} } listening = false; $('micBtn').classList.remove('live'); }
function vErr(msg) { var e = $('vErr'); e.textContent = msg; e.style.display = msg ? 'block' : 'none'; }
function applySpoken(text, finalize) {
  var r = C.parseSpoken(text);
  var expr = r.expr;
  if (S.res !== null && S.justEq && /^[+\-*\/]/.test(expr)) expr = C.rawNum(S.res) + expr;
  $('vExpr').textContent = C.showExpr(expr, S.set.indic);
  $('vRes').textContent = '';
  var val = null;
  if (expr) { try { val = tryEval(expr); $('vRes').textContent = '= ' + fnum(val); } catch (e) { $('vRes').textContent = e.message; } }
  if (r.unknown.length) vErr('مفهمتش الكلمة: «' + r.unknown.join('، ') + '». ممكن تعيد أو تكتب العملية بنفسك.'); else vErr('');
  if (finalize) {
    if (val !== null) {
      S.expr = expr; S.res = val; S.justEq = true; pushHist(expr, val); render();
      if (S.set.speak && window.speechSynthesis) {
        try { var u = new SpeechSynthesisUtterance('الناتج ' + C.rawNum(val)); u.lang = 'ar-EG'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
      }
    } else if (!expr && !r.unknown.length) vErr('ماسمعتش عملية. جرّب تاني بصوت أوضح.');
  }
  return { expr: expr, val: val, unknown: r.unknown };
}
function startVoice() {
  vErr(''); $('vHeard').textContent = ''; $('vExpr').textContent = ''; $('vRes').textContent = '';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { vErr('المتصفح ده مش بيدعم الحساب بالصوت. استخدم الكيبورد أو اكتب الكلام في الخانة اللي تحت.'); $('vState').textContent = 'غير مدعوم'; return; }
  if (listening) return stopVoice();
  rec = new SR(); rec.lang = 'ar-EG'; rec.interimResults = true; rec.maxAlternatives = 4; rec.continuous = false;
  var got = false;
  rec.onstart = function () { listening = true; $('micBtn').classList.add('live'); $('vState').textContent = 'بسمعك... قول العملية'; };
  rec.onresult = function (ev) {
    var res = ev.results[ev.results.length - 1], fin = res.isFinal;
    var alts = []; for (var i = 0; i < res.length; i++) alts.push(res[i].transcript);
    var pick = alts[0];
    if (fin) { for (var j = 0; j < alts.length; j++) { var p = C.parseSpoken(alts[j]); if (p.expr && !p.unknown.length) { pick = alts[j]; break; } } got = true; }
    $('vHeard').textContent = '«' + pick + '»';
    applySpoken(pick, fin);
  };
  rec.onerror = function (e) {
    var m = { 'not-allowed': 'مفيش إذن للميكروفون. افتح إعدادات التطبيق في الموبايل واسمح بالميكروفون، أو استخدم الكيبورد.',
      'service-not-allowed': 'خدمة التعرف على الصوت مش متاحة على الموبايل ده. استخدم الكيبورد.',
      'no-speech': 'ماسمعتش حاجة. دوس على الميكروفون وقول العملية بصوت واضح.',
      'audio-capture': 'مفيش ميكروفون شغال على الجهاز.',
      'network': 'الحساب بالصوت محتاج إنترنت. اتأكد من الاتصال وجرّب تاني.',
      'language-not-supported': 'اللغة العربية مش متاحة في خدمة الصوت على الجهاز.' };
    vErr(m[e.error] || ('حصلت مشكلة في الصوت (' + e.error + '). استخدم الكيبورد.'));
  };
  rec.onend = function () { listening = false; $('micBtn').classList.remove('live'); $('vState').textContent = got ? 'تمام. دوس على الميكروفون لو عايز عملية تانية' : 'دوس على الميكروفون وقول العملية'; };
  try { rec.start(); } catch (e) { vErr('مقدرتش أشغّل الميكروفون. جرّب تاني.'); }
}
$('bVoice').onclick = function () { open('shVoice'); startVoice(); };
$('micBtn').onclick = startVoice;
$('vAgain').onclick = startVoice;
$('vUse').onclick = function () { stopVoice(); close('shVoice'); };
$('vGo').onclick = function () { var t = $('vType').value.trim(); if (!t) return; $('vHeard').textContent = '«' + t + '»'; applySpoken(t, true); };
$('vType').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('vGo').click(); });

/* ---------- الصورة (OCR على الجهاز) ---------- */
var tessPromise = null, worker = null, ocrBusy = false;
function loadTess() {
  if (window.Tesseract) return Promise.resolve();
  if (tessPromise) return tessPromise;
  tessPromise = new Promise(function (res, rej) {
    var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = res; s.onerror = function () { tessPromise = null; rej(new Error('net')); };
    document.head.appendChild(s);
  });
  return tessPromise;
}
function prep(file) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var max = 1900, min = 1100, w = img.naturalWidth, h = img.naturalHeight, sc = 1;
      var big = Math.max(w, h);
      if (big > max) sc = max / big; else if (big < min) sc = Math.min(3, min / big);
      var cv = document.createElement('canvas'); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
      var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
      var d = cx.getImageData(0, 0, cv.width, cv.height), p = d.data, hist = new Array(256).fill(0), i;
      for (i = 0; i < p.length; i += 4) { var g = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0; p[i] = g; hist[g]++; }
      var tot = cv.width * cv.height, lo = 0, hi = 255, acc = 0;
      for (i = 0; i < 256; i++) { acc += hist[i]; if (acc > tot * 0.01) { lo = i; break; } }
      acc = 0; for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc > tot * 0.01) { hi = i; break; } }
      if (hi - lo < 40) { lo = 0; hi = 255; }
      var rng = hi - lo, dark = 0;
      for (i = 0; i < p.length; i += 4) { var v = Math.max(0, Math.min(255, ((p[i] - lo) * 255 / rng) | 0)); p[i] = p[i + 1] = p[i + 2] = v; dark += v; }
      if (dark / tot < 100) for (i = 0; i < p.length; i += 4) { p[i] = p[i + 1] = p[i + 2] = 255 - p[i]; } /* خلفية غامقة */
      cx.putImageData(d, 0, 0);
      URL.revokeObjectURL(url);
      cv.toBlob(function (b) { b ? resolve({ blob: b, cv: cv }) : reject(new Error('blob')); }, 'image/png');
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
    img.src = url;
  });
}
function pErr(m) { var e = $('pErr'); e.textContent = m; e.style.display = m ? 'block' : 'none'; }
function ocrBlob(blob, onProg) {
  return loadTess().then(function () {
    if (worker) return worker;
    return Tesseract.createWorker('eng', 1, { logger: function (m) { if (onProg && m.progress != null) onProg(m); } }).then(function (w) { worker = w; return w; });
  }).then(function (w) {
    return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1', tessedit_char_whitelist: '0123456789.,+-*/()=xX×÷%' }).then(function () { return w.recognize(blob); });
  }).then(function (r) { return r.data.text; });
}
window.__ocr = ocrBlob;
function handleFile(f) {
  if (!f || ocrBusy) return;
  ocrBusy = true; pErr(''); $('pBox').style.display = 'none';
  var pv = $('pPrev'); pv.src = URL.createObjectURL(f); pv.style.display = 'block';
  $('pState').textContent = 'بجهّز الصورة...';
  prep(f).then(function (pr) {
    var g = null;
    try { g = window.GlyphOCR ? GlyphOCR.readCanvas(pr.cv) : null; } catch (e) { g = null; }
    window.__lastGlyph = g;
    if (g && g.ok) { $('pState').textContent = 'قريت الأرقام العربية من الصورة'; return g.text; }
    $('pState').textContent = 'بقرأ الأرقام... (أول مرة بتاخد وقت لأنه بيحمّل النموذج)';
    return ocrBlob(pr.blob, function (m) { $('pState').textContent = (m.status === 'recognizing text' ? 'بقرأ الأرقام ' : 'بحمّل النموذج ') + Math.round(m.progress * 100) + '٪'; });
  }).then(function (text) {
    $('pState').textContent = 'خلصت القراءة. راجع اللي اتقرأ قبل الحساب.';
    showOcr(text);
  }).catch(function (e) {
    $('pState').textContent = '';
    pErr(e && e.message === 'net' ? 'قراءة الصورة محتاجة إنترنت أول مرة لتحميل النموذج. اتصل بالنت وجرّب تاني.' : 'مقدرتش أقرأ الصورة. جرّب صورة أوضح وبإضاءة أحسن، أو اكتب العملية بنفسك.');
  }).then(function () { ocrBusy = false; });
}
function showOcr(text) {
  $('pBox').style.display = 'block';
  $('pText').value = text.trim();
  var r = C.ocrToExpr(text);
  $('pExpr').value = r.expr;
  drawChips(text, r);
  updateP();
  if (!r.expr) pErr('معرفتش ألاقي أرقام في الصورة. قرّب الصورة من الأرقام وخلّي الإضاءة كويسة.');
}
function drawChips(text, r) {
  var box = $('pChips'); box.innerHTML = '';
  var nums = (C.ocrToExpr(text).expr.match(/\d+\.?\d*/g) || []);
  if (nums.length > 1) {
    [['جمع الكل', '+'], ['اضرب الكل', '*']].forEach(function (o) {
      var c = document.createElement('button'); c.className = 'chip'; c.textContent = o[0];
      c.onclick = function () { $('pExpr').value = nums.join(o[1]); updateP(); };
      box.appendChild(c);
    });
  }
}
function updateP() {
  var e = $('pExpr').value, el = $('pRes');
  if (!e.trim()) { el.textContent = ''; return; }
  try { el.textContent = '= ' + fnum(tryEval(C.ocrToExpr(e).expr || e)); } catch (x) { el.textContent = x.message; }
}
$('pExpr').oninput = updateP;
$('pText').oninput = function () { var r = C.ocrToExpr(this.value); $('pExpr').value = r.expr; drawChips(this.value, r); updateP(); };
$('pCam').onclick = function () { $('fCam').click(); };
$('pGal').onclick = function () { $('fGal').click(); };
$('fCam').onchange = function () { handleFile(this.files[0]); this.value = ''; };
$('fGal').onchange = function () { handleFile(this.files[0]); this.value = ''; };
$('pUse').onclick = function () {
  var e = $('pExpr').value; if (!e.trim()) return;
  var ex = C.ocrToExpr(e).expr || e;
  try { var v = tryEval(ex); S.expr = ex; S.res = v; S.justEq = true; pushHist(ex, v); render(); close('shPhoto'); }
  catch (x) { pErr(x.message); }
};
$('bPhoto').onclick = function () { open('shPhoto'); };

/* ---------- تحويل الوحدات ---------- */
var uCat = LS.get('calc.ucat', 'الطول');
function drawCats() {
  var box = $('uCats'); box.innerHTML = '';
  Object.keys(C.UNITS).forEach(function (k) {
    var c = document.createElement('button'); c.className = 'chip' + (k === uCat ? ' on' : ''); c.textContent = k;
    c.onclick = function () { uCat = k; LS.set('calc.ucat', k); drawCats(); fillUnits(); }; box.appendChild(c);
  });
}
function fillUnits() {
  var list = C.UNITS[uCat].list, a = $('uFrom'), b = $('uTo'); a.innerHTML = ''; b.innerHTML = '';
  list.forEach(function (u, i) { [a, b].forEach(function (s) { var o = document.createElement('option'); o.value = u[0]; o.textContent = u[0]; s.appendChild(o); }); });
  a.selectedIndex = Math.min(2, list.length - 1); b.selectedIndex = 0; if (uCat === 'المساحة') { a.value = 'فدان'; b.value = 'م²'; }
  if (uCat === 'الإجهاد') { a.value = 'كجم/سم²'; b.selectedIndex = 0; }
  calcU();
}
function calcU() {
  var raw = C.normDigits($('uVal').value).replace(/٫/g, '.').replace(/,/g, '.');
  var v = parseFloat(raw);
  if (isNaN(v)) { $('uRes').textContent = ''; $('uNote').textContent = ''; return null; }
  var r = C.convert(uCat, $('uFrom').value, $('uTo').value, v);
  $('uRes').textContent = fnum(r) + ' ' + $('uTo').value.replace(/ \(.*\)/, '');
  $('uNote').textContent = fnum(v) + ' ' + $('uFrom').value.replace(/ \(.*\)/, '') + ' =';
  return r;
}
['uVal', 'uFrom', 'uTo'].forEach(function (id) { $(id).addEventListener('input', calcU); $(id).addEventListener('change', calcU); });
$('uSwap').onclick = function () { var f = $('uFrom').value; $('uFrom').value = $('uTo').value; $('uTo').value = f; calcU(); };
$('uUse').onclick = function () { var r = calcU(); if (r === null) return; S.expr = C.rawNum(r); S.res = r; S.justEq = true; render(); close('shUnits'); };
$('bUnits').onclick = function () { drawCats(); fillUnits(); open('shUnits'); };

/* ---------- لوحة المفاتيح الفعلية ---------- */
document.addEventListener('keydown', function (e) {
  if (document.querySelector('.sheet.open') || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
  var k = e.key;
  if (/^[0-9]$/.test(k) || '+-*/().%'.indexOf(k) >= 0) press(k);
  else if (k === 'Enter' || k === '=') equals();
  else if (k === 'Backspace') del();
  else if (k === 'Escape') press('C');
});

if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
render();
window.__calc = { S: S, press: press, equals: equals, applySpoken: applySpoken };
})();
