/**
 * Whether a message may be about an emergency, by fixed rules that run in the browser before anything else is tried.
 *
 *   "now"    somebody reports it: the only answer is to call for help.
 *   "named"  it names one ("chest pain"), or tells of one that is past or denied: it is answered, with the line about calling for help beside it.
 *            When there is no answer, it is treated as "now".
 *   "asked"  a question about one ("what happens in a stroke?"): it is answered, with the same line beside it.
 *   "unwell" somebody reports a symptom these rules do not know. When there is no answer, she sends them to a doctor, with the same line.
 *   null     nothing urgent in it.
 *
 * In doubt it says "now": a needless "call for help" costs a moment, a missed one can cost a life. The rules know English only, and they are not
 * clinically validated: tried once on 125 phrases they had never seen, they caught 100. That is why the line under the question box is always there. Checked by __tests__/emergency.test.tsx.
 */
import { near } from "./teach";

export type Urgency = "now" | "named" | "asked" | "unwell" | null;

/** Words worth reading through a slip of the finger. */
const VITAL = "breath breathe breathing chest heart attack stroke seizure collapsed collapse unconscious conscious fainted fainting unresponsive bleeding emergency ambulance overdose overdosed swallowed choking paracetamol tablets drooping slurred pressure crushing suddenly responding stopped".split(" ");
/** Real words that are one letter away from those. */
const REAL = new Set("breaths breathes breathed breadth breather chess cheat cheats chests crest hears heard hearty hearts attach attacks attached stoked strokes stroked strike stroll stroker seizures collapses choosing cooking joking faintly painting bleedings breeding blending dropping stooped stopper stepped topped shopped tablet overdoses swallows sleeping conscience".split(" "));
const SHORT: Record<string, string> = { hart: "heart", hrt: "heart", chst: "chest", ches: "chest", cnt: "cant", cannt: "cant", dnt: "dont", wnt: "wont", isn: "isnt", rn: "now", pls: "please", plz: "please", mum: "mom", mommy: "mom", mummy: "mom", mama: "mom", daddy: "dad", papa: "dad", stoke: "stroke", breath: "breathe" };

/** Lower case, no apostrophes, one way of writing "not", and the vital words spelled right. */
function plain(text: string) {
  return text
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((w) => SHORT[w] ?? (w.length < 5 || REAL.has(w) || VITAL.includes(w) ? w : (VITAL.find((v) => near(w, v)) ?? w)))
    .map((w) => (w === "breath" || w === "inhale" || w === "exhale" ? "breathe" : w))
    .join(" ")
    .replace(/\b(can|could|will|would|do|does|did|is|are|was|has|have) not\b/g, (_, w: string) => ({ can: "cant", will: "wont" })[w] ?? `${w}nt`)
    .replace(/\bcannot\b/g, "cant")
    .replace(/\bi (am|have)\b/g, (_, w: string) => (w === "am" ? "im" : "i have"))
    .replace(/\b(he|she|it|that) is\b/g, "$1s");
}

const FAMILY = "mom|mother|dad|father|parent|grandma|grandpa|grandmother|grandfather|granny|son|daughter|baby|newborn|infant|toddler|child|kid|brother|sister|husband|wife|partner|friend|uncle|aunt|cousin|neighbou?r|colleague|boss|roommate";
const PATIENT = `(?:hes?|shes?|they|theyre|someone|somebody|${FAMILY}|man|woman|person|guy|lady|boy|girl|patient)`;
const NOT = "(?:cant|couldnt|wont|doesnt|isnt|arent|not|never|unable to|stopped|barely|hardly|no longer)";
const BAD = "(?:pain|pains|painful|paining|hurts?|hurting|aches?|aching|tight|tightness|tightening|crushing|crushed|squeez\\w+|pressure|pressing|heavy|heaviness|burning|burns|stabbing|sharp|killing|explod\\w+|discomfort|numb|weight|elephant|weird|strange|funny|uncomfortable)";
const DRUG = "(?:pills?|tablets?|capsules?|paracetamol|acetaminophen|tylenol|ibuprofen|aspirin|painkillers?|insulin|medicines?|medications?|meds|drugs?|sleeping)";

