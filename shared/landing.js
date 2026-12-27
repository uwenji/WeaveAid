// The landing preset (Ji, 10 Dec 2026: "the landing load file as these setup … these will be the preset"): what the
// app opens on. One file, examples/landing.json, names for each workspace the file it starts on and the settings that
// come with that file, and the discretisation Assemble and Simulate share:
//
//   model           surface   the name of a surface in examples.json (surfaces), opened at the start
//                   top       the axis that is the top of the model (+z, -z, +y, -y, +x, -x), as in Model option
//                   scale     centimetres per model unit, as in Model option (× model units)
//                   grown     (optional) the lattice, ready (shared/ready.js): Model opens with it complete. Without it
//                             Model grows its lattice from the first site when the page opens
//   assemble        lattice   a lattice file in examples/ (OBJ or STL); its scale is read from the file
//                   scale     (optional) centimetres per model unit, when the file gives none or another one
//   simulate        scene     a scene file in examples/ (JSON, as Simulate saves it: File, Export, Scene); its lattice
//                             is found from the scene's "mesh" "path", relative to the scene file
//   discretisation  lath, cut, overlap { mode: "knots" | "length", knots, length }, rule ("order" | "even" | "full"
//                   | "one"), as the Discretise and Joints panels show them (shared/disc-store.js)
//
// Every opening of the page starts there, in whichever workspace it opens: Model on the surface, Assemble on the
// lattice, Simulate on the scene, and they share the discretisation. Changes made after that stay until the page is
// opened again. An address that names a file of the workspace's own (…/#assemble:torus) starts on that file instead.
// Without landing.json each workspace starts on its own example, as before.
import { examplesBase } from './examples.js';

let asked = null;
/** the preset, or null (no file, or a file that is not JSON) */
export const landing = () => (asked ??= fetch(examplesBase + 'landing.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : null))
  .then(d => (d && typeof d === 'object' ? d : null))
  .catch(() => { console.warn('weave: examples/landing.json could not be read'); return null; }));
/** a file of the preset, as an address */
export const landingURL = (file) => new URL(file, examplesBase).href;
