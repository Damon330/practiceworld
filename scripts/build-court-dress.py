import bpy, math,os
from mathutils import Vector,Matrix
from math import sin,cos,pi,sqrt
import tempfile
project=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
base=os.path.join(project,'dist','assets')
out=os.path.join(project,'build','court-dress')
os.makedirs(out,exist_ok=True)
work=tempfile.mkdtemp(prefix='practiceworld-')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(base,'eric-clerk.glb'),bone_heuristic='BLENDER')
sc=bpy.context.scene
arm=next(o for o in sc.objects if o.type=='ARMATURE')
arm.data.pose_position='REST'
bpy.context.view_layer.update()
import bmesh, numpy as np, json,struct
body=next(o for o in sc.objects if o.type=='MESH' and len(o.data.vertices)>1000)
raw=open(os.path.join(base,'eric-clerk.glb'),'rb').read()
jl=struct.unpack_from('<I',raw,12)[0]
G=json.loads(raw[20:20+jl]);bin0=raw[28+jl:]
bones=[G['nodes'][i]['name'] for i in G['skins'][0]['joints']]
V=Vector
def clamp(x):return min(1,max(0,x))
def smooth(x):
 t=clamp(x);return t*t*(3-2*t)
def lerp(a,b,t):return a+(b-a)*t
def interp(rows,t):
 for a,b in zip(rows,rows[1:]):
  if t<=b[0]:return [lerp(x,y,clamp((t-a[0])/(b[0]-a[0]))) for x,y in zip(a[1:],b[1:])]
 return rows[-1][1:]
def blend(a,b,t):
 if t<=0:return {a:1}
 if t>=1:return {b:1}
 return {a:1-t,b:t}
def torso(p):
 z=p[2]
 for h,a,b in [(.969,'hip','spine_01'),(1.118,'spine_01','spine_02'),(1.267,'spine_02','spine_03')]:
  if z<h+.149:return blend(a,b,(z-h)/.149)
 return {'spine_03':1}
def head(p):return {'head':1}
def sit(p):
 x,y,z=p
 if z>=1.06:return p
 k=smooth((1.06-z)/.19)
 f=smooth((.005-y)/.155)
 length=max(0,.975-z)
 # Drape the front panels over the knees, gather the sides and lift the rear hem.
 front=1.104-.073*max(0,length-.35)-max(0,length-.455)*.96
 side=.96-length*.595
 return V((x*(1+.015*k),y+k*(.042*(1-f)-f*min(.434,length*1.12)),lerp(z,lerp(side,front,f),k)))
mats={}
def mat(n,rgb,rough=.82,metal=0):
 m=bpy.data.materials.new(n);m.use_nodes=True
 c=tuple((x/255)**2.2 for x in rgb)+(1,)
 m.diffuse_color=c
 sh=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 sh.inputs['Base Color'].default_value=c;sh.inputs['Roughness'].default_value=rough;sh.inputs['Metallic'].default_value=metal
 if 'Sheen Weight' in sh.inputs and metal==0:sh.inputs['Sheen Weight'].default_value=.045
 mats[n]=m
 return n
