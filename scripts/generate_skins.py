"""Original, offline, free Blender 4.3 costume generator for False Signal.
Usage: blender -b -t 2 --python scripts/generate_skins.py -- /path/to/project/public/assets/skins /path/to/catalog.json /tmp/skin-preview
Produces rigid articulated GLB meshes, PBR textured surfaces and baked vertex colors, named limb pivots.
No network requests or external character assets.
"""
import bpy, math, json, sys, os, random
import numpy as np
from mathutils import Vector, Matrix
from pathlib import Path
from math import sin,cos,pi
ARGS=sys.argv[sys.argv.index("--")+1:]
DEST=Path(ARGS[0]); DEST.mkdir(parents=True,exist_ok=True)
CAT=json.loads(Path(ARGS[1]).read_text())
PREV=Path(ARGS[2]); PREV.mkdir(parents=True,exist_ok=True)
def srgb(n):
    n=n/255
    return n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4
def rgb(c): return tuple(srgb((c>>i)&255) for i in (16,8,0))+(1,)
def mix(c,d,t):
    return sum(round(((c>>i)&255)*(1-t)+((d>>i)&255)*t)<<i for i in (16,8,0))
INK=0x252829; SOLE=0x292926; LIGHT=0xe6ddc8
class Mesh:
    def __init__(self,name,pivot=(0,0,0)):
        self.name=name;self.pivot=Vector(pivot);self.v=[];self.fc=[];self.color=[];self.mat=[];self.smooth=[]
    def add(self,vs,fs,col,mat=0,smooth=False,loc=(0,0,0),rot=None):
        off=len(self.v);r=rot if rot is not None else Matrix.Identity(3);l=Vector(loc)
        self.v.extend([tuple(r@Vector(v)+l) for v in vs])
        self.fc.extend([tuple(i+off for i in f) for f in fs])
        for v in self.v[-len(vs):]:
            x,y,z=v
            n=sin(x*61+y*27+z*43)*.027+sin(z*136+y*45)*.015+sin(x*18-z*22)*.032
            strength=.4 if mat in (2,3) else 1.
            factor=(.93+.06*min(1,max(0,z/1.8))+n*strength)
            self.color.append(sum(max(0,min(255,round(((int(col)>>i)&255)*factor)))<<i for i in (16,8,0)))
        self.mat += [int(mat)]*len(fs);self.smooth += [smooth]*len(fs)
    def lathe(self,pos,rings,col,mat=0,segs=12,smooth=True,rot=None):
        # ring tuples: z, x-radius, y-radius, x-shift, y-shift
        vs=[]; fs=[]
        for z,rx,ry,cx,cy in rings:
            for j in range(segs):
                a=2*pi*j/segs
                vs.append((cx+rx*cos(a),cy+ry*sin(a),z))
        for i in range(len(rings)-1):
            for j in range(segs):
                a=i*segs+j;b=i*segs+(j+1)%segs
                fs.append((a,b,b+segs,a+segs))
        fs.extend([tuple(reversed(range(segs))),tuple(range((len(rings)-1)*segs,len(rings)*segs))])
        self.add(vs,fs,col,mat,smooth,pos,rot)
    def ell(self,pos,size,col,mat=0,segs=14,rings=8,rot=None):
        rx,ry,rz=[v/2 for v in size]
        rows=[]
        for i in range(rings+1):
            a=-pi/2+pi*i/rings;factor=max(.002,cos(a))
            rows.append((rz*sin(a),rx*factor,ry*factor,0,0))
        self.lathe(pos,rows,col,mat,segs,True,rot)
    def box(self,pos,size,col,mat=0,bevel=.025,rot=None):
        x,y,z=[v/2 for v in size];b=min(bevel,x*.46,y*.46,z*.46)
        vs=[];fs=[]
        for zz, xx, yy, bb in [(-z,x-b,y-b,b*.6),(-z+b,x,y,b),(z-b,x,y,b),(z,x-b,y-b,b*.6)]:
            for u,v in [(xx-bb,yy),(-xx+bb,yy),(-xx,yy-bb),(-xx,-yy+bb),(-xx+bb,-yy),(xx-bb,-yy),(xx,-yy+bb),(xx,yy-bb)]:
                vs.append((u,v,zz))
        for k in range(3):
            for j in range(8): 
                a=k*8+j;c=k*8+(j+1)%8;fs.append((a,c,c+8,a+8))
        fs += [tuple(reversed(range(8))),tuple(range(24,32))]
        self.add(vs,fs,col,mat,False,pos,rot)
    def rod(self,a,b,r1,r2,col,mat=0,segs=10):
        a=Vector(a);b=Vector(b);d=b-a;leng=d.length
        if leng<.001:return
        R=Vector((0,0,1)).rotation_difference(d.normalized()).to_matrix()
        self.lathe(a,[(0,r1,r1,0,0),(leng,r2,r2,0,0)],col,mat,segs,True,R)
    def poly(self,pts,faces,col,mat=0,smooth=False):
        self.add(pts,faces,col,mat,smooth)
    def construct(self,root,mats):
        pivot=bpy.data.objects.new(self.name,None);bpy.context.collection.objects.link(pivot);pivot.parent=root;pivot.location=self.pivot
        me=bpy.data.meshes.new(self.name+'_mesh')
        me.from_pydata([tuple(Vector(v)-self.pivot) for v in self.v],[],self.fc);me.update()
        for m in mats:me.materials.append(m)
        ca=me.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for i,c in enumerate(self.color):ca.data[i].color=rgb(c)
        me.color_attributes.active_color=ca
        uv=me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            n=p.normal
            axis=max(range(3),key=lambda a:abs(n[a]))
            u,v=((1,2),(0,2),(0,1))[axis]
            for li in p.loop_indices:
                pt=self.v[me.loops[li].vertex_index]
                uv.data[li].uv=(pt[u]*3.8+axis*.17,pt[v]*3.8+axis*.13)
        for i,p in enumerate(me.polygons): p.material_index=int(self.mat[i]);p.use_smooth=self.smooth[i]
        ob=bpy.data.objects.new(self.name+'_surface',me);bpy.context.collection.objects.link(ob);ob.parent=pivot
        return pivot
def rot(axis,angle):return Matrix.Rotation(angle,3,axis)
def toned(c, amount=.40):
    r,g,b=(c>>16)&255,(c>>8)&255,c&255
    grey=round(r*.28+g*.51+b*.21)
    return mix(c,(grey<<16)|(grey<<8)|grey,amount)

