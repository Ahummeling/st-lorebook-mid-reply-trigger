/**
 * Mid-Reply Lorebook Trigger.
 *
 * SillyTavern scans the lorebooks once, before it sends the prompt. When the bot names a subject
 * in its own Reply, the entry for that subject loads only on the next turn. This extension watches
 * the streamed Reply. On a Late match it stops the Reply, cuts it to just after the keyword, and
 * continues it: a Resume. The lorebook scan of that continue sees the keyword and loads the entry.
 */

import {
    is_send_press,
    isStreamingEnabled,
    main_api,
    saveChatConditional,
    streamingProcessor,
    syncMesToSwipe,
    updateMessageBlock,
} from '../../../../script.js';
import {getCharaFilename, waitUntilCondition} from '../../../utils.js';
import {getWorldInfoSettings} from '../../../world-info.js';
import {compileCandidates, entryId, findLateMatch, getCandidates} from './src/late-match.js';
import {cutReply, Reply} from './src/reply.js';
import {getSettings, initSettingsPanel, refreshProblem} from './src/settings.js';

const LOG_PREFIX = '[MidReplyTrigger]';
const WATCHED_TYPES = new Set(['normal', 'swipe', 'regenerate', 'continue']);
// Text from before the generation, so that a keyword can start there and end in the new text.
const CONTEXT_CHARS = 80;
const SCAN_INTERVAL_MS = 100;
const SETTLE_TIMEOUT_MS = 15_000;
const SETTLE_POLL_MS = 50;

/**
 * @typedef {import('./src/late-match.js').LoreEntry} LoreEntry
 * @typedef {import('./src/late-match.js').CompiledKey} CompiledKey
 *
 * @typedef {object} Generation One watched generation of the Reply.
 * @property {number} contentFrom Where the new text starts in the content of the message.
 * @property {number} reasoningFrom Where the new text starts in the reasoning of the message.
 * @property {string} context The end of the message from before this generation.
 * @property {CompiledKey[]|null} compiled The keys of the candidates, or null when they must be compiled again.
 * @property {number} lastScan
 * @property {boolean} isResume
 * @property {Stop|null} expected The stop that caused this Resume, until the lorebook scan is done.
 *
 * @typedef {object} Stop A stop for a Late match, from the stop until the Resume starts.
 * @property {string} id
 * @property {string} name
 * @property {CompiledKey[]} compiled
 * @property {{contentFrom: number, reasoningFrom: number}} from
 */

/** @type {LoreEntry[]} The entries of the last lorebook scan. */
let loadedEntries = [];
/** @type {Reply|null} */
let reply = null;
/** @type {Generation|null} */
let generation = null;
/** @type {Stop|null} */
let pendingStop = null;
let ownStopEvents = 0;
let resumeStarting = false;
/** @type {string|null} The text in the chat input, kept aside while a Resume starts. */
let keptInput = null;

/**
 * Called by SillyTavern after it reads the chat input and before it scans the lorebooks.
 * @param {unknown} _chat
 * @param {number} _contextSize
 * @param {unknown} _abort
 * @param {string} type
 */
globalThis.MidReplyTrigger_interceptor = function (_chat, _contextSize, _abort, type) {
    if (type === 'continue' && generation?.isResume) {
        restoreInput();
    }
};

function onGenerationStarted(type, options, dryRun) {
    if (dryRun || type === 'quiet') {
        return;
    }
    if (resumeStarting) {
        resumeStarting = false;
        generation = startGeneration('continue', true);
        generation.expected = pendingStop;
        pendingStop = null;
        return;
    }
    pendingStop = null;
    reply = shouldWatch(type ?? 'normal', options) ? new Reply(getSettings().maxResumes) : null;
    generation = reply ? startGeneration(type ?? 'normal', false) : null;
}

/**
 * @param {string} type
 * @param {{quiet_prompt?: string}} [options]
 * @returns {boolean}
 */
