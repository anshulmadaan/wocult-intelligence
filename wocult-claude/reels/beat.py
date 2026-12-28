import numpy as np,subprocess
sr=22050;h=256;n=2048
x=np.frombuffer(subprocess.run('ffmpeg -v error -i scott-buckley-with-these-hands.mp3 -ac 1 -ar 22050 -f f32le -'.split(),capture_output=True).stdout,np.float32)
w=np.hanning(n);F=np.array([np.abs(np.fft.rfft(x[i:i+n]*w)) for i in range(0,len(x)-n,h)])
def on(lo,hi):
    a=int(lo*n/sr);b=int(hi*n/sr);return np.maximum(np.diff(np.log1p(20*F[:,a:b]),axis=0),0).sum(1)
full=on(40,8000);low=on(40,200);fr=sr/h;off=n/2/sr
seg=lambda o,t:o[int((t-off)*fr)-3:int((t-off)*fr)+4].max()
best=max(((sum(seg(full,p+k*60/b) for k in range(int(38/(60/b)))),b,p) for b in np.arange(79.5,82,.05) for p in np.arange(85,85.76,.01)))
_,b,p=best;print('bpm',b,'phase',p)
B=60/b;t=[p+k*B for k in range(52)]
for m in range(4):print(m,round(sum(seg(low,v) for v in t[m::4]),1),round(sum(seg(full,v) for v in t[m::4]),1), round(t[m],2))
r=[(round(i/2+85,1),round(20*np.log10(np.sqrt(np.mean(x[int((85+i/2)*sr):int((85.5+i/2)*sr)]**2))),0)) for i in range(80)];print(r)
