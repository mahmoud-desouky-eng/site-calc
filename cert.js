/* حاسبة المستخلص (شهادة الدفع): الحساب بالقروش (أعداد صحيحة) عشان ما يبقاش فيه كسور عائمة.
   الملف ده فيه الحساب الصافي (بيتختبر بـ Node) وشاشة المستخلص جوه التطبيق. */
(function (root) {
'use strict';
var IND = '٠١٢٣٤٥٦٧٨٩';

/* ---------- الحساب ---------- */
function toNum(s) {
  if (typeof s === 'number') return isFinite(s) ? s : 0;
  var t = String(s == null ? '' : s).replace(/[٠-٩]/g, function (c) { return IND.indexOf(c); })
    .replace(/٫/g, '.').replace(/[٬,\s]/g, '').replace(/٪|%/g, '');
  var v = parseFloat(t);
  return isFinite(v) ? v : 0;
}
function cents(s) { return Math.round(toNum(s) * 100 + (toNum(s) < 0 ? -1e-7 : 1e-7)); }
/* نسبة من مبلغ بالقروش، تقريب لأقرب قرش (نص لفوق) */
function pctOf(c, p) { var x = c * toNum(p) / 100; return Math.sign(x) * Math.round(Math.abs(x) + 1e-7); }

function compute(d) {
  var works = cents(d.works), diffs = cents(d.diffs);
  var gross = works + diffs;
  var baseRet = d.retBase === 'works' ? works : gross;
  var baseAdv = d.advBase === 'works' ? works : gross;
  var ret = pctOf(baseRet, d.retPct);
  var adv = pctOf(baseAdv, d.advPct);
  var paid = cents(d.paid), stack = cents(d.stack);
  var vat = pctOf(gross, d.vatPct);
  var prev = cents(d.prevWorks);
  var extras = (d.manual || []).map(function (m) {
    var raw = m.m === 'pct' ? pctOf(gross, m.v) : cents(m.v);
    return { n: m.n || '', c: raw, plus: m.s === '+' };
  });
  var extraDed = extras.filter(function (x) { return !x.plus; }).reduce(function (a, x) { return a + x.c; }, 0);
  var extraAdd = extras.filter(function (x) { return x.plus; }).reduce(function (a, x) { return a + x.c; }, 0);
  var deductions = ret + adv + paid + extraDed;
  var additions = vat + stack + extraAdd;
  var net = gross - deductions + additions;
  var printed = String(d.printedNet == null ? '' : d.printedNet).trim() === '' ? null : cents(d.printedNet);
  var diff = printed === null ? null : net - printed;
  return { works: works, diffs: diffs, gross: gross, baseRet: baseRet, baseAdv: baseAdv, ret: ret, adv: adv, paid: paid, prev: prev,
    vat: vat, manual: extras, extraDed: extraDed, extraAdd: extraAdd, manualSum: extraDed, deductions: deductions, additions: additions,
    stack: stack, net: net, printed: printed, diff: diff };
}

function money(c, indic) {
  var neg = c < 0, a = Math.abs(c), i = Math.floor(a / 100), f = a % 100;
  var s = String(i).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + (f < 10 ? '0' : '') + f;
  if (indic) s = s.replace(/[0-9]/g, function (d) { return IND[+d]; }).replace(/\./g, '٫').replace(/,/g, '٬');
  return (neg ? '-' : '') + s;
}
function pctTxt(p) { return String(parseFloat(toNum(p).toFixed(4))); }

function summary(d) {
  var r = compute(d), L = [];
  var m = function (c) { return money(c, false); };
  L.push('*مستخلص: ' + (d.name || 'بدون اسم') + '*');
  if (d.project) L.push('المشروع: ' + d.project);
  if (d.period) L.push('الفترة: ' + d.period);
  if (d.date) L.push('التاريخ: ' + d.date);
  L.push('──────────');
  if (r.prev) L.push('قيمة الأعمال السابقة: ' + m(r.prev));
  L.push('قيمة الأعمال المنفذة: ' + m(r.works));
  L.push('فروق الأسعار: ' + m(r.diffs));
  L.push('*إجمالي الأعمال: ' + m(r.gross) + '*');
  L.push('──────────');
  L.push('خصم التأمين (' + pctTxt(d.retPct) + '% من ' + m(r.baseRet) + '): -' + m(r.ret));
  L.push('استرداد الدفعة المقدمة (' + pctTxt(d.advPct) + '% من ' + m(r.baseAdv) + '): -' + m(r.adv));
  L.push('ما سبق صرفه: -' + m(r.paid));
  var named = function (x) { return x.n || x.c; };
  r.manual.filter(function (x) { return named(x) && !x.plus; }).forEach(function (x) { L.push((x.n || 'خصم آخر') + ': -' + m(x.c)); });
  L.push('*إجمالي الخصومات: ' + m(r.deductions) + '*');
  L.push('──────────');
  if (toNum(d.vatPct)) L.push('ضريبة القيمة المضافة (' + pctTxt(d.vatPct) + '% من ' + m(r.gross) + '): +' + m(r.vat));
  L.push('إضافة التشوين: +' + m(r.stack));
  r.manual.filter(function (x) { return named(x) && x.plus; }).forEach(function (x) { L.push((x.n || 'إضافة أخرى') + ': +' + m(x.c)); });
  L.push('*إجمالي الإضافات: ' + m(r.additions) + '*');
  L.push('*صافي المستحق: ' + m(r.net) + '*');
  L.push('(صافي المستحق = إجمالي الأعمال − إجمالي الخصومات + إجمالي الإضافات)');
  if (r.printed !== null) {
    L.push('الرصيد المطبوع في المستخلص: ' + m(r.printed));
    L.push(r.diff === 0 ? 'مطابق للمطبوع' : 'فرق عن المطبوع: ' + m(r.diff) + ' (الحساب ناقص المطبوع)');
  }
  return L.join('\n');
}

var DEFAULT = function () {
  return { id: '', name: '', project: '', date: '', period: '', works: '', diffs: '', retPct: '5', advPct: '10',
    retBase: 'total', advBase: 'total', paid: '', stack: '', manual: [], vatPct: '', prevWorks: '', printedNet: '' };
};
var API = { compute: compute, summary: summary, money: money, cents: cents, toNum: toNum, pctOf: pctOf, DEFAULT: DEFAULT };
if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
root.Cert = API;

/* ---------- الشاشة (في المتصفح بس) ---------- */
if (typeof document === 'undefined') return;
var $ = function (id) { return document.getElementById(id); };
var LS = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
function toast(t) { var el = $('toast'); if (!el) return; el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = 'none'; }, 1800); }
function indic() { return !!(LS.get('calc.set', {}) || {}).indic; }
function M(c) { return money(c, indic()); }

