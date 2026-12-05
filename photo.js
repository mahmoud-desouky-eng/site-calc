/* تحسين خانة العملية: تتعبأ من الأرقام الكاملة اللي اتقريت، مش من النص الخام */
(function () {
  if (!window.showOcr) return;
  var orig = window.showOcr;
  var numVal = function (s) {
    return String(s)
      .replace(/[\u0660-\u0669]/g, function (d) { return String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)); })
      .replace(/[\u066C,]/g, '').replace(/\u066B/g, '.');
  };
  window.showOcr = function (r) {
    orig(r);
    var toks = (r.tokens || []).filter(function (t) { return /[0-9\u0660-\u0669]/.test(t.s); });
    if (!toks.length) return;
    var good = toks.filter(function (t) { return (t.conf || 0) >= 0.6; });
    var el = document.getElementById('pExpr');
    if (!el) return;
    el.value = good.map(function (t) { return numVal(t.s); }).join('+');
    if (typeof updateP === 'function') updateP();
  };
})();
