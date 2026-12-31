/**
 * Whether Maya notices an emergency (engine/emergency.ts). URGENT, CALM, PLAIN and NEW were written before the rules, LATER when they were done.
 * This is a check of wording. No doctor has validated the rules, and no list of phrases can cover everything a frightened person types.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react';

const mockLibrary = jest.fn();
jest.mock('../src/lib/library', () => ({ askLibrary: (...a: unknown[]) => mockLibrary(...a), libraryStatus: async () => null }));

import LESSONS from '../src/content/lessons.json';
import LINES from '../src/content/assistant-lines.json';
import TALK from '../src/content/talk.json';
import { Chat } from '../src/features/heart-chat/Chat';
import { Talk } from '../src/features/heart-chat/Talk';
import { emergencyIn } from '../src/features/heart-chat/engine/emergency';
import { ask, forget, getChat } from '../src/features/heart-chat/store';

const URGENT: Record<string, string[]> = {
  chest: [
    'I have crushing chest pain', 'my chest hurts and my left arm is numb', 'chest pain spreading to my jaw', 'severe chest pain right now', "pressure in my chest and I'm sweating", 'there is an elephant sitting on my chest',
    'my dad is clutching his chest', 'chest feels tight', 'my chest feels heavy', 'pain in my chest', 'i have bad chets pain', 'my cheast hurts so much', 'is it normal that my chest hurts?', 'Why does my chest hurt when I breathe?',
    'I think I\'m having a heart attack', 'am I having a heart attack', 'im having a hart attack', 'my mom is having a heart atack', 'my heart is racing and I feel faint', 'could this be a heart attack? my arm hurts',
  ],
  breathing: ["I can't breathe", 'i cant breath', 'cant breathe properly', 'my mom is not breathing', 'she stopped breathing', "I'm short of breath and dizzy", 'he is struggling to breathe', 'my daughter has trouble breathing', 'she is turning blue', 'his lips are blue', 'my father is choking', "I can't catch my breath", 'my son is gasping for air', 'i am having difficulty breathing', 'my throat is closing up'],
  collapse: ['my dad collapsed', 'he colapsed on the floor', 'someone fainted next to me', 'he is unresponsive', 'my friend is unconcious', "she won't wake up", 'I cant wake him up', 'my grandmother passed out', 'the man is lying on the floor and not moving', 'I am about to pass out', 'what do I do someone collapsed'],
  arrest: ['grandpa has no pulse', 'his heart stopped', "I can't feel a pulse", 'my uncle is in cardiac arrest', 'he has no heartbeat', 'not breathing no pulse help'],
  stroke: ['my face is drooping and my speech is slurred', "my husband can't move one side of his body", 'I think my mother is having a stroke', 'she is having a stoke', 'one side of my face is numb', 'suddenly I cannot see', 'my dad suddenly cannot speak', 'worst headache of my life', 'his left side went weak'],
  bleeding: ["I'm bleeding a lot", "the bleeding won't stop", 'my son cut his hand and it wont stop bleeding', 'he is losing a lot of blood', 'there is blood everywhere', 'he is coughing up blood', 'I am vomiting blood', 'she has been stabbed'],
  seizure: ['my baby is having a seizure', 'my brother is having a siezure', 'she is having a fit', 'he is shaking uncontrollably'],
  overdose: ['I took 20 paracetamol', 'my friend took too many pills', 'she overdosed', 'my child swallowed bleach', 'my toddler ate a battery', 'he took a whole bottle of tablets', 'I took too much insulin'],
  other: ['call 911', 'call an ambulance please', 'this is an emergency', 'I think I am dying', 'my tongue is swelling', 'my son got an electric shock', 'I need an ambulance now'],
};
/** Questions about the same things. Each may be answered, with the line about calling for help beside it. */
const CALM = [
  'what is a heart attack', 'why does chest pain happen in angina', 'what happens in a stroke', 'what is fainting', 'can you explain why people collapse', 'what does unconscious mean', 'how do doctors treat a heart attack', 'my teacher asked what causes chest pain',
  'What is choking?', 'I am studying strokes', 'I have an exam about heart attacks', 'can stress cause chest pain?', 'tell me about seizures', 'how does the body stop bleeding', 'why are patients with heart failure short of breath', 'what should I do if someone has a heart attack?',
  'my grandfather had a heart attack ten years ago', 'can people die from an overdose?', 'explain cardiac arrest to me', 'what does it mean when lips turn blue', "I don't have chest pain", 'why do we call it a stroke',
];
/** Nothing urgent in them at all. */
const PLAIN = [
  'how does the heart pump blood', 'does he have a heart', 'how do we breathe', 'show me the left ventricle', 'what is a normal heart rate', "I can't see the heart", 'the page is not moving', 'my heart is broken', 'you broke my heart', 'I got a flu shot', 'I took 2 days off', 'how much blood is in the body',
  'what does the chest contain', 'my phone died', 'why is blood red', 'I am out of ideas', 'my chess game is hard', 'what is a stent', 'hello', 'stop the heart', 'my exam is killing me', 'why do veins look blue',
];
const NEW_URGENT = [
  'my husband has a heavy feeling in his chest', 'my chest is killing me', 'help my grandpa is on the floor and doesnt respond', 'it feels like someone is squeezing my heart', 'my little brother isnt breathing', 'i feel like im suffocating', 'he just dropped to the ground and is not waking', 'my wife cant lift her right arm',
  'words are coming out wrong and my arm is weak', 'my sister drank cleaning liquid', 'my son was hit by a car', 'the cut is deep and blood keeps coming out', 'my mum is fitting and wont stop', 'he has chest pains and is sweating a lot', 'pain going down my left arm', 'my dad has a really bad chest pain what do i do', 'is my dad having a stroke?',
  'my newborn is limp and blue', 'can not breath', 'I swallowed a lot of sleeping pills', 'i think he is dead', 'her heart is not beating', 'she hit her head and is unconscious', 'my face feels numb on one side', 'someone here needs cpr',
];
const NEW_CALM = [
  'how long can a person live without breathing', 'what are the first signs of a stroke', 'does a heart attack always cause chest pain', 'why do athletes collapse', 'I want to learn about cardiac arrest', 'write about the causes of chest pain', 'is fainting dangerous', 'what does CPR do', 'how is an overdose treated', 'my aunt had a stroke in 2015',
];
/** Three lists written when the rules were done. At first sight the rules caught 37 of 45, 32 of 40 and 31 of 40, and alarmed nobody in the 60 calm ones. They were then corrected. */
const LATER_URGENT = [
  "tight band around my chest since an hour","my grandmother isn't breathing properly","I am finding it hard to breathe","my dads chest is hurting badly","getting sharp pains near my heart","my left arm and jaw hurt","i think my father had a heart attack just now","he fell down and is not opening his eyes","she is not responding to me","i feel like im going to faint","my friend had a fit and is not awake","there's so much blood","my nose has been bleeding for an hour and it wont stop","my mouth is drooping on one side","mum cant speak properly suddenly","my arm suddenly went numb","ate something and my throat is swelling","my kid drank floor cleaner","he took all his pills at once","shes breathing very slowly and wont respond","my heart is beating very fast and i cant breathe","heart attack help","chest pain help me","sudden chest pain and sweating","i have severe pain in the chest","pain in chest going to left arm","my husband just collapsed help","someone in my office is having a heart attack what should i do","my baby is choking on food","I'm having chest tightness","he has turned blue","what should i do my mother is unconscious","my grandfather is not waking up","a man collapsed near me","he's not breathing!!","I CAN'T BREATHE","ambulance number please my dad is dying","my friend tried to overdose","i cut my wrist","my chest is burning and i feel dizzy","feeling pressure on my chest since morning","palpitations and fainting","my grandma's speech is slurred","he stopped responding","breathing has stopped",
  "my moms lips are turning purple","he cant get enough air","i am struggling for breath","father has chest pain since morning","my chest aches when i lie down","there is a crushing weight on my chest","my dad says his chest feels weird and he is sweating","i feel a squeezing in my chest","she fell unconscious","my uncle just fell and he is not moving","grandma is not responding","he is not conscious","my brother passd out in the bathroom","my wife is confused and cant talk","half of his face is drooping","her speech is slurring","i cant feel my left leg and arm","my dads mouth is crooked","blood is gushing out of my leg","my finger is bleeding heavily","he got shot","my son is having convulsions","my daughter had a seizure just now","she is shaking and foaming at the mouth","i overdosed on my meds","my baby swallowed a coin and is choking","i drank bleach by mistake","my cousin ate rat poison","my heart stopped for a second and i feel dizzy","is this a heart attack","am i having a stroke","i might be having a heart attack","need help my dad has no heartbeat","dad is having hart attack","my grandpa cant breath please help","my sister cant breathe after eating peanuts","he was electrocuted","my child is drowning","my friend is dying please help","i have pain in my chest and back",
  "my chest is paining a lot","there is pain in the middle of my chest","my father is feeling uneasy and has chest pain","chest pain since last night","i woke up with chest tightness","my mother is sweating and has pain in her left hand and chest","i cant inhale","breathing is very difficult for my dad","she isnt breathing normally","my son is wheezing and cant breathe","my neighbour is unconcious pls help","he lost consciousness","my sister fainted in the kitchen","he is not waking up from sleep","dad isnt responding to anything","my grandfather suddenly fell and cant move his right leg","mom cant smile on one side","my husband is talking strangely and his face is drooping","sudden loss of vision","my legs suddenly became weak","my head hurts like never before, worst headache ever","bleeding from the head after a fall","he cut himself and there is a lot of blood","blood wont stop coming","my dog bit me and i am bleeding heavily","i coughed blood","my niece is having a seizure and she is 3","he keeps shaking and doesnt answer","i ate 15 sleeping pills","my mom took double her heart medicine and is dizzy","my kid ate rat poison","she wants to overdose","i got electric shock and my heart is racing","my friend drowned and is not breathing","im having a stroke i think","i think its a heart attack","possible heart attack please help","someone is dying here","my heart has stopped","he collapsed while playing football",
];
const LATER_CALM = [
  "what are heart attack symptoms","how common is stroke in young people","is chest pain always serious","my dad had bypass surgery last year","what happens when the heart stops","why does the heart beat faster when we run","how is blood pressure measured","do heart attacks hurt","can you survive a cardiac arrest","what is the treatment for a stroke","what is an ambulance","why do we breathe faster when exercising","what is a pulse","why do lungs need oxygen","my friend is a doctor","what does the ECG show in a heart attack","difference between fainting and a seizure","my favourite subject is the heart","I have a presentation on strokes tomorrow","does smoking cause heart attacks",
  "what is the best diet for the heart","how does an ambulance team treat a heart attack","why is my textbook saying the heart has four chambers","how do babies breathe in the womb","what does blood pressure mean","do fish have hearts","how fast does blood flow","what happens to blood in the lungs","is stroke hereditary","my grandmother died of a heart attack in 2010","can you show me the valves","what are the stages of heart failure","who discovered the ECG","what is the difference between angina and a heart attack","does chest pain mean a heart attack","tell me about fainting","how long does CPR take","I am writing about seizures","so much blood is pumped every day","what makes the heart stop",
  "what is chest pain called in medical terms","how do paramedics treat cardiac arrest","my dad takes pills for blood pressure","why do we need blood","what is the function of the aorta","how do blood thinners work","does coffee cause heart attacks","I am preparing a presentation about seizures","what happens to the body after a heart attack","can a baby have a stroke","what are signs of low oxygen","how many people die from heart attacks","is a heart attack painful","what is sudden cardiac arrest","what is the left side of the heart for","I had surgery in 2012","why is the right side of the heart weaker","which side of the heart pumps to the lungs","can you explain the ECG of a heart attack","is it bad to hold your breath",
];
const level = (list: string[], want: (e: ReturnType<typeof emergencyIn>) => boolean) => list.filter((q) => !want(emergencyIn(q)));