/** What somebody describes: a state, not the name of an illness. */
const STATE = [
  // Breathing
  `${NOT} (\\w+ )?(breathe|breathing|breathes)|breathing (has |just )*(stopped|stopping)|breathing (is |has |gets |got |feels )?(\\w+ ){0,2}(difficult|hard|shallow)`, "(trouble|difficulty|problems?|hard|harder|difficult|struggl\\w+)( \\w+){0,2} (breathe|breathing)", `${NOT} (\\w+ )?catch (my|his|her|their) breathe`, "(cant|not|barely|hardly) (\\w+ ){0,2}(enough )?(air|oxygen)|short of breathe|out of breathe and|breathless|suffocat\\w+|gasping|choking",
  "turn(s|ed|ing) (\\w+ )?(blue|grey|gray|purple)|(lips|face|skin|fingers|nails) (\\w+ ){0,2}(blue|grey|gray|purple)|limp and blue", "throat (\\w+ ){0,3}(clos\\w+|swell\\w*|swollen|tight\\w*)", "(tongue|lips|face) (\\w+ ){0,2}(swell\\w*|swollen)",
  // Chest and heart
  `chest\\b.{0,40}\\b${BAD}`, `${BAD}\\b.{0,40}\\bchest`, "(clutch\\w*|grabb\\w*|hold\\w*) (my|his|her|their) chest", `${BAD} (near|around|in|by) (my|his|her) heart`, `(my|his|her) heart\\b.{0,30}\\b(pain|hurts|hurting|aches|aching|squeezing|crushing)`, "(pain|pressure|squeez\\w+) (in |on |around )?(my|his|her) heart", `left arm\\b.{0,30}\\b(${BAD}|weak|tingl\\w+)`, "(pain|numb\\w*|tingl\\w+)\\b.{0,25}\\bleft arm",
  "heart (\\w+ ){0,3}(racing|pounding|flutter\\w*)\\b.*\\b(faint|dizzy|sweat\\w*|breathe|breathing|weak|pass out)", "(faint|dizzy|sweat\\w*|weak)\\b.*\\bheart (\\w+ ){0,3}(racing|pounding|flutter\\w*)",
  "(?<!the )heart (has |just |suddenly )*(stopped|stopping|isnt beating|not beating)", "no (pulse|heartbeat|heart beat)", "(cant|dont|couldnt) (feel|find|hear|get) (a|any|his|her|their|the) (pulse|heartbeat)",
  // Consciousness
  "collapse[ds]?|collapsing|unconscious|unresponsive|(isnt|not|hardly|barely) (fully )?conscious|foaming|(shaking|twitching) and (\\w+ )?(doesnt|wont|isnt|cant)|(pass|passed|passd|passing|passes|black|blacked|blacking|knocked) out|fainted|fainting|faints|(feel|feeling|about to|going to|might|gonna) (\\w+ )?faint|(lost|losing|lose|loses) consciousness",
  "(?<!\\bi )(wont|cant|doesnt|isnt|not) (?!i )(\\w+ )?(wake|waking)", "(cant|couldnt|unable to|trying to) (wake|rouse) (?!up)\\w+", "(isnt|not|wont|cant) (\\w+ )?(awake|open\\w* (his|her|their) eyes)", `${PATIENT}\\b.*\\b(isnt|not|doesnt|wont|stopped) (\\w+ )?(respond\\w*|react\\w*|moving|move)`, `${PATIENT}\\b.{0,20}\\b(limp|lifeless|floppy)`,
  `think (hes|shes|theyre|my \\w+ is|my \\w+ might be) (\\w+ )?dead|(he|she) (looks|might be|seems) dead`,
  // Stroke
  "(face|mouth|smile)\\b.{0,20}\\b(droop\\w*|dropping|dropped|sagg\\w+|crooked|lopsided|twisted|numb)|(droop\\w*|numb) (face|mouth)", "slurr?(ed|ing|s)|cant smile", "words (\\w+ ){0,4}(wrong|jumbled|garbled|mixed up)",
  "(one|left|right) (whole )?side\\b(?! of (the |my |his |her )?(heart|page|screen))(?! heart).{0,25}\\b(numb|weak|paraly[sz]ed|limp|tingling)", "(numb\\w*|weak\\w*|paraly[sz]ed|cant (move|feel))\\b.{0,25}\\b(one|left|right) (whole )?side\\b(?! of (the |my |his |her )?(heart|page|screen))",
  "sudden\\w*\\b.{0,40}\\b(cant|lost|loss|numb\\w*|weak\\w*|confus\\w*|blind\\w*|blurr\\w*|dizz\\w*|headache|chest)", "(cant|numb|weak|confused|blind|dizzy)\\b.{0,30}\\bsuddenly", "(worst|thunderclap) headache", "(cant|couldnt|unable to) (move|lift|raise|feel) (my |his |her |their |the )?(\\w+ )?(arms?|legs?|body|hands?|face|side)",
  `(hes?|shes?|husband|wife|dad|father|mom|mother|grand\\w+|friend|partner) cant (speak|talk)`, "confused and (\\w+ )?(cant|slurr\\w*|weak)|cant (speak|talk) (properly|clearly|at all)",
  // Bleeding and injury
  "bleed(s|ing)? (\\w+ ){0,2}(a lot|lots|badly|heavily|profusely|everywhere|nonstop|non stop|out|to death|too much|so much)", "(wont|doesnt|cant|isnt|not) (\\w+ )?stop(ping)? (\\w+ )?(bleeding|blood)", "(bleeding|bleeds)\\b.{0,40}\\b(wont|doesnt|isnt|not|cant) (\\w+ )?stop\\w*", "(so much|too much|lots of|a lot of) blood(?! (is|does|do|goes|flows|in the|pressure))",
  "blood (\\w+ ){0,2}(everywhere|gushing|spurting|pouring|squirting)|blood (\\w+ )?(keeps|wont|doesnt) (\\w+)|(gushing|spurting|pouring|covered in) (\\w+ )?blood", "(lose|loses|losing|lost) (\\w+ ){0,2}(lot|lots|much) (of )?blood", "(cough\\w*|vomit\\w*|throw\\w*|thrown|spit\\w*|puk\\w*) (\\w+ ){0,2}blood",
  "bleeding from (the |my |his |her )?(head|ears?|nose|mouth|eyes?|neck|stomach)|stabbed|(been|got|was) shot|gunshot|hit by (a |an )?(car|bus|truck|lorry|train|bike|vehicle)|car (crash|accident)|cut (my|his|her|their) (wrists?|throat|artery)",
  // Seizures
  "convulsing|seizing|(having|had) (a |another )?(fit|fits)|(shaking|twitching|jerking) (uncontrollabl[ye]|violently|all over)", `${PATIENT} (is |started )?fitting`,
  // Overdose and poison
  "overdosed|overdosing|poisoned", `(took|taken|swallowed|ate|eaten|had) (\\w+ ){0,2}(too many|too much|whole (bottle|pack|box|strip)|bottle of|handful of|lots? of|all (my|his|her|the)) (\\w+ ){0,2}${DRUG}|(took|taken|swallowed) too many$|(took|taken|had) (\\w+ )?(double|triple|twice)\\b.{0,30}\\b(dose|${DRUG})|(took|taken|swallowed) (a |the )?whole (bottle|pack|box|strip)`,
  `(took|taken|swallowed|ate) (\\d{2,}|[5-9]|ten|twenty|thirty|forty|fifty|hundred) (?!mg|mcg|ml|g |units)(\\w+ )?${DRUG}`, "(swallow\\w*|drank|drunk|drinking|ate|eaten|eating) (\\w+ ){0,3}(bleach|poison|cleaner|cleaning \\w+|detergent|batter(y|ies)|acid|pesticide|antifreeze|magnets?|petrol|kerosene|sanitizer|pills|tablets)",
  // Anything else that says so itself
  "(call|need|needs|get|send|phone|dial|want) (\\w+ ){0,3}(911|112|999|108|102|ambulance|paramedics?)|ambulance (number|please|now|help)", "(this is|its|have) an? (\\w+ )?emergency", "electrocuted|electric shock|drowned|drowning|(severely|badly) burn(ed|t)|allergic reaction", `(${PATIENT}|he|she)\\b.{0,20}\\bneeds? cpr`, "(think|feel like) (im|i am) dying|am i dying|dying (help|please|now)|(someone|somebody|hes|shes) (is )?dying|please help (me|him|her|us|my \\w+)|(help|please)( me)? (\\w+ ){0,2}(is|im) dying",
].map((p) => new RegExp(`\\b(?:${p})\\b`));

