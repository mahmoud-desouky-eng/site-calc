/* آلة حاسبة - المنطق: الحساب، فهم الأرقام العربية المنطوقة، قراءة نص الصورة، تحويل الوحدات */
(function (root) {
'use strict';

var IND = '٠١٢٣٤٥٦٧٨٩', PER = '۰۱۲۳۴۵۶۷۸۹';
function normDigits(s) {
  return String(s).replace(/[٠-٩]/g, function (c) { return IND.indexOf(c); })
    .replace(/[۰-۹]/g, function (c) { return PER.indexOf(c); });
}
function toIndic(s) { return String(s).replace(/[0-9]/g, function (d) { return IND[+d]; }); }

/* ---------------- الحساب ---------------- */
function cleanExpr(src) {
  var s = normDigits(src);
  s = s.replace(/٫/g, '.').replace(/٬/g, '').replace(/،/g, '');
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2');
  s = s.replace(/[×✕✖·∙⋅]/g, '*').replace(/[÷∕:]/g, '/').replace(/[−–—‒]/g, '-').replace(/٪/g, '%');
  s = s.replace(/²/g, '^2').replace(/³/g, '^3');
  s = s.replace(/([\d)%])\s*[xX]\s*(?=[\d(.])/g, '$1*');
  return s.replace(/\s+/g, '');
}
function tokenize(s) {
  var out = [], i = 0, m;
  while (i < s.length) {
    var c = s[i];
    if ((m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)))) { out.push({ t: 'n', v: parseFloat(m[1]) }); i += m[1].length; }
    else if ('+-*/^'.indexOf(c) >= 0) { out.push({ t: 'o', v: c }); i++; }
    else if (c === '(') { out.push({ t: '(' }); i++; }
    else if (c === ')') { out.push({ t: ')' }); i++; }
    else if (c === '%') { out.push({ t: '%' }); i++; }
    else if (c === '√') { out.push({ t: 's' }); i++; }
    else throw new Error('رمز غير مفهوم: ' + c);
  }
  return out;
}
function evaluate(src) {
  var s = cleanExpr(src);
  if (!s) throw new Error('فاضي');
  var tk = tokenize(s), p = 0;
  function peek() { return tk[p]; }
  function expr() {
    var l = term();
    while (peek() && peek().t === 'o' && (peek().v === '+' || peek().v === '-')) {
      var op = tk[p++].v, r = term();
      var rv = r.pct ? l.v * r.v : r.v;
      l = { v: op === '+' ? l.v + rv : l.v - rv };
    }
    return l;
  }
  function term() {
    var l = power();
    for (;;) {
      var k = peek();
      if (k && k.t === 'o' && (k.v === '*' || k.v === '/')) {
        p++;
        var r = power();
        if (k.v === '/') { if (r.v === 0) throw new Error('القسمة على صفر'); l = { v: l.v / r.v }; }
        else l = { v: l.v * r.v };
      } else if (k && (k.t === '(' || k.t === 'n' || k.t === 's')) {
        var r2 = power(); l = { v: l.v * r2.v };
      } else break;
    }
    return l;
  }
  function power() {
    var b = unary();
    if (peek() && peek().t === 'o' && peek().v === '^') { p++; var e = power(); return { v: Math.pow(b.v, e.v) }; }
    return b;
  }
  function unary() {
    var k = peek();
    if (k && k.t === 'o' && (k.v === '-' || k.v === '+')) { p++; var u = unary(); return { v: k.v === '-' ? -u.v : u.v, pct: u.pct }; }
    if (k && k.t === 's') { p++; var q = unary(); if (q.v < 0) throw new Error('جذر رقم سالب'); return { v: Math.sqrt(q.v) }; }
    return postfix();
  }
  function postfix() {
    var a = primary(), pct = false;
    while (peek() && peek().t === '%') { p++; a = { v: a.v / 100 }; pct = true; }
    return pct ? { v: a.v, pct: true } : a;
  }
  function primary() {
    var k = tk[p++];
    if (!k) throw new Error('العملية ناقصة');
    if (k.t === 'n') return { v: k.v };
    if (k.t === '(') {
      var r = expr();
      if (peek() && peek().t === ')') p++;
      return { v: r.v };
    }
    throw new Error('العملية غير صحيحة');
  }
  var res = expr();
  if (p < tk.length) throw new Error('العملية غير صحيحة');
  if (!isFinite(res.v)) throw new Error('الناتج كبير جدًا');
  return parseFloat(res.v.toPrecision(12));
}
function fmt(n, indic) {
  if (typeof n !== 'number' || !isFinite(n)) return '';
  var s;
  if (n !== 0 && (Math.abs(n) >= 1e15 || Math.abs(n) < 1e-9)) s = n.toExponential(6).replace(/\.?0+e/, 'e');
  else s = n.toLocaleString('en-US', { maximumFractionDigits: 10 });
  return indic ? toIndic(s).replace(/\./g, '٫').replace(/,/g, '٬') : s;
}
function rawNum(n) { return String(parseFloat(n.toPrecision(12))); }
function showExpr(e, indic) {
  var s = String(e).replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  return indic ? toIndic(s).replace(/\./g, '٫') : s;
}

