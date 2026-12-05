// What the three workspace definitions share.

/** the app's File section becomes the floating "Model option" panel (File menu on the lattice chip): the section moves
 *  into a sidebar of its own, `hide` lists what the File menu does now (the example list, the open and export buttons).
 *  Hidden controls stay in the page: the menu clicks them. */
export function optionPanel(m, secId, afterId, hide = []) {
  const sec = m.$(secId), after = m.$(afterId); if (!sec || !after) return;
  const aside = document.createElement('aside'), body = document.createElement('div');
  aside.id = 'wv-option'; body.className = 'side-body wv-pad'; sec.classList.add('wv-solo'); sec.open = true;
  sec.addEventListener('toggle', () => { if (!sec.open) sec.open = true; });
  body.append(sec); aside.append(body); after.after(aside);
  for (const h of hide) { const e = typeof h === 'string' ? m.root.querySelector(h) : h; e?.classList.add('wv-off'); }
}
/** the row a control stands in */
export const rowOf = (m, id) => m.$(id)?.closest('.row') || null;
export const OPTION = { el: 'wv-option', title: 'Model option', icon: 'model-option', mode: 'float', w: 340, closed: true, auto: true, rail: false };

/** the selection window on the view (shell/select.js): a test for a point of the model, (x, y, z) → inside or not.
 *  `matrix` is the world matrix of the object the point belongs to, when it has one. */
export function windowTest(view, rect, matrix = null) {
  const cam = view.camera, r = view.canvas.getBoundingClientRect(); cam.updateMatrixWorld();
  const x0 = ((rect.x0 - r.left) / r.width) * 2 - 1, x1 = ((rect.x1 - r.left) / r.width) * 2 - 1, y0 = -((rect.y1 - r.top) / r.height) * 2 + 1, y1 = -((rect.y0 - r.top) / r.height) * 2 + 1;
  const e = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse); if (matrix) e.multiply(matrix); const m = e.elements;
  return (x, y, z) => {
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (!(w > 0)) return false;
    const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, py = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, pz = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
    return pz > -1 && pz < 1 && px >= x0 && px <= x1 && py >= y0 && py <= y1;
  };
}

// ---- Ji's panel drawings (5 Dec): the pieces a workspace uses to arrange the app's own controls as drawn.
// The controls stay the app's: they are moved, relabelled or hidden, never replaced, so the app finds them as before.
/** a small heading inside a section ("option", "click on model", "layers") */
export const sub = (text) => { const d = document.createElement('div'); d.className = 'wv-sub wv-d'; d.textContent = text; return d; };
/** left out of the drawn groups of the Setup panel; still there under "All" */
export const leaveOut = (...els) => { for (const e of els) if (e) e.classList.add('wv-x'); };
/** gone from a panel that has no "All" (Display) */
export const drop = (...els) => { for (const e of els) if (e) e.classList.add('wv-off'); };
/** the text of a label, without touching the controls inside it */
export function relabel(label, text) { if (!label) return; for (const n of label.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = text + (n.nextSibling ? ' ' : ''); return; } label.prepend(text + ' '); }
/** an (i) button becomes the hover text of what it explained (the drawing has no mark there) */
export function tipOf(info, target) { if (!info) return; if (target && info.title && !target.title) target.title = info.title; info.classList.add('wv-x'); }
/** a switch for something the app keeps as two chips or a checkbox: get() reads the app, set(on) clicks the app's control */
export function switchRow(m, label, { get, set, title = '' }) {
  const row = document.createElement('div'); row.className = 'wv-swrow wv-d'; if (title) row.title = title;
  const t = document.createElement('span'); t.textContent = label;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'wv-sw'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', label);
  const sync = () => { const v = String(!!get()); if (b.getAttribute('aria-checked') !== v) b.setAttribute('aria-checked', v); };
  b.addEventListener('click', () => { set(b.getAttribute('aria-checked') !== 'true'); sync(); });
  row.append(t, b); m.syncs.push(sync); sync(); return row;
}
