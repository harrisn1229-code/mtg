// dune.test.js — scenario tests for the "Muad'Dib, Prophet Foretold — Temur Deserts" deck (overrides-3.js, engine-m5.js):
// delirium, play from the top / graveyard, Desert type-adding, batched library->graveyard triggers, Desert Warfare, equip restriction, ...
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  setup, place, byName, one, card, mana, act, hasAction, choose, chooseNone, confirm, resolveAll, resolveUntilAsk,
  until, atStep, toMain, texts, life, zoneNames, healthy, compileCard, cardByName,
} from "./scenario.js";
import { decide } from "../ai.js";
import { allDecks } from "./helpers.js";
import { coverage } from "../overrides.js";

/** Resolve the stack, answering target prompts with `pick` (a label) and "may" prompts with yes, until priority comes back with an empty stack. */
function settle(g, pick, yes = true) {
  for (let i = 0; i < 60 && !g.over; i++) {
    const r = g.request;
    if (r.kind === "choose") choose(g, pick);
    else if (r.kind === "confirm") confirm(g, yes);
    else if (r.kind === "priority" && g.state.stack.length) g.respond({ type: "pass" });
    else break;
  }
}
const refresh = (g) => { g.markDirty(); g.refresh(true); g.refreshRequest(); };
const deliriumYard = ["Forest", "Lightning Bolt", "Sol Ring", "Llanowar Elves"]; // land, instant, artifact, creature