/* ---------------- أرقام عربي منطوقة (مصري + فصحى) ---------------- */
function normAr(s) {
  return String(s).replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ث/g, 'ت');
}
var NUM = {}, OPW = {}, FRAC = {}, FILL = {}, MULT = {};
function addN(v, list) { list.split(' ').forEach(function (w) { NUM[normAr(w)] = v; }); }
addN(0, 'صفر زيرو');
addN(1, 'واحد واحده وحده احد');
addN(2, 'اتنين اثنين اثنان اتنان اثنتين اثنتان اتنا اثنا');
addN(3, 'تلاته ثلاثه تلات ثلاث');
addN(4, 'اربعه اربع');
addN(5, 'خمسه خمس');
addN(6, 'سته ست');
addN(7, 'سبعه سبع');
addN(8, 'تمانيه ثمانيه تمنيه تمان ثمان تمن ثماني تماني');
addN(9, 'تسعه تسع');
addN(10, 'عشره عشر');
addN(11, 'احداشر احدعشر حداشر');
addN(12, 'اتناشر اثناعشر اتناعشر');
addN(13, 'تلتاشر تلاتاشر تلتعشر تلاتعشر ثلاثةعشر تلطاشر تلاتطاشر');
addN(14, 'اربعتاشر اربعطاشر اربعةعشر');
addN(15, 'خمستاشر خمسطاشر خمسةعشر');
addN(16, 'ستاشر سطاشر ستةعشر');
addN(17, 'سبعتاشر سبعطاشر سبعةعشر');
addN(18, 'تمنتاشر تمانتاشر تمنطاشر تمانطاشر ثمانيةعشر');
addN(19, 'تسعتاشر تسعطاشر تسعةعشر');
addN(20, 'عشرين عشرون');
addN(30, 'تلاتين ثلاثين ثلاثون');
addN(40, 'اربعين اربعون');
addN(50, 'خمسين خمسون');
addN(60, 'ستين ستون');
addN(70, 'سبعين سبعون');
addN(80, 'تمانين ثمانين ثمانون تمانون');
addN(90, 'تسعين تسعون');
addN(200, 'ميتين مايتين مئتين مئتان ميتان مايتان');
var HUND_PREFIX = { 'تلت': 3, 'تلات': 3, 'تلاته': 3, 'اربع': 4, 'ربع': 4, 'خمس': 5, 'ست': 6, 'سبع': 7, 'تمن': 8, 'تمان': 8, 'تسع': 9 };
var HUND_RE = /^(تلته|تلت|تلات|تلاته|اربع|ربع|خمس|ست|سبع|تمن|تمان|تسع)(ميه|مايه|ميت|مايت|مئه)$/;
var ONEHUND = {}; 'ميه مايه مئه ميت مائه مايه'.split(' ').forEach(function (w) { ONEHUND[normAr(w)] = 1; });
'الف الاف آلاف تلاف الفا الفان'.split(' ').forEach(function (w) { MULT[normAr(w)] = 1000; });
var TWO_MULT = {}; 'الفين الفان'.split(' ').forEach(function (w) { TWO_MULT[normAr(w)] = 2000; });
var MIL = {}; 'مليون ملايين مليار ميليون'.split(' ').forEach(function (w) { MIL[normAr(w)] = w.indexOf('ليار') > 0 ? 1e9 : 1e6; });
var MIL2 = {}; MIL2[normAr('مليونين')] = 2e6; MIL2[normAr('مليارين')] = 2e9;
function addF(v, list) { list.split(' ').forEach(function (w) { FRAC[normAr(w)] = v; }); }
addF(0.5, 'نص نصف'); addF(0.25, 'ربع'); addF(1 / 3, 'تلت ثلث'); addF(0.2, 'خمس'); addF(0.75, 'تلاتارباع');
function addO(op, list) { list.split(' ').forEach(function (w) { OPW[normAr(w)] = op; }); }
addO('+', 'زائد زايد زياده زيادة زياد جمع بلس plus يضاف اضافه اضافة');
addO('-', 'ناقص ناقصه طرح ماينس مينس minus انقص');
addO('*', 'ضرب مضروب مضروبه ضربا ×  في_ من اضرب');
addO('/', 'قسمه قسمة تقسيم مقسوم قسم ÷ اقسم');
['في', 'فى'].forEach(function (w) { OPW[normAr(w)] = 'IN'; });
OPW[normAr('على')] = '/'; OPW[normAr('علي')] = '/';
OPW[normAr('من')] = '*';
'يساوي تساوي يعني احسب احسبلي احسبلى كام الناتج ناتج هو طب لو سمحت عايز عاوز اعمل بكام كده يا ده دي الجواب الحاصل حاصل ايه ايش اتنين_ مساوي'.split(' ').forEach(function (w) { FILL[normAr(w)] = 1; });
delete FILL[normAr('اتنين_')];
var PCT_WORDS = {}; 'بالميه بالمايه بالمئه بالمائه نسبه'.split(' ').forEach(function (w) { PCT_WORDS[normAr(w)] = 1; });
var DEC_WORDS = {}; 'فاصله فاصل نقطه point دوت فاصلة'.split(' ').forEach(function (w) { DEC_WORDS[normAr(w)] = 1; });
var OPEN_W = {}, CLOSE_W = {};
'افتح فتح مفتوح'.split(' ').forEach(function (w) { OPEN_W[normAr(w)] = 1; });
'اقفل قفل مقفول اغلق مغلق اقفلي'.split(' ').forEach(function (w) { CLOSE_W[normAr(w)] = 1; });
var SQR = normAr('تربيع'), CUBE = normAr('تكعيب'), ROOT = normAr('جذر'), POWW = normAr('اس'), ELA = normAr('الا'), ELA2 = normAr('إلا'), QUS = normAr('قوس'), ARBA = normAr('ارباع');

