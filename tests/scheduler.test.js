import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, MINUTE, DEFAULTS, newCard, review, formatInterval, previewIntervals, buildQueue, deckCounts, isDue } from '../src/scheduler.js';

const T0 = new Date(2026, 11, 1, 9, 0, 0).getTime();

test('a new card is due immediately and starts in the new state', () => {
  const c = newCard('d1', 'front', 'back', ['tag'], T0);
  assert.equal(c.state, 'new');
  assert.equal(c.due, T0);
  assert.equal(c.ease, 2.5);
  assert.deepEqual(c.tags, ['tag']);
  assert.equal(isDue(c, T0), true);
});

test('good on a new card moves to the next learning step, not to review', () => {
  const c = review(newCard('d1', 'f', 'b', [], T0), 'good', T0);
  assert.equal(c.state, 'learning');
  assert.equal(c.step, 1);
  assert.equal(c.due, T0 + DEFAULTS.learningSteps[1] * MINUTE);
});

test('good through every learning step graduates to a one day interval', () => {
  let c = newCard('d1', 'f', 'b', [], T0);
  c = review(c, 'good', T0);
  c = review(c, 'good', T0 + 10 * MINUTE);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, DEFAULTS.graduatingInterval);
  assert.equal(c.due, T0 + 10 * MINUTE + DAY);
});

test('easy on a new card graduates straight away with the easy interval', () => {
  const c = review(newCard('d1', 'f', 'b', [], T0), 'easy', T0);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, DEFAULTS.easyInterval);
  assert.equal(c.due, T0 + DEFAULTS.easyInterval * DAY);
});

test('again on a new card keeps it in learning at the first step', () => {
  const c = review(newCard('d1', 'f', 'b', [], T0), 'again', T0);
  assert.equal(c.state, 'learning');
  assert.equal(c.step, 0);
  assert.equal(c.due, T0 + DEFAULTS.learningSteps[0] * MINUTE);
});

test('hard on a learning card does not advance the step', () => {
  let c = review(newCard('d1', 'f', 'b', [], T0), 'good', T0);
  const before = c.step;
  c = review(c, 'hard', T0 + 10 * MINUTE);
  assert.equal(c.step, before);
  assert.equal(c.state, 'learning');
});

test('good on a review card multiplies the interval by the ease', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 10, ease: 2.5, due: T0 };
  const c = review(base, 'good', T0);
  assert.equal(c.interval, 25);
  assert.equal(c.due, T0 + 25 * DAY);
  assert.equal(c.ease, 2.5);
});

test('easy on a review card adds the easy bonus and raises the ease', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 10, ease: 2.5, due: T0 };
  const c = review(base, 'easy', T0);
  assert.equal(c.interval, Math.round(10 * 2.65 * DEFAULTS.easyBonus));
  assert.equal(c.ease, 2.65);
});

test('hard on a review card lowers the ease and grows the interval slowly', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 10, ease: 2.5, due: T0 };
  const c = review(base, 'hard', T0);
  assert.equal(c.ease, 2.35);
  assert.equal(c.interval, 12);
});

test('again on a review card counts a lapse, cuts the interval and starts relearning', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 40, ease: 2.5, due: T0, lapses: 0 };
  const c = review(base, 'again', T0);
  assert.equal(c.state, 'relearning');
  assert.equal(c.lapses, 1);
  assert.equal(c.interval, 20);
  assert.equal(c.due, T0 + DEFAULTS.relearningSteps[0] * MINUTE);
  assert.equal(c.ease, 2.3);
});

test('relearning good returns the card to review with the cut interval', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'relearning', interval: 20, ease: 2.3, due: T0 };
  const c = review(base, 'good', T0);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 20);
  assert.equal(c.due, T0 + 20 * DAY);
});

