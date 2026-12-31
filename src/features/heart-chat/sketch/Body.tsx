"use client";

import { useState } from "react";
import { BLUE, Board, CREAM, INK, LINE, RED, type DrawingProps } from "./kit";

interface Place { name: string; says: string; x: number; y: number }
interface Scene { start: string; places: Place[]; way?: string }
const HEART_AT = { x: 334, y: 158 };
/** Where things are felt or done. Every line says what the lesson beside it says. */
export const SCENES: Record<string, Scene> = {
  pain: { start: "Press a place where a heart attack can be felt.", places: [
    { name: "Chest", says: "Pressure, squeezing, fullness or pain. Often in the center or on the left.", ...HEART_AT },
    { name: "Arms", says: "Pain or discomfort in one or both arms.", x: 236, y: 206 },
    { name: "Jaw", says: "It can be felt in the jaw.", x: 320, y: 84 },
    { name: "Neck and shoulders", says: "It can reach the neck, the shoulders and the back.", x: 376, y: 118 },
    { name: "Upper stomach", says: "It can feel like pain in the upper stomach, with nausea.", x: 318, y: 214 } ] },
  stroke: { start: "Press a place to see the sudden signs of a stroke.", places: [
    { name: "Head", says: "A sudden, severe headache.", x: 320, y: 34 },
    { name: "Eyes", says: "Sudden trouble seeing.", x: 338, y: 54 },
    { name: "Face", says: "Sudden weakness or numbness of the face, or trouble speaking.", x: 308, y: 78 },
    { name: "Arm", says: "Sudden weakness or numbness of an arm.", x: 236, y: 206 },
    { name: "Leg", says: "Sudden weakness or numbness of a leg.", x: 294, y: 330 } ] },
  clot: { start: "Follow a clot. Press the leg first.", way: "M294 336V262Q296 220 326 172Q312 150 288 146", places: [
    { name: "Leg", says: "A clot forms in a deep vein, often in the leg: pain, swelling and warmth.", x: 294, y: 336 },
    { name: "Heart", says: "It can break off and go through the heart.", ...HEART_AT },
    { name: "Lungs", says: "It gets stuck in the lungs: a pulmonary embolism. This is serious.", x: 286, y: 146 } ] },
  tube: { start: "Press a place where the thin tube can go in.", way: "M298 250Q318 220 330 172M220 250Q250 140 326 152M322 104Q330 130 332 146", places: [
    { name: "Groin", says: "Through a blood vessel in the groin, up to the heart.", x: 298, y: 252 },
    { name: "Arm", says: "Through a blood vessel in the arm or wrist, to the heart.", x: 220, y: 250 },
    { name: "Neck", says: "Through a blood vessel in the neck.", x: 322, y: 104 },
    { name: "Heart", says: "The tube is threaded all the way to the heart.", ...HEART_AT } ] },
  sensors: { start: "Press a place where the sensors go.", places: [
    { name: "Chest", says: "Small sensors on the chest.", ...HEART_AT },
    { name: "Arms", says: "Sensors on the arms.", x: 236, y: 206 },
    { name: "Legs", says: "Sensors on the legs. Then you lie still for a few minutes. It is painless.", x: 294, y: 336 } ] },
  cuff: { start: "Press the arm to see how it is measured.", places: [
    { name: "Upper arm", says: "The cuff tightens and stops the blood for a short time. Then the air is let out slowly while the pressure is measured.", x: 252, y: 166 },
    { name: "Heart", says: "The reading is the push the heart gives the blood.", ...HEART_AT } ] },
  wrist: { start: "Press the wrist to find a pulse.", places: [
    { name: "Wrist", says: "Two fingers on the inside of the wrist, below the thumb. Count for 30 seconds, then double it.", x: 220, y: 250 },
    { name: "Heart", says: "Every beat here is one push that you feel at the wrist.", ...HEART_AT } ] },
  echo: { start: "Press the chest.", places: [
    { name: "Chest", says: "Gel goes on the chest, and a small device is moved over it. Sound waves make the pictures.", ...HEART_AT } ] },
  cpr: { start: "Press the place where you push.", places: [
    { name: "Center of the chest", says: "The heel of one hand here, the other hand on top. Push down about 2 inches.", ...HEART_AT },
    { name: "Shoulder", says: "First tap the shoulder and shout. No answer, no normal breathing: call for help.", x: 376, y: 118 } ] },
  organs: { start: "Press a place that needs blood from the heart.", places: [
    { name: "Brain", says: "Without blood, brain cells start to die within minutes.", x: 320, y: 34 },
    { name: "Heart", says: "The pump in the center of your chest, about the size of your fist.", ...HEART_AT },
    { name: "Muscles", says: "Blood brings your muscles oxygen and nutrients.", x: 236, y: 206 } ] },
  liver: { start: "Press the liver to see where cholesterol goes.", way: "M334 170Q330 196 308 212", places: [
    { name: "Arteries", says: "A high LDL level leads to a buildup of plaque here.", ...HEART_AT },
    { name: "Liver", says: "HDL carries cholesterol back here, and the liver removes it from the body. Statins help the liver remove LDL.", x: 300, y: 212 } ] },
  swell: { start: "Press a place where fluid can collect.", places: [
    { name: "Lungs", says: "Fluid here makes it hard to breathe.", x: 288, y: 146 },
    { name: "Legs", says: "Fluid leaks out of the vessels and causes swelling.", x: 294, y: 336 } ] },
  // The rest of the body: basic medical science.
  blood: { start: "Follow the blood. Press the lungs first.", way: "M288 146Q312 150 330 160Q290 180 236 206", places: [
    { name: "Lungs", says: "Red blood cells pick up oxygen here.", x: 288, y: 146 },
    { name: "Heart", says: "It pumps the blood around the body.", ...HEART_AT },
    { name: "Tissues and organs", says: "Red blood cells deliver the oxygen here.", x: 236, y: 206 },
    { name: "Bones", says: "Bone marrow, the spongy material inside, makes new blood cells.", x: 294, y: 336 } ] },
  anemia: { start: "Press a place to see how anemia can feel.", places: [
    { name: "Head", says: "Dizziness or a headache.", x: 320, y: 34 },
    { name: "Lungs", says: "Some people are short of breath.", x: 288, y: 146 },
    { name: "Whole body", says: "Tired and cold: it does not get enough oxygen.", x: 236, y: 206 } ] },
  lungs: { start: "Follow the air. Press the nose first.", way: "M320 78V108Q318 128 288 146Q312 150 330 160", places: [
    { name: "Nose and mouth", says: "Air comes in.", x: 320, y: 78 },
    { name: "Airways", says: "These tubes bring the air down.", x: 320, y: 104 },
    { name: "Air sacs", says: "They fill up like small balloons. Oxygen goes into the blood here.", x: 288, y: 146 },
    { name: "Heart", says: "It sends the blood with the oxygen around the body.", ...HEART_AT } ] },
  asthma: { start: "Press a place to see what asthma does.", places: [
    { name: "Airways", says: "They become inflamed and narrowed. This can cause wheezing and coughing.", x: 320, y: 104 },
    { name: "Chest", says: "It can feel tight.", x: 306, y: 182 },
    { name: "Lungs", says: "Less air gets through, so breathing is hard.", x: 288, y: 146 } ] },
  pneumonia: { start: "Press a place to see the signs of pneumonia.", places: [
    { name: "Air sacs", says: "They fill up with fluid or pus.", x: 288, y: 146 },
    { name: "Head", says: "Fever and chills.", x: 320, y: 34 },
    { name: "Throat", says: "A cough, usually with mucus.", x: 320, y: 104 },
    { name: "Chest", says: "Pain when you breathe or cough.", x: 306, y: 182 } ] },
  copd: { start: "Press a place to see what COPD does.", places: [
    { name: "Airways", says: "The walls get thick, and mucus can clog them.", x: 320, y: 104 },
    { name: "Air sacs", says: "They become less elastic.", x: 288, y: 146 },
    { name: "Legs", says: "In severe cases the ankles, feet and legs can swell.", x: 294, y: 336 } ] },
  nerves: { start: "Follow a signal. Press the brain first.", way: "M320 34V108L322 214M322 130Q262 130 240 200M322 214L294 336", places: [
    { name: "Brain", says: "The control center: thoughts, memory, speech and movement.", x: 320, y: 34 },
    { name: "Spinal cord", says: "It carries signals between the brain and the body.", x: 322, y: 150 },
    { name: "Nerves in the arm", says: "They bring in what you feel, and help you move.", x: 236, y: 206 },
    { name: "Nerves in the leg", says: "They do the same all the way down.", x: 294, y: 336 } ] },
  tension: { start: "Press a place where muscles get tight.", places: [
    { name: "Scalp", says: "Tight muscles here can cause a tension headache.", x: 320, y: 20 },
    { name: "Jaw", says: "So can a tight jaw.", x: 320, y: 84 },
    { name: "Neck", says: "And a tight neck.", x: 320, y: 104 },
    { name: "Shoulders", says: "And tight shoulders.", x: 376, y: 118 } ] },
  concussion: { start: "Press a place to see the signs.", places: [
    { name: "Brain", says: "It moves rapidly back and forth inside the skull.", x: 320, y: 34 },
    { name: "Ears", says: "There may be ringing in the ears.", x: 284, y: 54 },
    { name: "Neck", says: "The neck can hurt.", x: 320, y: 104 },
    { name: "Stomach", says: "There may be nausea.", x: 318, y: 214 } ] },
  kidneys: { start: "Follow the water. Press a kidney first.", way: "M356 212Q346 236 324 250", places: [
    { name: "Right kidney", says: "It filters the blood and removes wastes and extra water.", x: 284, y: 212 },
    { name: "Left kidney", says: "One on each side, just below the rib cage.", x: 356, y: 212 },
    { name: "Bladder", says: "Urine flows here through tubes, and is stored.", x: 320, y: 254 } ] },
  stone: { start: "Press a place to see what a stone does.", way: "M356 212Q346 236 324 250", places: [
    { name: "Kidney", says: "A stone forms here from substances in the urine.", x: 356, y: 212 },
    { name: "Tube to the bladder", says: "If it gets stuck here, it blocks the flow and causes great pain.", x: 344, y: 236 },
    { name: "Bladder", says: "Most stones pass through here and out of the body.", x: 320, y: 254 } ] },
  sugar: { start: "Follow the sugar. Press the stomach first.", way: "M340 200Q300 190 300 224Q270 220 236 206", places: [
    { name: "Stomach", says: "Your body breaks food down into glucose.", x: 340, y: 200 },
    { name: "Pancreas", says: "It releases insulin when blood sugar goes up.", x: 300, y: 224 },
    { name: "Cells", says: "Insulin helps glucose get in here, to be used for energy.", x: 236, y: 206 } ] },
  diabetes: { start: "Press a place to see the signs.", places: [
    { name: "Eyes", says: "Blurry vision.", x: 338, y: 54 },
    { name: "Mouth", says: "Feeling very thirsty.", x: 316, y: 82 },
    { name: "Bladder", says: "Urinating more often, also at night.", x: 320, y: 254 },
    { name: "Feet", says: "Numbness, tingling, or sores that do not heal.", x: 294, y: 382 } ] },
  lowsugar: { start: "Press a place to see the signs.", places: [
    { name: "Head", says: "Dizziness, nervousness or confusion.", x: 320, y: 34 },
    { name: "Skin", says: "Sweating.", x: 376, y: 118 },
    { name: "Hands", says: "Shaking.", x: 220, y: 250 },
    { name: "Stomach", says: "Hunger.", x: 318, y: 214 } ] },
  fever: { start: "Press a place to see what a fever does.", places: [
    { name: "Whole body", says: "Warmer than normal. Normal is usually around 98.6 °F, or 37 °C.", x: 320, y: 190 },
    { name: "Germs", says: "Most of them find it harder to survive in the heat.", x: 236, y: 206 },
    { name: "Mouth", says: "Drink enough liquids, to prevent dehydration.", x: 320, y: 80 } ] },
  immune: { start: "Press a place that defends the body.", places: [
    { name: "Skin", says: "It helps prevent germs from getting in.", x: 236, y: 206 },
    { name: "Nose and mouth", says: "Mucus traps germs here.", x: 320, y: 78 },
    { name: "Bone marrow", says: "White blood cells are made here, inside the bones.", x: 294, y: 336 },
    { name: "Lymph nodes", says: "They store and carry white blood cells.", x: 306, y: 108 } ] },
  dry: { start: "Press a place to see the signs.", places: [
    { name: "Head", says: "Dizziness and tiredness.", x: 320, y: 34 },
    { name: "Mouth", says: "Dry, and very thirsty.", x: 320, y: 80 },
    { name: "Bladder", says: "Less urine, and a dark color.", x: 320, y: 254 },
    { name: "Skin", says: "Dry skin, and less sweat.", x: 236, y: 206 } ] },
};
const FIGURE = "M320 8C346 8 362 28 360 56C358 78 348 92 340 98V108Q376 112 390 126Q402 140 410 190L426 244Q428 262 414 264Q404 264 400 250L378 180L374 250L372 384Q370 396 352 396Q338 396 336 384L324 274H316L304 384Q302 396 288 396Q270 396 268 384L266 250L262 180L240 250Q236 264 226 264Q212 262 214 244L230 190Q238 140 250 126Q264 112 300 108V98C292 92 282 78 280 56C278 28 294 8 320 8Z";