var css = document.createElement('style');
css.textContent = '.cf{display:flex;flex-direction:column;gap:10px}.cg{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cg .inp{font-size:17px}' +
  '.cl{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:7px 0;border-top:1px solid var(--line);font-size:14.5px}.cl:first-child{border-top:0}' +
  '.cl span:last-child{direction:ltr;font-variant-numeric:tabular-nums;font-weight:700}.cl small{display:block;color:var(--mut);font-size:11.5px;font-weight:400}' +
  '.cl.tot{color:var(--am)}.cl.net{font-size:19px;color:var(--am);border-top:2px solid var(--am)}.cl.net span:last-child{font-size:22px}' +
  '.cm{display:grid;grid-template-columns:1.2fr 1fr auto;gap:6px;align-items:center}.cm .inp{font-size:16px;padding:9px 10px}' +
  '.cm2{display:grid;grid-template-columns:1fr 1fr;gap:6px}.cm2 select{font-size:15px;padding:9px}#cSum{width:100%;font-size:14px;line-height:1.8;direction:rtl;text-align:right;min-height:200px}';
document.head.appendChild(css);

var sh = document.createElement('section');
sh.className = 'sheet'; sh.id = 'shCert';
sh.innerHTML =
  '<div class="hd"><h2 id="cTitle">المستخلصات</h2><button class="ib" id="cBack" style="display:none">القائمة</button><button class="ib" data-cclose>إغلاق</button></div>' +
  '<div class="bd" id="cListV"><button class="btn" id="cNew">مستخلص جديد</button><div class="card list" id="cList"></div></div>' +
  '<div class="bd" id="cEditV" style="display:none"><div class="cf">' +
  '<div class="card"><div class="cg"><div><span class="lbl">اسم المستخلص</span><input class="inp" id="cName" placeholder="مثال: مستخلص رقم ٥" autocomplete="off"></div>' +
  '<div><span class="lbl">المشروع</span><input class="inp" id="cProj" autocomplete="off"></div>' +
  '<div><span class="lbl">التاريخ</span><input class="inp ltr" id="cDate" type="date"></div>' +
  '<div><span class="lbl">الفترة</span><input class="inp" id="cPer" placeholder="مثال: نوفمبر ٢٠٢٦" autocomplete="off"></div></div></div>' +
  '<div class="card"><span class="lbl">قيمة الأعمال السابقة (للعلم، مش داخلة في الحساب)</span><input class="inp ltr" id="cPrev" inputmode="decimal" autocomplete="off">' +
  '<div style="height:8px"></div><span class="lbl">قيمة الأعمال المنفذة</span><input class="inp ltr" id="cWorks" inputmode="decimal" autocomplete="off">' +
  '<div style="height:8px"></div><span class="lbl">فروق الأسعار (تعديل)</span><input class="inp ltr" id="cDiffs" inputmode="decimal" autocomplete="off">' +
  '<div style="height:8px"></div><span class="lbl">ما سبق صرفه</span><input class="inp ltr" id="cPaid" inputmode="decimal" autocomplete="off">' +
  '<div style="height:8px"></div><span class="lbl">إضافة التشوين (مبلغ)</span><input class="inp ltr" id="cStack" inputmode="decimal" autocomplete="off"></div>' +
  '<div class="card"><div class="cg"><div><span class="lbl">نسبة التأمين / خصم الضمان %</span><input class="inp ltr" id="cRet" inputmode="decimal" autocomplete="off"></div>' +
  '<div><span class="lbl">نسبة استرداد الدفعة المقدمة %</span><input class="inp ltr" id="cAdv" inputmode="decimal" autocomplete="off"></div>' +
  '<div><span class="lbl">التأمين يتحسب على</span><select id="cRetB"><option value="total">إجمالي الأعمال (مع الفروق)</option><option value="works">الأعمال المنفذة بس</option></select></div>' +
  '<div><span class="lbl">الدفعة المقدمة تتحسب على</span><select id="cAdvB"><option value="total">إجمالي الأعمال (مع الفروق)</option><option value="works">الأعمال المنفذة بس</option></select></div></div></div>' +
  '<div class="card"><span class="lbl">نسبة ضريبة القيمة المضافة % (بتتضاف على إجمالي الأعمال، سيبها فاضية لو مفيش)</span><input class="inp ltr" id="cVat" inputmode="decimal" autocomplete="off"></div>' +
  '<div class="card"><span class="lbl">بنود تانية: اسم، مبلغ أو نسبة % من إجمالي الأعمال، وخصم أو إضافة</span><div class="cf" id="cMan"></div><div style="height:8px"></div><button class="btn sec" id="cAddM">إضافة بند</button></div>' +
  '<div class="card"><span class="lbl">صافي الرصيد المطبوع في المستخلص (اختياري، للمقارنة)</span><input class="inp ltr" id="cPrinted" inputmode="decimal" autocomplete="off"></div>' +
  '<div class="card" id="cOut"></div>' +
  '<div class="row"><button class="btn" id="cSave">حفظ</button><button class="btn sec" id="cSumB">ملخص</button></div>' +
  '<div class="row"><button class="btn sec" id="cPhoto">املا من صورة</button><button class="btn sec" id="cDel">حذف</button></div>' +
  '<div class="card" id="cSumBox" style="display:none"><span class="lbl">الملخص (انسخه للواتساب)</span><textarea class="inp" id="cSum" readonly></textarea><div style="height:8px"></div><div class="row"><button class="btn" id="cCopy">نسخ</button><button class="btn sec" id="cShare">مشاركة</button></div></div>' +
  '<div class="hint">الحساب: إجمالي الأعمال = المنفذ + فروق الأسعار. التأمين والدفعة المقدمة نسبة من الأساس المختار فوق (الافتراضي إجمالي الأعمال زي المستخلصات المعتادة). صافي المستحق = إجمالي الأعمال − (التأمين + الدفعة المقدمة + ما سبق صرفه + أي بند خصم) + (الضريبة + التشوين + أي بند إضافة). لو دخلت الرصيد المطبوع هيظهر لك الفرق بالظبط من غير ما أي رقم يتعدّل. غيّر أي خانة وهتتحدّث الأرقام.</div>' +
  '</div></div>';