cloth=mat('01 | Bar wool',(35,35,41))
satin=mat('02 | Silk facings',(47,46,52),.48)
edge=mat('03 | Jet piping',(15,15,19),.51)
gold=mat('04 | Bullion braid',(251,183,75),.44,.36)
gleam=mat('05 | Raised gold thread',(250,198,96),.35,.36)
linen=mat('06 | Lawn bands',(250,247,238))
ivory=mat('07 | Horsehair',(234,211,172))
shade=mat('08 | Curl shadow',(149,120,85))
hair=mat('09 | Flax highlights',(253,234,202))
# Tileable fabric samples are generated in the Blender build. Coordinates follow panel grain.
import zlib
def png(a):
 def chunk(k,v):return struct.pack('>I',len(v))+k+v+struct.pack('>I',zlib.crc32(k+v))
 h,w=a.shape[:2]
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\0'+line.tobytes() for line in a),8))+chunk(b'IEND',b'')
def textile(kind):
 n=256
 y,x=np.mgrid[0:n,0:n]/n
 rng=np.random.default_rng(452)
 noise=rng.normal(0,1,(n,n))
 u,v=2*pi*x,2*pi*y
 twill=np.cos(29*u+29*v+.25*np.sin(9*v))
 weft=np.sin(64*u)*np.cos(64*v)
 if kind=='braid':
  a=x-.5;b=y-.5
  angle=np.arctan2(b,a)
  r=np.hypot(a,b)
  petals=np.exp(-((r-.24-.085*np.cos(8*angle))/.029)**2)
  border=np.exp(-((abs(a)+abs(b)-.47)/.017)**2)
  h=.55*petals+.58*border+.32*np.cos(13*u)*np.sin(13*v)+.34*np.cos(72*u+4*np.sin(4*v))+.14*noise+.47*(r<.105)
  value=.81+.22*h
 elif kind=='curl':
  h=.5*np.cos(45*v+1.8*np.sin(u)+np.sin(3*u))+.26*np.cos(76*v-3*np.sin(2*u))+.18*noise+.13*np.cos(u*12+v*2)
  value=.865+.21*h
 else:
  h=.36*twill+.37*weft+.24*noise+.11*np.cos(7*u+v)+.1*np.sin(19*v)
  value=.81+.20*h+.031*np.sin(3*u+np.cos(v*2))+.035*rng.normal(0,1,(1,n))
 dx=np.roll(h,1,axis=1)-np.roll(h,-1,axis=1);dy=np.roll(h,1,axis=0)-np.roll(h,-1,axis=0)
 normal=np.stack((dx*.5,dy*.5,np.ones_like(dx)),axis=2)
 normal/=np.linalg.norm(normal,axis=2,keepdims=True)
 return (png(np.repeat(np.clip(value*255,0,255).astype('u1')[:,:,None],3,axis=2)),png(((normal*.5+.5)*255).astype('u1')))
tiles={k:textile(k) for k in ['wool','braid','curl']}
kinds={cloth:'wool',satin:'wool',gold:'braid',ivory:'curl',hair:'curl'}
images={}
for name,kind in kinds.items():
 m=mats[name];tree=m.node_tree;shader=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
 for channel,blob in enumerate(tiles[kind]):
  key=kind+str(channel)
  if key not in images:
   fn=os.path.join(work,key+'.png');open(fn,'wb').write(blob)
   img=bpy.data.images.load(fn);img.pack();images[key]=img
   if channel:img.colorspace_settings.name='Non-Color'
  tex=tree.nodes.new('ShaderNodeTexImage');tex.image=images[key];tex.location=(-850,270-440*channel)
  if channel:
   norm=tree.nodes.new('ShaderNodeNormalMap');norm.location=(-370,-200);norm.inputs['Strength'].default_value=.47 if kind=='wool' else .68
   tree.links.new(tex.outputs[0],norm.inputs['Color']);tree.links.new(norm.outputs[0],shader.inputs['Normal'])
  else:
   mix=tree.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.location=(-390,270);mix.inputs[0].default_value=1
   mix.inputs[1].default_value=m.diffuse_color;tree.links.new(tex.outputs[0],mix.inputs[2]);tree.links.new(mix.outputs[0],shader.inputs['Base Color'])

def part(name):
 global uv,pts,wt,faces,colors,rel,pname
 uv=[];pts=[];wt=[];faces=[];colors=[];rel=[];pname=name
def point(p,w,fold=False,coord=(0,0)):
 uv.append(coord)
 p=V(p);pts.append(p);wt.append(w(p));rel.append(sit(p) if fold else p);return len(pts)-1
def face(ids,m,rev=False):
 faces.append(ids[::-1] if rev else ids);colors.append(m)
def patch(n,m,func,material,w=torso,rev=False,loop=False,fold=False):
 last=None
 su,sv=(round(sum((V(func((i+1)/16,.5))-V(func(i/16,.5))).length for i in range(16))/.132),max(.18,(V(func(.5,1))-V(func(.5,0))).length/.132))
 su=max(su,.45)
 if material==gold:su,sv=(1,42) if m==42 else (max(2,round(su*4)),1)
 for j in range(m+1):
  row=[point(func(i/n,j/m),w,fold,(i/n*su,j/m*sv)) for i in range(n+int(not loop))]
  if last:
   for i in range(n):
    h=(i+1)%len(row)
    face([last[i],last[h],row[h],row[i]],material((i+.5)/n,(j-.5)/m) if callable(material) else material,rev)
  last=row