function shouldWatch(type, options) {
    return getSettings().enabled
        && WATCHED_TYPES.has(type)
        && !options?.quiet_prompt
        && main_api === 'textgenerationwebui'
        && isStreamingEnabled()
        && !SillyTavern.getContext().groupId;
}

/**
 * @param {string} type
 * @param {boolean} isResume
 * @returns {Generation}
 */
function startGeneration(type, isResume) {
    const {chat} = SillyTavern.getContext();
    const last = chat[chat.length - 1];
    const base = {compiled: null, lastScan: 0, isResume, expected: null};
    if (type !== 'continue' || !last || last.is_user) {
        return {...base, contentFrom: 0, reasoningFrom: 0, context: ''};
    }
    const content = last.mes ?? '';
    const reasoning = last.extra?.reasoning ?? '';
    return {
        ...base,
        contentFrom: content.length,
        reasoningFrom: reasoning.length,
        context: (content || reasoning).slice(-CONTEXT_CHARS),
    };
}

function onEntriesLoaded(lore) {
    loadedEntries = [
        ...(lore?.globalLore ?? []),
        ...(lore?.characterLore ?? []),
        ...(lore?.chatLore ?? []),
        ...(lore?.personaLore ?? []),
    ];
    if (generation) {
        generation.compiled = null;
    }
}

/**
 * @param {LoreEntry[]} entries The entries SillyTavern activated for this generation.
 */
function onWorldInfoActivated(entries) {
    if (!generation || !reply) {
        return;
    }
    const ids = entries.map(entryId);
    reply.addActive(ids);
    generation.compiled = null;

    const expected = generation.expected;
    generation.expected = null;
    if (!expected) {
        return;
    }
    if (ids.includes(expected.id)) {
        console.info(`${LOG_PREFIX} Loaded lorebook entry: ${expected.name}`);
        if (getSettings().showToasts) {
            toastr.info(`Loaded lorebook entry: ${expected.name}`, '', {timeOut: 2500});
        }
    } else {
        console.info(`${LOG_PREFIX} SillyTavern did not load ${expected.name} on the resume (secondary keys, trigger chance or budget).`);
    }
}

/**
 * @param {string} text All text of this generation so far.
 */
function onStreamToken(text) {
    if (!generation || !reply || pendingStop || !reply.canResume) {
        return;
    }
    const now = Date.now();
    if (now - generation.lastScan < SCAN_INTERVAL_MS) {
        return;
    }
    generation.lastScan = now;
    generation.compiled ??= compileForReply(reply);

    const match = findLateMatch(generation.context + text, generation.compiled, {from: generation.context.length});
    if (!match) {
        return;
    }
    const id = entryId(match.entry);
    const stop = {
        id,
        name: match.entry.comment || match.key,
        compiled: generation.compiled.filter(compiled => compiled.entry === match.entry),
        from: {contentFrom: generation.contentFrom, reasoningFrom: generation.reasoningFrom},
    };
    reply.addResume(id);
    pendingStop = stop;
    console.info(`${LOG_PREFIX} Late match "${match.key}" for ${stop.name}: stopping to resume.`);
    ownStopEvents++;
    SillyTavern.getContext().stopGeneration();
    void resumeAfterStop(stop);
}

/**
 * @param {Reply} forReply
 * @returns {CompiledKey[]}
 */
function compileForReply(forReply) {
    const context = SillyTavern.getContext();
    const character = context.characters?.[context.characterId];
    const tags = character ? context.tagMap?.[character.avatar] : null;
    const candidates = getCandidates(loadedEntries, {
        activeIds: forReply.activeIds,
        resumedIds: forReply.resumedIds,
        characterFileName: character ? getCharaFilename(context.characterId) : null,
        characterTagIds: Array.isArray(tags) ? tags : null,
    });
    const worldInfo = getWorldInfoSettings();
    return compileCandidates(candidates, {
        caseSensitive: Boolean(worldInfo.world_info_case_sensitive),
        matchWholeWords: Boolean(worldInfo.world_info_match_whole_words),
        substitute: key => context.substituteParams(key),
    });
}