var firstSheet = document.querySelector('.sheet');
firstSheet.parentNode.insertBefore(sh, firstSheet);

var hdr = document.querySelector('header'), notesBtn = $('bNotes');
var eb = document.createElement('button');
eb.className = 'ib'; eb.id = 'bCert'; eb.setAttribute('aria-label', 'المستخلصات'); eb.textContent = 'مستخلص';
hdr.insertBefore(eb, notesBtn);

var certs = LS.get('cert.list', []);
var cur = null, dirty = false;
function persist() { LS.set('cert.list', certs); }
function showView(v) {
  $('cListV').style.display = v === 'list' ? '' : 'none';
  $('cEditV').style.display = v === 'edit' ? '' : 'none';
  $('cBack').style.display = v === 'edit' ? '' : 'none';
  $('cTitle').textContent = v === 'edit' ? (cur && cur.id ? 'تعديل مستخلص' : 'مستخلص جديد') : 'المستخلصات';
}
function drawList() {
  var box = $('cList'); box.innerHTML = '';
  if (!certs.length) { box.innerHTML = '<div class="hint">مفيش مستخلصات متسجلة. دوس «مستخلص جديد».</div>'; return; }
  certs.forEach(function (c, i) {
    var r = compute(c), it = document.createElement('div'); it.className = 'it';
    var t = document.createElement('div'); t.className = 't'; t.style.cursor = 'pointer';
    t.innerHTML = '<b></b><i></i>'; t.firstChild.textContent = M(r.net);
    t.lastChild.textContent = (c.name || 'بدون اسم') + (c.project ? ' - ' + c.project : '') + (c.date ? ' - ' + c.date : '');
    t.onclick = function () { edit(c); };
    var x = document.createElement('button'); x.className = 'ib'; x.textContent = 'حذف';
    x.onclick = function () { if (confirm('تحذف المستخلص ده؟')) { certs.splice(i, 1); persist(); drawList(); } };
    it.appendChild(t); it.appendChild(x); box.appendChild(it);
  });
}
function line(label, val, cls, sub) {
  return '<div class="cl ' + (cls || '') + '"><span>' + label + (sub ? '<small>' + sub + '</small>' : '') + '</span><span>' + val + '</span></div>';
}
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function pctShow(p) { return pctTxt(p); }
function redraw() {
  var r = compute(cur), h = '';
  if (r.prev) h += line('قيمة الأعمال السابقة (للعلم)', M(r.prev));
  h += line('قيمة الأعمال المنفذة', M(r.works));
  h += line('فروق الأسعار', M(r.diffs));
  h += line('إجمالي الأعمال', M(r.gross), 'tot');
  h += line('خصم التأمين', '−' + M(r.ret), '', pctShow(cur.retPct) + '% × ' + M(r.baseRet));
  h += line('استرداد الدفعة المقدمة', '−' + M(r.adv), '', pctShow(cur.advPct) + '% × ' + M(r.baseAdv));
  h += line('ما سبق صرفه', '−' + M(r.paid));
  var shown = r.manual.filter(function (x) { return x.n || x.c; });
  shown.filter(function (x) { return !x.plus; }).forEach(function (x) { h += line(esc(x.n || 'خصم آخر'), '−' + M(x.c)); });
  h += line('إجمالي الخصومات', '−' + M(r.deductions), 'tot');
  if (toNum(cur.vatPct)) h += line('ضريبة القيمة المضافة', '+' + M(r.vat), '', pctShow(cur.vatPct) + '% × ' + M(r.gross));
  h += line('إضافة التشوين', '+' + M(r.stack));
  shown.filter(function (x) { return x.plus; }).forEach(function (x) { h += line(esc(x.n || 'إضافة أخرى'), '+' + M(x.c)); });
  h += line('إجمالي الإضافات', '+' + M(r.additions), 'tot');
  h += line('صافي المستحق', M(r.net), 'net');
  if (r.printed !== null) {
    h += line('الرصيد المطبوع في المستخلص', M(r.printed));
    h += r.diff === 0 ? line('الفرق', 'مطابق ✓') : line('الفرق عن المطبوع (للعلم)', M(r.diff), 'tot', 'للمقارنة بس. مفيش رقم اتغيّر، وتقدر تضيف بند باسمه لو فيه حاجة ناقصة');
  }
  $('cOut').innerHTML = h;
  if ($('cSumBox').style.display !== 'none') $('cSum').value = summary(cur);
}
function drawMan() {
  var box = $('cMan'); box.innerHTML = '';
  cur.manual.forEach(function (m, i) {
    var row = document.createElement('div'); row.className = 'cm';
    var a = document.createElement('input'); a.className = 'inp'; a.placeholder = 'اسم البند'; a.value = m.n || '';
    var b = document.createElement('input'); b.className = 'inp ltr'; b.inputMode = 'decimal'; b.placeholder = '0'; b.value = m.v || '';
    var sg = document.createElement('select'); sg.innerHTML = '<option value="-">خصم</option><option value="+">إضافة</option>'; sg.value = m.s === '+' ? '+' : '-';
    var md = document.createElement('select'); md.innerHTML = '<option value="amt">مبلغ</option><option value="pct">% من الإجمالي</option>'; md.value = m.m === 'pct' ? 'pct' : 'amt';
    var x = document.createElement('button'); x.className = 'ib'; x.textContent = 'x'; x.setAttribute('aria-label', 'مسح');
    a.oninput = function () { m.n = a.value; dirty = true; redraw(); };
    b.oninput = function () { m.v = b.value; dirty = true; redraw(); };
    sg.onchange = function () { m.s = sg.value; dirty = true; redraw(); };
    md.onchange = function () { m.m = md.value; dirty = true; redraw(); };
    x.onclick = function () { cur.manual.splice(i, 1); dirty = true; drawMan(); redraw(); };
    row.appendChild(a); row.appendChild(b); row.appendChild(x);
    var r2 = document.createElement('div'); r2.className = 'cm2'; r2.appendChild(sg); r2.appendChild(md);
    var wrap = document.createElement('div'); wrap.className = 'cf'; wrap.style.cssText = 'border-top:1px solid var(--line);padding-top:8px';
    wrap.appendChild(row); wrap.appendChild(r2); box.appendChild(wrap);
  });
}
var MAP = { cName: 'name', cPrev: 'prevWorks', cVat: 'vatPct', cPrinted: 'printedNet', cProj: 'project', cDate: 'date', cPer: 'period', cWorks: 'works', cDiffs: 'diffs', cPaid: 'paid', cStack: 'stack', cRet: 'retPct', cAdv: 'advPct', cRetB: 'retBase', cAdvB: 'advBase' };
function fill() { Object.keys(MAP).forEach(function (id) { $(id).value = cur[MAP[id]] == null ? '' : cur[MAP[id]]; }); drawMan(); $('cSumBox').style.display = 'none'; redraw(); }
Object.keys(MAP).forEach(function (id) {
  $(id).addEventListener('input', function () { cur[MAP[id]] = this.value; dirty = true; redraw(); });
  $(id).addEventListener('change', function () { cur[MAP[id]] = this.value; dirty = true; redraw(); });
});
function edit(c) { cur = JSON.parse(JSON.stringify(c || DEFAULT())); if (!c) cur.date = new Date().toISOString().slice(0, 10); dirty = false; fill(); showView('edit'); }
function save() {
  if (!String(cur.name).trim()) { toast('اكتب اسم للمستخلص الأول'); $('cName').focus(); return false; }
  if (!cur.id) { cur.id = 'c' + Date.now().toString(36); cur.t = Date.now(); certs.unshift(JSON.parse(JSON.stringify(cur))); }
  else { var i = certs.findIndex(function (x) { return x.id === cur.id; }); if (i >= 0) certs[i] = JSON.parse(JSON.stringify(cur)); else certs.unshift(JSON.parse(JSON.stringify(cur))); }
  persist(); dirty = false; showView('edit'); toast('اتحفظ'); return true;
}
$('bCert').onclick = function () { drawList(); showView('list'); sh.classList.add('open'); };
sh.querySelector('[data-cclose]').onclick = function () { if (dirty && !confirm('فيه تعديلات ما اتحفظتش. تقفل؟')) return; sh.classList.remove('open'); };
$('cBack').onclick = function () { if (dirty && !confirm('فيه تعديلات ما اتحفظتش. ترجع للقائمة؟')) return; drawList(); showView('list'); };
$('cNew').onclick = function () { edit(null); };
$('cAddM').onclick = function () { cur.manual.push({ n: '', v: '', s: '-', m: 'amt' }); dirty = true; drawMan(); };
$('cSave').onclick = save;
$('cDel').onclick = function () {
  if (!confirm('تحذف المستخلص ده؟')) return;
  if (cur.id) { certs = certs.filter(function (x) { return x.id !== cur.id; }); persist(); }
  dirty = false; drawList(); showView('list');
};
$('cSumB').onclick = function () { $('cSumBox').style.display = ''; $('cSum').value = summary(cur); $('cSum').scrollIntoView({ block: 'center' }); };
$('cCopy').onclick = function () {
  var t = summary(cur);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('اتنسخ'); }, function () { $('cSum').select(); toast('حدد الكلام وانسخه'); });
  else { $('cSum').select(); try { document.execCommand('copy'); toast('اتنسخ'); } catch (e) {} }
};
$('cShare').onclick = function () {
  var t = summary(cur);
  if (navigator.share) navigator.share({ text: t }).catch(function () {});
  else $('cCopy').click();
};

