/**
 * Finds a Late match: a keyword of a lorebook entry that is not active for the Reply,
 * in the text of that Reply.
 */

import {compileKey} from './matcher.js';

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/**
 * @typedef {object} LoreEntry A lorebook entry as SillyTavern loads it for a chat.
 * @property {number} uid
 * @property {string} world
 * @property {string[]} key
 * @property {string} [content]
 * @property {boolean} [disable]
 * @property {boolean} [constant]
 * @property {boolean|number} [delayUntilRecursion]
 * @property {string[]} [triggers]
 * @property {number|null} [scanDepth]
 * @property {boolean|null} [caseSensitive]
 * @property {boolean|null} [matchWholeWords]
 * @property {{isExclude: boolean, names?: string[], tags?: string[]}} [characterFilter]
 *
 * @typedef {{entry: LoreEntry, key: string, find: (text: string) => import('./matcher.js').KeyMatch[]}} CompiledKey
 * @typedef {{entry: LoreEntry, key: string, start: number, end: number, cutIndex: number}} LateMatch
 */

/**
 * @param {LoreEntry} entry
 * @returns {string}
 */
export const entryId = entry => `${entry.world}.${entry.uid}`;

/**
 * Returns the entries that can cause a Late match. These entries are not active for the Reply,
 * did not cause a Resume in it yet, and SillyTavern can load them on a Resume.
 * @param {LoreEntry[]} entries
 * @param {object} state
 * @param {Set<string>} state.activeIds Entries that are active for the Reply.
 * @param {Set<string>} state.resumedIds Entries that already caused a Resume in the Reply.
 * @param {string|null} [state.characterFileName] The file name of the character, without extension.
 * @param {string[]|null} [state.characterTagIds] The tag ids of the character, or null when unknown.
 * @returns {LoreEntry[]}
 */
export function getCandidates(entries, {activeIds, resumedIds, characterFileName = null, characterTagIds = null}) {
    return entries.filter(entry => {
        if (!entry || entry.disable || entry.constant || entry.delayUntilRecursion || entry.scanDepth === 0) {
            return false;
        }
        if (!Array.isArray(entry.key) || !entry.key.some(key => String(key).trim())) {
            return false;
        }
        const id = entryId(entry);
        if (activeIds.has(id) || resumedIds.has(id)) {
            return false;
        }
        // A Resume is a continue, so an entry limited to other generation types cannot load.
        if (Array.isArray(entry.triggers) && entry.triggers.length > 0 && !entry.triggers.includes('continue')) {
            return false;
        }
        return !isFilteredOut(entry.characterFilter, characterFileName, characterTagIds)
            && !hasDontActivate(entry.content ?? '');
    });
}

/**
 * Compiles the keys of the candidates once, so that a check for each streamed token stays fast.
 * @param {LoreEntry[]} candidates
 * @param {object} settings
 * @param {boolean} settings.caseSensitive The global setting.
 * @param {boolean} settings.matchWholeWords The global setting.
 * @param {(key: string) => string} [settings.substitute] Replaces macros such as {{char}}.
 * @returns {CompiledKey[]}
 */
export function compileCandidates(candidates, {caseSensitive, matchWholeWords, substitute = key => key}) {
    const compiled = [];
    for (const entry of candidates) {
        const options = {
            caseSensitive: entry.caseSensitive ?? caseSensitive,
            matchWholeWords: entry.matchWholeWords ?? matchWholeWords,
        };
        for (const rawKey of entry.key) {
            const key = substitute(String(rawKey)).trim();
            if (key) {
                compiled.push({entry, key, find: compileKey(key, options)});
            }
        }
    }
    return compiled;
}

/**
 * Finds the earliest Late match that ends after `from`. A match counts only when the word
 * it ends in is complete: a non-word character follows it, or `isFinal` says that no more text comes.
 * @param {string} text
 * @param {CompiledKey[]} compiled
 * @param {object} [options]
 * @param {number} [options.from] Matches must end after this index. Text before it is context only.
 * @param {boolean} [options.isFinal] True when the text is complete.
 * @returns {LateMatch|null}
 */
export function findLateMatch(text, compiled, {from = 0, isFinal = false} = {}) {
    let best = null;
    for (const {entry, key, find} of compiled) {
        for (const {start, end} of find(text)) {
            if (end <= from) {
                continue;
            }
            const cutIndex = wordEnd(text, end);
            if (cutIndex >= text.length && !isFinal) {
                continue;
            }
            if (!best || cutIndex < best.cutIndex) {
                best = {entry, key, start, end, cutIndex};
            }
            break;
        }
    }
    return best;
}

/**
 * @param {string} text
 * @param {number} end
 * @returns {number} The end of the word that contains the character before `end`.
 */
function wordEnd(text, end) {
    if (end === 0 || !WORD_CHAR.test(text[end - 1])) {
        return end;
    }
    let index = end;
    while (index < text.length && WORD_CHAR.test(text[index])) {
        index++;
    }
    return index;
}

/**
 * @param {LoreEntry['characterFilter']} filter
 * @param {string|null} fileName
 * @param {string[]|null} tagIds
 * @returns {boolean}
 */
function isFilteredOut(filter, fileName, tagIds) {
    if (!filter) {
        return false;
    }
    if (filter.names?.length) {
        const listed = filter.names.includes(fileName);
        if (filter.isExclude ? listed : !listed) {
            return true;
        }
    }
    if (filter.tags?.length && Array.isArray(tagIds)) {
        const tagged = tagIds.some(tag => filter.tags.includes(tag));
        if (filter.isExclude ? tagged : !tagged) {
            return true;
        }
    }
    return false;
}

/**
 * Decorators are the lines at the start of the content that begin with @@.
 * SillyTavern reads @@@ as an escaped decorator, so we do not count it.
 * @param {string} content
 * @returns {boolean}
 */
function hasDontActivate(content) {
    for (const line of content.split('\n')) {
        if (!line.startsWith('@@')) {
            return false;
        }
        if (line.startsWith('@@dont_activate')) {
            return true;
        }
    }
    return false;
}
