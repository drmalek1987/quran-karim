import cv2,glob,sys,os,numpy as np
d=cv2.QRCodeDetector();F=sorted(glob.glob(sys.argv[1]+'/*.png'))
for f in F:
    im=cv2.imread(f);r=[]
    for w,q in ((1080,95),(720,60),(480,50)):
        t=cv2.resize(im,(w,int(im.shape[0]*w/1080)),interpolation=cv2.INTER_AREA);t=cv2.imdecode(cv2.imencode('.jpg',t,[1,q])[1],1)
        r.append(d.detectAndDecode(t)[0]=='https://play.google.com/store/apps/details?id=com.lawh.quran')
    print(os.path.basename(f),im.shape[:2],r)
S=[cv2.resize(cv2.imread(f),(432,540),interpolation=cv2.INTER_AREA) for f in F]
while len(S)%5:S.append(np.zeros_like(S[0]))
R=[np.hstack(S[i:i+5]) for i in range(0,len(S),5)]
for i in range(0,len(R),2):cv2.imwrite(sys.argv[1]+'/../sheet%d.png'%(i//2),np.vstack(R[i:i+2]))
