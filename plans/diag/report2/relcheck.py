# What is inside the two release files: node-free check. relcheck.py <apk> <aab> <repo> <last release apk>
import sys,zipfile,hashlib,re,json
apk,aab,R,old=sys.argv[1:5]; h=lambda b:hashlib.md5(b).hexdigest()
A=zipfile.ZipFile(apk); B=zipfile.ZipFile(aab); O=zipfile.ZipFile(old)
fa={n[len('assets/web/'):] for n in A.namelist() if n.startswith('assets/web/')}; fb={n[len('base/assets/web/'):] for n in B.namelist() if n.startswith('base/assets/web/')}; fo={n[len('assets/web/'):] for n in O.namelist() if n.startswith('assets/web/')}
print('web files: apk',len(fa),'aab',len(fb),'5.58 apk',len(fo)); print('gone since 5.58 other than darwish:',[n for n in fo-fa if 'darwish' not in n][:8],'| new:',sorted(fa-fo)[:8]); print('only in apk:',sorted(fa-fb)[:8],'only in aab:',sorted(fb-fa)[:8])
norm=lambda b:b.replace(b'\r\n',b'\n')
for lab,Z,pre in (('apk',A,'assets/web/'),('aab',B,'base/assets/web/')):
    bad=[]
    for n in ('app.js','i18n.js','style.css','index.html','flags.js','books/index.js','quran-data.js','hzprog.js','mutashabihat.js'):
        if pre+n not in Z.namelist(): bad.append(n+' (not packed)'); continue
        x=Z.read(pre+n); y=open(R+'/web/'+n,'rb').read()
        if norm(x)!=norm(y): bad.append(n)
    print(lab,'differs from the repo:',bad); fl=Z.read(pre+'flags.js').decode(); print('  flags:',' '.join(re.findall(r'(?:NO_\w+|DIAG\w*) = [^;]+',fl)))
    names=[n for n in Z.namelist()]; print('  darwish files',sum('darwish' in n for n in names),'| secrets',[n for n in names if re.search(r'jks|keystore|token|upload-key|diag',n,re.I)][:5],'| lib abis',sorted({n.split('lib/')[1].split('/')[0] for n in names if '/lib/' in '/'+n and n.endswith('.so')}))
print('md5',h(open(apk,'rb').read()),h(open(aab,'rb').read()))
