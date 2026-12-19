import assert from 'node:assert/strict';
import test from 'node:test';
import {compileCandidates, entryId, findLateMatch, getCandidates} from '../src/late-match.js';

const entry = (uid, key, extra = {}) => ({uid, world: 'Pokedex', key, content: `About ${key[0]}`, ...extra});
const none = {activeIds: new Set(), resumedIds: new Set()};
const settings = {caseSensitive: false, matchWholeWords: true};

test('entryId combines the lorebook and the uid', () => {
    assert.equal(entryId(entry(4, ['Eevee'])), 'Pokedex.4');
});

test('getCandidates keeps a normal entry', () => {
    assert.equal(getCandidates([entry(1, ['Pikachu'])], none).length, 1);
});

test('getCandidates leaves out entries that cannot cause a Late match', () => {
    const entries = [
        entry(1, ['Pikachu'], {disable: true}),
        entry(2, ['Eevee'], {constant: true}),
        entry(3, ['Ditto'], {delayUntilRecursion: 1}),
        entry(4, []),
        entry(5, ['  ']),
        entry(6, ['Mew'], {triggers: ['normal', 'swipe']}),
        entry(7, ['Onix'], {content: '@@dont_activate\nA rock snake'}),
        entry(8, ['Abra'], {scanDepth: 0}),
    ];
    assert.deepEqual(getCandidates(entries, none), []);
});

test('getCandidates keeps an entry whose triggers include continue', () => {
    assert.equal(getCandidates([entry(1, ['Mew'], {triggers: ['normal', 'continue']})], none).length, 1);
});

test('getCandidates leaves out active entries and entries that already caused a Resume', () => {
    const entries = [entry(1, ['Pikachu']), entry(2, ['Eevee']), entry(3, ['Ditto'])];
    const ids = getCandidates(entries, {activeIds: new Set(['Pokedex.1']), resumedIds: new Set(['Pokedex.2'])}).map(entryId);
    assert.deepEqual(ids, ['Pokedex.3']);
});

test('getCandidates follows the character filter by name', () => {
    const only = entry(1, ['Pikachu'], {characterFilter: {isExclude: false, names: ['Ash'], tags: []}});
    const except = entry(2, ['Eevee'], {characterFilter: {isExclude: true, names: ['Ash'], tags: []}});
    const forAsh = getCandidates([only, except], {...none, characterFileName: 'Ash'}).map(entryId);
    const forMisty = getCandidates([only, except], {...none, characterFileName: 'Misty'}).map(entryId);
    assert.deepEqual(forAsh, ['Pokedex.1']);
    assert.deepEqual(forMisty, ['Pokedex.2']);
});

test('getCandidates follows the character filter by tag when the tags are known', () => {
    const tagged = entry(1, ['Pikachu'], {characterFilter: {isExclude: false, names: [], tags: ['t1']}});
    assert.deepEqual(getCandidates([tagged], {...none, characterTagIds: ['t2']}), []);
    assert.equal(getCandidates([tagged], {...none, characterTagIds: ['t1']}).length, 1);
    assert.equal(getCandidates([tagged], {...none, characterTagIds: null}).length, 1);
});

test('getCandidates reads decorators only at the start of the content', () => {
    const late = entry(1, ['Onix'], {content: 'A rock snake\n@@dont_activate'});
    const escaped = entry(2, ['Abra'], {content: '@@@dont_activate\nPsychic'});
    assert.deepEqual(getCandidates([late, escaped], none).map(entryId), ['Pokedex.1', 'Pokedex.2']);
});

test('findLateMatch finds a keyword once the word is complete', () => {
    const compiled = compileCandidates([entry(1, ['Pikachu'])], settings);
    assert.equal(findLateMatch('A wild Pikachu', compiled), null);
    assert.equal(findLateMatch('A wild Pikachu ', compiled).cutIndex, 14);
});

test('findLateMatch accepts a keyword at the very end when the text is final', () => {
    const compiled = compileCandidates([entry(1, ['Pikachu'])], settings);
    assert.equal(findLateMatch('A wild Pikachu', compiled, {isFinal: true}).cutIndex, 14);
});

test('findLateMatch cuts at the end of the word when the key is part of a word', () => {
    const compiled = compileCandidates([entry(1, ['pika'])], {caseSensitive: false, matchWholeWords: false});
    assert.equal(findLateMatch('A wild Pikach', compiled), null);
    assert.equal(findLateMatch('A wild Pikachu!', compiled).cutIndex, 14);
});

test('findLateMatch treats accented letters as part of a word', () => {
    const compiled = compileCandidates([entry(1, ['Flab'])], {caseSensitive: false, matchWholeWords: false});
    assert.equal(findLateMatch('A Flabébé appears', compiled).cutIndex, 9);
});

test('findLateMatch returns the earliest Late match of all candidates', () => {
    const compiled = compileCandidates([entry(1, ['Eevee']), entry(2, ['Pikachu'])], settings);
    const match = findLateMatch('Pikachu and Eevee play.', compiled);
    assert.equal(match.entry.uid, 2);
    assert.equal(match.key, 'Pikachu');
    assert.equal(match.start, 0);
    assert.equal(match.cutIndex, 7);
});

test('findLateMatch ignores matches that end before the new text', () => {
    const compiled = compileCandidates([entry(1, ['Pikachu'])], settings);
    assert.equal(findLateMatch('Pikachu ran. It', compiled, {from: 12}), null);
    assert.equal(findLateMatch('Pikachu ran. Pikachu!', compiled, {from: 12}).start, 13);
});

test('findLateMatch finds a keyword that starts in the context before the new text', () => {
    const compiled = compileCandidates([entry(1, ['Pikachu'])], settings);
    assert.equal(findLateMatch('wild Pikachu,', compiled, {from: 9}).cutIndex, 12);
});

test('compileCandidates uses the entry options before the global ones', () => {
    const strict = entry(1, ['Pikachu'], {caseSensitive: true});
    assert.equal(findLateMatch('pikachu!', compileCandidates([strict], settings)), null);
    const loose = entry(2, ['Pika'], {matchWholeWords: false});
    assert.equal(findLateMatch('Pikachu!', compileCandidates([loose], settings)).cutIndex, 7);
});

test('compileCandidates replaces macros in keys and trims them', () => {
    const compiled = compileCandidates([entry(1, [' {{char}} '])], {...settings, substitute: key => key.replace('{{char}}', 'Ash')});
    assert.equal(findLateMatch('Ash waves.', compiled).key, 'Ash');
});