def loft(m,x,rows,col,mat=0,segs=18,fold=.0):
    """Shaped garment with asymmetric, low-amplitude folds and sewn-in silhouette."""
    vs=[];fs=[]
    for k,(z,rx,ry,cx,cy) in enumerate(rows):
        for j in range(segs):
            a=2*pi*j/segs
            wob=1+fold*(.42*sin(a*3+k*2.3)+.31*cos(a*5-k*1.2)+.17*sin(a*7+k))
            vs.append((x+cx+rx*cos(a)*wob,cy+ry*sin(a)*wob,z+fold*.01*sin(2*a+k)))
    for k in range(len(rows)-1):
        for j in range(segs):
            a=k*segs+j;b=k*segs+(j+1)%segs;fs.append((a,b,b+segs,a+segs))
    fs.extend([tuple(reversed(range(segs))),tuple(range((len(rows)-1)*segs,len(rows)*segs))])
    m.add(vs,fs,col,mat,True)

def strip(m,points,width,col,mat=0):
    """A flat fabric seam / trim strip over a curved piece of clothing."""
    v=[];f=[]
    for i,(x,y,z) in enumerate(points):
        prev=Vector(points[max(0,i-1)]);nxt=Vector(points[min(i+1,len(points)-1)])
        direction=nxt-prev
        vec=Vector((direction.z,0,-direction.x)).normalized()*width/2
        v.extend([tuple(Vector((x,y,z))-vec),tuple(Vector((x,y,z))+vec)])
    for i in range(len(points)-1):f.append((2*i,2*i+1,2*i+3,2*i+2))
    m.add(v,f,col,mat,False)

def seam(m,pts,col,r=.003):
    for i in range(len(pts)-1):m.rod(pts[i],pts[i+1],r,r,col,0,6)

def pocket(m,x,y,z,w,h,col,depth=.045):
    m.box((x,y,z),(w,depth,h),col,0,.012)
    m.box((x,y+depth*.20,z+h*.36),(w*1.04,depth*.9,h*.27),mix(col,INK,.15),0,.006)
    m.box((x,y+depth*.65,z+h*.35),(w*.14,.008,h*.11),0x454039,4,.0015)
    for s in [-1,1]:
        seam(m,[(x+s*w*.41,y+depth*.54,z-h*.39),(x+s*w*.41,y+depth*.54,z+h*.25)],mix(col,LIGHT,.25),.0018)

def buckle(m,x,y,z,w=.052,h=.042,col=0x494840):
    m.box((x,y,z),(w,.016,h),col,1,.004)
    m.box((x,y+.009,z),(w*.61,.006,h*.57),INK,4,.002)

def pouch(m,x,y,z,w,h,col):
    pocket(m,x,y,z,w,h,col,.075)
    m.box((x,y+.047,z+.002),(w*.20,.012,h*.68),mix(col,INK,.35),4,.003)

def band(m,x,z,rx,ry,w,col,mat=0):
    m.lathe((x,0,z),[(-w/2,rx,ry,0,0),(w/2,rx,ry,0,0)],col,mat,16,True)

def face(m,x,y,z,skin,hair,style='cropped',glasses=False,beard=False):
    # Anatomical brow, chin, forehead and cheek profile; adult-sized head.
    head=[(-.128,.044,.052,0,.021),(-.108,.071,.067,0,.015),
          (-.070,.094,.086,0,.009),(-.018,.104,.098,0,.005),
          (.044,.102,.100,0,-.002),(.090,.091,.091,0,-.005),
          (.125,.063,.067,0,-.009),(.140,.025,.030,0,-.010)]
    m.lathe((x,y,z),head,skin,3,22,True)
    for s in [-1,1]:
        m.ell((x+s*.104,y-.002,z-.012),(.035,.048,.066),mix(skin,0x9e6150,.16),3,14,7)
        m.ell((x+s*.115,y+.010,z-.014),(.012,.023,.041),mix(skin,0x704a3e,.4),3,10,5)
        # Subtle socket, lids and brows; small off-white sclera instead of toy eyes.
        m.ell((x+s*.044,y+.088,z+.024),(.042,.021,.025),mix(skin,0x725045,.43),3,12,6)
        m.ell((x+s*.044,y+.101,z+.025),(.029,.009,.013),0xd6c9af,3,10,5)
        m.ell((x+s*.044,y+.108,z+.025),(.012,.006,.012),0x4b574b,3,10,5)
        m.ell((x+s*.044,y+.112,z+.025),(.006,.003,.007),INK,4,8,4)
        m.rod((x+s*.025,y+.098,z+.048),(x+s*.067,y+.091,z+.051),.0047,.0034,hair,0,8)
        m.ell((x+s*.069,y+.075,z-.025),(.062,.046,.045),mix(skin,0xb4795f,.13),3,12,6)
    # Nose wedge, nostrils, subtle mouth, chin.
    m.poly([(x-.019,y+.087,z+.041),(x+.019,y+.087,z+.041),(x,y+.126,z-.023),
            (x-.026,y+.103,z-.037),(x+.026,y+.103,z-.037),(x,y+.085,z-.052)],
           [(0,1,2),(0,2,3),(1,4,2),(3,2,4),(3,4,5),(0,3,5),(1,5,4),(0,5,1)],mix(skin,0xc49474,.20),3,True)
    for s in [-1,1]:
        m.ell((x+s*.016,y+.108,z-.037),(.012,.007,.008),mix(skin,INK,.60),3,8,4)
    m.ell((x,y+.078,z-.077),(.071,.024,.018),mix(skin,0x87594c,.38),3,14,6)
    m.rod((x-.035,y+.091,z-.077),(x+.035,y+.091,z-.078),.0025,.0025,mix(skin,0x493027,.64),3,8)
    m.ell((x,y+.061,z-.105),(.083,.055,.042),skin,3,14,6)
    if style!='bald':
        m.lathe((x,y,z),[(.038,.105,.095,0,-.014),(.075,.103,.100,0,-.007),(.107,.087,.087,0,-.007),(.139,.050,.059,0,-.010),(.149,.012,.020,0,-.01)],hair,0,20)
        m.ell((x,y-.062,z+.016),(.195,.090,.177),hair,0,16,8)
        for s in [-1,1]:
            m.ell((x+s*.086,y-.008,z+.027),(.030,.087,.095),hair,0,12,6)
        if style=='swept':
            for i in range(5):
                m.ell((x-.07+i*.029,y+.052,z+.105-i*.004),(.061,.077,.052),mix(hair,LIGHT,.06*(i%3)),0,10,5,rot('Y',-.38))
        if style=='braid':
            for s in [-1,1]:
                for j in range(6):
                    m.ell((x+s*(.086+.006*j),y-.037,z+.015-j*.041),(.072,.074,.069),mix(hair,INK,.04*j),0,10,6)
    if beard:
        m.ell((x,y+.043,z-.093),(.128,.064,.084),mix(hair,skin,.35),0,14,7)
        m.ell((x,y+.084,z-.073),(.066,.021,.017),mix(skin,0x87594c,.38),3,12,6)
    if glasses:
        for s in [-1,1]:
            m.box((x+s*.048,y+.118,z+.025),(.080,.013,.041),INK,1,.009)
            m.box((x+s*.048,y+.126,z+.025),(.065,.005,.030),0x535c54,1,.005)
            m.rod((x+s*.087,y+.112,z+.026),(x+s*.11,y-.016,z+.027),.003,.003,INK,1,7)
        m.rod((x-.011,y+.126,z+.026),(x+.011,y+.126,z+.026),.004,.004,INK,1,8)

