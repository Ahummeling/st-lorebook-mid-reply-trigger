import assert from 'node:assert/strict';
import test from 'node:test';
import {compileCandidates} from '../src/late-match.js';
import {Reply, cutReply} from '../src/reply.js';

test('a Reply allows Resumes up to its maximum', () => {
    const reply = new Reply(2);
    assert.equal(reply.canResume, true);
    reply.addResume('Pokedex.1');
    reply.addResume('Pokedex.2');
    assert.equal(reply.canResume, false);
    assert.deepEqual([...reply.resumedIds], ['Pokedex.1', 'Pokedex.2']);
});

test('a Reply with a maximum of 0 never resumes', () => {
    assert.equal(new Reply(0).canResume, false);
});

test('a Reply collects the active entries of all its generations', () => {
    const reply = new Reply(3);
    reply.addActive(['Pokedex.1']);
    reply.addActive(['Pokedex.2', 'Pokedex.1']);
    assert.deepEqual([...reply.activeIds], ['Pokedex.1', 'Pokedex.2']);
});

const pikachu = compileCandidates([{uid: 1, world: 'Pokedex', key: ['Pikachu']}], {caseSensitive: false, matchWholeWords: true});
const start = {reasoningFrom: 0, contentFrom: 0};

test('cutReply cuts the content to just after the keyword', () => {
    const cut = cutReply({reasoning: '', content: 'A wild Pikachu, the fire type'}, start, pikachu);
    assert.deepEqual(cut, {reasoning: '', content: 'A wild Pikachu'});
});

test('cutReply cuts a keyword at the very end of the content', () => {
    assert.deepEqual(cutReply({reasoning: '', content: 'A wild Pikachu'}, start, pikachu), {reasoning: '', content: 'A wild Pikachu'});
});

test('cutReply cuts in the reasoning and drops the content', () => {
    const cut = cutReply({reasoning: 'Maybe Pikachu shows up. Then', content: 'A wild'}, start, pikachu);
    assert.deepEqual(cut, {reasoning: 'Maybe Pikachu', content: ''});
});

test('cutReply only looks at the text of this generation', () => {
    const parts = {reasoning: 'Pikachu was here.', content: 'Pikachu left. Then Pikachu came back.'};
    const cut = cutReply(parts, {reasoningFrom: 17, contentFrom: 14}, pikachu);
    assert.deepEqual(cut, {reasoning: 'Pikachu was here.', content: 'Pikachu left. Then Pikachu'});
});

test('cutReply returns null when the keyword is not in the new text', () => {
    assert.equal(cutReply({reasoning: '', content: 'Pikachu left.'}, {reasoningFrom: 0, contentFrom: 13}, pikachu), null);
});
