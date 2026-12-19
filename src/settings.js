/**
 * The settings of the extension and its panel in the Extensions menu.
 */

import {isStreamingEnabled, main_api} from '../../../../../script.js';

const MODULE = 'midReplyTrigger';
const DEFAULTS = Object.freeze({enabled: true, maxResumes: 3, showToasts: true});
const MAX_RESUMES_LIMIT = 10;

/**
 * @typedef {{enabled: boolean, maxResumes: number, showToasts: boolean}} Settings
 */

/**
 * @returns {Settings}
 */
export function getSettings() {
    const {extensionSettings} = SillyTavern.getContext();
    if (!extensionSettings[MODULE]) {
        extensionSettings[MODULE] = {...DEFAULTS};
    }
    return extensionSettings[MODULE];
}

/**
 * @returns {string} Why the extension cannot work now, or an empty string when it can.
 */
export function getProblem() {
    if (main_api !== 'textgenerationwebui') {
        return 'This extension works only with the Text Completion API.';
    }
    if (!isStreamingEnabled()) {
        return 'Turn on "Streaming" in the AI Response Configuration panel (the left-most icon). Without it this extension does nothing.';
    }
    return '';
}

export function refreshProblem() {
    const element = document.getElementById('mrlt_problem');
    if (!element) {
        return;
    }
    const problem = getProblem();
    element.textContent = problem;
    element.hidden = !problem;
}

export function initSettingsPanel() {
    const settings = getSettings();
    const {saveSettingsDebounced} = SillyTavern.getContext();
    Object.assign(settings, {...DEFAULTS, ...settings});

    const panel = document.createElement('div');
    panel.className = 'mrlt-settings';
    panel.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Mid-Reply Lorebook Trigger</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <p id="mrlt_problem" class="mrlt-problem" hidden></p>
                <label class="checkbox_label" for="mrlt_enabled">
                    <input type="checkbox" id="mrlt_enabled">
                    <span>Enabled</span>
                </label>
                <label for="mrlt_max_resumes">Max resumes per reply</label>
                <input type="number" id="mrlt_max_resumes" class="text_pole" min="0" max="${MAX_RESUMES_LIMIT}" step="1">
                <label class="checkbox_label" for="mrlt_show_toasts">
                    <input type="checkbox" id="mrlt_show_toasts">
                    <span>Show toasts</span>
                </label>
                <small>When the bot names a lorebook entry that is not loaded yet, the reply stops,
                and continues right away with that entry loaded.</small>
            </div>
        </div>`;
    document.getElementById('extensions_settings2')?.append(panel);

    const enabled = /** @type {HTMLInputElement} */ (panel.querySelector('#mrlt_enabled'));
    const maxResumes = /** @type {HTMLInputElement} */ (panel.querySelector('#mrlt_max_resumes'));
    const showToasts = /** @type {HTMLInputElement} */ (panel.querySelector('#mrlt_show_toasts'));
    enabled.checked = settings.enabled;
    maxResumes.value = String(settings.maxResumes);
    showToasts.checked = settings.showToasts;

    enabled.addEventListener('change', () => {
        settings.enabled = enabled.checked;
        saveSettingsDebounced();
    });
    maxResumes.addEventListener('change', () => {
        const value = Math.round(Number(maxResumes.value));
        settings.maxResumes = Number.isFinite(value) ? Math.min(Math.max(value, 0), MAX_RESUMES_LIMIT) : DEFAULTS.maxResumes;
        maxResumes.value = String(settings.maxResumes);
        saveSettingsDebounced();
    });
    showToasts.addEventListener('change', () => {
        settings.showToasts = showToasts.checked;
        saveSettingsDebounced();
    });

    panel.querySelector('.inline-drawer-toggle')?.addEventListener('click', refreshProblem);
    document.getElementById('streaming_textgenerationwebui')?.addEventListener('change', refreshProblem);
    refreshProblem();
}