def helmet(m,p,a,kind='tactical',z=1.718):
    hcol=mix(p,INK,.25)
    # Helmet shell with rim, liner and face protection.
    if kind=='diver':
        m.ell((0,-.012,z),(.278,.273,.323),hcol,1,20,12)
        m.ell((0,.097,z+.006),(.246,.095,.218),a,1,20,10)
        m.ell((0,.138,z+.006),(.202,.062,.176),0x3a5053,1,20,10)
        m.rod((-.072,.164,z+.07),(.065,.17,z+.095),.005,.004,0x9faeab,1,8)
        for s in [-1,1]:
            m.ell((s*.143,-.01,z-.012),(.049,.093,.085),INK,4,12,7)
            m.rod((s*.122,.032,z-.10),(s*.16,.016,1.49),.028,.023,0x393e39,4)
    else:
        m.lathe((0,0,z),[(-.134,.095,.105,0,-.002),(-.087,.125,.114,0,-.002),(-.025,.135,.122,0,-.01),(.069,.137,.132,0,-.014),(.116,.106,.11,0,-.012),(.145,.052,.058,0,-.012),(.149,.014,.019,0,-.01)],hcol,1,20)
        m.lathe((0,0,z),[(-.012,.141,.135,0,-.01),(.006,.145,.134,0,-.01)],mix(hcol,INK,.38),4,20)
        # a recessed segmented optic with seal, edge highlights and real helmet silhouette
        m.box((0,.106,z+.022),(.218,.065,.087),INK,4,.015)
        m.box((0,.142,z+.022),(.189,.013,.054),mix(a,0x253b41,.68),1,.012)
        m.rod((-.073,.151,z+.043),(.073,.151,z+.043),.0028,.0028,mix(a,LIGHT,.38),1,8)
        for s in [-1,1]:
            m.ell((s*.139,-.015,z-.019),(.033,.092,.085),mix(hcol,INK,.33),1,12,7)
            m.rod((s*.129,-.053,z-.045),(s*.089,.023,z-.134),.007,.006,INK,4,8)
        if kind=='racer':
            m.ell((0,-.034,z+.091),(.181,.213,.091),p,1,16,7)
            m.lathe((0,0,z),[(.131,.034,.096,0,-.023),(.159,.018,.062,0,-.038)],a,1,12)
            m.box((0,.117,z-.074),(.116,.061,.074),p,1,.018)
            for s in [-1,1]:m.rod((s*.08,.135,z-.06),(s*.08,.142,z-.091),.005,.005,INK,4)
        elif kind=='guard':
            m.box((0,.106,z-.080),(.158,.070,.095),p,1,.024)
            for i in range(3):m.box((0,.143,z-.105+i*.027),(.100,.008,.009),INK,4,.002)
        elif kind=='respirator':
            m.ell((0,.112,z-.072),(.167,.113,.108),INK,4,16,8)
            for s in [-1,1]:
                m.ell((s*.094,.108,z-.092),(.082,.070,.075),a,1,12,7)
                m.ell((s*.094,.142,z-.092),(.055,.012,.056),INK,4,12,6)
        elif kind=='visor':
            m.box((0,.108,z-.080),(.162,.063,.084),hcol,1,.017)

def headhood(m,p,a,z=1.718,style='recon'):
    m.lathe((0,-.003,z),[(-.143,.091,.099,0,-.007),(-.087,.134,.125,0,-.016),(.045,.141,.132,0,-.015),(.110,.105,.108,0,-.016),(.143,.056,.062,0,-.01),(.150,.025,.024,0,-.01)],p,0,22)
    m.ell((0,.106,z),(.182,.095,.230),0x2c302e,0,18,10)
    m.ell((0,.132,z-.062),(.166,.063,.094),mix(p,INK,.52),0,16,7)
    for s in [-1,1]:
        if style=='astral':
            m.ell((s*.045,.148,z+.028),(.058,.021,.035),mix(a,INK,.4),1,12,6)
        else:
            m.box((s*.046,.151,z+.028),(.087,.027,.052),INK,4,.01)
            m.box((s*.046,.169,z+.028),(.062,.010,.033),mix(a,INK,.38),1,.006)
    for s in [-1,1]:
        seam(m,[(s*.124,-.01,z+.041),(s*.11,.068,z+.093),(s*.082,.108,z+.064)],mix(p,LIGHT,.20),.004)
        m.rod((s*.082,.086,z-.105),(s*.12,.038,z-.157),.008,.006,a if style=='astral' else INK,0)

MASC={'banana','starfish','frog','shark','volt','dog','bear','moth','pumpkin'}
HUMAN={'liaison','advocate','professor','explorer','holo'}
CIV={'liaison','advocate','professor'}
HEAVY={'moss','orbital','forge','eclipse','infernal'}
TEK={'comet','reactor','reef','night','eclipse','orbital','infernal','recon','nocturne','marshal','silk','forge','skeleton','astral'}

