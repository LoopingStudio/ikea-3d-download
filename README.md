# ikea-3d-download

[![CI](https://github.com/LoopingStudio/ikea-3d-download/actions/workflows/ci.yml/badge.svg)](https://github.com/LoopingStudio/ikea-3d-download/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A520-339933.svg)](https://nodejs.org)
[![MCP server](https://img.shields.io/badge/MCP-server-8A2BE2.svg)](#mcp-server)

Download the 3D model of an IKEA product as a standard glTF/GLB file that Blender, three.js, Godot, Unreal and other glTF 2.0 apps can open. Use it to plan a room, mock up a render or furnish a 3D floor plan.

```sh
npx -y github:LoopingStudio/ikea-3d-download https://www.ikea.com/us/en/p/billy-bookcase-white-00263850/
```

<img src="docs/demo.svg" alt="A terminal: ikea-3d search lists BILLY bookcases, each marked 3D when a model exists; ikea-3d downloads two of them as GLB files and prints their sizes in centimetres; ikea-3d info reports a product that has no 3D model." width="820">

[Version française](README.fr.md)

## Why

The "View in 3D" button on IKEA's product pages loads a model that most apps cannot open: its geometry is Draco-compressed and its textures are WebP. This tool downloads that model and rewrites it as a plain GLB, with uncompressed geometry and JPEG textures, the same result as the "Compatible" mode of the [IKEA 3D Model Download Button](https://github.com/apinanaivot/IKEA-3D-Model-Download-Button) browser script. It runs without a browser, so you can script it or hand it to an AI agent.

## Features

- **Any input:** a product link from any IKEA country, an article number (`804.582.07` or `80458207`) or a combination number (`s49176074`). You can give several inputs, or pipe a list into the tool.
- **Readable file names**, built from the link or the product name: `billy-bookcase-white-00263850.glb`.
- **Search** the catalogue from the terminal. Each result says whether a model exists.
- **Output options:** one `.glb` file or `.gltf` with separate files, JPEG, PNG or WebP textures, metres, centimetres, millimetres or inches, and Draco compression kept or removed.
- **Agent-friendly:** a local MCP server for Claude Desktop, Cursor, VS Code and other AI apps, plus `--json` output, `--dry-run`, stable exit codes, error codes and a JavaScript API.
- **Tested** on Linux, macOS and Windows, with Node.js 20, 22 and 24.

Not every product has a model. Only those with a "View in 3D" button on their page do.

## Install

You need [Node.js](https://nodejs.org) 20 or later.

| How | Command |
| --- | --- |
| Run once, nothing to install | `npx -y github:LoopingStudio/ikea-3d-download <link>` |
| Install the `ikea-3d` command | `npm install -g github:LoopingStudio/ikea-3d-download` |
| From a clone | `git clone https://github.com/LoopingStudio/ikea-3d-download && cd ikea-3d-download && npm install && npm link` |
| As a library | `npm install github:LoopingStudio/ikea-3d-download` |

[sharp](https://sharp.pixelplumbing.com) converts the textures. It installs with the tool on Windows, macOS and Linux (x64 and ARM). If it cannot load, the tool still works and keeps the textures in WebP, with a warning.

## Usage

The examples below call the installed command `ikea-3d`. With npx, replace it with `npx -y github:LoopingStudio/ikea-3d-download`.

```sh
# one product from its link, into the current folder (any IKEA country works)
ikea-3d https://www.ikea.com/fr/fr/p/pax-caisson-darmoire-blanc-80458207/

# search, then download the products marked 3D
ikea-3d search "billy bookcase"
ikea-3d 20522046 50522040 -o models

# search another country's site, in its language and currency
ikea-3d search "malm bed" --country gb
ikea-3d 30404820 --country gb -o models --units cm

# a list from a file, one link or number per line (lines starting with # are ignored)
ikea-3d -o models < shopping-list.txt

# check without downloading
ikea-3d info 20522046 70620346
```

Article numbers differ between countries for some products. Use `--country` when you search, so the numbers and product names match the site you shop on.

### Commands

| Command | What it does |
| --- | --- |
| `ikea-3d [get] <inputs...>` | Downloads and converts models. This is the default command. |
| `ikea-3d info <inputs...>` | Shows product details and whether a model exists, without downloading. |
| `ikea-3d search <words...>` | Searches the catalogue. `3D` marks products with a model. |

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `-o, --out <dir>` | current folder | Output folder, created if missing. |
| `-n, --name <name>` | from the link or product | File name without extension, for one input only. |
| `-f, --format <glb\|gltf>` | `glb` | `glb` is one file. `gltf` writes a `.gltf` file plus a `.bin` file and image files. |
| `-t, --textures <jpeg\|png\|webp\|keep>` | `jpeg` | Texture format. `keep` leaves IKEA's WebP textures as they are. |
| `-q, --quality <1-100>` | `85` | JPEG and WebP quality. |
| `-u, --units <m\|cm\|mm\|in>` | `m` | glTF files are in metres. Change this for apps that ignore units. |
| `--keep-draco` | off | Keeps Draco compression: smaller files that fewer apps can open. |
| `--force` | off | Overwrites existing files. |
| `--dry-run` | off | Only checks that a model exists. |
| `--no-lookup` | off | Skips the product-name lookup and names files after the number. |
| `-c, --country <cc>` / `-l, --lang <ll>` | from the link, else `us`/`en` | IKEA site used for product names and search, for example `fr`/`fr`, `de`/`de` or `gb`/`en`. |
| `--limit <n>` | `12` | Maximum number of search results. |
| `--json` | off | Prints one JSON document on stdout and nothing else (see [AGENTS.md](AGENTS.md)). |

### Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Everything worked. |
| `1` | Usage error, for example an unknown option or an invalid value. |
| `2` | At least one input failed. With `--json`, each failed result has an `error.code`. |

## Opening the files

| App | How |
| --- | --- |
| Blender | File › Import › glTF 2.0. Units are right as they are. |
| three.js, Babylon.js | `GLTFLoader` or `SceneLoader`. No Draco decoder is needed. |
| Godot | Drop the `.glb` file into the project. |
| Unreal Engine 5 | Import, or use the Interchange glTF importer. |
| Unity | Install [glTFast](https://github.com/atteneder/glTFast), then drop the file in. |
| Apps that only read OBJ, FBX or DAE (Sweet Home 3D and others) | Open the file in Blender and export it to the format you need. |

## Use from JavaScript

```js
import { download, search } from 'ikea-3d-download';

const results = await search('billy bookcase', { country: 'gb', lang: 'en' });
const withModel = results.filter(p => p.has3d);

const r = await download(withModel[0].url, { outDir: 'models', units: 'cm' });
console.log(r.file, r.dimensionsCm);
```

Exports: `download`, `search`, `productInfo`, `hasModel`, `fetchModel`, `convert`, `writeModel`, `parseRef`, `slugify`, `modelUrl`, `IkeaError`. Each function has JSDoc comments in [src/](src/).

## Use with AI agents

There are two ways for an agent to use the tool:

- **As an MCP server**, for AI apps such as Claude Desktop, Claude Code, Cursor, VS Code or Codex. The app gets three tools and calls them on its own. You do not need a terminal.
- **From a terminal**, for agents that run commands. Every command has a `--json` mode, the exit codes are stable, and each error has a machine-readable code. [AGENTS.md](AGENTS.md) describes the workflow and the JSON format. For Claude Code, you can also copy [`skills/ikea-3d`](skills/ikea-3d) into `~/.claude/skills/`.

### MCP server

`ikea-3d mcp` runs a local [MCP](https://modelcontextprotocol.io) server over stdio. It offers three tools:

| Tool | What it does |
| --- | --- |
| `search_products` | Searches the catalogue. Each result has its name, size, price, link and `has3d`. |
| `get_product_info` | Gives product details and whether a model exists, without downloading. |
| `download_models` | Downloads and converts models into the models folder, optionally into a subfolder of it. Returns the file paths and the sizes in cm. |

Models go to `~/Downloads/ikea-3d`. To change that, add `"-o", "/your/folder"` after `"mcp"` in the configurations below, or set the `IKEA_3D_OUT` environment variable. The server never writes outside that folder, and it never overwrites a file unless the agent asks to.

Add the server to your app:

<details open>
<summary><b>Claude Desktop</b></summary>

Open Settings › Developer › Edit Config, add the block below, then quit and restart Claude Desktop.

```json
{
  "mcpServers": {
    "ikea-3d": {
      "command": "npx",
      "args": ["-y", "github:LoopingStudio/ikea-3d-download", "mcp"]
    }
  }
}
```
</details>

<details>
<summary><b>Claude Code</b></summary>

```sh
claude mcp add -s user ikea-3d -- npx -y github:LoopingStudio/ikea-3d-download mcp
```

`-s user` makes the server available in every project. Leave it out to add it to the current project only.
</details>

<details>
<summary><b>Cursor</b></summary>

Add the same block as for Claude Desktop to `~/.cursor/mcp.json`.
</details>

<details>
<summary><b>VS Code</b></summary>

Add this to `.vscode/mcp.json`:

```json
{
  "servers": {
    "ikea-3d": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:LoopingStudio/ikea-3d-download", "mcp"]
    }
  }
}
```
</details>

<details>
<summary><b>Codex</b></summary>

Add this to `~/.codex/config.toml`:

```toml
[mcp_servers.ikea-3d]
command = "npx"
args = ["-y", "github:LoopingStudio/ikea-3d-download", "mcp"]
```
</details>

Then ask in plain words, for example: *"I live in France. Find a white 80 cm BILLY bookcase and a white 4-drawer chest, and download their 3D models into a bedroom folder."*

**Tips**

- The first start takes a few seconds while npx downloads the tool. Later starts are faster.
- To lock a version, use `github:LoopingStudio/ikea-3d-download#v1.1.2`.
- The server runs on your computer, and each person downloads their own models. It does not work in apps that only accept remote servers, such as claude.ai in a web browser.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `NO_MODEL` or "no 3D model" | IKEA has no model for this product: its page has no "View in 3D" button. Run `ikea-3d search` and pick a similar product marked `3D`. |
| The file name is just the number | The product search did not find the article on the chosen site. Add `--country` and `--lang` for the site the number comes from (for example `-c fr -l fr`), or set the name with `--name`. |
| "sharp is not installed, textures stay in WebP" | sharp could not load on this system. Run `npm install sharp` where the tool is installed. Most apps still open WebP textures; Blender and three.js do. |
| An AI app says it cannot find `npx` or that the server failed to start | This is common on macOS when Node.js was installed with nvm. Replace `"npx"` with its full path, which `which npx` prints, then restart the app. |
| `EXISTS` | A file with the same name is already there. Add `--force` to replace it, or choose another `--name` or `--out` folder. |
| `NETWORK` or `HTTP` | IKEA could not be reached or answered unexpectedly. Try again later. If it persists, check [the CI](https://github.com/LoopingStudio/ikea-3d-download/actions) and [open an issue](https://github.com/LoopingStudio/ikea-3d-download/issues). IKEA may have changed its servers. |

## How it works

1. The tool reads the 8-digit article number from your input.
2. It downloads `https://web-api.ikea.com/…/rotera/static/models/<number>-mini.glb`. This is the file IKEA's own 3D viewer loads, and it is served without a login.
3. It decodes the Draco geometry and converts the WebP textures with [glTF-Transform](https://gltf-transform.dev) and sharp, then removes the extensions most apps cannot read.
4. For names, prices and search, it uses the same public catalogue search that ikea.com uses.

It never sends credentials or cookies, and it never tries to get around anything IKEA protects.

## Limits

- The model URL is not an official API. If IKEA changes it, the tool stops working until it is updated. A weekly CI run checks for this.
- Models are made for display, not manufacturing. Their sizes are close to the catalogue sizes, but not exact to the millimetre.
- Some products have no model. They return the `NO_MODEL` error.

## Legal

This project is not affiliated with, endorsed by or sponsored by IKEA. IKEA is a trademark of Inter IKEA Systems B.V.

The code is MIT-licensed. **The 3D models are not:** they belong to IKEA. Use them for your own projects, such as planning your home or making a personal render. Do not redistribute them, sell them or publish them as assets.
