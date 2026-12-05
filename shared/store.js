// The project the three workspaces share. In this first version it holds one thing: the lattice.
//
//   lattice = { version, name, fileName, bytes, sites, triangles, a, scale, size, source, sourceKind, time }
//
//   bytes       the lattice as a file (OBJ with the hand-over header, or the STL / OBJ that was opened), a Uint8Array
//   a           lattice edge in model units; scale: centimetres per model unit (null: the file did not say)
//   source      the workspace it came from: 'model' | 'assemble' | 'simulate'
//   sourceKind  'grown' (made in Model) | 'file' (opened there) | 'example' (one of that workspace's examples)
//   version     goes up with every change, so each workspace knows whether it holds the current one
//
// held[ws] is the version a workspace holds now (undefined: it has not taken any yet). Nothing downstream is thrown
// away when the lattice changes: a workspace that holds an older version is marked out of date and offers to update
// (shell.js · offerLattice).
import { describe } from './lattice.js';

const listeners = new Set();
export const store = {
  lattice: null,
  held: {},
  set(lat, fromWs) {
    const d = describe(lat.fileName, lat.bytes);
    const version = (store.lattice ? store.lattice.version : 0) + 1;
    store.lattice = { ...d, ...lat, a: lat.a > 0 ? lat.a : d.a, scale: lat.scale > 0 ? lat.scale : d.scale, version, source: fromWs, time: Date.now() };
    if (fromWs) store.held[fromWs] = version;
    for (const fn of listeners) fn(store.lattice);
    return store.lattice;
  },
  /** ws holds the current lattice (it has just taken it, or the user chose to keep its own for now) */
  mark(ws) { if (store.lattice) store.held[ws] = store.lattice.version; for (const fn of listeners) fn(store.lattice); },
  stale(ws) { return !!store.lattice && store.held[ws] !== undefined && store.held[ws] !== store.lattice.version; },
  onChange(fn) { listeners.add(fn); },
};
