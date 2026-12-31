/**
 * The fact map (content/facts.json): things, and the links between them. "What are the signs of heart failure?" follows
 * a link forwards, "Which heart problems cause swollen legs?" follows it backwards. It runs in the browser.
 *
 * It answers only when it understands every word of the question. A word it does not know ("in women", "how often")
 * may change what is asked, so then it says nothing and the lessons and the library are tried.
 */
import type { Step } from "./teach";
import { near } from "./teach";

export type Link = "sign" | "test" | "treat" | "cause" | "risk" | "leads" | "where" | "prevent";
type Kind = "condition" | "sign" | "test" | "treatment" | "risk" | "habit" | "part";
interface Thing {
  kind: Kind;
  name: string;
  /** What people call it. A thing without these is only ever part of an answer. */
  also: string[];
  /** What the 3D heart shows: see engine/scene.ts. */
  see?: string;
}
interface Group {
  from: string;
  link: Link;
  page: string;
  /** The things it links to, each with the words of the page that say so. */
  to: Record<string, string>;
  /** Always said with this list. */
  note?: string;
  /** Whoever is nearby must act at once, so it is not left to a doctor to decide. */
  now?: true;
}
export interface FactMap {
  pages: Record<string, string>;
  things: Record<string, Thing>;
  facts: Group[];
}
/** What a question asks the map for. */
export type Asked = { thing: string; links: Link[]; back?: boolean } | { thing: string; link: Link; item: string };
export interface FactAnswer {
  text: string;
  steps: Step[];
  sources: { title: string; url: string }[];
}

/** So that a slip in one of these is understood too. */
const ASKING = "symptom symptoms treat treated treatment treatments prevent prevented cause causes caused diagnose diagnosed complication complications".split(" ");
/** Words that carry no topic. Any other word the map does not know keeps it silent. */
const FILLER = new Set(
  "a an the of in on at to for from by with and or if that this these those there it its is are was be been do does did can could may might will would should shall what what's which who how why when where whats tell me about please explain describe list name give show know say you your we us people person someone somebody anyone patient patients doctor doctors nurse heart hearts body problem problems condition conditions disease diseases illness illnesses issue issues thing things kind kinds type types way ways main common most usual usually typical possible early first different other some any many all happen happens have has having get gets getting go come make makes use used using need needs work out up maya hey hi so then".split(" ")
);
const NOT = /\b(not|no|never|without|don'?t|doesn'?t|isn'?t|aren'?t|can'?t|cannot|won'?t|myth|instead|than|versus|vs|except)\b/;
const OWN = /\b(i|my|we|our)\b/g;

const UNTREATED = /\b(not treated|untreated|ignored)\b/g;
/** The words that ask for each link, the clearest first. */
const CUES: [Link, RegExp][] = [
  ["prevent", /\b(prevent(s|ed|ing|ion)?|avoid(s|ed|ing)?|(lower|reduce|cut|decrease)s? (the |my |your |our )?(risk|chances?|odds)( of)?)\b/g],
  ["treat", /\b(treat(s|ed|ing|ments?)?|cure[sd]?|therap(y|ies)|fix(ed)?|help(s|ed)?|medicines?|medications?|drugs?)\b/g],
  ["sign", /\b(warning )?(signs?|symptoms?)\b|\bfeels? like\b|\bfeel\b/g],
  ["test", /\b(tests?|tested|testing|diagnos(e|es|ed|is|ing)|detect(s|ed|ing)?|find|finds|found|check(s|ed|ing)?|confirm(s|ed)?|scans?|look(s|ing)? for|spot(s|ted)?)\b/g],
  ["leads", /\b(complications?|dangers?( of)?|dangerous|(do|does|did) to|results? in)\b/g],
  ["cause", /\b(caus(e|es|ed|ing)|leads? to|leading to|reasons?|(bring|brings) on|trigger(s|ed)?)\b/g],
  ["risk", /\b(risks?|risk factors?|factors?|(more )?likely|chances?|raises?|increases?|higher)\b/g],
  ["where", /\b(which part|what part|parts?|located|affect(s|ed)?|damage[sd]?|harms?|hurts?|involve[sd]?)\b/g],
];
/** What it is asked for a thing that is not a condition: which conditions it belongs to. */
const BACK: Record<Exclude<Kind, "condition">, { links: Link[]; cues: Link[]; also?: RegExp }> = {
  sign: { links: ["sign"], cues: ["sign", "cause"], also: /\bmean(s|ing)?\b|\bpoints? to\b/g },
  test: { links: ["test"], cues: ["test"], also: /\bused (for|to)\b|\bfor\b|\bshows?\b|\btells?\b|\bmeasures?\b/g },
  treatment: { links: ["treat"], cues: ["treat"], also: /\bused (for|to)\b|\bfor\b|\bneeds?\b/g },
  risk: { links: ["cause", "risk"], cues: ["cause", "risk", "leads", "where"], also: /\bbad for\b/g },
  habit: { links: ["prevent"], cues: ["prevent", "treat"], also: /\bgood for\b|\bprotects?( against| from)?\b/g },
  part: { links: ["where"], cues: ["where"] },
};