// ------------------------------------------------------------------ coverage
test("Temur Deserts deck: every card is fully automated", () => {
  const d = allDecks().find((x) => /Muad'Dib/.test(x.name));
  assert.ok(d, "the Muad'Dib deck exists");
  const bad = [...d.commanders, ...d.cards].filter((c) => !coverage(c).full).map((c) => c.name);
  assert.deepEqual([...new Set(bad)], []);
});

// ------------------------------------------------------------------ Muad'Dib
test("Delirium (reusable cond): counts card types among cards in your graveyard; a multi-type card counts each type", () => {
  const g = setup({ p0: { graveyard: ["Forest", "Lightning Bolt", "Sol Ring"] } });
  assert.equal(g.cardTypesIn(0).size, 3);
  assert.ok(!g.hasDelirium(0));
  assert.ok(!g.evalCond({ type: "delirium" }, { you: 0 }));
  place(g, 0, "graveyard", "Llanowar Elves");
  assert.ok(g.hasDelirium(0) && g.evalCond({ type: "delirium" }, { you: 0 }));
  assert.ok(!g.hasDelirium(1), "only your own graveyard");
  const h = setup({ p0: { graveyard: ["Sol Ring", "Forest"] } });
  place(h, 0, "graveyard", "Burnished Hart"); // Artifact Creature (two types at once)
  assert.equal(h.cardTypesIn(0).size, 3, "artifact, land, creature");
});

test("Muad'Dib: look at the top card any time; may play it only with delirium (land uses the land drop)", () => {
  const g = setup({ p0: { battlefield: ["Muad'Dib, Prophet Foretold"], graveyard: ["Forest", "Lightning Bolt", "Sol Ring"], library: ["Mountain"] } });
  toMain(g);
  assert.ok(g.canLookTop(0), "the look-at-top static is always on");
  assert.ok(!g.playFromTopObj(0), "no delirium yet");
  assert.ok(!hasAction(g, "Play Mountain"));
  place(g, 0, "graveyard", "Llanowar Elves"); // fourth card type
  refresh(g);
  assert.ok(g.playFromTopObj(0), "delirium: the top card is playable");
  assert.ok(hasAction(g, "Play Mountain"));
  act(g, "Play Mountain");
  assert.equal(byName(g, "Mountain").length, 1);
  assert.equal(g.state.players[0].landsPlayed, 1, "used the land drop");
  place(g, 0, "library", "Forest");
  refresh(g);
  assert.ok(!hasAction(g, "Play Forest"), "no second land drop");
  // leaving delirium turns it off again
  g.moveObj(card(g, "Sol Ring", "graveyard"), "exile", { quiet: true });
  refresh(g);
  assert.ok(!g.playFromTopObj(0));
  healthy(g);
});

test("Muad'Dib: a spell from the top of the library is cast normally (costs, timing) and the next card is exposed", () => {
  const g = setup({ p0: { battlefield: ["Muad'Dib, Prophet Foretold", "Forest", "Forest"], graveyard: deliriumYard, library: ["Forest", "Llanowar Elves"] } });
  toMain(g);
  assert.ok(g.playFromTopObj(0) && g.playFromTopObj(0).c.name === "Llanowar Elves");
  assert.ok(hasAction(g, "Cast Llanowar Elves"), "castable from the top");
  act(g, "Cast Llanowar Elves");
  assert.equal(g.state.stack.length, 1);
  assert.equal(g.state.players[0].library.length >= 1, true);
  resolveAll(g);
  assert.equal(byName(g, "Llanowar Elves").length, 1, "the Elves resolved onto the battlefield");
  assert.equal(g.playFromTopObj(0).c.name, "Forest", "the card below is now the top card");
  assert.ok(hasAction(g, "Play Forest"));
  healthy(g);
});

test("Muad'Dib: landfall — you may mill a card whenever a land you control enters", () => {
  const g = setup({ p0: { battlefield: ["Muad'Dib, Prophet Foretold"], hand: ["Forest"], library: ["Island", "Mountain"] } });
  toMain(g);
  act(g, "Play Forest");
  resolveAll(g);
  confirm(g, true);
  resolveAll(g);
  assert.deepEqual(zoneNames(g, 0, "graveyard"), ["Mountain"]);
  healthy(g);
});

// ------------------------------------------------------------------ Traverse the Ulvenwald
test("Traverse the Ulvenwald: a basic land card; with delirium a creature or land card instead", () => {
  const g = setup({ p0: { land: "Lightning Bolt", hand: ["Traverse the Ulvenwald"], battlefield: ["Forest"], library: ["Llanowar Elves", "Command Tower", "Island"] } });
  toMain(g);
  mana(g, 0, "{G}");
  act(g, "Cast Traverse the Ulvenwald");
  resolveUntilAsk(g);
  assert.equal(g.request.kind, "choose");
  assert.deepEqual(g.request.options.map((o) => o.label), ["Island"], "only the basic land is searchable");
  choose(g, "Island");
  resolveAll(g);
  assert.deepEqual(zoneNames(g, 0, "hand"), ["Island"]);

  const h = setup({ p0: { land: "Lightning Bolt", hand: ["Traverse the Ulvenwald"], battlefield: ["Forest"], graveyard: deliriumYard, library: ["Llanowar Elves", "Command Tower", "Island"] } });
  toMain(h);
  mana(h, 0, "{G}");
  act(h, "Cast Traverse the Ulvenwald");
  resolveUntilAsk(h);
  const labels = h.request.options.map((o) => o.label).sort();
  assert.deepEqual(labels, ["Command Tower", "Island", "Llanowar Elves"], "creature and land cards, not the instant");
  choose(h, "Llanowar Elves");
  resolveAll(h);
  assert.deepEqual(zoneNames(h, 0, "hand"), ["Llanowar Elves"]);
  healthy(g); healthy(h);
});

// ------------------------------------------------------------------ Ramunap Excavator
test("Ramunap Excavator: play lands from your graveyard (uses the land drop); spells are not castable from there", () => {
  const g = setup({ p0: { battlefield: ["Ramunap Excavator"], graveyard: ["Forest", "Lightning Bolt"] } });
  toMain(g);
  assert.ok(hasAction(g, "Play Forest"));
  mana(g, 0, "{R}");
  assert.ok(!hasAction(g, "Cast Lightning Bolt"));
  act(g, "Play Forest");
  assert.equal(byName(g, "Forest", "battlefield").length, 1);
  assert.deepEqual(zoneNames(g, 0, "graveyard"), ["Lightning Bolt"]);
  place(g, 0, "graveyard", "Mountain");
  refresh(g);
  assert.ok(!hasAction(g, "Play Mountain"), "land drop used");
  healthy(g);
  const h = setup({ p0: { graveyard: ["Forest"] } });
  toMain(h);
  assert.ok(!hasAction(h, "Play Forest"), "without the Excavator nothing can be played from the graveyard");
});

// ------------------------------------------------------------------ Dune Chanter
test("Dune Chanter: lands you control and land cards you own outside the battlefield are Deserts; opponents' lands are not", () => {
  const g = setup({ p0: { battlefield: ["Dune Chanter", "Forest"], hand: ["Mountain"], graveyard: ["Island"], library: ["Swamp"] }, p1: { battlefield: ["Island"], graveyard: ["Island"] } });
  const isDesert = (o) => o.c.subtypes.includes("desert");
  assert.ok(isDesert(one(g, "Forest")), "land you control");
  assert.ok(isDesert(card(g, "Mountain", "hand")), "land card in hand");
  assert.ok(isDesert(card(g, "Island", "graveyard")) || g.state.players[0].graveyard.some((id) => isDesert(g.obj(id))), "land card in your graveyard");
  assert.ok(isDesert(card(g, "Swamp", "library")), "land card in your library");
  assert.ok(!byName(g, "Island", "battlefield", 1).some(isDesert), "opponent's land");
  assert.ok(!g.state.players[1].graveyard.some((id) => isDesert(g.obj(id))), "opponent's graveyard land card");
  assert.ok(one(g, "Forest").c.subtypes.includes("forest"), "in addition to its other types");
  // a land drawn / entering later is a Desert too
  place(g, 0, "hand", "Plains");
  assert.ok(isDesert(card(g, "Plains", "hand")));
  // when the Chanter leaves, the type goes away everywhere
  g.destroy(one(g, "Dune Chanter"));
  refresh(g);
  assert.ok(!isDesert(one(g, "Forest")));
  assert.ok(!isDesert(card(g, "Mountain", "hand")));
  assert.ok(!isDesert(card(g, "Swamp", "library")));
  healthy(g);
});

test("Dune Chanter: lands tap for one mana of any colour", () => {
  const g = setup({ p0: { battlefield: ["Dune Chanter", "Forest", "Forest"], hand: ["Lightning Bolt"] } });
  toMain(g);
  // no red source except the Chanter's grant
  act(g, "Cast Lightning Bolt");
  while (g.request.kind === "choose") choose(g, "AI");
  resolveAll(g);
  assert.equal(life(g, 1), 37);
  healthy(g);
});

test("Dune Chanter: {T}: mill two cards, gain 1 life for each land card milled", () => {
  const g = setup({ p0: { battlefield: ["Dune Chanter"], library: ["Lightning Bolt", "Forest", "Island"] } });
  toMain(g);
  one(g, "Dune Chanter").sick = false;
  const l0 = life(g, 0);
  refresh(g);
  act(g, "Dune Chanter: ");
  resolveAll(g);
  assert.deepEqual(zoneNames(g, 0, "graveyard").sort(), ["Forest", "Island"]);
  assert.equal(life(g, 0), l0 + 2);
  healthy(g);
});

test("Dune Chanter makes lands Deserts for 'Sacrifice a Desert' costs (Hashep Oasis) and Desert counts", () => {
  const g = setup({ p0: { battlefield: ["Dune Chanter", "Hashep Oasis", "Forest", "Forest", "Forest", "Llanowar Elves"] } });
  toMain(g);
  one(g, "Dune Chanter").sick = false;
  refresh(g);
  assert.equal(g.find({ subtypes: ["desert"], controller: "you" }, { you: 0 }).length, 4, "Oasis + three Forests");
  // Hashep Oasis: {1}{G}{G}, {T}, Sacrifice a Desert: target creature gets +3/+3
  act(g, "Sacrifice a Desert");
  while (g.request.kind === "choose") { const o = g.request.options; choose(g, /acrifice/.test(g.request.prompt) ? o.find((x) => /Forest/.test(x.label)).label : "Llanowar Elves"); }
  resolveAll(g);
  assert.equal(byName(g, "Forest").length, 2, "a Forest was sacrificed as the Desert");
  assert.equal(one(g, "Llanowar Elves").c.power, 4);
  healthy(g);
});

// ------------------------------------------------------------------ Hedge Shredder
test("Hedge Shredder: land cards put into your graveyard from your library enter tapped (batched), causing landfall", () => {
  const g = setup({ p0: { battlefield: ["Hedge Shredder", "Chani, Blade of Sietch Tabr", "Dune Chanter"], library: ["Lightning Bolt", "Forest", "Island"] } });
  toMain(g);
  one(g, "Dune Chanter").sick = false;
  const chani = one(g, "Chani, Blade of Sietch Tabr");
  refresh(g);
  act(g, "Dune Chanter: ");
  settle(g, "Chani");
  assert.equal(byName(g, "Forest").length + byName(g, "Island").length, 2, "both milled lands were put onto the battlefield");
  assert.ok(byName(g, "Forest").concat(byName(g, "Island")).every((o) => o.tapped), "tapped");
  assert.deepEqual(zoneNames(g, 0, "graveyard"), [], "nothing left in the graveyard");
  assert.equal(chani.counters["+1/+1"], 2, "two Landfall triggers (Chani) — one per land entering");
  healthy(g);
});

test("Hedge Shredder: works for any library -> graveyard move of yours (mill) and ignores nonland cards and the opponent's library", () => {
  const g = setup({ p0: { battlefield: ["Hedge Shredder"], library: ["Forest", "Lightning Bolt"] }, p1: { library: ["Island"] } });
  toMain(g);
  g.mill(0, 2); // Bolt, Forest
  g.mill(1, 1);
  kick(g);
  resolveAll(g);
  assert.equal(byName(g, "Forest").length, 1);
  assert.deepEqual(zoneNames(g, 0, "graveyard"), ["Lightning Bolt"]);
  assert.deepEqual(zoneNames(g, 1, "graveyard"), ["Island"], "an opponent's milled land stays");
  healthy(g);
});

function kick(g) { if (g.request.kind === "priority") g.respond({ type: "pass" }); }

// ------------------------------------------------------------------ Desert Warfare
test("Desert Warfare: a sacrificed Desert comes back at the beginning of your next end step", () => {
  const g = setup({ p0: { battlefield: ["Desert Warfare", "Hashep Oasis", "Forest", "Forest", "Forest", "Llanowar Elves"] } });
  toMain(g);
  act(g, "Sacrifice a Desert");
  while (g.request.kind === "choose") { const o = g.request.options; choose(g, o.find((x) => x.label.includes("Hashep Oasis"))?.label || o[0].label); }
  resolveAll(g);
  assert.equal(byName(g, "Hashep Oasis", "battlefield").length, 0, "sacrificed");
  assert.equal(byName(g, "Hashep Oasis", "graveyard").length, 1);
  until(g, (r, st) => st.step === "end" && r.kind === "priority", 2000);
  resolveAll(g);
  assert.equal(byName(g, "Hashep Oasis", "battlefield").length, 1, "returned at the end step");
  healthy(g);
});

test("Desert Warfare: a Desert card milled or discarded from the library / hand returns at the end step; other lands and other zones don't", () => {
  const g = setup({ p0: { battlefield: ["Desert Warfare"], hand: ["Hashep Oasis", "Forest"], library: ["Bristling Backwoods", "Ipnu Rivulet"] } });
  toMain(g);
  g.mill(0, 1); // Ipnu Rivulet (Desert) from the library
  g.discardCard(card(g, "Hashep Oasis", "hand"));
  g.discardCard(card(g, "Forest", "hand")); // not a Desert
  kick(g);
  resolveAll(g);
  until(g, (r, st) => st.step === "end" && r.kind === "priority", 2000);
  resolveAll(g);
  assert.equal(byName(g, "Ipnu Rivulet").length, 1);
  assert.equal(byName(g, "Hashep Oasis").length, 1);
  assert.equal(byName(g, "Forest").length, 0);
  assert.deepEqual(zoneNames(g, 0, "graveyard"), ["Forest"]);
  healthy(g);
});

test("Desert Warfare: at the beginning of combat with five Deserts, create that many 1/1 R/G/W Sand Warriors with haste", () => {
  const g = setup({ p0: { battlefield: ["Desert Warfare", "Hashep Oasis", "Ipnu Rivulet", "Ramunap Ruins", "Desert of the Fervent", "Sunscorched Desert"] } });
  until(g, (r, st) => st.step === "beginCombat" && st.active === 0 && r.kind === "priority" && st.stack.length === 1, 2000);
  resolveAll(g);
  const ws = byName(g, "Sand Warrior");
  assert.equal(ws.length, 5);
  assert.deepEqual([...ws[0].c.colors].sort(), ["G", "R", "W"]);
  assert.ok(g.hasKw(ws[0], "haste"));
  assert.equal(ws[0].c.power + "/" + ws[0].c.toughness, "1/1");
  healthy(g);
  const h = setup({ p0: { battlefield: ["Desert Warfare", "Hashep Oasis", "Ipnu Rivulet", "Ramunap Ruins", "Desert of the Fervent"] } });
  until(h, (r, st) => st.step === "beginCombat" && st.active === 0 && r.kind === "priority", 2000);
  assert.equal(h.state.stack.length, 0, "four Deserts: no trigger");
});

// ------------------------------------------------------------------ Chani, Hydra, Strangler
test("Chani, Blade of Sietch Tabr: landfall +1/+1 counter; a Desert also gives vigilance, hexproof and haste", () => {
  const g = setup({ p0: { battlefield: ["Chani, Blade of Sietch Tabr", "Llanowar Elves"], hand: ["Forest", "Hashep Oasis"] } });
  toMain(g);
  const elves = one(g, "Llanowar Elves");
  act(g, "Play Forest");
  while (g.request.kind === "choose") choose(g, "Llanowar Elves");
  resolveAll(g);
  assert.equal(elves.counters["+1/+1"], 1);
  assert.ok(!g.hasKw(g.obj(elves.id), "hexproof"), "Forest is not a Desert");
  act(g, "Play Hashep Oasis"); // Chani's extra land drop
  while (g.request.kind === "choose") choose(g, "Llanowar Elves");
  resolveAll(g);
  const e = g.obj(elves.id);
  assert.equal(e.counters["+1/+1"], 2);
  assert.ok(g.hasKw(e, "hexproof") && g.hasKw(e, "vigilance") && g.hasKw(e, "haste"));
  healthy(g);
});

test("Sand Strangler: 3 damage to a creature only if you control a Desert or have a Desert card in your graveyard", () => {
  const run = (spec) => {
    const g = setup({ p0: { hand: ["Sand Strangler"], battlefield: ["Mountain", "Mountain", "Mountain", "Mountain", ...(spec.bf || [])], graveyard: spec.gy || [] }, p1: { battlefield: ["Llanowar Elves"] } });
    toMain(g);
    mana(g, 0, "{3}{R}");
    act(g, "Cast Sand Strangler");
    resolveUntilAsk(g);
    return g;
  };
  const a = run({});
  assert.equal(a.state.stack.length, 0);
  assert.equal(a.request.kind, "priority", "no trigger without a Desert");
  assert.equal(byName(a, "Llanowar Elves", "battlefield", 1).length, 1);
  for (const spec of [{ bf: ["Hashep Oasis"] }, { gy: ["Hashep Oasis"] }]) {
    const g = run(spec);
    settle(g, "Llanowar Elves");
    assert.equal(byName(g, "Llanowar Elves", "battlefield", 1).length, 0, "3 damage kills the Elves");
    healthy(g);
  }
});

test("Ramunap Hydra: +1/+1 as long as there is a Desert card in your graveyard (and another +1/+1 while you control a Desert)", () => {
  const base = setup({ p0: { battlefield: ["Ramunap Hydra"] } });
  const p0 = one(base, "Ramunap Hydra").c.power;
  const gy = setup({ p0: { battlefield: ["Ramunap Hydra"], graveyard: ["Hashep Oasis"] } });
  assert.equal(one(gy, "Ramunap Hydra").c.power, p0 + 1, "a Desert card in your graveyard");
  const notYours = setup({ p0: { battlefield: ["Ramunap Hydra"] }, p1: { graveyard: ["Hashep Oasis"] } });
  assert.equal(one(notYours, "Ramunap Hydra").c.power, p0, "an opponent's graveyard doesn't count");
  const both = setup({ p0: { battlefield: ["Ramunap Hydra", "Hashep Oasis"], graveyard: ["Ipnu Rivulet"] } });
  assert.equal(one(both, "Ramunap Hydra").c.power, p0 + 2);
  const forest = setup({ p0: { battlefield: ["Ramunap Hydra"], graveyard: ["Forest"] } });
  assert.equal(one(forest, "Ramunap Hydra").c.power, p0, "a plain Forest card is not a Desert");
  const chanter = setup({ p0: { battlefield: ["Ramunap Hydra", "Dune Chanter"], graveyard: ["Forest"] } });
  assert.equal(one(chanter, "Ramunap Hydra").c.power, p0 + 1, "Dune Chanter makes land cards in the graveyard Deserts");
});

// ------------------------------------------------------------------ Jessica, Blackblade
test("Reverend Mother Jessica: attacking taps up to one lesser-power creature of each opponent and goads it; prowess triggers twice", () => {
  const g = setup({ p0: { battlefield: ["Reverend Mother Jessica"] }, p1: { battlefield: ["Llanowar Elves", "Rampaging Baloths"] } });
  toMain(g);
  const jess = one(g, "Reverend Mother Jessica");
  jess.sick = false;
  refresh(g);
  until(g, (r) => r.kind === "attackers" || r.kind === "choose" || (r.kind === "priority" && g.state.step === "main2"), 500);
  assert.equal(g.request.kind, "attackers");
  const cand = g.request.candidates.find((c) => c.obj === jess.id);
  g.respond({ attacks: [{ obj: jess.id, defender: cand.defenders[0] }] });
  assert.equal(g.request.kind, "choose");
  const labels = g.request.options.map((o) => o.label);
  assert.ok(labels.some((l) => l.includes("Llanowar Elves")) && !labels.some((l) => l.includes("Baloths")), "only creatures with lesser power: " + labels.join(","));
  choose(g, "Llanowar Elves");
  resolveAll(g);
  const elves = byName(g, "Llanowar Elves", "battlefield", 1)[0];
  assert.ok(elves.tapped, "tapped");
  assert.ok(elves.c.goaded && elves.c.goaded.includes(0), "goaded by Jessica's controller");
  healthy(g);
});

test("Reverend Mother Jessica: 'Prowess, prowess' gives +2/+2 per noncreature spell", () => {
  const g = setup({ p0: { battlefield: ["Reverend Mother Jessica", "Forest"], hand: ["Lightning Bolt"] } });
  toMain(g);
  const j = one(g, "Reverend Mother Jessica");
  mana(g, 0, "{R}");
  act(g, "Cast Lightning Bolt");
  while (g.request.kind === "choose") choose(g, "AI");
  assert.equal(g.state.stack.length >= 1, true);
  resolveAll(g);
  assert.equal(g.obj(j.id).c.power, 2 + 2);
  healthy(g);
});

test("Blackblade Reforged: +1/+1 per land; Equip legendary creature {3} targets only legendary creatures, Equip {7} any creature", () => {
  const g = setup({ p0: { battlefield: ["Blackblade Reforged", "Muad'Dib, Prophet Foretold", "Llanowar Elves", "Forest", "Forest", "Forest"] } });
  toMain(g);
  const bb = one(g, "Blackblade Reforged");
  const mu = one(g, "Muad'Dib, Prophet Foretold"), elves = one(g, "Llanowar Elves");
  const legal = (i) => g.targetCandidates(bb.c.abilities[i].targets[0], bb, 0, { source: bb, you: 0 });
  const equipIdx = bb.c.abilities.map((a, i) => (a.synthetic === "equip" ? i : -1)).filter((i) => i >= 0);
  assert.equal(equipIdx.length, 2, "two equip abilities");
  const three = equipIdx.find((i) => bb.c.abilities[i].cost.mana === "{3}"), seven = equipIdx.find((i) => bb.c.abilities[i].cost.mana === "{7}");
  assert.deepEqual(legal(three), [mu.id], "the {3} equip may only target a legendary creature you control");
  assert.deepEqual(legal(seven).sort(), [elves.id, mu.id].sort(), "the {7} equip targets any creature");
  // only the {3} equip is affordable with 3 Forests + the Elves; its only legal target is chosen automatically
  const equips = g.request.actions.filter((a) => a.label.startsWith("Equip Blackblade"));
  assert.equal(equips.length, 1);
  g.respond({ type: "act", index: g.request.actions.indexOf(equips[0]) });
  resolveAll(g);
  assert.equal(bb.attachedTo, mu.id);
  assert.equal(g.obj(mu.id).c.power, 3 + 3, "+1/+1 for each of the three Forests");
  // with {7} available, the any-creature equip appears and may target the Elves
  mana(g, 0, "{7}");
  const both = g.request.actions.filter((a) => a.label.startsWith("Equip Blackblade"));
  assert.equal(both.length, 2);
  g.respond({ type: "act", index: g.request.actions.indexOf(both.find((a) => /7/.test(a.cost || ""))) });
  assert.equal(g.request.kind, "choose");
  assert.ok(g.request.options.some((o) => o.label.includes("Llanowar Elves")));
  choose(g, "Llanowar Elves");
  resolveAll(g);
  assert.equal(bb.attachedTo, elves.id);
  healthy(g);
});

// ------------------------------------------------------------------ Shai-Hulud
test("Shai-Hulud: destroys all artifacts and enchantments, then fetches a basic land or Desert per player who lost one (tapped)", () => {
  const g = setup({
    p0: { land: "Lightning Bolt", hand: ["Shai-Hulud"], battlefield: ["Forest", "Sol Ring", "Desert Warfare"], library: ["Island", "Hashep Oasis", "Command Tower"] },
    p1: { battlefield: ["Sol Ring"] },
  });
  toMain(g);
  mana(g, 0, "{6}{G}{G}{G}");
  act(g, "Cast Shai-Hulud");
  resolveUntilAsk(g);
  assert.equal(g.request.kind, "choose", g.request.prompt);
  assert.deepEqual(g.request.options.map((o) => o.label).sort(), ["Hashep Oasis", "Island"], "basic land cards and Desert cards only");
  assert.equal(g.request.max, 2, "two players controlled a destroyed permanent");
  choose(g, "Island", "Hashep Oasis");
  resolveAll(g);
  assert.equal(byName(g, "Sol Ring").length, 0);
  assert.equal(byName(g, "Desert Warfare").length, 0);
  assert.equal(byName(g, "Shai-Hulud").length, 1, "the Wurm itself stays");
  assert.ok(byName(g, "Island")[0].tapped && byName(g, "Hashep Oasis")[0].tapped);
  healthy(g);
});

test("Shai-Hulud: nothing destroyed, nothing fetched", () => {
  const g = setup({ p0: { land: "Lightning Bolt", hand: ["Shai-Hulud"], battlefield: ["Forest"], library: ["Island"] } });
  toMain(g);
  mana(g, 0, "{6}{G}{G}{G}");
  act(g, "Cast Shai-Hulud");
  resolveAll(g);
  assert.equal(g.request.kind, "priority");
  assert.equal(byName(g, "Island").length, 0);
  healthy(g);
});

// ------------------------------------------------------------------ Sandwurm Convergence
test("Sandwurm Convergence: creatures with flying can't attack you (or your planeswalkers); an end step makes a 5/5 Wurm", () => {
  const g = setup({ p0: { battlefield: ["Windrider Wizard", "Llanowar Elves"] }, p1: { battlefield: ["Sandwurm Convergence", "Jace Beleren"] }, first: 0 });
  const elves = one(g, "Llanowar Elves"); elves.sick = false;
  const angel = one(g, "Windrider Wizard"); angel.sick = false;
  until(g, (r) => r.kind === "attackers", 500);
  const ids = g.request.candidates.map((c) => c.obj);
  assert.ok(ids.includes(elves.id) && !ids.includes(angel.id), "the flier can't attack");
  const cand = g.request.candidates.find((c) => c.obj === elves.id);
  assert.ok(cand.defenders.includes("P1"));
  const ai = decide(g, g.request, { difficulty: "hard" });
  assert.ok(ai.attacks.every((a) => a.obj !== angel.id), "the AI's answer only attacks with legal creatures");
  healthy(g);
  const h = setup({ p0: { battlefield: ["Sandwurm Convergence"] } });
  until(h, (r, st) => st.step === "end" && r.kind === "priority" && st.stack.length === 1, 2000);
  resolveAll(h);
  const w = byName(h, "Wurm", "battlefield", 0)[0];
  assert.ok(w && w.c.power === 5 && w.c.toughness === 5);
});

// ------------------------------------------------------------------ Quicksilver Amulet
test("Quicksilver Amulet: {4},{T}: put a creature card from your hand onto the battlefield (instant speed)", () => {
  const g = setup({ p0: { battlefield: ["Quicksilver Amulet", "Forest", "Forest", "Forest", "Forest"], hand: ["Rampaging Baloths", "Lightning Bolt"] } });
  toMain(g);
  mana(g, 0, "{4}");
  act(g, "Quicksilver Amulet: ");
  resolveUntilAsk(g);
  assert.equal(g.request.kind, "choose");
  assert.deepEqual(g.request.options.map((o) => o.label), ["Rampaging Baloths"], "creature cards only");
  choose(g, "Rampaging Baloths");
  resolveAll(g);
  assert.equal(byName(g, "Rampaging Baloths").length, 1);
  assert.deepEqual(zoneNames(g, 0, "hand"), ["Lightning Bolt"]);
  assert.ok(one(g, "Quicksilver Amulet").tapped);
  healthy(g);
  // on the opponent's turn, too
  const h = setup({ p0: { battlefield: ["Quicksilver Amulet", "Forest", "Forest", "Forest", "Forest"], hand: ["Llanowar Elves"] }, first: 1 });
  until(h, (r, st) => r.kind === "priority" && r.player === 0 && st.active === 1, 500);
  mana(h, 0, "{4}");
  assert.ok(hasAction(h, "Quicksilver Amulet: "));
});

// ------------------------------------------------------------------ Voracious Fell Beast (regression)
test("Voracious Fell Beast: opponent sacrifices once, you get one Food, and no manual event fires", () => {
  const g = setup({ p0: { hand: ["Voracious Fell Beast"], battlefield: ["Forest", "Forest", "Forest"] }, p1: { battlefield: ["Llanowar Elves", "Llanowar Elves"] } });
  toMain(g);
  mana(g, 0, "{4}{B}{B}");
  act(g, "Cast Voracious Fell Beast");
  resolveUntilAsk(g);
  while (g.request.kind === "choose") choose(g, "Llanowar Elves");
  resolveAll(g);
  const ev = texts(g);
  assert.equal(byName(g, "Llanowar Elves", "battlefield", 1).length, 1, "exactly one creature sacrificed");
  assert.equal(byName(g, "Food").length, 1);
  assert.ok(!ev.some((t) => /Create a Food token for each creature sacrificed this way\./.test(t) && /manual|not automated/i.test(t)));
  healthy(g);
});

// ------------------------------------------------------------------ the AI
test("AI: plays a land from the top of its library (delirium) and a land from the graveyard (Excavator)", () => {
  const g = setup({ p0: { battlefield: ["Muad'Dib, Prophet Foretold"], graveyard: deliriumYard, library: ["Forest"] } });
  toMain(g);
  const a = decide(g, g.request, { difficulty: "hard" });
  const chosen = g.request.actions[a.index];
  assert.equal(chosen.type, "land", "the AI plays the land off the top");
  assert.equal(chosen.zone, "library");
  const h = setup({ p0: { battlefield: ["Ramunap Excavator"], graveyard: ["Forest"] } });
  toMain(h);
  const b = decide(h, h.request, { difficulty: "hard" });
  assert.equal(h.request.actions[b.index].zone, "graveyard");
});

test("AI: casts a spell from the top of its library with Muad'Dib", () => {
  const g = setup({ p0: { battlefield: ["Muad'Dib, Prophet Foretold", "Forest", "Forest"], graveyard: deliriumYard, library: ["Forest", "Llanowar Elves"] } });
  g.state.players[0].landsPlayed = 1; refresh(g);
  toMain(g);
  const a = decide(g, g.request, { difficulty: "hard" });
  const act0 = g.request.actions[a.index];
  assert.equal(act0.type, "cast");
  assert.equal(act0.zone, "library");
});

test("AI: uses Quicksilver Amulet to put a creature card it can't afford to cast onto the battlefield", () => {
  const g = setup({ p0: { battlefield: ["Quicksilver Amulet", "Forest", "Forest", "Forest", "Forest"], hand: ["Rampaging Baloths"] } });
  g.state.players[0].landsPlayed = 1;
  toMain(g);
  for (let i = 0; i < 80 && !g.over && !byName(g, "Rampaging Baloths").length; i++) {
    const r = g.request;
    g.respond(decide(g, r, { difficulty: "hard" }));
  }
  assert.equal(byName(g, "Rampaging Baloths").length, 1, "the AI activated the Amulet and chose its creature");
  healthy(g);
});

test("AI: picks the cheaper legal equip for Blackblade Reforged, on its best creature", () => {
  const g = setup({ p0: { battlefield: ["Blackblade Reforged", "Muad'Dib, Prophet Foretold", "Llanowar Elves", "Forest", "Forest", "Forest"] } });
  g.state.players[0].landsPlayed = 1;
  toMain(g);
  for (let i = 0; i < 40 && !g.over && !one(g, "Blackblade Reforged").attachedTo; i++) g.respond(decide(g, g.request, { difficulty: "hard" }));
  assert.equal(one(g, "Blackblade Reforged").attachedTo, one(g, "Muad'Dib, Prophet Foretold").id);
  healthy(g);
});

// ------------------------------------------------------------------ swaps from the collection (2026-12-22)
test("Arboreal Grazer: may put a land from hand onto the battlefield tapped, without using the land drop; Muad'Dib mills for it", () => {
  const g = setup({ p0: { hand: ["Arboreal Grazer", "Forest", "Sol Ring"], battlefield: ["Muad'Dib, Prophet Foretold"] } });
  toMain(g);
  mana(g, 0, "{G}");
  act(g, "Cast Arboreal Grazer");
  resolveUntilAsk(g);
  assert.deepEqual(g.request.options.map((o) => o.label), ["Forest"], "only land cards are offered");
  choose(g, "Forest");
  settle(g);
  assert.equal(one(g, "Forest", "battlefield", 0).tapped, true);
  assert.equal(g.state.players[0].landsPlayed, 0);
  assert.equal(g.state.players[0].graveyard.length, 1, "landfall milled a card");
  healthy(g);
});

test("Arboreal Grazer: choosing none keeps the land in hand", () => {
  const g = setup({ p0: { hand: ["Arboreal Grazer", "Forest"] } });
  toMain(g);
  mana(g, 0, "{G}");
  act(g, "Cast Arboreal Grazer");
  resolveUntilAsk(g);
  chooseNone(g);
  settle(g);
  assert.equal(byName(g, "Forest", "hand", 0).length, 1);
  healthy(g);
});

test("Coiling Oracle: a land on top enters the battlefield, anything else goes to hand", () => {
  for (const [top, zone] of [["Forest", "battlefield"], ["Lightning Bolt", "hand"]]) {
    const g = setup({ p0: { hand: ["Coiling Oracle"] } });
    toMain(g);
    place(g, 0, "library", top);
    const id = g.state.players[0].library.at(-1);
    assert.equal(g.obj(id).c.name, top, "set up on top");
    mana(g, 0, "{G}{U}");
    act(g, "Cast Coiling Oracle");
    settle(g);
    assert.equal(byName(g, top, zone, 0).length, 1, `${top} -> ${zone}`);
    healthy(g);
  }
});

test("Compulsive Research: draw three, then discard one land or any two cards", () => {
  for (const land of [true, false]) {
    const g = setup({ p0: { hand: ["Compulsive Research", "Forest", "Sol Ring", "Lightning Bolt"] } });
    toMain(g);
    mana(g, 0, "{2}{U}");
    act(g, "Cast Compulsive Research");
    choose(g, g.state.players[0].name);
    const before = g.state.players[0].hand.length;
    resolveUntilAsk(g);
    confirm(g, land);
    if (land) choose(g, "Forest"); else choose(g, "Sol Ring", "Lightning Bolt");
    settle(g);
    assert.equal(g.state.players[0].hand.length, before + 3 - (land ? 1 : 2));
    assert.equal(byName(g, "Forest", "graveyard", 0).length, land ? 1 : 0);
    healthy(g);
  }
});

test("Mirkwood Pathmaker: as big as your land count", () => {
  const g = setup({ p0: { battlefield: ["Mirkwood Pathmaker", "Forest", "Forest", "Forest"] } });
  toMain(g);
  const o = one(g, "Mirkwood Pathmaker");
  assert.deepEqual([o.c.power, o.c.toughness], [3, 3]);
  healthy(g);
});
