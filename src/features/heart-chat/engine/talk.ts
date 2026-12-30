/** Everyday talk (content/talk.json): greetings, her builder, feelings, jokes. A line is chosen only when the whole message means it, so a question about the heart never ends up here. */
import TALK from "../../../content/talk.json";

interface Topic {
  id: string;
  ask: string[];
  like?: string;
  /** No jokes: the person is having a hard time. */
  kind?: boolean;
  say: string[];
}
const TOPICS: readonly Topic[] = TALK.talk;
export const TALK_LINES: readonly string[] = TOPICS.flatMap((t) => t.say);

const SHORT: [RegExp, string][] = [
  [/\bu\b/g, "you"], [/\bur\b/g, "your"], [/\br\b/g, "are"], [/\bcolor\b/g, "colour"], [/\bfavorite\b/g, "favourite"],
  [/\bi am\b/g, "im"], [/\byou are\b/g, "youre"], [/\b(what|who|where|how|that|it) is\b/g, "$1s"], [/\b(do|can|did) not\b/g, "$1nt"], [/\bcannot\b/g, "cant"],
];
const plain = (text: string) => {
  let q = text.toLowerCase().replace(/['’‘]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  q = q.replace(/\b(built|made|created|designed|named|called|is|are|about) maya$/, "$1 you").replace(/(?!^)\bmaya\b|^maya\b(?=.)/g, " ").replace(/\s+/g, " ").trim();
  for (const [long, short] of SHORT) q = q.replace(long, short);
  return q;
};
const BEFORE = /^(hi|hey|hello|so|well|ok|okay|please|and|but|um|oh|ah|lol|haha|yo|now|then|btw|by the way|actually|honestly|just|can you|could you|will you|tell me)\s+(?=\S)/;
const AFTER = /(?<=\S)\s+(today|now|right now|then|please|though|lol|haha|bro|dude|sir|buddy|man|again|really|actually|btw|by the way|very much|so much|there|at the moment)$/;
const byPhrase = new Map(TOPICS.flatMap((t) => t.ask.map((a) => [plain(a), t] as const)));
const patterns = TOPICS.filter((t) => t.like).map((t) => [new RegExp(t.like!), t] as const);

/** One topic by its name. */
export const topicNamed = (id: string) => TOPICS.find((t) => t.id === id)!;
export function topicOf(message: string): Topic | null {
  // Little words around it are taken off one at a time, from either end: "so, how are you today?"
  const tries = [plain(message)];
  for (let i = 0; i < tries.length && i < 40; i++) {
    const q = tries[i];
    const found = byPhrase.get(q) ?? patterns.find(([p]) => p.test(q))?.[1];
    if (found) return found;
    for (const shorter of [q.replace(BEFORE, ""), q.replace(AFTER, "")]) if (!tries.includes(shorter)) tries.push(shorter);
  }
  return null;
}

/** The topic a written line belongs to. */
export const topicSaid = (line: string) => TOPICS.find((t) => t.say.includes(line))?.id;

const turn = new Map<string, number>();
/** One of the topic's lines: never the same one twice in a row. */
export function lineOf(id: string) {
  const { say } = topicNamed(id);
  const at = ((turn.get(id) ?? Math.floor(Math.random() * say.length)) + 1) % say.length;
  turn.set(id, at);
  return say[at];
}

/** Someone who may hurt themselves gets people to call, and nothing else. */
export const CRISIS = /\b(suicid\w*|kill(ing)? my ?self|end(ing)? (my life|it all)|hurt(ing)? my ?self|harm(ing)? my ?self|cut(ting)? my ?self|self.?harm|(want|wanna|going|ready) to die|wish i (was|were) dead|better off dead|(don'?t|do not|dont) want to (live|be alive|be here any ?more|wake up)|no reason to live)\b/i;
/** Worried about their own health, but not asking for a judgement: "I'm scared of my surgery". */
export const WORRIED = (message: string) => /\b(scared|afraid|nervous|worried|anxious|terrified|frightened)\b/i.test(message) && !/\?|^\W*(is|are|am|do|does|can|should|what|why|how|will|would|could)\b/i.test(message);
