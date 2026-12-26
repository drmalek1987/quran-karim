"""a real clip whose last piece is a short tail after a forced cut that withheld nothing (rule B differs from 5.57) -> <out.wav> + the texts expected on the phone"""
import sys, json, numpy as np, soundfile as sf, bench558 as X
for s in [s for s in X.streams() if s['set'] == 'R' and s['t'] == 1.0]:
    y = X.audio(s); P = X.run(y); hit = next((n for n, p in enumerate(P) if n and p['short'] and p['old'] != p['new']), None)
    if hit is None: continue
    a = max(0, int((P[hit - 1]['t0'] - 0.0) * X.SR)); b = int((P[hit]['t0'] + P[hit]['n']) * X.SR); z = np.concatenate([np.zeros(8000, np.float32), y[a:b], np.zeros(24000, np.float32)]); Z = X.run(z)
    if any(p['short'] and p['old'] != p['new'] for p in Z):
        sf.write(sys.argv[1], z, X.SR); json.dump([(p['old'], p['new'], p['short'], round(p['n'], 1)) for p in Z], open(sys.argv[1] + '.json', 'w', encoding='utf8'), ensure_ascii=False)
        print(s['id'], *[(p['old'], '|', p['new'], p['short'], round(p['n'], 1)) for p in Z], sep='\n'); break
