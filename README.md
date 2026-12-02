[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/albar-maker/arcade-neon-void/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/albar-maker/arcade-neon-void/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

# NEON VOID — Make the best arcade game ($100 bounty)

An original endless neon space shooter. Plays fully offline in a desktop
browser — open `game/index.html`, no server, no network, no installs.

Entry for the make.fun bounty: https://make.fun/bounty/best-arcade-game-20261201-2000

## Play

- **Move:** WASD / Arrow keys, mouse (ship follows cursor), or touch-drag
- **Fire:** automatic
- **Bomb:** Space or B (clears the screen, big damage to the boss)
- **Pause:** P or Esc · **Mute:** M · **Restart:** R
- **Difficulty:** EASY / NORMAL / HARD on the menu (or keys 1 / 2 / 3)

## What's inside

- 5 enemy types: Drone, Weaver, Tank, Kamikaze, and a Capital Ship boss
  every 5 waves (radial bursts, aimed spreads, escort drones, health bar)
- 7 power-ups: Shield, Spread Shot, Piercing Laser, Rapid Fire, Bomb,
  Magnet, Extra Life
- Combo multiplier up to x8, wave-clear bonuses, endless waves
- Particle explosions, screen shake, parallax starfield, nebulae
- Full HUD: score, high score, lives, shield, wave, bombs, combo, boss HP
- Synthesized synthwave music + 10 SFX (WebAudio only, no audio files)
- Menu / pause / game-over screens, top-5 local leaderboard, high score

## Files

- `game/index.html` — shell + overlays
- `game/style.css` — all styling (system fonts only)
- `game/audio.js` — synthesized music + SFX
- `game/game.js` — full game logic + self-test (`?autotest=1`) and
  staged screenshot modes (`?shot=menu|play|boss|gameover`)
- `screenshots/` — 4 real renders (menu, wave-3 combat, boss fight, game over)

## Tests (2026-12-02, headless Chromium)

- `?autotest=1`: **PASS twice, identical deterministic results** — 60 s
  scripted playthrough (score 4,500, 25 kills, wave 3), game over
  reachable, restart / bomb / power-up / pause all verified.
- All 4 screenshots visually checked. Plain load shows the menu, no errors.
- Zero external requests: no CDN, fonts, images, or audio files.

## Status

Entry complete and ready to submit. Bounty closes Thu 3 Dec 2026 03:00 WIB; blind rounds
2 Dec 09:00 / 15:00 / 21:00 WIB, final 3 Dec 03:00 WIB.
