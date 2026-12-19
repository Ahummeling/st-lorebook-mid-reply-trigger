import assert from 'node:assert/strict';
import test from 'node:test';
import {compileKey, parseRegexKey} from '../src/matcher.js';

const plain = {caseSensitive: false, matchWholeWords: false};
const whole = {caseSensitive: false, matchWholeWords: true};

test('parseRegexKey reads /pattern/flags keys', () => {
    assert.equal(parseRegexKey('/pika(chu)?/i').flags, 'i');
    assert.equal(parseRegexKey('/a\\/b/').test('a/b'), true);
});

test('parseRegexKey refuses plain keys, unescaped slashes and bad patterns', () => {
    assert.equal(parseRegexKey('Pikachu'), null);
    assert.equal(parseRegexKey('/a/b/'), null);
    assert.equal(parseRegexKey('/(/'), null);
    assert.equal(parseRegexKey('/abc/x'), null);
});

test('a plain key without whole words matches inside words', () => {
    assert.deepEqual(compileKey('pika', plain)('A wild Pikachu, pika!'), [{start: 7, end: 11}, {start: 16, end: 20}]);
});

test('case sensitivity follows the option', () => {
    assert.deepEqual(compileKey('Pika', {...plain, caseSensitive: true})('pika Pika'), [{start: 5, end: 9}]);
    assert.deepEqual(compileKey('PIKA', plain)('pika'), [{start: 0, end: 4}]);
});

test('a single-word key with whole words needs a boundary on both sides', () => {
    const find = compileKey('Pika', whole);
    assert.deepEqual(find('Pikachu'), []);
    assert.deepEqual(find('Pika!'), [{start: 0, end: 4}]);
    assert.deepEqual(find('a Pika pika.'), [{start: 2, end: 6}, {start: 7, end: 11}]);
});

test('a whole-word key at the very end of the text counts, like in SillyTavern', () => {
    assert.deepEqual(compileKey('Pika', whole)('a wild Pika'), [{start: 7, end: 11}]);
});

test('a multi-word key with whole words matches as plain text', () => {
    assert.deepEqual(compileKey('Team Rocket', whole)('xTeam Rocketx'), [{start: 1, end: 12}]);
});

test('a regex key ignores the case and whole-word options', () => {
    const find = compileKey('/Pika(chu)?/', whole);
    assert.deepEqual(find('pikachu Pikachu Pika'), [{start: 8, end: 15}, {start: 16, end: 20}]);
});

test('a regex key that can match empty text never reports a match', () => {
    assert.deepEqual(compileKey('/x*/', plain)('abc'), []);
});

test('an empty key never matches', () => {
    assert.deepEqual(compileKey('   ', plain)('a b c'), []);
});

test('a compiled key can be used many times', () => {
    const find = compileKey('/pika/g', plain);
    assert.equal(find('pika pika').length, 2);
    assert.equal(find('pika pika').length, 2);
});