/** A person with places to press. */
export default function Body({ kind }: DrawingProps) {
  const scene = SCENES[kind] ?? SCENES.organs;
  const [at, setAt] = useState<number | null>(null);
  const place = at === null ? null : scene.places[at];
  return (
    <Board
      label={`A person, with these places marked: ${scene.places.map((p) => p.name).join(", ")}`}
      says={place ? <><b>{place.name}.</b> {place.says}</> : scene.start}
      view="180 0 280 404"
      controls={
        <div className="sk-chips" role="group" aria-label="Places">
          {scene.places.map((p, i) => <button key={p.name} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{p.name}</button>)}
        </div>
      }
    >
      <path d={FIGURE} fill={CREAM} {...LINE} />
      <path d="M334 182C306 162 312 138 326 138C332 138 334 142 334 146C334 142 336 138 342 138C356 138 362 162 334 182Z" fill={RED} {...LINE} strokeWidth={3.5} className="sk-beat" />
      {scene.way && <path d={scene.way} fill="none" stroke={BLUE} strokeWidth="7" strokeLinecap="round" strokeDasharray="2 14" className="sk-march" />}
      {scene.places.map((p, i) => (
        <g key={p.name} className="sk-tap" transform={`translate(${p.x} ${p.y})`} onClick={() => setAt(i)}>
          <circle r="26" fill="transparent" />
          {p.x === HEART_AT.x && p.y === HEART_AT.y ? (
            i === at && <circle r="34" fill="none" stroke={INK} strokeWidth="6" />
          ) : (
          <circle r={i === at ? 17 : 12} fill={i === at ? INK : "#ffe14d"} stroke={i === at ? "#fff" : INK} strokeWidth="5" className={at === null ? "sk-blink" : undefined} />
          )}
        </g>
      ))}
    </Board>
  );
}
