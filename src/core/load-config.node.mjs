// Node-only helper (checker + tests). The browser imports the same JSON files through Vite instead.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { makeCfg } from "./config.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (dir, f) => JSON.parse(readFileSync(join(dir, f), "utf8"));

/** configDir defaults to <repo>/config (two levels up from src/core). */
export function loadConfig(configDir = join(here, "..", "..", "config")) {
  return makeCfg({
    steps: read(configDir, "steps.json"),
    places: read(configDir, "places.json"),
    sources: read(configDir, "sources.json"),
    words: read(configDir, "words.json"),
    checker: read(configDir, "checker.json"),
    cards: existsSync(join(configDir, "cards.json")) ? read(configDir, "cards.json") : null,
  });
}
