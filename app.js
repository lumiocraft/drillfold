// lumio drillfold - browser flashcards with spaced repetition.
// All state lives in this browser (localStorage). No network calls, no accounts.

import { newCard, review, buildQueue, deckCounts, previewIntervals, isDue } from './src/scheduler.js';
import { parseDeck, exportDeck } from './src/importer.js';
import { reviewsToday, streak, retention, lastDays, dueNext24h } from './src/stats.js';

const STORE_KEY = 'drillfold-v1';
const LEGACY_STORE_KEY = 'lumio-flash-v1';
const MAX_REQUEUE = 2;

const SAMPLE_DECK = {
  name: 'Electrical basics (sample)',
  cards: [
    ['Ohm\u2019s law', 'V = I \u00d7 R (voltage = current \u00d7 resistance)'],
    ['Unit of resistance', 'Ohm (\u03a9)'],
    ['Kirchhoff\u2019s voltage law', 'The sum of voltages around any closed loop is zero'],
    ['Kirchhoff\u2019s current law', 'The sum of currents into a node equals the sum of currents out'],
    ['Electrical power', 'P = V \u00d7 I = I\u00b2R = V\u00b2 / R'],
    ['Unit of capacitance', 'Farad (F)'],
    ['Energy stored in a capacitor', 'E = \u00bd C V\u00b2'],
    ['Inductor voltage', 'v = L \u00d7 di/dt'],
    ['Unit of inductance', 'Henry (H)'],
    ['RMS of a sine wave', 'Peak value / \u221a2 \u2248 0.707 \u00d7 peak'],
    ['Average of a full sine wave', 'Zero'],
    ['Frequency and period', 'f = 1 / T'],
    ['Impedance of a capacitor', 'Z = 1 / (j\u03c9C), magnitude 1/(2\u03c0fC)'],
    ['Impedance of an inductor', 'Z = j\u03c9L, magnitude 2\u03c0fL'],
    ['Resonant frequency of an LC circuit', 'f = 1 / (2\u03c0\u221a(LC))'],
    ['Three-phase line voltage', 'V_line = \u221a3 \u00d7 V_phase'],
    ['Synchronous speed of an induction motor', 'n = 120 f / p (f in Hz, p = poles per phase pair count)'],
    ['Slip of an induction motor', 's = (n_s \u2212 n_r) / n_s'],
    ['Transformer turns ratio', 'V\u2081 / V\u2082 = N\u2081 / N\u2082 = I\u2082 / I\u2081'],
    ['Ideal transformer power', 'Input power equals output power'],
    ['Faraday\u2019s law', 'EMF = \u2212N \u00d7 d\u03a6/dt'],
    ['Lenz\u2019s law', 'Induced current opposes the change that caused it'],
    ['Back EMF in a DC motor', 'E_b = k \u00d7 \u03c6 \u00d7 \u03c9'],
    ['Torque in a DC motor', 'T = k \u00d7 \u03c6 \u00d7 I_a'],
    ['Why a DC motor draws a big current at start', 'Back EMF is zero at standstill, so only armature resistance limits the current'],
    ['Function of a commutator', 'Reverses the coil current every half turn so torque keeps one direction'],
    ['Diode forward drop (silicon)', 'About 0.7 V'],
    ['Zener diode region', 'Reverse breakdown, used for voltage regulation'],
    ['Half-wave rectifier output frequency', 'Same as the input frequency'],
    ['Full-wave rectifier output frequency', 'Twice the input frequency'],
  ],
};

const el = (id) => document.getElementById(id);
const now = () => Date.now();
const clone = (v) => JSON.parse(JSON.stringify(v));

let db = loadDb();
let session = null;
let lastDeckId = null;
let dialogDeckId = null;

// ---------- storage ----------

function emptyDb() {
  return { version: 1, decks: [], cards: [], log: [], settings: { theme: 'dark', newPerDay: 20 } };
}

function loadDb() {
  try {
    const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem(LEGACY_STORE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.decks) || !Array.isArray(parsed.cards)) return emptyDb();
    return { ...emptyDb(), ...parsed, settings: { ...emptyDb().settings, ...(parsed.settings || {}) } };
  } catch (err) {
    console.warn('Could not read saved decks:', err);
    return emptyDb();
  }
}

function saveDb() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch (err) {
    toast('Could not save. Browser storage may be full or blocked.');
    console.warn('Save failed:', err);
  }
}

