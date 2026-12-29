"""Render static, antialiased thumbnail cards from Blender's exported costume geometry.
Requires Python + Pillow + NumPy. The 3D source data is generated alongside GLBs.
Usage: python scripts/render_skin_previews.py /tmp/skin-preview public/assets/skins preview-sheet.png
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
src,dst,sheet=map(Path,sys.argv[1:4])
specs=json.loads((dst/'manifest.json').read_text())
size=(480,600)
def normal(v):
    return v/max(np.linalg.norm(v),1.e-9)
cam=normal(np.array([2.35,6.4,1.35]))
right=normal(np.cross(cam,[0.,0.,1.]))
up=np.cross(right,cam)
sun=normal(np.array([-.45,.75,1.2]))
fill=normal(np.array([.8,-.5,.7]))
W,H=size
# Muted dark blue studio, real model geometry and contact shadow.
yy,xx=np.mgrid[0:H,0:W]
rad=np.sqrt(((xx-W*.46)/(W*.82))**2+((yy-H*.43)/(H*.82))**2)
grad=np.clip(1-rad,0,1)
back=np.stack([13+19*grad,19+23*grad,27+27*grad],axis=-1).astype('uint8')
bg=Image.fromarray(back)
for spec in specs:
    blobs=json.loads((src/(spec['id']+'.json')).read_text())
    rows=[]; allpoints=[]
    for m in blobs:
        v=np.asarray(m['v'])
        point=np.stack((v@right,v@up,v@cam),axis=1)
        allpoints.append(point)
        for f,mat in zip(m['f'],m['mat']):
            vs=v[f]
            n=normal(np.cross(vs[1]-vs[0],vs[2]-vs[0]))
            if n@cam < -0.015:continue
            shade=.55+.42*max(n@sun,0)+.13*max(n@fill,0)
            if mat==1:shade+=.10*max(n@sun,0)
            if mat==2:shade=max(.92,shade)
            c=m['c'][f[0]]
            rgb=[(c>>i)&255 for i in (16,8,0)]
            rgb=tuple(int(min(255,x*shade+6)) for x in rgb)
            rows.append((float(point[f,2].mean()),point[f,:2],rgb))
    pts=np.concatenate(allpoints)
    pxmn,pymn=pts[:,:2].min(axis=0);pxmx,pymx=pts[:,:2].max(axis=0)
    scale=min(W*.83/(pxmx-pxmn),H*.83/(pymx-pymn))
    cx=(pxmn+pxmx)/2;cy=(pymn+pymx)/2
    def proj(a):return [(float(W*.5+scale*(x-cx)),float(H*.48-scale*(y-cy))) for x,y in a]
    img=bg.copy()
    shadow=Image.new('RGBA',size);sd=ImageDraw.Draw(shadow)
    fy=H*.48-scale*(pymn-cy)
    sd.ellipse((W*.22,fy-16,W*.78,fy+16),fill=(0,0,0,145))
    img.paste(shadow,(0,0),shadow.filter(ImageFilter.GaussianBlur(10)))
    d=ImageDraw.Draw(img)
    for _,points,c in sorted(rows,key=lambda r:r[0]):
        d.polygon(proj(points),fill=c)
    img.resize((240,300),Image.Resampling.LANCZOS).save(dst/(spec['id']+'.webp'),quality=88,method=6)
print('Rendered',len(specs),'mesh thumbnails')
fontroot='/usr/share/fonts/truetype/dejavu/'
title=ImageFont.truetype(fontroot+'DejaVuSans-Bold.ttf',42)
sub=ImageFont.truetype(fontroot+'DejaVuSans.ttf',20)
label=ImageFont.truetype(fontroot+'DejaVuSans.ttf',17)
cw,ch=256,346
pad=20; top=120
out=Image.new('RGB',(cw*5+2*pad,top+ch*6+pad),'#0e141c')
d=ImageDraw.Draw(out)
d.text((pad+4,24),'FALSE SIGNAL  /  COSTUME COLLECTION',font=title,fill='#eaf2fa')
d.text((pad+5,82),'30 original game-ready 3D models • generated with Blender',font=sub,fill='#a5b9c9')
for i,s in enumerate(specs):
    x=pad+(i%5)*cw;y=top+(i//5)*ch
    im=Image.open(dst/(s['id']+'.webp'))
    out.paste(im,(x+8,y+6))
    d.text((x+cw/2,y+315),s['name'],font=label,anchor='mt',fill='#e2e9ef')
out.save(sheet,optimize=True)
