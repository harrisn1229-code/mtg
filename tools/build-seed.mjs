#!/usr/bin/env node
/* Publishes the decks in decks/*.txt into data/seed.json — what the app loads on first launch and
   what every device syncs its published decks from. The repo is the only source: the collection,
   wishlist and price tiers already in data/seed.json are kept as they are.

   Usage:  node tools/build-seed.mjs

   Deck file format (decks/<id>.txt; the file name is the deck id):
     name: Muad'Dib, Prophet Foretold — Temur Deserts
     format: commander
     commander: Muad'Dib, Prophet Foretold
     archetype: Deserts / landfall
     bracket: 3
     status: building            building (in progress) | built | wishlist
     created: 2026-12-01
     updated: 2026-12-01

     # Commander
     1 Muad'Dib, Prophet Foretold (sld) 2918 *F* // what the card does in this deck
     # Ramp
     1 Sol Ring                  name only: Scryfall's default printing (marked as a guess)
     1 Arcane Signet (ltc) 273 ?   "?" after the number: printing is a guess

   Card data for printings not already in the seed comes from the Scryfall API
   (https://scryfall.com/docs/api). Card records no longer used anywhere are dropped. No dependencies. */

import { readFile, writeFile, readdir } from "node:fs/promises";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "seed.json");
const DECKS = join(ROOT, "decks");
const API = "https://api.scryfall.com";
const HEADERS = { "User-Agent": "mtg-seed-builder/1.0", "Accept": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, opts = {}) {
  // Scryfall asks for under 10 requests a second, and far fewer on /cards/search.
  const pace = path.startsWith("/cards/search") ? 600 : 120;
  for (let attempt = 0; ; attempt++) {
    await sleep(pace);
    const res = await fetch(API + path, { ...opts, headers: { ...HEADERS, ...(opts.headers || {}) } });
    if (res.status === 404) return null;
    if (res.status === 429 && attempt < 6) { await sleep(2000 * (attempt + 1)); continue; }
    if (!res.ok) throw new Error(`Scryfall ${res.status} for ${path}`);
    return res.json();
  }
}

/* Keep only what the app renders. */
function trim(c) {
  const face0 = (c.card_faces && c.card_faces[0]) || {};
  const img = (u) => (u && u.normal ? u.normal.split("?")[0] : null);
  const out = {
    id: c.id,
    oracle_id: c.oracle_id || face0.oracle_id || null,
    name: c.name,
    set: c.set,
    set_name: c.set_name,
    cn: c.collector_number,
    rarity: c.rarity,
    released: c.released_at,
    mana_cost: c.mana_cost ?? face0.mana_cost ?? "",
    cmc: c.cmc ?? 0,
    type_line: c.type_line ?? face0.type_line ?? "",
    oracle_text: c.oracle_text ?? "",
    colors: c.colors ?? face0.colors ?? [],
    color_identity: c.color_identity ?? [],
    legal_commander: (c.legalities && c.legalities.commander) || "not_legal",
    img: img(c.image_uris) || img(face0.image_uris),
    finishes: c.finishes || [],
    prices: {
      usd: c.prices?.usd ?? null,
      usd_foil: c.prices?.usd_foil ?? null,
      usd_etched: c.prices?.usd_etched ?? null,
    },
  };
  if (c.power != null) out.pt = `${c.power}/${c.toughness}`;
  if (c.loyalty != null) out.loyalty = c.loyalty;
  if (c.flavor_name) out.flavor_name = c.flavor_name;
  if (c.game_changer) out.game_changer = true;
  if (c.card_faces && c.card_faces.length > 1) {
    out.faces = c.card_faces.map((f) => ({
      name: f.name,
      mana_cost: f.mana_cost || "",
      type_line: f.type_line || "",
      oracle_text: f.oracle_text || "",
      pt: f.power != null ? `${f.power}/${f.toughness}` : undefined,
      img: img(f.image_uris) || undefined,
    }));
  }
  return out;
}

/* ---------- deck files ---------- */

const LINE = /^\s*(\d+)\s+(.+?)(?:\s+\(([a-z0-9]{3,5})\)\s*(\S+?)(\s+\?)?)?(?:\s+\*(F|E)\*)?\s*$/i;