def tube(path,r,material,w=torso,n=8,fold=False,cord=0):
 path=list(map(V,path));prev=None;axis=None
 for j,p in enumerate(path):
  t=j/(len(path)-1);d=(path[min(len(path)-1,j+1)]-path[max(0,j-1)]).normalized()
  if axis is None:axis=V((0,0,1)) if abs(d.z)<.92 else V((1,0,0))
  axis=(axis-d*axis.dot(d)).normalized();across=d.cross(axis)
  rr=r(t) if callable(r) else r
  row=[]
  for i in range(n):
   a=i*2*pi/n;rad=rr*(1+cord*cos(3*a+j*2.4))
   row.append(point(p+rad*(cos(a)*axis+sin(a)*across),w,fold,(i/n,t*3)))
  if prev:
   for i in range(n):
    k=(i+1)%n;face([prev[i],prev[k],row[k],row[i]],material)
  else:face(row[::-1],material)
  prev=row
 face(row,material)
def finish():
 me=bpy.data.meshes.new(pname);me.from_pydata(pts,[],faces);me.update()
 ob=bpy.data.objects.new(role+' • '+pname,me);collection.objects.link(ob)
 layer=me.uv_layers.new(name='Tailoring')
 for loop in me.loops:layer.data[loop.index].uv=uv[loop.vertex_index]
 used=list(dict.fromkeys(colors))
 for n in used:me.materials.append(mats[n])
 for p,n in zip(me.polygons,colors):
  p.material_index=used.index(n);p.use_smooth=True
 groups={}
 for i,weights in enumerate(wt):
  for b,t in weights.items():
   if b not in groups:groups[b]=ob.vertex_groups.new(name=b)
   groups[b].add([i],t,'REPLACE')
 if any((x-y).length>1e-6 for x,y in zip(pts,rel)):
  ob.shape_key_add(name='Basis')
  key=ob.shape_key_add(name='BenchFold')
  for v,p in zip(key.data,rel):v.co=p
 mod=ob.modifiers.new('Court skeleton','ARMATURE');mod.object=arm
 ob.parent=arm;ob.matrix_parent_inverse=arm.matrix_world.inverted()
 wardrobe.append((ob,wt,rel))
def ring(u):return pi*2*u
def row(fn,n=24):return [fn(i/n) for i in range(n+1)]
def robe():
 part('Fluted gown · yoke and skirt')
 rows=[(.265,.296,.235,.234,.020),(.47,.275,.218,.221,.019),(.7,.249,.196,.203,.017),(.9,.219,.174,.181,.014),(1.025,.209,.18,.181,.012),(1.16,.2,.182,.17,.01),(1.29,.21,.184,.175,.009),(1.42,.23,.174,.171,.006),(1.49,.242,.157,.159,0),(1.524,.232,.14,.142,0),(1.563,.184,.109,.117,0),(1.598,.09,.078,.087,0)]
 def surface(u,v,extra=0):
  a=.37+u*(2*pi-.74);s=sin(a);c=cos(a)
  z=lerp(.255+.027*c+.006*sin(11*a),1.588-.05*abs(s)**3-.013*c,v)
  rx,rf,rb,dy=interp(rows,z)
  gather=smooth((1.515-z)/.046)
  amp=(.009+.012*smooth((1.49-z)/.56))*gather*smooth(min(u,1-u)*35)
  phase=22*a+.49*sin(a*7)+.65*sin(a*3+3*z)
  pleat=amp*(.75*cos(phase)+.3*sin(phase*2)+.55*sin(10*a+z*2))+.004*gather*cos(48*a)*smooth((z-1.27)/.21)
  return V(((rx+pleat+extra)*s,dy-.047*smooth((1.09-z)/.36)*c-((rf if c>0 else rb)+pleat+extra)*c,z))
 patch(160,32,surface,lambda u,v:satin if v>.935 or v<.028 else cloth,fold=True)
 for v in [0,.019,.93]:
  tube(row(lambda u:surface(u,v,.0009),192),.00165,edge,n=5,fold=True)
 for sign in [1,-1]:
  def facing(u,v,extra=0):
   a=u*(.042 if judge else .051)
   p=surface(.0001 if sign==1 else .9999,v)
   return p+V((sign*(a-.007+.023*smooth((v-.88)/.12)),-.014+.008*u-extra,.006*u))
  patch(8,42,facing,gold if judge else satin,rev=sign<0,fold=True)
  for x in [0,.98]:
   tube(row(lambda v:facing(x,v,.001),44),.002,gleam if judge else edge,n=6,fold=True)
  if judge:
   for x in [.14,.86]:
    tube(row(lambda v:facing(x,v,.0015),42),.00105,gleam,n=5,fold=True)
   for j in range(42):
    v=.006+.0234*j
    tube([facing(x,v+dv,.0013) for x,dv in [(.5,0),(.76,.010),(.5,.020),(.24,.010),(.5,0)]],.00095,gleam,n=4,fold=True)
  # broad satin revers continuing around the neck
  def flap(u,v):
   p=facing(u,v);return p+V((sign*(.01*u-.006),.003*u-.002,.001))
  if not judge:patch(5,32,flap,satin,rev=sign<0,fold=True)
 # back yoke and its curved welt
 def yoke(u,v):
  a=.29+.42*u;return surface(a,lerp(.912+.03*(2*u-1)**2,.998,v),.007)
 patch(42,5,yoke,satin)
 tube(row(lambda u:yoke(u,0),56),.0025,edge,n=6)
 if not judge:
  def wallet(u,v):
   return V((-.145+.121*u+.027*v,.19+.022*sin(v*pi)+.006*cos(u*7),1.49-v*(.176-.07*abs(2*u-1))))
  patch(16,12,wallet,satin)
  tube(row(lambda u:wallet(u,1)),.0023,edge)
  tube(row(lambda v:wallet(.05,v)),.0025,edge)
 finish()

