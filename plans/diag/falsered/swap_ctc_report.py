import json,sys
S=sys.argv[1]
for st in('main','donors'):
    R=json.load(open(f'{S}/bal3/{st}.json',encoding='utf8'))
    for nm,fld,kind in(('PAIR swap','swm','sw'),('PREFIX swap','psm','px')):
        pos=[0,0];it=[0,0];n=0
        for x in R:
            m=x['rec']['new'][fld]
            if x['kind']=='pos':
                for v in m.values():pos[v]+=1
            elif x['kind']==kind:
                n+=1;v=m.get(str(x['j']))
                if v is not None:it[v]+=1
        print(st,nm,'| words read RIGHT but flagged: CTC clears',pos[1],'of',sum(pos),'| REAL swaps (n=%d) flagged %d: CTC would wrongly clear %d = %.1f%%'%(n,sum(it),it[1],100*it[1]/max(1,sum(it))))
