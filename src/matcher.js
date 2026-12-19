/**
 * Finds lorebook keys in a text with the matching rules of SillyTavern.
 * A key written as /pattern/flags is a regular expression. Other keys follow
 * the case-sensitive and whole-word options. This is our own code: see docs/adr/0001-own-key-matcher.md.
 */

const REGEX_KEY = /^\/([\s\S]+?)\/([gimsuy]*)$/;
const UNESCAPED_SLASH = /(^|[^\\])\//;

/**
 * @typedef {{start: number, end: number}} KeyMatch
 * @typedef {{caseSensitive: boolean, matchWholeWords: boolean}} KeyOptions
 */

/**
 * @param {string} key
 * @returns {RegExp|null} The regular expression of a /pattern/flags key, or null for a plain key.
 */
export function parseRegexKey(key) {
    const parts = REGEX_KEY.exec(key);
    if (!parts || UNESCAPED_SLASH.test(parts[1])) {
        return null;
    }
    try {
        return new RegExp(parts[1], parts[2]);
    } catch {
        return null;
    }
}

/**
 * @param {string} key A key that already has its macros replaced.
 * @param {KeyOptions} options
 * @returns {(text: string) => KeyMatch[]} A function that returns all matches of the key, in text order.
 */
export function compileKey(key, {caseSensitive, matchWholeWords}) {
    const regex = parseRegexKey(key);
    if (regex) {
        const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
        const global = new RegExp(regex.source, flags);
        return text => regexMatches(global, text);
    }

    const needle = caseSensitive ? key : key.toLowerCase();
    if (!needle.trim()) {
        return () => [];
    }
    const prepare = text => caseSensitive ? text : text.toLowerCase();

    if (matchWholeWords && needle.split(/\s+/).length === 1) {
        // SillyTavern counts any non-word character, or the start or end of the text, as a boundary.
        const bounded = new RegExp(`(?:^|\\W)(${escapeRegex(needle)})(?=$|\\W)`, 'g');
        return text => regexMatches(bounded, prepare(text), needle.length);
    }
    return text => substringMatches(prepare(text), needle);
}

/**
 * @param {RegExp} regex A regular expression with the g flag.
 * @param {string} text
 * @param {number} [tailLength] When given, the match is only the last tailLength characters of each hit.
 * @returns {KeyMatch[]}
 */
function regexMatches(regex, text, tailLength) {
    const matches = [];
    regex.lastIndex = 0;
    let hit;
    while ((hit = regex.exec(text)) !== null) {
        if (hit[0].length === 0) {
            regex.lastIndex++;
            continue;
        }
        const end = hit.index + hit[0].length;
        matches.push({start: tailLength === undefined ? hit.index : end - tailLength, end});
    }
    return matches;
}

/**
 * @param {string} text
 * @param {string} needle
 * @returns {KeyMatch[]}
 */
function substringMatches(text, needle) {
    const matches = [];
    let start = text.indexOf(needle);
    while (start !== -1) {
        matches.push({start, end: start + needle.length});
        start = text.indexOf(needle, start + needle.length);
    }
    return matches;
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegex(text) {
    return text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
}
