#!/usr/bin/env node
/* Edits data/cart.json, the shopping cart the app loads (Lists > Cart). Push it and the cart shows up on the phone:
   on its own, or as "Claude has a newer cart" when the cart was changed on the phone since.

   Usage:
     node tools/cart.mjs new [deck-id]                 start over with every card the In progress deck still needs
     node tools/cart.mjs list < list.txt               make the cart exactly this list (what the app's "Send this list to Claude" copies),
                                                       keeping prices and listings already found
     node tools/cart.mjs add "2 Sol Ring" "1 Farseek"  add cards by name ("(set) number" after the name picks a printing)
     node tools/cart.mjs remove "Sol Ring" …           take cards off
     node tools/cart.mjs move ck|ebay "Sol Ring" …     buy them at Card Kingdom, or where their picked listing is
     node tools/cart.mjs ck "Sol Ring" 2.49 "Star Trek Commander" NM 20     what Card Kingdom has: price, edition, condition, stock
     node tools/cart.mjs ck "Shai-Hulud" out                                not in stock there
     node tools/cart.mjs seller starcitygames "Star City Games" 99.9% 548K 1.99 "set Condition to Near Mint"
                                                       an eBay seller that counts as a shop, like Card Kingdom: user name, name to show, positive
                                                       feedback, items sold, shipping for a whole order, and a tip for adding cards there (optional).
                                                       --off=15 --over=15: the seller takes 15% off orders of $15 or more
     node tools/cart.mjs seller starcitygames off      stop using them as a shop
     node tools/cart.mjs ebay "Thumper" 880218384331 4.49 0 "Near mint · Dune #2924" --seller=rng-gamez [--find="Thumper"] [--rating=100%] [--note="…"]
                                                       pick a listing: item number, price, shipping, what it is. Moves the card to eBay, into that
                                                       seller's section when they're a shop, else under Other eBay sellers (give their --rating).
                                                       --find: words in a row in the listing's title that turn up only that copy on the seller's page.
                                                       --compare: note the price but keep the card at Card Kingdom
     node tools/cart.mjs added all | "Sol Ring" …      these are in Nate's real eBay cart now (the app then shows one checkout button for them)
     node tools/cart.mjs added none                    the eBay cart was emptied or ordered
     node tools/cart.mjs show                          every shop's list, totals and link, and any card that's over 50 cents cheaper at the other shop

   Card Kingdom fills a cart from one link (its deck builder). eBay has no such link, so keep the cards at two or three big, well-rated
   sellers: one address opens a seller's page with just these cards on it. No dependencies. */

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
else if (cmd === "seller"){
  const [id, name, rating, sold, ship, tip] = args; if (!/^[\w.-]+$/.test(id || "") || !name) die('Give the user name, then a name, feedback, items sold and shipping, or "off".');
  cart.sellers = cart.sellers || {}; if (name === "off") delete cart.sellers[id]; else cart.sellers[id] = Object.assign({ name, rating, sold, ship: +ship || 0 }, tip ? { tip } : {}, flags.off ? { off: +flags.off, over: +flags.over || 0 } : {});
} else if (cmd === "ck"){ const [n, price, edition, cond, stock] = args; find(n).ck = price === "out" ? { stock: 0 } : { price: +price, edition, cond, stock: +stock }; }
else if (cmd === "ebay"){
  const [n, id, price, ship, what] = args, it = find(n); if (!/^\d{9,}$/.test(id || "")) die("Give eBay's item number.");
  it.store = flags.compare ? "ck" : "ebay"; it.ebay = { url: "https://www.ebay.com/itm/" + id, price: +price, ship: +ship || 0, what };
  ["seller", "rating", "find", "note"].forEach((k) => { if (typeof flags[k] === "string") it.ebay[k] = flags[k]; });
} else if (cmd === "added"){
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  if (args[0] === "none") cart.items.forEach((it) => { if (it.ebay) delete it.ebay.added; });
  else (args[0] === "all" ? cart.items.filter((it) => it.store === "ebay" && it.ebay) : args.map(find)).forEach((it) => { it.ebay.added = day; });
} else if (cmd !== "show") die("Unknown command: " + cmd + ". See the top of tools/cart.mjs.");

