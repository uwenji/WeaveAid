// When the browser takes the graphics chip away from the page and gives it back (26 Dec 2026).
//
// An iPad does this to an app that was in the background, or when memory runs short; a laptop after its driver was
// restarted. Two things are lost with it:
//
//   the pictures   three.js sets itself up again, but starts with a black ground (Ji, 26 Dec: a black view on the iPad after
//                  dark to light), and labels and charts are blank: keepPictures has everything painted again
//   the solvers    a WebGPU device that is gone never comes back. The solver asks for a new one and goes on from the last
//                  state the page has read; if there is none, the CPU solver goes on (Model and Simulate, app.js)

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** a page in the background gets no graphics chip: wait until it is seen again */
const seen = () => (typeof document === 'undefined' || !document.hidden ? Promise.resolve() : new Promise((r) => {
  const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); r(); } };
  document.addEventListener('visibilitychange', on);
}));

/** did this step fail because the device went? The browser may tell the step first and the device a moment later */
export const deviceGone = (dev) => (dev ? Promise.race([dev.lost.then(() => true), wait(300).then(() => false)]) : Promise.resolve(false));

/** a new device after a lost one, or null. The chip may need a moment before it answers again */
export async function newDevice(getDevice) {
  for (const ms of [0, 300, 1000, 2500]) {
    await wait(ms); await seen(); const d = await getDevice();
    if (d && !await Promise.race([d.lost.then(() => true), wait(0)])) return d;                          // (it may come lost: the browser was not ready yet)
  }
  return null;
}
/** Work that itself ends the device, too large for the chip, would be sent again and again: true when the device went for the
 *  second time in a row at the same place `at` of the same work. The CPU solver takes over then */
export function repeats() { let work = null, was = -1; return (w, at) => { const same = w === work && at === was; work = w; was = at; return same; }; }

/** how often the pictures were lost: a label or a ring drawn on a canvas before that is blank now (the canvas went with the chip) */
export const lost = { times: 0 };
let soon = 0;
/** when the browser gives the canvases inside `root` back, everything on them is drawn again, as after a change of the theme.
 *  repaint(): the workspaces repaint their views, labels and charts */
export function keepPictures(root, repaint) {
  const on = () => { lost.times++; clearTimeout(soon); soon = setTimeout(repaint, 30); };                 // after three.js, which listens at the canvas itself; once for all canvases
  root.addEventListener('webglcontextrestored', on, true); root.addEventListener('contextrestored', on, true);
}
