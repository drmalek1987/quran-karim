"""5.58 1-c on the emulator: the real app hears a real recitation through the PC speakers + mic, from a COLD start (the model not loaded).
usage: emu558.py [case ...]      cases: cold warm rapid stopload"""
import sys, os, json, time, subprocess, urllib.request, threading, websocket, grpc      # run with: uv run --with websocket-client --with grpcio --with protobuf
ARGS = sys.argv[1:]; sys.path.insert(0, os.path.join(os.environ['TEMP'], 'pb'))
import emulator_controller_pb2 as pb, emulator_controller_pb2_grpc as pbg
S, PKG = 'emulator-5560', 'com.quran.karim'; ADB = os.path.expandvars(r'%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe')
os.environ['PATH'] = os.path.dirname(ADB) + os.pathsep + os.environ['PATH']; D = 'D:/Quran App/dayban/hafs/publish/Dayban_Hafs_96kbps/%03d%03d.mp3'
def adb(*a): return subprocess.run([ADB, '-s', S, *a], capture_output=True, text=True).stdout
class Cdp:
    def __init__(s):
        pid = adb('shell', 'pidof', PKG).split()[0]; adb('forward', 'tcp:9444', 'localabstract:webview_devtools_remote_' + pid)
        t = next(x for x in json.load(urllib.request.urlopen('http://127.0.0.1:9444/json')) if x['type'] == 'page')
        s.ws = websocket.create_connection('ws://127.0.0.1:9444/' + t['webSocketDebuggerUrl'].split('/', 3)[3], timeout=20, suppress_origin=True); s.id = 0
    def js(s, x):
        s.id += 1; s.ws.send(json.dumps({'id': s.id, 'method': 'Runtime.evaluate', 'params': {'expression': x, 'returnByValue': True}}))
        while True:
            d = json.loads(s.ws.recv())
            if d.get('id') == s.id:
                r = d['result']
                if 'exceptionDetails' in r: raise Exception(r['exceptionDetails'].get('exception', {}).get('description'))
                return r['result'].get('value')
HOOK = """(()=>{ if(!window.__e){ window.__e=[]; const o=window.onRecite; window.onRecite=function(t,k){ __e.push([Math.round(performance.now()),k,t,window.nvSeq]); return o.apply(this,arguments); }; } return [NvBridge.ready(), NvBridge.vocab().length]; })()"""
def app(cold):
    if cold: adb('shell', 'am', 'force-stop', PKG); time.sleep(1); adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1'); time.sleep(7)
    return Cdp()
def play(files, tempo=1.0):
    ins = sum((['-i', f] for f in files), []); f = ''.join('[%d:a]' % i for i in range(len(files))) + 'concat=n=%d:v=0:a=1,silenceremove=start_periods=1:start_threshold=-45dB,atempo=%s' % (len(files), tempo)
    out = os.path.join(os.environ['TEMP'], 'emu558.wav'); subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', f, out], check=True)
    return out
class sound:      # the wav goes straight into the emulator's microphone in real time (emulator -grpc 8554; stubs of emulator_controller.proto in %TEMP%/pb)
    def __init__(s, w):
        y = subprocess.run(['ffmpeg', '-v', 'error', '-i', w, '-af', 'volume=-14dB', '-ar', '16000', '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True).stdout; s.t = threading.Thread(target=s.go, args=(y,)); s.t.start(); s.first = None
    def go(s, y):
        n = 640; t0 = time.time(); fmt = pb.AudioFormat(samplingRate=16000, channels=0, format=1, mode=1); y += bytes(16000 * 2 * 3)
        def packets():
            for i in range(0, len(y), n):
                d = t0 + i / 32000 - time.time()
                if d > 0: time.sleep(d)
                yield pb.AudioPacket(format=fmt, timestamp=int(time.time() * 1e6), audio=y[i:i + n])
        pbg.EmulatorControllerStub(grpc.insecure_channel('localhost:8554')).injectAudio(packets())
    def wait(s): s.t.join()
def settle(js):      # the emulator translates arm64 code, so a decode takes seconds: wait until 30 s bring nothing new
    n, t = -1, time.time()
    while time.time() - t < 30:
        m = js("__e.length"); n, t = (m, time.time()) if m != n else (n, t); time.sleep(0.5)
def case(name):
    sura, ay = 78, range(1, 5); w = play([D % (sura, a) for a in ay]); c = app(name != 'warm')
    js = lambda x: c.js(x)
    if js("localStorage['q.mode']") != '"pages"': js("localStorage.setItem('q.mode','\"pages\"'); location.reload()"); time.sleep(4)
    js("document.querySelectorAll('.dlg-back,.cheer').forEach(e=>e.remove()); localStorage.setItem('q.micTips','1'); localStorage.setItem('q.hifzFlip','false'); location.hash='#/hifzmap'"); time.sleep(1.5)
    js("window.hifzTestPages(%d,1)" % sura); time.sleep(2.5); print(name, 'ready, vocab chars:', js(HOOK)); js("window.__e.length=0; window.__t=performance.now()")
    tap = "document.querySelector('#hifzBar [data-c=\"mic\"]').click()"
    if name == 'rapid':
        for _ in range(4): js(tap); time.sleep(0.15)
        js("window.__t=performance.now()")
    if name == 'stopload': js(tap); time.sleep(0.5); js(tap); time.sleep(4); print('  after stop in the load:', js("__e.map(x=>x[1])"), 'vocab', js("NvBridge.vocab().length")); js("window.__e.length=0; window.__t=performance.now()")
    js(tap); p = sound(w); cap0 = js("(document.querySelector('.rd-cap small')||{}).textContent"); p.wait(); settle(js)
    e = js("__e.map(x=>[x[0]-Math.round(__t),x[1],x[2],x[3]])"); V = js("Object.entries(window.__rec.V)"); js(tap); time.sleep(1)
    print('  caption at the tap:', cap0); print('  states:', [(x[0], x[1]) for x in e if x[1].startswith('state')]); print('  first partial ms:', next((x[0] for x in e if x[1] == 'partial'), None))
    for x in e:
        if x[1] in ('final', 'partial'): print('  ' + x[1], x[0], x[3], x[2])
    print('  verdicts: right', sum(v == 1 for _, v in V), 'unsure', [k for k, v in V if v == 2], 'red', [k for k, v in V if v == 0], 'first word', dict(V).get('%d:1:0' % sura), flush=True)
for n in ARGS or ['cold', 'warm']: case(n)
