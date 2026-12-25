"""Seamless, silent loop backgrounds and matching stills. Run from the Studio directory."""
import numpy as np
import subprocess as sp
from PIL import Image
from pathlib import Path

out=Path('plates')
out.mkdir(exist_ok=True)
y,x=np.mgrid[0:270,0:480].astype('float32')
x/=480
y/=270
for name,colors in [('Dune','20132b 843c52 e07b55 ffd59b f6a4a1 793643'),('Lagoon','101827 112f54 248f9b 74e0ca 5c96dd 302e6d'),('Iris','181121 55338a 9266dc f8bcc5 e98598 8049c8')]:
    palette=np.array([list(bytes.fromhex(s)) for s in colors.split()],dtype='float32')
    with sp.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','480x270','-r','24','-i','-','-vf','scale=1920:1080:flags=bicubic','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-crf','16','-movflags','faststart',str(out/(name+'.mp4'))],stdin=sp.PIPE) as p:
        for i in range(288):
            t=i*np.pi/144
            u=x+.09*np.cos(t+3*y)
            v=y+.1*np.sin(t+4*x)
            if name=='Lagoon': u,v=v,u
            if name=='Iris': u,v=x+.13*np.sin(t+y*4),np.hypot(u-.13,v-.16)
            z= v+.42*u+.22*np.cos(4.1*u+t)+.11*np.sin(7*u+2*v-t)
            z=np.clip(1.75*z+1.3+.85*np.tanh(18*(z-.65))+.32*np.sin(8*z+t),0,4.99)
            k=z.astype('int32')
            rgb=(palette[k]+(palette[k+1]-palette[k])*(z-k)[:,:,None]).astype('uint8')
            p.stdin.write(rgb.tobytes())
            if not i:
                im=Image.fromarray(rgb)
                im.save(out/(name+'-thumb.jpg'),quality=92)
                im.resize((3840,2160),Image.Resampling.BICUBIC).save(out/(name+'.jpg'),quality=97)
    assert p.returncode==0
