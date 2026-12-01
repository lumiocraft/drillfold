// Spaced repetition scheduler (SM-2 family, learning steps like Anki).
// Pure functions: no DOM, no storage, no clock of its own. `now` is always passed in.

export const MINUTE = 60 * 1000;
export const DAY = 24 * 60 * MINUTE;

export const DEFAULTS = {
  learningSteps: [1, 10],   // minutes, in order
  relearningSteps: [10],    // minutes, in order
  graduatingInterval: 1,    // days, after the last learning step
  easyInterval: 4,          // days, when Easy is pressed on a new card
  startingEase: 2.5,
  minEase: 1.3,
  maxEase: 3.5,
  hardMultiplier: 1.2,
  easyBonus: 1.3,
  lapseMultiplier: 0.5,     // new interval after a lapse, relative to the old one
  maxInterval: 3650,        // days
};

export const GRADES = ['again', 'hard', 'good', 'easy'];

const round2 = (n) => Math.round(n * 100) / 100;

function clampEase(ease, cfg) {
  return round2(Math.min(cfg.maxEase, Math.max(cfg.minEase, ease)));
}

function roundDays(days) {
  return Math.max(1, Math.round(days));
}

/** Day intervals are rounded and clamped in one place, so the due date always matches the stored interval. */
function intervalDays(days, cfg) {
  return Math.min(cfg.maxInterval, roundDays(days));
}

/** A fresh card, due immediately. */
export function newCard(deckId, front, back, tags = [], now = Date.now()) {
  return {
    id: `c_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    deckId,
    front,
    back,
    tags: [...tags],
    state: 'new',
    step: 0,
    ease: DEFAULTS.startingEase,
    interval: 0,
    reps: 0,
    lapses: 0,
    due: now,
    created: now,
    lastReview: null,
  };
}

/**
 * Apply one answer to a card. Returns a new card object; the input is not mutated.
 * grade: 'again' | 'hard' | 'good' | 'easy'
 */
export function review(card, grade, now = Date.now(), cfg = DEFAULTS) {
  if (!GRADES.includes(grade)) throw new Error(`unknown grade: ${grade}`);
  const c = { ...card, tags: [...(card.tags || [])] };
  c.reps = (c.reps || 0) + 1;
  c.lastReview = now;
  c.ease = c.ease || cfg.startingEase;
  c.interval = c.interval || 0;
  c.lapses = c.lapses || 0;
  c.step = c.step || 0;

  if (c.state === 'new' || c.state === 'learning') {
    const steps = cfg.learningSteps;
    if (grade === 'again') {
      c.state = 'learning';
      c.step = 0;
      c.due = now + steps[0] * MINUTE;
    } else if (grade === 'hard') {
      c.state = 'learning';
      c.due = now + Math.round(steps[Math.min(c.step, steps.length - 1)] * 1.5) * MINUTE;
    } else if (grade === 'good') {
      const next = c.step + 1;
      c.state = 'learning';
      if (next >= steps.length) {
        c.state = 'review';
        c.step = 0;
        c.interval = intervalDays(cfg.graduatingInterval, cfg);
        c.due = now + c.interval * DAY;
      } else {
        c.step = next;
        c.due = now + steps[next] * MINUTE;
      }
    } else {
      c.state = 'review';
      c.step = 0;
      c.interval = intervalDays(cfg.easyInterval, cfg);
      c.due = now + c.interval * DAY;
    }
  } else if (c.state === 'relearning') {
    const steps = cfg.relearningSteps;
    if (grade === 'again') {
      c.step = 0;
      c.due = now + steps[0] * MINUTE;
    } else if (grade === 'hard') {
      c.due = now + Math.round(steps[0] * 1.5) * MINUTE;
    } else if (grade === 'good') {
      c.state = 'review';
      c.step = 0;
      c.interval = intervalDays(c.interval, cfg);
      c.due = now + c.interval * DAY;
    } else {
      c.ease = clampEase(c.ease + 0.15, cfg);
      c.state = 'review';
      c.step = 0;
      c.interval = intervalDays(c.interval * 1.5, cfg);
      c.due = now + c.interval * DAY;
    }
  } else {
    // review
    if (grade === 'again') {
      c.lapses += 1;
      c.ease = clampEase(c.ease - 0.2, cfg);
      c.interval = intervalDays(c.interval * cfg.lapseMultiplier, cfg);
      c.state = 'relearning';
      c.step = 0;
      c.due = now + cfg.relearningSteps[0] * MINUTE;
    } else if (grade === 'hard') {
      c.ease = clampEase(c.ease - 0.15, cfg);
      c.interval = intervalDays(Math.max(c.interval + 1, c.interval * cfg.hardMultiplier), cfg);
      c.due = now + c.interval * DAY;
    } else if (grade === 'good') {
      c.interval = intervalDays(Math.max(c.interval + 1, c.interval * c.ease), cfg);
      c.due = now + c.interval * DAY;
    } else {
      c.ease = clampEase(c.ease + 0.15, cfg);
      c.interval = intervalDays(Math.max(c.interval + 2, c.interval * c.ease * cfg.easyBonus), cfg);
      c.due = now + c.interval * DAY;
    }
  }

  return c;
}

/** Short human label for a duration in milliseconds, e.g. "10m", "3d", "2mo". */
export function formatInterval(ms) {
  const min = ms / MINUTE;
  if (min < 1) return '<1m';
  if (min < 60) return `${Math.round(min)}m`;
  const hours = min / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

/** What each button would do, for the labels under the answer buttons. */
export function previewIntervals(card, now = Date.now(), cfg = DEFAULTS) {
  const out = {};
  for (const grade of GRADES) {
    const next = review(card, grade, now, cfg);
    out[grade] = formatInterval(next.due - now);
  }
  return out;
}

export function isDue(card, now = Date.now()) {
  return card.due <= now;
}

/**
 * Cards to study now: learning/relearning/review cards that are due, oldest first,
 * then at most `newLimit` new cards.
 */
export function buildQueue(cards, now = Date.now(), { newLimit = 20 } = {}) {
  const due = cards.filter((c) => c.state !== 'new' && isDue(c, now)).sort((a, b) => a.due - b.due);
  const fresh = cards.filter((c) => c.state === 'new').sort((a, b) => a.created - b.created).slice(0, Math.max(0, newLimit));
  return [...due, ...fresh];
}

/** Counts used by the deck list and the study screen. */
export function deckCounts(cards, now = Date.now()) {
  let fresh = 0, due = 0, learning = 0;
  for (const c of cards) {
    if (c.state === 'new') fresh += 1;
    else if (c.state === 'learning' || c.state === 'relearning') { learning += 1; if (isDue(c, now)) due += 1; }
    else if (isDue(c, now)) due += 1;
  }
  return { fresh, due, learning, total: cards.length };
}
