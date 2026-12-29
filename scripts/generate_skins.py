"""Original, offline, free Blender 4.3 costume generator for False Signal.
Usage: blender -b -t 2 --python scripts/generate_skins.py -- /path/to/project/public/assets/skins /path/to/catalog.json /tmp/skin-preview
Produces rigid articulated GLB meshes, PBR vertex colors, named limb pivots.
No network requests or external character assets.
"""
import bpy, math, json, sys, os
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
INK=0x17202b; SOLE=0x202a30; LIGHT=0xf3e9d8
class Mesh:
    def __init__(self,name,pivot=(0,0,0)):
        self.name=name;self.pivot=Vector(pivot);self.v=[];self.fc=[];self.color=[];self.mat=[];self.smooth=[]
    def add(self,vs,fs,col,mat=0,smooth=False,loc=(0,0,0),rot=None):
        off=len(self.v);r=rot if rot is not None else Matrix.Identity(3);l=Vector(loc)
        self.v.extend([tuple(r@Vector(v)+l) for v in vs])
        self.fc.extend([tuple(i+off for i in f) for f in fs])
        self.color += [int(col)]*len(vs);self.mat += [mat]*len(fs);self.smooth += [smooth]*len(fs)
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
        for i,p in enumerate(me.polygons): p.material_index=int(self.mat[i]);p.use_smooth=self.smooth[i]
        ob=bpy.data.objects.new(self.name+'_surface',me);bpy.context.collection.objects.link(ob);ob.parent=pivot
        return pivot
def rot(axis,angle):return Matrix.Rotation(angle,3,axis)
def face(m,center,skin,hair,eye=0x8cb8b1,style='short',glasses=False,beard=False):
    x,y,z=center;m.ell((x,y,z),(.335,.31,.405),skin,segs=16)
    m.ell((x,y+.131,z-.008),(.30,.115,.255),skin)
    for s in [-1,1]:
        m.ell((x+s*.171,y,z-.02),(.061,.085,.122),mix(skin,0x995f51,.25))
        m.ell((x+s*.075,y+.158,z+.047),(.081,.022,.046),LIGHT)
        m.ell((x+s*.075,y+.174,z+.047),(.031,.012,.037),eye)
        m.ell((x+s*.075,y+.183,z+.049),(.018,.009,.025),INK)
        m.box((x+s*.075,y+.168,z+.092),(.087,.018,.018),hair,.0,.006,rot('Y',s*.11))
    m.ell((x,y+.175,z-.015),(.057,.075,.092),mix(skin,0xc78163,.2),segs=10)
    m.ell((x,y+.162,z-.078),(.10,.025,.022),mix(skin,0x78463b,.65))
    if style=='bald':
        m.ell((x,y-.046,z+.055),(.351,.26,.31),mix(skin,0xb07855,.1))
    else:
        m.ell((x,y-.022,z+.111),(.355,.33,.176),hair)
        m.ell((x,y-.12,z+.025),(.345,.16,.30),hair)
        if style=='swept':
            for k in range(5):
                m.box((x-.10+k*.05,y+.095,z+.16-k*.011),(.08,.145,.038),mix(hair,0x886e53,k*.04),bevel=.015,rot=rot('Y',-.18))
        elif style=='braid':
            for s in [-1,1]:
                for k in range(4):m.ell((x+s*(.155+k*.008),y-.035,z+.015-k*.065),(.095,.109,.11),mix(hair,0x9a6049,k*.025))
        else:
            m.box((x,y+.07,z+.145),(.31,.14,.049),hair,bevel=.012)
    if beard:
        m.ell((x,y+.105,z-.116),(.255,.12,.142),hair)
        m.ell((x,y+.168,z-.082),(.09,.028,.025),mix(skin,0x78463b,.65))
    if glasses:
        for s in [-1,1]:
            m.box((x+s*.082,y+.189,z+.046),(.127,.019,.073),INK,1,.009)
            m.box((x+s*.082,y+.201,z+.046),(.106,.01,.052),mix(eye,0x1b2b38,.62),1,.005)
        m.box((x,y+.195,z+.048),(.043,.016,.016),INK,1,.003)