// ---------- small helpers ----------

function uid(prefix) {
  return `${prefix}_${now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function toast(message, ms = 3200) {
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  document.body.appendChild(node);
  setTimeout(() => node.remove(), ms);
}

function download(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function deckById(id) {
  return db.decks.find((d) => d.id === id) || null;
}

function cardsOf(deckId) {
  return db.cards.filter((c) => c.deckId === deckId);
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- views ----------

function show(view) {
  for (const id of ['viewDecks', 'viewStudy', 'viewDone', 'viewStats']) el(id).hidden = id !== view;
  el('statsBtn').textContent = view === 'viewStats' ? 'Back to decks' : 'Progress';
  window.scrollTo({ top: 0 });
}

function renderDecks() {
  const grid = el('deckGrid');
  grid.textContent = '';
  const t = now();
  for (const deck of db.decks) {
    const cards = cardsOf(deck.id);
    const counts = deckCounts(cards, t);
    const card = document.createElement('div');
    card.className = 'deck';

    const h3 = document.createElement('h3');
    h3.textContent = deck.name;
    card.appendChild(h3);

    const countsLine = document.createElement('div');
    countsLine.className = 'deck-counts';
    const due = document.createElement('span');
    due.append(Object.assign(document.createElement('b'), { textContent: String(counts.due) }), ' due');
    const fresh = document.createElement('span');
    fresh.append(Object.assign(document.createElement('b'), { textContent: String(counts.fresh) }), ' new');
    const total = document.createElement('span');
    total.append(Object.assign(document.createElement('b'), { textContent: String(counts.total) }), ' cards');
    countsLine.append(due, fresh, total);
    card.appendChild(countsLine);

    const actions = document.createElement('div');
    actions.className = 'deck-actions';

    const study = document.createElement('button');
    study.className = 'primary-btn';
    study.textContent = counts.due + counts.fresh > 0 ? 'Study' : 'Review all';
    study.addEventListener('click', () => startStudy(deck.id));
    actions.appendChild(study);

    const addBtn = document.createElement('button');
    addBtn.className = 'ghost-btn';
    addBtn.textContent = 'Add cards';
    addBtn.addEventListener('click', () => openImport(deck.id));
    actions.appendChild(addBtn);

    const exportBtn = document.createElement('button');
    exportBtn.className = 'ghost-btn';
    exportBtn.textContent = 'Export';
    exportBtn.title = 'Download this deck as tab separated text';
    exportBtn.addEventListener('click', () => {
      download(`${deck.name.replace(/[^\w\- ]+/g, '').trim() || 'deck'}.txt`, exportDeck(cardsOf(deck.id)));
    });
    actions.appendChild(exportBtn);

    const renameBtn = document.createElement('button');
    renameBtn.className = 'ghost-btn';
    renameBtn.textContent = 'Rename';
    renameBtn.addEventListener('click', () => openRename(deck.id));
    actions.appendChild(renameBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'ghost-btn';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => openDelete(deck.id));
    actions.appendChild(delBtn);

    card.appendChild(actions);
    grid.appendChild(card);
  }
  el('deckEmpty').hidden = db.decks.length > 0;
  el('cardCountFoot').textContent = `${db.cards.length} card${db.cards.length === 1 ? '' : 's'} in ${db.decks.length} deck${db.decks.length === 1 ? '' : 's'}`;
  const s = streak(db.log, now());
  el('streakChip').textContent = `${s} day streak`;
}

function renderStats() {
  const t = now();
  el('statToday').textContent = String(reviewsToday(db.log, t));
  el('statStreak').textContent = `${streak(db.log, t)} days`;
  const r = retention(db.log);
  el('statRetention').textContent = r === null ? 'no answers yet' : `${r}%`;
  el('statNext').textContent = String(dueNext24h(db.cards, t));

  const chart = el('chart');
  chart.textContent = '';
  const days = lastDays(db.log, t, 7);
  const max = Math.max(1, ...days.map((d) => d.count));
  for (const day of days) {
    const wrap = document.createElement('div');
    wrap.className = 'bar-wrap';
    const count = document.createElement('span');
    count.className = 'bar-count';
    count.textContent = day.count ? String(day.count) : '';
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.style.height = `${Math.round((day.count / max) * 76)}px`;
    bar.title = `${day.key}: ${day.count} answers`;
    const label = document.createElement('span');
    label.className = 'bar-label';
    label.textContent = day.label;
    wrap.append(count, bar, label);
    chart.appendChild(wrap);
  }

  const body = el('deckTableBody');
  body.textContent = '';
  for (const deck of db.decks) {
    const cards = cardsOf(deck.id);
    const counts = deckCounts(cards, t);
    const lapses = cards.reduce((sum, c) => sum + (c.lapses || 0), 0);
    const tr = document.createElement('tr');
    for (const value of [deck.name, counts.total, counts.due, counts.fresh, lapses]) {
      const td = document.createElement('td');
      td.textContent = String(value);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

// ---------- study session ----------

function startStudy(deckId, { cram = false } = {}) {
  const deck = deckById(deckId);
  if (!deck) return;
  const cards = cardsOf(deckId);
  if (!cards.length) { toast('This deck has no cards yet.'); return; }
  let queue;
  if (cram) {
    queue = shuffle(cards.map((c) => c.id));
  } else {
    queue = buildQueue(cards, now(), { newLimit: db.settings.newPerDay }).map((c) => c.id);
    if (!queue.length) {
      toast('Nothing is due in this deck. Starting a cram session instead.');
      queue = shuffle(cards.map((c) => c.id));
      cram = true;
    }
  }
  lastDeckId = deckId;
  session = { deckId, cram, queue, index: 0, revealed: false, answered: [], requeued: new Map(), startedAt: now() };
  el('studyDeckName').textContent = deck.name + (cram ? ' (cram)' : '');
  show('viewStudy');
  renderCard();
}

function currentCard() {
  if (!session) return null;
  const id = session.queue[session.index];
  return db.cards.find((c) => c.id === id) || null;
}

function renderCard() {
  const card = currentCard();
  if (!card) { finishSession(); return; }
  session.revealed = false;
  el('cardSide').textContent = 'Front';
  el('cardFront').textContent = card.front;
  el('cardBack').textContent = '';
  el('cardBack').hidden = true;
  el('cardDivider').hidden = true;
  el('cardTags').textContent = '';
  for (const tag of card.tags || []) {
    const span = document.createElement('span');
    span.className = 'tag';
    span.textContent = tag;
    el('cardTags').appendChild(span);
  }
  el('showBtn').hidden = false;
  el('grades').hidden = true;
  el('studyProgress').textContent = `${session.answered.length} answered · ${session.queue.length - session.index} left${session.cram ? ' · cram' : ''}`;
  el('undoBtn').disabled = session.answered.length === 0;
  el('showBtn').focus();
}

function reveal() {
  const card = currentCard();
  if (!card || session.revealed) return;
  session.revealed = true;
  el('cardSide').textContent = 'Back';
  el('cardBack').textContent = card.back;
  el('cardBack').hidden = false;
  el('cardDivider').hidden = false;
  el('showBtn').hidden = true;
  el('grades').hidden = false;
  const pv = previewIntervals(card, now());
  el('pvAgain').textContent = session.cram ? 'cram' : pv.again;
  el('pvHard').textContent = session.cram ? 'cram' : pv.hard;
  el('pvGood').textContent = session.cram ? 'cram' : pv.good;
  el('pvEasy').textContent = session.cram ? 'cram' : pv.easy;
  const first = el('grades').querySelector('button');
  if (first) first.focus();
}

function answer(grade) {
  const card = currentCard();
  if (!card || !session.revealed) return;
  const t = now();
  const before = clone(card);
  let updated = card;
  let logIndex = -1;

  if (!session.cram) {
    updated = review(card, grade, t);
    const i = db.cards.findIndex((c) => c.id === card.id);
    db.cards[i] = updated;
    db.log.push({ ts: t, cardId: card.id, deckId: card.deckId, grade, stateBefore: before.state, intervalAfter: updated.interval });
    logIndex = db.log.length - 1;
  }

  session.answered.push({ cardId: card.id, before, logIndex });
  saveDb();

  // Learning and relearning cards come back in this session, up to a limit.
  if (!session.cram && (updated.state === 'learning' || updated.state === 'relearning')) {
    const used = session.requeued.get(card.id) || 0;
    if (used < MAX_REQUEUE) {
      session.requeued.set(card.id, used + 1);
      session.queue.push(card.id);
    }
  }

  session.index += 1;
  renderCard();
}

function undo() {
  if (!session || !session.answered.length) return;
  const last = session.answered.pop();
  const i = db.cards.findIndex((c) => c.id === last.cardId);
  if (i !== -1) db.cards[i] = last.before;
  if (last.logIndex !== -1) {
    db.log.splice(last.logIndex, 1);
    for (const entry of session.answered) {
      if (entry.logIndex > last.logIndex) entry.logIndex -= 1;
    }
  }
  // Remove the requeued copy that this answer added, if any.
  if (session.queue.length > session.index && session.queue[session.queue.length - 1] === last.cardId) {
    session.queue.pop();
  }
  session.index = Math.max(0, session.index - 1);
  saveDb();
  renderCard();
  toast('Last answer undone.');
}

function finishSession() {
  const answered = session ? session.answered.length : 0;
  el('doneSummary').textContent = session && session.cram
    ? `You went through ${answered} card${answered === 1 ? '' : 's'} in cram mode. Scheduling was left untouched.`
    : `You answered ${answered} card${answered === 1 ? '' : 's'}. Come back when the next cards are due.`;
  el('doneCram').hidden = !!(session && session.cram);
  session = null;
  show('viewDone');
  renderDecks();
}

function quitStudy() {
  session = null;
  show('viewDecks');
  renderDecks();
}

// ---------- dialogs ----------

function openImport(deckId) {
  dialogDeckId = deckId;
  el('importTitle').textContent = `Add cards to ${deckById(deckId).name}`;
  el('importText').value = '';
  el('importFile').value = '';
  el('importPreview').textContent = '';
  el('importAdd').disabled = true;
  el('importDialog').showModal();
}

function updateImportPreview() {
  const text = el('importText').value;
  const preview = el('importPreview');
  preview.textContent = '';
  if (!text.trim()) { el('importAdd').disabled = true; return; }
  const result = parseDeck(text);
  const ok = document.createElement('p');
  ok.className = 'ok';
  ok.textContent = `${result.cards.length} card${result.cards.length === 1 ? '' : 's'} ready${result.duplicates ? `, ${result.duplicates} duplicate row${result.duplicates === 1 ? '' : 's'} skipped` : ''}.`;
  preview.appendChild(ok);
  if (result.errors.length) {
    const bad = document.createElement('p');
    bad.className = 'bad';
    bad.textContent = `${result.errors.length} row${result.errors.length === 1 ? '' : 's'} could not be read:`;
    preview.appendChild(bad);
    const ul = document.createElement('ul');
    for (const err of result.errors.slice(0, 6)) {
      const li = document.createElement('li');
      li.textContent = `line ${err.line}: ${err.reason}`;
      ul.appendChild(li);
    }
    preview.appendChild(ul);
  }
  el('importAdd').disabled = result.cards.length === 0;
  el('importAdd').dataset.count = String(result.cards.length);
}

function addImportedCards() {
  const text = el('importText').value;
  const result = parseDeck(text);
  if (!result.cards.length) return;
  const t = now();
  let added = 0;
  for (const c of result.cards) {
    db.cards.push(newCard(dialogDeckId, c.front, c.back, c.tags, t + added));
    added += 1;
  }
  saveDb();
  el('importDialog').close();
  renderDecks();
  toast(`Added ${added} card${added === 1 ? '' : 's'}.`);
}

function openRename(deckId) {
  dialogDeckId = deckId;
  el('renameInput').value = deckById(deckId).name;
  el('renameDialog').showModal();
  el('renameInput').select();
}

function applyRename() {
  const deck = deckById(dialogDeckId);
  const name = el('renameInput').value.trim();
  if (deck && name) {
    deck.name = name;
    saveDb();
    renderDecks();
  }
}

function openDelete(deckId) {
  const deck = deckById(deckId);
  dialogDeckId = deckId;
  const count = cardsOf(deckId).length;
  el('confirmTitle').textContent = `Delete "${deck.name}"?`;
  el('confirmText').textContent = `This removes the deck and its ${count} card${count === 1 ? '' : 's'} from this browser. Your answer history stays. Export the deck first if you want a copy.`;
  el('confirmDialog').showModal();
}

function applyDelete() {
  db.cards = db.cards.filter((c) => c.deckId !== dialogDeckId);
  db.decks = db.decks.filter((d) => d.id !== dialogDeckId);
  saveDb();
  renderDecks();
}

// ---------- backup ----------

function exportBackup() {
  const stamp = new Date().toISOString().slice(0, 10);
  download(`drillfold-backup-${stamp}.json`, JSON.stringify(db, null, 2), 'application/json');
  el('backupStatus').textContent = `Saved ${db.cards.length} cards from ${db.decks.length} decks.`;
}

async function restoreBackup(file) {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.decks) || !Array.isArray(parsed.cards)) {
      el('backupStatus').textContent = 'That file is not a lumio flash backup.';
      return;
    }
    const ok = window.confirm(`Replace the ${db.cards.length} cards in this browser with ${parsed.cards.length} from the file?`);
    if (!ok) return;
    db = { ...emptyDb(), ...parsed, settings: { ...emptyDb().settings, ...(parsed.settings || {}) } };
    saveDb();
    applyTheme();
    renderDecks();
    renderStats();
    el('backupStatus').textContent = `Restored ${db.cards.length} cards from ${db.decks.length} decks.`;
  } catch (err) {
    el('backupStatus').textContent = 'Could not read that file.';
    console.warn(err);
  }
}

// ---------- theme and wiring ----------

function applyTheme() {
  document.documentElement.dataset.theme = db.settings.theme === 'light' ? 'light' : 'dark';
}

function addSampleDeck() {
  const t = now();
  const deck = { id: uid('d'), name: SAMPLE_DECK.name, created: t };
  db.decks.push(deck);
  SAMPLE_DECK.cards.forEach(([front, back], i) => {
    db.cards.push(newCard(deck.id, front, back, ['sample'], t + i));
  });
  saveDb();
  renderDecks();
  toast('Sample deck added. Press Study on it.');
}

function wire() {
  el('newDeckForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = el('newDeckName');
    const name = input.value.trim();
    if (!name) return;
    db.decks.push({ id: uid('d'), name, created: now() });
    input.value = '';
    saveDb();
    renderDecks();
  });

  el('sampleBtn').addEventListener('click', addSampleDeck);
  el('themeBtn').addEventListener('click', () => {
    db.settings.theme = db.settings.theme === 'light' ? 'dark' : 'light';
    applyTheme();
    saveDb();
  });
  el('backupBtn').addEventListener('click', () => { el('backupStatus').textContent = ''; el('backupDialog').showModal(); });
  el('exportJson').addEventListener('click', exportBackup);
  el('restoreFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) restoreBackup(file);
    e.target.value = '';
  });

  el('showBtn').addEventListener('click', reveal);
  el('grades').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-grade]');
    if (btn) answer(btn.dataset.grade);
  });
  el('undoBtn').addEventListener('click', undo);
  el('quitStudy').addEventListener('click', quitStudy);
  el('doneBack').addEventListener('click', quitStudy);
  el('doneCram').addEventListener('click', () => {
    if (lastDeckId) startStudy(lastDeckId, { cram: true });
  });

  el('statsBtn').addEventListener('click', () => {
    if (el('viewStats').hidden) { renderStats(); show('viewStats'); } else { show('viewDecks'); renderDecks(); }
  });
  el('statsBack').addEventListener('click', () => { show('viewDecks'); renderDecks(); });

  el('importText').addEventListener('input', updateImportPreview);
  el('importFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    el('importText').value = await file.text();
    updateImportPreview();
  });
  el('importPasteSample').addEventListener('click', () => {
    el('importText').value = 'Front\tBack\tTags\nKVL\tSum of voltages around a loop is zero\tcircuits\nKCL\tCurrent into a node equals current out\tcircuits';
    updateImportPreview();
  });
  el('importDialog').addEventListener('close', () => {
    if (el('importDialog').returnValue === 'add') addImportedCards();
  });
  el('renameDialog').addEventListener('close', () => {
    if (el('renameDialog').returnValue === 'save') applyRename();
  });
  el('confirmDialog').addEventListener('close', () => {
    if (el('confirmDialog').returnValue === 'yes') applyDelete();
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (typing) return;
    if (el('viewStudy').hidden) return;
    if (e.key === ' ' || e.key === 'Enter') {
      if (!session || !session.revealed) { e.preventDefault(); reveal(); }
      return;
    }
    if (session && session.revealed && ['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      answer(['again', 'hard', 'good', 'easy'][Number(e.key) - 1]);
      return;
    }
    if (e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); return; }
    if (e.key === 'Escape') { e.preventDefault(); quitStudy(); }
  });
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline cache not available:', err));
  });
}

applyTheme();
wire();
renderDecks();
renderStats();
if (!db.decks.length) show('viewDecks');
