# offline: each suspect word's ayah with the one before and after, Dayban at 2X -> 16 kHz mono wav + a bench manifest
import subprocess,json,os
S=os.path.dirname(os.path.abspath(__file__));D='D:/Quran App/dayban/hafs/publish/Dayban_Hafs_96kbps/';os.makedirs(S+'/db',exist_ok=True)
A=[(2,a) for a in (3,186,187,196,207,223,245,247,248,249,267,271,273,275,283,284)]+[(7,69),(52,37)]
m=[]
for s,a in A:
    fs=[D+'%03d%03d.mp3'%(s,x) for x in (a-1,a,a+1)];fs=[f for f in fs if os.path.exists(f)];o='%s/db/%d_%d.wav'%(S,s,a)
    subprocess.run(['ffmpeg','-y','-loglevel','error']+sum((['-i',f] for f in fs),[])+['-filter_complex',''.join('[%d:a]'%i for i in range(len(fs)))+'concat=n=%d:v=0:a=1,atempo=2.0'%len(fs),'-ar','16000','-ac','1',o],check=True)
    dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',o],capture_output=True,text=True).stdout)
    m.append({'id':'d%d_%d'%(s,a),'wav':o,'set':'dayban2x','s':s,'a':a,'n':len(fs),'dur':round(dur,1)})
json.dump(m,open(S+'/db/m.json','w'));print([(x['id'],x['n'],x['dur']) for x in m])
