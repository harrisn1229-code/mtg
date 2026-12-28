#!/usr/bin/env python3
"""Build data/swaps.json, the alternatives the app's Swap screen shows, from swaps/<deck id>.json.

swaps/<deck id>.json is a list of jobs. Each job names the deck cards that do it and what could replace them, best first:
  [{"job": "Counters a spell", "for": ["Counterspell"], "picks": [["Negate", "What it does in this deck."], ...]}]

Card data and the ban list come from a checkout of taw/magic-search-engine (rebuilt from Scryfall and MTGJSON about daily):
  git clone --depth 1 --filter=blob:none --no-checkout https://github.com/taw/magic-search-engine mse
  cd mse && git checkout HEAD -- index/cards.jsonl index/scryfall_ids.txt index/sets.json index/banlist_history.json
  python3 tools/build-swaps.py --index mse/index

It stops when a pick isn't a card, isn't legal in Commander, is outside the deck's colors or is already in the deck.
"""
import argparse, json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RARITY = {0: "common", 1: "common", 2: "uncommon", 3: "rare", 4: "mythic", 5: "special"}
TWO_SIDED = ("transform", "modaldfc", "modal_dfc", "double_faced", "reversible_card")


def fold(s):
    return unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower().strip()


def cost(m):
    return re.sub(r"\{([^}]*)\}", lambda x: "{" + x.group(1).upper() + "}", m or "")


def colors(s):
    return [c for c in "WUBRG" if c.lower() in (s or "")]


def type_line(c):
    left = " ".join((c.get("tp") or []) + (c.get("t") or []))
    sub = " ".join(c.get("tb") or [])
    return left + (" — " + sub if sub else "")


