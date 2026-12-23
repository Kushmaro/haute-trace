import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from build import *
fresh(1,(64,64)); m=material(); obs=[]
for n,f in(('hotel',hotel),('chalet',chalet),('residence',residence)):
    for d in(0,1): t=time.time(); obs.append(f(d).done(n+('_lod1' if d else ''),m)); print(n,d,tris(obs[-1]),round(time.time()-t,1),flush=True)
save('buildings'); export('buildings',obs)