def make(spec):
    sid,name,theme,original,accent=spec
    mascot=sid in MASC; human=sid in HUMAN; civil=sid in CIV; heavy=sid in HEAVY; tech=sid in TEK
    # Era-appropriate muted diffuse palette, with one recognizable accent per costume.
    p=toned(original,.48 if not mascot else .26)
    a=toned(accent,.40 if not mascot else .25)
    if sid=='banana':p=0xc9a64d;a=0x715332
    if sid=='shark':p=0x657d82;a=0xc0baa7
    if sid=='professor':p=0x9b998c;a=0x556f6b
    if sid=='liaison':p=0x50565e;a=0x987d51
    if sid=='advocate':p=0x57505e;a=0xbaa879
    if sid=='recon':p=0x4b5543
    if sid=='night':p=0x36383c;a=0x875535
    if sid=='orbital':p=0xb7afa0;a=0x4b6472
    if sid=='moss':p=0x697365;a=0x9b927d
    dark=mix(p,INK,.56); trim=mix(p,LIGHT,.18); web=mix(a,INK,.48)
    pants=(p if mascot else (mix(p,INK,.24) if civil else mix(p,0x3d443d,.38)))
    jacket=p
    # 7.5 head proportions. Low-volume waist, broad upper torso, narrow wrist/ankle.
    shoulder=.259 if heavy or mascot else .242
    hip=.105
    body=Mesh('Torso')
    arms={};legs={}
    skincol={'liaison':0xb68c70,'advocate':0xc3a188,'professor':0xbc9a80,'explorer':0xa67b63,'holo':0xc6a495}.get(sid,0xb08b69)
    for s,side in [(-1,'left'),(1,'right')]:
        x=s*hip;xx=s*shoulder
        leg=Mesh(side+'Leg',(x,0,.94));legs[side]=leg
        arm=Mesh(side+'Arm',(xx,0,1.495));arms[side]=arm
        if sid=='quarry':
            leg.box((x,0,.565),(.18,.21,.69),pants,0,.012)
        else:
            # Real cargo/slack pattern: narrowed knees, relaxed thigh and cuff, fabric creases.
            loft(leg,x,[(.16,.072,.085,0,.007),(.22,.083,.087,0,.0),(.31,.089,.09,-s*.009,-.008),(.43,.079,.087,-s*.001,.013),(.54,.083,.090,0,.022),(.64,.094,.103,s*.003,.008),(.77,.113,.112,s*.002,-.001),(.90,.115,.107,s*.002,-.009),(.953,.102,.102,0,-.009)],pants,0,20,.10)
            seam(leg,[(x+s*.068,-.024,.20),(x+s*.082,-.022,.39),(x+s*.093,-.029,.58),(x+s*.11,-.027,.79),(x+s*.108,-.03,.91)],mix(pants,LIGHT,.13),.0025)
            for j in range(3):
                h=.43-j*.019
                seam(leg,[(x-.055,.067,h),(x-.007,.093,h+.015),(x+.053,.074,h-.009)],mix(pants,INK,.18),.0025)
        # Layered boots: slim toe, taller lace-up collar, sole and scuffs.
        bootcol=0x343531 if not mascot else mix(p,INK,.59)
        loft(leg,x,[(.025,.088,.143,0,.041),(.052,.091,.145,0,.043),(.105,.088,.136,0,.041),(.16,.079,.111,0,.017),(.22,.073,.080,0,.001),(.255,.078,.079,0,0)],bootcol,4,18,.04)
        leg.box((x,.045,.018),(.191,.306,.032),0x242725,4,.008)
        leg.box((x,.044,.043),(.186,.295,.022),0x4e4b3e,4,.007)
        leg.ell((x,.126,.087),(.158,.113,.064),mix(bootcol,LIGHT,.13),4,14,6)
        for i in range(4):
            z=.132+i*.023; yy=.115-i*.008
            leg.rod((x-.034,yy,z+.006),(x+.034,yy,z-.005),.003,.003,0x696556,0,7)
        band(leg,x,.253,.079,.083,.025,mix(bootcol,INK,.13),4)
        if tech or heavy:
            knee=mix(dark,LIGHT,.12) if not heavy else mix(a,INK,.25)
            leg.ell((x,.081,.49),(.159,.080,.174),knee,1,14,7)
            leg.box((x,.112,.49),(.10,.023,.095),mix(knee,INK,.20),1,.009)
            for zz in [.432,.551]:band(leg,x,zz,.085,.099,.026,web,4)
            if heavy:
                leg.box((x,.070,.324),(.125,.078,.22),mix(p,INK,.18),1,.021)
                leg.box((x,.111,.342),(.076,.008,.10),mix(p,LIGHT,.20),1,.008)
        elif not civil and not mascot:
            # Thigh cargo pocket, attached holster on the opposite side.
            leg.box((x+s*.095,.013,.743),(.054,.163,.183),dark,0,.01)
            leg.box((x+s*.119,.016,.803),(.018,.17,.053),mix(dark,LIGHT,.13),0,.006)
            if s==1:
                band(leg,x,.665,.104,.106,.034,web,4)
                leg.box((x+.117,-.012,.701),(.054,.119,.185),0x313531,4,.012)
        # Articulated sleeve, narrower natural shoulders and wrist. Same rigid arm pivot.
        if sid=='quarry':
            arm.box((xx,0,1.256),(.175,.188,.465),p,0,.008)
        else:
            loft(arm,xx,[(.966,.051,.053,0,.012),(1.020,.062,.065,0,.013),(1.104,.075,.075,-s*.003,.009),(1.175,.067,.071,-s*.004,.002),(1.245,.078,.083,-s*.006,-.002),(1.385,.096,.097,0,-.005),(1.470,.095,.091,-s*.005,-.004),(1.505,.070,.074,-s*.012,0)],jacket,0,18,.10)
            arm.ell((xx-s*.015,-.004,1.451),(.175,.177,.165),jacket,0,16,8)
        seam(arm,[(xx+s*.051,.013,.99),(xx+s*.063,.016,1.09),(xx+s*.079,.010,1.28),(xx+s*.082,.0,1.44)],mix(jacket,INK,.24),.0028)
        for i in range(3):
            zz=1.17+i*.017
            seam(arm,[(xx-.042,.051,zz),(xx,.075,zz+.008),(xx+.040,.053,zz-.006)],mix(jacket,INK,.13),.0025)
        band(arm,xx,.991,.056,.058,.035,dark,0)
        if tech or heavy:
            arm.ell((xx,.014,1.434),(.184,.169,.119),mix(jacket,INK,.24),1,14,7)
            arm.box((xx,.062,1.081),(.106,.047,.13),mix(dark,LIGHT,.12),1,.014)
            arm.box((xx,.087,1.091),(.060,.009,.066),a,1,.004)
            if heavy:band(arm,xx,1.273,.090,.091,.066,mix(a,INK,.24),1)
        elif not civil and not mascot:
            arm.box((xx,.081,1.350),(.079,.016,.062),a,0,.004)
            arm.box((xx,.091,1.350),(.057,.005,.039),dark,0,.002)
        # Adult hands / fitted gloves; finger and thumb construction.
        handcol=skincol if human else (mix(a,INK,.35) if mascot else 0x3d3c34)
        arm.ell((xx,.013,.94),(.087,.081,.112),handcol,3 if human else 4,14,8)
        for i in range(4):
            dx=(i-1.5)*.018
            lng=.059-.006*abs(i-1.3)
            arm.ell((xx+dx,.027,.897),(.019,.027,lng),handcol,3 if human else 4,9,5)
        arm.ell((xx-s*.044,.032,.946),(.031,.044,.054),handcol,3 if human else 4,11,6)
        if not human:
            arm.box((xx,.049,.950),(.067,.012,.042),mix(handcol,INK,.28),4,.007)
    if sid=='quarry':
        body.box((0,0,1.238),(.416,.293,.568),p,0,.010)
    elif mascot:
        # Costume fabric follows an entertainer's body rather than a toy ball.
        loft(body,0,[(.91,.205,.177,0,0),(.99,.244,.204,0,0),(1.12,.261,.218,0,.012),(1.30,.258,.207,0,.007),(1.47,.223,.174,0,-.005),(1.56,.120,.115,0,-.005)],p,0,24,.075)
        # Belly panel and fabric zipper.
        body.ell((0,.176,1.224),(.365,.127,.462),mix(a,LIGHT,.10),0,22,11)
        seam(body,[(0,-.177,.965),(0,-.203,1.15),(0,-.209,1.35),(0,-.169,1.48)],dark,.005)
        for s in [-1,1]:
            seam(body,[(s*.209,.055,.963),(s*.254,.059,1.122),(s*.241,.053,1.34),(s*.199,.038,1.46)],mix(p,INK,.17),.004)
    else:
        width=.236 if heavy else .216
        # Pelvis and torso with straighter, human shoulders and collar.
        loft(body,0,[(.885,.187,.112,0,-.007),(.97,.188,.119,0,-.01),(1.045,.175,.113,0,-.008),(1.145,.186,.125,0,0),(1.26,.208,.144,0,.008),(1.376,width,.142,0,.002),(1.467,width,.119,0,-.003),(1.517,.155,.105,0,-.004),(1.558,.086,.080,0,0)],jacket,0,24,.07)
        body.lathe((0,0,0),[(.944,.196,.126,0,-.002),(1.003,.192,.126,0,-.002)],0x34352f,4,24)
        buckle(body,0,.132,.971,.095,.046)
        for s in [-1,1]:
            body.box((s*.133,.10,.976),(.025,.033,.07),mix(p,INK,.29),0,.005)
        # modest shirt fabric creases on ribcage, subtle seams.
        for i in range(3):
            zz=1.058+i*.083
            for s in [-1,1]:seam(body,[(s*.061,.124,zz+.018),(s*.128,.142,zz),(s*.174,.083,zz-.02)],mix(p,INK,.15),.0028)
        seam(body,[(0,-.117,.99),(0,-.141,1.28),(0,-.104,1.47)],mix(p,INK,.22),.003)
    # Neck
    if not mascot:
        body.rod((0,0,1.509),(0,0,1.614),.061,.056,skincol if human else dark,3 if human else 0,16)
    # Main clothing and head design.
    z=1.725
    if sid=='quarry':
        body.box((0,0,1.714),(.218,.221,.269),0xa28b73,0,.005)
        body.box((0,0,1.839),(.234,.24,.060),0x524d43,1,.008)
        body.box((0,.118,1.747),(.188,.028,.052),0x3d4949,1,.003)
        body.box((0,.136,1.748),(.153,.008,.028),0x86988b,1,.002)
        # Heavy canvas mining vest, tool belt and faded industrial markings.
        for s in [-1,1]:
            strip(body,[(s*.143,.145,1.484),(s*.135,.171,1.34),(s*.131,.164,1.16)],.050,a)
            pocket(body,s*.112,.147,1.112,.14,.15,dark)
        body.box((0,-.177,1.247),(.314,.188,.369),dark,0,.025)
        body.box((0,.177,1.372),(.198,.018,.071),mix(a,INK,.26),0,.004)
    elif sid in HUMAN:
        hair={'liaison':0x47433e,'advocate':0x38322f,'professor':0x747369,'explorer':0x644536,'holo':0x63546a}[sid]
        face(body,0,0,z,skincol,hair,style={'liaison':'cropped','advocate':'swept','professor':'bald','explorer':'braid','holo':'braid'}[sid],glasses=sid in ('liaison','professor'),beard=sid=='professor')
        if civil:
            shirt=0xbcb7aa if sid!='professor' else 0xb4b5a7
            # Fitted jacket, dress shirt, tapered lapels and tie; no blocky shoulder pads.
            body.poly([(-.103,.112,1.506),(.103,.112,1.506),(.116,.152,1.35),(.026,.145,1.075),(-.026,.145,1.075),(-.116,.152,1.35)],[(0,1,2,3,4,5)],shirt,0)
            for s in [-1,1]:
                body.poly([(s*.054,.113,1.518),(s*.147,.127,1.458),(s*.112,.167,1.409),(s*.162,.154,1.373),(s*.035,.151,1.169),(s*.06,.156,1.36)],[(0,1,2,3,4,5)],mix(p,LIGHT,.11),0)
                pocket(body,s*.124,.127,1.105,.115,.055,p,.022)
                seam(body,[(s*.147,.135,1.461),(s*.112,.174,1.401),(s*.156,.165,1.374),(s*.036,.16,1.181)],dark,.0025)
            body.poly([(-.025,.13,1.461),(.025,.13,1.461),(.044,.162,1.222),(0,.166,1.184),(-.044,.162,1.222)],[(0,1,2,3,4)],a,0)
            body.box((0,.14,1.466),(.060,.022,.047),a,0,.008)
            for i in range(3):body.ell((0,.147,1.064+i*.061),(.015,.012,.015),0x464239,1,10,5)
            if sid=='professor':
                # Worn knee-length work coat, split front hanging from torso.
                for s in [-1,1]:
                    body.poly([(s*.19,.093,1.14),(s*.054,.142,1.14),(s*.053,.13,.74),(s*.23,.080,.73),(s*.235,-.078,.75),(s*.185,-.105,1.16)],[(0,1,2,3,4,5)],p,0)
                    body.box((s*.14,.133,1.271),(.107,.021,.10),mix(p,LIGHT,.12),0,.006)
                body.rod((.145,.15,1.28),(.145,.15,1.345),.006,.006,a,1)
        elif sid=='explorer':
            body.box((0,-.171,1.251),(.31,.18,.392),dark,0,.036)
            for s in [-1,1]:
                strip(body,[(s*.138,-.103,1.46),(s*.145,.068,1.459),(s*.134,.152,1.32),(s*.125,.144,1.12)],.046,web)
                pouch(body,s*.143,.129,1.156,.119,.14,dark)
            seam(body,[(0,.149,1.478),(0,.153,1.275),(0,.119,1.055)],web,.004)
            body.box((-.197,.007,.986),(.065,.112,.10),0x655b48,0,.012)
        else:
            # Practical industrial stage crew outfit with subtle colored piping.
            for s in [-1,1]:
                strip(body,[(s*.13,.127,1.473),(s*.134,.161,1.329),(s*.105,.143,1.12)],.038,a)
                body.ell((s*.107,-.017,z+.007),(.032,.075,.078),a,1,14,6)
                body.rod((s*.11,.01,z+.012),(s*.09,.073,z-.043),.004,.004,INK,1)
                body.box((s*.138,.143,1.11),(.096,.026,.081),dark,0,.008)
            body.box((0,-.159,1.24),(.287,.149,.36),dark,0,.032)
            body.box((0,.156,1.33),(.096,.012,.032),a,2,.004)
    elif mascot:
        mascot_head(body,sid,p,a,dark,trim,z)
    elif sid=='moss':
        # A human in a rock/foliage camouflage hood, not a fantasy monster replica.
        headhood(body,p,a,z,'astral')
        for s in [-1,1]:
            for i in range(3):
                t=1.35-i*.085
                body.poly([(s*.16,.11,t+.08),(s*.246,.11,t+.03),(s*.222,.18,t-.044),(s*.126,.178,t)],[(0,1,2,3)],mix(p,a,.12+.14*i),0)
                body.ell((s*.212,-.09,t),(.108,.137,.15),mix(p,a,.30),0,9,5)
        body.box((0,-.166,1.21),(.32,.18,.39),dark,0,.03)
        body.rod((-.09,-.045,z+.095),(-.13,-.04,z+.159),.012,.004,0x6c624d,0,8)
        tactical(body,p,a,dark,False,6)
    elif sid in ('astral','recon','nocturne'):
        headhood(body,p,a,z,sid)
        tactical(body,p,a,dark,False,4)
        if sid=='astral':
            # Dusted cloth mantle with asymmetrical wrap and flat dull accents.
            for s in [-1,1]:
                body.poly([(s*.03,-.113,1.493),(s*.19,-.102,1.403),(s*.18,-.13,1.105),(s*.06,-.14,.97),(0,-.121,1.39)],[(0,1,2,3,4)],p,0)
                strip(body,[(s*.091,.146,1.447),(s*.158,.16,1.22),(s*.175,.12,1.06)],.032,a)
        elif sid=='nocturne':
            body.rod((-.107,-.043,z+.036),(-.17,-.1,z+.10),.016,.007,dark,1)
            body.rod((.107,-.043,z+.036),(.17,-.1,z+.10),.016,.007,dark,1)
    else:
        kind=('racer' if sid in ('comet','night') else 'diver' if sid in ('reef','reactor') else 'guard' if heavy or sid in ('marshal','skeleton') else 'respirator' if sid in ('silk',) else 'visor')
        helmet(body,p,a,kind,z)
        tactical(body,p,a,dark,heavy,4)
        if sid in ('comet','night'):
            for s in [-1,1]:
                strip(body,[(s*.172,.157,1.441),(s*.143,.189,1.325),(s*.098,.177,1.20)],.037,a)
        if sid in ('reactor','reef'):
            for s in [-1,1]:
                body.rod((s*.115,-.174,1.06),(s*.115,-.179,1.443),.066,.066,mix(a,INK,.20),1,14)
                body.rod((s*.115,-.179,1.443),(s*.145,-.027,1.564),.020,.019,dark,4,12)
        if sid=='marshal':
            body.ell((0,-.012,z+.13),(.321,.252,.067),p,0,18,8)
            body.ell((0,-.019,z+.149),(.211,.194,.084),a,0,18,8)
        if sid=='skeleton':
            # Hi-vis industrial bone pattern on worn plate armor.
            for s in [-1,1]:
                for i in range(3):body.rod((s*.028,.202,1.38-i*.077),(s*.132,.191,1.358-i*.074),.012,.009,a,0,8)
        if sid=='silk':
            for s in [-1,1]:
                for i in range(2):
                    q=(s*.11,-.163,1.30-i*.14);r=(s*.23,-.255,1.37-i*.12);t=(s*.34,-.24,1.16-i*.13)
                    body.rod(q,r,.021,.019,dark,1);body.rod(r,t,.019,.006,a,1)
        if sid=='forge':
            for s in [-1,1]:
                body.rod((s*.11,-.165,1.08),(s*.10,-.165,1.445),.054,.053,dark,1,14)
                body.box((s*.11,-.215,1.27),(.074,.018,.195),a,1,.01)
    # Grounded belt equipment common to suit types, no copyrighted insignia.
    if not mascot:
        for s in [-1,1]:
            body.box((s*.190,-.032,1.003),(.064,.112,.105),dark,0,.012)
    meshes=[body,*arms.values(),*legs.values()]
    minz=min(v[2] for m in meshes for v in m.v);maxz=max(v[2] for m in meshes for v in m.v)
    scale=1.88/(maxz-minz)
    for m in meshes:
        m.v=[(x*scale,y*scale,(z-minz)*scale) for x,y,z in m.v]
        m.pivot=Vector((m.pivot.x*scale,m.pivot.y*scale,(m.pivot.z-minz)*scale))
    return meshes,scale,minz