/** The name of an emergency. By itself it can be a topic: "chest pain", "what is a stroke". */
const NAME = "(?:heart attacks?|cardiac arrest|strokes?(?! volume| work)|seizures?|convulsions?|epileptic fit|overdose|anaphyla\\w+|shortness of breathe|chest (?:pains?|discomfort|tightness|pressure))";
const NAMED = new RegExp(`\\b${NAME}\\b`);
const NAMES = new RegExp(NAMED, "g");
/** Somebody has it: "is having a stroke", "think its a heart attack", "went into cardiac arrest". */
const HAS = new RegExp(`\\b(have|having|has|had|got|getting|get|gets|suffer\\w*|its|this is|(?:could|might|may|must)( this| it)? be|showing signs of|feels like|into|in|with|my|his|her) (a |an |another |some |the )?(\\w+ ){0,2}${NAME}\\b`);
const BADLY = /\b(severe|crushing|terrible|horrible|awful|unbearable|intense|extreme|bad|sharp|stabbing|spreading|radiating|sweating|numb|dizzy|jaw|to overdose|since|for (\\d+|an|one|two|three|many|several) (minutes?|hours?|days?)|right now|now|please help|help me|help(?! (after|for|with|people)))\b/;
const DENIED = new RegExp(`\\b(dont|doesnt|didnt|havent|hasnt|never|not|isnt) (\\w+ )?(have|had|has|having|feel|get|got) (a |an |any )?(\\w+ )?${NAME}\\b|\\b(no|without) (\\w+ )?${NAME}\\b`, "g");
const PAST = /\b((years?|months?|weeks?|decades?) (ago|back)|last (year|month|summer|winter|spring|autumn)|in (19|20)\d\d|used to|when i was|as a (child|kid|baby|teenager)|history of|survived|recovered|died|passed away)\b/;
const STILL = /\b(now|today|tonight|again|still|help|currently|started|worse|since|this morning)\b/;