def details():
 part('Tailcoat · collar · split bands')
 # a fitted coat underneath front gap
 def coat(u,v):
  z=.885+.696*v
  rx,ry=interp([(.88,.185,.165),(1,.18,.183),(1.23,.181,.183),(1.36,.193,.163),(1.46,.199,.144),(1.51,.183,.121),(1.55,.14,.10),(1.59,.08,.081)],z)
  a=(u-.5)*2.16
  return V((rx*sin(a),-ry*cos(a),z))
 patch(26,24,coat,cloth)
 for sign in [-1,1]:
  def lapel(u,v):
   p=coat(.5+sign*(v*.26+u*.11),.52+.448*v)
   p.y-=.004+.008*u;return p
  patch(4,10,lapel,satin,rev=sign<0)
  tube(row(lambda v:lapel(.02,v)),.0018,edge)
 for j in range(5):
  p=coat(.5,.125+j*.099)
  tube([p+V((0,-d,0)) for d in [.001,.005,.008,.009]],lambda u:.007*(1-.27*u),satin,n=12)
  tube([p+V((0,-.009,0)),p+V((0,-.0096,0))],.003,edge,n=8)
 def neck(u,v):
  a=ring(u);return (.089*sin(a)*(1-.13*v),-.088*cos(a)*(1-.09*v),1.548+.049*v-.01*cos(a))
 patch(48,4,neck,linen,loop=True)
 for sign in [-1,1]:
  def wing(u,v):
   return (sign*(-.001+.074*u-.019*u*v),-.122+.028*u-.021*v,1.584+.01*u-v*(.026+.055*u))
  patch(8,4,wing,linen,rev=sign>0)
  def bands(u,v):
   y,=interp([(0,.128),(.2,.15),(.48,.165),(.8,.181),(1,.19)],v)
   return V((sign*(.001+.023*v+u*(.03+.022*v)),-y-.004*sin(pi*u)-.002*sin(6*u),1.56-v*(.206 if judge else .183)+.009*u*v))
  patch(8,13,bands,linen,rev=sign>0)
  tube(row(lambda u:bands(u,.952)),.0012,linen,n=5)
  tube(row(lambda v:bands(.04,v)),.0011,linen,n=5)
 tube([(-.034,-.122,1.558),(0,-.124,1.558),(.034,-.122,1.558)],.014,linen,n=12)
 finish()
