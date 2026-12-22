"""Copies the owner's diagnostic log (android/src-diag, DIAG=1 build) from the phone and lists every red and yellow word.

Usage: python tools/qa/diag_pull.py [device]     -> plans/owner-diag/ (git-ignored: private voice) + report-<day>.html
Reads only: nothing is deleted on the phone and the app is not opened."""
import html, json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); OUT = os.path.join(ROOT, "plans", "owner-diag")
def first_phone():      # the first real phone adb sees (not an emulator)
    out = subprocess.run(["adb", "devices"], capture_output=True, text=True).stdout.splitlines()[1:]
    d = [l.split()[0] for l in out if l.strip().endswith("device") and not l.startswith("emulator-")]
    return d[0] if d else sys.exit("no phone connected")
DEV = sys.argv[1] if len(sys.argv) > 1 else first_phone()

def phone(*a): return subprocess.run(["adb", "-s", DEV, "exec-out", "run-as", "com.quran.karim", *a], capture_output=True, check=True).stdout

def quran():
    js = "const fs=require('fs');const Q=new Function('window',fs.readFileSync(process.argv[1],'utf8')+';return typeof QURAN!==\"undefined\"?QURAN:window.QURAN')({});process.stdout.write(JSON.stringify(Q.t))"
    return json.loads(subprocess.run(["node", "-e", js, os.path.join(ROOT, "web", "quran-data.js")], capture_output=True, check=True).stdout)

def main():
    os.makedirs(OUT, exist_ok=True)
    names = [n for n in phone("ls", "files/diag").decode().split() if n.endswith((".jsonl", ".flac"))]
    new = 0
    for n in names:
        p = os.path.join(OUT, n)
        if n.endswith(".flac") and os.path.exists(p): continue
        with open(p, "wb") as f: f.write(phone("cat", "files/diag/" + n))
        new += 1
    T = quran(); word = lambda k: (lambda s, a, w: T[s - 1][a - 1].split()[w])(*map(int, k.split(":")))
    for n in sorted(x for x in names if x.endswith(".jsonl")):
        rows = [json.loads(l) for l in open(os.path.join(OUT, n), encoding="utf-8") if l.strip()]
        piece, ans, reds = {}, {}, []
        for r in rows:
            if r["k"] == "piece": piece[r["seq"]] = r
            elif r["k"] == "ctc" and r["seq"] in piece: piece[r["seq"]].setdefault("ctc", []).append(r["res"])
            elif r["k"] == "page":
                # a red on a partial was committed before the CTC check (page end / end of a place)
                for k in r.get("red", []) + [x for x, v in r["dv"].items() if v == 2]: reds.append((k, r, piece.get(r.get("seq")) if r["kind"] == "final" else None))
            elif r["k"] == "answer" and isinstance(r["keys"], list):
                for k in r["keys"]: ans[k] = r["a"]
        tr = "".join("<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>" % (
            k, html.escape(word(k)), "أصفر" if r["dv"].get(k) == 2 else "أحمر", {"right": "قرأها صحيحة", "mistake": "خطأ فعلي"}.get(ans.get(k), "بلا جواب"),
            "نهائي" if r["kind"] == "final" else "جزئي قبل فحص CTC", html.escape(r["text"] or ""),
            ('<audio controls preload="none" src="%s"></audio>' % p["audio"]) if p else "") for k, r, p in reds)
        rep = os.path.join(OUT, "report-" + n[4:-6] + ".html")
        with open(rep, "w", encoding="utf-8") as f:
            f.write('<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>سجل التشخيص</title><style>body{font:16px system-ui}td,th{border:1px solid #ccc;padding:6px}</style>'
                    "<h1>الكلمات الحمراء والصفراء %s</h1><table><tr><th>الموضع<th>الكلمة<th>اللون<th>جوابك<th>مصدر الحكم<th>ما سمعه التطبيق<th>الصوت</tr>%s</table></html>" % (n[4:-6], tr))
        print(n, "pieces", len(piece), "red", sum(r["dv"].get(k) == 0 for k, r, _ in reds), "yellow", sum(r["dv"].get(k) == 2 for k, r, _ in reds), "answered right", sum(ans.get(k) == "right" for k, _, _ in reds), "->", rep)
    print("files copied:", new)

if __name__ == "__main__": main()
