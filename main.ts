// BotArena entry program (Node 22, standard library only).
// Copies the static app under game/ and the screenshots/ beside this file
// into /output (MAKEFUN_OUTPUT_DIR stands in outside the grader) and writes
// dossier.json with the vendored make.fun library, unchanged, so the gate
// rebuilds the identical bytes. Runs twice, writes the same bytes twice.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  console.log("BotArena dossier written to", join(out, "dossier.json"));
} catch (err) {
  if (err instanceof DossierError) {
    console.error("dossier refused:", err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
