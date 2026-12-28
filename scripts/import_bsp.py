"""Convert supplied GoldSrc v30 BSP/NAV assets to False Signal geometry and gameplay metadata.
Usage: python scripts/import_bsp.py path/to/maps.zip
Only reads the supplied archive. Requires NumPy and Pillow for offline conversion.
"""
import hashlib
import argparse
import json
import math
import re
import struct
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

BASE = Path(__file__).resolve().parents[1] / "public" / "assets" / "maps"
SCALE = .025
NAMES = {
    'cs_forest': 'Forest', 'cs_italy': 'Italy', 'cs_militia': 'Militia', 'cs_office': 'Office',
    'de_aztec': 'Aztec', 'de_cbble': 'Cobblestone', 'de_dust': 'Dust', 'de_dust2': 'Dust II',
    'de_dust2x2': 'Dust II · 2×2 (de_dust2x2)', 'de_dust2_2x2': 'Dust II · 2×2',
    'de_dust2_long': 'Dust II · Long', 'de_inferno': 'Inferno', 'de_nuke': 'Nuke',
    'de_train': 'Train', 'de_tuscan': 'Tuscan', 'de_westwood': 'Westwood', 'fy_snow': 'Snow',
}
THEME = {'cs_office':1,'fy_snow':1,'de_nuke':1,'de_train':1,'de_cbble':0,'cs_militia':0,'cs_forest':0}
HIDE = {'clip','sky','aaatrigger','trigger','origin','null','hint','skip','solidhint','bevel','playerclip','nodraw'}
rnd=lambda x: round(float(x), 4)

def ents(data):
    return [dict(re.findall(r'"([^"]*)"\s*"([^"]*)"', x)) for x in re.findall(r'\{([^}]*)\}',data.decode('latin1'))]

def nav(data):
    if not data:return []
    at=0
    def rd(fmt):
        nonlocal at
        v=struct.unpack_from('<'+fmt,data,at);at+=struct.calcsize('<'+fmt)
        return v[0] if len(v)==1 else v
    magic,version,_,places=rd('IIIH')
    if magic!=0xFEEDFACE or version!=5: return []
    for _ in range(places):
        length=rd('H');at+=length
    out=[]
    for _ in range(rd('I')):
        i,flag=rd('IB');v=rd('8f')
        links=[]
        for _ in range(4):links.extend(rd('I') for _ in range(rd('I')))
        n=rd('B');at+=n*17
        n=rd('B');at+=n*14
        n=rd('I')
        for _ in range(n):
            _,_,_,_,spots=rd('IBIBB');at+=spots*5
        place=rd('H')
        x,y,z,X,Y,Z,ne,sw=v
        out.append((i,(x+X)/2,(y+Y)/2,(z+Z+ne+sw)/4,abs(X-x)*abs(Y-y),links,flag))
    return out

def fallback(name,theme):
    n=name.lower()
    if any(k in n for k in ['wood','crate','plank','door','timber','beam','shelf','book','trrm_','tree','bark']): return 'oak'
    if any(k in n for k in ['metal','mtl','steel','pipe','grate','rail','vent','train','tech','mach','iron','duct','wire','fence']):return 'metal'
    if any(k in n for k in ['snow','ice']):return 'snow'
    if any(k in n for k in ['carpet','rug']):return 'carpet'
    if any(k in n for k in ['cobble','cast','stone','rock','brick','aztec','arch']):return 'cobble'
    if any(k in n for k in ['sand','dust','kano','stucco']):return 'sand'
    if 'glass' in n:return 'glass'
    if any(k in n for k in ['light','lamp','white','~']):return 'light'
    if 'black' in n:return 'dark'
    return 'concrete' if theme==1 else 'sand' if theme==2 else 'cobble'

