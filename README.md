# ZCraft

<img width="120" height="120" alt="ZCraft icon" src="icon.svg"/>

**Zelda & Minecraft mashup game**

**[Play ZCraft →](https://jarretmorton.github.io/ZCraft/)** It runs in your browser, with nothing to install.

ZCraft is a top-down adventure that mixes Zelda-style dungeons with Minecraft-style blocks. It's built as a family project (a parent and kids) and as a hands-on multi-agent development exercise. All graphics are drawn by code on a `<canvas>` (flat-shaded 32px tiles and simple sprites), with no framework and no build step.

<img width="1522" height="1337" alt="image" src="https://github.com/user-attachments/assets/2185b1bc-fa52-4343-b6af-023e4c1c7994" style="width: 50%;"/>
<br><br>
<img width="1523" height="1343" alt="image" src="https://github.com/user-attachments/assets/3dab0511-5036-47b8-953a-aa14bb1e3791" style="width: 50%;"/>
<br><br>
<img width="1527" height="1340" alt="image" src="https://github.com/user-attachments/assets/0bbbf6f9-af6d-41d0-a5dd-93e9868da965" style="width: 50%;"/>

## The game so far

- **Level 1 — The Village & the Sealed Mine.** A town hub with shops and interiors. Solve an obsidian-pillar / pressure-plate puzzle to unseal the mine, defeat the skeleton, and claim the **Ender Pearl**.
- **Level 2 — The Lush Caverns.** After the Ender Pearl, a villager points you to the broken **well** in the square — fall in to reach a mossy cavern. Survive a cave-spider swarm, claim the **Tripwire Hook** (a grapple), cross the Great Chasm, and shove a boulder to open a permanent passage back to the mine. (A hidden stash rewards exploring.)

More levels (the Deep Dark, the Nether, the End) are planned — see [docs/MULTI_AGENT_PLAN.md](docs/MULTI_AGENT_PLAN.md).

## Controls

Desktop is keyboard-driven; on-screen touch controls appear automatically on touch devices.

| Action | Keys |
|---|---|
| Move | Arrow keys or **W A S D** |
| A — attack / confirm / interact | **Z** or **Space** |
| B — shield | **B** or **Alt** |
| Cancel (menus) | **X** or **B** |
| START — save menu | **Enter** |
| SELECT — inventory | **I** or **E** |

At the title screen, press **Enter** to begin, type a name, pick a character, and play.

## Add to your Home Screen

- **iPhone or iPad (Safari):** Share → **Add to Home Screen**
- **Android (Chrome or Edge):** ⋮ → **Add to Home screen**, or **Install app**

It needs an internet connection, even when installed.

## Data and backup

Progress is saved in three slots in this browser, on this device only. **Back up** and **Restore from backup**, below the slots, download all three as one file and restore them from it.

There is no account and no server, and nothing is sent anywhere.

## Local development

Requires [Node.js](https://nodejs.org/) (for the dev server and tests).

```bash
npm install        # installs the http-server dev dependency
npm run serve      # serves the folder on http://localhost:8080
```

Then open **http://localhost:8080/zcraft.html** in a browser.

That's the whole setup — the game itself is just static files (`zcraft.html` + `js/` + `css/`), so any static file server works. `npm run serve` runs `http-server` with caching disabled so edits show up on reload.

## Testing

The test suite drives the real game in a headless browser via the debug hook.

```bash
npm install
npx playwright install chromium   # one-time: fetch the browser
npm test                          # runs the Playwright playtests
```

The tests boot `zcraft.html?debug=1`, fire synthetic input through `window.__zcraft`, and assert against game state (level completability, item gating, no soft-locks). They also run on GitHub on every push and pull request (`.github/workflows/tests.yml`). See [tests/](tests/) and the acceptance criteria in [docs/LEVEL_SPEC.md](docs/LEVEL_SPEC.md).

Each run starts and tears down its own server (no stale-server reuse). To run several checkouts in parallel (e.g. multiple level-author worktrees), give each a distinct port:

```bash
ZCRAFT_PORT=8131 npm test
```

## Project structure

```
zcraft.html              Entry point (loads js/main.js as a module)
index.html               Forwards the short link (.../ZCraft/) to zcraft.html
css/style.css            Layout + responsive touch-control styling
js/
  main.js                Game loop, state machine, level dispatch, save/load
  engine/                input, camera, collision
  entities/              player, enemy, npc, breakable
  rendering/             renderer, sprites, hud, dialogue
  systems/               combat, inventory, shop, puzzle, saveSystem, backup
  world/                 the maps (one module per area) + levels.js registry
  data/                  tileTypes, items, npcs, characters
  state/                 gameState (the state machine)
  audio/                 music (procedural Web Audio chiptune)
docs/                    architecture/design docs (see below)
tests/                   Playwright playtests
```

### A few architecture notes

- **A "level" is a map.** Each area is a module in [js/world/](js/world/) exporting a 2-D array of tile IDs (the `T` enum in [js/data/tileTypes.js](js/data/tileTypes.js)) plus spawn/special-tile coordinates. [js/world/levels.js](js/world/levels.js) is a **registry** cataloguing every area; `enterLevel(id)` drives the generic transition, so adding a level is mostly "append a registry entry."
- **Debug / test hook.** Loading with `?debug=1` (e.g. `zcraft.html?debug=1`) installs `window.__zcraft`, exposing game state and synthetic input for automated testing. It is **never** installed in normal play.

The version is the `VERSION` export in [js/main.js](js/main.js), and shows on the title screen.

## Design docs

This repo doubles as a multi-agent development exercise. The design contracts live in [docs/](docs/):

- **[MULTI_AGENT_PLAN.md](docs/MULTI_AGENT_PLAN.md)** — the plan for expanding 1 → 5 levels with orchestrated agents.
- **[WORLD_BIBLE.md](docs/WORLD_BIBLE.md)** — tone, palette, the Minecraft roster, the item-progression chain, and difficulty intent.
- **[LEVEL_SPEC.md](docs/LEVEL_SPEC.md)** — the schema and machine-checkable acceptance criteria every new level must satisfy, plus the shared tile-ID registry.

Repo conventions (branch naming, PR links, semver `VERSION` bumps) are in [CLAUDE.md](CLAUDE.md).

## License

MIT. See [LICENSE](LICENSE).