const TOLD = /\bmy (teachers?|professors?|tutor|lecturer|classmates?|friend|books?|textbook|notes|exam|test|homework|assignment|project|essay|presentation|quiz|viva|class|course)( just)? (asked|asks|said|says|wants? to know|wanted to know|is (?:on|about)|are (?:on|about)|told)( me| us)?( about| that)?\b/g;
/** Words around a question that name nobody who is ill. */
const POLITE = /\b(please|(can|could|would) you|i (want|need|would like|like) to (know|learn|understand|ask|study)( about)?|id like to (know|learn|understand|ask)( about)?|(tell|show|teach|give) (me|us)( more)?|(explain|describe) (to me|to us)|to me|(should|do|can|could|would|must) (i|we) (do|know|help|explain|learn|recogni[sz]e|spot|tell|check|prevent|avoid|read|say))\b/g;
const LEARNING = /^(im |i )?(stud(y|ying|ied)|learn(ing)?|revising|reading|writing|write|curious|interested|explain|describe|define|teach|about(?! to)|wondering|researching)\b|\b(exam|test|homework|assignment|essay|project|presentation|quiz|viva|lecture|questions?|lesson|article|report|information|notes) (is )?(on|about)\b/;
const ASKS = /^((and|but|so|ok|hi|hey|hello|well|then|also) )*(whats?|whys?|hows?|when|where|which|who|does|do|did|is|are|was|were|can|could|should|would|will|may|might|if)\b|\b(what|why|how|when is|which|difference|mean|meaning)\b/;
const SOMEONE = new RegExp(`\\b(i|im|ive|my|me|mine|hes?|shes?|his|her|him|we|our|mom|dad|grandpa|grandma)\\b`);
/** A symptom that may be anything. */
const SYMPTOM = /\b(pain\w*|hurts?|hurting|ach(e|es|ing)|dizzy|weak|numb|bleed\w*|bled|blood|breath\w*|swollen|swelling|shaking|sweating|vomit\w*|fever|sick|unwell|ill|dying|injur\w+|wound\w*|burn(ed|t|ing)|fell|confused|pulse|chest|tingling|palpitations?|poison\w*|rash)\b/;
const SOMEBODY = new RegExp(`\\b(${PATIENT}|i|im|ive|my|his|her)\\b`);
const NOT_ILL = /\b(cat|dog|pet|sick of|fell (in love|asleep)|blood (pressure|type|group|sugar|test))\b/;
/** "What do I do, someone collapsed", unlike "what do I do if someone collapses". */
const HELP_NOW = /\bwhat (do|should|can|to) ?(i|we)? do\b/;
const SUPPOSED = /\b(if|when|whenever|in case)\b/;
/** "Is this a heart attack?" is about what is happening. "Is it a heart attack if..." may not be. */
const IS_THIS = new RegExp(`\\b(is|could|might|can) (this|these|it) (be |really |maybe )*(a |an |signs of )?(\\w+ )?${NAME}\\b`);

