# Modern Chapter Companion (Obsidian Plugin)

A character sheet for the homebrew **MC: Forgettables** TTRPG system.
Each character is stored as a real Obsidian note (one `.md` file per
character, under a `MC Characters` folder in your vault), so characters
are shareable between players as plain files and work like any other note
— searchable, linkable, backed up with the rest of your vault.

## Features

- **Multiple characters per vault**, switchable from a dropdown, with
  in-app creation and deletion (moves the note to trash, doesn't destroy it).
- **Stat bars** for the six ability scores, each auto-calculating its
  modifier (`round(score / 5)`) and scaled relative to the character's own
  highest stat.
- **HP and Mana bars** with quick damage/heal and cast/restore controls,
  plus direct-edit fields for level-up adjustments.
- **XP bar** above the portrait, with Add/Spend controls and an editable
  max threshold (XP thresholds aren't fixed by the rules, so this is
  player-tracked).
- **Defenses**: AC, EC, Movement (manual fields) and DR, computed as
  `floor(AC / 3) + drBonus`.
- **Conditions/status tracker** for active buffs/debuffs.
- **Equipment** (head/chest/arms/legs/accessories), **Weapons**, **Storage/
  Inventory** (player-named container + item list), **Skills** (personal/
  class/ancestry), and **Spells**.
- **Clickable `[[wikilinks]]`** in description, equipment, skills, storage,
  weapon, and spell fields — type a link to any other note in your vault
  and click it to navigate there, right from the character sheet.
- **Drag-and-drop portrait** — drop an image onto the portrait area and
  it's copied into the vault automatically.
- **Per-character tag + color** shown next to the character switcher.

## Setup (for development)

```bash
npm install
npm run dev       # watch mode, rebuilds main.js on change
npm run build      # production build (type-checks first)
```

To test in Obsidian: copy `manifest.json`, `main.js` (after building), and
`styles.css` into `<your vault>/.obsidian/plugins/mc-forgettables-companion/`,
then enable it under Settings → Community plugins.

## Structure

```
main.ts                          Plugin entry — settings, view registration, active-character tracking
src/types.ts                     MCCharacter model + modifier/DR/bar-percent formulas
src/characterStore.ts            Per-character vault-note storage (read/write/create/list)
src/views/CharacterSheetView.ts  All sheet rendering and field editing
styles.css                       Sheet layout and styling
```

## Data model

Character data is stored as YAML frontmatter on each character's note
(the note body is left empty). See `src/types.ts` for the full shape.
