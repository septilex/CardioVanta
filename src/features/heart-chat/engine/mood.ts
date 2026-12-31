/**
 * The mood of the talk, guessed from the visitor's words only. The page's colour, her face and the speed of her voice
 * follow it (ChatPage.tsx). It is a guess about words, never a statement about the person, and nothing keeps it.
 */

export type Feel = "friendly" | "calm" | "better" | "fun";

const I = /\b(i|i'?m|i'?ve|me|my|we|our)\b/i;
const HARD = /\b(sad|upset|cry\w*|alone|lonely|scared|afraid|frightened|terrified|worried|worrying|nervous|anxious|anxiety|stress(ed|ful|ing)|under stress|panic\w*|overwhelmed|hopeless|depress\w*|ashamed|embarrass\w*|guilty|exhausted|heartbroken|worthless|a failure|failed|broke up|left me|died|passed away|funeral|lost my|fired|shouted at me|not talking to me|stopped talking to me|not good enough|hate (my ?self|my life)|miss my|can'?t (cope|sleep)|give up|giving up|hurts? me)\b/i;
const NOT_HARD = /\b(not|no longer|never|don'?t feel|isn'?t|less|stopped being) (so |very |that |really |too )?(sad|upset|alone|lonely|scared|afraid|worried|nervous|anxious|stressed|hopeless|embarrassed)\b/i;
const GOOD = /\b(happy|glad|proud|excited|relieved|grateful|better now|feel(ing)? (much )?(better|great|good|calm\w*)|i (passed|won|did it|made it|finished|fixed)|we won|good news|got (a |the |my )?(new )?(job|marks?|grades?)|went (really )?well|best day)\b/i;
const NOT_GOOD = /\b(not|never|isn'?t|don'?t feel|didn'?t|no longer) (so |very |that |really |too )?(happy|glad|proud|excited|good|great|well|better|go well)\b/i;
const LAUGH = /\b(ha(ha)+|he(he)+|lol|lmao|rofl|joke|funny|hilarious)\b|[\u{1F602}\u{1F923}\u{1F606}]/iu;
const FUN = new Set(["joke", "youfunny", "mockprajit", "issmart", "loveprajit", "sing", "food", "human", "fond", "notadate", "hug", "pickupline", "number", "single", "friendmaya", "isprajit"]);
/** After so many messages that say nothing about it, a hard moment is taken to be over. */
const STAYS = 3;

/** What the visitor's own words show, or null. */
export function heardIn(message: string): Feel | null {
  if (NOT_GOOD.test(message)) return "calm";
  if (NOT_HARD.test(message)) return "better";
  if (I.test(message) && HARD.test(message)) return "calm";
  if (I.test(message) && GOOD.test(message)) return "better";
  return LAUGH.test(message) ? "fun" : null;
}

/** "I'm scared, what is a heart attack?" asks what a heart attack is. */
export const askedInWorry = (message: string) =>
  message.replace(/^\W*(i'?m|i am|i feel|i'm feeling)\s+(so |very |really |a bit |a little )*(scared|afraid|worried|nervous|anxious|stressed|sad|upset|frightened|terrified)\b[\s,.;:!]*(and |but |so )?(?=(what|how|why|when|where|which|who|does|do|is|are|can|tell me|explain|show)\b)/i, "");

export interface Mood {
  feel: Feel;
  /** How many messages it has lasted without a new sign of it. */
  held: number;
}
/** The mood after a message. topic: the everyday topic it was (content/talk.json), kind when that one takes no jokes. */
export function moodAfter(message: string, topic: { id: string; kind?: boolean } | null, before?: Mood): Mood {
  const at = (feel: Feel, held = 0) => ({ feel, held });
  const hard = before?.feel === "calm";
  if (topic?.id === "better" || (hard && topic?.id === "imfine")) return at("better");
  if (topic?.id.startsWith("kind")) return at("calm", before?.held ?? 0);
  if (topic?.kind) return at("calm");
  if (topic && FUN.has(topic.id)) return at("fun");
  const heard = heardIn(message);
  if (heard) return at(heard);
  if (hard && before.held < STAYS) return at("calm", before.held + 1);
  return at(topic?.id === "imfine" ? "better" : "friendly");
}

/** In a hard moment these short replies are answered gently, without a joke. */
const GENTLY: Record<string, string> = { yes: "kindyes", no: "kindno", thanks: "kindthanks", bye: "kindbye", imfine: "better", fond: "kindhug", hug: "kindhug", compliment: "kindthanks" };
export const gently = (id: string, before?: Mood) => (before?.feel === "calm" ? (GENTLY[id] ?? id) : id);