def tactical(m,p,a,dark,heavy=False,count=4):
    cloth=mix(p,0x343b33,.50); web=mix(p,INK,.50)
    # Layered cloth plate carrier contours, magazine pouches, fabric webbing and steel buckle.
    m.box((0,.113,1.322),(.372,.13,.302),cloth,0,.032)
    m.box((0,-.129,1.303),(.345,.105,.293),cloth,0,.026)
    if heavy:
        m.box((0,.170,1.343),(.312,.048,.219),mix(p,INK,.16),1,.023)
        m.box((0,.194,1.349),(.214,.016,.125),mix(p,LIGHT,.13),1,.012)
    for s in [-1,1]:
        strip(m,[(s*.136,-.115,1.425),(s*.135,-.036,1.512),(s*.129,.068,1.497),(s*.128,.165,1.405)],.058,web)
        buckle(m,s*.128,.183,1.403,.054,.045)
        m.box((s*.190,.013,1.255),(.057,.197,.061),web,0,.007)
        pocket(m,s*.157,.167,1.242,.082,.11,cloth,.039)
        m.box((s*.145,-.19,1.11),(.091,.117,.151),dark,0,.013)
        if heavy:
            m.box((s*.213,.043,1.461),(.135,.171,.10),mix(a,INK,.22),1,.021)
    # MOLLE-style horizontal ladder and individual flap pouches.
    for i in range(3):
        m.box((0,.179,1.401-i*.062),(.294,.013,.026),web,0,.003)
        for j in range(6):
            x=(j-2.5)*.049
            m.rod((x,.188,1.390-i*.062),(x,.188,1.411-i*.062),.0018,.0018,mix(web,LIGHT,.28),0,6)
    n=max(3,min(count,5))
    for j in range(n):
        x=(j-(n-1)/2)*.068
        pouch(m,x,.176,1.165,.061,.128,cloth)
    m.box((0,-.190,1.281),(.285,.129,.343),mix(cloth,INK,.14),0,.027)
    pocket(m,0,-.263,1.20,.243,.125,cloth,.042)
    m.box((-.116,.187,1.448),(.064,.015,.030),a,0,.004)
    m.box((.148,.185,1.357),(.049,.026,.104),INK,4,.006)
    m.rod((.148,.19,1.408),(.148,.19,1.505),.004,.004,INK,4,8)