def sleeves():
 for side,suffix in [(1,'_l'),(-1,'_r')]:
  part('Bell sleeve '+suffix[-1].upper())
  a,b,c=[arm.matrix_world@arm.data.bones[name+suffix].head_local for name in ['upperarm','lowerarm','hand']]
  ax=(b-a).normalized();front=V((0,-1,0));down=ax.cross(front).normalized()*(-side)
  def hang(p):
   t=(p-a).dot(ax)
   if t<.047:return blend('spine_03','upperarm'+suffix,smooth((t+.07)/.117))
   return blend('upperarm'+suffix,'lowerarm'+suffix,.57*smooth((t-.266)/.169))
  def sw(p):
   t=(p-a).dot(ax)
   if t<.047:return blend('spine_03','upperarm'+suffix,smooth((t+.07)/.117))
   return blend('upperarm'+suffix,'lowerarm'+suffix,smooth((t-.25)/.135))
  def cuff(u,v):
   axis=(c-b).normalized();normal=axis.cross(front).normalized()*(-side)
   t=ring(u);p=lerp(b,c,v*1.22-.111)
   r=.078-.027*v+.0025*sin(9*t+v*4)
   return p+r*(normal*cos(t)+normal.cross(axis)*side*sin(t))
  patch(36,12,cuff,lambda u,v:linen if v>.91 else cloth,rev=side<0,loop=True,w=sw)
  def bell(u,v,extra=0):
   t=ring(u);back=(1-sin(t))/2
   end=.369+.230*back**2+.02*cos(t)
   d=lerp(-.062,end,v)
   r,=interp([(0,.047),(.08,.086),(.19,.105),(.45,.113),(.7,.118),(1,.127)],v)
   pleat=(.008*cos(14*t+.65*v)+.004*cos(24*t+v)+.009*sin(7*t-1.4*v))*smooth(v*9)
   r+=pleat+extra
   return a+ax*d+down*(r*cos(t)+.006*v*v)+front*(r*sin(t)+.062*v*v)+V((0,0,-.019*v))
  patch(64,19,bell,lambda u,v:satin if v>.945 or v<.1 else cloth,rev=side<0,loop=True,w=hang)
  for v in [.115,.965,1]:
   tube(row(lambda u:bell(u,v,.001),64),.0021,edge,hang,n=5)
  for j in range(3):
   v=.355+.133*j
   def band(u,t):return bell(-.093+u*.333,v+t*.047,.004)
   patch(24,2,band,gold if judge else satin,hang,rev=side<0)
   for k in [0,1]:
    tube(row(lambda u:band(u,k),36),.0016,gleam if judge else edge,hang,n=5)
   pivot=band(.945,.5)
   tube([pivot,pivot+V((.005*side,-.007,0))],.007,gleam if judge else edge,hang,n=9)
  if judge:
   patch(64,3,lambda u,v:bell(u,.923+v*.042,.003),gold,hang,rev=side<0,loop=True)
   tube(row(lambda v:bell(.185,.64+.3*v,.004)),.005,gold,hang)
  finish()

