"""Regenerate the three material maps and compress the offline sky render. Pillow, numpy."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
assets=Path(__file__).resolve().parent.parent/'assets'
rng=np.random.default_rng(7805)
def field(size,slope,stretch,rg):
    x=np.fft.fftfreq(size)[:,None]*size
    y=x.T
    k=np.hypot(x*stretch,y)
    mag=(k+0.03)**(-slope)*np.exp(-(rg[0]/(k+.01))**4-(k/rg[1])**2)
    wave=np.fft.ifft2(mag*np.fft.fft2(rng.standard_normal((size,size)))).real
    return wave/wave.std()
def write(name,layers,quality):
    im=Image.fromarray(np.round(np.clip(np.stack(layers,-1),0,1)*255).astype('uint8'))
    im.save(assets/(name+'.webp'),quality=quality,method=6)

n=512
shape=field(n,2.04,.59,(3,152))
shape+=field(n,1.95,.49,(17,155))*.17
shape=np.roll(shape,3,1)+np.abs(np.roll(shape,-4,0))**1.6*.15
x,z=(np.roll(shape,-1,i)-np.roll(shape,1,i) for i in (1,0))
write('sea',[.5+.181*x/x.std(),.5+.181*z/z.std(),.43+.19*shape],93)
crag=field(n,1.5,1.65,(4,155)); ridges=field(n,1.35,.5,(6,120))
rough=field(n,1.05,1,(12,250))
gravel=field(n,.3,1,(36,340))
mask=np.abs(crag-.3)**.73+np.abs(ridges)*.32+rough*.19+gravel*.08
rock=.17+.29*mask
write('basalt',[rock,rock*.96+.09*ridges,rock*.86+rough*.10+.075*crag],83)
if len(sys.argv)>1:
    raw=Path(sys.argv[1]).read_bytes()
    w=round((len(raw)/1.5)**.5)
    im=Image.frombytes('RGB',(w,w//2),raw)
    im=im.filter(ImageFilter.UnsharpMask(radius=w/70,percent=48,threshold=2)).filter(ImageFilter.UnsharpMask(radius=2.3,percent=45,threshold=3))
    rgb=np.asarray(im).astype('float32')/255
    rgb=(rgb-.46)*1.11+.46
    rgb[:,:,:]=rgb[:,:,:]*[.985,1.,1.01]+np.array([-.029,-.009,0.])
    rgb[:,:,0]+=np.maximum(rgb[:,:,0]-.60,0)*.12
    rgb[:,:,2]-=np.maximum(rgb[:,:,0]-.56,0)*.08
    write('tempest',rgb.transpose(2,0,1),90)