if (cmd !== "show"){
  cart.updated = new Date().toISOString().slice(0, 19);
  if (cmd === "ck" || cmd === "ebay") cart.checked = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const { items, ...head } = cart;
  await writeFile(CART, JSON.stringify(head).slice(0, -1) + ',"items":[\n' + items.map((it) => JSON.stringify(it)).join(",\n") + "\n]}\n");
}
if (cmd !== "ck" && cmd !== "ebay"){
  const sellers = cart.sellers || {}, shopOf = (it) => it.store !== "ebay" ? "ck" : sellers[(it.ebay || {}).seller] ? it.ebay.seller : "ebay";
  const cut = (s, sum) => { const x = sellers[s]; return x && x.off && sum >= x.over ? Math.round(sum * x.off) / 100 : 0; }, special = (it) => { const c = card(it); return !!(c && c.flavor_name) || it.set === "sld" || it.finish !== "nonfoil"; };
  const count = (l) => l.reduce((a, it) => a + it.qty, 0), offer = (it, s) => (s === "ck" ? it.ck : it.ebay) || {};
  const tag = (it) => it.qty + " " + it.name + ((card(it) || {}).flavor_name ? " [" + card(it).flavor_name + "]" : "");
  // The same card at the other shop, when both have it. An eBay seller's discount counts.
  const other = (it, s, rate) => { const a = it.ck || {}, b = it.ebay || {}, x = sellers[b.seller]; if (special(it) || a.price == null || b.price == null) return ""; const mine = s === "ck" ? a.price : b.price * rate, theirs = s === "ck" ? b.price * (x && x.off ? 1 - x.off / 100 : 1) : a.price; return "   (" + (s === "ck" ? "eBay " : "CK ") + money(theirs) + (theirs < mine - 0.505 ? ", CHEAPER THERE" : "") + ")"; };
  let all = 0;
  ["ck", ...Object.keys(sellers), "ebay"].forEach((s) => {
    const list = cart.items.filter((it) => shopOf(it) === s).sort((a, b) => (offer(b, s).price || 0) - (offer(a, s).price || 0)); if (!list.length) return;
    const ship = s === "ck" ? 0 : s === "ebay" ? list.reduce((a, it) => a + (offer(it, s).ship || 0), 0) : sellers[s].ship || 0, goods = list.reduce((a, it) => a + (offer(it, s).price || 0) * it.qty, 0), sum = goods - cut(s, goods) + ship, none = list.filter((it) => offer(it, s).price == null).length;
    all += sum;
    console.log("\n" + (s === "ck" ? "Card Kingdom" : s === "ebay" ? "Other eBay sellers" : sellers[s].name + " (eBay, " + sellers[s].rating + " positive, " + sellers[s].sold + " sold)") + ": " + count(list) + " cards, " + money(sum) + (cut(s, goods) ? " after " + sellers[s].off + "% off" : "") + (ship ? " with " + money(ship) + " shipping" : "") + (none ? " (" + none + " not priced)" : ""));
    list.forEach((it) => { const o = offer(it, s); console.log("  " + tag(it) + (s === "ck" ? (it.ck ? (o.price != null ? "  " + money(o.price) + "  " + o.edition + " " + o.cond : "  OUT OF STOCK") : "") : it.ebay ? "  " + money(o.price) + "  " + o.what + "  " + o.url + (s === "ebay" && o.seller ? "  " + o.seller : "") : "  NO LISTING YET") + other(it, s, goods ? 1 - cut(s, goods) / goods : 1)); });
    if (s === "ck") console.log("  -> https://www.cardkingdom.com/builder?c=" + encodeURIComponent(list.map((it) => it.qty + " " + ((card(it) || {}).faces?.length && !/^(Instant|Sorcery|Enchantment — Room)/.test(card(it).type_line) ? it.name.split(" // ")[0] : it.name)).join("\n")));
    else if (s !== "ebay"){
      const q = "(" + list.map((it) => '"' + (it.ebay.find || it.name.split(" // ")[0]) + '"').join(",") + ")";
      console.log("  -> https://www.ebay.com/sch/183454/i.html?_nkw=" + encodeURIComponent(q) + "&_ssn=" + s + "&LH_BIN=1&_oac=1&_sop=16&Card%2520Condition=Near%2520Mint%2520or%2520Better&_dcat=183454" + (q.length > 300 ? "   (" + q.length + " characters: the app splits it)" : ""));
    }
  });
  console.log("\nTotal: " + count(cart.items) + " cards, " + money(all));
}
