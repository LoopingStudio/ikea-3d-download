---
name: ikea-3d
description: Find IKEA products and download their 3D models as standard GLB/glTF files, for room planning, renders, Blender, three.js or game engines. Use it when the user wants an IKEA model, asks to furnish a 3D scene or floor plan with IKEA furniture, or gives an ikea.com product link or an IKEA article number.
---

# IKEA 3D models

The `ikea-3d` command searches IKEA's catalogue and downloads product models that open in any glTF 2.0 app.

Run it with `npx -y github:LoopingStudio/ikea-3d-download …`, or with `ikea-3d …` if it is installed globally. It needs Node.js 20 or later.

## Steps

1. **Find the products.** If the user gave links or article numbers, use them as they are. Otherwise, search in the user's country and language and pick the products that have `"has3d": true`:
   `ikea-3d search "<words>" --country <cc> --lang <ll> --json`
   Show the user the name, size and price of what you picked, and confirm the choice if there is any doubt.
2. **Download the models.** Use the folder the project needs:
   `ikea-3d <link|number>... -o <folder> --json`
   Add `--units cm` for apps that ignore glTF's metres. Use `--format gltf` only when the target app cannot read `.glb` files.
3. **Read the results.** For each item, read `file` and `dimensionsCm`. If an item has `error.code` set to `NO_MODEL`, tell the user and suggest a similar product that has a model.

## Rules

- Always pass `--json`. Read each item's `ok`, not the exit code alone: exit code 2 means "at least one failed".
- Never invent article numbers.
- Do not overwrite existing files with `--force` unless the user agrees.
- The models belong to IKEA. Use them for the user's own project, and never publish or redistribute them.

The full JSON format and the list of error codes are in AGENTS.md at the root of the repository.