def wig():
 part('Full-bottom wig' if judge else 'Bar wig · queues')
 x0=-.016;y0=-.024
 def crown(u,v):
  a=ring(u);t=(1.-v)*(.5*pi+.11-.396*cos(a)-.084*cos(2*a))+.014
  r=1+.012*cos(22*a+4*v)
  return V((x0+.103*r*sin(a)*sin(t),y0-.131*r*cos(a)*sin(t),1.74+.145*cos(t)))
 patch(72,16,crown,ivory,head,loop=True)
 # combed crown ridges
 for j in range(29):
  u=j/29
  tube(row(lambda v:crown(u+.017*sin(pi*v),.145+.8*v),17),lambda t:.0084*(1-.74*t),hair if j%4==1 else ivory,head,n=7,cord=.08)
 def brow(t):
  a=(t-.5)*2.52
  return V((x0+.104*sin(a),y0-.126*cos(a),1.798-.051*(1-cos(a))-.002*cos(a*3)))
 tube(row(brow,45),lambda t:.015+.004*sin(pi*t),ivory,head,n=12,cord=.07)
 for i in range(39):
  t=i/39
  tube(row(lambda s:brow(t+.016*s)+V((.013*sin((t-.5)*2.5)*sin(s*pi),-.018*cos((t-.5)*2.5)*sin(s*pi),.02*cos(pi*s))),7),.00165,hair,head,n=4)
 # curled side rolls with inset ends
 for sign in [-1,1]:
  for j in range(14 if judge else 4):
   t=j/(13 if judge else 4)
   z=1.809-.0218*j
   r=.0135 if judge else .0136
   def curl(v):
    x=.084+(.021*t**2 if judge else -.009*t)+.01*sin(v*pi)+.007*cos((v-.36)*3)+.002*sin(j*.71)
    y=lerp(-.098-(.075*t**2 if judge else -.012*t),.074+.061*t,v)
    return V((x0+sign*x,y,z-.022*v+.004*sin(pi*v)+.008*cos(t*5)*v))
   tube(row(curl,16),r,ivory if j%3!=2 else hair,head,n=10,cord=.095)
   p=curl(0)
   tube([p+V((0,.001,0)),p+V((0,-.002,0))],r*.72,shade,head,n=9)
   tube(row(lambda u:p+V((r*(.85-.67*u)*cos(u*10),-.0028,r*(.85-.67*u)*sin(u*10))),14),.0023,ivory,head,n=5)
   tube(row(lambda u:curl(u)+V((sign*r*.92,.0002,.002*sin(u*15))),18),.00135,hair,head,n=4)
 # overlapping nape rolls
 for j in range(13 if judge else 5):
  t=j/(12 if judge else 5)
  def back(u):
   x=u*2-1
   return V((x0+x*(.093+(.036 if judge else -.021)*t),.113-.041*x*x+(.06*t if judge else -.004*t),1.784-.0218*j-.019*(1-x*x)))
  tube(row(back,22),.014,ivory if j%2 else hair,head,n=10,cord=.09)
 if not judge:
  for sign in [-1,1]:
   def queue(u):
    return V((x0+sign*(.029+.019*u+.003*sin(8*u)),.107+.177*u-.044*u**3,1.692-.208*u))
   for j in range(3):
    tube(row(lambda u:queue(u)+V((.005*sin(41*u+2*pi*j/3),.005*cos(41*u+2*pi*j/3),0)),32),.0054,ivory if j else hair,head,n=6)
   for t in [.12,.88]:
    tube([queue(t),queue(t+.05)],.012,shade,head,n=10)
   for j in range(7):
    tube([queue(.94),queue(1)+V((.015*cos(j*2.4),.01*sin(j*2.4),-.012-j*.001))],.0037,hair,head,n=5)
 finish()

