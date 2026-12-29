#!/usr/bin/env python3
"""Convert user-supplied GoldSrc studio models into textured, animated glTF 2.0.
Dependencies: Python 3.10+, numpy, Pillow. No external asset downloads.
Run from project root: python scripts/import_mdl.py /path/to/models.zip /path/to/audio.zip
"""
import io, json, math, struct, sys, zipfile
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "public/assets"
BASIS = np.array([[0., -1., 0.], [0., 0., 1.], [-1., 0., 0.]])
UNIT = .0245

def quat(e):
    x, y, z = np.asarray(e) / 2
    a,b,c = np.sin([x,y,z]); d,f,g = np.cos([x,y,z])
    return np.array([a*f*g-d*b*c, d*b*g+a*f*c, d*f*c-a*b*g, d*f*g+a*b*c])

def mul(a,b):
    x,y,z,w = a; u,v,p,q=b
    return np.array([w*u+x*q+y*p-z*v,w*v-x*p+y*q+z*u,w*p+x*v-y*u+z*q,w*q-x*u-y*v-z*p])

def mat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                     [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                     [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
# Rotation mapping GoldSrc's Z-up and +X forward to glTF Y-up and -Z forward.
BQUAT=np.array([-.5,.5,.5,.5])
assert np.allclose(mat(BQUAT), BASIS)

class Studio:
    def __init__(self, raw):
        self.d=raw
        if raw[:4]!=b"IDST" or self.i(4)!=10: raise ValueError("Requires studio version 10")
        self.bones=[]
        for j in range(self.i(140)):
            o=self.i(144)+112*j
            self.bones.append((self.s(o,32),self.i(o+32),np.array(self.f(o+64,6)),np.array(self.f(o+88,6))))
        self.seqs={self.s(o,32):o for o in (self.i(168)+j*176 for j in range(self.i(164)))}
        self.tex=[]
        for j in range(self.i(180)):
            o=self.i(184)+80*j; name=self.s(o,64); flags,w,h,off=self.ints(o+64,4)
            if not 0<w<=4096 or not 0<h<=4096: raise ValueError("bad texture")
            pal=np.frombuffer(raw[off+w*h:off+w*h+768],dtype=np.uint8).reshape(256,3)
            ind=np.frombuffer(raw[off:off+w*h],dtype=np.uint8).reshape(h,w)
            rgba=np.dstack((pal[ind], np.where((ind==255)&bool(flags&64),0,255).astype(np.uint8)))
            self.tex.append((name,flags,w,h,rgba))
    def i(self,o):return struct.unpack_from("<i",self.d,o)[0]
    def ints(self,o,n):return struct.unpack_from("<"+"i"*n,self.d,o)
    def f(self,o,n=1):return struct.unpack_from("<"+"f"*n,self.d,o)
    def s(self,o,n):return self.d[o:o+n].split(b"\0")[0].decode("ascii","replace")
    def keys(self,seq,frames=None,blend=None):
        o=self.seqs[seq]; fps=self.f(o+32)[0]; count=self.i(o+56); nbl=self.i(o+120)
        if self.i(o+156)!=0: raise ValueError("External sequence group not supported")
        blend=nbl//2 if blend is None else blend
        frames=list(range(count)) if frames is None else list(frames)
        vals=np.empty((len(frames),len(self.bones),6))
        base=self.i(o+124)+blend*len(self.bones)*12
        for j,(_,_,value,scale) in enumerate(self.bones):
            a=base+j*12; offsets=struct.unpack_from("<6H",self.d,a)
            vals[:,j,:]=value
            for k,offset in enumerate(offsets):
                if not offset: continue
                p=a+offset; v=[]; last=0
                while len(v)<count:
                    valid,total=self.d[p:p+2]
                    if not total or valid>total: raise ValueError("bad animation data")
                    samples=struct.unpack_from("<"+"h"*valid,self.d,p+2)
                    if valid: last=samples[-1]
                    v.extend(samples); v.extend([last]*(total-valid)); p+=2*(valid+1)
                vals[:,j,k]+=np.asarray(v)[frames]*scale[k]
        return np.array(frames,dtype=float)/fps, vals

    def globals(self,values):
        out=[]
        for j,(_,parent,_,_) in enumerate(self.bones):
            m=np.eye(4); m[:3,:3]=mat(quat(values[j,3:])); m[:3,3]=values[j,:3]
            out.append(out[parent]@m if parent>=0 else m)
        return np.array(out)
    def meshes(self,global_m):
        skinref=self.i(192)
        skins=struct.unpack_from("<"+"h"*skinref,self.d,self.i(200))
        for bp in range(self.i(204)):
            b=self.i(208)+76*bp
            count,base,modelindex=self.ints(b+64,3)
            # The primary body group is the visible player/weapon. Skip optional backpacks.
            if self.s(b,64).lower()=="backpack": continue
            if count<1: continue
            o=modelindex
            nm,mi,nv,vbi,vi,nn,nbi,ni=self.ints(o+72,8)
            vs=np.array(self.f(vi,nv*3)).reshape(nv,3)
            ns=np.array(self.f(ni,nn*3)).reshape(nn,3)
            vb=np.frombuffer(self.d[vbi:vbi+nv],dtype=np.uint8)
            nb=np.frombuffer(self.d[nbi:nbi+nn],dtype=np.uint8)
            vs=np.einsum("nij,nj->ni",global_m[vb,:3,:3],vs)+global_m[vb,:3,3]
            ns=np.einsum("nij,nj->ni",global_m[nb,:3,:3],ns)
            for j in range(nm):
                _,offset,skin,_,_=self.ints(mi+j*20,5)
                tex=skins[skin]; _,_,w,h,_=self.tex[tex]
                triangles=[]; vertices=[]; normals=[]; uvs=[]; joints=[]; seen={}
                while True:
                    num=struct.unpack_from("<h",self.d,offset)[0];offset+=2
                    if num==0:break
                    ids=[]
                    for k in range(abs(num)):
                        v,n,s,t=struct.unpack_from("<hhhh",self.d,offset);offset+=8
                        key=(v,n,s,t)
                        if key not in seen:
                            seen[key]=len(vertices);vertices.append(vs[v]);normals.append(ns[n]);uvs.append((s/w,t/h));joints.append(vb[v])
                        ids.append(seen[key])
                    for k in range(2,len(ids)):
                        tri=(ids[0],ids[k-1],ids[k]) if num<0 else (ids[k-2],ids[k-1],ids[k]) if k%2==0 else (ids[k-1],ids[k-2],ids[k])
                        if len(set(tri))==3:triangles.append(tri)
                if not triangles:continue
                p=np.array(vertices);n=np.array(normals);tri=np.array(triangles)
                cross=np.cross(p[tri[:,1]]-p[tri[:,0]],p[tri[:,2]]-p[tri[:,0]])
                if np.sum(cross*n[tri].mean(axis=1))<0:tri=tri[:,[0,2,1]]
                yield tex,p,n,np.array(uvs),np.array(joints),tri

class GLB:
    def __init__(self):
        self.bin=bytearray()
        self.j={"asset":{"version":"2.0","generator":"False Signal supplied studio-model importer"},"scene":0,"scenes":[{"nodes":[]}],"nodes":[],"meshes":[],"materials":[],"textures":[],"images":[],"bufferViews":[],"accessors":[],"buffers":[{}]}
    def buf(self,data):
        while len(self.bin)%4:self.bin.append(0)
        i=len(self.j["bufferViews"]);self.j["bufferViews"].append({"buffer":0,"byteOffset":len(self.bin),"byteLength":len(data)})
        self.bin.extend(data);return i
    def acc(self,arr,kind,component=5126,bounds=False):
        a=np.asarray(arr,dtype={5126:"<f4",5123:"<u2",5125:"<u4"}[component])
        v=self.buf(a.tobytes()); ac={"bufferView":v,"componentType":component,"count":len(a),"type":kind}
        if bounds:ac.update(min=a.min(axis=0).reshape(-1).tolist(),max=a.max(axis=0).reshape(-1).tolist())
        i=len(self.j["accessors"]);self.j["accessors"].append(ac);return i
    def node(self,**extra):
        i=len(self.j["nodes"]);self.j["nodes"].append(extra);return i
    def material(self,t,mode,gold=False):
        name,flags,w,h,rgba=t
        img=Image.fromarray(rgba); b=io.BytesIO();img.save(b,format="PNG",optimize=True)
        i=len(self.j["materials"])
        self.j["images"].append({"bufferView":self.buf(b.getvalue()),"mimeType":"image/png","name":name})
        self.j["textures"].append({"source":i})
        metal=mode!="character" and not any(k in name.lower() for k in ["glove","skin","finger","c4","wire","button"])
        # Gold tone is an original cosmetic variation; original decoded texture is retained.
        color=[1,.68,.23,1] if gold and metal else [1,1,1,1]
        m={"name":name,"pbrMetallicRoughness":{"baseColorTexture":{"index":i},"baseColorFactor":color,"roughnessFactor":.64 if metal else .88,"metallicFactor":.32 if metal else .02},"doubleSided":True}
        if flags&64:m.update(alphaMode="MASK",alphaCutoff=.5)
        self.j["materials"].append(m);return i
    def write(self,path):
        if not self.j.get("animations"):self.j.pop("animations",None)
        self.j["buffers"][0]["byteLength"]=len(self.bin)
        data=json.dumps(self.j,separators=(",",":"),allow_nan=False).encode()
        data+=b" "*(-len(data)%4); blob=bytes(self.bin)+b"\0"*(-len(self.bin)%4)
        path.write_bytes(struct.pack("<III",0x46546c67,2,12+8+len(data)+8+len(blob))+struct.pack("<II",len(data),0x4e4f534a)+data+struct.pack("<II",len(blob),0x004e4942)+blob)

def convert(raw,path,mode,clips,gold=False):
    model=Studio(raw); initial=next(iter(clips.values())) if clips else next(iter(model.seqs))
    if isinstance(initial,tuple):initial=initial[0]
    _,base=model.keys(initial,[0])
    bind=model.globals(base[0])
    meshes=list(model.meshes(bind))
    if not meshes:raise ValueError("no visible geometry")
    pts=np.concatenate([m[1] for m in meshes]); lo,hi=pts.min(0),pts.max(0)
    basis=BASIS; unit=UNIT; offset=np.zeros(3)
    if mode=="character":
        # Root feet at floor, same physics scale for all characters.
        unit=1.83/(hi[2]-lo[2]);offset=np.array([0,-lo[2]*unit,0])
    elif mode=="view":
        # View model vertices are already authored in camera space.
        unit=UNIT
    elif mode=="world":
        center=(lo+hi)/2;offset=-(basis@center)*unit
    elif mode=="held":
        bx=next(i for i,b in enumerate(model.bones) if b[0].lower()=="bip01 r hand")
        basis=bind[bx,:3,:3].T;offset=-(basis@bind[bx,:3,3])*unit
    print(path.name,mode, "raw",np.round(lo,1),np.round(hi,1),"scale",round(unit,4))
    g=GLB();matids=[g.material(t,mode,gold) for t in model.tex]
    skinned=mode in ("view","character")
    rootnodes=[]; trans=[]; joint_nodes=[]
    def local(values):
        tr=values[:,:3]*unit; qr=np.array([quat(v[3:]) for v in values])
        for j,(_,parent,_,_) in enumerate(model.bones):
            if parent<0: tr[j]=basis@tr[j]+offset;qr[j]=mul(BQUAT,qr[j])
        return tr,qr
    if skinned:
        tr,rot=local(base[0])
        bind_g=[]
        for j,(name,parent,_,_) in enumerate(model.bones):
            # Stable Three.js animation target IDs.
            aliases={"Bip01 R Hand":"RightHand","Bip01 L Hand":"LeftHand","Bip01 Head":"HeadSocket"}
            for raw,side in [("L","Left"),("R","Right")]:
                for limb in ("UpperArm","Forearm","Thigh","Calf","Foot"):
                    aliases[f"Bip01 {raw} {limb}"]=side+limb
            name=aliases.get(name,"Bone_"+str(j))
            joint_nodes.append(g.node(name=name,translation=tr[j].tolist(),rotation=rot[j].tolist()))
            m=np.eye(4);m[:3,:3]=mat(rot[j]);m[:3,3]=tr[j]
            bind_g.append(bind_g[parent]@m if parent>=0 else m)
            if parent>=0:g.j["nodes"][joint_nodes[parent]].setdefault("children",[]).append(joint_nodes[j])
            else:rootnodes.append(joint_nodes[j])
        ibm=np.array([np.linalg.inv(m).T.reshape(16) for m in bind_g])
        g.j["skins"]=[{"joints":joint_nodes,"inverseBindMatrices":g.acc(ibm,"MAT4")}]
    prim=[]
    for tex,p,n,uv,joints,tri in meshes:
        p=p@basis.T*unit+offset; n=n@basis.T
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
        at={"POSITION":g.acc(p,"VEC3",bounds=True),"NORMAL":g.acc(n,"VEC3"),"TEXCOORD_0":g.acc(uv,"VEC2")}
        if skinned:
            js=np.zeros((len(p),4),dtype=np.uint16);js[:,0]=joints
            ws=np.zeros((len(p),4));ws[:,0]=1
            at.update(JOINTS_0=g.acc(js,"VEC4",5123),WEIGHTS_0=g.acc(ws,"VEC4"))
        prim.append({"attributes":at,"indices":g.acc(tri.reshape(-1),"SCALAR",5123 if len(p)<65536 else 5125),"material":matids[tex],"mode":4})
    g.j["meshes"].append({"primitives":prim})
    node=g.node(name="Mesh",mesh=0,**({"skin":0} if skinned else {}));rootnodes.append(node)
    g.j["scenes"][0]["nodes"]=rootnodes
    if skinned:
        animations=[]
        upper=set()
        for j,(name,parent,_,_) in enumerate(model.bones):
            if name=="Bip01 Spine" or parent in upper:upper.add(j)
        for name,spec in clips.items():
            seq,aim=spec if isinstance(spec,tuple) else (spec,None)
            count=model.i(model.seqs[seq]+56)
            frames=sorted(set(range(0,count,2 if mode=="character" else 1))|{count-1})
            times,vals=model.keys(seq,frames)
            if len(times)==1:times=np.array([0.,1/30]); vals=np.concatenate([vals,vals])
            if aim:
                _,aim_v=model.keys(aim,[0])
                vals[:,list(upper),:]=aim_v[0,list(upper),:]
            t=g.acc(times,"SCALAR",bounds=True)
            loc=np.array([local(v)[0] for v in vals]);rot=np.array([local(v)[1] for v in vals])
            sam=[];channels=[]
            for j in range(len(model.bones)):
                for ar,key in [(loc,"translation"),(rot,"rotation")]:
                    arr=ar[:,j,:].copy()
                    if key=="rotation":
                        for f in range(1,len(arr)):
                            if np.dot(arr[f-1],arr[f])<0:arr[f]*=-1
                    # Keep constant tracks too, so switching clips always restores neutral pose.
                    aid=g.acc(arr,"VEC3" if key=="translation" else "VEC4")
                    channels.append({"sampler":len(sam),"target":{"node":joint_nodes[j],"path":key}})
                    sam.append({"input":t,"output":aid,"interpolation":"LINEAR"})
            animations.append({"name":name,"samplers":sam,"channels":channels})
        g.j["animations"]=animations
    g.write(path)

WEAPONS={"pistol":"glock18","silenced_pistol":"usp","golden_deagle":"deagle","shotgun":"m3","smg":"mp5","sniper":"awp","tactical_knife":"knife","c4_bomb":"c4"}
ANIMS={
 "glock18":{"idle":"idle1","fire":"shoot","reload":"reload","draw":"draw"},
 "usp":{"idle":"idle","fire":"shoot1","reload":"reload","draw":"draw"},
 "deagle":{"idle":"idle1","fire":"shoot1","reload":"reload","draw":"draw"},
 "m3":{"idle":"idle","fire":"shoot1","reload":"insert","draw":"draw"},
 "mp5":{"idle":"idle1","fire":"shoot1","reload":"reload","draw":"draw"},
 "awp":{"idle":"idle1","fire":"shoot1","reload":"reload","draw":"draw"},
 "knife":{"idle":"idle","fire":"stab","draw":"draw"},
 "c4":{"idle":"idle1","fire":"pressbutton","draw":"draw"},
}
# The original aliases and shop upgrades remain valid.
WEAPONS.update({name:name for name in (
 "usp","p228","deagle","fiveseven","elite","xm1014","mac10","tmp","ump45","p90",
 "galil","famas","ak47","m4a1","aug","sg552","scout","g3sg1","sg550","m249")})
CHAR={"idle":"idle1"}
for pose,seq in {"idle":"idle1","walk":"walk","run":"run","crouch":"crouch_idle","crouchwalk":"crouchrun"}.items():
    for kind,aim in {"pistol":"onehanded","rifle":"carbine","knife":"knife","device":"c4"}.items():
        CHAR[pose+"_"+kind]=(seq,("crouch_aim_" if pose.startswith("crouch") else "ref_aim_")+aim)
AUDIO={
 "pistol":["glock18-1","glock18-2","clipout1","clipin1"],
 "silenced_pistol":["usp1","usp2","usp_clipout","usp_clipin","usp_sliderelease"],
 "golden_deagle":["deagle-1","deagle-2","de_clipout","de_clipin","de_deploy"],
 "shotgun":["m3-1","m3_insertshell","m3_pump"],
 "smg":["mp5-1","mp5-2","mp5_clipout","mp5_clipin","mp5_slideback"],
 "sniper":["awp1","awp_clipout","awp_clipin","boltdown"],
 "tactical_knife":["knife_slash1","knife_slash2","knife_stab","knife_hit1","knife_deploy1"],
 "effects":["generic_reload","dryfire_pistol","dryfire_rifle","sg_explode","ric_metal-1","ric_conc-1"]
}
def weapon_clips(game, model, studio):
    if game=="usp" or game=="m4a1":
        return {"idle":"idle_unsil","fire":"shoot1_unsil","reload":"reload_unsil","draw":"draw_unsil"}
    if game=="elite":
        return {"idle":"idle","fire":"shoot_left1","fire_alt":"shoot_right1","reload":"reload","draw":"draw"}
    if model in ANIMS:return ANIMS[model]
    idle=next(x for x in ("idle","idle1") if x in studio.seqs)
    fire=next(x for x in ("shoot1","shoot","shoot_left1") if x in studio.seqs)
    return {"idle":idle,"fire":fire,"reload":"insert" if model=="xm1014" else "reload","draw":"draw"}

def main():
    models=zipfile.ZipFile(sys.argv[1]); audio=zipfile.ZipFile(sys.argv[2])
    directory=OUT/"classic"; directory.mkdir(exist_ok=True,parents=True)
    manifest={"characters":{},"weapons":{},"sounds":AUDIO}
    # The source archive contains the complete WAV pack. Keep the original bytes.
    for n in audio.namelist():
        if n.startswith("audio/cs16/") and n.lower().endswith(".wav"):
            k=Path(n).stem
            AUDIO.setdefault("supplied",[]).append(k)
    only_new="--new-only" in sys.argv
    if only_new and (directory/"manifest.json").exists():
        manifest=json.loads((directory/"manifest.json").read_text())
        manifest["sounds"]=AUDIO
    for game,model in ({} if only_new else {"operative":"sas","detective":"gign"}).items():
        src=f"models/player/{model}/{model}.mdl";mdl=Studio(models.read(src))
        # Some models use different labels for utility poses. Reuse a valid aim sequence if needed.
        clips={k:(v[0],v[1] if v[1] in mdl.seqs else ("crouch_aim_onehanded" if k.startswith("crouch") else "ref_aim_onehanded")) if isinstance(v,tuple) else v for k,v in CHAR.items()}
        target=f"{game}.glb";convert(models.read(src),directory/target,"character",clips);manifest["characters"][game]=target
    for game,model in WEAPONS.items():
        if only_new and game in manifest["weapons"]:continue
        manifest["weapons"][game]={}
        for mode,prefix in [("view","v"),("world","w"),("held","p")]:
            src=f"models/{prefix}_{model}.mdl";target=f"{game}_{mode}.glb"
            if src not in models.namelist():continue
            raw=models.read(src)
            convert(raw,directory/target,mode,weapon_clips(game,model,Studio(raw)) if mode=="view" else {},game=="golden_deagle")
            manifest["weapons"][game][mode]=target
    sounddir=OUT/"audio/cs16";sounddir.mkdir(exist_ok=True,parents=True)
    for name in set(sum(AUDIO.values(),[])):
        raw=audio.read(f"audio/cs16/{name}.wav")
        (sounddir/(name+".wav")).write_bytes(raw)
    (directory/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
if __name__=="__main__":main()
