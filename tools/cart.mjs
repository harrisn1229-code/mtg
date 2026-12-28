#!/usr/bin/env node
/* Edits data/cart.json, the shopping cart the app loads (Lists > Cart). Push it and the cart shows up on the phone:
   on its own, or as "Claude has a newer cart" when the cart was changed on the phone since.

   Usage:
     node tools/cart.mjs new [deck-id]                 start over with every card the In progress deck still needs
     node tools/cart.mjs list < list.txt               make the cart exactly this list (what the app's "Send this list to Claude" copies),
                                                       keeping prices and listings already found
     node tools/cart.mjs add "2 Sol Ring" "1 Farseek"  add cards by name ("(set) number" after the name picks a printing)
     node tools/cart.mjs remove "Sol Ring" …           take cards off
     node tools/cart.mjs move ck|ebay "Sol Ring" …     buy them at the other shop
     node tools/cart.mjs ck "Sol Ring" 2.49 "Star Trek Commander" NM 20     what Card Kingdom has: price, edition, condition, stock
     node tools/cart.mjs ck "Shai-Hulud" out                                not in stock there
     node tools/cart.mjs ebay "Thumper" 880218384331 4.49 0 "Near mint · Dune #2924" [--top] [--seller=name] [--find="Thumper"] [--note="…"]
                                                       pick a listing: item number, price, shipping, what it is. Moves the card to eBay.
                                                       --top: top-rated seller. --seller: groups cards that ship together.
                                                       --find: the name in the listing's title when it isn't the card's own.
     node tools/cart.mjs show                          both lists, totals and the Card Kingdom link

   Card Kingdom fills a cart from one link (its deck builder); eBay has no such link, so each card carries a listing. No dependencies. */

import { readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "data"), CART = join(DATA, "cart.json");
const fold = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const money = (n) => "$" + n.toFixed(2);
const die = (m) => { console.error(m); process.exit(1); };
const seed = JSON.parse(await readFile(join(DATA, "seed.json"), "utf8"));
const card = (e) => seed.cards[e.set + ":" + e.cn];
let cart = await readFile(CART, "utf8").then(JSON.parse, () => ({ app: "mtg-cart", items: [] }));

const flags = {}, args = [];
process.argv.slice(2).forEach((a) => { const m = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(a); if (m) flags[m[1]] = m[2] ?? true; else args.push(a); });
const cmd = args.shift() || "show";

const find = (name) => cart.items.find((it) => fold(it.name) === fold(name) || fold((card(it) || {}).flavor_name) === fold(name)) || die('Not in the cart: "' + name + '"');
// Printings already in the seed; anything else is looked up by the app when it loads the cart.
const lookup = (name) => { const k = Object.keys(seed.cards).find((x) => [seed.cards[x].name, seed.cards[x].flavor_name, seed.cards[x].name.split(" // ")[0]].some((n) => n && fold(n) === fold(name))); return k && seed.cards[k]; };

// "2 Sol Ring", "1 Shai-Hulud (sld) 2920" or "1 Hedge Shredder (sld) 2928 foil".
function parse(line){
  const m = /^(?:(\d+)x?\s+)?(.+?)(?:\s+\(([a-z0-9]+)\)\s+(\S+)(?:\s+(foil|etched))?)?$/i.exec(line.trim()), print = m[3] && { set: m[3].toLowerCase(), cn: m[4] }, c = print ? card(print) : lookup(m[2]);
  return Object.assign({ name: c ? c.name : m[2] }, print || (c ? { set: c.set, cn: c.cn } : {}), { finish: (m[5] || "nonfoil").toLowerCase(), qty: +(m[1] || 1), store: "ck" });
}
const known = (it) => cart.items.find((x) => fold(x.name) === fold(it.name));

function needed(deck){
  const free = {};
  Object.values(seed.collection).forEach((e) => { const c = card(e); if (c) free[c.oracle_id] = (free[c.oracle_id] || 0) + e.qty; });
  seed.decks.filter((d) => d.status === "built").forEach((d) => d.entries.forEach((e) => { const c = card(e); if (c) free[c.oracle_id] = (free[c.oracle_id] || 0) - e.qty; }));
  return deck.entries.filter((e) => { const c = card(e); return c && !/Basic Land/.test(c.type_line) && Math.max(0, free[c.oracle_id] || 0) < e.qty; })
    .map((e) => ({ name: card(e).name, set: e.set, cn: e.cn, finish: e.finish, qty: e.qty, store: "ck" }));
}

