# overrides-3.js — approximations and notes

Deck: "Muad'Dib, Prophet Foretold — Temur Deserts". All 14 cards are fully automated (`node game/test/flagged.mjs` → `flagged 0`); this lists where the
implementation is an equivalent rather than a literal transcription, and what the engine learned along the way (see SPEC-NOTES.md "Deserts deck").

- **Muad'Dib** — "you may play the top card" is the existing `playFromTop` static gated by the new `{type:"delirium"}` Cond. Only land cards (front face) and castable spells
  on top are offered; an MDFC whose back face is a land is not offered as a land play from the top.
- **Delirium** counts the card types of the objects currently in the graveyard (`o.c.types`, the front face for a double-faced card); `tribal` counts as `kindred`.
- **Dune Chanter** — "land cards you own that aren't on the battlefield are Deserts" is the new `offZoneTypes` static: `baseC()` adds the subtype to land cards (front face)
  in hand, library, graveyard, exile and the command zone, and `refresh()` recomputes those cards whenever the set of active `offZoneTypes` statics changes (Chanter
  enters/leaves). Mid-resolution the subtype is correct for cards that move (it is applied when `baseC` runs for the move), but for cards that were already
  sitting in a zone it updates at the next `refresh()` (before anyone gets priority).
- **Hedge Shredder** — the library -> graveyard trigger uses `zoneChange` plus `batchObjs: true`: events waiting in `pendingTriggers` for the same ability are merged,
  so one mill of several lands makes one trigger (CR "one or more"). Cards that left the graveyard before it resolves are skipped. Lands enter tapped one after another
  (landfall triggers fire per land, as they do for any simultaneous entry here).
- **Desert Warfare** — "that card" is tracked by object id; if it has left the graveyard by the end step nothing happens. A sacrificed Desert *token* has no card to
  return. "Desert card put into your graveyard from your hand or library" is two triggers (from hand / from library) with the same effect. The Sand Warrior count is
  taken on resolution ("that many"); the "five or more Deserts" check is made when the ability triggers (intervening if).

- **Reverend Mother Jessica** — one "up to one" target per opponent (`targetsFn`); "Prowess, prowess" is a second prowess trigger (the keyword parses once).
- **Blackblade Reforged** — "Equip legendary creature {3}" is a second synthetic equip ability (targets `legendary` creatures you control); "Equip {7}" is the parsed keyword.
- **Shai-Hulud** — destroyed means actually destroyed (indestructible / shield counters survive and their controller doesn't count); "for each player ... search" is
  one search of up to that many cards (the controller picks them all in one go), then a shuffle. No search or shuffle if nothing was destroyed.
- **Sandwurm Convergence** — `cantAttackYou` with `walkers: true` also removes planeswalkers you control as attack targets. The AI sees it through `attackCandidates`.
- **Quicksilver Amulet** — "you may" is a choose of 0..1 creature cards; it enters through the normal `moveTo$` (as-enters choices are asked).
- **Voracious Fell Beast** (lib-ov/m3.js, not this deck's own override) — the parsed ability was left next to the scripted one, so the opponent sacrificed twice
  and a `manual` "Create a Food token..." event fired; the `fix()` helper now takes `dropAbility` to remove the parsed ability.

Swapped in from the collection on 2026-12-22:

- **Compulsive Research** — "discards two cards unless they discard a land card" is a yes/no question (only asked with a land in hand), then the pick. The AI always takes the
  one-land option.
- **Coiling Oracle**, **Arboreal Grazer** — literal; the Grazer's "you may" is a choose of 0..1 land cards.