def panel(m,pos,size,col,metal=False,angle=0):
    m.box(pos,size,col,1 if metal else 0,.018,rot('Y',angle))
def helmet(m,p,a,kind='visor',z=1.655):
    m.ell((0,0,z),(.42,.38,.42),p,1 if kind!='diver' else 0)
    m.box((0,.139,z+.024),(.35,.13,.145),INK,1,.045)
    m.box((0,.221,z+.035),(.29,.022,.081),mix(a,0x152c3a,.5),1,.02)
    m.box((0,.234,z+.065),(.245,.015,.013),a,2,.005)
    for s in [-1,1]:
        m.ell((s*.213,-.015,z+.002),(.062,.15,.175),a,1)
        m.box((s*.14,.114,z-.13),(.083,.09,.09),mix(p,INK,.38),1,.02)
    if kind=='diver':
        m.ell((0,.15,z+.025),(.39,.20,.31),a,1)
        m.ell((0,.235,z+.026),(.32,.095,.24),0x244b69,1)
        m.box((0,.281,z+.10),(.18,.011,.024),0x9eeaff,2,.01)
    elif kind=='racer':
        m.lathe((0,-.015,z+.2),[(0,.09,.12,0,0),(.06,.055,.11,-.024,-.02),(.115,.012,.025,-.045,-.07)],a,1,8,False)
        for s in [-1,1]:m.rod((s*.14,-.13,z+.095),(s*.21,-.25,z+.075),.045,.009,a,1)
    elif kind=='guard':
        m.panel if False else None
        m.box((0,.2,z-.10),(.22,.065,.12),p,1,.028)
        for s in [-1,1]:m.rod((s*.135,-.06,z+.13),(s*.23,-.10,z+.27),.047,.014,a,1)
