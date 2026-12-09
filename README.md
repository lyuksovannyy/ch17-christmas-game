# 🎄 Christmas Chess

3D chess in the browser (three.js), always dressed for Christmas, with built-in Stockfish.

## Features

- **Modes:** vs Stockfish by Elo (400–3200; uses the engine's native `UCI_Elo` inside its range, an approximation below it, full strength at the top), local 2-player hotseat, timed games (presets or custom base+increment).
- **DnD mode** (menu toggle): every move, for both sides, spins a luck wheel with four equal-looking slices. The real odds are Success 70%, Fail 12% (the turn is skipped), Misclick 13% (the piece lands on a neighbouring legal square instead) and Heart attack 5% (the piece dies; it explodes in Gore mode; kings are immune). Outcomes that would make the position illegal, such as skipping a turn while in check or a pinned piece dying, are never rolled. In ADHD mode the wheel becomes a 3-reel slot machine that lands three in a row.
- **Variants:** Standard, Chess960 (any of the 960 starts), Atomic, King of the Hill, Three-check, Antichess, Horde, Racing Kings.
- **Engines:** Stockfish 19 lite (single-threaded WASM) for standard/960; Fairy-Stockfish WASM for the other variants.
- **After the match:** a recap with per-side accuracy, move classifications (brilliant → blunder), an eval graph and key moments. You can also replay the game in 3D or review it move by move with live multi-PV lines, best-move arrows and a sandbox for trying variations.
- **Effects** (Settings):
  - *Classic*: clean slides.
  - *Cartoon*: each piece has its own move and kill animation. For example, the knight springs and stomps, and the rook drives like a truck and its victims run away screaming.
  - *Gore*: pieces shatter and bleed. Debris and blood stay on the board, and a killer leaves bloody footprints on its next move. An optional *realistic anatomy* toggle adds innards.
  - Cartoon and Gore are separate effect sets, so only one can be on at a time.
- **ADHD mode:** hype popups (DOUBLE KILL!, FORK!, CHECK!!), a combo counter, screen shake, camera zoom punch, camera rotation (sway), confetti, hype sounds, a pulsing turn glow and faster animations. Each part has its own toggle in Settings, so you can, for example, turn off camera rotation and keep the rest.

## Install & run

Needs [Node.js](https://nodejs.org) 20.19+ or 22.12+.

| | macOS / Linux | Windows |
|---|---|---|
| Install | `./install.sh` | `install.cmd` |
| Play (optimized build, opens browser) | `./run.sh` | `run.cmd` |
| Dev server with hot reload | `./run.sh dev` | `run.cmd dev` |

`run` installs dependencies on first launch if needed. Default port 5173; override with `PORT=8080 ./run.sh` (Windows: `set PORT=8080` then `run.cmd`).

Manual equivalent:

```bash
npm install
npm run dev
```

The variant engine (Fairy-Stockfish) is multi-threaded and needs cross-origin isolation. The dev and preview servers send the `COOP`/`COEP` headers. Configure the same headers on any static host you deploy to.

```bash
npm run lint && npm run typecheck && npm test
npm run build && npm run preview
```

## Credits & licences

- Chess set model: [“Chess Set” by Riley Queen, Poly Haven](https://polyhaven.com/a/chess_set), **CC0**.
- [Stockfish.js](https://github.com/nmrugg/stockfish.js) (Stockfish 19), **GPL-3.0**.
- [Fairy-Stockfish WASM](https://github.com/fairy-stockfish/fairy-stockfish.wasm), **GPL-3.0**.
- [chessops](https://github.com/niklasf/chessops) (rules, PGN), **GPL-3.0**.
- Music: *Jingle Bells* (J. L. Pierpont, 1857, public domain), synthesised at runtime. All sound effects are generated procedurally.

This project is licensed under **GPL-3.0-or-later** (see `LICENSE`).
