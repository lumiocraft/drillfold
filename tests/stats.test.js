import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY } from '../src/scheduler.js';
import { dayKey, reviewsToday, streak, retention, lastDays, dueNext24h } from '../src/stats.js';

const NOW = new Date(2026, 11, 1, 18, 0, 0).getTime();
const entry = (daysAgo, grade = 'good') => ({ ts: NOW - daysAgo * DAY + 1000, grade, cardId: 'c', deckId: 'd' });

test('dayKey uses the local calendar day', () => {
  assert.equal(dayKey(NOW), '2026-12-01');
});

test('reviewsToday counts only answers from today', () => {
  const log = [entry(0), entry(0, 'again'), entry(1), entry(3)];
  assert.equal(reviewsToday(log, NOW), 2);
});

test('streak counts consecutive days including today', () => {
  const log = [entry(0), entry(1), entry(2), entry(4)];
  assert.equal(streak(log, NOW), 3);
});

test('a day with no answers yet does not break a live streak', () => {
  const log = [entry(1), entry(2)];
  assert.equal(streak(log, NOW), 2);
});

test('a missed day breaks the streak', () => {
  const log = [entry(2), entry(3)];
  assert.equal(streak(log, NOW), 0);
});

test('retention is the share of good and easy answers', () => {
  const log = [entry(0, 'good'), entry(0, 'easy'), entry(0, 'again'), entry(0, 'hard')];
  assert.equal(retention(log), 50);
  assert.equal(retention([]), null);
});

test('lastDays returns one row per day, oldest first, with counts', () => {
  const log = [entry(0), entry(0), entry(2)];
  const days = lastDays(log, NOW, 7);
  assert.equal(days.length, 7);
  assert.equal(days[6].count, 2);
  assert.equal(days[4].count, 1);
  assert.equal(days[0].count, 0);
  assert.equal(days[6].key, '2026-12-01');
});

test('dueNext24h counts cards coming up but not ones already due', () => {
  const cards = [
    { state: 'review', due: NOW - 1 },
    { state: 'review', due: NOW + 1000 },
    { state: 'review', due: NOW + DAY + 1000 },
    { state: 'new', due: NOW },
  ];
  assert.equal(dueNext24h(cards, NOW), 1);
});