function onGenerationStopped() {
    if (ownStopEvents > 0) {
        ownStopEvents--;
        return;
    }
    // The user pressed Stop: no Resume, and the rest of this Reply is not watched.
    pendingStop = null;
    generation = null;
    reply = null;
}

function onChatChanged() {
    pendingStop = null;
    generation = null;
    reply = null;
    resumeStarting = false;
    restoreInput();
}

/**
 * @param {Stop} stop
 */
async function resumeAfterStop(stop) {
    try {
        // The stopped generation still saves the message. Wait until it is done.
        await waitUntilCondition(() => !is_send_press && streamingProcessor === null, SETTLE_TIMEOUT_MS, SETTLE_POLL_MS);
    } catch {
        console.warn(`${LOG_PREFIX} The stopped reply did not finish in time. No resume.`);
        if (pendingStop === stop) {
            pendingStop = null;
        }
        return;
    }
    if (pendingStop !== stop) {
        return;
    }

    const context = SillyTavern.getContext();
    const messageId = context.chat.length - 1;
    const message = context.chat[messageId];
    if (!message || message.is_user || message.is_system) {
        pendingStop = null;
        return;
    }
    await cutMessage(messageId, message, stop);

    if (pendingStop !== stop || is_send_press) {
        return;
    }
    keepInput();
    resumeStarting = true;
    try {
        await context.generate('continue', {automatic_trigger: true});
    } catch (error) {
        console.error(`${LOG_PREFIX} The resume failed.`, error);
    } finally {
        resumeStarting = false;
        restoreInput();
    }
}

/**
 * @param {number} messageId
 * @param {any} message
 * @param {Stop} stop
 */
async function cutMessage(messageId, message, stop) {
    const parts = {reasoning: message.extra?.reasoning ?? '', content: message.mes ?? ''};
    const cut = cutReply(parts, stop.from, stop.compiled);
    if (!cut || (cut.content === parts.content && cut.reasoning === parts.reasoning)) {
        return;
    }
    message.mes = cut.content;
    if (message.extra && cut.reasoning !== parts.reasoning) {
        message.extra.reasoning = cut.reasoning;
    }
    syncMesToSwipe(messageId);
    updateMessageBlock(messageId, message);
    await saveChatConditional();
}

/**
 * SillyTavern empties the chat input when a continue starts, and drops its text for an
 * automatic continue. Keep the text aside so a Resume does not lose what the user is typing.
 */
function keepInput() {
    const input = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('send_textarea'));
    if (!input || !input.value) {
        return;
    }
    keptInput = input.value;
    input.value = '';
    input.dispatchEvent(new Event('input', {bubbles: true}));
}

function restoreInput() {
    const input = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('send_textarea'));
    if (keptInput === null || !input) {
        return;
    }
    input.value = keptInput + input.value;
    keptInput = null;
    input.dispatchEvent(new Event('input', {bubbles: true}));
}

function init() {
    const {eventSource, eventTypes} = SillyTavern.getContext();
    initSettingsPanel();
    eventSource.on(eventTypes.GENERATION_STARTED, onGenerationStarted);
    eventSource.on(eventTypes.WORLDINFO_ENTRIES_LOADED, onEntriesLoaded);
    eventSource.on(eventTypes.WORLD_INFO_ACTIVATED, onWorldInfoActivated);
    eventSource.on(eventTypes.STREAM_TOKEN_RECEIVED, onStreamToken);
    eventSource.on(eventTypes.GENERATION_STOPPED, onGenerationStopped);
    eventSource.on(eventTypes.CHAT_CHANGED, onChatChanged);
    eventSource.on(eventTypes.MAIN_API_CHANGED, refreshProblem);
    eventSource.on(eventTypes.SETTINGS_UPDATED, refreshProblem);
}

init();