function parseDeckFile(text, id) {
  const head = {}, entries = [];
  let section = "Main", inList = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const kv = !inList && line.match(/^([a-z_]+):\s*(.*)$/i);
    if (kv) { head[kv[1].toLowerCase()] = kv[2].trim(); continue; }
    inList = true;
    if (line.startsWith("#")) { section = line.replace(/^#+\s*/, "") || "Main"; continue; }
    // Card names can contain " // " (two-faced cards), so a note starts after the "(set) number" part.
    const at = line.search(/\([a-z0-9]{3,5}\)\s*\S/i);
    const cut = line.indexOf(" // ", at >= 0 ? at : 0);
    const note = cut >= 0 ? line.slice(cut + 4).trim() : "";
    const m = (cut >= 0 ? line.slice(0, cut) : line).match(LINE);
    if (!m) { console.warn(`  [${id}] skipped line: ${line}`); continue; }
    const e = { qty: Number(m[1]), name: m[2].trim(), section };
    if (m[3]) { e.set = m[3].toLowerCase(); e.cn = m[4]; if (m[5]) e.guess = true; }
    e.finish = m[6] ? (m[6].toUpperCase() === "E" ? "etched" : "foil") : "nonfoil";
    if (note) e.note = note;
    entries.push(e);
  }
  const s = String(head.status || "").toLowerCase();
  const status = s === "owned" ? "built" : /^in[ -]?progress$/.test(s) ? "building" : s;
  return {
    id,
    name: head.name || id,
    format: head.format || "commander",
    commander: head.commander || null,
    archetype: head.archetype || null,
    bracket: head.bracket ? Number(head.bracket) : null,
    ...(/^(building|built|wishlist)$/.test(status) ? { status } : {}),
    created: head.created || null,
    updated: head.updated || null,
    entries,
  };
}

/* ---------- Scryfall lookups ---------- */

const cards = {};            // "<set>:<cn>" -> trimmed card
const pk = (set, cn) => `${set}:${cn}`;

async function fetchPrintings(ids) {
  const want = [...new Set(ids)].filter((k) => !cards[k]);
  for (let i = 0; i < want.length; i += 75) {
    const chunk = want.slice(i, i + 75);
    const body = { identifiers: chunk.map((k) => { const [set, ...rest] = k.split(":"); return { set, collector_number: rest.join(":") }; }) };
    const res = await api("/cards/collection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    for (const c of res.data) cards[pk(c.set, c.collector_number)] = trim(c);
    for (const nf of res.not_found || []) console.warn("  not found:", JSON.stringify(nf));
    process.stdout.write(`  printings ${Math.min(i + 75, want.length)}/${want.length}\r`);
  }
  if (want.length) process.stdout.write("\n");
}

const byName = {};           // lowercased name -> "<set>:<cn>"
const nameKey = (n) => n.toLowerCase();

/* Name-only rows: one batched lookup, which returns Scryfall's default printing. */
async function fetchNames(names) {
  const want = [...new Set(names.map(nameKey))].filter((n) => !byName[n]);
  for (let i = 0; i < want.length; i += 75) {
    const chunk = want.slice(i, i + 75);
    const res = await api("/cards/collection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifiers: chunk.map((name) => ({ name })) }) });
    for (const c of res.data) {
      const k = pk(c.set, c.collector_number);
      cards[k] = cards[k] || trim(c);
      byName[nameKey(c.name)] = k;
      if (c.card_faces) byName[nameKey(c.card_faces[0].name)] = k;
      if (c.flavor_name) byName[nameKey(c.flavor_name)] = k;
    }
    for (const nf of res.not_found || []) console.warn("  not found:", JSON.stringify(nf));
  }
}

/* The cheapest paper printing, used as a price floor for owned cards whose printing is unknown. */
async function cheapestByName(name) {
  const q = encodeURIComponent(`!"${name}" game:paper`);
  const res = await api(`/cards/search?q=${q}&unique=prints&order=usd&dir=asc`);
  const pick = res && res.data && (res.data.find((c) => c.prices && c.prices.usd) || res.data[0]);
  if (!pick) return null;
  const k = pk(pick.set, pick.collector_number);
  cards[k] = cards[k] || trim(pick);
  return k;
}

/* ---------- build ---------- */

const prev = JSON.parse(await readFile(OUT, "utf8"));
Object.assign(cards, prev.cards || {});
for (const [k, c] of Object.entries(cards)) {
  byName[nameKey(c.name)] ??= k;
  if (c.flavor_name) byName[nameKey(c.flavor_name)] ??= k;
}

const files = (await readdir(DECKS)).filter((f) => f.endsWith(".txt")).sort();
const decks = [];
for (const f of files) decks.push(parseDeckFile(await readFile(join(DECKS, f), "utf8"), basename(f, ".txt")));

await fetchPrintings(decks.flatMap((d) => d.entries.filter((e) => e.set && e.cn).map((e) => pk(e.set, e.cn))));
const known = (e) => e.set && e.cn && cards[pk(e.set, e.cn)];
await fetchNames(decks.flatMap((d) => d.entries.filter((e) => !known(e)).map((e) => e.name)));

for (const d of decks) {
  const out = [];
  for (const e of d.entries) {
    let set = e.set, cn = e.cn, inferred = !!e.guess;
    if (!known(e)) {
      const k = byName[nameKey(e.name)];
      if (!k) { console.warn(`  [${d.name}] dropped: ${e.name}`); continue; }
      set = cards[k].set; cn = cards[k].cn; inferred = true;
    }
    const row = { set, cn, finish: e.finish, qty: e.qty, section: e.section };
    if (inferred) row.printing_inferred = true;
    if (e.note) row.note = e.note;
    out.push(row);
  }
  d.entries = out;
  d.count = out.reduce((n, e) => n + e.qty, 0);
}

// Keep card records only for what the collection, wishlist and decks use.
const used = new Set();
for (const v of Object.values(prev.collection || {})) used.add(pk(v.set, v.cn));
for (const v of Object.values(prev.wishlist || {})) used.add(pk(v.set, v.cn));
for (const d of decks) for (const e of d.entries) used.add(pk(e.set, e.cn));
const kept = {};
for (const k of [...used].sort()) if (cards[k]) kept[k] = cards[k];

const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
const seed = {
  app: "mtg",
  seedVersion: stamp,
  pricedAt: prev.pricedAt || stamp.slice(0, 10),
  config: prev.config || { tiers: [2, 10, 40] },
  collection: prev.collection || {},
  wishlist: prev.wishlist || {},
  decks,
  cards: kept,
};
await writeFile(OUT, JSON.stringify(seed));

console.log(`Wrote ${OUT} (${stamp}) · ${Object.keys(kept).length} card records`);
for (const d of decks) console.log(`  deck: ${d.name} — ${d.count} cards${d.status ? " · " + d.status : ""}`);
