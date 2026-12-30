"""The staging part of build-win.py, run as it is but stopped before packing (no APK is made): the refused books are in no build.
Usage: .venv/Scripts/python.exe -I tools/qa/refused_books.py <empty scratch folder>   -> one PASS / FAIL line per kind of build"""
import importlib.util, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); TMP = os.path.abspath(sys.argv[1]); sys.argv = sys.argv[:1]
KINDS = {"github": {}, "diag": {"DIAG": "1", "APK_SUFFIX": "-t"}, "play": {"PLAY": "1"},
         "play-keep-darwish": {"PLAY": "1", "PLAY_KEEP": "adhan,tanwir,darwish,harmain"}, "play-keep-none": {"PLAY": "1", "PLAY_KEEP": ""}}
class Packed(Exception): pass
real_copy, bad = shutil.copytree, 0
def no_pages(src, dst, *more, **kw):   # the page images are gigabytes and are not what is tested (copytree calls itself for each folder, with all its arguments)
    if more or kw or os.path.basename(src) != "web": return real_copy(src, dst, *more, **kw)
    return real_copy(src, dst, ignore=lambda d, ns: [n for n in ns if n in ("pages", "tjpages", "thmnotes") or os.path.basename(d) == "editions" and os.path.isdir(os.path.join(d, n))])

for kind, env in KINDS.items():
    for k in ("PLAY", "PLAY_KEEP", "DIAG", "APK_SUFFIX"): os.environ.pop(k, None)
    os.environ.update(env, OUT=os.path.join(TMP, kind))
    spec = importlib.util.spec_from_file_location("bw", os.path.join(ROOT, "build-win.py")); bw = importlib.util.module_from_spec(spec); spec.loader.exec_module(bw)
    def run(*cmd, **kw):
        if "brotli" in str(cmd): raise Packed
    bw.run = run; shutil.copytree = no_pages
    try: bw.main()
    except Packed: pass
    W = os.path.join(TMP, kind, "assets", "web"); have = sorted(d for d in os.listdir(os.path.join(W, "books")) if os.path.isdir(os.path.join(W, "books", d)))
    flags = re.search(r"NO_BOOKS = (\[.*?\]);", open(os.path.join(W, "flags.js"), encoding="utf-8").read()).group(1)
    ix = open(os.path.join(W, "books", "index.js"), encoding="utf-8").read()
    ok = "darwish" not in have and '"darwish"' not in ix and '"jadwal"' in ix and "jadwal" in have and ("tanwir" in have) == (kind != "play-keep-none")
    bad += not ok; print("PASS" if ok else "FAIL", kind, flags, ",".join(have), sep="\t")
sys.exit(bad > 0)
