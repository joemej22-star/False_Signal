"""Render actual GLB geometry, normals, vertex colors and embedded diffuse maps.
Requires Python, Pillow and NumPy. First argument retained for compatibility."""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
_,dst,sheet=map(Path,sys.argv[1:4]); specs=json.loads((dst/'manifest.json').read_text())
W,H=360,450
def norm(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
def linear(a):return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def srgb(a):return np.where(a<=.0031308,a*12.92,1.055*np.maximum(a,0)**(1/2.4)-.055)
# GLTF +Y up, character faces -Z; front three-quarter camera.
cam=norm(np.array([.34,.15,-1.]));right=norm(np.cross([0.,1.,0.],cam));up=np.cross(cam,right)
sun=norm(np.array([-.55,.8,-.85])); fill=norm(np.array([.9,.4,-.35]))
yy,xx=np.mgrid[:H,:W];grad=np.clip(1-np.sqrt(((xx-W*.46)/(W*.81))**2+((yy-H*.40)/(H*.8))**2),0,1)
back=np.stack([23+28*grad,27+31*grad,28+32*grad],-1).astype('uint8')
def read(path):
 b=path.read_bytes(); n=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+n]); binary=memoryview(b)[28+n:]
 def view(i):
  v=g['bufferViews'][i]; off=v.get('byteOffset',0);return binary[off:off+v['byteLength']]
 def acc(i):
  a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];dt=np.dtype({5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]); cols={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
  arr=np.ndarray((a['count'],cols),dtype=dt,buffer=view(a['bufferView']),offset=a.get('byteOffset',0),strides=(v.get('byteStride',dt.itemsize*cols),dt.itemsize))
  return arr.astype(float)/np.iinfo(dt).max if a.get('normalized') else arr
 textures=[linear(np.array(Image.open(io.BytesIO(view(g['images'][t['source']]['bufferView']))).convert('RGB'),dtype=np.float32)/255) for t in g['textures']]
 meshes=[]
 def walk(i,parent):
  node=g['nodes'][i]; m=np.eye(4)
  if 'matrix' in node:m=np.array(node['matrix']).reshape(4,4).T
  else:
   x,y,z,w=node.get('rotation',[0,0,0,1]); m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])@np.diag(node.get('scale',[1,1,1]));m[:3,3]=node.get('translation',[0,0,0])
  m=parent@m
  if 'mesh' in node:
   for p in g['meshes'][node['mesh']]['primitives']:
    a=p['attributes'];v=acc(a['POSITION'])@m[:3,:3].T+m[:3,3];n=norm(acc(a['NORMAL'])@np.linalg.inv(m[:3,:3]))
    c=acc(a['COLOR_0'])[:,:3];uv=acc(a['TEXCOORD_0']);faces=acc(p['indices']).reshape(-1,3);mat=g['materials'][p['material']]['pbrMetallicRoughness'];tex=textures[mat['baseColorTexture']['index']] if 'baseColorTexture' in mat else np.ones((1,1,3))
    light=.42+.57*np.maximum(n@sun,0)+.19*np.maximum(n@fill,0)+.10*np.maximum(n@cam,0)
    meshes.append((np.stack([v@right,v@up,v@cam],1),c*light[:,None],uv,faces,tex))
  for ch in node.get('children',[]):walk(ch,m)
 for i in g['scenes'][g.get('scene',0)]['nodes']:walk(i,np.eye(4))
 return meshes
for spec in specs:
 meshes=read(dst/spec['file']); pts=np.concatenate([m[0] for m in meshes]); mn=pts[:,:2].min(0);mx=pts[:,:2].max(0);cx,cy=(mn+mx)/2
 scale=min(W*.85/(mx[0]-mn[0]),H*.85/(mx[1]-mn[1]))
 shadow=Image.new('RGBA',(W,H));d=ImageDraw.Draw(shadow);fy=H*.48-scale*(mn[1]-cy);d.ellipse((W*.23,fy-9,W*.77,fy+12),fill=(0,0,0,160)); bg=Image.fromarray(back);blur=shadow.filter(ImageFilter.GaussianBlur(8));bg.paste(blur,(0,0),blur)
 pix=np.array(bg);depth=np.full((H,W),-np.inf,dtype=np.float32)
 for v,c,uv,faces,tex in meshes:
  v=v.copy();v[:,0]=W*.5+scale*(v[:,0]-cx);v[:,1]=H*.48-scale*(v[:,1]-cy);th,tw=tex.shape[:2]
  for f in faces:
   a,b,d=v[f]; minx=max(0,int(np.floor(min(a[0],b[0],d[0]))));maxx=min(W-1,int(np.ceil(max(a[0],b[0],d[0]))));miny=max(0,int(np.floor(min(a[1],b[1],d[1]))));maxy=min(H-1,int(np.ceil(max(a[1],b[1],d[1]))))
   if maxx<minx or maxy<miny:continue
   den=(b[1]-d[1])*(a[0]-d[0])+(d[0]-b[0])*(a[1]-d[1])
   if abs(den)<1e-8:continue
   y,x=np.ogrid[miny:maxy+1,minx:maxx+1];x=x+.5;y=y+.5
   u=((b[1]-d[1])*(x-d[0])+(d[0]-b[0])*(y-d[1]))/den;w=((d[1]-a[1])*(x-d[0])+(a[0]-d[0])*(y-d[1]))/den;t=1-u-w
   z=u*a[2]+w*b[2]+t*d[2];dep=depth[miny:maxy+1,minx:maxx+1];mask=(u>=-.0001)&(w>=-.0001)&(t>=-.0001)&(z>dep)
   if not mask.any():continue
   dep[mask]=z[mask]; weights=np.stack([u[mask],w[mask],t[mask]],axis=1);st=weights@uv[f];rgb=weights@c[f]
   rgb*=tex[(np.mod(st[:,1],1)*th).astype(int)%th,(np.mod(st[:,0],1)*tw).astype(int)%tw];pix[miny:maxy+1,minx:maxx+1][mask]=np.clip(srgb(rgb)*255,0,255).astype('uint8')
 Image.fromarray(pix).resize((240,300),Image.Resampling.LANCZOS).save(dst/(spec['id']+'.webp'),quality=90,method=4)
 print(spec['id'],flush=True)
def font(size,bold=False):
 try:return ImageFont.truetype('DejaVuSans'+('-Bold' if bold else '')+'.ttf',size)
 except OSError:return ImageFont.load_default()
cw,ch=256,342;pad=20;top=115;out=Image.new('RGB',(cw*5+2*pad,top+ch*6+pad),'#181c1d');d=ImageDraw.Draw(out)
d.text((pad+4,24),'FALSE SIGNAL  /  TACTICAL COSTUMES',font=font(40,True),fill='#e2e5de');d.text((pad+5,78),'30 original textured GLBs  •  Source-era tactical aesthetic  •  rendered from actual meshes',font=font(19),fill='#afb8ae')
for i,s in enumerate(specs):
 x=pad+(i%5)*cw;y=top+(i//5)*ch;out.paste(Image.open(dst/(s['id']+'.webp')),(x+8,y+6));d.text((x+cw/2,y+315),s['name'],font=font(16),anchor='mt',fill='#dce0da')
out.save(sheet,optimize=True)
