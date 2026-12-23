// overrides-3.js — hand-written per-card overrides for the "Muad'Dib, Prophet Foretold — Temur Deserts" deck, keyed by exact card name.
// Same conventions as overrides-1.js / overrides-2.js (H helpers, patch() returns a new def with a new `unparsed` array, scripts are
// `function*(g, ctx)` with every `$` call under `yield*`, deterministic: g.rng() only). Approximations: overrides-3.requests.md.
//
// Reusable mechanics these cards use live in the engine, not here:
//   Cond {type:"delirium"}                      engine-m5.js  (Muad'Dib, Traverse the Ulvenwald)
//   static {type:"playLandsFromGy"}             engine-m5.js + engine-actions.js  (Ramunap Excavator)
//   static {type:"offZoneTypes", types, addSubtypes}   engine-m5.js + engine-chars.js baseC  (Dune Chanter)
//   static {type:"lookTop"} / {type:"playFromTop"}      engine-m4.js (already there)
//   static {type:"cantAttackYou", walkers:true, affects}  engine-m4/combat (Sandwurm Convergence)
//   ability.batchObjs (one trigger for several zoneChange events) and ability.targetsFn (targets that depend on the game): engine.js
import { H } from "./overrides-1.js";

const { out, plus, T } = H;

const DELIRIUM = { type: "delirium" };
const EVT_OBJ = { ref: "event", what: "object" };

/** AI value of milling yourself: worth a little while the library is deep (it feeds delirium / graveyard land plays), never near decking. */
const millValue = (ai, E) => {
  const g = ai.g, p = E.p ?? ai.p;
  const lib = g.state.players[p].library.length;
  if (lib < 20) return -40;
  return g.hasDelirium(p) ? 1 : 3 + (g.cardTypesIn(p).size >= 2 ? 2 : 0);
};

/** Put the given graveyard cards (ids) onto the battlefield under `p`'s control, optionally tapped. Skips cards that are no longer in a graveyard. */
function* returnFromGy$(g, ids, p, tapped) {
  for (const id of ids) {
    const o = g.obj(id);
    if (!o || o.zone !== "graveyard") continue;
    yield* g.moveTo$(o, "battlefield", { controller: p, tapped: !!tapped });
  }
}

/** Desert Warfare: "put that card onto the battlefield under your control at the beginning of your next end step." */
const warfareLater = (idOf) => function* (g, ctx) {
  const id = idOf(ctx);
  if (!id) return;
  g.delayed({ event: "beginStep", step: "end", whose: "you" }, function* (g2, c2) { yield* returnFromGy$(g2, [id], c2.you ?? ctx.you, false); }, ctx);
};
const WARFARE_TXT = "put that card onto the battlefield under your control at the beginning of your next end step.";

const DESERT_FILTER_GY = { zone: "graveyard", owner: "you", subtypes: ["desert"] };