def mascot_head(m,sid,p,a,dark,trim,z):
    # Fabric animal hood/costume fitted to an adult; all are original designs.
    if sid=='banana':
        # Bent yellow peel costume, seam lines, face opening, brown stem.
        loft(m,0,[(.78,.06,.078,-.035,.02),(.90,.21,.18,-.025,.013),(1.10,.275,.225,-.01,.004),(1.38,.251,.218,.012,.0),(1.57,.213,.194,.034,-.01),(1.78,.147,.134,.066,-.027),(1.9,.071,.07,.096,-.042),(1.968,.032,.037,.132,-.056)],p,0,22,.035)
        m.ell((.048,.134,1.676),(.245,.104,.283),0x544837,0,20,10)
        face(m,.047,.156,1.668,0xb78d6b,0x4e4235,'cropped')
        m.rod((.130,-.056,1.951),(.158,-.074,2.011),.038,.031,a,0,12)
        for s in [-1,1]:
            seam(m,[(s*.163,.091,.94),(s*.249,.079,1.18),(s*.218+.028,.077,1.46),(s*.093+.072,.006,1.80)],mix(p,a,.32),.004)
        return
    if sid=='pumpkin':
        m.ell((0,0,1.715),(.339,.317,.329),p,0,24,12)
        for i in range(9):
            ang=2*pi*i/9
            m.ell((.075*cos(ang),.070*sin(ang),1.71),(.214,.202,.312),mix(p,LIGHT,.045*(i%3)),0,14,8)
        m.ell((0,.132,1.70),(.18,.062,.154),dark,0,18,8)
        for s in [-1,1]:m.ell((s*.046,.169,1.736),(.046,.013,.031),mix(a,LIGHT,.23),1,12,6)
        m.rod((-.057,.161,1.655),(.057,.161,1.655),.006,.006,dark,4,8)
        m.rod((0,-.003,1.86),(.05,-.025,1.944),.034,.023,a,0,12)
        return
    if sid=='shark':
        m.ell((0,.015,z),(.332,.380,.294),p,0,22,12)
        m.ell((0,.127,z-.061),(.267,.247,.147),a,0,20,10)
        m.ell((0,.218,z-.036),(.217,.046,.057),dark,0,16,8)
        for j in range(8):
            x=(j-3.5)*.025
            m.rod((x,.239,z-.012),(x,.241,z-.039),.010,.002,0xcfc8b5,0,6)
        for s in [-1,1]:
            m.ell((s*.123,.105,z+.057),(.051,.041,.047),0xa4a696,0,14,7)
            m.ell((s*.127,.125,z+.057),(.029,.014,.031),INK,4,12,6)
            for i in range(3):
                seam(m,[(s*.155,-.02-i*.022,z+.006),(s*.150,-.03-i*.022,z-.032)],dark,.004)
        m.poly([(-.018,-.111,z+.099),(.018,-.111,z+.099),(0,-.213,z+.212),(0,-.254,z+.01)],[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],p,0)
        m.poly([(-.025,-.19,1.08),(.025,-.19,1.08),(0,-.42,1.08),(0,-.35,1.27),(0,-.35,.94)],[(0,1,3),(0,3,2),(1,2,3),(0,4,1),(0,2,4),(1,4,2)],p)
        return
    if sid=='starfish':
        m.ell((0,0,z),(.27,.223,.27),p,0,20,10)
        for i in range(5):
            angle=2*pi*i/5+pi/2
            x=.09*cos(angle); zz=.09*sin(angle)
            m.rod((x,0,z+zz),(2.05*x,0,z+2.05*zz),.073,.014,p,0,12)
        m.ell((0,.101,z),(.18,.069,.166),a,0,16,8)
        for s in [-1,1]:m.ell((s*.046,.139,z+.025),(.036,.014,.049),dark,4,12,6)
        m.ell((0,.14,z-.05),(.055,.012,.020),dark,4,12,6)
        return
    if sid=='moth':
        m.ell((0,-.006,z),(.262,.248,.272),p,0,20,11)
        for s in [-1,1]:
            m.ell((s*.060,.106,z+.023),(.095,.047,.112),dark,4,16,10)
            m.ell((s*.060,.131,z+.026),(.057,.010,.070),mix(a,INK,.28),1,14,8)
            m.rod((s*.05,-.002,z+.112),(s*.116,-.022,z+.208),.011,.005,dark,0,8)
            m.ell((s*.116,-.022,z+.208),(.030,.027,.039),a,0,10,6)
            m.poly([(s*.04,-.18,1.43),(s*.355,-.25,1.54),(s*.38,-.24,1.22),(s*.26,-.204,1.03),(s*.04,-.19,1.12)],[(0,1,2,3,4)],mix(p,a,.35),0)
            seam(m,[(s*.04,-.185,1.43),(s*.355,-.253,1.54),(s*.38,-.244,1.22),(s*.26,-.208,1.03)],dark,.007)
        return
    m.ell((0,0,z),(.297,.259,.277),p,0,20,11)
    if sid=='frog':
        for s in [-1,1]:
            m.ell((s*.106,.024,z+.105),(.108,.111,.099),p,0,16,8)
    elif sid=='bear':
        for s in [-1,1]:
            m.ell((s*.116,-.002,z+.109),(.099,.061,.103),dark,0,16,8)
            m.ell((s*.116,.029,z+.109),(.062,.019,.067),a,0,14,6)
        m.box((0,.229,1.206),(.147,.025,.155),dark,0,.014)
        for i in range(3):m.box((0,.244,1.162+i*.040),(.092,.008,.015),a,1,.003)
    else:
        for s in [-1,1]:
            h=.109 if sid=='dog' else .162
            m.lathe((s*.112,-.002,z+.071),[(0,.055,.046,0,0),(h*.52,.038,.03,s*.009,-.008),(h,.005,.008,s*.017,-.013)],p,0,12)
            m.lathe((s*.112,.034,z+.087),[(0,.031,.011,0,0),(h*.62,.005,.004,s*.012,-.008)],a,0,10)
    for s in [-1,1]:
        x=s*.061 if sid!='frog' else s*.106;zz=z+.026 if sid!='frog' else z+.111
        m.ell((x,.105,zz),(.063,.035,.066),mix(a,LIGHT,.26),0,16,8)
        m.ell((x,.129,zz),(.030,.013,.033),INK,4,12,6)
        m.ell((x+.006,.137,zz+.008),(.009,.004,.010),0xd0c5af,1,8,4)
    m.ell((0,.115,z-.055),(.190,.108,.102),a,0,18,9)
    if sid!='frog':
        m.ell((0,.172,z-.027),(.054,.035,.041),INK,4,14,7)
        m.rod((-.031,.168,z-.077),(.031,.168,z-.077),.004,.004,dark,4,8)
    else:
        m.rod((-.051,.168,z-.069),(.051,.168,z-.069),.006,.006,dark,4,8)
    for s in [-1,1]:seam(m,[(s*.127,.03,z+.075),(s*.139,.045,z-.017),(s*.097,.088,z-.103)],mix(p,INK,.22),.003)
    if sid=='dog':
        pts=[(0,-.206,1.02),(.071,-.32,1.10),(.132,-.35,1.22),(.097,-.30,1.31)]
        for i in range(3):m.rod(pts[i],pts[i+1],.040-.008*i,.031-.006*i,p if i<2 else a,0,14)
    if sid=='volt':
        pts=[(0,-.195,1.04),(.085,-.27,1.14),(.035,-.31,1.25),(.14,-.32,1.33)]
        for i in range(3):m.rod(pts[i],pts[i+1],.026,.018,a,0,10)

