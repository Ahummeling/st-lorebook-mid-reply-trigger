/**
 * The state of one Reply, and the cut that comes before a Resume.
 */

import {findLateMatch} from './late-match.js';

/**
 * A Reply starts when the user starts a generation, and continues through its Resumes.
 */
export class Reply {
    /**
     * @param {number} maxResumes
     */
    constructor(maxResumes) {
        this.maxResumes = maxResumes;
        /** @type {Set<string>} Entries that were active for a generation of this Reply. */
        this.activeIds = new Set();
        /** @type {Set<string>} Entries that caused a Resume of this Reply. */
        this.resumedIds = new Set();
        this.resumes = 0;
    }

    get canResume() {
        return this.resumes < this.maxResumes;
    }

    /**
     * @param {Iterable<string>} ids
     */
    addActive(ids) {
        for (const id of ids) {
            this.activeIds.add(id);
        }
    }

    /**
     * @param {string} id The entry that caused the Resume.
     */
    addResume(id) {
        this.resumes++;
        this.resumedIds.add(id);
    }
}

/**
 * Cuts a stopped Reply back to just after the first Late match in the text of the current generation.
 * The reasoning comes before the content, so a match in the reasoning also removes the content.
 * @param {{reasoning: string, content: string}} parts The Reply as SillyTavern saved it after the stop.
 * @param {{reasoningFrom: number, contentFrom: number}} from Where the text of the current generation starts.
 * @param {import('./late-match.js').CompiledKey[]} compiled The keys of the entry that caused the stop.
 * @returns {{reasoning: string, content: string}|null} The cut Reply, or null when no match is found.
 */
export function cutReply({reasoning, content}, {reasoningFrom, contentFrom}, compiled) {
    const inReasoning = findLateMatch(reasoning, compiled, {from: reasoningFrom, isFinal: true});
    if (inReasoning) {
        return {reasoning: reasoning.slice(0, inReasoning.cutIndex), content: ''};
    }
    const inContent = findLateMatch(content, compiled, {from: contentFrom, isFinal: true});
    if (inContent) {
        return {reasoning, content: content.slice(0, inContent.cutIndex)};
    }
    return null;
}
