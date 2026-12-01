// engine-m5.js — mechanics for the Muad'Dib / Deserts deck (overrides-3.js), mixed into the Game prototype
// (see SPEC-NOTES.md "Deserts deck (overrides-3)"). Everything here is a reusable rule, never a card-name check:
//   * delirium                       -> cardTypesIn(p, zone), hasDelirium(p), Cond {type:"delirium", n?, who?}
//   * "play lands from your graveyard" -> mayPlayLandsFromGy(p)  (static {type:"playLandsFromGy"}; used by engine-actions)
//   * "land cards you own that aren't on the battlefield are Deserts" -> static {type:"offZoneTypes", types, addSubtypes}
//       m5Refresh(statics) keeps `this._offTypes`; baseC() applies it to cards in hand / library / graveyard / exile / command.
// Every generator ends in `$` and is called with `yield*`.

/** The nine card types delirium counts (a multi-type card counts each; "tribal" is the old name of "kindred"). */
export const CARD_TYPES = ["artifact", "battle", "creature", "enchantment", "instant", "kindred", "land", "planeswalker", "sorcery"];

export const m5Methods = {
  // ================================================================ delirium
  /** The set of card types among the cards in player p's `zone` (default graveyard). */
  cardTypesIn(p, zone = "graveyard") {
    const ts = new Set();
    const pl = this.state.players[p];
    if (!pl) return ts;
    for (const id of pl[zone] || []) {
      const o = this.state.objects[id];
      for (const t of (o && o.c ? o.c.types : [])) { const k = t === "tribal" ? "kindred" : t; if (CARD_TYPES.includes(k)) ts.add(k); }
    }
    return ts;
  },
  /** Delirium: four or more card types among the cards in p's graveyard. */
  hasDelirium(p, n = 4) { return this.cardTypesIn(p).size >= n; },
  /** Conditions of this module: {type:"delirium", n?:4, who?:"you"}. undefined = not ours. */
  m5Cond(t, C, ctx) {
    if (t === "delirium") {
      const ps = this.playersOf(this.refsSync(C.who ?? "you", ctx));
      return ps.some((p) => this.hasDelirium(p, C.n ?? 4));
    }
    return undefined;
  },

  // ================================================================ play lands from the graveyard (Ramunap Excavator)
  mayPlayLandsFromGy(p) { return (this._statics || []).some((s) => s.st.type === "playLandsFromGy" && s.you === p); },

  // ================================================================ types added to cards that aren't on the battlefield (Dune Chanter)
  /** Called from refresh() with the active statics: remember the {type:"offZoneTypes"} effects and, when they changed,
   *  recompute the characteristics of the land cards outside the battlefield. */
  m5Refresh(act) {
    const offs = [];
    for (const s of act) if (s.st.type === "offZoneTypes") offs.push({ you: s.you, types: s.st.types || ["land"], subtypes: (s.st.addSubtypes || []).map((x) => String(x).toLowerCase()) });
    const sig = offs.length || (this._offTypes && this._offTypes.length) ? JSON.stringify(offs) : "";
    if (sig === (this._offSig || "")) return;
    this._offSig = sig;
    this._offTypes = offs;
    for (const o of Object.values(this.state.objects)) {
      if (!o || o.isAbility || !o.def || o.zone === "battlefield" || o.zone === "stack" || o.zone === "gone" || o.zone === "emblem" || o.zone === "phased") continue;
      if (!o.def.types.includes("land")) continue;
      o.c = this.baseC(o);
    }
  },
  /** Apply the off-zone type additions to a freshly built characteristics object `c` of card `o` (called from baseC). */
  m5OffZone(c, o) {
    if (!this._offTypes || !this._offTypes.length) return;
    if (o.zone === "battlefield" || o.zone === "stack" || o.zone === "gone" || o.zone === "phased") return;
    for (const ot of this._offTypes) {
      if (ot.you !== o.owner || !ot.types.some((t) => c.types.includes(t))) continue;
      for (const s of ot.subtypes) if (!c.subtypes.includes(s)) c.subtypes.push(s);
    }
  },
};
