// Test fit · replays in Web Workers of the page, a few at a time, so that the view and the panels stay free.
//   const pool = makePool(files, {workers, onReplay})     files: what index.js · prepare takes (sheet, scene, mesh, utm, slides)
//   pool.evalBatch(jobs)      [{values, opts, tag}] -> a promise of the results, in the same order (workflow.js asks for this)
//   pool.kept                 the results of the jobs that carried a tag: {base, base_twice, final, final_twice}
//   pool.stop()               ends every worker; replays that were under way are lost and their batch is refused
// onReplay({done, total, running}) is called when a replay starts or ends.
export const STOPPED = 'stopped';

/** how many replays at a time: two cores are left to the page and the view */
export const defaultWorkers = () => Math.max(1, Math.min(8, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2));

export function makePool(files, { workers = defaultWorkers(), onReplay = null, url = new URL('./worker.js', import.meta.url) } = {}) {
  const all = new Set(), idle = [], queue = [], pending = new Map(), kept = {};
  let seq = 0, stopped = false, done = 0, total = 0, starting = 0, failed = 0;
  const say = () => { if (onReplay) onReplay({ done, total, running: pending.size, workers: all.size }); };
  const give = (w, job) => { pending.set(job.id, job); w.job = job; w.postMessage({ type: 'job', id: job.id, values: job.values, opts: job.opts || {} }); say(); };
  const settle = (w) => { if (stopped) return; w.job = null; const next = queue.shift(); if (next) give(w, next); else idle.push(w); };
  const failAll = (err) => { for (const j of [...pending.values(), ...queue]) j.reject(err); pending.clear(); queue.length = 0; };
  // workers start one after the other: each loads the solver's modules, and a small server refuses connections that come
  // all at once (Python's http.server keeps five waiting: found 19 Dec 2026, when workers started together did not start
  // at Ji's; weave/serve.py now keeps 256). One that fails to start is tried again; one that fails at work hands its
  // replay back once.
  function more() { while (!stopped && starting < 1 && queue.length > starting && all.size < workers) spawn(); }
  function spawn() {
    const w = new Worker(url, { type: 'module' }); all.add(w); starting++; w.ready = false; w.job = null;
    w.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'ready') { w.ready = true; starting--; failed = 0; settle(w); more(); return; }
      const job = pending.get(m.id);
      if (job) { pending.delete(m.id); done++; if (m.type === 'done') { if (job.tag) kept[job.tag] = m.result; job.resolve(m.result); } else job.reject(new Error(m.message || 'the replay failed')); say(); settle(w); }
      else if (m.type === 'error') lost(w, new Error(m.message || 'a replay worker could not read the test'), true);
    };
    w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); lost(w, new Error((e && e.message) || (w.ready ? 'a replay worker stopped at work, without a message' : 'a replay worker could not load its files from the server. Start the Weave server again (Start Weave.command) and reload the page.'))); };
    w.postMessage({ type: 'test', files });
  }
  function lost(w, err, final = false) {
    if (stopped || !all.has(w)) return;
    all.delete(w); w.terminate(); const i = idle.indexOf(w); if (i >= 0) idle.splice(i, 1);
    if (!w.ready) starting--;
    const job = w.job; w.job = null;
    if (job && pending.has(job.id)) { pending.delete(job.id); if (job.again || final) job.reject(err); else { job.again = true; queue.unshift(job); const v = idle.pop(); if (v) settle(v); } }
    failed++;
    if (final || failed > 6) { failAll(err); return; }                 // six starts in a row failed (a start that works sets the count back)
    setTimeout(more, 500 * failed);
    say();
  }
  const one = (job) => new Promise((resolve, reject) => {
    if (stopped) return reject(new Error(STOPPED));
    const j = { id: ++seq, ...job, resolve, reject }; total++;
    const w = idle.pop(); if (w) give(w, j); else { queue.push(j); more(); }
    say();
  });
  return {
    workers, kept,
    evalBatch: (jobs) => Promise.all(jobs.map(one)),
    stop() { if (stopped) return; stopped = true; for (const w of all) w.terminate(); all.clear(); failAll(new Error(STOPPED)); say(); },
    get stopped() { return stopped; },
    progress: () => ({ done, total, running: pending.size, workers: all.size }),
  };
}
