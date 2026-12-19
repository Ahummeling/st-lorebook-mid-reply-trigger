# Own key matcher instead of SillyTavern's lorebook checker

To spot a **Late match** while the **Reply** streams, we check entry keys with our own matcher. It follows SillyTavern's case-sensitivity, whole-word and regex rules. SillyTavern's real lorebook scan on the **Resume** still makes the final decision about which entries load. We did not use SillyTavern's own checker for three reasons. SillyTavern has no side-effect-free "would this entry match?" function. Its matching core (`WorldInfoBuffer.matchKeys`) is not exported. And this repo is MIT-licensed while SillyTavern is AGPL-3.0, so we cannot copy that code.

## Considered Options

- **Call `checkWorldInfo` in dry-run mode.** We rejected it because even a dry run fires `WORLDINFO_ENTRIES_LOADED` and `WORLDINFO_SCAN_DONE`, and other extensions react to those events. A dry run also rewrites the Author's Note prompt slot and clears entries that other extensions have queued to force-activate. And it rolls trigger chances at random, so its answer can differ from the real scan.
- **Add a side-effect-free matcher to SillyTavern itself.** This is still a good follow-up. It does not help until SillyTavern ships it and users update.

## Consequences

If an entry has secondary keys or a trigger chance below 100%, our matcher can report a **Late match** that the real scan then does not load. That costs one wasted **Resume**, and the same entry cannot cause another **Resume** in that **Reply**.
