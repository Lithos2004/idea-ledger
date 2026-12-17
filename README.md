# Idea Ledger

An Obsidian plugin that keeps every idea on one shelf with a status, a one-line verdict, and the evidence for and against it. It flags evidence that has gone stale and evidence you haven't weighed yet.

Everything is stored as ordinary properties in your notes, so search, Dataview and Bases keep working, and nothing is lost if you remove the plugin.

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

## Development

```bash
npm install
npm test
npm run build
```

To try it, copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/idea-ledger/` and enable the plugin.
