// The examples of the three workspaces, in ONE folder: weave/examples/ (Ji, 3 Dec).
//
//     surfaces/   .lshc   a surface for Model to grow a lattice on
//     lattices/   .obj, .stl   a finished lattice: opens in Assemble (or in Simulate when that is in front)
//     scenes/     .json   a lattice with loads, anchors and material, for Simulate; its lattice is in meshes/
//     previews/<kind>/<file name without its ending>.jpg   the picture in the Examples window
//     previews/<kind>/dark/<the same name>.jpg              the same picture on the dark ground, for the dark theme
//     examples.json       the list: names, files and the numbers each app needs
//
// To take an example out, delete its file: an entry whose file is not there is left out, here and in the apps. To
// add one, put the file in and add a line to examples.json (tools/make_example_previews.js makes the pictures).

export const examplesBase = new URL('../examples/', import.meta.url).href;
export const KINDS = [
  { id: 'surfaces', name: 'Surfaces', ws: 'model', icon: 'surface', blurb: 'A surface for Model to grow a lattice on.' },
  { id: 'lattices', name: 'Lattices', ws: 'assemble', icon: 'lattice', blurb: 'A finished lattice. It opens in Assemble, or in Simulate when you are there.' },
  { id: 'scenes', name: 'Scenes', ws: 'simulate', icon: 'simulate', blurb: 'A lattice with its loads, supports and material. It opens in Simulate.' },
];
const stem = (file) => file.split('/').pop().replace(/\.\w+$/, '');
const there = (url) => fetch(url, { method: 'HEAD' }).then(r => r.ok).catch(() => false);
let all = null;

/** { surfaces, lattices, scenes }: the entries of examples.json whose file is there, each with url and preview */
export function examples() {
  return (all ??= (async () => {
    let list = {}; try { list = await (await fetch(examplesBase + 'examples.json', { cache: 'no-cache' })).json(); } catch (e) { console.warn('weave: examples/examples.json could not be read'); }
    const out = {};
    await Promise.all(KINDS.map(async ({ id }) => {
      const xs = (Array.isArray(list[id]) ? list[id] : []).filter(x => x && x.file).map(x => ({ ...x, url: new URL(x.file, examplesBase).href, preview: `${examplesBase}previews/${id}/${stem(x.file)}.jpg`, previewDark: `${examplesBase}previews/${id}/dark/${stem(x.file)}.jpg` }));
      const ok = await Promise.all(xs.map(x => there(x.url)));
      out[id] = xs.filter((_, i) => ok[i]);
    }));
    return out;
  })());
}