const HEAD: Record<Link, string> = { sign: "The signs", test: "The tests", treat: "The treatments", cause: "The causes", risk: "What raises the chance", leads: "What it can lead to", where: "Where it happens", prevent: "What helps prevent it" };
const HEAD_BACK: Record<Exclude<Kind, "condition">, string> = { sign: "A sign of", test: "What it looks for", treatment: "What it is used for", risk: "What it plays a part in", habit: "What it helps prevent", part: "What can affect it" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const listed = (names: string[]) => {
  const comma = names.some((n) => n.includes(",")) ? ";" : ",";
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(`${comma} `)}${comma === ";" ? ";" : ""} and ${names.at(-1)}`;
};
const SAYS: Record<Link, (c: string, list: string) => string> = {
  sign: (c, list) => `Signs of ${c} can be: ${list}.`,
  test: (c, list) => `Doctors can check for ${c} with: ${list}.`,
  treat: (c, list) => `Treatment for ${c} can include: ${list}.`,
  cause: (c, list) => `${cap(c)} can come from: ${list}.`,
  risk: (c, list) => `These raise the chance of ${c}: ${list}.`,
  leads: (c, list) => `${cap(c)} can lead to: ${list}.`,
  where: (c, list) => `${cap(c)} affects ${list}.`,
  prevent: (c, list) => `These can help prevent ${c}: ${list}.`,
};
const SAYS_BACK: Record<string, (c: string, list: string) => string> = {
  sign: (c, list) => `${cap(c)} can be a sign of: ${list}.`,
  test: (c, list) => `${cap(c)} can help doctors check for: ${list}.`,
  treat: (c, list) => `${cap(c)} can be part of the treatment for: ${list}.`,
  cause: (c, list) => `${cap(c)} can play a part in: ${list}.`,
  prevent: (c, list) => `${cap(c)} can help prevent: ${list}.`,
  where: (c, list) => `These can affect ${c}: ${list}.`,
};
const AMONG: Record<Link, (c: string) => string> = {
  sign: (c) => `the signs of ${c}`,
  test: (c) => `the tests for ${c}`,
  treat: (c) => `the treatments for ${c}`,
  cause: (c) => `the causes of ${c}`,
  risk: (c) => `the things that raise the chance of ${c}`,
  leads: (c) => `the problems that ${c} can lead to`,
  where: (c) => `the places that ${c} affects`,
  prevent: (c) => `the things that help prevent ${c}`,
};
const DOCTOR = "Which one fits is for a doctor to decide with the patient.";
const ONE_SIGN = "Many problems share this sign, so it cannot tell which one somebody has. Only a doctor can find that out.";
const NOT_ALL = "This list is from the pages I know. There can be others.";
/** So many are said in one breath. */
const AT_ONCE = 5;

const clean = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' -]+/g, " ").replace(/\s+/g, " ").trim();
const BLANK = " _ ";

export function makeFacts({ pages, things, facts }: FactMap, otherWords: Iterable<string> = []) {
  const names = Object.entries(things)
    .flatMap(([id, t]) => t.also.map((name): [string, string] => [name, id]))
    .sort((a, b) => b[0].length - a[0].length);
  const inNames = new Set(names.flatMap(([name]) => name.split(/[ -]/)));
  const known = new Set([...inNames, ...FILLER, ...ASKING, ...otherWords]);
  const spellings = [...inNames, ...ASKING].filter((w) => w.length > 4);
  const spelled = (w: string) => (w.length < 5 || known.has(w) ? w : (spellings.find((v) => near(w, v)) ?? w));
  const groups = (from: string, link: Link) => facts.filter((g) => g.from === from && g.link === link);
  const backTo = (id: string, links: readonly Link[]) => facts.filter((g) => links.includes(g.link) && id in g.to);

  function read(question: string): Asked | null {
    let q = clean(question).split(" ").map(spelled).join(" ");
    const untreated = q.search(UNTREATED) >= 0;
    q = q.replace(UNTREATED, BLANK);
    if (NOT.test(q)) return null;

    const found: string[] = [];
    for (const [name, id] of names) {
      const at = new RegExp(`(?<![a-z0-9#-])${name}(?![a-z0-9-])`, "g");
      if (!at.test(q)) continue;
      if (!found.includes(id)) found.push(id);
      q = q.replace(at, ` #${found.indexOf(id)}# `);
    }
    q = q.replace(/\s+/g, " ").trim();
    if (!found.length || found.length > 2) return null;

    const cues = CUES.filter(([, cue]) => q.search(cue) >= 0).map(([link]) => link);
    let rest = CUES.reduce((text, [, cue]) => text.replace(cue, BLANK), q);
    const thing = found[0];
    const { kind } = things[thing];
    const back = kind !== "condition" && found.length === 1 ? BACK[kind] : null;
    if (back?.also) rest = rest.replace(back.also, BLANK);
    // Asked about oneself, only what is good for everyone is answered.
    if (cues[0] === "prevent") rest = rest.replace(OWN, BLANK);
    if (rest.split(/[ -]+/).some((w) => w && !/^#\d#$/.test(w) && w !== "_" && !FILLER.has(w))) return null;

    if (found.length === 2) return pair(q, found, cues);
    if (back) return back.cues.includes(cues[0]) || (!cues.length && back.also && q.search(back.also) >= 0) ? { thing, links: back.links, back: true } : null;

    if (untreated) return { thing, links: ["leads"] };
    const links = cues.map((link): Link => {
      if (link !== "cause" && link !== "risk") return link;
      const subject = /\b(can|could|does|do|did|may|might|will|would) (a |an |the )?#0#/.test(q) && !/\b(by|from)$/.test(q);
      return subject && (link === "cause" || /\brisks? (of|for)$/.test(q)) ? "leads" : link;
    });
    if (/\bhow (do|does|can|could) (you|people|someone|somebody|a person) (get|catch|develop) /.test(q) || /\bwhy (do|does) (people|someone|somebody)? ?(get |have |#0# (happen|start))/.test(q)) links.push("cause");
    if (!links.length && /^where\b/.test(q)) links.push("where");
    // "Affects" asks where only when nothing else is asked.
    const asked = /\band\b/.test(q) ? links.slice(0, 2) : links.slice(0, 1);
    const held = asked.map((link) => (groups(thing, link).length ? link : link === "cause" && groups(thing, "risk").length ? "risk" : link === "risk" && groups(thing, "cause").length ? "cause" : null));
    if (!held.length) return null;
    if (held.includes(null)) return asked.length === 1 && asked[0] === "leads" && backTo(thing, ["cause", "risk"]).length ? { thing, links: ["leads"] } : null;
    return { thing, links: held as Link[] };
  }

  /** "Can smoking cause a stroke?" is answered only when the map has that link. It never says no. */
  function pair(q: string, found: string[], cues: Link[]): Asked | null {
    if (!/^(is|are|can|could|does|do|may|might|will)\b/.test(q) || /\b(and|or)\b/.test(q)) return null;
    const [first, second] = q.indexOf("#0#") < q.indexOf("#1#") ? found : [found[1], found[0]];
    const has = (thing: string, link: Link, item: string) => (groups(thing, link).some((g) => item in g.to) ? { thing, link, item } : null);
    const either = (link: Link) => has(first, link, second) ?? has(second, link, first);
    const cue = cues[0];
    if (cue === "sign" || cue === "test" || cue === "treat" || cue === "prevent") return either(cue);
    if (cue !== "cause" && cue !== "risk" && cue !== "leads") return null;
    const [cause, effect] = /\b(caused|triggered) by\b/.test(q) ? [second, first] : [first, second];
    return has(cause, "leads", effect) ?? has(effect, "cause", cause) ?? has(effect, "risk", cause) ?? has(cause, "sign", effect);
  }

  function answer(asked: Asked): FactAnswer {
    const used = new Set<string>();
    const name = things[asked.thing].name;
    const see = things[asked.thing].see ?? "";
    const steps: Step[] = [];
    const add = (head: string, ids: string[], say: (list: string) => string, look: (id: string) => string, after = "") => {
      for (let i = 0; i < ids.length; i += AT_ONCE) {
        const some = ids.slice(i, i + AT_ONCE);
        const text = i ? `And also: ${listed(some.map((id) => things[id].name))}.` : say(listed(some.map((id) => things[id].name)));
        steps.push({ head: i ? `${head}, part ${i / AT_ONCE + 1}` : head, text: i + AT_ONCE >= ids.length && after ? `${text} ${after}` : text, see: look(some[0]) });
      }
    };
    const forward = (link: Link) => {
      const of = groups(asked.thing, link);
      of.forEach((g) => used.add(g.page));
      const all = [...new Set(of.flatMap((g) => Object.keys(g.to)))];
      const ids = all.filter((id) => id !== "unknown");
      const after = [all.includes("unknown") && "Often nobody knows the cause.", ...of.map((g) => g.note), link === "treat" && !of.some((g) => g.now) && DOCTOR].filter(Boolean).join(" ");
      add(HEAD[link], ids, (list) => SAYS[link](name, list), (id) => (link === "where" ? things[id].see : "") || see, after);
      return ids;
    };
    const backward = (links: Link[], head: string, skip: string[] = []) => {
      const of = backTo(asked.thing, links).filter((g) => !skip.includes(g.from));
      of.forEach((g) => used.add(g.page));
      add(head, [...new Set(of.map((g) => g.from))], (list) => SAYS_BACK[links[0]](name, list), (id) => things[id].see ?? "", links[0] === "treat" ? [...new Set(of.flatMap((g) => (g.note ? [`${cap(things[g.from].name)}: ${g.note}`] : [])))].join(" ") : "");
    };

    if ("item" in asked) {
      steps.push({ head: "Yes, it is on the list", text: `${cap(things[asked.item].name)}: this is among ${AMONG[asked.link](name)}.`, see });
      forward(asked.link);
    } else if (asked.back) {
      backward(asked.links, HEAD_BACK[things[asked.thing].kind as Exclude<Kind, "condition">]);
      steps.push({ head: "Good to know", text: asked.links[0] === "sign" ? ONE_SIGN : NOT_ALL, see: steps.at(-1)!.see });
    } else {
      for (const link of asked.links) {
        const ids = forward(link);
        if (link === "leads") backward(["cause", "risk"], ids.length ? "It can also play a part" : "What it plays a part in", ids);
        if (link === "cause" && !asked.links.includes("risk") && groups(asked.thing, "risk").length) forward("risk");
      }
      if (!asked.links.includes("where") && groups(asked.thing, "where").length) forward("where");
    }
    return { text: steps.map((s) => s.text).join(" "), steps, sources: [...used].map((url) => ({ title: pages[url], url })) };
  }

  return { read, answer };
}
