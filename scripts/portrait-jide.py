"""Blender 4.5 background build. Run with -- <path to frontal portrait>.
Uses the finished facial rig as input. No rig, animation or source file is overwritten.
"""
import bpy
import bmesh
import json
import struct
import sys
import tempfile
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "dist/assets"
REFERENCE = Path(sys.argv[sys.argv.index("--")+1])
if not bpy.app.background:
    raise RuntimeError("Use a dedicated background Blender process.")
bpy.ops.wm.open_mainfile(filepath=str(ROOT/"assets-source/Mr Jide - Facial Rig.blend"), load_ui=False)
raw = (ASSETS/"quinn-face.glb").read_bytes()
end = 20+struct.unpack_from("<I", raw, 12)[0]
doc = json.loads(raw[20:end])
data = bytearray(raw[end+8:])
body = bpy.data.objects["Ch17_Body"]
hair = bpy.data.objects["Ch17_Hair"]


def attr(index):
    a = doc["accessors"][index]
    v = doc["bufferViews"][a["bufferView"]]
    return np.frombuffer(data, dtype={5126:"<f4",5123:"<u2"}[a["componentType"]],
                         offset=v.get("byteOffset",0)+a.get("byteOffset",0),
                         count=a["count"]*{"VEC3":3,"VEC2":2,"SCALAR":1}[a["type"]]).reshape(a["count"],-1)


def ease(a,b,t):
    q = np.clip((t-a)/(b-a),0,1)
    return q*q*(3-2*q)


def rgb(image):
    w,h=image.size
    buf=np.empty(w*h*4,"f")
    image.pixels.foreach_get(buf)
    pixels=buf.reshape(h,w,4)[::-1].copy()
    pixels[:,:,:3] = np.maximum(pixels[:,:,:3],0)**(1/2.2)
    return pixels


def sample(image,x,y):
    h,w=image.shape[:2]
    x=np.clip(x,0,w-1.001)
    y=np.clip(y,0,h-1.001)
    u,v=x.astype(int),y.astype(int)
    dx,dy=(x-u)[...,None],(y-v)[...,None]
    return ((image[v,u]*(1-dx)+image[v,u+1]*dx)*(1-dy)+
            (image[v+1,u]*(1-dx)+image[v+1,u+1]*dx)*dy)


def project(uv,verts,triangles,shape):
    # Rasterize the actual UV triangles and extrapolate across atlas gutters.
    h,w=shape
    coords=np.zeros((h,w,3),dtype=np.float32)
    covered=np.zeros((h,w),bool)
    for tri in triangles:
        a,b,c=uv[tri]*[w,h]-.5
        left,top=np.maximum(0,np.ceil(np.minimum(np.minimum(a,b),c)).astype(int))
        right,bottom=np.minimum([w-1,h-1],np.floor(np.maximum(np.maximum(a,b),c)).astype(int))
        if left>right or top>bottom:continue
        b-=a;c-=a
        area=b[0]*c[1]-b[1]*c[0]
        if abs(area)<1.e-6:continue
        y,x=np.ogrid[top:bottom+1,left:right+1]
        x,y=x-a[0],y-a[1]
        t=(x*c[1]-y*c[0])/area
        r=(y*b[0]-x*b[1])/area
        yy,xx=np.nonzero((t>=-1.e-5)&(r>=-1.e-5)&(t+r<=1.00001))
        p,q,s=verts[tri]
        coords[yy+top,xx+left]=p+(q-p)*t[yy,xx,None]+(s-p)*r[yy,xx,None]
        covered[yy+top,xx+left]=True
    for _ in range(6):
        for axis in (0,1):
            for delta in (-1,1):
                shifted=np.roll(covered,delta,axis=axis)
                mask=shifted&~covered
                iy,ix=np.nonzero(mask)
                coords[iy,ix]=coords[iy-(delta if axis==0 else 0),ix-(delta if axis else 0)]
                covered|=shifted
    return coords,covered


