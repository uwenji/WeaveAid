/* M5: under every equation of the method pages, the place in the app's code and a button that copies the TeX.
   After pages.js and KaTeX: <script defer src="data/eq-code.js"></script><script defer src="eq-tools.js"></script>, and eq-tools.css. Without data/eq-code.js the buttons stand alone. */
(function () {
  'use strict';
  function flash(btn, words) { var was = btn.dataset.name; btn.textContent = words; btn.classList.add('done'); clearTimeout(btn._t); btn._t = setTimeout(function () { btn.textContent = was; btn.classList.remove('done'); }, 1600); }
  /** where the browser gives no clipboard (a page opened from the disk, an older browser): the text in a field, selected, and copied the old way */
  function byField(tex, btn, box) {
    var f = document.createElement('textarea'), ok = false; f.value = tex; f.readOnly = true; f.className = 'wp-eq-field'; f.setAttribute('aria-label', 'The TeX of this equation'); f.rows = Math.min(8, 1 + Math.ceil(tex.length / 60)); box.appendChild(f); f.focus({ preventScroll: true }); f.select();
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) { f.remove(); btn.focus({ preventScroll: true }); flash(btn, 'copied'); } else { flash(btn, 'select and copy'); f.addEventListener('blur', function () { f.remove(); }); }
  }
  function build() {
    var code = (window.WeavePagesData || {}).eqCode || {};
    document.querySelectorAll('.wp-eq').forEach(function (box) {
      var t = box.querySelector('.wp-tex'); if (!t || box.querySelector('.wp-eq-foot')) return;
      var a = t.querySelector('annotation[encoding="application/x-tex"]'), tex = (t.dataset.tex || (a || t).textContent).trim(), foot = document.createElement('div'), src = document.createElement('span'), btn = document.createElement('button');
      foot.className = 'wp-eq-foot'; src.className = 'src'; if (code[tex]) src.textContent = 'code: ' + code[tex];
      btn.type = 'button'; btn.textContent = btn.dataset.name = 'copy TeX'; btn.setAttribute('aria-live', 'polite');
      btn.addEventListener('click', function () { var p = null; try { p = navigator.clipboard.writeText(tex); } catch (e) { p = null; } if (p) p.then(function () { flash(btn, 'copied'); }, function () { byField(tex, btn, box); }); else byField(tex, btn, box); });
      foot.appendChild(src); foot.appendChild(btn); box.appendChild(foot);
    });
  }
  if (window.WeavePages && WeavePages.ready) WeavePages.ready(build); else document.addEventListener('DOMContentLoaded', build);   // pages.js sets the equations first
})();
