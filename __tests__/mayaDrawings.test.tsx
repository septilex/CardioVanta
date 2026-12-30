/** The interactive drawings beside Maya's answers (features/heart-chat/sketch). */
import { fireEvent, render, screen } from '@testing-library/react';
import LESSONS from '../src/content/lessons.json';
import { STRUCTURES } from '../src/app/explorer/unified/content';
import { partExplained, stepsOf } from '../src/features/heart-chat/engine/explain';
import { SCENES } from '../src/features/heart-chat/sketch/Body';
import { CHECKS, PILES } from '../src/features/heart-chat/sketch/Play';
import Sketch, { DRAWINGS } from '../src/features/heart-chat/sketch/Sketch';
import { PLAN, drawingAt, drawingOfPart } from '../src/features/heart-chat/sketch/plan';

const all = [...new Set([...Object.values(PLAN).flat(), ...STRUCTURES.map((s) => drawingOfPart(s.id))])].filter(Boolean);

test('every step of every lesson has its place in the plan, and most of them are not the 3D heart', () => {
  expect(Object.keys(PLAN).sort()).toEqual(LESSONS.lessons.map((l) => l.id).sort());
  for (const l of LESSONS.lessons) expect([l.id, PLAN[l.id].length]).toEqual([l.id, l.steps.length]);
  const steps = Object.values(PLAN).flat();
  expect(steps.filter((s) => !s).length / steps.length).toBeLessThan(0.05);
});
test('every drawing the plan names exists, with the kind it asks for', () => {
  for (const draw of all) {
    const [name, kind] = draw.split(':');
    expect([draw, name in DRAWINGS]).toEqual([draw, true]);
    if (name === 'body') expect([draw, kind in SCENES]).toEqual([draw, true]);
    if (name === 'sort') expect([draw, kind in PILES]).toEqual([draw, true]);
    if (name === 'quiz') expect([draw, kind in CHECKS]).toEqual([draw, true]);
  }
});
test.each(all)('%s draws, says something, and can be used', (draw) => {
  const onTouch = jest.fn();
  const { container } = render(<Sketch draw={draw} onTouch={onTouch} />);
  expect(screen.getByRole('status').textContent).toMatch(/\w/);
  expect(container.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
  const control = container.querySelector('.sk-body :is(button, input)')!;
  expect(control).toBeInTheDocument();
  fireEvent.pointerDown(control);
  expect(onTouch).toHaveBeenCalled();
  if (control instanceof HTMLInputElement) for (const value of [control.min, control.max]) fireEvent.change(control, { target: { value } });
  else fireEvent.click(control);
  expect(container.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
});
test('the artery can be blocked and opened by hand', () => {
  render(<Sketch draw="artery:plaque" onTouch={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Blocked' }));
  expect(screen.getByRole('status')).toHaveTextContent(/no blood gets through/);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } });
  expect(screen.getByRole('status')).toHaveTextContent(/Wide open/);
});
test('a wrong card stays until it is put on the right side', () => {
  render(<Sketch draw="sort:change" onTouch={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Can change' }));
  expect(screen.getByRole('status')).toHaveTextContent('Age: try the other side.');
  for (const [, side] of PILES.change.cards) fireEvent.click(screen.getByRole('button', { name: side ? 'Can change' : "Can't change" }));
  expect(screen.getByRole('status')).toHaveTextContent(PILES.change.done);
});
test('a part of the heart is explained with drawings, and one that has none stays on the 3D heart', () => {
  const { steps } = partExplained('ascending-aorta')!;
  expect(drawingAt({ steps, question: 'show me the aorta' }, 0)).toBe('rooms:aorta');
  expect(drawingOfPart('interventricular-septum')).toBe('');
  expect(partExplained('left-ventricle')!.steps[0].draw).toBe('rooms:left-ventricle');
});
test('answers outside the lessons get a drawing by their subject, and the project gets none', () => {
  const draw = (text: string, question = '') => drawingAt({ steps: stepsOf(text, question), question }, 0);
  expect(draw('A stent holds the artery open.')).toBe('artery:stent');
  expect(draw('The mitral valve has two flaps.')).toBe('valve:healthy');
  expect(draw('It is common.', 'What is atrial fibrillation?')).toBe('trace:uneven');
  expect(draw('The model reads an ECG.', 'How accurate is this website?')).toBe('');
});