def fit(obj,index):
    # Small rest-shape changes apply equally to Basis and every expression.
    # The existing relative speech displacements and all vertex IDs are retained.
    position=attr(index)
    x,y,z=(position*1000).T
    w=abs(x)
    nose=ease(1635,1643,y)*ease(1668,1647,y)*ease(110,138,z)*ease(33,15,w)
    lip=ease(1588,1607,y)*ease(1639,1623,y)*ease(105,130,z)*ease(43,20,w)
    lower=ease(1630,1588,y)*ease(1527,1566,y)*ease(26,102,z)
    dx=x*(nose*.16+lip*.056+lower*.053)
    dy=lip*1.1
    dz=lip*1.85-nose*2.15+lower*.88
    if obj==hair:
        # Trim the long flyaway cards beside the helmet and fill out the jaw.
        temple=ease(58,91,w)*ease(1597,1660,y)
        dx+=-x*temple*.13-np.sign(x)*lower*ease(14,48,w)*1.5
        dx-=x*ease(52,24,z)*ease(46,78,w)*.19
        dz+=lower*1.8
        dy+=ease(1644,1617,y)*ease(1602,1616,y)*ease(115,143,z)*2
    position+=np.stack((dx,dy,dz),axis=1)*.001
    doc["accessors"][index].update(min=position.min(0).tolist(),max=position.max(0).tolist())
    offset=np.stack((dx,-dz,dy),axis=1)*.1
    for key in obj.data.shape_keys.key_blocks:
        arr=np.empty(len(x)*3,"f")
        key.data.foreach_get("co",arr)
        arr.reshape(-1,3)[:]+=offset
        key.data.foreach_set("co",arr)
        if key.name=="Basis":obj.data.vertices.foreach_set("co",arr)
    obj.data.update()


portrait=bpy.data.images.load(str(REFERENCE))
assert portrait.size[:]==(1218,1291)
photo=rgb(portrait)[:,:,:3]
bpy.data.images.remove(portrait)


def skin():
    image=bpy.data.images["Ch17_1001_Diffuse"]
    image.scale(3072,3072)
    tex=rgb(image)
    # The upper half of the uniform atlas also contains the hands and ears.
    uv=attr(2).copy()
    uv[:,1]*=2
    indices=doc["meshes"][0]["primitives"][0]["indices"]
    xyz,region=project(uv,attr(0)*1000,attr(indices).reshape(-1,3), (1536,3072))
    row,col=np.nonzero(region)
    x,y,z=xyz[row,col].T
    w=abs(x)
    orig=tex[row,col,:3]
    base=(orig*np.array([.676,.551,.475])+np.array([.007,.006,.008]))
    scalp=ease(1663,1700,y)*ease(96,66,z)
    base=base*(1-.88*scalp[:,None])
    eyes=(row<301)&(col<1657)&(col>1120)&(y>1666)&(y<1700)&(w<51)&(z>94)
    mouth=(col>2850)&(row<140)
    base[mouth]=orig[mouth]*[.67,.59,.57]
    # Project in rest space. Reference landmarks on the brow, canthi, nostrils
    # and lip seam use their own scale so opening the mouth never stretches an eye.
    height=np.interp(y,[1525,1543,1559,1576,1594,1603,1613.45,1624,1638,1646,1662,1676,1683,1688,1704,1725,1742],
                         [1130,1065,1002,942,884,842,788,739,679,635,590,530,506,481,424,340,278])
    # Anatomical proportions differ slightly on the two sides of the source.
    scale=np.interp(y,[1550,1578,1613,1641,1660,1683,1703,1730],[4.28,4.4,4.66,4.79,4.56,4.39,4.58,4.47])
    px=611+(x-.28)*scale
    py=height+ease(8,33,w)*ease(44,24,abs(y-1615))*-6
    py+=ease(22,62,w)*ease(1618,1588,y)*ease(1550,1578,y)*-11
    # Prevent a second pupil on the moving lids. Only the eye spheres carry irises.
    ex=abs(px-612)
    inset=ease(66,105,ex)*ease(237,194,ex)
    upper=py<506
    near=abs(py-506)
    py+=np.where(upper,-1,1)*inset*np.maximum(0,25-.55*near)*ease(74,24,near)
    face=sample(photo,px,py)
    # Reduce baked directional contrast and retain the room's physical lighting.
    face=np.clip(face**.935*[1.01,1.015,1.0],0,1)
    blend=ease(56,104,z)*ease(1740,1723,y)*ease(1538,1574,y)*ease(75,57,w)
    blend*=np.where(eyes|mouth,0.,1.)
    # Preserve the original occlusion in deep nostrils, eyelid edges and the lip seam.
    occlusion=np.clip((orig[:,0]+.065)/.6,.33,1)
    base=base*(1-blend[:,None])+face*(blend*occlusion**.48)[:,None]
    base[eyes]=orig[eyes]*[1.03,.99,.96]
    for center in [627,752]:
        u=col*.5-center
        v=row*.5-66.5
        iris=eyes&(np.hypot(u,v)<21)
        base[iris]*=[.84,.75,.72]
        shine=np.exp(-((u+6)**2+(v+6)**2)/3.7)*.73+np.exp(-((u-6)**2+(v+4)**2)/1.6)*.31
        base[iris]+=shine[iris,None]
    tex[row,col,:3]=base
    return tex


