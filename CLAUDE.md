# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JavaScript Tetris (HTML5 Canvas + CSS). No dependencies, no build step, no package.json, no linter, no tests. The README and UI strings are in Spanish.

## Running

- Open `index.html` directly, or serve it locally: `python3 -m http.server 8000` then visit http://localhost:8000.

## Architecture

All game logic lives in a single script, `game.js` (loaded as a classic script from `index.html`, `'use strict'`). `index.html` defines the DOM it looks up by id (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`, plus the start screen and records ids looked up in the records section); renaming an id there requires updating the lookups at the top of `game.js`.

Key design points:
- **Global mutable state**: `board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, etc. are module-level `let`s, reset by `init()` (which is also the restart handler). `init()` does not run on load: the page shows `#start-screen` and the "Jugar" button calls it, so `current`/`board` are undefined until then.
- **Piece encoding**: `PIECES[i]` are matrices whose non-zero cells hold the piece type index (1–7), which doubles as the index into `COLORS`. The board stores the same indices (0 = empty).
- **Game loop**: `loop(ts)` is a `requestAnimationFrame` loop that accumulates `dropAccum` and applies gravity when it exceeds `dropInterval`, then redraws. Pause and game over stop it via `cancelAnimationFrame(animId)`; unpausing restarts it with a fresh `lastTime`.
- **Piece lifecycle**: `lockPiece()` → `merge()` → `clearLines()` (updates lines/score/level/`dropInterval`) → `spawn()` (promotes `next`, ends the game if the new piece collides).
- **Rotation**: `rotateCW` plus horizontal wall kicks `[0, -1, 1, -2, 2]` in `tryRotate()`.
- **Records**: a separate section of `game.js` keeps the Top 5 (`tetris-records`), best combo (`tetris-best-combo`) and most lines (`tetris-max-lines`) in `localStorage`. `lockPiece()` calls `updateCombo()`; `endGame()` calls `showGameOverRecords()`. The keydown handler ignores events from inputs and before the first game.
- **Scoring**: `LINE_SCORES` × level; soft drop +1 per cell, hard drop +2 per cell. Level = `floor(lines/10)+1`; `dropInterval = max(100, 1000 - (level-1)*90)`.
- **Input**: a single `keydown` listener (arrows, `X` rotate, `Space` hard drop, `P` pause) that calls `updateHUD()` after every key.