def make(spec):
    sid,name,theme,p,a=spec
    masc=sid in {'banana','starfish','frog','shark','volt','dog','bear','moth','pumpkin'}
    tech=sid in {'comet','reactor','reef','night','eclipse','orbital','infernal','recon','nocturne','marshal','silk','forge','skeleton'}
    block=sid=='quarry'; bulky=masc or sid in ('moss','orbital','forge','eclipse','infernal')
    shoulder=.335 if bulky else .29
    body=Mesh('Torso'); arms={}; legs={}
    secondary=mix(p,INK,.48); highlights=mix(p,LIGHT,.23)
    for s,side in [(-1,'left'),(1,'right')]:
        x=s*.14
        leg=Mesh(side+'Leg',(x,0,.83));legs[side]=leg
        arm=Mesh(side+'Arm',(s*shoulder,0,1.34));arms[side]=arm
        if block:
            leg.box((x,0,.62),(.24,.24,.44),secondary,bevel=.008)
            leg.box((x,.026,.21),(.245,.31,.32),p,bevel=.01)
        else:
            leg.lathe((x,0,0),[(.27,.09,.095,0,0),(.45,.105,.11,0,0),(.56,.12,.12,0,0),(.80,.128,.13,0,0),(.86,.115,.11,0,0)],secondary if not masc else p,0,12)
            leg.ell((x,.035,.43),(.21,.215,.21),a if tech else mix(p,a,.25),1 if tech else 0)
            leg.lathe((x,0,0),[(.085,.103,.112,0,.025),(.20,.108,.11,0,.008),(.37,.10,.102,0,0)],p,1 if tech else 0,12)
        leg.box((x,.055,.105),(.25,.37,.19),SOLE,0,.043)
        leg.box((x,.079,.028),(.255,.38,.055),mix(a,INK,.55),0,.016)
        if tech:
            leg.box((x,.10,.25),(.135,.065,.24),highlights,1,.025)
            leg.box((x,.141,.29),(.075,.012,.035),a,2,.006)
        elif not masc:
            leg.box((x+s*.105,-.005,.64),(.063,.18,.18),a,0,.018)
        # Arm uses the same socket positions for all skins. Straight rest pose, animated in game.
        xx=s*shoulder
        arm.ell((xx,0,1.31),(.22 if not bulky else .26,.235,.25),p if not tech else highlights,1 if tech else 0)
        arm.lathe((xx,0,0),[(.99,.073,.08,0,0),(1.10,.086,.092,0,0),(1.28,.107,.108,0,0),(1.37,.099,.098,0,0)],p,0,12)
        arm.ell((xx,0,.99),(.165,.16,.16),secondary,1 if tech else 0)
        arm.lathe((xx,0,0),[(.81,.079,.079,0,0),(.88,.092,.098,0,0),(1.0,.094,.097,0,0)],a if masc else p,1 if tech else 0,12)
        handcol=(a if masc else (0xb98566 if sid in ('liaison','advocate','professor','explorer','quarry','holo') else INK))
        arm.ell((xx,.008,.77),(.153,.17,.175),handcol,0,segs=10)
        for k in [-1,0,1]:
            arm.box((xx+k*.039,.073,.775),(.031,.03,.10),mix(handcol,LIGHT,.14),0,.008)
        arm.ell((xx-s*.072,.047,.805),(.074,.092,.095),handcol,0)
        if tech:
            arm.box((xx,.089,.895),(.11,.04,.12),highlights,1,.02)
            arm.box((xx,.113,.918),(.072,.014,.029),a,2,.007)
        if block:arm.box((xx,0,1.13),(.205,.22,.32),p,0,.01)
    # Base torso, with tapered waist and shoulder line.
    if block:
        body.box((0,0,1.13),(.54,.37,.59),p,0,.012)
        body.box((0,.197,1.27),(.39,.035,.20),a,0,.006)
    elif masc:
        body.ell((0,0,1.155),(.70,.56,.78),p,segs=18,rings=10)
        body.ell((0,.205,1.16),(.49,.18,.61),a,segs=16,rings=9)
    else:
        body.lathe((0,0,0),[(.80,.235,.148,0,0),(.89,.237,.155,0,0),(1.05,.24,.164,0,0),(1.25,.30 if bulky else .27,.192,0,0),(1.39,.275 if bulky else .25,.16,0,0),(1.46,.18,.12,0,0)],p,0,16)
        body.box((0,0,.867),(.52,.335,.09),INK,0,.02)
        body.box((0,.182,.864),(.15,.055,.079),a,1,.012)
    # Individual, distinct silhouettes and original accessories
    if sid=='quarry':
        body.box((0,0,1.66),(.34,.34,.38),0xd7ad85,0,.012)
        body.box((0,-.02,1.83),(.37,.36,.10),0x564331,0,.008)
        body.box((0,.172,1.70),(.24,.035,.085),INK,0,.006)
        body.box((0,.192,1.70),(.196,.015,.036),0x91e1d3,2,.004)
        body.box((0,-.21,1.16),(.42,.21,.43),secondary,0,.018)
        for s in [-1,1]:
            body.box((s*.16,.19,1.17),(.083,.043,.37),INK,0,.007)
            body.box((s*.16,.214,1.2),(.046,.012,.055),a,1,.005)
        body.box((0,.20,1.02),(.30,.07,.17),a,0,.01)
    elif sid=='moss':
        body.ell((0,0,1.65),(.44,.39,.41),p,segs=9,rings=5)
        body.box((0,.19,1.7),(.26,.042,.10),mix(p,INK,.65),0,.03)
        for s in [-1,1]:
            body.ell((s*.085,.221,1.71),(.073,.025,.042),0x9df19f,2,segs=10,rings=6)
            body.box((s*.24,.09,1.34),(.26,.23,.24),a,0,.05,rot('Y',s*.35))
            body.box((s*.22,-.11,1.15),(.20,.22,.27),highlights,0,.04,rot('Y',s*.18))
        for i in range(8):
            x=(i%4-1.5)*.12;z=1.06+(i//4)*.23
            body.ell((x,.169,z),(.16,.095,.13),mix(p,0x9ec56b,(i%3+1)*.23),segs=8,rings=5)
        body.rod((-.11,0,1.80),(-.17,.0,1.94),.05,.01,0x66523a)
    elif sid=='banana':
        # Bent fruit-suit shell with brown stem, actual human face framed by a dark inner opening.
        body.lathe((0,0,0),[(.53,.075,.1,-.04,0),(.70,.23,.22,-.05,0),(.98,.35,.28,-.02,0),(1.32,.34,.30,.01,0),(1.65,.29,.25,.06,0),(1.88,.18,.17,.1,-.02),(2.04,.065,.065,.15,-.05),(2.12,.037,.043,.20,-.07)],p,0,18)
        body.ell((.035,.236,1.62),(.36,.12,.38),0x524335,segs=16)
        face(body,(.035,.249,1.62),0xdbaa83,0x47382b,style='short')
        body.rod((.20,-.07,2.08),(.24,-.09,2.18),.047,.041,a)
        for s in [-1,1]:body.rod((s*.27,.065,.86),(s*.25,.075,1.40),.012,.017,0xc79931)
    elif sid=='pumpkin':
        body.ell((0,0,1.48),(.74,.60,.68),p,segs=20,rings=11)
        for i in range(10):
            ang=2*pi*i/10
            body.ell((.18*cos(ang),.17*sin(ang),1.45),(.40,.34,.62),mix(p,0xffb555,i%3*.11),segs=12,rings=8)
        body.ell((0,.27,1.53),(.35,.14,.29),INK)
        for s in [-1,1]:body.ell((s*.077,.35,1.56),(.058,.018,.047),0xf7c04a,2)
        body.ell((0,.345,1.46),(.14,.024,.04),0xf7c04a,2)
        body.rod((0,0,1.78),(.09,-.02,1.98),.085,.043,a)
        for s in [-1,1]:body.ell((s*.13,-.01,1.79),(.23,.09,.04),a,0,rot=rot('Y',s*.4))
    elif sid in ('liaison','advocate','professor','explorer','holo'):
        skin={'liaison':0xcca280,'advocate':0xd1af8c,'professor':0xc69572,'explorer':0xb57d60,'holo':0xd6ae9e}[sid]
        hair={'liaison':0x423b39,'advocate':0x342833,'professor':0xa59184,'explorer':0x613b37,'holo':0x997cce}[sid]
        face(body,(0,0,1.65),skin,hair,style={'liaison':'short','advocate':'swept','professor':'bald','explorer':'braid','holo':'braid'}[sid],glasses=sid in ('liaison','professor'),beard=sid=='professor')
        body.rod((0,0,1.39),(0,0,1.50),.09,.09,skin)
        if sid in ('liaison','advocate','professor'):
            body.box((0,.18,1.25),(.24,.043,.37),LIGHT,0,.019)
            for s in [-1,1]:
                panel(body,(s*.125,.198,1.26),(.13,.047,.31),highlights,angle=-s*.30)
                body.box((s*.19,.166,1.04),(.13,.035,.08),secondary,0,.008)
            body.box((0,.217,1.23),(.069,.03,.235),a,0,.009)
            body.box((0,.218,1.39),(.08,.035,.065),a,0,.013)
            for k in range(3):body.ell((0,.204,.97+k*.067),(.022,.015,.022),INK)
            if sid=='professor':
                body.box((0,-.135,1.12),(.42,.20,.61),0xe4ded3,0,.02)
                for s in [-1,1]:panel(body,(s*.205,.13,1.12),(.125,.06,.50),0xe4ded3,angle=s*.06)
                body.box((.18,.173,1.25),(.12,.03,.10),0xe7e4d9,0,.007)
                body.rod((.18,.192,1.25),(.18,.192,1.35),.012,.012,a,1)
        elif sid=='explorer':
            body.box((0,-.19,1.16),(.38,.23,.45),secondary,0,.047)
            body.box((0,-.31,1.05),(.33,.06,.17),a,0,.028)
            for s in [-1,1]:
                panel(body,(s*.17,.164,1.23),(.075,.06,.35),a,angle=s*.13)
                body.box((s*.19,.167,1.04),(.15,.105,.15),secondary,0,.022)
            body.box((0,.184,.93),(.48,.06,.075),a,0,.012)
        else:
            for s in [-1,1]:
                body.rod((s*.17,-.045,1.79),(s*.235,-.07,1.38),.073,.04,p)
                body.ell((s*.18,0,1.73),(.125,.17,.175),a,1)
                body.box((s*.19,.13,1.24),(.125,.06,.20),a,2,.03,rot('Y',s*.18))
            body.box((0,.191,1.18),(.18,.025,.16),0xa6ecef,2,.027)
            body.box((0,-.15,1.11),(.32,.17,.44),secondary,1,.05)
    elif sid in ('frog','dog','volt','bear','moth','starfish','shark'):
        if sid=='shark':
            body.ell((0,.02,1.67),(.61,.70,.53),p,segs=18,rings=10)
            body.ell((0,.225,1.58),(.49,.43,.28),a,segs=16)
            body.ell((0,.405,1.58),(.39,.035,.095),INK)
            for k in range(6):
                x=(k-2.5)*.056
                body.rod((x,.425,1.62),(x,.428,1.575),.024,.003,LIGHT,0,6)
            for s in [-1,1]:
                body.ell((s*.20,.225,1.78),(.11,.09,.105),LIGHT)
                body.ell((s*.20,.270,1.78),(.062,.023,.063),INK)
                for i in range(3):body.box((s*.292,.044-i*.03,1.64-i*.028),(.018,.06,.045),secondary,0,.006,rot('X',.4))
            body.poly([(-.025,-.21,1.79),(.025,-.21,1.79),(0,-.37,2.03),(0,-.43,1.66)],[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],p,0)
            body.poly([(-.04,-.25,1.02),(.04,-.25,1.02),(0,-.61,1.03),(0,-.48,1.35),(0,-.48,.84)],[(0,1,3),(0,3,2),(1,2,3),(0,4,1),(0,2,4),(1,4,2)],p)
        elif sid=='starfish':
            body.ell((0,.005,1.65),(.48,.41,.46),p,segs=14)
            for i in range(5):
                angle=2*pi*i/5; xx=.19*cos(angle);zz=1.65+.19*sin(angle)
                body.rod((xx,0,zz),(1.85*xx,0,1.65+1.85*(zz-1.65)),.128,.012,p,0,10)
            body.ell((0,.17,1.65),(.32,.12,.28),a)
            for s in [-1,1]:body.ell((s*.085,.233,1.69),(.072,.03,.092),INK)
            body.ell((0,.236,1.59),(.12,.024,.045),INK)
            for i in range(5):body.ell(((i-2)*.079,.29,1.24),(.028,.015,.028),highlights)
        elif sid=='moth':
            body.ell((0,0,1.65),(.42,.40,.46),p)
            for s in [-1,1]:
                body.ell((s*.106,.174,1.68),(.17,.075,.18),INK)
                body.ell((s*.106,.219,1.70),(.085,.022,.102),a,2)
                body.rod((s*.09,0,1.82),(s*.24,-.02,2.02),.026,.012,secondary)
                body.ell((s*.24,-.02,2.02),(.066,.065,.075),a,2)
                body.poly([(s*.04,-.20,1.37),(s*.44,-.32,1.53),(s*.47,-.29,1.13),(s*.29,-.21,.87),(s*.05,-.22,1.02)],[(0,1,2,3,4)],a)
                body.rod((s*.04,-.207,1.37),(s*.44,-.33,1.53),.025,.018,secondary)
        else:
            body.ell((0,0,1.67),(.58,.48,.50),p,segs=18,rings=10)
            if sid=='frog':
                for s in [-1,1]:body.ell((s*.205,.035,1.88),(.23,.23,.23),p)
            elif sid=='bear':
                for s in [-1,1]:
                    body.ell((s*.22,-.01,1.87),(.21,.135,.21),secondary,1)
                    body.ell((s*.22,.068,1.87),(.131,.035,.13),a,0)
                body.box((0,-.04,1.55),(.36,.34,.19),secondary,1,.04)
                for s in [-1,1]:body.box((s*.21,.13,1.59),(.035,.025,.17),INK,1,.01)
                body.box((0,.26,1.12),(.26,.06,.27),INK,1,.03)
                for i in range(3):body.box((0,.295,1.06+i*.08),(.16,.012,.029),a,2,.006)
            else:
                for s in [-1,1]:
                    h=.23 if sid=='dog' else .33
                    body.lathe((s*.205,0,1.82),[(0,.115,.085,0,0),(h*.48,.075,.054,s*.023,-.02),(h,.014,.015,s*.045,-.025)],p,0,10)
                    body.lathe((s*.205,.07,1.85),[(0,.07,.018,0,0),(h*.60,.012,.008,s*.035,-.01)],a,0,8)
            for s in [-1,1]:
                x=s*.122;z=1.88 if sid=='frog' else 1.71
                body.ell((x,.20,z),(.138,.083,.145),LIGHT)
                body.ell((x,.253,z),(.065,.025,.085),INK if sid!='volt' else 0x21495c)
                body.ell((x+.012,.267,z+.02),(.023,.010,.024),LIGHT)
                if sid=='volt':body.ell((s*.21,.222,1.60),(.073,.025,.05),0xffaf72,2)
            body.ell((0,.218,1.56),(.34,.18,.21),a)
            if sid=='frog':
                body.ell((0,.31,1.53),(.2,.025,.038),secondary)
                for s in [-1,1]:body.ell((s*.075,.32,1.60),(.029,.018,.022),INK)
            else:
                body.ell((0,.322,1.61),(.104,.055,.074),INK)
                body.ell((0,.317,1.53),(.13,.024,.035),secondary)
            if sid=='dog':
                pts=[(0,-.24,1.02),(.12,-.38,1.11),(.21,-.41,1.26),(.16,-.33,1.38),(.04,-.29,1.35)]
                for i in range(len(pts)-1):body.rod(pts[i],pts[i+1],.08-.012*i,.069-.012*i,p if i<2 else a)
            if sid=='volt':
                pts=[(0,-.22,1.02),(.16,-.3,1.10),(.05,-.35,1.29),(.22,-.39,1.46)]
                for i in range(3):body.rod(pts[i],pts[i+1],.055,.04,a,1)
    elif sid in ('astral','recon','nocturne'):
        # hood surrounds a distinctive opaque lens; no named character silhouette
        body.ell((0,-.04,1.66),(.50,.46,.48),p,segs=16)
        body.ell((0,.147,1.66),(.33,.14,.35),INK,segs=14)
        if sid=='astral':
            body.ell((0,.237,1.69),(.10,.024,.115),a,2)
            for s in [-1,1]:body.box((s*.12,.197,1.66),(.043,.027,.16),a,1,.01,rot('Y',s*.17))
            for s in [-1,1]:
                body.box((s*.20,.14,1.28),(.15,.08,.34),a,0,.028,rot('Y',-s*.19))
                body.poly([(s*.20,-.16,1.36),(s*.35,-.22,.68),(s*.07,-.27,.59),(0,-.20,1.3)],[(0,1,2,3)],p)
        elif sid=='recon':
            for s in [-1,1]:
                body.ell((s*.086,.218,1.70),(.14,.077,.12),secondary,1)
                body.ell((s*.086,.259,1.70),(.091,.022,.081),a,2)
                body.box((s*.17,.19,1.1),(.14,.09,.19),secondary,0,.018)
            body.box((0,-.20,1.17),(.36,.23,.43),secondary,0,.036)
        else:
            body.box((0,.22,1.70),(.26,.045,.11),a,1,.02)
            for s in [-1,1]:body.rod((s*.18,-.13,1.73),(s*.31,-.21,1.88),.048,.012,a,1)
            body.box((0,.20,1.22),(.26,.055,.28),secondary,1,.05)
            body.box((0,.23,1.22),(.08,.025,.13),a,2,.02)
    else:
        kind='racer' if sid in ('comet','night') else 'diver' if sid in ('reactor','reef') else 'guard' if sid in ('infernal','eclipse','marshal') else 'visor'
        helmet(body,p,a,kind)
        if sid=='reef':
            for s in [-1,1]:
                body.rod((s*.155,-.22,.91),(s*.155,-.24,1.44),.09,.09,a,1)
                body.rod((s*.14,-.23,1.45),(s*.14,.0,1.64),.026,.022,secondary)
        elif sid=='reactor':
            for s in [-1,1]:
                body.box((s*.17,.14,1.14),(.13,.09,.34),a,0,.02)
                body.rod((s*.11,.16,1.38),(s*.17,.18,1.57),.026,.02,INK)
            for i in range(3):body.box((0,.204,1.15+i*.07),(.10,.014,.035),secondary,1,.006)
        elif sid in ('comet','night'):
            body.box((0,.17,1.24),(.36,.07,.27),highlights,1,.045)
            for s in [-1,1]:
                panel(body,(s*.14,.209,1.22),(.075,.016,.22),a,True,s*.33)
                body.rod((s*.16,-.20,1.07),(s*.16,-.26,1.39),.045,.09,secondary,1)
            body.box((0,-.27,1.19),(.31,.14,.32),p,1,.035)
        else:
            chest_col=secondary if sid!='forge' else 0xc2b6a4
            body.box((0,.145,1.24),(.44,.16,.33),chest_col,1,.055)
            body.box((0,.234,1.23),(.23,.026,.15),p,1,.035)
            if sid=='skeleton':
                for s in [-1,1]:
                    for i in range(3):body.rod((s*.045,.245,1.31-i*.078),(s*.18,.22,1.33-i*.078),.024,.02,a,0)
                body.box((0,.235,1.65),(.21,.03,.13),a,0,.02)
                for s in [-1,1]:body.ell((s*.06,.255,1.68),(.05,.023,.042),INK)
            elif sid=='silk':
                # asymmetric copper harness and mechanical climbing appendages, not a web-print suit
                body.box((-.067,.264,1.24),(.13,.019,.12),a,2,.025)
                for s in [-1,1]:
                    for i in range(2):
                        q=(s*.15,-.19,1.19-i*.18);r=(s*.34,-.31,1.33-i*.12);tip=(s*.43,-.29,1.19-i*.12)
                        body.rod(q,r,.028,.023,secondary,1);body.rod(r,tip,.023,.008,a,1)
            elif sid=='forge':
                body.box((0,.265,1.23),(.16,.025,.09),a,2,.02)
                for s in [-1,1]:
                    body.box((s*.28,.02,1.31),(.22,.24,.24),a,1,.04)
                    body.rod((s*.10,-.22,1.06),(s*.11,-.22,1.43),.06,.06,INK,1)
                    body.rod((s*.10,-.26,1.05),(s*.11,-.26,1.20),.025,.024,a,2)
            else:
                for s in [-1,1]:
                    body.box((s*.19,.17,1.28),(.11,.12,.25),a,1,.03,rot('Y',s*.20))
                    body.box((s*.16,.15,1.02),(.14,.13,.15),p,1,.025)
                body.box((0,.253,1.23),(.095,.02,.09),a,2,.02)
                body.box((0,-.20,1.18),(.37,.24,.44),p,1,.05)
                if sid=='marshal':
                    body.box((0,.035,1.875),(.53,.38,.055),a,0,.022)
                    body.box((0,0,1.91),(.34,.30,.125),p,0,.035)
                elif sid=='infernal':
                    for s in [-1,1]:body.rod((s*.24,-.12,1.36),(s*.34,-.14,1.48),.064,.015,a,1)
    # A generic role-neutral hex tag on the hip (not a brand or copied insignia).
    if not masc:
        body.box((-.20,.167,.92),(.072,.039,.088),a,1,.01)
    meshes=[body,*arms.values(),*legs.values()]
    # Fit all characters to the same floor and visible height; game collision remains independent.
    minz=min(v[2] for m in meshes for v in m.v)
    maxz=max(v[2] for m in meshes for v in m.v)
    scale=1.88/(maxz-minz)
    for m in meshes:
        m.v=[(x*scale,y*scale,(z-minz)*scale) for x,y,z in m.v]
        m.pivot=Vector((m.pivot.x*scale,m.pivot.y*scale,(m.pivot.z-minz)*scale))
    return meshes,scale,minz
def materials():
    mats=[]
    for name,metal,rough,em in [('Matte',.03,.78,0),('Alloy',.7,.33,0),('Signal',.25,.4,.32)]:
        m=bpy.data.materials.new(name);m.use_nodes=True
        nd=m.node_tree.nodes;bs=nd.get('Principled BSDF');bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
        c=nd.new('ShaderNodeVertexColor');c.layer_name='Color'
        m.node_tree.links.new(c.outputs['Color'],bs.inputs['Base Color'])
        if em:
            m.node_tree.links.new(c.outputs['Color'],bs.inputs['Emission Color']);bs.inputs['Emission Strength'].default_value=em
        mats.append(m)
    return mats
manifest=[]
for spec in CAT:
    sid,name,*_=spec;bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    for me in list(bpy.data.meshes):
        if me.users==0:bpy.data.meshes.remove(me)
    for mat in list(bpy.data.materials):
        if mat.users==0:bpy.data.materials.remove(mat)
    mats=materials();meshes,scale,minimum=make(spec)
    root=bpy.data.objects.new('SkinRoot',None);bpy.context.collection.objects.link(root)
    pivots={}
    for me in meshes:pivots[me.name]=me.construct(root,mats)
    # Grip and head sockets; named pivots match in-game movement and corpse rig.
    for side in ['left','right']:
        grip=bpy.data.objects.new(side.capitalize()+'Grip',None);bpy.context.collection.objects.link(grip)
        grip.parent=pivots[side+'Arm'];grip.location=Vector((0,.068*scale,(-.57)*scale))
    head=bpy.data.objects.new('HeadSocket',None);bpy.context.collection.objects.link(head);head.parent=root;head.location=Vector((0,0,(1.70-minimum)*scale))
    root['original_design']=sid;root['generator']='Blender 4.3 procedural costume generator';root['height_m']=1.88
    bpy.context.view_layer.update()
    gltf_args=dict(filepath=str(DEST/(sid+'.glb')),export_format='GLB',export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_materials='EXPORT')
    props=bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    if 'export_vertex_color' in props:gltf_args['export_vertex_color']='ACTIVE'
    if 'export_colors' in props:gltf_args['export_colors']=True
    if 'export_texcoords' in props:gltf_args['export_texcoords']=False
    bpy.ops.export_scene.gltf(**gltf_args)
    tris=sum(sum(len(f)-2 for f in m.fc) for m in meshes)
    model_path=DEST/(sid+'.glb')
    manifest.append(dict(id=sid,name=name,file=sid+'.glb',triangles=tris,bytes=model_path.stat().st_size,height=1.88,rig='rigid limb pivots'))
    # Raw geometry for true-mesh preview rasterizer (not part of the game package).
    (PREV/(sid+'.json')).write_text(json.dumps([dict(v=m.v,f=m.fc,c=m.color,mat=m.mat) for m in meshes],separators=(',',':')))
    print('SKIN_OK',sid,tris,model_path.stat().st_size,flush=True)
(DEST/'manifest.json').write_text(json.dumps(manifest,indent=2))
print('DONE',len(manifest),flush=True)
