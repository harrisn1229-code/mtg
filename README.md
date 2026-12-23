# Binder

A Magic: The Gathering collection manager: collection and prices, decks, binders, a wishlist, CSV import/export, and play-testing your decks against an AI. One HTML file, installable, works offline.

Live: https://harrisn1229-code.github.io/mtg/

## Play vs AI

The Play tab runs your decks against an AI opponent with rules enforced (Commander: 40 life, command zone, tax, commander damage). It lives in `game/` as plain ES modules, loaded only when the tab opens:

- `engine*.js` rules engine, `parser*.js` turns oracle text into abilities, `overrides-*.js` hand-scripted cards, `ai.js` the opponent, `ui*.js` + `game.css` the board, `decks.js` the bridge to your stored decks.
- New decks work automatically; any card text the parser can't automate is flagged with a ⚠ on the card and can be resolved with the in-game manual tools.
- `game/SPEC.md` and `game/SPEC-NOTES.md` document the design. Tests: `node --test game/test/*.test.js`; AI-vs-AI simulation: `node game/test/sim.js --games 5`.
- Add new `game/` files to the list in `sw.js` so they work offline.

## Wanted page

`wanted.html` is a page to send to a friend: the commons and uncommons the In progress deck still needs, with pictures, by color and type. It works them out from `data/seed.json`, so it updates when a deck is republished. The "Take" sections at the top are hand-picked cards listed in `data/picks.json`; set it to `[]` to hide them.

## Publishing decks

Everything lives in this repo. Each published deck is a text file in `decks/` (the file name is the deck id): a few `key: value` lines (`name`, `format`, `commander`, `archetype`, `bracket`, `status`, `created`, `updated`), then the list, one card per line as `qty Name (set) number`, with optional `*F*` foil / `*E*` etched, `?` after the number for a guessed printing, and `// note` for what the card does in the deck. `# Section` lines start a section. `status` is `building` (In progress), `built` or `wishlist`.

To add, change or retire a deck, edit or delete its file, then rebuild the seed and push:

    node tools/build-seed.mjs

That writes `data/seed.json`, which new devices load on first launch and every device syncs its published decks from. The collection, wishlist and price tiers in `data/seed.json` are kept as they are; cards added on your phone stay on your phone. Card data for new printings comes from Scryfall.

Bump `VERSION` in `sw.js` whenever any app file changes.

Card data and images come from [Scryfall](https://scryfall.com). Card scanning reads text with [Tesseract.js](https://github.com/naptha/tesseract.js), loaded from jsDelivr the first time you scan. Binder is unofficial Fan Content, not approved or endorsed by Wizards of the Coast.
