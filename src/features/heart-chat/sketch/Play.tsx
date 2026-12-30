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