export default {
  // ------------------------------------------------------------------------------------------------ the commander
  "Muad'Dib, Prophet Foretold": {
    patch(def) {
      return out(def, { abilities: [
        { kind: "static", effect: { type: "lookTop" }, text: "You may look at the top card of your library any time." },
        { kind: "triggered", on: { event: "enters", who: { controller: "you", types: ["land"] } }, optional: true,
          effects: [{ op: "mill", who: "you", amount: 1, aiValue: millValue }], text: "Landfall — Whenever a land you control enters, you may mill a card." },
        { kind: "static", condition: DELIRIUM, effect: { type: "playFromTop" }, text: "Delirium — As long as there are four or more card types among cards in your graveyard, you may play the top card of your library." },
      ] });
    },
  },

  "Traverse the Ulvenwald": {
    patch(def) {
      const basic = { op: "search", who: "you", filter: { supertypes: ["basic"], types: ["land"] }, min: 0, max: 1, to: "hand", reveal: true };
      const deli = { op: "search", who: "you", filter: { types: ["creature", "land"] }, min: 0, max: 1, to: "hand", reveal: true };
      return out(def, { spell: { ...(def.spell || {}), effects: [{ op: "if", cond: DELIRIUM, then: [deli], else: [basic] }] } });
    },
  },

  "Ramunap Excavator": {
    patch(def) {
      return out(def, { abilities: plus(def, { kind: "static", effect: { type: "playLandsFromGy" }, text: "You may play lands from your graveyard." }) });
    },
  },

  "Dune Chanter": {
    patch(def) {
      return out(def, { abilities: [
        { kind: "static", effect: { type: "asType", affects: { types: ["land"], controller: "you" }, addSubtypes: ["desert"] },
          text: "Lands you control and land cards you own that aren't on the battlefield are Deserts in addition to their other types." },
        { kind: "static", effect: { type: "offZoneTypes", types: ["land"], addSubtypes: ["desert"] }, text: "(Land cards you own that aren't on the battlefield are Deserts too.)" },
        { kind: "static", text: "Lands you control have \"{T}: Add one mana of any color.\"",
          effect: { type: "asType", affects: { types: ["land"], controller: "you" }, abilities: [
            { kind: "activated", mana: true, cost: { tap: true }, effects: [{ op: "addMana", mana: { any: 1 } }], text: "{T}: Add one mana of any color." }] } },
        { kind: "activated", cost: { tap: true }, text: "{T}: Mill two cards. You gain 1 life for each land card milled this way.",
          effects: [{ op: "duneChanterMill", aiValue: millValue, run: function* (g, ctx) {
            const milled = g.mill(ctx.you, 2);
            const lands = milled.filter((o) => o.def.types.includes("land")).length;
            if (lands) g.gainLife(ctx.you, lands);
          } }] },
      ] });
    },
  },

  "Hedge Shredder": {
    patch(def) {
      return out(def, { abilities: [
        { kind: "triggered", on: { event: "attacks", who: "self" }, optional: true, effects: [{ op: "mill", who: "you", amount: 2, aiValue: millValue }],
          text: "Whenever this Vehicle attacks, you may mill two cards." },
        { kind: "triggered", batchObjs: true, on: { event: "zoneChange", from: "library", to: "graveyard", filter: { types: ["land"], owner: "you" } },
          text: "Whenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped.",
          effects: [{ op: "hedgeShredder", aiValue: 12, run: function* (g, ctx) {
            const ids = (ctx.event?.objs || []).map((x) => x.id);
            yield* returnFromGy$(g, ids, ctx.you, true);
          } }] },
      ] });
    },
  },

  "Desert Warfare": {
    patch(def) {
      const cardOfEvent = (ctx) => ctx.event?.obj?.id;
      const gyTrig = (from) => ({
        kind: "triggered", on: { event: "zoneChange", from, to: "graveyard", filter: { subtypes: ["desert"], owner: "you" } },
        text: `Whenever a Desert card is put into your graveyard from your ${from}, ${WARFARE_TXT}`,
        effects: [{ op: "desertWarfare", aiValue: 10, run: warfareLater(cardOfEvent) }],
      });
      return out(def, { abilities: [
        { kind: "triggered", on: { event: "sacrifice", who: "you", filter: { subtypes: ["desert"] } },
          text: `Whenever you sacrifice a Desert, ${WARFARE_TXT}`,
          effects: [{ op: "desertWarfare", aiValue: 10, run: warfareLater((ctx) => (ctx.event?.obj && !ctx.event.obj.token ? ctx.event.obj.id : null)) }] },
        gyTrig("hand"),
        gyTrig("library"),
        { kind: "triggered", on: { event: "beginStep", step: "beginCombat", whose: "you" },
          condition: { type: "control", filter: { controller: "you", subtypes: ["desert"] }, op: ">=", n: 5 },
          text: "At the beginning of combat on your turn, if you control five or more Deserts, create that many 1/1 red, green, and white Sand Warrior creature tokens. They gain haste.",
          effects: [{ op: "createToken", who: "you", amount: { count: { controller: "you", subtypes: ["desert"] } },
            token: { name: "Sand Warrior", types: ["creature"], subtypes: ["sand", "warrior"], colors: ["R", "G", "W"], power: 1, toughness: 1, keywords: { haste: true } } }] },
      ] });
    },
  },

  "Chani, Blade of Sietch Tabr": {
    patch(def) {
      const keep = (def.abilities || []).filter((a) => a.kind === "static"); // the extra-land static parses fine
      return out(def, { abilities: [...keep, {
        kind: "triggered", on: { event: "enters", who: { controller: "you", types: ["land"] } }, targets: [{ what: { types: ["creature"] } }],
        text: "Landfall — Whenever a land you control enters, put a +1/+1 counter on target creature. If that land is a Desert, that creature gains vigilance, hexproof, and haste until end of turn.",
        effects: [
          { op: "addCounters", what: T(0), kind: "+1/+1", amount: 1 },
          { op: "if", cond: { type: "matches", what: EVT_OBJ, filter: { subtypes: ["desert"] } },
            then: [{ op: "pump", what: T(0), power: 0, toughness: 0, keywords: ["vigilance", "hexproof", "haste"], until: "endOfTurn" }] },
        ],
      }] });
    },
  },

  "Sand Strangler": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "triggered", on: { event: "enters", who: "self" }, optional: true, targets: [{ what: { types: ["creature"] } }],
        condition: { type: "or", any: [
          { type: "control", filter: { controller: "you", subtypes: ["desert"] }, op: ">=", n: 1 },
          { type: "count", filter: DESERT_FILTER_GY, op: ">=", n: 1 }] },
        effects: [{ op: "damage", amount: 3, to: T(0) }],
        text: "When this creature enters, if you control a Desert or there is a Desert card in your graveyard, you may have this creature deal 3 damage to target creature.",
      }) });
    },
  },

  "Ramunap Hydra": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "static", effect: { type: "pump", affects: "self", power: 1, toughness: 1 }, condition: { type: "count", filter: DESERT_FILTER_GY, op: ">=", n: 1 },
        text: "This creature gets +1/+1 as long as there is a Desert card in your graveyard.",
      }) });
    },
  },

  "Reverend Mother Jessica": {
    patch(def) {
      const spec = (who) => ({ what: { types: ["creature"], controller: who, power: { op: "<", n: { powerOf: "self" } } }, min: 0, max: 1, text: "with lesser power" });
      return out(def, { abilities: plus(def,
        // "Prowess, prowess": the keyword parses once, the second instance is added here
        { kind: "triggered", synthetic: "prowess", on: { event: "cast", who: "you", filter: { notTypes: ["creature"] } },
          effects: [{ op: "pump", what: "self", power: 1, toughness: 1, until: "endOfTurn" }], text: "Prowess" },
        { kind: "triggered", on: { event: "attacks", who: "self" },
          text: "Whenever Reverend Mother Jessica attacks, for each opponent, tap up to one target creature that player controls with lesser power and goad it.",
          targets: [spec("opponent")],
          targetsFn: (g, ctx) => g.opponentsOf(ctx.you).map((q) => spec(q)), // one "up to one" target per opponent
          effects: [{ op: "jessicaTapGoad", aiValue: 12, run: function* (g, ctx) {
            for (const grp of ctx.targets || []) for (const id of grp || []) {
              const o = g.obj(id);
              if (!o || o.zone !== "battlefield") continue;
              g.tap(o);
              g.goad(o, ctx.you);
            }
          } }] }) });
    },
  },

  "Blackblade Reforged": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "activated", synthetic: "equip", sorcery: true, cost: { mana: "{3}" },
        targets: [{ what: { types: ["creature"], supertypes: ["legendary"], controller: "you" } }],
        effects: [{ op: "attach", what: "self", to: { ref: "target", i: 0 } }], text: "Equip legendary creature {3}",
      }) }); // "Equip {7}" is the keyword the parser already synthesises
    },
  },

  "Shai-Hulud": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "triggered", on: { event: "enters", who: "self" },
        text: "When this creature enters, destroy all artifacts and enchantments. For each player who controlled a permanent destroyed this way, search your library for a basic land card or a Desert card. Put those cards onto the battlefield tapped, then shuffle.",
        effects: [{ op: "shaiHulud", aiValue: (ai, E) => {
          const p = E.p, mine = ai.bf.filter((o) => o.controller === p && (o.c.types.includes("artifact") || o.c.types.includes("enchantment"))).length;
          const theirs = ai.bf.filter((o) => o.controller !== p && (o.c.types.includes("artifact") || o.c.types.includes("enchantment"))).length;
          return 8 + theirs * 5 - mine * 5;
        }, run: function* (g, ctx) {
          const victims = g.state.battlefield.map((id) => g.obj(id)).filter((o) => o && (o.c.types.includes("artifact") || o.c.types.includes("enchantment")));
          const players = new Set();
          for (const o of victims) { const who = o.controller; if (g.destroy(o)) players.add(who); }
          if (!players.size) return;
          yield* g.runEffects$([{ op: "search", who: "you", min: 0, max: players.size, to: "battlefield", tapped: true,
            filter: { types: ["land"], anyOf: [{ supertypes: ["basic"] }, { subtypes: ["desert"] }] } }], ctx);
        } }],
      }) });
    },
  },

  "Sandwurm Convergence": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "static", effect: { type: "cantAttackYou", walkers: true, affects: { types: ["creature"], keywords: ["flying"] } },
        text: "Creatures with flying can't attack you or planeswalkers you control.",
      }) });
    },
  },

  "Quicksilver Amulet": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "activated", cost: { mana: "{4}", tap: true }, text: "{4}, {T}: You may put a creature card from your hand onto the battlefield.",
        effects: [{ op: "quicksilverPut", aiValue: (ai, E) => {
          const best = ai.hand().filter((o) => o.def.types.includes("creature")).map((o) => ai.cardValue(o)).sort((a, b) => b - a)[0];
          return best == null ? -50 : best * 0.9 + 4;
        }, run: function* (g, ctx) {
          const cands = g.state.players[ctx.you].hand.map((id) => g.obj(id)).filter((o) => o && o.def.types.includes("creature"));
          if (!cands.length) return;
          const [pick] = yield* g.chooseObjects$(ctx.you, cands, { prompt: "Put a creature card from your hand onto the battlefield (or none)", min: 0, max: 1, reason: "return", source: ctx.source?.id });
          if (pick) yield* g.moveTo$(pick, "battlefield", { controller: ctx.you });
        } }],
      }) });
    },
  },

  // ------------------------------------------------------------------------------------------------ swaps from the collection (2026-12-22)
  // "Then that player discards two cards unless they discard a land card." The player first says whether they discard a land, then picks it.
  "Compulsive Research": {
    patch(def) {
      return out(def, { spell: { ...(def.spell || {}), targets: [{ what: "player" }], effects: [
        { op: "draw", who: T(0), amount: 3 },
        { op: "discardTwoOrLand", run: function* (g, ctx) {
          const t = (ctx.targets[0] || [])[0];
          if (typeof t !== "string" || !/^P\d+$/.test(t)) return;
          const p = +t.slice(1), pl = g.state.players[p];
          const hand = () => pl.hand.map((id) => g.obj(id)).filter(Boolean);
          const src = ctx.source?.id;
          const lands = hand().filter((o) => o.def.types.includes("land"));
          if (lands.length && (yield* g.confirm$(p, "Compulsive Research — discard a land card instead of two cards?", src, { kind: "may", effects: [] }))) {
            const [l] = yield* g.chooseObjects$(p, lands, { prompt: "Compulsive Research — discard a land card", min: 1, max: 1, reason: "discard", source: src });
            if (l) { g.discardCard(l); return; }
          }
          const left = hand(), n = Math.min(2, left.length);
          if (n) for (const o of yield* g.chooseObjects$(p, left, { prompt: "Compulsive Research — discard two cards", min: n, max: n, reason: "discard", source: src })) g.discardCard(o);
        } },
      ] } });
    },
  },

  "Coiling Oracle": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "triggered", on: { event: "enters", who: "self" }, text: "When this creature enters, reveal the top card of your library. If it's a land card, put it onto the battlefield. Otherwise, put that card into your hand.",
        effects: [{ op: "oracleReveal", aiValue: 6, run: function* (g, ctx) {
          const top = H.topCard(g, ctx.you);
          if (!top) return;
          g.emit({ t: "reveal", objs: [top.id], player: ctx.you, text: `${g.state.players[ctx.you].name} reveals ${top.c.name}` });
          yield* g.moveTo$(top, top.def.types.includes("land") ? "battlefield" : "hand", { controller: ctx.you });
        } }],
      }) });
    },
  },

  "Arboreal Grazer": {
    patch(def) {
      return out(def, { abilities: plus(def, {
        kind: "triggered", on: { event: "enters", who: "self" }, text: "When this creature enters, you may put a land card from your hand onto the battlefield tapped.",
        effects: [{ op: "grazerLand", aiValue: (ai) => (ai.hand().some((o) => o.def.types.includes("land")) ? 6 : 0), run: function* (g, ctx) {
          const lands = g.state.players[ctx.you].hand.map((id) => g.obj(id)).filter((o) => o && o.def.types.includes("land"));
          if (!lands.length) return;
          const [l] = yield* g.chooseObjects$(ctx.you, lands, { prompt: "Put a land card from your hand onto the battlefield tapped (or none)", min: 0, max: 1, reason: "return", source: ctx.source?.id });
          if (l) yield* g.moveTo$(l, "battlefield", { controller: ctx.you, tapped: true });
        } }],
      }) });
    },
  },
};
