// Move pair's search off the page's thread, so that the view never waits for it (model-move.js · engine says what goes in and out).
import { engine } from './model-move.js';

const answer = engine((r) => self.postMessage(r));
self.onmessage = (e) => { try { answer(e.data); } catch (err) { console.error(err); self.postMessage({ error: String(err && err.message || err) }); } };