test('ease never falls below the floor or rises above the ceiling', () => {
  let low = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 5, ease: 1.4, due: T0 };
  low = review(low, 'hard', T0);
  assert.equal(low.ease, DEFAULTS.minEase);
  let high = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 5, ease: 3.4, due: T0 };
  high = review(high, 'easy', T0);
  assert.equal(high.ease, DEFAULTS.maxEase);
});

test('intervals are capped at the maximum, and the due date follows the capped interval', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 3000, ease: 3.5, due: T0 };
  const c = review(base, 'easy', T0);
  assert.equal(c.interval, DEFAULTS.maxInterval);
  assert.equal(c.due, T0 + DEFAULTS.maxInterval * DAY);
});

test('an interval never drops below one day on a review card', () => {
  const base = { ...newCard('d1', 'f', 'b', [], T0), state: 'review', interval: 1, ease: 2.5, due: T0 };
  assert.equal(review(base, 'again', T0).interval, 1);
});

test('review does not mutate the card it was given', () => {
  const base = { ...newCard('d1', 'f', 'b', ['x'], T0), state: 'review', interval: 10, ease: 2.5, due: T0 };
  const copy = JSON.parse(JSON.stringify(base));
  review(base, 'good', T0);
  assert.deepEqual(base, copy);
});

test('an unknown grade is rejected', () => {
  const c = newCard('d1', 'f', 'b', [], T0);
  assert.throws(() => review(c, 'perfect', T0), /unknown grade/);
});

test('formatInterval speaks in minutes, hours, days, months and years', () => {
  assert.equal(formatInterval(30 * 1000), '<1m');
  assert.equal(formatInterval(10 * MINUTE), '10m');
  assert.equal(formatInterval(5 * 60 * MINUTE), '5h');
  assert.equal(formatInterval(3 * DAY), '3d');
  assert.equal(formatInterval(60 * DAY), '2mo');
  assert.equal(formatInterval(730 * DAY), '2.0y');
});

test('previewIntervals returns one label per grade and matches the scheduler', () => {
  const c = newCard('d1', 'f', 'b', [], T0);
  const p = previewIntervals(c, T0);
  assert.deepEqual(Object.keys(p), ['again', 'hard', 'good', 'easy']);
  assert.equal(p.again, '1m');
  assert.equal(p.easy, '4d');
  assert.equal(p.good, formatInterval(review(c, 'good', T0).due - T0));
});

test('the queue puts due cards before new ones and respects the new limit', () => {
  const now = T0;
  const cards = [
    { ...newCard('d', 'a', 'a', [], T0), state: 'review', due: now - 5000, interval: 3 },
    { ...newCard('d', 'b', 'b', [], T0), state: 'review', due: now - 90000, interval: 3 },
    { ...newCard('d', 'c', 'c', [], T0), state: 'new', due: now, created: now + 1 },
    { ...newCard('d', 'e', 'e', [], T0), state: 'new', due: now, created: now + 2 },
    { ...newCard('d', 'f', 'f', [], T0), state: 'new', due: now, created: now + 3 },
  ];
  const q = buildQueue(cards, now, { newLimit: 2 });
  assert.deepEqual(q.map((c) => c.front), ['b', 'a', 'c', 'e']);
});

test('future cards stay out of the queue', () => {
  const cards = [{ ...newCard('d', 'later', 'x', [], T0), state: 'review', due: T0 + DAY, interval: 1 }];
  assert.deepEqual(buildQueue(cards, T0), []);
});

test('deckCounts separates new, due and total', () => {
  const cards = [
    { ...newCard('d', 'a', 'a', [], T0), state: 'new' },
    { ...newCard('d', 'b', 'b', [], T0), state: 'review', due: T0 - 1 },
    { ...newCard('d', 'c', 'c', [], T0), state: 'review', due: T0 + DAY },
    { ...newCard('d', 'e', 'e', [], T0), state: 'learning', due: T0 - 1 },
  ];
  assert.deepEqual(deckCounts(cards, T0), { fresh: 1, due: 2, learning: 1, total: 4 });
});
