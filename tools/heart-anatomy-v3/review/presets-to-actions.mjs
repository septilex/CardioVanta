// node presets-to-actions.mjs <outDir> <prefix> [names,comma,separated] > actions.json
// Turns presets.json into an action list for capture.mjs (url, cut click, camera, inspect, screenshot).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const { url, presets } = JSON.parse(readFileSync(path.join(here, "presets.json"), "utf8"));
const [outDir, prefix, only] = process.argv.slice(2);
const want = only ? new Set(only.split(",")) : null;
const actions = [];
for (const p of presets) {
  if (want && !want.has(p.name)) continue;
  actions.push({ url });
  if (p.cut) actions.push({ click: `[data-testid='hx-cut-${p.cut}']`, after: 2800 });
  if (p.cam) actions.push({ cam: p.cam });
  if (p.inspect) {
    actions.push({ click: `[data-structure-id='${p.inspect}']`, after: 800 });
    actions.push({ click: "button.hx-action:not(.hx-action--back)", after: 2800 });
  }
  actions.push({ shot: `${outDir}/${prefix}-${p.name}.png`, full: !!p.inspect });
}
process.stdout.write(JSON.stringify(actions, null, 1));