function isOneHundred(w) { return !!ONEHUND[w]; }
function numOf(w) {
  if (NUM.hasOwnProperty(w)) return NUM[w];
  var m = HUND_RE.exec(w);
  if (m) return HUND_PREFIX[m[1]] * 100;
  return null;
}
function known(w) {
  return numOf(w) !== null || isOneHundred(w) || MULT[w] || TWO_MULT[w] || MIL[w] || MIL2[w] || FRAC.hasOwnProperty(w) ||
    OPW.hasOwnProperty(w) || FILL[w] || PCT_WORDS[w] || DEC_WORDS[w] || w === SQR || w === CUBE || w === ROOT || w === POWW ||
    w === ELA || w === QUS || w === ARBA || OPEN_W[w] || CLOSE_W[w] || w === 'و';
}

function parseSpoken(text) {
  var t = normDigits(normAr(String(text || '').toLowerCase()));
  t = t.replace(/٪/g, ' % ').replace(/%/g, ' % ').replace(/([+×÷*\/()=^√])/g, ' $1 ')
    .replace(/(^|\s)-(?=\s|$)/g, ' - ').replace(/[،,؟?!؛;]/g, ' ');
  var words = t.split(/\s+/).filter(Boolean);
  var out = [], unknown = [];
  var g = null, pendingParen = null;
  function newG() { return { total: 0, cur: 0, big: 0, scale: 1, lastVal: null, lastKind: '', conj: false, dec: null }; }
  function has() { return g !== null; }
  function flush() {
    if (!g) return;
    var v = g.big + g.total + g.cur;
    if (g.dec) v += parseFloat('0.' + g.dec);
    out.push(rawNum(v));
    g = null;
  }
  function addVal(v, kind, scale) {
    if (!g) g = newG();
    g.cur += v; g.lastVal = v; g.lastKind = kind; g.scale = scale || 1; g.conj = false;
  }
  function stripPrefix(w) {
    if (known(w)) return w;
    if (w[0] === 'و' && w.length > 2 && known(w.slice(1))) return 'و ' + w.slice(1);
    if (w.indexOf('ال') === 0 && w.length > 3 && known(w.slice(2))) return w.slice(2);
    if (w[0] === 'ب' && known(w.slice(1))) return w.slice(1);
    return w;
  }
  var expanded = [];
  words.forEach(function (w) { stripPrefix(w).split(' ').forEach(function (x) { if (x) expanded.push(x); }); });
  words = expanded;
  for (var i = 0; i < words.length; i++) {
    var w = words[i], nx = words[i + 1];
    if (w === '%') { flush(); out.push('%'); continue; }
    if (/^[+×÷*\/()^√-]$/.test(w)) {
      if (w === '-' && !g && out.length && /[\d)%]$/.test(out[out.length - 1]) === false) { out.push('-'); continue; }
      flush(); out.push(w === '×' ? '*' : w === '÷' ? '/' : w); continue;
    }
    if (w === '=') continue;
    if (/^\d+([.,٫]\d+)?$/.test(w)) {
      var dv = parseFloat(w.replace(/[,٫]/, '.'));
      if (g && g.dec !== null && /^\d+$/.test(w)) { g.dec += w; continue; }
      if (g && !g.conj && g.lastKind === 'digits') flush();
      addVal(dv, 'digits', 1); continue;
    }
    if (g && g.dec !== null) {
      var nv = numOf(w);
      if (nv !== null && nv >= 0 && nv <= 9) { g.dec += String(nv); continue; }
      g.decDone = true;
    }
    if (FILL[w]) continue;
    if (w === 'و') { if (g) g.conj = true; continue; }
    if (DEC_WORDS[w]) { if (!g) g = newG(); g.dec = ''; continue; }
    if (PCT_WORDS[w]) { flush(); out.push('%'); continue; }
    if (w === SQR) { flush(); out.push('^2'); continue; }
    if (w === CUBE) { flush(); out.push('^3'); continue; }
    if (w === ROOT) { flush(); out.push('√'); continue; }
    if (w === POWW) { flush(); out.push('^'); continue; }
    if (OPEN_W[w]) { pendingParen = '('; continue; }
    if (CLOSE_W[w]) { pendingParen = ')'; continue; }
    if (w === QUS) {
      flush();
      var pp = pendingParen;
      if (!pp && nx) { if (OPEN_W[nx]) { pp = '('; i++; } else if (CLOSE_W[nx]) { pp = ')'; i++; } }
      out.push(pp || '('); pendingParen = null; continue;
    }
    if (w === ELA) {
      if (g && nx && FRAC.hasOwnProperty(nx)) { g.cur -= FRAC[nx] * g.scale; g.lastKind = 'frac'; g.lastVal = FRAC[nx]; i++; continue; }
      flush(); out.push('-'); continue;
    }
    if (OPW.hasOwnProperty(w)) {
      var op = OPW[w];
      if (op === 'IN') {
        var n2 = nx ? stripPrefix(nx) : '';
        if (nx && (isOneHundred(nx) || isOneHundred(n2))) { flush(); out.push('%'); i++; continue; }
        flush(); out.push('*'); continue;
      }
      flush(); out.push(op);
      if ((w === normAr('ضرب') || w === normAr('مضروب') || w === normAr('مضروبه')) && nx === normAr('في')) i++;
      if ((w === normAr('مقسوم') || w === normAr('تقسيم') || w === normAr('قسمه') || w === normAr('قسمة')) && (nx === normAr('على') || nx === normAr('علي'))) i++;
      continue;
    }
    if (w === ARBA) {
      if (g && g.lastVal !== null) { var lv = g.lastVal; g.cur += lv * 0.25 - lv; g.lastKind = 'frac'; }
      continue;
    }
    if (isOneHundred(w)) {
      if (g && !g.conj && (g.lastKind === 'unit' || g.lastKind === 'frac' || g.lastKind === 'digits') && g.lastVal > 0 && g.lastVal < 10) {
        g.cur += g.lastVal * 99; g.lastKind = 'hund'; g.scale = 100; g.lastVal = null;
      } else addVal(100, 'hund', 100);
      continue;
    }
    if (MULT[w]) {
      if (!g) g = newG();
      g.total += (g.cur || 1) * 1000; g.cur = 0; g.scale = 1000; g.lastKind = 'mult'; g.lastVal = null; g.conj = false; continue;
    }
    if (TWO_MULT[w]) { if (!g) g = newG(); g.total += 2000; g.scale = 1000; g.lastKind = 'mult'; g.lastVal = null; g.conj = false; continue; }
    if (MIL[w]) {
      if (!g) g = newG();
      g.big += ((g.total + g.cur) || 1) * MIL[w]; g.total = 0; g.cur = 0; g.scale = MIL[w]; g.lastKind = 'mult'; g.lastVal = null; g.conj = false; continue;
    }
    if (MIL2[w]) { if (!g) g = newG(); g.big += MIL2[w]; g.scale = 1e6; g.lastKind = 'mult'; g.lastVal = null; g.conj = false; continue; }
    if (FRAC.hasOwnProperty(w)) {
      var sc = g ? g.scale : 1;
      if (g && g.conj) { addVal(FRAC[w] * sc, 'frac', sc); g.lastVal = FRAC[w]; }
      else { if (!g) g = newG(); g.cur += FRAC[w]; g.lastVal = FRAC[w]; g.lastKind = 'frac'; g.scale = 1; g.conj = false; }
      continue;
    }
    var v = numOf(w);
    if (v !== null) {
      if (w === normAr('عشره') || w === normAr('عشر')) {
        if (g && !g.conj && g.lastKind === 'unit' && g.lastVal >= 1 && g.lastVal <= 9) { g.cur += 10; g.lastKind = 'teen'; g.lastVal = null; continue; }
      }
      if (g && !g.conj && g.lastKind === 'unit' && v < 10 && g.dec === null) { /* رقم بعد رقم من غير واو */ }
      addVal(v, v >= 100 ? 'hund' : (v < 10 ? 'unit' : 'tens'), v >= 100 ? 100 : 1);
      continue;
    }
    unknown.push(w);
  }
  flush();
  var expr = out.join('');
  expr = expr.replace(/\+\-/g, '-').replace(/\-\-/g, '+');
  return { expr: expr, display: showExpr(expr), unknown: unknown };
}

