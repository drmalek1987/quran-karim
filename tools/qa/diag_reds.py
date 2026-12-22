"""Every red / yellow word of the owner's log with its evidence, one block each. Usage: diag_reds.py <log.jsonl> [skip the first N sessions]"""
import json, os, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
js = "const fs=require('fs');const Q=new Function('window',fs.readFileSync(process.argv[1],'utf8')+';return typeof QURAN!==\"undefined\"?QURAN:window.QURAN')({});process.stdout.write(JSON.stringify(Q.t))"
T = json.loads(subprocess.run(["node", "-e", js, os.path.join(ROOT, "web", "quran-data.js")], capture_output=True, check=True).stdout)
word = lambda k: T[int(k.split(":")[0]) - 1][int(k.split(":")[1]) - 1].split()[int(k.split(":")[2])]
rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.strip()]; skip = int(sys.argv[2]) if len(sys.argv) > 2 else 0
test, ses, piece, ctc, last, judged, end, ev, ans, n = False, 0, {}, {}, {}, set(), {}, [], {}, 0
for r in rows:
    if r["k"] == "open": ses += 1; piece, ctc = {}, {}; continue
    if ses <= skip: continue
    if r["k"] == "test": test = r["at"] == "start"      # a run of page_turn.js: Dayban, not the reader
    if test: continue
    if r["k"] == "piece": piece[r["seq"]] = r
    elif r["k"] == "ctc": ctc[r["seq"]] = r
    elif r["k"] == "answer" and isinstance(r["keys"], list):
        for k in r["keys"]: ans[k] = r["a"]
    elif r["k"] == "page":
        for k, v in r["dv"].items():
            judged.add(k); end[k] = v
            if v in (0, 2): ev.append((k, v, r, piece.get(r["seq"]) if r["kind"] == "final" else None, ctc.get(r["seq"]) if r["kind"] == "final" else None))
print("words judged", len(judged), "| shown red at some time", len({e[0] for e in ev if e[1] == 0}), "| red at the end", sum(v == 0 for v in end.values()), "| yellow at the end", sum(v == 2 for v in end.values()), "| ayat", len({k.rsplit(":", 1)[0] for k in judged}))
seen = set()
for k, v, r, p, c in ev:
    if (k, v) in seen: continue
    seen.add((k, v)); ks = list(r["dv"]); i = ks.index(k); m = ""
    if c:
        w, res = json.loads(c["words"]), json.loads(c["res"]); g = [x for x in range(len(w)) if res[x] >= 0]; m = " ctc>=0: " + ", ".join("%s %.2f" % (w[x], res[x]) for x in g)
    pos = "first in piece" if i == 0 else "last in piece" if i == len(ks) - 1 else "inside"
    print("%s %s %s | end=%s answer=%s | %s %s len=%s drop=%s keep=%s\n     heard: %s%s" % ("RED" if v == 0 else "YEL", k, word(k), end[k], ans.get(k, "-"), r["kind"], pos, p and p["len"], p and p["drop"], p and p["keep"], r["text"], m))