def groom():
    image=bpy.data.images["Ch17_1002_Diffuse"]
    image.scale(1024,1024)
    original=rgb(image)
    y,x=np.mgrid[:1024,:1024].astype("f")
    # Curve the card strands. Leave eyelash strips in their original UV islands.
    keep=(x>625)&(x<800)&(y<210)
    bend=2.8*np.sin(.22*y+.07*x)+1.6*np.sin(.37*y-.12*x)+.8*np.cos(.63*y)
    locks=sample(original,x+bend,y+1.2*np.sin(.14*x))
    fibers=sample(photo,620+120*np.sin(.006*x+.0005*y),978+65*np.sin(.011*y+.001*x))
    strand=(.5+.5*np.sin((x+bend)*1.8+.5*np.sin(.6*y)))**4
    locks[:,:,:3]=np.clip(.08*locks[:,:,:3]+1.12*fibers-.046+.091*strand[:,:,None],.012,.28)
    locks[:,:,3]=np.clip(locks[:,:,3]*(.36+.46*strand),0,1)
    locks[keep]=original[keep]
    return locks


def attach(index,material,tex,name,kind):
    h,w=tex.shape[:2]
    img=bpy.data.images.new(name,width=w,height=h,alpha=kind=="PNG")
    img.colorspace_settings.name="sRGB"
    tex[:,:,:3]=np.clip(tex[:,:,:3],0,1)**2.2
    img.pixels.foreach_set(np.ascontiguousarray(tex[::-1],dtype="f").ravel())
    img.update()
    img.file_format=kind
    with tempfile.TemporaryDirectory() as tmp:
        img.filepath_raw=str(Path(tmp)/(name+(".png" if kind=="PNG" else ".jpg")))
        img.save(quality=95)
        payload=Path(img.filepath_raw).read_bytes()
        img.pack()
    nodes=bpy.data.materials[material].node_tree.nodes
    active=next(n for n in nodes if n.type=="TEX_IMAGE" and n.image.colorspace_settings.name=="sRGB")
    active.image=img
    doc["images"][index]["name"]=name
    view=doc["bufferViews"][doc["images"][index]["bufferView"]]
    # Retain accessor references while rewriting only the texture payloads.
    data.extend(bytes(-len(data)%4))
    view.update(byteOffset=len(data),byteLength=len(payload))
    data.extend(payload)
    print(name,len(payload))


