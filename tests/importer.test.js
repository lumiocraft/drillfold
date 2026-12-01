import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeck, exportDeck, splitLine } from '../src/importer.js';

test('tab separated text with a header row imports cleanly', () => {
  const r = parseDeck('Front\tBack\tTags\nOhm law\tV = IR\tcircuits\nKVL\tSum of voltages zero\tcircuits');
  assert.equal(r.header, true);
  assert.equal(r.delimiter, '\t');
  assert.equal(r.cards.length, 2);
  assert.deepEqual(r.cards[0], { front: 'Ohm law', back: 'V = IR', tags: ['circuits'] });
  assert.equal(r.errors.length, 0);
});

test('comma separated text without a header imports cleanly', () => {
  const r = parseDeck('Mitochondria,Powerhouse of the cell\nNucleus,Stores DNA');
  assert.equal(r.delimiter, ',');
  assert.equal(r.header, false);
  assert.equal(r.cards.length, 2);
});

test('semicolon separated text is detected', () => {
  const r = parseDeck('Volt;Unit of potential\nAmpere;Unit of current');
  assert.equal(r.delimiter, ';');
  assert.equal(r.cards.length, 2);
});

test('quoted fields keep their delimiter and escaped quotes', () => {
  const r = parseDeck('"Newton, Isaac","Force = mass, times acceleration"\n"Say ""hi""",Greeting');
  assert.equal(r.cards.length, 2);
  assert.equal(r.cards[0].front, 'Newton, Isaac');
  assert.equal(r.cards[0].back, 'Force = mass, times acceleration');
  assert.equal(r.cards[1].front, 'Say "hi"');
});

test('a byte order mark and windows line endings do not break the first row', () => {
  const r = parseDeck('\uFEFFFront\tBack\r\nA\tB\r\n');
  assert.equal(r.header, true);
  assert.deepEqual(r.cards, [{ front: 'A', back: 'B', tags: [] }]);
});

test('header detection accepts question/answer and rejects data as a header', () => {
  assert.equal(parseDeck('Question\tAnswer\nA\tB').header, true);
  assert.equal(parseDeck('Term\tDefinition\nA\tB').header, true);
  assert.equal(parseDeck('Voltage\tPotential difference\nA\tB').header, false);
});

test('blank lines are skipped without being reported as errors', () => {
  const r = parseDeck('A\tB\n\n\nC\tD\n');
  assert.equal(r.cards.length, 2);
  assert.equal(r.errors.length, 0);
});

test('a missing back is reported with its line number and skipped', () => {
  const r = parseDeck('A\tB\nC\t\nD\tE');
  assert.equal(r.cards.length, 2);
  assert.deepEqual(r.errors, [{ line: 2, reason: 'missing back' }]);
});

test('a missing front is reported and skipped', () => {
  const r = parseDeck('A\tB\n\tOnly back');
  assert.deepEqual(r.errors, [{ line: 2, reason: 'missing front' }]);
});

test('duplicate fronts inside one import are dropped and counted', () => {
  const r = parseDeck('Same\tone\nsame\ttwo\nOther\tthree');
  assert.equal(r.cards.length, 2);
  assert.equal(r.duplicates, 1);
});

test('tags split on commas and semicolons', () => {
  const r = parseDeck('A\tB\tcircuits, ohms;exam');
  assert.deepEqual(r.cards[0].tags, ['circuits', 'ohms', 'exam']);
});

test('empty input returns an empty result instead of throwing', () => {
  const r = parseDeck('   \n\n');
  assert.deepEqual(r.cards, []);
  assert.equal(r.lineCount, 0);
});

test('splitLine handles a quoted field containing the delimiter', () => {
  assert.deepEqual(splitLine('"a,b",c', ','), ['a,b', 'c']);
});

test('exportDeck writes a header and round trips through parseDeck', () => {
  const cards = [
    { front: 'Newton, Isaac', back: 'F = ma', tags: ['mechanics', 'exam'] },
    { front: 'Plain', back: 'Answer', tags: [] },
  ];
  const text = exportDeck(cards);
  assert.ok(text.startsWith('Front\tBack\tTags'));
  const back = parseDeck(text);
  assert.equal(back.header, true);
  assert.equal(back.cards.length, 2);
  assert.equal(back.cards[0].front, 'Newton, Isaac');
  assert.equal(back.cards[0].back, 'F = ma');
  assert.deepEqual(back.cards[0].tags, ['mechanics', 'exam']);
});

test('exportDeck can use commas for spreadsheets', () => {
  const text = exportDeck([{ front: 'a,b', back: 'c', tags: [] }], ',');
  assert.ok(text.includes('"a,b",c,'));
});
