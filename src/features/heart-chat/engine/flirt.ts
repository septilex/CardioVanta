/**
 * Flirting with Maya (the lines are in content/talk.json). She enjoys it, is impressed, and always says no: her crush is
 * her builder. Whoever says they are Prajit gets the shy lines instead. It is a joke, not a login: it unlocks nothing.
 */
/** With him she stops saying no: the topic someone else would get, and his. */
const HIS: Record<string, string> = {
  askout: "pask", marryme: "pask", persist: "pask", ilovemaya: "plove", missyou: "plove", leaveprajit: "plove", loveprajit: "plove",
  kissme: "pflirt", flirtwithme: "pflirt", pickupline: "pflirt", yougorgeous: "pflirt", heartbroken: "pflirt", number: "pflirt",
  askme: "pasks", single: "pcrush", crush: "pcrush", whyprajit: "pcrush", askedyet: "pcrush",
};
/** Topics of the pink page. "spicy" is not one: that gets a plain no. */
export const FLIRTS = new Set([...Object.keys(HIS), ...Object.values(HIS), "isprajit", "friendmaya", "psaidyes", "psaidno"]);

const SAYS_SO = /\b(it'?s|this is|i'?m|i am|my name is)( me| your builder| your creator)?\W+prajit\b(?!['’])/i;
const NAMED = /^\W*((hi|hey|hello)\W+)?((it'?s|this is|i'?m|i am|my name is)( me| your builder| your creator)?\W+)?prajit( here)?\b(?!['’])[\s,.!:;-]*(and )?/i;
/** "I'm Prajit, will you go out with me?": who says it, and what is left to answer. */
export function fromPrajit(message: string): { his: boolean; rest: string } {
  const his = SAYS_SO.test(message) || /^\W*prajit here\b/i.test(message);
  return { his, rest: his ? message.replace(NAMED, "").trim() : message };
}
export const forHim = (id: string, his: boolean) => (his ? (HIS[id] ?? id) : id);

/** Right after a flirt these mean "please", or "why not me?". Anywhere else they mean something different. */
const PLEASE = /^(oh )?(please|come on|are you sure|really|im serious|i am serious|think about it|last chance|one chance|reconsider|but i (love|like) you|dont be like that)( please| maya)?$/;
const WHY = /^(but )?(why|why not|how come)( maya)?$/;
const WHO = /^(who|who is it|whos that|who is that|for who|for whom|waiting for who|and who)( maya)?$/;
const WHEN = /^(but |and )?(when|when then|so when|waiting for what|what moment|which moment)( maya)?$/;
const YES = /^(yes|yeah|yep|yup|sure|ok|okay|of course|absolutely|definitely|yes please|i will|i would love to|id love to|yes i will|yes of course)( maya)?$/;
const NO = /^(no|nope|nah|no thanks|no thank you|sorry no|not now|not today|maybe later|i cant|i am busy|im busy)( maya)?$/;
/** `last`: the topic of her last line. After she has asked him out, "yes" and "no" are his answer. */
export function stillTrying(message: string, last?: string): string | null {
  const q = message.toLowerCase().replace(/['’]/g, "").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
  if (last === "pasks" && YES.test(q)) return "psaidyes";
  if (last === "pasks" && NO.test(q)) return "psaidno";
  if (WHO.test(q)) return "crush";
  if (WHEN.test(q)) return "askedyet";
  return PLEASE.test(q) ? "persist" : WHY.test(q) ? "whyprajit" : null;
}