def image_from_array(name,arr,noncolor=False):
    h,w=arr.shape[:2]
    im=bpy.data.images.new(name,w,h,alpha=True)
    if noncolor:im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(np.asarray(arr,dtype=np.float32).ravel())
    im.pack()
    return im

def maps():
    # Original repeatable weathering and cloth surface detail. Each GLB includes these maps.
    n=192; rng=np.random.default_rng(88)
    x,y=np.meshgrid(np.arange(n)/n,np.arange(n)/n)
    fine=rng.normal(0,.019,(n,n))
    grain=(.035*np.sin(2*np.pi*8*x+1.7*np.cos(2*np.pi*3*y))+
           .038*np.cos(2*np.pi*6*y+1.4*np.sin(2*np.pi*4*x))+
           .021*np.sin(2*np.pi*46*x)*np.cos(2*np.pi*43*y))
    mottled=np.clip(.86+fine+grain,.66,.99)
    wear=np.clip(.89+rng.normal(0,.025,(n,n))+.053*np.sin(2*np.pi*5*x+np.sin(2*np.pi*2*y))+.011*np.cos(2*np.pi*75*y),.63,.99)
    def rgba(a):return np.stack([a,a,a,np.ones_like(a)],axis=-1)
    dx=np.roll(grain,1,axis=1)-np.roll(grain,-1,axis=1)
    dy=np.roll(grain,1,axis=0)-np.roll(grain,-1,axis=0)
    nz=np.sqrt(np.maximum(0,1-dx**2-dy**2))
    norm=np.stack([.5+dx*.5,.5+dy*.5,.5+nz*.5,np.ones_like(nz)],axis=-1)
    return image_from_array('Woven cloth weathering',rgba(mottled)),image_from_array('Scuffed equipment diffuse',rgba(wear)),image_from_array('Woven cloth normal',norm,True)