def pt(c):
    return f"{c['p']}/{c['to']}" if c.get("p") is not None and c.get("to") is not None else None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--index", required=True, type=Path)
    ap.add_argument("--updated", help="date to stamp, YYYY-MM-DD")
    a = ap.parse_args()
    db = dict(json.loads(line) for line in open(a.index / "cards.jsonl", encoding="utf-8"))
    sets = json.load(open(a.index / "sets.json", encoding="utf-8"))
    status = {}
    for h in json.load(open(a.index / "banlist_history.json", encoding="utf-8"))["commander"]:
        status.update(h["changes"])
    sfid = {}
    for line in open(a.index / "scryfall_ids.txt", encoding="utf-8"):
        p = line.rstrip("\n").split("\t")
        if len(p) >= 4:
            sfid[(p[0], p[1])] = p[2]
    seed = json.load(open(ROOT / "data/seed.json", encoding="utf-8"))
    lib = json.load(open(ROOT / "data/library.json", encoding="utf-8"))
    oracle = {fold(c["name"]): c["oracle_id"] for c in seed["cards"].values() if c.get("oracle_id") and not c["oracle_id"].startswith("name:")}
    by_fold = {}
    for n, c in db.items():
        by_fold.setdefault(fold(n), n)
        if c.get("ns") and len(c["ns"]) > 1:
            by_fold.setdefault(fold(" // ".join(c["ns"])), c["ns"][0])

    def printing(c):
        """The newest ordinary paper printing you can buy non-foil."""
        def odd(s, p):
            return ("P" in p.get("!", ""), p.get("fo") not in (None, 1), (sets.get(s) or {}).get("types", [""])[0] not in ("expansion", "core", "masters", "commander", "draft_innovation"),
                    bool(p.get("fe") or p.get("b") or p.get("fn")), bool(set(p.get("p") or []) - {"universesbeyond"}))
        best = min(odd(s, p) for s, p in c["*"])
        return [(s, p) for s, p in c["*"] if odd(s, p) == best][-1]

    def record(name):
        c = db[name]
        s, p = printing(c)
        cn = re.sub(r"[ab]$", "", p["n"]) if c.get("ns") else p["n"]
        sid = sfid.get((s, p["n"])) or sfid.get((s, cn)) or sfid.get((s, cn + "a"))
        fs = [db[x] for x in c["ns"] if x in db] if c.get("ns") and len(c["ns"]) > 1 else [c]
        two = len(fs) > 1 and c.get("l") in TWO_SIDED
        side = lambda i: f"https://cards.scryfall.io/normal/{'back' if i else 'front'}/{sid[0]}/{sid[1]}/{sid}.jpg"
        full = " // ".join(c["ns"]) if len(fs) > 1 else name
        r = {"id": sid, "oracle_id": oracle.get(fold(full)) or "name:" + fold(full), "name": full, "set": s, "set_name": sets[s]["name"], "cn": cn, "rarity": RARITY.get(p.get("r"), "common"),
             "released": p.get("d") or sets[s].get("release_date"), "mana_cost": cost(fs[0].get("m")) if len(fs) == 1 or two else " // ".join(cost(f.get("m")) for f in fs), "cmc": c.get("v") or 0,
             "type_line": " // ".join(type_line(f) for f in fs), "oracle_text": (c.get("o") or "") if len(fs) == 1 else "", "colors": colors(c.get("c")), "color_identity": colors(c.get("ci")),
             "img": side(0) if sid else None, "finishes": {None: ["nonfoil", "foil"], 1: ["nonfoil"], 2: ["foil"], 4: ["etched"]}.get(p.get("fo"), ["nonfoil"])}
        if pt(fs[0]):
            r["pt"] = pt(fs[0])
        if fs[0].get("ly") is not None:
            r["loyalty"] = str(fs[0]["ly"])
        if c.get("gc"):
            r["game_changer"] = True
        if len(fs) > 1:
            r["faces"] = [dict({"name": n, "mana_cost": cost(f.get("m")), "type_line": type_line(f), "oracle_text": f.get("o") or ""}, **({"pt": pt(f)} if pt(f) else {}), **({"img": side(i)} if two and sid else {})) for i, (n, f) in enumerate(zip(c["ns"], fs))]
        return r

    bad, decks, cards = [], {}, {}
    for d in seed["decks"]:
        src = ROOT / "swaps" / (d["id"] + ".json")
        if not src.exists():
            continue
        have = [seed["cards"][e["set"] + ":" + e["cn"]] for e in d["entries"]]
        names = {fold(c["name"]) for c in have}
        cmd = [c for c, e in zip(have, d["entries"]) if e["section"] == "Commander"]
        ci = set(sum((c["color_identity"] for c in cmd), []))
        jobs = json.load(open(src, encoding="utf-8"))
        for j in jobs:
            for n in j["for"]:
                if fold(n) not in names:
                    print(f"note: {n} ({j['job']}) isn't in {d['name']} any more")
            out = []
            for n, note in j["picks"]:
                key = by_fold.get(fold(n))
                if not key:
                    bad.append(f"{d['id']}: no card called {n}"); continue
                r = cards.get(n) or record(key)
                if fold(r["name"]) in names:
                    print(f"note: {n} ({j['job']}) is in {d['name']} now, so it's left out"); continue
                if status.get(key) == "banned" or db[key].get("fu"):
                    bad.append(f"{d['id']}: {n} isn't legal in Commander"); continue
                if set(r["color_identity"]) - ci:
                    bad.append(f"{d['id']}: {n} is outside the deck's colors"); continue
                if not r["id"]:
                    bad.append(f"{d['id']}: no Scryfall id for {n} ({r['set']} {r['cn']})")
                cards[r["name"]] = r
                out.append([r["name"], note])
            j["picks"] = out
        decks[d["id"]] = jobs
        missing = [c["name"] for c, e in zip(have, d["entries"]) if e["section"] != "Commander" and "Basic" not in c["type_line"] and not any(fold(c["name"]) in map(fold, j["for"]) for j in jobs)]
        if missing:
            print(f"note: no alternatives yet for {', '.join(missing)} in {d['name']}")
    if bad:
        sys.exit("\n".join(bad))
    import datetime
    out = {"app": "mtg-swaps", "updated": a.updated or datetime.date.today().isoformat(), "decks": decks, "cards": cards}
    dst = ROOT / "data/swaps.json"
    dst.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(decks)} decks, {sum(len(j) for j in decks.values())} jobs, {len(cards)} cards to swap in, {dst.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
