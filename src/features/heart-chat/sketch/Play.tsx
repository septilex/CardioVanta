"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import type { DrawingProps } from "./kit";

/** Cards to put on one of two sides. `true` belongs to the first side. Every card is taken from the lesson it stands in. */
export const PILES: Record<string, { ask: string; sides: [string, string]; cards: [string, boolean][]; done: string }> = {
  food: { ask: "Which side does it belong on?", sides: ["Eat more", "Eat less"], cards: [["Vegetables", true], ["Sugary drinks", false], ["Fish", true], ["Fatty meat", false], ["Whole grains", true], ["Palm oil", false], ["Nuts and beans", true], ["Sweets", false]], done: "That is a heart-healthy plate." },
  habits: { ask: "Does it help the heart or harm it?", sides: ["Helps", "Harms"], cards: [["Staying active", true], ["Smoking", false], ["Enough sleep", true], ["Too much alcohol", false], ["Less salt", true], ["Too much stress", false]], done: "Small changes, one at a time, lower the risk." },
  change: { ask: "Can a person change it?", sides: ["Can change", "Can't change"], cards: [["Age", false], ["Smoking", true], ["Family history", false], ["High blood pressure", true], ["Sex", false], ["Not being active", true]], done: "Many risks can be changed or managed." },
  chest: { ask: "Where can chest pain come from?", sides: ["The heart", "Elsewhere"], cards: [["Angina", true], ["Heartburn", false], ["Sore muscles", false], ["Heart attack", true], ["Panic attack", false], ["Pneumonia", false]], done: "Many causes, so chest pain that stays needs medical care right away." },
  attack: { ask: "Angina or a heart attack?", sides: ["Angina", "Heart attack"], cards: [["Too little blood", true], ["Blood flow is blocked", false], ["Muscle begins to die", false]], done: "Both can feel like pressure. Pain that does not go away needs emergency help." },
  arrest: { ask: "Which one is it?", sides: ["Heart attack", "Cardiac arrest"], cards: [["Blood flow to the heart is blocked", true], ["The heart stops beating", false], ["The heart usually keeps beating", true], ["It needs CPR and a shock", false]], done: "Two different emergencies. Call your local emergency number for both." },
  strokes: { ask: "Which kind of stroke is it?", sides: ["A clot", "A bleed"], cards: [["Most strokes", true], ["A vessel breaks", false], ["A vessel is blocked", true]], done: "Both kinds are emergencies." },
  thinner: { ask: "Does a blood thinner do this?", sides: ["Yes", "No"], cards: [["Prevents clots from forming", true], ["Breaks up a clot that is there", false], ["Stops a clot from getting bigger", true]], done: "Bleeding is the most common side effect." },
  // The rest of the body: basic medical science.
  cells: { ask: "Which cells do this?", sides: ["White cells", "Others"], cards: [["Fight infection", true], ["Carry oxygen", false], ["Part of the immune system", true], ["Help blood to clot", false]], done: "Red cells carry oxygen, and platelets help blood to clot." },
  bleeds: { ask: "Outside or inside the body?", sides: ["Outside", "Inside"], cards: [["A cut on the finger", true], ["A bruise", false], ["An injured organ", false], ["A scraped wound", true]], done: "Severe bleeding needs help, wherever it is." },
  triggers: { ask: "Can it set off asthma?", sides: ["Can be a trigger", "Not a trigger"], cards: [["Pollen", true], ["Clean, warm air", false], ["Tobacco smoke", true], ["Dust mites", true], ["Drinking water", false], ["A cold", true]], done: "Triggers are different for each person." },
  pneumonia: { ask: "Is the risk higher?", sides: ["Higher risk", "Not by itself"], cards: [["Age 65 or older", true], ["Being tall", false], ["Smoking", true], ["A weakened immune system", true], ["Having brown eyes", false]], done: "Anyone can develop pneumonia, but some people more easily." },
  lungs: { ask: "Does it help the lungs or harm them?", sides: ["Helps", "Harms"], cards: [["Quitting smoking", true], ["Secondhand smoke", false], ["Air pollution", false], ["Avoiding smoke", true], ["Chemical fumes", false]], done: "Quitting is the most important step for a smoker." },
  memory: { ask: "Normal forgetting, or a reason to ask a doctor?", sides: ["Normal", "Ask a doctor"], cards: [["Forgetting a name once", true], ["Can't find the way home", false], ["Where are my keys?", true], ["Forgetting how to use the phone", false]], done: "Everyone forgets things. Getting lost in daily life is different." },
  headache: { ask: "Does it make a tension headache more likely?", sides: ["More likely", "Less likely"], cards: [["Stress", true], ["Enough sleep", false], ["Missed meals", true], ["Learning to relax", false], ["Working too much", true]], done: "Most people feel better with small changes." },
  headhelp: { ask: "Which headache needs help right away?", sides: ["Get help now", "Usually not"], cards: [["After a blow to the head", true], ["After a long, busy day", false], ["With a stiff neck and fever", true], ["With confusion", true]], done: "Sudden, severe headaches need a doctor too." },
  concussion: { ask: "Which sign needs medical help?", sides: ["Get help", "Common sign"], cards: [["Slurred speech", true], ["Tiredness", false], ["Repeated vomiting", true], ["A seizure", true], ["Ringing in the ears", false]], done: "Someone who can't be woken up needs help too." },
  kidneys: { ask: "Do the kidneys do this?", sides: ["Yes", "No"], cards: [["Filter the blood", true], ["Pump the blood", false], ["Make urine", true], ["Take in oxygen", false], ["Help control blood pressure", true]], done: "Two small organs with many jobs." },
  kidneycare: { ask: "Does it help the kidneys or harm them?", sides: ["Helps", "Harms"], cards: [["Less salt", true], ["High blood pressure", false], ["Being active", true], ["Smoking", false], ["High blood sugar", false]], done: "What is good for the heart is good for the kidneys too." },
  stone: { ask: "Which sign needs a doctor?", sides: ["See a doctor", "Not a sign"], cards: [["Pain that will not go away", true], ["Blood in the urine", true], ["Itchy feet", false], ["Fever and chills", true]], done: "A doctor can find a stone with urine, blood and imaging tests." },
  types: { ask: "Type 1 or type 2?", sides: ["Type 1", "Type 2"], cards: [["Most common form", false], ["Often starts in childhood", true], ["Little or no insulin is made", true], ["Cells don't respond well to insulin", false]], done: "In both, too much sugar stays in the blood." },
  lowsugar: { ask: "Does it lower the sugar or raise it?", sides: ["Lowers", "Raises"], cards: [["Not eating enough", true], ["Something with carbohydrates", false], ["Much more exercise than usual", true], ["Eating a meal", false]], done: "Symptoms can come on quickly." },
  water: { ask: "Does the body lose water or gain it?", sides: ["Loses", "Gains"], cards: [["Sweating a lot", true], ["Drinking water", false], ["A fever", true], ["Vomiting", true], ["Small sips when sick", false]], done: "More out than in means dehydration." },
  feverhelp: { ask: "Which sign needs medical help right away?", sides: ["Get help now", "Watch and drink"], cards: [["Confusion", true], ["A slightly dry mouth", false], ["Fainting", true], ["Rapid breathing", true], ["Feeling thirsty", false]], done: "These can be signs of severe dehydration." },
  coldflu: { ask: "A cold or the flu?", sides: ["Cold", "Flu"], cards: [["Starts slowly", true], ["Comes on suddenly", false], ["Fever is usual", false], ["A stuffy nose is common", true], ["Strong aches", false]], done: "Only a test can say for sure that it is the flu." },
  germs: { ask: "Does it spread germs or stop them?", sides: ["Spreads", "Stops"], cards: [["Coughing near people", true], ["Washing hands", false], ["Sharing a toothbrush", true], ["Getting vaccinated", false], ["Contaminated water", true], ["Food safety", false]], done: "Clean hands are a good start." },
  bugs: { ask: "Bacteria or a virus?", sides: ["Bacteria", "Virus"], cards: [["One living cell", true], ["Copies itself inside your cells", false], ["Causes strep throat", true], ["Causes a cold", false], ["Some help digest food", true]], done: "The difference matters: antibiotics only work on bacteria." },
  antibiotic: { ask: "Can an antibiotic work on it?", sides: ["It can", "It cannot"], cards: [["Strep throat", true], ["A cold", false], ["The flu", false], ["Some bacterial infections", true]], done: "A health care provider decides what is needed." },
};
export function Sort({ kind }: DrawingProps) {
  const pile = PILES[kind] ?? PILES.habits;
  const [placed, setPlaced] = useState<number[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const at = placed.length;
  const card = pile.cards[at];
  const put = (side: boolean) => {
    if (!card) return;
    if (card[1] !== side) return setWrong(card[0]);
    setWrong(null);
    setPlaced([...placed, at]);
  };
  return (
    <div className="sk-sort">
      <p className="sk-ask">{pile.ask}</p>
      {card ? <div key={`${at}${wrong ?? ""}`} className="sk-card" data-wrong={!!wrong || undefined}>{card[0]}</div> : <div className="sk-card" data-done><Check aria-hidden="true" size={30} strokeWidth={3} /> All done</div>}
      <p className="sk-says" role="status">{!card ? pile.done : wrong ? `${wrong}: try the other side.` : `${at} of ${pile.cards.length}`}</p>
      <div className="sk-sides">
        {pile.sides.map((name, n) => (
          <div key={name}>
            <button type="button" disabled={!card} onClick={() => put(n === 0)}>{name}</button>
            <ul>{placed.filter((i) => pile.cards[i][1] === (n === 0)).map((i) => <li key={i}>{pile.cards[i][0]}</li>)}</ul>
          </div>
        ))}
      </div>
      {!card && <button type="button" className="sk-press" onClick={() => setPlaced([])}>Again</button>}
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** A week to fill with activity, or a night to fill with sleep. */
export function Week({ kind }: DrawingProps) {
  const sleep = kind === "sleep";
  const [days, setDays] = useState<number[]>(() => DAYS.map((_, i) => (sleep ? (i === 2 ? 5 : 7) : i === 1 ? 1 : 0)));
  const most = sleep ? 10 : 4;
  const total = days.reduce((a, b) => a + b, 0) * 30;
  const short = days.filter((n) => n < 7 || n > 9).length;
  const says = sleep ? (short ? `${short} ${short === 1 ? "night is" : "nights are"} outside 7 to 9 hours. Press a day to change it.` : "Every night has 7 to 9 hours.") : total >= 150 ? `${total} minutes: the week has enough.` : `${total} of 150 minutes. Press a day to add 30 minutes.`;
  return (
    <div className="sk-week">
      <p className="sk-ask">{sleep ? "Hours of sleep" : "Plan 150 minutes of activity"}</p>
      <ol>
        {DAYS.map((day, i) => {
          const good = sleep ? days[i] >= 7 && days[i] <= 9 : days[i] > 0;
          return (
            <li key={day}>
              <button type="button" aria-label={`${day}: ${sleep ? `${days[i]} hours` : `${days[i] * 30} minutes`}`} onClick={() => setDays(days.map((n, j) => (j === i ? (n >= most ? (sleep ? 4 : 0) : n + 1) : n)))}>
                <i data-good={good || undefined} style={{ height: `${(days[i] / most) * 100}%` }} />
                <b>{sleep ? days[i] : days[i] * 30}</b>
              </button>
              {day}
            </li>
          );
        })}
      </ol>
      <p className="sk-says" role="status" data-good={(sleep ? !short : total >= 150) || undefined}>{says}</p>
    </div>
  );
}

/** One question about what she has just said. The first answer is the right one; they are shown in a mixed order. */
export const CHECKS: Record<string, [question: string, right: string, wrong: string, why: string]> = {
  call: ["Someone has these signs. What first?", "Call for emergency help", "Wait and see if it passes", "Quick treatment can limit the damage."],
  tired: ["Which sign is more likely in women?", "Being tired for no reason", "Itchy skin", "Signs can be mild or severe, and they differ from person to person."],
  again: ["After one heart attack, the risk of another is…", "Higher", "Lower", "That is why rehabilitation and new habits matter."],
  silent: ["Can you feel high blood pressure?", "Usually not", "Yes, always", "The only way to find out is to have it checked."],
  aneurysm: ["Most aortic aneurysms cause…", "No symptoms", "Strong pain", "They are often found in tests done for something else."],
  cured: ["Does a stent or a bypass cure the disease?", "No", "Yes", "New blockages can still form, so healthy habits still matter."],
  doctor: ["Who decides about a heart medicine?", "A doctor", "You alone", "Nobody should start, stop or change one without asking their doctor."],
  ecg: ["Can an ECG diagnose a condition on its own?", "No", "Yes", "It can point to a problem. Doctors look at more than one test."],
  snapshot: ["What if symptoms come and go?", "Wear a small monitor for days", "One ECG is always enough", "A normal ECG is only a snapshot."],
  teeth: ["What helps to lower this risk?", "Caring for teeth and gums", "Sleeping longer", "Germs from the mouth can get into the blood."],
  need: ["Does your body need cholesterol?", "Yes, some of it", "No, none", "And it makes all that it needs."],
  failure: ["Heart failure means the heart…", "Can't pump enough", "Has stopped", "It has not stopped, and it is not about to stop."],
  born: ["Do all heart defects from birth need treatment?", "No, some never do", "Yes, always", "Others need surgery in the first year of life."],
  course: ["What is the best way to be prepared?", "Take a CPR course", "Read about it once", "Reading this is not the same as training."],
  women: ["Is heart disease mostly a men's problem?", "No", "Yes", "In the United States it is the number one cause of death in women."],
  vape: ["What do most e-cigarettes contain?", "Nicotine", "Only steam", "Nicotine is highly addictive."],
  donor: ["When is a heart transplant done?", "When everything else has failed", "As a first treatment", "It is the last resort for people with heart failure."],
  risks: ["Is heart surgery free of risk?", "No", "Yes", "Bleeding, infection and an uneven heartbeat are possible."],
  apnea: ["Sleep apnea means breathing…", "Stops for short times", "Gets louder", "It raises the risk of heart problems, and it can be treated."],
  normal: ["A normal stress test means…", "No blood flow problem was found", "You can never get ill", "If it is not normal, more tests may be needed."],
  slow: ["You have not been active. How do you start?", "Slowly, a little more each time", "As hard as possible", "With a health problem, check with a doctor first."],
  up: ["When can low blood pressure be felt?", "On standing up too quickly", "Only while asleep", "Some people get symptoms when they stand up too quickly."],
  rehab: ["What is the goal of cardiac rehab?", "An active life with less risk", "To replace the medicines", "Specialists make a plan for each person."],
  // The rest of the body: basic medical science.
  marrow: ["Where are new blood cells made?", "In the bone marrow", "In the heart", "It is the spongy material inside your bones."],
  types: ["How many main blood types are there?", "Four", "Two", "A, B, AB and O."],
  rh: ["What does the plus in A+ mean?", "Rh-positive", "Extra strong blood", "Blood is either Rh-positive or Rh-negative."],
  screen: ["What happens to donated blood first?", "It is carefully screened", "It is used at once", "This keeps the blood safe."],
  iron: ["Why does the body need iron?", "To make hemoglobin", "To make bones hard", "Hemoglobin carries the oxygen in the blood."],
  kind: ["Is anemia always treated the same way?", "No", "Yes", "It depends on the kind of anemia."],
  clotting: ["What does blood need to make a clot?", "Platelets and clotting factors", "More oxygen", "Platelets are blood cells. Clotting factors are proteins."],
  bleed: ["What does severe bleeding need?", "First aid or emergency care", "A night of sleep", "Don't wait with severe bleeding."],
  sacs: ["What are healthy air sacs like?", "Stretchy, like a balloon", "Hard, like a shell", "They fill when you breathe in and deflate when you breathe out."],
  breaths: ["How often do you breathe in a day?", "Nearly 25,000 times", "About 500 times", "And mostly without thinking about it."],
  attack: ["Can an asthma attack be dangerous?", "Yes, sometimes", "No, never", "Trouble breathing needs emergency help."],
  pneumonia: ["What is the most common cause?", "Bacteria", "Cold weather", "Viruses and fungi can cause it too."],
  mistake: ["What can pneumonia look like at first?", "A cold or the flu", "A broken bone", "So it can take time to notice that it is more serious."],
  senses: ["Where do the senses send their information?", "To the brain", "To the lungs", "Nerves carry it there."],
  auto: ["Do you have to think about digesting food?", "No", "Yes", "The brain regulates many organs automatically."],
  aging: ["Is dementia a normal part of aging?", "No", "Yes", "A little forgetting is normal. Dementia is a disorder."],
  forget: ["Worried about forgetfulness?", "See a health care provider", "Just ignore it", "Other problems can cause it too, and some can be treated."],
  tension: ["What is the most common type of headache?", "A tension headache", "A migraine", "It comes from tight muscles."],
  migraine: ["Where is migraine pain often felt?", "On one side of the head", "In both feet", "It throbs or pulses."],
  rest: ["What helps the brain to heal?", "Rest", "More video games", "A health care provider says when to start again."],
  shake: ["Does the body shake in every seizure?", "No", "Yes", "Some seizures have mild symptoms."],
  five: ["When is a seizure an emergency?", "When it lasts over 5 minutes", "Only after an hour", "Or when the person does not wake up between seizures."],
  control: ["Can seizures be controlled?", "For most people, yes", "No, never", "Doctors choose the treatment."],
  kidneytest: ["How is kidney disease found?", "Blood and urine tests", "You always feel it", "Often there are no signs until it is very advanced."],
  stone: ["Do most kidney stones need surgery?", "No, most pass on their own", "Yes, always", "Some need help to come out."],
  insulin: ["What does insulin do?", "Helps glucose get into cells", "Carries oxygen", "It is a hormone from the pancreas."],
  quiet: ["Do you always notice high blood sugar?", "No", "Yes", "Signs can be mild, or missing. A blood test shows it."],
  prevent: ["Which type may be prevented?", "Type 2", "Type 1", "Being active and eating well help."],
  lowsugar: ["Someone with low blood sugar passes out. What now?", "Call for emergency help", "Let them sleep", "Severe low blood sugar is dangerous."],
  fever: ["Is a fever a disease?", "No, it is a sign", "Yes", "The body is usually fighting an infection."],
  antibiotic: ["Do antibiotics help with a cold?", "No", "Yes", "A cold comes from a virus."],
  flu: ["Can the flu be serious?", "Yes, for some people", "No, never", "People over 65 and young children are more at risk."],
  goodgerm: ["Are all germs bad?", "No", "Yes", "Good bacteria help your body digest food."],
  resist: ["What is antibiotic resistance?", "Bacteria that are no longer killed", "A stronger body", "It is the bacteria that change, not the person."],
  remember: ["What does the immune system do after an infection?", "It remembers the germ", "It switches off", "Next time it is much quicker."],
  vaccine: ["What does a vaccine teach?", "The immune system", "The heart", "It learns to recognize a germ."],
  tested: ["Are vaccines tested before they are approved?", "Yes, extensively", "No", "Safety testing comes first."],
  herd: ["Who is helped when many are vaccinated?", "The whole community", "Only one person", "It is harder for the disease to spread."],
};
export function Quiz({ kind }: DrawingProps) {
  const [question, right, wrong, why] = CHECKS[kind] ?? CHECKS.call;
  const [picked, setPicked] = useState<string | null>(null);
  const answers = question.length % 2 ? [right, wrong] : [wrong, right];
  return (
    <div className="sk-quiz">
      <p className="sk-ask">{question}</p>
      {answers.map((a) => (
        <button key={a} type="button" aria-pressed={picked === a} data-mark={picked && (a === right ? "right" : a === picked ? "wrong" : undefined)} onClick={() => setPicked(a)}>
          {a}
          {picked && a === right && <Check aria-hidden="true" size={26} strokeWidth={3} />}
          {picked === a && a !== right && <X aria-hidden="true" size={26} strokeWidth={3} />}
        </button>
      ))}
      <p className="sk-says" role="status">{picked ? `${picked === right ? "Right." : "Not quite."} ${why}` : "What do you think?"}</p>
    </div>
  );
}
