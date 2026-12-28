import numpy as np,wave
sr=48000;D=45.0;o=np.zeros(int(D*sr)+sr);rng=np.random.default_rng(1)
def add(t,x,g): i=int(t*sr);n=min(len(x),len(o)-i);o[i:i+n]+=g*x[:n]
T=lambda s:np.arange(int(s*sr))/sr
def smooth(x,n): k=np.hanning(n);return np.convolve(x,k/k.sum(),'same')
def page(): t=T(.2);x=rng.normal(size=len(t));x=x-smooth(x,50);x=smooth(x,7);return x*np.sin(np.pi*np.clip(t/.2,0,1))**1.5*(.6+.4*np.sin(2*np.pi*38*t))
t=T(.4);thud=np.sin(2*np.pi*(62*t+30*(1-np.exp(-t*22))/9))*np.exp(-t*12)+.12*smooth(rng.normal(size=len(t)),9)*np.exp(-t*60)
t=T(.34);buzz=(np.sign(np.sin(2*np.pi*150*t))*.35+np.sin(2*np.pi*150*t))*np.minimum(1,np.minimum(t/.02,(.34-t)/.04))
buzz=smooth(buzz,24)
for i in range(6): add(.45+i/2.4+.08,page(),.32)
for i in range(4): add(14.1+i/7*1.6,page(),.2)
add(4.2,buzz,.16)
add(9.38,thud,.5)
for x in (21.33,21.83,22.33): add(x,thud,.34)
for x in (38.1,38.9,39.7): add(x,thud,.26)
for x in (44.22,44.6): add(x,page(),.3)
w=wave.open('sfx.wav','w');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((np.clip(o[:int(D*sr)],-1,1)*32000).astype(np.int16).tobytes())