/* ---------- سحب أرقام من قارئ الصور ---------- */
var pBox = $('pBox'), C = root.Calc;
if (pBox && C) {
  var pick = document.createElement('div'); pick.id = 'cPick'; pick.style.cssText = 'display:none;margin-top:10px';
  pick.innerHTML = '<span class="lbl">حط الرقم ده في خانة من المستخلص</span><select id="cPickF"><option value="cWorks">قيمة الأعمال المنفذة</option><option value="cDiffs">فروق الأسعار</option><option value="cPaid">ما سبق صرفه</option><option value="cStack">إضافة التشوين</option></select><div style="height:8px"></div><button class="btn" id="cPickGo">ابعت للمستخلص</button>';
  pBox.appendChild(pick);
  $('cPickGo').onclick = function () {
    var e = $('pExpr').value; if (!e.trim()) return;
    var v;
    try { v = C.evaluate(C.ocrToExpr(e).expr || e); } catch (x) { return toast('الرقم مش واضح'); }
    var id = $('cPickF').value;
    cur[MAP[id]] = String(Math.round(v * 100) / 100); dirty = true; fill();
    $('shPhoto').classList.remove('open'); toast('اتحط في المستخلص. راجعه');
  };
  $('cPhoto').onclick = function () { pick.style.display = 'block'; $('shPhoto').classList.add('open'); };
  var closes = $('shPhoto').querySelectorAll('[data-close]');
  closes.forEach(function (b) { b.addEventListener('click', function () { pick.style.display = 'none'; }); });
  $('bPhoto').addEventListener('click', function () { pick.style.display = 'none'; });
} else if ($('cPhoto')) $('cPhoto').style.display = 'none';
})(typeof window !== 'undefined' ? window : this);
