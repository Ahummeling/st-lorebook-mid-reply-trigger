# Mid-Reply Lorebook Trigger

A SillyTavern extension that lets a lorebook entry take effect in the same **Reply** that first mentions it, instead of only on the next turn.

## Language

**Reply**:
The bot message that the model is generating right now, including the text streamed so far.
_Avoid_: Response, output, prompt

**Late match**:
A keyword of a lorebook entry that was not active for the current **Reply** and that appears in the text of that **Reply**.
_Avoid_: Mid-prompt trigger, late trigger

**Resume**:
One stop of the **Reply** followed by a continue of it, caused by a **Late match**, so that the entry is in the prompt for the rest of the **Reply**.
_Avoid_: Restart, rescan, interrupt
