// Keeps the page working while its tab or window is not in view.
//
// A browser stops the drawing of a hidden page and slows its timers down to one a second, later to one a minute. While
// Claude works in WeaveAid the page is usually behind the Claude window, so a growth or a calculation, which advance
// with the drawing, would stand still. A worker is not slowed down: its ticks run the frames and timers that the
// browser holds back. Only while the page is connected (start), and gone again after it (stop).
const nat = { raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), set: setTimeout.bind(window), clr: clearTimeout.bind(window) };
const frames = new Map(), timers = new Map(), naps = [];
let worker = null, last = 0, turn = 0, busy = false, need = () => true;
/** says whether something is going on: if not, a hidden page draws twice a second only */
export const watch = (f) => { need = f; };

const held = () => document.hidden || performance.now() - last > 1000;     // hidden, or covered by another window without the page being told
function tick() {
  const now = performance.now();
  for (let i = naps.length - 1; i >= 0; i--) if (naps[i].at <= now) naps.splice(i, 1)[0].done();
  if (busy) return; busy = true; turn++;
  try {
    if (frames.size && held() && (turn % 25 === 0 || need())) { const L = [...frames]; frames.clear(); for (const [id, cb] of L) { nat.caf(id); try { cb(now); } catch (e) { console.error(e); } } }
    if (document.hidden) {
      for (const [id, t] of [...timers]) if (t.at <= now && timers.delete(id)) { nat.clr(id); try { t.fn(...t.args); } catch (e) { console.error(e); } }
      if (turn % 12 === 0) window.weave?.tick?.();                          // the shell looks at its workspaces four times a second
    }
  } finally { busy = false; }
}
export function start() {
  if (worker) return; last = performance.now();
  worker = new Worker(URL.createObjectURL(new Blob(['onmessage=(e)=>setTimeout(()=>postMessage(0),e.data)'], { type: 'text/javascript' })));
  const w = worker; w.onmessage = () => { try { tick(); } finally { w.postMessage(16); } }; w.postMessage(16);   // one at a time: the next tick is asked for when this one is done
  window.requestAnimationFrame = (cb) => { const id = nat.raf((t) => { try { if (frames.delete(id)) cb(t); } finally { last = performance.now(); } }); frames.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); nat.caf(id); };
  window.setTimeout = (fn, ms = 0, ...args) => {
    if (typeof fn !== 'function' || !document.hidden) return nat.set(fn, ms, ...args);
    const id = nat.set(() => { if (timers.delete(id)) fn(...args); }, ms); timers.set(id, { fn, args, at: performance.now() + (+ms || 0) }); return id;
  };
  window.clearTimeout = (id) => { timers.delete(id); nat.clr(id); };
}
export function stop() {
  if (!worker) return; worker.terminate(); worker = null;
  window.requestAnimationFrame = nat.raf; window.cancelAnimationFrame = nat.caf; window.setTimeout = nat.set; window.clearTimeout = nat.clr;   // what waits still waits: the browser's own frame or timer runs it
  for (const n of naps.splice(0)) n.done();
}
/** a pause that a hidden page keeps too */
export const sleep = (ms) => new Promise((done) => { if (worker) naps.push({ at: performance.now() + ms, done }); else nat.set(done, ms); });
