/**
 * Checks everything the Heart Assistant can say. Run: node scripts/check-assistant-content.ts (Node 22.18+ runs it as
 * is). Fails if a destination is not a real page or section, a bubble is longer than 14 words, or the copy uses a word
 * that judges the visitor.
 */
import { existsSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";

// The app's imports have no file extension; Node needs one. (@types/node here is older than registerHooks.)
type Resolve = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => unknown) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks(hooks: { resolve: Resolve }): void };
registerHooks({
  resolve: (specifier, context, next) => next(/^\.\.?\/.*\/?[^./]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});

const src = new URL("../src/", import.meta.url);
const feature = new URL("features/heart-assistant/", src);
const load = (file: string, base = feature) => import(new URL(file, base).href);

const { RULES, DROPPED } = (await load("engine/rules.ts")) as typeof import("../src/features/heart-assistant/engine/rules");
const { newVisit } = (await load("engine/state.ts")) as typeof import("../src/features/heart-assistant/engine/state");
const { suggestionsFor, placeOf } = (await load("content/suggestions.ts")) as typeof import("../src/features/heart-assistant/content/suggestions");
const { hubInputs } = (await load("content/knowledge/hub.ts", src)) as typeof import("../src/content/knowledge/hub");
const { TOPICS } = (await load("content/knowledge/index.ts", src)) as typeof import("../src/content/knowledge");
const manifest = JSON.parse(readFileSync(new URL("../src/content/anatomy/heart-anatomy-v3.json", import.meta.url), "utf8")) as { structures: { id: string }[] };

type Visit = ReturnType<typeof newVisit>;
const MAX_WORDS = 14;
const BANNED = /\b(bored|inactive|idle|stuck|you should)\b/i;
const problems: string[] = [];
const bubbles = new Set<string>();
const checked = new Set<string>();

/** Every page the app serves, from the files that make it, and the sections a link may point to. */
function exists(href: string): boolean {
  const [path, hash] = href.split("#");
  const topic = TOPICS.find((t) => `/knowledge/${t.slug}` === path);
  if (!topic && !existsSync(new URL(`app${path === "/" ? "" : path}/page.tsx`, src))) return false;
  if (!hash) return true;
  if (topic) return JSON.stringify(topic).includes(`"id":"${hash}"`);
  if (path !== "/knowledge") return false;
  const input = /^input-(.+)$/.exec(hash)?.[1];
  return input ? Object.hasOwn(hubInputs, input) : readFileSync(new URL("app/knowledge/page.tsx", src), "utf8").includes(`id="${hash}"`);
}

function checkCopy(where: string, ...texts: (string | undefined)[]) {
  for (const text of texts) if (text && BANNED.test(text)) problems.push(`${where}: "${text}" uses a word the assistant must not say`);
}
function checkLink(where: string, href?: string) {
  if (!href) return;
  checked.add(href);
  if (!exists(href)) problems.push(`${where}: ${href} is not a real page or section`);
}

// Every situation the copy depends on: each page, input, topic and structure of the heart.
const pages = ["home", "assessment", "results", "knowledge-hub", "knowledge-topic", "explorer", "case", "chat", "other"] as const;
const visit = (page: Visit["page"], more: Partial<Visit> = {}): Visit => ({ ...newVisit("", page, 0), ...more });
const visits: Visit[] = [
  ...pages.map((page) => visit(page)),
  ...(Object.keys(hubInputs) as (keyof typeof hubInputs)[]).map((id) => visit("assessment", { field: { id, at: 0, helpable: true } })),
  ...TOPICS.map(({ slug }) => visit("knowledge-topic", { slug })),
  ...manifest.structures.map(({ id }) => visit("explorer", { selection: { id, at: 0 } })),
];

for (const v of visits) {
  checkCopy("panel heading", placeOf(v));
  const cards = suggestionsFor(v);
  if (cards.length === 0 || cards.length > 3) problems.push(`${v.page}: ${cards.length} suggestions, 1 to 3 expected`);
  for (const card of cards) {
    checkCopy(`${v.page} suggestion`, card.title, card.text);
    checkLink(`${v.page} suggestion`, card.href);
  }
  for (const rule of RULES) {
    if (rule.page && rule.page !== v.page) continue;
    const said = rule.say(v);
    if (!said) continue;
    bubbles.add(said.text);
    checkCopy(rule.id, said.text, said.action?.label, said.close);
    checkLink(rule.id, said.action?.href);
    const words = said.text.split(/\s+/).length;
    if (words > MAX_WORDS) problems.push(`${rule.id}: "${said.text}" has ${words} words, at most ${MAX_WORDS} allowed`);
  }
}
if (DROPPED.length) console.log(`Rules left out because a page is missing: ${DROPPED.join(", ")}`);

if (problems.length) {
  console.error([...new Set(problems)].join("\n"));
  process.exit(1);
}
console.log(`${RULES.length} rules, ${bubbles.size} different bubbles and ${checked.size} destinations checked: all fine.`);
if (process.argv.includes("--list")) console.log([...bubbles].join("\n"));
