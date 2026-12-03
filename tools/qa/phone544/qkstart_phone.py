"""Cold start via QKStart logcat (MainActivity) + am start TotalTime. Run 1 = warm-up, excluded.
Usage: py -3.11 -I qkstart.py <label> <runs>"""
import re, statistics, subprocess, sys, time

PKG = "com.quran.karim"
def adb(*a, timeout=60):
    return subprocess.run(["adb", "-s", "bee81250", *a], capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout).stdout

label, runs = sys.argv[1], int(sys.argv[2])
rows = []
for i in range(runs):
    c = adb("shell", "dumpsys", "telephony.registry")
    if re.search(r"mCallState=[12]", c): sys.exit("STOP: call")
    adb("shell", "am", "force-stop", PKG); time.sleep(3)
    seen = len(re.findall(r"contentDrawn=", adb("logcat", "-d", "-s", "QKStart")))
    out = adb("shell", "am", "start", "-W", "-n", f"{PKG}/com.quran.karim.MainActivity")
    tot = re.search(r"TotalTime:\s*(\d+)", out)
    qk = None
    for _ in range(20):
        time.sleep(0.5)
        ms = re.findall(r"contentDrawn=(-?\d+) splashOff=(\d+)", adb("logcat", "-d", "-s", "QKStart"))
        if len(ms) > seen: qk = ms[-1]; break
    r = (int(tot.group(1)) if tot else None, int(qk[0]) if qk else None, int(qk[1]) if qk else None)
    rows.append(r); print(label, i + 1, "total/contentDrawn/splashOff", r, flush=True)
    time.sleep(2)
body = rows[1:]
for k, name in enumerate(["TotalTime", "contentDrawn", "splashOff"]):
    v = [r[k] for r in body if r[k] is not None and r[k] >= 0]
    if v: print(f"{label} {name}: median {statistics.median(v):.0f} ms, min {min(v)}, max {max(v)}, n={len(v)}")
