// Test fit · a Web Worker that replays a test (pool.js starts a few of them). It is a module worker and has no DOM.
//   {type: 'test', files}                the files of a test, as index.js · prepare takes them; answered with {type: 'ready'}
//   {type: 'job', id, values, opts}      one replay; answered with {type: 'done', id, result} or {type: 'error', id, message}
import * as TF from './index.js';

let test = null;
self.onmessage = (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'test') { test = TF.prepare(m.files); self.postMessage({ type: 'ready' }); }
    else if (m.type === 'job') {
      if (!test) throw new Error('no test yet');
      self.postMessage({ type: 'done', id: m.id, result: TF.evaluate(test, m.values || {}, m.opts || {}) });
    }
  } catch (err) { self.postMessage({ type: 'error', id: m.id ?? null, message: String((err && err.message) || err) }); }
};