if (cmd === "new"){
  const deck = args[0] ? seed.decks.find((d) => d.id === args[0]) : seed.decks.find((d) => d.status === "building");
  if (!deck) die("No such deck. Decks: " + seed.decks.map((d) => d.id).join(", "));
  cart = { app: "mtg-cart", updated: "", checked: "", title: deck.name.split(/ — | - /)[0], deck: deck.id, items: needed(deck) };
} else if (cmd === "add") args.forEach((line) => {
  const it = parse(line), ex = known(it);
  if (ex) ex.qty += it.qty; else cart.items.push(it);
}); else if (cmd === "list"){
  const lines = readFileSync(0, "utf8").split("\n").map((l) => l.trim()).filter((l) => /^\d+x?\s+\S/i.test(l)); if (!lines.length) die("No card lines on stdin. One per line: 1 Sol Ring");
  const items = lines.map((l) => { const it = parse(l), ex = known(it); return ex ? Object.assign({}, ex, { qty: it.qty }) : it; });
  cart.items = items;
} else if (cmd === "remove") args.forEach((n) => { const it = find(n); cart.items = cart.items.filter((x) => x !== it); });
else if (cmd === "move"){ const to = args.shift(); if (to !== "ck" && to !== "ebay") die("Move to ck or ebay."); args.forEach((n) => { find(n).store = to; }); }
else if (cmd === "ck"){ const [n, price, edition, cond, stock] = args; find(n).ck = price === "out" ? { stock: 0 } : { price: +price, edition, cond, stock: +stock }; }
else if (cmd === "ebay"){
  const [n, id, price, ship, what] = args, it = find(n); if (!/^\d{9,}$/.test(id || "")) die("Give eBay's item number.");
  it.store = "ebay"; it.ebay = { url: "https://www.ebay.com/itm/" + id, price: +price, ship: +ship || 0, what };
  if (flags.top) it.ebay.top = true;
  ["seller", "find", "note"].forEach((k) => { if (typeof flags[k] === "string") it.ebay[k] = flags[k]; });
} else if (cmd !== "show") die("Unknown command: " + cmd + ". See the top of tools/cart.mjs.");

if (cmd !== "show"){
  cart.updated = new Date().toISOString().slice(0, 19);
  if (cmd === "ck" || cmd === "ebay") cart.checked = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const { items, ...head } = cart;
  await writeFile(CART, JSON.stringify(head).slice(0, -1) + ',"items":[\n' + items.map((it) => JSON.stringify(it)).join(",\n") + "\n]}\n");
}
if (cmd !== "ck" && cmd !== "ebay"){
  const ck = cart.items.filter((it) => it.store !== "ebay"), eb = cart.items.filter((it) => it.store === "ebay"), seen = new Set();
  const count = (l) => l.reduce((a, it) => a + it.qty, 0), sum = (l, k) => l.reduce((a, it) => a + ((it[k] || {}).price || 0) * it.qty, 0);
  const ship = eb.reduce((a, it) => { const l = it.ebay || {}; if (!l.ship || (l.seller && seen.has(l.seller))) return a; seen.add(l.seller); return a + l.ship; }, 0);
  const tag = (it) => it.qty + " " + it.name + ((card(it) || {}).flavor_name ? " [" + card(it).flavor_name + "]" : "");
  console.log("Card Kingdom: " + count(ck) + " cards, " + money(sum(ck, "ck")) + (ck.some((it) => !it.ck) ? " (" + ck.filter((it) => !it.ck).length + " not priced)" : ""));
  ck.forEach((it) => console.log("  " + tag(it) + (it.ck ? (it.ck.price != null ? "  " + money(it.ck.price) + "  " + it.ck.edition + " " + it.ck.cond : "  OUT OF STOCK") : "")));
  console.log("eBay: " + count(eb) + " cards, " + money(sum(eb, "ebay") + ship) + " with shipping");
  eb.forEach((it) => console.log("  " + tag(it) + (it.ebay ? "  " + money(it.ebay.price) + "  " + it.ebay.what + "  " + it.ebay.url : "  NO LISTING YET")));
  if (ck.length) console.log("\nCard Kingdom link:\nhttps://www.cardkingdom.com/builder?c=" + encodeURIComponent(ck.map((it) => it.qty + " " + ((card(it) || {}).faces?.length && !/^(Instant|Sorcery|Enchantment — Room)/.test(card(it).type_line) ? it.name.split(" // ")[0] : it.name)).join("\n")));
}