FABRIC,WEAR,NORMAL=maps()

def materials():
    mats=[]
    for name,metal,rough,texture in [('Worn fabric',.0,.90,FABRIC),('Painted worn equipment',.31,.69,WEAR),('Dull indicators',.15,.62,WEAR),('Skin',0,.77,WEAR),('Leather and rubber',.02,.86,FABRIC)]:
        m=bpy.data.materials.new(name);m.use_nodes=True
        nd=m.node_tree.nodes;bs=nd.get('Principled BSDF')
        bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
        t=nd.new('ShaderNodeTexImage');t.image=texture;t.extension='REPEAT'
        # glTF active vertex colors are multiplied with baseColorTexture in the game.
        m.node_tree.links.new(t.outputs['Color'],bs.inputs['Base Color'])
        if name=='Worn fabric':
            normal=nd.new('ShaderNodeTexImage');normal.image=NORMAL;normal.extension='REPEAT'
            bump=nd.new('ShaderNodeNormalMap');bump.inputs['Strength'].default_value=.35
            m.node_tree.links.new(normal.outputs['Color'],bump.inputs['Color'])
            m.node_tree.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
        mats.append(m)
    return mats

manifest=[]
for spec in CAT:
    sid,name,*_=spec
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    for me in list(bpy.data.meshes):
        if me.users==0:bpy.data.meshes.remove(me)
    for mat in list(bpy.data.materials):
        if mat.users==0:bpy.data.materials.remove(mat)
    mats=materials();meshes,scale,minimum=make(spec)
    root=bpy.data.objects.new('SkinRoot',None);bpy.context.collection.objects.link(root)
    pivots={}
    for me in meshes:pivots[me.name]=me.construct(root,mats)
    for side in ['left','right']:
        grip=bpy.data.objects.new(side.capitalize()+'Grip',None);bpy.context.collection.objects.link(grip)
        grip.parent=pivots[side+'Arm'];grip.location=Vector((0,.036*scale,-.555*scale))
    head=bpy.data.objects.new('HeadSocket',None);bpy.context.collection.objects.link(head);head.parent=root;head.location=Vector((0,0,(1.72-minimum)*scale))
    root['original_design']=sid;root['generator']='Blender tactical realism procedural generator';root['height_m']=1.88
    bpy.context.view_layer.update()
    gltf_args=dict(filepath=str(DEST/(sid+'.glb')),export_format='GLB',export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_materials='EXPORT')
    props=bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    if 'export_vertex_color' in props:gltf_args['export_vertex_color']='ACTIVE'
    if 'export_colors' in props:gltf_args['export_colors']=True
    if 'export_texcoords' in props:gltf_args['export_texcoords']=True
    bpy.ops.export_scene.gltf(**gltf_args)
    # Use Blender's true triangulation for the preview and validation (concave garment panels included).
    preview=[]
    for me in meshes:
        obj=pivots[me.name].children[0];data=obj.data;data.calc_loop_triangles()
        rows=[]
        for tri in data.loop_triangles:
            ids=list(tri.vertices);p=data.polygons[tri.polygon_index]
            ns=[tuple(data.corner_normals[i].vector) for i in tri.loops]
            rows.append([ids,p.material_index,ns])
        preview.append(dict(v=me.v,c=me.color,t=rows))
    tris=sum(len(m['t']) for m in preview)
    model_path=DEST/(sid+'.glb')
    manifest.append(dict(id=sid,name=name,file=sid+'.glb',triangles=tris,bytes=model_path.stat().st_size,height=1.88,rig='rigid limb pivots',style='weathered tactical realism',texture='diffuse + fabric normal + vertex color'))
    (PREV/(sid+'.json')).write_text(json.dumps(preview,separators=(',',':')))
    print('SKIN_OK',sid,tris,model_path.stat().st_size,flush=True)
(DEST/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('DONE',len(manifest),flush=True)