def convert(name, data, navdata):
    dest=BASE/name;dest.mkdir(parents=True,exist_ok=True)
    if struct.unpack_from('<i',data)[0]!=30:raise ValueError(name)
    lumps=[struct.unpack_from('<ii',data,4+i*8) for i in range(15)]
    def lump(i):
        o,n=lumps[i];assert 0<=o<=len(data) and 0<=n<=len(data)-o
        return data[o:o+n]
    def arr(i,fmt):return list(struct.iter_unpack('<'+fmt,lump(i)))
    E=ents(lump(0)); world=next(e for e in E if e.get('classname')=='worldspawn')
    model=arr(14,'9f7i'); planes=arr(1,'4fi')
    vertices=np.array(arr(3,'3f')); edges=arr(12,'2H'); surf=[x[0] for x in arr(13,'i')]
    infos=arr(6,'8f2i'); faces=arr(7,'Hhihh4Bi'); lighting=lump(8)
    rawsp=[e for e in E if e.get('classname') in ['info_player_start','info_player_deathmatch'] and e.get('origin')]
    groups=[np.array([float(x) for x in e['origin'].split()]) for e in rawsp]
    center=np.array([(model[0][0]+model[0][3])/2,(model[0][1]+model[0][4])/2,float(np.median([p[2] for p in groups]))-36])
    def tr(p):
        p=(np.array(p)-center)*SCALE
        return p[..., [0,2,1]]*np.array([1,1,-1])
    theme=THEME.get(name,2)
    textures=lump(2); n=struct.unpack_from('<i',textures)[0]; tlist=[]
    count_embed=0
    for off in struct.unpack_from('<'+'i'*n,textures,4):
        if off<0:tlist.append(('missing',64,64,None));continue
        raw,w,h,*mip=struct.unpack_from('<16s6I',textures,off)
        label=raw.split(b'\0')[0].decode('latin1').lower()
        file=None
        if mip[0] and 0<w<=1024 and 0<h<=1024:
            p=off+mip[3]+w*h//64
            if p+2<=len(textures) and off+mip[0]+w*h<=len(textures):
                num=struct.unpack_from('<H',textures,p)[0]; pal=textures[p+2:p+2+num*3]
                if num==256 and len(pal)==768 and label not in HIDE:
                    img=Image.frombytes('P',(w,h),textures[off+mip[0]:off+mip[0]+w*h]);img.putpalette(pal)
                    file=f'tex_{count_embed}.png'
                    img.convert('RGBA' if label.startswith('{') else 'RGB').save(dest/file,transparency=255 if label.startswith('{') else None) if not label.startswith('{') else img.save(dest/file,transparency=255)
                    count_embed+=1
        tlist.append((label,w or 64,h or 64,file))
    # Pack original baked face lightmaps into one or more RGB atlases.
    records=[]; collision=[]; panels=[]; switches=[]; ladders=[]; bymodel={}
    for e in E:
        key=e.get('model','')
        if key.startswith('*') and key[1:].isdigit():bymodel[int(key[1:])]=e
    for mi,m in enumerate(model):
        e=bymodel.get(mi,{}) if mi else world; cls=e.get('classname','')
        if mi and cls not in ['func_wall','func_wall_toggle','func_illusionary','func_breakable','func_door','func_door_rotating','func_button','func_train','func_tracktrain','func_pushable','func_water','func_conveyor','func_rotating','func_ladder','func_plat','func_healthcharger','func_recharge']:continue
        origin=np.array([float(x) for x in e.get('origin','0 0 0').split()])
        k=''
        if cls=='func_ladder':
            lo=tr(np.array(m[:3])+origin);hi=tr(np.array(m[3:6])+origin)
            ladders.append([list(map(rnd,np.minimum(lo,hi))),list(map(rnd,np.maximum(lo,hi)))])
        if cls=='func_breakable':k='glass-bsp-'+str(mi)
        elif cls in ['func_door','func_door_rotating']:k='door-bsp-'+str(mi)
        solid=cls not in ['func_illusionary','func_water','func_ladder']
        paneltris=[]
        for fi in range(m[14],m[14]+m[15]):
            pn,side,first,num,ti,*rest=faces[fi]; light=rest[-1]
            if num<3:continue
            info=infos[ti]; label,w,h,file=tlist[info[8]]; hidden=label in HIDE
            poly=np.array([vertices[edges[abs(k0)][int(k0<0)]] for k0 in surf[first:first+num]])
            normal=np.array(planes[pn][:3])*(-1 if side else 1)
            if np.dot(np.cross(poly[1]-poly[0],poly[2]-poly[0]),normal)<0:poly=poly[::-1]
            uv=np.stack([poly@np.array(info[:3])+info[3],poly@np.array(info[4:7])+info[7]],axis=1)
            pos=tr(poly+origin)
            idx=[]
            for i in range(1,num-1):
                if np.linalg.norm(np.cross(pos[i]-pos[0],pos[i+1]-pos[0]))>1e-7:idx.append((0,i,i+1))
            if not idx:continue
            if solid:
                (paneltris if k else collision).extend(pos[np.array(idx)])
            # Ladders use supplied brush bounds; invisible ladder brushes are not rendered.
            if hidden or cls=='func_ladder':continue
            material=file or fallback(label,theme)
            if cls=='func_water':material='water'
            lo=np.floor(uv.min(axis=0)/16); hi=np.ceil(uv.max(axis=0)/16)
            lw,lh=(hi-lo+1).astype(int); lm=None
            if light>=0 and 0<lw<=512 and 0<lh<=512 and light+lw*lh*3<=len(lighting):
                lm=Image.frombytes('RGB',(lw,lh),lighting[light:light+lw*lh*3])
            records.append(dict(p=pos,uv=uv/np.array([w,h]) if file else uv/96,lu=uv/16-lo,idx=idx,m=material,k=k,lm=lm))
        if k and paneltris:
            p=np.array(paneltris).reshape(-1,3);lo=p.min(axis=0);hi=p.max(axis=0);mid=(lo+hi)/2
            # Thin authored brush faces remain accurate in their collision mesh.
            panels.append({'k':k,'tri':[], 'bounds':[[rnd(x) for x in lo],[rnd(x) for x in hi]]})
            P=panels[-1];P['tri']=paneltris
            if k.startswith('door'):
                switches.append(dict(type='door',x=rnd(mid[0]),y=rnd(mid[1]),z=rnd(mid[2]),name='Door',link=k))
    # Use a summed atlas size based on actual face data, with edge padding.
    total=sum((r['lm'].width+2)*(r['lm'].height+2) for r in records if r['lm'])
    width=2048 if total>630000 else 1024
    atlases=[Image.new('RGB',(width,width),(170,170,170))]
    x=4;y=0;row=4
    for r in sorted(records,key=lambda q:q['lm'].height if q['lm'] else 0,reverse=True):
        im=r['lm'];r['atlas']=0
        if im is None:
            r['uv2']=np.tile([1.5/width,1.5/width],(len(r['p']),1));continue
        w,h=im.size
        if x+w+2>width:x=0;y+=row;row=0
        if y+h+2>width:
            atlases.append(Image.new('RGB',(width,width),(170,170,170)));x=y=row=0
        p=np.asarray(im);p=np.pad(p,((1,1),(1,1),(0,0)),mode='edge')
        atlases[-1].paste(Image.fromarray(p),(x,y))
        r['atlas']=len(atlases)-1
        r['uv2']=(r['lu']+np.array([x+1.5,y+1.5]))/width
        x+=w+2;row=max(row,h+2)
    for i,a in enumerate(atlases):
        a.save(dest/f'light_{i}.png',optimize=True)
    renders={}
    for r in records:
        key=(r['m'],r['k'],r['atlas']); g=renders.setdefault(key,{'m':r['m'],'k':r['k'],'a':r['atlas'],'p':[],'uv':[],'uv2':[],'i':[]})
        off=len(g['p'])//3
        g['p'].extend(map(rnd,r['p'].ravel()))
        uv=r['uv'].copy();uv[:,1]*=-1
        g['uv'].extend(map(rnd,uv.ravel()))
        uv2=r['uv2'].copy();uv2[:,1]=1-uv2[:,1];g['uv2'].extend(map(rnd,uv2.ravel()))
        g['i'].extend(off+j for v in r['idx'] for j in v)
    def mesh(tris):
        p=[];idx=[];seen={}
        for v in np.asarray(tris).reshape(-1,3):
            v=tuple(map(rnd,v))
            if v not in seen:seen[v]=len(p)//3;p.extend(v)
            idx.append(seen[v])
        return {'p':p,'i':idx}
    col=mesh(collision)
    for p in panels:p.update(mesh(p.pop('tri')))
    # Sampling navigable floor locations against the imported collision triangles.
    verts=np.asarray(collision); a=verts[:,0];u=verts[:,1]-a;v=verts[:,2]-a
    den=u[:,0]*v[:,2]-u[:,2]*v[:,0]
    good=np.abs(den)>1e-9
    a=a[good];u=u[good];v=v[good];den=den[good]
    def heights(x,z):
        dx=x-a[:,0];dz=z-a[:,2]
        s=(dx*v[:,2]-dz*v[:,0])/den;t=(u[:,0]*dz-u[:,2]*dx)/den
        hit=(s>=-1e-6)&(t>=-1e-6)&(s+t<=1.000001)
        return a[hit,1]+s[hit]*u[hit,1]+t[hit]*v[hit,1]
    def floor(pt,range=1.0,clear=1.9):
        x,y,z=pt;h=heights(x,z);under=h[(h<=y+.4)&(h>=y-range)]
        if not len(under):return None
        y=max(under)
        if np.any((h>y+.06)&(h<y+clear)):return None
        return [rnd(x),rnd(y+.045),rnd(z)]
    spawns=[];spawnYaw=[]
    for e,raw in zip(rawsp,groups):
        p=tr(raw);p[1]-=.85
        loc=floor(p,1.6)
        if loc is None:continue
        angle=float(e.get('angles','0 '+e.get('angle','0')+' 0').split()[1])
        spawns.append(loc);spawnYaw.append(rnd(math.radians(angle-90)))
    navraw=nav(navdata)
    nv=[];ns=[]
    for i,x,y,z,area,links,flag in navraw:
        pt=floor(tr([x,y,z]),.65,1.4)
        if pt is not None:nv.append(dict(id=i,p=pt,links=links,area=rnd(area*SCALE*SCALE),crouch=bool(flag&1)))
    # For maps without navigation data derive sampling sites from walkable supplied triangles.
    if not nv:
        for tri in verts:
            norm=np.cross(tri[1]-tri[0],tri[2]-tri[0])
            if norm[1]<.05 or norm[1]<np.linalg.norm(norm)*.7:continue
            p=tri.mean(axis=0);p[1]+=.15
            pt=floor(p,.65)
            if pt and all(math.dist(pt,q['p'])>2.1 for q in nv):
                nv.append(dict(id=len(nv)+1,p=pt,links=[],area=rnd(norm[1]*.5),crouch=False))
    sites=[q['p'] for q in nv if not q['crouch']]
    if len(spawns)<16:
        for pt in sites:
            if all(math.dist(pt,q)>1.1 for q in spawns):
                spawns.append(pt);spawnYaw.append(0)
                if len(spawns)>=16:break
    assert len(spawns)>=16,(name,len(spawns))
    # Spread gameplay objects between valid walkable sites and preserve original spawn view directions.
    candidates=sorted([q for q in nv if not q['crouch']],key=lambda q:-q['area'])
    minsp=lambda p:min(math.dist(p,q) for q in spawns)
    def clear_square(p,half,clear):
        x,y,z=p
        for dx in [-half,-half*.5,0,half*.5,half]:
            for dz in [-half,-half*.5,0,half*.5,half]:
                q=floor([x+dx,y,z+dz],.35,clear)
                if q is None or abs(q[1]-y)>.13:return False
        # A wall crossing the footprint (including thin walls missed by vertical rays).
        mins=verts.min(axis=1);maxs=verts.max(axis=1)
        hits=(maxs[:,0]>x-half)&(mins[:,0]<x+half)&(maxs[:,2]>z-half)&(mins[:,2]<z+half)&(maxs[:,1]>y+.16)&(mins[:,1]<y+clear)
        return not np.any(hits)
    sizes=[2.4,1.8,1.35];room=None
    for half in sizes:
        for q in candidates:
            p=q['p']
            if minsp(p)>half+.8 and clear_square(p,half+.2,2.75) and clear_square([p[0],p[1],p[2]+half+.85],.68,1.95):
                room=(p,half);break
        if room:break
    boxes=[];decor=[];props=[];loot=[];labels=[]
    def box(x,y,z,w,h,d,m,k='',solid=True):
        (boxes if solid else decor).append(dict(x=rnd(x),y=rnd(y),z=rnd(z),w=rnd(w),h=rnd(h),d=rnd(d),m=m,k=k))
    def control(t,p,label,k=''):
        switches.append(dict(type=t,x=rnd(p[0]),y=rnd(p[1]),z=rnd(p[2]),name=label,link=k))
    taken=[]
    if room:
        p,half=room;x,y,z=p;taken.append(p)
        # A distinct False Signal safehouse placed in verified free space; access by secured panel.
        side=half*2;door=min(1.5,side-.6);h=2.6
        for s in [-1,1]:box(x+s*half,y+h/2,z,.16,h,side,'metal')
        box(x,y+h/2,z-half,side+.16,h,.16,'metal')
        box(x,y+h+.09,z,side+.16,.18,side+.16,'metal')
        for s in [-1,1]:
            w=(side-door)/2;box(x+s*(door+w)/2,y+h/2,z+half,w,h,.16,'metal')
        box(x,y+1.15,z+half,door,2.3,.12,'metal','hidden')
        box(x,y+2.45,z+half,door,.3,.18,'metal')
        control('secret',[x,y+1.25,z+half],'Secured panel','hidden')
        control('camera',[x-half+.45,y+1.18,z-half+.6],'CCTV console')
        box(x-half+.45,y+.7,z-half+.5,.65,1.4,.65,'slate',solid=False)
        control('trap',[x+half-.45,y+1.15,z-half+.6],'Activate gas trap')
        labels.append(dict(x=x,y=y+2.33,z=z+half+.09,text='ACCESS',angle=0,w=1.2))
    else:
        print('WARNING no safehouse',name)
    def site(minsep,minspawn=1.2):
        for q in candidates:
            p=q['p']
            if minsp(p)>minspawn and all(math.dist(p,t)>minsep for t in taken) and clear_square(p,.55,1.8):
                taken.append(p);return p
        return None
    tester=site(5) or spawns[0]
    x,y,z=tester
    control('test',[x,y+.91,z],'Traitor tester')
    box(x,y+.43,z,.65,.85,.65,'slate',solid=False)
    box(x,y+.89,z,.68,.11,.68,'cyan',solid=False)
    gas=site(8) or tester
    if not room:control('trap',[gas[0],gas[1]+1,gas[2]],'Activate gas trap')
    for i in range(22):
        p=site(2.8)
        if p is None:break
        if i%3==0:props.append([p[0],rnd(p[1]+.62),p[2],['crate','barrel','chair'][i//3%3]])
        else:loot.append([*p,['shotgun','smg','sniper'][i%3]])
    for i,p in enumerate(spawns[::4]):
        if all(math.dist(p,t)>2 for t in taken):loot.append([p[0],p[1],p[2],['smg','shotgun','sniper'][i%3]])
    patrol=[q['p'] for q in nv if all(math.dist(q['p'],t)>1.5 for t in taken[:1] if room)]
    # NAV paths and crouch flags, with references restricted to valid converted nodes.
    ids={q['id']:i for i,q in enumerate(nv)}
    nodes=[[q['p'],[ids[k] for k in q['links'] if k in ids],q['crouch']] for q in nv]
    cameras=[]
    targets={e.get('targetname'):e for e in E if e.get('origin')}
    for e in E:
        if e.get('classname')=='trigger_camera' and e.get('origin') and e.get('target') in targets:
            p=tr([float(x) for x in e['origin'].split()]);q=tr([float(x) for x in targets[e['target']]['origin'].split()]);cameras.append([list(map(rnd,p)),list(map(rnd,q))])
    for p in spawns[::max(1,len(spawns)//3)][:3]:
        if len(cameras)>=3:break
        cameras.append([[p[0],p[1]+1.65,p[2]],[tester[0],tester[1]+1, tester[2]]])
    bounds=[list(map(rnd,tr([model[0][0],model[0][1],model[0][2]]))),list(map(rnd,tr([model[0][3],model[0][4],model[0][5]])))]
    bounds=[list(map(rnd, np.minimum(*bounds))),list(map(rnd,np.maximum(*bounds)))]
    result=dict(imported=True,id=name,theme=theme,bounds=bounds,spawns=spawns,spawnYaw=spawnYaw,patrol=patrol,nav=nodes,ladders=ladders,boxes=boxes,decor=decor,switches=switches,props=props,loot=loot,labels=labels,lights=[],cameras=cameras,gas=dict(x=gas[0],y=gas[1],z=gas[2],radius=3.25),collision=col,panels=panels,render=list(renders.values()),source=dict(sha256=hashlib.sha256(data).hexdigest(),textures=count_embed,external=sum(1 for x in tlist if not x[3] and x[0] not in HIDE),faces=len(faces),nav=bool(navraw)))
    (dest/'world.json').write_text(json.dumps(result,separators=(',',':'),ensure_ascii=True))
    print(name, 'faces',len(faces),'embedded',count_embed,'missing',result['source']['external'],'spawns',len(spawns),'nav',len(nv),'room',bool(room),'loot',len(loot),'props',len(props),flush=True)
    return dict(id=name,name=NAMES.get(name,name),theme=theme,asset=name,source=result['source'])

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive')
    parser.add_argument('--only',help='Rebuild one previously catalogued map asset')
    args=parser.parse_args()
    BASE.mkdir(parents=True,exist_ok=True)
    catalog=[];seen={}
    with zipfile.ZipFile(args.archive) as z:
        files={Path(n).name:z.read(n) for n in z.namelist() if n.endswith(('.bsp','.nav'))}
    if args.only:
        convert(args.only,files[args.only+'.bsp'],files.get(args.only+'.nav'))
        return
    for file in sorted(n for n in files if n.endswith('.bsp')):
        name=file[:-4];data=files[file];h=hashlib.sha256(data).hexdigest()
        if h in seen:
            item={**seen[h], 'id':name,'name':NAMES.get(name,name)}
        else:
            other='de_dust2x2' if name=='de_dust2_2x2' else name
            item=convert(name,data,files.get(name+'.nav') or files.get(other+'.nav'))
            seen[h]=item
        catalog.append(item)
    path=BASE.parents[1]/'map-catalog.js' # public/map-catalog.js
    path.write_text('// Generated from supplied archive.\nexport const importedMaps = '+json.dumps(catalog,indent=2)+'\n')
if __name__=='__main__': main()
