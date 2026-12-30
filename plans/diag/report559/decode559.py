"""5.59 research: decode the boundary558 streams once (clean audio + OMIT audio) through the phone pipeline and cache pieces
(text + grouped log-probs), one pickle per stream. usage: decode559.py <part> <parts> <cache dir> [minutes]"""
import sys, os, random, pickle, time, subprocess, ctypes
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'boundary558'))
import bench558 as X, full558 as Y
ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x4000)   # below normal: keep the PC usable
part, parts, dst = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; limit = float(sys.argv[4]) if len(sys.argv) > 4 else 60
S = X.streams(); random.Random(559).shuffle(S); t0 = time.time()
slim = lambda P: [{k: x[k] for k in ('G', 'n', 't0', 'cut', 'ov', 'new', 'old')} for x in P]
for s in S[part::parts]:
    f = os.path.join(dst, s['id'] + '.pkl')
    if os.path.exists(f): continue
    if time.time() - t0 > limit * 60: break
    try: y = X.audio(s)
    except subprocess.CalledProcessError: print('no audio', s['id']); continue
    P = X.run(y); J = X.place([{'keys': s['keys'], 'H': {k: [x[k] for x in P] for k in ('old', 'new')}}])[0]
    C = X.cuts(P, J, random.Random(s['id'])); z = X.omit(y, C); good = Y.checked(y, z, C, J); P2 = X.run(z)
    pickle.dump({'id': s['id'], 'set': s['set'], 't': s['t'], 'keys': s['keys'], 'P': slim(P), 'P2': slim(P2), 'cuts': C, 'good': good, 'sec': len(y) / X.SR}, open(f + '.tmp', 'wb'), 4); os.replace(f + '.tmp', f)
    print(s['id'], len(J['W']), 'w', len(C), 'cuts', len(good), 'checked', round(time.time() - t0), 's', flush=True)
print('done', part, flush=True)
