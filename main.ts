// NEON VOID — make.fun arcade entrypoint.
//
// NEON VOID is an endless neon space shooter: pilot a lone ship through
// endless waves of 5 enemy types, grab 7 kinds of power-ups, chain kills
// into a combo multiplier up to x8, and face a boss every 5 waves. Three
// difficulties (easy / normal / hard), bombs, synthesized soundtrack and
// sound effects, and a local high-score table — all code-drawn art and
// synthesized audio, playable fully offline from game/index.html.
//
// What this file does, in order:
//   1. Preflight: validate the entry next to this file before anything is
//      copied, collecting EVERY problem found (not just the first) so a
//      broken submission fails loudly with the full list.
//   2. Stage: copy game/ and screenshots/ into the output directory
//      (MAKEFUN_OUTPUT_DIR when set, otherwise /output). The output
//      directory is never deleted — files are only added or overwritten.
//   3. Dossier: build the makefun/dossier/v1 dossier from the staged
//      files with the bounty's caps and write it as dossier.json.
//   4. Report: print where the dossier landed and exit 0.
//
// Node 22, standard library only. Run it from this directory with:
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

// ------------------------------------------------------------------ caps

// The bounty's caps (gate.json): how much source text the dossier may
// hold, how many screenshots and how large each may be, and the bounds
// on the game tree itself. Passing them through unchanged means this
// program refuses exactly where the scorer would refuse.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

// The most bytes game/index.html may hold (the library's own cap).
const INDEX_HTML_MAX_BYTES = 1024 * 1024;

// The four renders this entry ships: gameplay, the boss fight, the menu
// and the game-over screen, in that order. The first file, 1-play.jpg,
// is the cover image.
const EXPECTED_SHOTS = ['1-play.jpg', '2-boss.jpg', '3-menu.jpg', '4-end.jpg'] as const;
const SHOT_MAX_BYTES = DOSSIER_CAPS.screenshots.max_bytes;

// ------------------------------------------------------------------ paths

// The entry lives next to this file; the output goes to
// MAKEFUN_OUTPUT_DIR when the runner sets it, /output otherwise. A
// relative output path is resolved against the working directory, so
// `MAKEFUN_OUTPUT_DIR=out node main.ts` stages into ./out.
const ENTRY_DIR = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// ------------------------------------------------------------------ image sniffing

// The first bytes of a PNG file, and the first three bytes of a JPEG.
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

// 'png', 'jpeg', or null when the first bytes match neither format.
// The extension is never trusted on its own — the bytes decide.
function imageKind(bytes: Buffer): 'png' | 'jpeg' | null {
  if (PNG_MAGIC.every((b, i) => bytes[i] === b)) return 'png';
  if (JPEG_MAGIC.every((b, i) => bytes[i] === b)) return 'jpeg';
  return null;
}

// ------------------------------------------------------------------ preflight

// Check the entry before staging anything. Every failure is appended to
// `problems` and all of them are reported together, so one run shows the
// whole repair list instead of one defect at a time.
function preflight(entryDir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(entryDir, 'game');
  const shotsDir = join(entryDir, 'screenshots');

  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    problems.push('game/: missing — the entry needs a game/ directory next to main.ts');
  } else {
    const indexHtml = join(gameDir, 'index.html');
    if (!existsSync(indexHtml) || !statSync(indexHtml).isFile()) {
      problems.push('game/index.html: missing — the playable page must sit at the root of game/');
    } else if (statSync(indexHtml).size > INDEX_HTML_MAX_BYTES) {
      problems.push(`game/index.html: ${statSync(indexHtml).size} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may hold`);
    }
    const gameFiles = readdirSync(gameDir, { recursive: true }) as string[];
    if (gameFiles.length === 0) {
      problems.push('game/: empty — a game directory with no files cannot be played');
    }
  }

  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    problems.push('screenshots/: missing — the entry needs a screenshots/ directory next to main.ts');
  } else {
    for (const name of EXPECTED_SHOTS) {
      const path = join(shotsDir, name);
      if (!existsSync(path) || !statSync(path).isFile()) {
        problems.push(`screenshots/${name}: missing — all four renders are required`);
        continue;
      }
      const bytes = readFileSync(path);
      if (bytes.length > SHOT_MAX_BYTES) {
        problems.push(`screenshots/${name}: ${bytes.length} bytes, over the ${SHOT_MAX_BYTES} allowed`);
      }
      if (imageKind(bytes) === null) {
        problems.push(`screenshots/${name}: not a JPEG or PNG — the first bytes match neither format`);
      }
    }
    const extra = readdirSync(shotsDir).filter((n) => !EXPECTED_SHOTS.includes(n as (typeof EXPECTED_SHOTS)[number]));
    for (const name of extra) {
      problems.push(`screenshots/${name}: unexpected file — only the four renders belong here`);
    }
  }

  return problems;
}

// ------------------------------------------------------------------ staging

// Copy game/ and screenshots/ into the output directory. mkdirSync with
// recursive:true only creates what is missing; nothing already in the
// output directory is removed.
function stage(entryDir: string, outputDir: string): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });
  cpSync(join(entryDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// ------------------------------------------------------------------ main

function main(): number {
  const problems = preflight(ENTRY_DIR);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`preflight: ${problem}`);
    console.error(`preflight: ${problems.length} problem(s) found, nothing was staged`);
    return 1;
  }

  stage(ENTRY_DIR, OUTPUT_DIR);

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(OUTPUT_DIR, DOSSIER_CAPS);
  } catch (error) {
    if (error instanceof DossierError) {
      // buildDossier refuses with one reason at a time; print everything
      // it tells us — the message and, when it names one, the cap that
      // refused — instead of swallowing all but the first line.
      console.error(`dossier rejected: ${error.message}`);
      if (error.limit !== null) console.error(`dossier rejected: cap at fault: ${error.limit}`);
    } else {
      console.error(`dossier failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return 1;
  }

  const dossierPath = join(OUTPUT_DIR, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  console.log(`NEON VOID dossier written: ${dossierPath} (${dossier.length} bytes)`);
  return 0;
}

process.exit(main());
