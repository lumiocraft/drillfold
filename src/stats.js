// Review statistics. Pure functions over the review log and the card list.

import { DAY } from './scheduler.js';

/** Local calendar day key, e.g. "2026-12-01". */
export function dayKey(ts) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function countsByDay(log) {
  const map = new Map();
  for (const entry of log) {
    const key = dayKey(entry.ts);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

export function reviewsToday(log, now = Date.now()) {
  return countsByDay(log).get(dayKey(now)) || 0;
}

/**
 * Consecutive days with at least one answer, counting back from today.
 * A day without answers yet today does not break a streak that is still alive.
 */
export function streak(log, now = Date.now()) {
  const map = countsByDay(log);
  let cursor = now;
  if (!map.get(dayKey(cursor))) cursor -= DAY;
  let days = 0;
  while (map.get(dayKey(cursor))) {
    days += 1;
    cursor -= DAY;
  }
  return days;
}

/** Share of answers graded good or easy, as a percentage. Null when there is no history. */
export function retention(log) {
  if (!log.length) return null;
  const good = log.filter((e) => e.grade === 'good' || e.grade === 'easy').length;
  return Math.round((good / log.length) * 100);
}

/** Answer counts for the last `days` days, oldest first. */
export function lastDays(log, now = Date.now(), days = 7) {
  const map = countsByDay(log);
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const ts = now - i * DAY;
    const d = new Date(ts);
    out.push({ key: dayKey(ts), label: 'SMTWTFS'[d.getDay()], count: map.get(dayKey(ts)) || 0 });
  }
  return out;
}

/** Cards that come due in the next 24 hours but are not due yet. */
export function dueNext24h(cards, now = Date.now()) {
  return cards.filter((c) => c.state !== 'new' && c.due > now && c.due <= now + DAY).length;
}
