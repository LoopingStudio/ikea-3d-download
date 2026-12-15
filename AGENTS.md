# Using ikea-3d from an AI agent

This file is for AI agents and for the people who script them. It covers the workflow, the JSON output and the error codes. It also works as the project's instructions for coding agents.

## As an MCP server

If the user's app supports MCP, `ikea-3d mcp` serves three tools: `search_products`, `get_product_info` and `download_models`. They return the same JSON as the commands below, in `structuredContent` and as text. `download_models` writes only inside its models folder, which you can narrow with a relative `subfolder`, and it overwrites files only when `overwrite` is true. Setup for each app is in the [README](README.md#mcp-server). The rules below still apply.

## Rules

- Always pass `--json`. Stdout then holds exactly one JSON document, and messages for humans go to stderr.
- Do not read the exit code on its own: `2` means at least one input failed, and the others may still have worked. Read `ok` on each item of `results`.
- Never guess an article number. Get it from a link or from `search`.
- Products without a model return `NO_MODEL`. This is normal, not a bug: tell the user, and offer a similar product whose search result has `"has3d": true`.
- Output files are named after the product. Read the path from `file` instead of building it yourself.
- The models belong to IKEA. Use them for the user's own project and never publish them.

## Workflow

```sh
# 1. find products, in the user's country and language
ikea-3d search "white wardrobe 100 cm" --country fr --lang fr --limit 10 --json

# 2. optional: check specific items without downloading
ikea-3d info 80458207 s49176074 --json

# 3. download the ones with "has3d": true
ikea-3d 80458207 49176074 -o models --json
```

Without the npm package installed, call `npx -y github:LoopingStudio/ikea-3d-download` instead of `ikea-3d`.

Inputs can be links, numbers with or without dots, or `s`-prefixed combination numbers. To pass many at once, write one per line on stdin.

## JSON output

### `search`

```json
{
  "ok": true,
  "query": "billy",
  "country": "fr",
  "lang": "fr",
  "results": [
    {
      "itemNo": "20522046",
      "combination": false,
      "name": "BILLY",
      "type": "Bibliothèque",
      "variant": "blanc",
      "size": "80x28x202 cm",
      "description": "…",
      "price": { "amount": 59.99, "currency": "EUR" },
      "url": "https://www.ikea.com/fr/fr/p/billy-bibliotheque-blanc-20522046/",
      "imageUrl": "https://…",
      "has3d": true
    }
  ]
}
```

`has3d` is `null` when the check itself failed, for example because of a network error.

### `get` (the default command)

```json
{
  "ok": true,
  "results": [
    {
      "input": "80458207",
      "itemNo": "80458207",
      "ok": true,
      "product": { "name": "PAX", "type": "Caisson d'armoire", "size": "100x58x236 cm", "...": "…" },
      "source": "https://web-api.ikea.com/us/en/rotera/static/models/80458207-mini.glb",
      "file": "/abs/path/models/pax-caisson-d-armoire-blanc-80458207.glb",
      "files": ["/abs/path/models/pax-caisson-d-armoire-blanc-80458207.glb"],
      "format": "glb",
      "units": "m",
      "dimensionsCm": { "width": 99.8, "height": 236.4, "depth": 58.2 },
      "triangles": 20074,
      "textures": ["image/jpeg", "image/jpeg", "image/jpeg"],
      "extensions": [],
      "originalBytes": 190328,
      "warnings": ["only present when something needs attention"]
    },
    {
      "input": "70620346",
      "ok": false,
      "error": { "code": "NO_MODEL", "message": "IKEA has no 3D model for article 70620346" }
    }
  ]
}
```

- `dimensionsCm` is the model's bounding box, always in centimetres, whatever `--units` is. Width is along X, height along Y (glTF's up axis) and depth along Z.
- `product` is `null` when the search does not find the article in the chosen country. The model still downloads.
- With `--format gltf`, `files` lists the `.gltf` file and every side file.
- With `--dry-run`, an item has `has3d` instead of `file`, and nothing is written.

### `info`

Each item of `results` has `{ input, itemNo, ok, has3d, product }`.

## Error codes

| `error.code` | Meaning | What to do |
| --- | --- | --- |
| `USAGE` | Bad option or value (exit code 1). It is on the top level, not in `results`. | Fix the command. `--help` lists every option. |
| `BAD_INPUT` | Not an IKEA product link or an 8-digit number. | Ask for a link, or `search` for the product. |
| `NO_MODEL` | IKEA has no 3D model for this article. | Offer a similar product that has `has3d: true`. |
| `EXISTS` | The output file already exists. | Use another `--name` or folder, or `--force` if the user agrees to overwrite. |
| `NETWORK` | IKEA could not be reached. | Retry later. Check the connection. |
| `HTTP` | IKEA answered with an unexpected status. | Retry later. If it persists, the endpoint has probably changed: report it on the project. |
| `BAD_MODEL` | IKEA returned something that is not a GLB file. | Same as `HTTP`. |
| `UNEXPECTED` | Any other failure, such as a corrupt model or a disk that is full. | Report the message. |

## Working on this repository

- `npm test` runs offline: the tests build an IKEA-like model in memory and replace `fetch`.
- `IKEA_LIVE=1 npm test` also runs the tests against IKEA's real servers.
- The code is plain ES modules with JSDoc and no build step. `src/ikea.js` talks to the network, `src/convert.js` converts models, `src/index.js` holds the public API, `src/mcp.js` is the MCP server and `bin/ikea-3d.js` is the command-line tool.
- Keep every request credential-free, and never add code that gets around an access control.