/* ---------------- نص الصورة -> عملية ---------------- */
function ocrToExpr(text) {
  var raw = normDigits(String(text || ''));
  raw = raw.replace(/[−–—‒]/g, '-').replace(/[×✕✖·]/g, '*').replace(/[÷∕]/g, '/').replace(/٫/g, '.').replace(/٬/g, ',').replace(/٪/g, '%');
  raw = raw.replace(/(\d)\s*[xX]\s*(?=[\d(])/g, '$1*').replace(/(\d)[oO](?=\d)/g, '$10').replace(/(?<=\d)[oO]\b/g, '0');
  var lines = raw.split(/\r?\n/), kept = [], nums = [];
  lines.forEach(function (ln) {
    var s = ln.replace(/=.*$/, '').replace(/[^0-9.,+\-*\/()%^]/g, ' ').trim().replace(/\s+/g, ' ');
    s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2').replace(/,/g, '');
    if (!/\d/.test(s)) return;
    var parts = s.split(' ');
    if (!/[+*\/^%]|\d-\d|\(/.test(s.replace(/\s/g, ''))) {
      parts.forEach(function (p) { if (/\d/.test(p)) { p = p.replace(/^[-.]+(?=\.)/, ''); kept.push(p); nums.push(p); } });
    } else {
      s = s.replace(/\s+/g, '').replace(/^[+*\/^]+/, '').replace(/[+\-*\/^]+$/, '');
      if (/\d/.test(s)) { kept.push(/[+\-*\/^()%]/.test(s.replace(/^-/, '')) ? '(' + s + ')' : s); }
    }
  });
  var mode = 'none', expr = '';
  if (kept.length === 1) { expr = kept[0].replace(/^\((.*)\)$/, '$1'); mode = 'single'; }
  else if (kept.length > 1) { expr = kept.join('+'); mode = 'sum'; }
  expr = expr.replace(/\+-/g, '-');
  return { expr: expr, mode: mode, count: kept.length };
}

/* ---------------- تحويل الوحدات ---------------- */
var FEDDAN = 4200.833, QIRAT = FEDDAN / 24, SAHM = QIRAT / 24;
var UNITS = {
  'الطول': { base: 'م', list: [['مم', 0.001], ['سم', 0.01], ['م', 1], ['كم', 1000], ['بوصة', 0.0254], ['قدم', 0.3048], ['ياردة', 0.9144], ['ميل', 1609.344]] },
  'المساحة': { base: 'م²', list: [['سم²', 0.0001], ['م²', 1], ['كم²', 1e6], ['هكتار', 10000], ['فدان', FEDDAN], ['قيراط', QIRAT], ['سهم', SAHM], ['قدم²', 0.09290304]] },
  'الحجم': { base: 'م³', list: [['سم³', 1e-6], ['لتر', 0.001], ['م³', 1], ['جالون', 0.003785411784], ['قدم³', 0.028316846592]] },
  'الوزن': { base: 'كجم', list: [['جم', 0.001], ['كجم', 1], ['طن', 1000], ['رطل', 0.45359237], ['قنطار', 44.9289]] },
  'القوة': { base: 'نيوتن', list: [['نيوتن', 1], ['كيلو نيوتن', 1000], ['كجم قوة', 9.80665], ['طن قوة', 9806.65], ['رطل قوة', 4.4482216]] },
  'الإجهاد': { base: 'ميجا باسكال', list: [['ميجا باسكال (N/mm²)', 1], ['كجم/سم²', 0.0980665], ['كيلو باسكال (kN/m²)', 0.001], ['باسكال', 1e-6], ['بار', 0.1], ['psi', 0.006894757]] }
};
function convert(cat, from, to, val) {
  var c = UNITS[cat], f = null, t = null;
  c.list.forEach(function (u) { if (u[0] === from) f = u[1]; if (u[0] === to) t = u[1]; });
  if (f === null || t === null) throw new Error('وحدة غير معروفة');
  return parseFloat((val * f / t).toPrecision(12));
}

var API = { evaluate: evaluate, fmt: fmt, rawNum: rawNum, showExpr: showExpr, toIndic: toIndic, normDigits: normDigits,
  parseSpoken: parseSpoken, ocrToExpr: ocrToExpr, UNITS: UNITS, convert: convert, FEDDAN: FEDDAN };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Calc = API;
})(typeof self !== 'undefined' ? self : this);