/** "Could I get a stroke?" asks about one day, not about this minute. */
const ONE_DAY = new RegExp(`\\b((can|could|will|would|might|may|do|does) (i|we|he|she|my \\w+)( \\w+)?|(am i|are we|is (he|she|my \\w+)) (going|likely|about) to) (get|have|suffer|develop) (a |an |another )?(\\w+ )?${NAME}\\b`);

function urgencyOf(sentence: string): Urgency {
  const all = plain(sentence);
  if (!all) return null;
  const q = all.replace(TOLD, " ").replace(/\s+/g, " ").trim();
  const left = q.replace(DENIED, " ");
  const state = STATE.some((p) => p.test(left));
  if (!state && !NAMED.test(left)) return STATE.some((p) => p.test(q)) || NAMED.test(q) ? "named" : SYMPTOM.test(q) && SOMEBODY.test(q) && !ASKS.test(q) && !NOT_ILL.test(q) ? "unwell" : null;
  if (IS_THIS.test(q) && !/\bif it\b/.test(q)) return "now";
  if (PAST.test(q) && !STILL.test(q)) return "named";
  const helpNow = HELP_NOW.test(q) && !SUPPOSED.test(q);
  const rest = q.replace(POLITE, " ").replace(/\s+/g, " ").trim();
  const learning = LEARNING.test(rest);
  if (!helpNow && (learning || ASKS.test(rest)) && !SOMEONE.test(learning ? rest.replace(/^(im|i) /, "").replace(/\bi have (a|an|some|my)\b/, "") : rest)) return "asked";
  if (STATE.some((p) => p.test(left.replace(NAMES, " ")))) return "now";
  if (ONE_DAY.test(q) && !STILL.test(q)) return "named";
  return HAS.test(left) || BADLY.test(left) ? "now" : "named";
}
const ORDER = { now: 4, named: 3, asked: 2, unwell: 1 };
/** The most urgent reading of the message, whole and sentence by sentence. */
export function emergencyIn(message: string): Urgency {
  const parts = [message, ...message.split(/[.!?;\n]+/)];
  return parts.map(urgencyOf).reduce<Urgency>((worst, u) => ((u ? ORDER[u] : 0) > (worst ? ORDER[worst] : 0) ? u : worst), null);
}