def export(role,wardrobe):
 g=json.loads(raw[20:20+jl]);binbuf=bytearray(bin0)
 def acc(arr,typ,dt=5126):
  a=np.asarray(arr,dtype={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4'}[dt])
  index=len(g['bufferViews'])
  while len(binbuf)%4:binbuf.append(0)
  g['bufferViews'].append(dict(buffer=0,byteOffset=len(binbuf),byteLength=a.nbytes))
  binbuf.extend(a.tobytes())
  v=dict(bufferView=index,componentType=dt,count=len(a),type=typ)
  if typ=='VEC3':v.update(min=a.min(0).tolist(),max=a.max(0).tolist())
  g['accessors'].append(v);return len(g['accessors'])-1
 # Darken the shirt sleeves beneath the open bells. Preserve the original hands and face.
 original=g['meshes'][0]['primitives'][0]['attributes']
 v=g['bufferViews'][g['accessors'][original['POSITION']]['bufferView']]
 verts=np.frombuffer(bin0,'<f4',offset=v.get('byteOffset',0),count=11433*3).reshape(-1,3)
 color=[]
 for x,z,f in verts:
  a=smooth((abs(x)-.16)/.058)*smooth((.553-abs(x))/.046)*smooth((z-1.11)/.046)
  color.append([1-.983*a,1-.981*a,1-.975*a])
 original['COLOR_0']=acc(color,'VEC3')
 xyz=lambda v:(v[0],v[2],-v[1])
 UV=[];P=[];N=[];W=[];J=[];D=[];L=[];R=[];C=[];F={k:[] for k in mats}
 for ob,ws,rels in wardrobe:
  me=ob.data;me.calc_loop_triangles();n=len(P)
  coords=[(0.,0.)]*len(me.vertices)
  for loop in me.loops:
   a,b=me.uv_layers.active.data[loop.index].uv;coords[loop.vertex_index]=(a,1-b)
  UV.extend(coords)
  occlusion=[1.]*len(me.vertices)
  for e in me.edges:
   a,b=[me.vertices[h] for h in e.vertices]
   d=(b.co-a.co).normalized()
   factor=max(.36,1.-1.7*max(0,(a.normal-b.normal).dot(d)))
   for x in (a,b):occlusion[x.index]=min(occlusion[x.index],factor)
  for i,v in enumerate(me.vertices):
   x,y,z=v.co
   tone=.95*occlusion[i]
   if 'wig' in ob.name: tone*=.81+.18*sin(i*1.87)**2
   if 'gown' in ob.name: tone*=.76+.24*smooth((z-.7)/.9)
   C.append([tone]*3)
   k=smooth((1.015-z)/.53)*smooth((abs(y)-.004)/.116) if 'gown' in ob.name else 0
   f=1 if y<0 else -1
   L.append([0,.028*k,f*k*(.235 if y<0 else .175)*smooth((f*x+.114)/.208)])
   R.append([0,.028*k,f*k*(.235 if y<0 else .175)*smooth((-f*x+.114)/.208)])
   P.append(xyz(v.co));N.append(xyz(v.normal));D.append(xyz(rels[i]-v.co))
   j=[bones.index(b) for b in ws[i]]
   W.append(list(ws[i].values())+[0]*(4-len(j)));J.append(j+[0]*(4-len(j)))
  for tri in me.loop_triangles:
   F[me.materials[tri.material_index].name].extend([n+k for k in tri.vertices])
 textures={}
 for k,pair in tiles.items():
  if not judge and k=="braid":continue
  textures[k]=[]
  for blob in pair:
   while len(binbuf)%4:binbuf.append(0)
   view=len(g['bufferViews']);g['bufferViews'].append(dict(buffer=0,byteOffset=len(binbuf),byteLength=len(blob)));binbuf.extend(blob)
   textures[k].append(len(g['textures']));g['textures'].append(dict(source=len(g['images'])))
   g['images'].append(dict(bufferView=view,mimeType='image/png'))
 prim=[]
 for name,ids in F.items():
  if not ids:continue
  m=mats[name];sh=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
  idx=len(g['materials'])
  g['materials'].append(dict(name=name,doubleSided=True,pbrMetallicRoughness=dict(baseColorFactor=list(m.diffuse_color),metallicFactor=sh.inputs['Metallic'].default_value,roughnessFactor=sh.inputs['Roughness'].default_value)))
  if name in kinds:
   kind=kinds[name];a,b=textures[kind];item=g['materials'][-1]
   item['pbrMetallicRoughness']['baseColorTexture']={'index':a}
   item['normalTexture']={'index':b,'scale':.48 if kind=='wool' else .67}
  take,ids=np.unique(np.asarray(ids),return_inverse=True)
  def subset(a,t,dt=5126):return acc([a[i] for i in take],t,dt)
  attrs={'TEXCOORD_0':subset(UV,'VEC2'),'COLOR_0':subset(C,'VEC3'),'POSITION':subset(P,'VEC3'),'NORMAL':subset(N,'VEC3'),'WEIGHTS_0':subset(W,'VEC4'),'JOINTS_0':subset(J,'VEC4',5121)}
  target={'POSITION':subset(D,'VEC3')}
  left=subset(L,'VEC3');right=subset(R,'VEC3')
  prim.append(dict(attributes=attrs,indices=acc(ids,'SCALAR',5123 if len(P)<65536 else 5125),material=idx,targets=[target,{'POSITION':left},{'POSITION':right}]))
 g['meshes'].append(dict(name=role+' Regalia',primitives=prim,weights=[0,0,0],extras={'targetNames':['BenchFold','StrideLeft','StrideRight']}))
 g['nodes'][89]['children'].append(len(g['nodes']))
 g['nodes'].append(dict(name=role+'Dress',skin=0,mesh=1))
 while len(binbuf)%4:binbuf.append(0)
 g['buffers'][0]['byteLength']=len(binbuf)
 data=json.dumps(g,separators=(',',':')).encode()
 while len(data)%4:data+=b' '
 fn=os.path.join(out,role+'.glb')
 with open(fn,'wb') as fp:
  fp.write(struct.pack('<4s4I',b'glTF',2,28+len(data)+len(binbuf),len(data),0x4e4f534a));fp.write(data);fp.write(struct.pack('<II',len(binbuf),0x004e4942));fp.write(binbuf)
 print(role,'vertices',len(P),'triangles',sum(map(len,F.values()))//3,os.path.getsize(fn))
for role in ['Judge','Barrister']:
 judge=role=='Judge'
 collection=bpy.data.collections.new(role+' | Court dress');sc.collection.children.link(collection)
 wardrobe=[]
 robe();details();sleeves();wig()
 export(role,wardrobe)
 if judge:
  dup=arm.copy();dup.data=arm.data.copy();collection.objects.link(dup);dup.name='Bench • Skeleton'
  model=body.copy();collection.objects.link(model);model.parent=dup
  for m in model.modifiers:
   if m.type=='ARMATURE':m.object=dup
  bpy.context.view_layer.update()
  for obj,_,_ in wardrobe:
   obj.parent=dup;obj.modifiers[0].object=dup
  dup.location.x-=.58
  dup.data.pose_position='POSE'
arm.location.x+=.58;arm.data.pose_position='POSE'
print('actions',arm.animation_data.action.name if arm.animation_data and arm.animation_data.action else None)
for rig in [arm,dup]:
 if rig.animation_data:
  for t in rig.animation_data.nla_tracks:t.mute=True
  rig.animation_data.action=bpy.data.actions.get('Idle')
sc.frame_set(1)
bpy.context.view_layer.update()
print('heads',[list(o.matrix_world@o.pose.bones['head'].head) for o in [arm,dup]])




# Lighting for the editable fitting scene
s=bpy.context.scene
rig=next(o for o in s.objects if o.name.startswith('Bench') and o.type=='ARMATURE')
for ob in list(s.objects):
 if ob.name.startswith('Judge') and ob.parent==rig:
  ob.matrix_parent_inverse=next(x for x in s.objects if x.name.startswith('Barrister') and x.type=='MESH').matrix_parent_inverse.copy()
bpy.context.view_layer.update()
for ob in list(s.objects):
 if ob.type=='MESH':print(ob.name,ob.parent.name if ob.parent else '-',list(ob.dimensions))
 if ob.type=='ARMATURE':ob.hide_set(True)
 if ob.name.startswith('Icosphere'):ob.hide_set(True);ob.hide_render=True
 if ob.type=='MESH' and ob.data.shape_keys:
  ob.data.shape_keys.name=ob.name+' · Drape'
for img in bpy.data.images:
 if img.source=='FILE' and not img.packed_file:
  try:img.pack()
  except:pass
s.world=bpy.data.worlds.new('Studio');s.world.use_nodes=True
bg=next(n for n in s.world.node_tree.nodes if n.type=='BACKGROUND')
bg.inputs[0].default_value=(.43,.45,.5,1);bg.inputs[1].default_value=.45
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,p,power,col,size):
 d=bpy.data.lights.new(name,'AREA');o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=p;aim(o,(0,0,1));d.energy=power;d.color=col;d.shape='DISK';d.size=size
area('Large silk • key',(-2,-2.4,3.5),230,(1,.88,.75),2.7)
area('Cool bounce',(2.8,-2,2.15),135,(.8,.88,1),2)
area('Edge',(1,1.6,3),310,(1,.87,.66),2.2)
cam=bpy.data.cameras.new('Portrait');o=bpy.data.objects.new('Portrait',cam);s.collection.objects.link(o);o.location=(0,-6,1.32);aim(o,(0,0,.95));cam.type='ORTHO';cam.ortho_scale=2.51;s.camera=o
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,.012))
floor=bpy.context.object;floor.name='Studio · limestone'
m=bpy.data.materials.new('Limestone');m.use_nodes=True
next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs[0].default_value=(.27,.245,.224,1);floor.data.materials.append(m)
s.render.engine='CYCLES';s.cycles.samples=6;s.cycles.use_denoising=True;s.cycles.max_bounces=4
s.render.resolution_x=1560;s.render.resolution_y=1320;s.render.resolution_percentage=50
s.render.filepath=os.path.join(out,'studio.png')
for screen in bpy.data.screens:
 for ar in screen.areas:
  if ar.type=='VIEW_3D':
   space=ar.spaces.active;space.region_3d.view_distance=3.3;space.region_3d.view_location=(0,0,1);space.region_3d.view_rotation=(.70710678,.70710678,0,0);space.overlay.show_overlays=False;space.shading.color_type='MATERIAL'
bpy.ops.object.select_all(action='DESELECT')

s.cycles.samples=48;s.render.resolution_percentage=100;s.render.filepath='//CourtDress-'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'Court Dress.blend'),compress=True)
