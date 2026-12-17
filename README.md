# Idea Ledger

Keep every idea on one shelf in Obsidian, with a status, a one-line verdict, and the evidence for and against it. Idea Ledger helps you decide which of your own ideas deserve your next weekend.

![The shelf, with one idea's evidence open beside it](images/shelf.png)

- **Shelf:** your recent ideas with their evidence counts, filtered by date, status, tag or text.
- **Evidence:** any note can count for or against an idea. Old evidence is flagged as stale, and evidence you haven't weighed yet is marked new.
- **Board:** drag ideas between statuses, or move active ones through stages such as Building and Testing.
- **Nudges:** shelved ideas speak up when new evidence arrives.

![The board, grouped by status](images/board.png)

Everything lives in ordinary note properties, so search, Dataview and Bases keep working, and your notes stay readable if you remove the plugin.

## Why I made it

I use Idea Ledger to manage my own ideas. Over time, I have AI research them and add evidence notes to my Obsidian vault, for and against each idea. That's what I use to decide which projects are viable.

The plugin has no AI built in. Evidence is just Markdown notes, so you can write it yourself or use any assistant that can add notes to your vault.

## Get started

1. Run **New idea** from the command palette. To use a note you already have, run **Add this note to the ledger as an idea**.
2. From an idea, run **Add evidence for this idea** or **Add evidence against this idea**. Selected text becomes the evidence. To use an existing note as evidence, open it and run **Link this note as evidence**.
3. Click **Idea Ledger** in the left ribbon to see where everything stands. It opens on the board, and the switch at the top takes you to the shelf. Run **Record verdict** when you've made up your mind.

Choose folders, an idea template, the stale age and board stages in the plugin's settings.

## Privacy

Idea Ledger is free, works offline and needs no account. It makes no network requests and collects no data.

To find your ideas and evidence, it checks the properties of every Markdown note in your vault. It only changes a note when you use one of its commands or controls.

## Note format

An idea:

```yaml
ledger: idea
status: exploring        # exploring, active, shelved, dropped or done
verdict: "Worth a weekend prototype"
last_surfaced: 2026-12-17
last_checked: 2026-12-10 # when you last judged the verdict against the evidence
stage: Next              # active ideas only
next_step: "Sketch the settings tab"
```

Evidence:

```yaml
ledger: evidence
for: ["[[Idea Ledger plugin]]"]
against: ["[[Another idea]]"]
source: https://example.com/article
observed: 2026-11-02     # when the fact was true; defaults to the file's creation date
linked: 2026-12-17       # when it was last linked to an idea; set by the plugin
stale_after: 90d         # optional: 90d, 6w, 6m, 1y or never
```

## How dates work

- **Last touched** is the later of the last edit and `last_surfaced`. Changes the plugin makes, including status and verdict changes, don't count as edits.
- **Surfacing** happens when you run Mark surfaced, add or link evidence, move a card on the board, or create or add an idea. Opening a note doesn't count.
- **New** evidence was linked on a later day than `last_checked`. Dates have no time, so evidence added later on the day you record a verdict isn't marked new.
- Editing a verdict on the shelf only rewords it. **Record verdict** also sets `last_checked`.

## Shelved and dropped

Both are hidden from the shelf by default. **Shelved** means "not now": when a shelved idea gains evidence, the bottom of the shelf points it out (up to three at a time). **Keep shelved** or Record verdict clears it until more evidence arrives. **Dropped** means "decided against", and stays quiet.

The plugin remembers which evidence an idea had when it was shelved in its own data file, not in your notes.

## Board

Use the Shelf / Board switch at the top of either view to flip between them.

The board shows ideas as cards you drag between columns, or move with the Move button.

- **By status** shows every idea. A status the plugin doesn't know appears under Exploring, with its original name on the card.
- **By stage** shows active ideas only. You can change the stages in settings.

Ideas in a stage called Building or Testing get an idle note after 14 days without being touched.

## Install manually

Download `main.js`, `manifest.json` and `styles.css` from the latest release into `<vault>/.obsidian/plugins/idea-ledger/`, then enable Idea Ledger under Community plugins.

## Development

```bash
npm install
npm run lint
npm test
npm run build
```

To release, update the version in `manifest.json`, `package.json` and `versions.json`, then push a tag with the same version number. GitHub Actions builds the files into a draft release for you to check and publish.

## Support

Idea Ledger is free. If it helps you pick your next project, you can [leave a tip on Ko-fi](https://ko-fi.com/lithos2004).

## License

[MIT](LICENSE)
