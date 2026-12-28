# Binder

A Magic: The Gathering collection manager: collection and prices, decks, binders, a wishlist, a shopping cart, CSV import/export, and play-testing your decks against an AI. One HTML file, installable, works offline.

Live: https://harrisn1229-code.github.io/mtg/

## Play vs AI

The Play tab runs your decks against an AI opponent with rules enforced (Commander: 40 life, command zone, tax, commander damage). It lives in `game/` as plain ES modules, loaded only when the tab opens:

- `engine*.js` rules engine, `parser*.js` turns oracle text into abilities, `overrides-*.js` hand-scripted cards, `ai.js` the opponent, `ui*.js` + `game.css` the board, `decks.js` the bridge to your stored decks.
- New decks work automatically; any card text the parser can't automate is flagged with a ⚠ on the card and can be resolved with the in-game manual tools.
- `game/SPEC.md` and `game/SPEC-NOTES.md` document the design. Tests: `node --test game/test/*.test.js`; AI-vs-AI simulation: `node game/test/sim.js --games 5`.
- Add new `game/` files to the list in `sw.js` so they work offline.

## Wanted page

`wanted.html` is a page to send to a friend: the commons and uncommons the In progress deck still needs, with pictures, by color and type. It works them out from `data/seed.json`, so it updates when a deck is republished. The "Take" sections at the top are hand-picked cards listed in `data/picks.json`; set it to `[]` to hide them.

## Cart

Lists > Cart is what you're about to buy, one section per shop. "Buy missing" on a deck fills it, and any card can be added from its sheet.

- Card Kingdom takes the whole list in one link: its deck builder (`cardkingdom.com/builder?c=1 Sol Ring%0A1 Farseek`) opens with the list filled in, picks the cheapest copy of each card and adds them all to the cart there.
- A few big eBay sellers count as shops too (`sellers` in `data/cart.json`: well rated, lots sold, fair prices, one shipping charge). eBay has no link that fills a cart, so the button opens that seller's page showing only your cards.
- A card none of them has goes under Other eBay sellers and opens its own listing, or a search of top-rated sellers when none is picked.
- Once Claude has put the eBay cards in the real eBay cart (`tools/cart.mjs added`), one "Your eBay cart" button replaces those pages.

How cards are split: compare every card at both shops, and buy it on eBay when that saves more than 50 cents after shipping and a seller's discount. Close calls stay at Card Kingdom, because its cart fills in one tap, and its order should stay over $75 so it ships free. Someone who isn't one of the shops has to save more than $2.50 on a card, or be the only one who has it. Cards under $1 at Card Kingdom stay there, since eBay prices start at $0.99. Near mint on eBay. Each row shows the other shop's price, and `node tools/cart.mjs show` flags anything that's cheaper on the other side.

Tap a card to buy it from another shop. `data/cart.json` is the cart Claude publishes: the list, those sellers, Card Kingdom's price and stock, and the picked eBay listings. Edit it with `tools/cart.mjs` (its header lists the commands) and push. The app loads it on its own, or offers it when the cart was changed on the phone since. Changes made on the phone stay on the phone; "Send this list to Claude" passes them back.

## Publishing decks

Everything lives in this repo. Each published deck is a text file in `decks/` (the file name is the deck id): a few `key: value` lines (`name`, `format`, `commander`, `archetype`, `bracket`, `status`, `created`, `updated`), then the list, one card per line as `qty Name (set) number`, with optional `*F*` foil / `*E*` etched, `?` after the number for a guessed printing, and `// note` for what the card does in the deck. `# Section` lines start a section. `status` is `building` (In progress), `built` or `wishlist`.

To add, change or retire a deck, edit or delete its file, then rebuild the seed and push:

    node tools/build-seed.mjs

That writes `data/seed.json`, which new devices load on first launch and every device syncs its published decks from. The collection, wishlist and price tiers in `data/seed.json` are kept as they are; cards added on your phone stay on your phone. Card data for new printings comes from Scryfall.

Bump `VERSION` in `sw.js` whenever any app file changes.

Card data and images come from [Scryfall](https://scryfall.com). Card scanning reads text with [Tesseract.js](https://github.com/naptha/tesseract.js), loaded from jsDelivr the first time you scan. Binder is unofficial Fan Content, not approved or endorsed by Wizards of the Coast.

## Swapping cards

Every deck card has a Swap button (deck page, card page, cart). It offers other cards that do the same job, or other printings.

- `swaps/<deck id>.json`: the picks for each published deck, by job, with a note on what each would do there. After editing, run `python3 tools/build-swaps.py --index <magic-search-engine>/index --updated <date>`, which checks card names, colors and legality and writes `data/swaps.json`.
- A deck card you don't own counts as wanted, so it shows on the wishlist. A swap updates the wishlist and cart with it.
- Swaps made in the app are kept when a newer version of a deck is published.
- Check new cards against the official Commander ban list. The card data has been wrong before (Primeval Titan).
