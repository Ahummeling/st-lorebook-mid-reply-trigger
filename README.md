# Mid-Reply Lorebook Trigger

A SillyTavern extension that loads a lorebook entry in the same reply that first mentions it.

## The problem

SillyTavern scans your lorebooks once, before it sends the prompt. When the bot brings up a subject by itself, for example "A wild Pikachu appears!", the Pikachu entry is not in the prompt yet. The bot then makes up the details, and the entry only loads on the next turn.

## What this extension does

It watches the reply while it streams. When a keyword of an entry that is not loaded yet shows up, it:

1. stops the reply,
2. cuts it back to just after the keyword ("A wild Pikachu"),
3. continues it right away.

The continue makes SillyTavern scan the lorebooks again. This time the scan sees the keyword, so the entry is in the prompt for the rest of the reply. A toast shows which entry was loaded.

Keywords in the model's reasoning (thinking) count too. That way the model can plan the scene with the entry loaded.

## Requirements

- The **Text Completion** API, for example LM Studio, KoboldCpp, llama.cpp or Oobabooga. Chat Completion is not supported.
- **Streaming** on. Without streaming the extension does nothing, and its settings show a warning.
- A solo chat. The extension does nothing in group chats.

## Install

In SillyTavern, open **Extensions → Install extension** and paste:

```
https://github.com/Ahummeling/st-lorebook-mid-reply-trigger
```

## Settings

You find them under **Extensions → Mid-Reply Lorebook Trigger**.

| Setting | Default | What it does |
|---|---|---|
| Enabled | on | Turns the extension on or off. |
| Max resumes per reply | 3 | The highest number of stops and continues in one reply. 0 turns resuming off. |
| Show toasts | on | Shows "Loaded lorebook entry: …" when an entry loads this way. |

## Good to know

- **Each resume costs time.** Your backend has to read the prompt again from the place where it changed. An entry at "↑Char" or "↓Char" (the default) sits near the top of the prompt, so the backend reads almost the whole prompt again. An entry at **@D 0** sits just before the reply, so only the end changes. For entries that the bot often introduces by itself, @D 0 makes resumes much faster.
- **Your Stop button wins.** If you press Stop, the reply stays as it is and no resume starts.
- **Your typing is safe.** If you type in the chat box while a resume starts, your text stays there.
- **An entry causes at most one resume per reply.** The count starts again each time you send, swipe, regenerate or continue.
- **The extension does not pre-check secondary keys, trigger chance or budget.** SillyTavern makes the final decision when it scans on the resume. If it does not load the entry, that resume was for nothing, and the same entry does not cause another one in that reply.
- **An entry stays out** when it is disabled, constant, set to "Delay until recursion", or limited to generation types without "Continue". The same applies to the `@@dont_activate` decorator and to a character filter that does not match.
- **Swipe, regenerate and Continue** are watched like a normal send. Impersonate and background (quiet) generations are not.

## Development

The logic that does not need SillyTavern lives in `src/` and has tests:

```
node --test tests/
```

`GLOSSARY.md` defines the words this project uses (Reply, Late match, Resume). `docs/adr/` records decisions that are not obvious from the code.
