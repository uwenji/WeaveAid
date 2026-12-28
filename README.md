# WeaveAid

Model, assemble and simulate a tri-axial weave in the browser.

**Open the app:** <https://uwenji.github.io/WeaveAid/>

**Work in it with your Claude:** <https://uwenji.github.io/WeaveAid/connect.html>

WeaveAid joins three tools into one app with three workspaces. A lattice made in **Model** opens directly in **Assemble** and **Simulate**, and each workspace can also open a lattice file on its own. Everything runs in the browser as static files: nothing to install, nothing to build. It is laid out for a laptop, an iPad and an iPhone.

| Workspace | What it is for | Made from |
|---|---|---|
| **Model** | Grow a weave lattice on a curved surface, then edit it | TryTriWeave |
| **Assemble** | Turn the lattice into a weaving plan and a step-by-step guide | WeaveTogether |
| **Simulate** | Test the woven structure under load | WeaveSim |

## Model

Open a surface (STL, OBJ, PLY or OFF) or pick one of the example surfaces, and a lattice grows on it.

- **Mesh method.** The surface is remeshed once into a fine carrier mesh. The lattice itself is never meshed directly: an orientation field, three stripe phases and a hexagonal seed are relaxed with a Swift–Hohenberg equation on the carrier, and the lattice is read off from the peaks of that field. Singular vertices (5, 7 and other valences) appear where the curvature of the surface needs them.
- **Density.** The lattice edge length, or the number of sites.
- **Singular.** Three ways to place singularities: a uniform field, from the curvature, or one local centre with a chosen valence.
- **Formation.** Watch the growth and set the pattern parameters.
- **Edit.** Heal 5–7 pairs in the field. Post Edit freezes the lattice, then single sites and edges can be healed, patched, split, flipped or collapsed.
- **Export.** The lattice as an OBJ file.

How it works: [Guide and method](https://uwenji.github.io/WeaveAid/method/model.html), also in the app's More menu.

## Assemble

The lattice becomes a weave that a person, or several people, can make by hand.

- **Pattern.** Five weave patterns on the same lattice: Hexagonal, Star, Star in rounds, Hemp leaf and Mad.
- **Discretise.** The lath length and the overlap at a joint, by knots or by length, decide where every strand is cut into strips. These settings and the joints themselves are shared with Simulate, both ways.
- **Plan.** Where the weaving starts, the order of the crossings (cell tour or ring to ring) and the number of weavers.
- **Profile.** What the plan is scored on, and tuning it.
- **Marker.** Reference marks on a strip or on the opening of a cell.
- **Check.** The lengths of the strands and the strips.
- **History bar.** Plays the plan one strip at a time, with its direction and its over and under sequence.
- **Export.** The weaving plan as JSON and the strips as CSV.

How it works: [Guide and method](https://uwenji.github.io/WeaveAid/method/assemble.html), also in the app's More menu.

## Simulate

The laths are woven on the lattice and relaxed under load.

- **Simulation method.** Each lath is a discrete Cosserat rod (stretch, shear, bending in two directions and twist). The crossings are sliding contacts with Coulomb friction. Equilibrium is found by dynamic relaxation with kinetic damping, on the GPU with WebGPU or on the CPU in double precision.
- **Setup.** Weave (over and under at the knots), material and lath section, contact, loads (self-weight and point loads), supports and ground, solver.
- **Joints.** The same panel, lath length, overlap and joints as in Assemble. Joints placed here by a rule or by simulated annealing become the pieces Assemble weaves.
- **Test.** A press test on a probe, and calibration of the model against measured load tests.
- **Results.** The strands with their pieces and the moment at every joint, member diagrams and colours in the view, convergence and knot charts in the Monitor. The relaxed shape is shared with Assemble, which can draw its weave on it.
- **Export.** Scene and results as JSON, a screenshot, and a Rhino .3dm file.

How it works: [Guide and method](https://uwenji.github.io/WeaveAid/method/simulate.html), also in the app's More menu.

## In the view

A click selects and a drag draws a selection window. The view turns with the right mouse button, with two fingers on a trackpad, or with one finger on a touch screen. The More menu has the settings for mouse and touch.

## Browsers

Current Chrome, Edge or Safari. The fast solvers need WebGPU. Without it the app uses the CPU solvers and gives the same results more slowly.

## With Claude

Say what you want in Claude, and Claude does it in the WeaveAid page you have open: grow a lattice, plan the weaving, walk through the steps, calculate how the weave bends. You see every step.

- **From the web page**, on a Mac, Windows, an iPad or an iPhone: add `https://weaveaid.jiyouwen.com/mcp` to your Claude as a custom connector. Then open the app and choose ⋯ › Connect to Claude.
- **From your own copy**, on a computer: run the app as below, and install `mcp/dist/weaveaid.mcpb` in the Claude desktop app.

Step by step, with what passes through the link: [WeaveAid with your Claude](https://uwenji.github.io/WeaveAid/connect.html).

## Run it on your own computer

```
python3 serve.py
```

Then open the address it prints. The folder is plain static files, so any static web server works as well.

## What is in this folder

| Folder | Contents |
|---|---|
| `index.html`, `shell/`, `shared/`, `workspaces/` | The frame of the app: top bar, tool rail, floating panels and the shared lattice |
| `model/`, `assemble/`, `simulate/` | The three workspaces |
| `examples/` | Example surfaces, lattices and scenes |
| `agent/`, `mcp/` | Working with Claude: the commands, the server for your own computer and the link on the internet |
| `icons/` | The icons, one SVG each |
| `tools/` | Scripts that bring the three apps in and cut the icon sheet |
| `connect.html` | How to connect your Claude |
| `readme.html` | Technical notes on how the app is put together |

## About

Developed in the Kagome Architectures group at the Royal Danish Academy: <https://royaldanishacademy.com/en/case/kagome-architectures>

Feedback is welcome. Please open an issue.