def curls():
    # Broken silhouette of short curls around the temples. Single head-skinned mesh.
    rng=np.random.default_rng(127)
    bm=bmesh.new()
    for side in (-1,1):
        for i in range(210):
            v=rng.uniform(-1,1)
            depth=rng.uniform(27,89)
            height=1683+v*27+max(0,50-depth)*.53
            x=83-abs(v)*4.5-(depth-50)*.25 + rng.uniform(-3,2)
            radius=rng.uniform(2.55,5.8)
            for vert in bmesh.ops.create_icosphere(bm,subdivisions=1,radius=radius)["verts"]:
                vert.co*=rng.uniform(.66,1.39)
                vert.co.x+=side*x
                vert.co.y-=depth
                vert.co.z+=height
                vert.co*=.1
    mesh=bpy.data.meshes.new("Jide Curls")
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:poly.use_smooth=True
    obj=bpy.data.objects.new("Jide_Curls",mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=body.parent
    obj.modifiers.new("Quinn","ARMATURE").object=obj.parent
    obj.vertex_groups.new(name="head").add(list(range(len(mesh.vertices))),1,"REPLACE")
    material=bpy.data.materials.new("Jide coils")
    material.use_nodes=True
    shader=next(n for n in material.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    tint=[.008,.006,.006,1]
    shader.inputs["Base Color"].default_value=tint
    shader.inputs["Roughness"].default_value=.94
    mesh.materials.append(material)
    def array(values,kind,integer=False):
        a=np.asarray(values,dtype="<u2" if integer else "<f4")
        data.extend(bytes(-len(data)%4))
        d=dict(bufferView=len(doc["bufferViews"]),componentType=5123 if integer else 5126,
               type=kind,count=len(a))
        if kind=="VEC3":d.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        doc["accessors"].append(d)
        doc["bufferViews"].append(dict(buffer=0,byteOffset=len(data),byteLength=a.nbytes))
        data.extend(a.tobytes())
        return len(doc["accessors"])-1
    xyz=np.array([v.co[:] for v in mesh.vertices])[:,[0,2,1]]*[.01,.01,-.01]
    normals=np.array([v.normal[:] for v in mesh.vertices])[:,[0,2,1]]*[1,1,-1]
    nodes={n["name"]:n for n in doc["nodes"]}
    head=doc["skins"][0]["joints"].index(doc["nodes"].index(nodes["head"]))
    attrs=dict(POSITION=array(xyz,"VEC3"),NORMAL=array(normals,"VEC3"),
               JOINTS_0=array(np.tile([head,0,0,0],(len(xyz),1)),"VEC4",True),
               WEIGHTS_0=array(np.tile([1,0,0,0],(len(xyz),1)),"VEC4"))
    indices=array(np.array([p.vertices[:] for p in mesh.polygons]).flatten(),"SCALAR",True)
    nodes["Quinn"]["children"].append(len(doc["nodes"]))
    doc["nodes"].append(dict(name=obj.name,mesh=len(doc["meshes"]),skin=0))
    doc["meshes"].append(dict(name=mesh.name,primitives=[dict(attributes=attrs,indices=indices,material=len(doc["materials"]))]))
    doc["materials"].append(dict(name=material.name,pbrMetallicRoughness=dict(baseColorFactor=tint,metallicFactor=0,roughnessFactor=.94)))


attach(1,"Ch17_body",skin(),"Jide Skin","JPEG")
attach(3,"Ch17_hair",groom(),"Jide Groom","PNG")
doc["materials"][1]["pbrMetallicRoughness"]["roughnessFactor"]=.96
doc.setdefault("extensionsUsed",[]).append("KHR_materials_specular")
doc["materials"][1]["extensions"]={"KHR_materials_specular":{"specularFactor":.14}}
for node in bpy.data.materials["Ch17_hair"].node_tree.nodes:
    if node.type=="BSDF_PRINCIPLED":
        node.inputs["Roughness"].default_value=.96
        node.inputs["Specular IOR Level"].default_value=.07
fit(body,0)
fit(hair,19)
curls()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"assets-source/Mr Jide - Portrait.blend"),compress=True)
# Remove superseded texture bytes without changing accessor IDs.
packed=bytearray()
for v in doc["bufferViews"]:
    packed.extend(bytes(-len(packed)%4))
    offset=v.get("byteOffset",0)
    v["byteOffset"]=len(packed)
    packed.extend(data[offset:offset+v["byteLength"]])
packed.extend(bytes(-len(packed)%4))
doc["buffers"][0]["byteLength"]=len(packed)
header=json.dumps(doc,separators=(",",":")).encode()
header+=b" "*(-len(header)%4)
result=struct.pack("<4sIII4s",b"glTF",2,28+len(packed)+len(header),len(header),b"JSON")
(ASSETS/"quinn-jide.glb").write_bytes(result+header+struct.pack("<I4s",len(packed),b"BIN\0")+packed)