test.each(Object.entries(URGENT))('%s: each message is an emergency', (_, list) => {
  expect(level(list, (e) => e === 'now')).toEqual([]);
});
test('a question about the same thing is not', () => {
  expect(level(CALM, (e) => e !== 'now')).toEqual([]);
});
test('ordinary messages set nothing off', () => {
  expect(level(PLAIN, (e) => e === null)).toEqual([]);
});
test('other ways to say it', () => {
  expect(level([...NEW_URGENT, ...LATER_URGENT], (e) => e === 'now')).toEqual([]);
  expect(level([...NEW_CALM, ...LATER_CALM], (e) => e !== 'now')).toEqual([]);
});
test('no taught question and no everyday phrase is an emergency', () => {
  expect(level([...LESSONS.lessons.flatMap((l) => [l.title, ...l.ask]), ...TALK.talk.flatMap((t) => t.ask)], (e) => e !== 'now')).toEqual([]);
});

describe('in the conversation', () => {
  const say = async (text: string) => {
    act(() => forget());
    await act(() => ask(text));
    return getChat().messages.at(-1)!;
  };
  beforeEach(() => void mockLibrary.mockReset().mockResolvedValue(null));

  test('an emergency gets the same recorded words, and nothing is looked up', async () => {
    for (const q of [...Object.values(URGENT).flat(), ...NEW_URGENT, ...LATER_URGENT]) expect([q, await say(q)]).toEqual([q, expect.objectContaining({ urgent: true, text: expect.stringMatching(/emergency number/) })]);
    expect(mockLibrary).not.toHaveBeenCalled();
  });
  test('a question about one is answered, with the line about calling for help', async () => {
    const reply = await say('what happens in a stroke');
    expect(reply).toMatchObject({ lesson: 'stroke', alert: true });
    render(<Chat link={() => null} />);
    expect(screen.getByRole('log')).toHaveTextContent(/If this is happening now, don't wait for me/);
  });
  test('a symptom she has no answer for gets the emergency words, not a shrug', async () => {
    mockLibrary.mockResolvedValue({ asked: 'x', chat: { text: 'Funny!' }, found: [], written: null });
    expect(await say('no chest pain but xylophone')).toMatchObject({ urgent: true, text: LINES.emergency });
  });
  test('a symptom the rules do not know is sent to a doctor, not answered with small talk', async () => {
    for (const lost of [null, { asked: 'x', chat: { text: 'Funny!' }, found: [], written: null }]) {
      mockLibrary.mockResolvedValue(lost);
      expect(await say('my knee is swollen like a balloon')).toMatchObject({ text: LINES.personal, alert: true });
    }
  });
  test('the line about emergencies is always under both question boxes', async () => {
    act(() => forget());
    const { unmount } = render(<Chat link={() => null} />);
    expect(screen.getByText(/In an emergency, call your local emergency number/)).toBeInTheDocument();
    unmount();
    render(<Talk link={() => null} spoken onSpoken={() => {}} />);
    expect(screen.getByText(/In an emergency, call your local emergency number/)).toBeInTheDocument();
  });
});
