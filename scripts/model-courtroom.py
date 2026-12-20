"""Generate the editable court, its web export and three camera studies in Blender 4.5."""
import bpy
import gzip
import math
import json
import random
import struct
import zlib
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets-source'
WEB = ROOT / 'dist' / 'assets'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
random.seed(49)
groups = {}
for name in ('ARCH_Shell ARCH_Doors_Windows ARCH_Ceiling ARCH_Dais FURN_Judge '
             'FURN_Clerk_Registrar FURN_Dock_Witness FURN_Counsel FURN_Gallery '
             'PROP_Court LIGHTS COLLISION CAMERAS').split():
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    groups[name] = group
zone = 'ARCH_Shell'
colliders = []
temp = Path(bpy.app.tempdir)

def grain(name, palette, wood=False):
    """Write a compact seamless color map and pack it into the authoring file."""
    n = 384
    rng = random.Random(name)
    rows = []
    for j in range(n):
        row = bytearray([0])
        for i in range(n):
            x, y = i * math.tau / n, j * math.tau / n
            if wood:
                phase = x + .010*math.sin(2*y+x) + .014*math.sin(y)
                v = 1 + .12*math.sin(11*phase) + .085*math.sin(49*phase+y) + .06*math.cos(103*phase) + .05*rng.uniform(-1,1)
            else:
                warp=.61*math.sin(x-2*y)+.57*math.sin(3*x+y)
                p=2*x+3*y+warp+.4*math.sin(y+warp)
                cloud=.021*math.sin(x+2*y)+.017*math.cos(2*x-y)
                v=1+cloud-.055*math.exp(-18*math.sin(p)**2)+.014*rng.uniform(-1,1)
            row.extend(min(255,max(0,round(c*v))) for c in palette)
        rows.append(row)
    def chunk(key, data):
        return struct.pack('>I',len(data))+key+data+struct.pack('>I',zlib.crc32(key+data))
    path = temp / (name+'.png')
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+
                     chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b''))
    img = bpy.data.images.load(str(path))
    img.pack()
    path.unlink()
    return img

def mat(name, rgb, rough=.5, metal=0, img=None, emission=0, alpha=1):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,alpha)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    for key,value in {'Base Color':(*rgb,1),'Roughness':rough,'Metallic':metal,'Alpha':alpha,
                      'Emission Color':(*rgb,1),'Emission Strength':emission}.items():
        p.inputs[key].default_value=value
    if img:
        node=m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=img
        m.node_tree.links.new(node.outputs['Color'],p.inputs['Base Color'])
    if alpha < 1:
        m.surface_render_method='BLENDED'
    return m

wood=mat('Varnished sapele • long grain',(.30,.12,.055),.37,img=grain('Sapele',(132,72,39),True))
dark=mat('Dark sapele • moulding',(.125,.049,.024),.38,img=grain('Dark sapele',(91,48,27),True))
edge=mat('Sapele • polished edges',(.34,.15,.063),.32)
stone=mat('Honed beige marble',(.61,.49,.38),.37,img=grain('Beige marble',(193,174,152)))
border=mat('Dark marble border',(.205,.157,.118),.34)
grout=mat('Warm mortar',(.39,.32,.25),.77)
cream=mat('Ivory plaster',(.80,.71,.58),.82)
ceiling=mat('Acoustic ivory',(.82,.78,.68),.83)
blind=mat('Umber blind slats',(.17,.109,.072),.58)
leather=mat('Charcoal leather',(.041,.044,.043),.58)
welt=mat('Leather piping',(.075,.071,.063),.62)
metal=mat('Satin stainless steel',(.44,.47,.47),.32,.65)
brass=mat('Satin brass',(.69,.42,.13),.33,.62)
black=mat('Charcoal electronics',(.021,.026,.025),.65)
glass=mat('Grey-blue glazing',(.31,.49,.54),.27,alpha=.29)
sky=mat('Cool daylight behind blinds',(.42,.61,.68),.55,emission=.24)
lamp=mat('Warm frosted diffuser',(1,.87,.66),.35,emission=2.2)
panel_light=mat('Recessed panel diffuser',(1,.94,.82),.43,emission=1.3)
green=mat('Nigeria green',(.009,.24,.089),.76)
white=mat('Flag ivory',(.90,.90,.83),.79)
plaque=mat('Deep green enamel',(.013,.065,.037),.39)
letters=mat('Gold lettering',(.94,.68,.24),.48,emission=.19)
red=mat('Heraldic red',(.47,.018,.022),.62)
paper=mat('Cream bond paper',(.88,.86,.77),.81)
blue=mat('Indigo cloth binding',(.053,.079,.17),.8)
leaf=mat('Green foliage',(.12,.29,.041),.63)

def put(obj, name, material=None):
    obj.name=name
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    groups[zone].objects.link(obj)
    if material:
        obj.data.materials.append(material)
    return obj

def mesh(name, verts, faces, material, loc=(0,0,0)):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    groups[zone].objects.link(obj)
    obj.location=loc
    data.materials.append(material)
    return obj

BOX_FACES=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def box(name,x,y,z,w,d,h,m,bevel=0,rotation=0):
    v=[(a*w/2,b*d/2,c*h/2) for c in [-1,1] for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    o=mesh(name,v,BOX_FACES,m,(x,y,z))
    o.rotation_euler.z=rotation
    uv=o.data.uv_layers.new(name='UVMap')
    for poly in o.data.polygons:
        normal=poly.normal
        for loop in poly.loop_indices:
            a,b,c=v[o.data.loops[loop].vertex_index]
            if abs(normal.z)>.5:
                u,t=(a/w+.5,b/d+.5)
            elif abs(normal.x)>.5:
                u,t=(b/d+.5,c/h+.5)
            else:
                u,t=(a/w+.5,c/h+.5)
            uv.data[loop].uv=(u,t)
    if bevel:
        mod=o.modifiers.new('Edge radius','BEVEL')
        mod.width=bevel
        mod.segments=2
        mod.harden_normals=True
        mod=o.modifiers.new('Face-weighted normals','WEIGHTED_NORMAL')
        mod.keep_sharp=True
    return o

def cyl(name,x,y,z,r,h,m,count=12,r2=None):
    top=r if r2 is None else r2
    verts=[(rr*math.cos(i*math.tau/count),rr*math.sin(i*math.tau/count),z0)
           for rr,z0 in [(r,-h/2),(top,h/2)] for i in range(count)]
    faces=[tuple(reversed(range(count))),tuple(range(count,2*count))]
    faces.extend((i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count))
    o=mesh(name,verts,faces,m,(x,y,z))
    for p in list(o.data.polygons)[2:]:
        p.use_smooth=True
    return o

def rod(name,a,b,r,m,count=10):
    a,b=Vector(a),Vector(b)
    o=cyl(name,*((a+b)/2),r,(b-a).length,m,count)
    o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    return o

def orb(name,x,y,z,r,m):
    import bmesh
    data=bpy.data.meshes.new(name)
    bm=bmesh.new()
    bmesh.ops.create_uvsphere(bm,u_segments=12,v_segments=8,radius=r)
    bm.to_mesh(data)
    bm.free()
    o=bpy.data.objects.new(name,data)
    groups[zone].objects.link(o)
    o.location=(x,y,z)
    data.materials.append(m)
    for p in data.polygons:
        p.use_smooth=True
    return o

def block(name,x0,x1,y0,y1,top=5.5,bottom=0,walk=False):
    colliders.append({'name':name,'min':[x0,y0,bottom],'max':[x1,y1,top],'walkable':walk})

def text(name,body,x,y,z,size,m=letters,back=False):
    c=bpy.data.curves.new(name,'FONT')
    c.body=body
    c.align_x='CENTER'
    c.align_y='CENTER'
    c.size=size
    c.space_line=.96
    c.resolution_u=4
    c.extrude=.001
    if serif:
        c.font=serif
    o=bpy.data.objects.new(name,c)
    groups[zone].objects.link(o)
    o.location=(x,y,z)
    o.rotation_euler=(math.pi/2,0,math.pi if back else 0)
    c.materials.append(m)
    return o

font=Path('C:/Windows/Fonts/georgiab.ttf')
serif=bpy.data.fonts.load(str(font)) if font.exists() else None

# Floors, windowed side walls and rear openings
box('Structural floor slab',0,9.5,-.16,12.48,19.46,.292,grout)
box('Stone entrance apron',0,-.775,-.102,12.48,1.55,.20,stone,.019)
for j in range(19):
    for i in range(12):
        tile=box(f'Marble tile {j+1:02d}-{i+1:02d}',i-5.5,j+.5,-.016,.991,.991,.032,stone)
        turns=(j*17+i*11+i*j*3)%4
        for loop in tile.data.uv_layers.active.data:
            u,v=loop.uv
            loop.uv=((u,v),(v,1-u),(1-u,1-v),(1-v,u))[turns]
for s in [-1,1]:
    box('Inlaid perimeter border',s*5.65,9.5,.001,.12,19,.003,border)
    x=s*6.12
    block('Side wall',min(s*6,s*6.25),max(s*6,s*6.25),0,19)
    for floor_z,head_z in [(0,1.18),(2.88,3.36),(4.82,5.5)]:
        box('Side wall masonry',x,9.5,(floor_z+head_z)/2,.24,19,head_z-floor_z,cream)
    for lo,hi in [(0,1.3),(2.98,4.7),(6.38,8.1),(9.78,11.5),(13.18,14.9),(16.58,19)]:
        for sill,head in [(1.18,2.88),(3.36,4.82)]:
            box('Window pier',x,(lo+hi)/2,(sill+head)/2,.24,hi-lo,head-sill,cream)
    box('Continuous skirting',s*5.96,9.5,.075,.08,19,.15,dark,.012)
    box('Wainscot field',s*5.973,9.5,.59,.054,19,1.04,wood)
    for j in range(19):
        box('Wainscot stile',s*5.935,j+.5,.57,.045,.04,.88,edge,.006)
        box('Recessed wainscot field',s*5.942,j+.98,.58,.03,.82,.74,dark,.014)
    box('Wainscot chair rail',s*5.91,9.5,1.16,.15,19,.105,edge,.016)
    box('Ceiling cornice',s*5.92,9.5,5.29,.16,19,.23,cream,.034)
    zone='ARCH_Doors_Windows'
    for y in [2.14,5.54,8.94,12.34,15.74]:
        for z,h in [(2.03,1.70),(4.09,1.46)]:
            box('Daylight well',s*6.24,y,z,.025,1.68,h,sky)
            for sign in [-1,1]:
                box('Timber window jamb',s*5.985,y+sign*.803,z,.16,.08,h,dark,.01)
                box('Timber window rail',s*5.96,y,z+sign*(h/2-.038),.20,1.67,.082,dark,.01)
            box('Glazed window sash',s*6.09,y,z,.018,1.52,h-.17,glass)
            for l in range(15):
                slat=box('Venetian blind slat',s*6.024,y,z+(l-7)*(h-.17)/15,.09,1.52,.023,blind)
                slat.rotation_euler.y=s*.29
            for sign in [-1,1]:
                box('Blind ladder tape',s*5.972,y+sign*.49,z,.012,.016,h-.15,edge)
    zone='ARCH_Shell'

# Front wall with two service openings, entrance wall with sidelights
for y, openings, facing in [(19,[(-5,-3.88,.60,2.99),(3.88,5,.60,2.99)],-1),
                              (0,[(-5.36,-2.36,.82,2.81),(-1.20,1.20,0,2.78),(2.36,5.36,.82,2.81)],1)]:
    p=-6.24
    for a,b,lo,hi in openings+[(6.24,6.24,0,5.5)]:
        if a>p:
            box('End wall pier', (a+p)/2,y-facing*.12,2.75,a-p,.24,5.5,wood if facing<0 else cream)
            block('End wall pier',p,a,y-.23,y+.23)
        if b>a:
            box('End wall header',(a+b)/2,y-facing*.12,(hi+5.5)/2,b-a,.24,5.5-hi,wood if facing<0 else cream)
            if lo:
                box('End wall sill',(a+b)/2,y-facing*.12,lo/2,b-a,.24,lo,wood if facing<0 else cream)
        p=b
for x in [-4.44,4.44]:
    block('Closed service door',x-.56,x+.56,18.85,19.20,3,.60)
for x in [-3.86,3.86]:
    block('Fixed entrance sidelight',x-1.5,x+1.5,-.13,.13)

for x in [-5.7,-5.3,-3.55,-3,-2.42,-1.85,-1.25,-.65,0,.65,1.25,1.85,2.42,3,3.55,5.3,5.7]:
    box('Judge wall vertical reveal',x,18.987,3.04,.018,.042,4.84,dark)
for z in [3.0,4.03,5.23]:
    box('Judge wall horizontal reveal',0,18.983,z,12,.04,.024,dark)
zone='ARCH_Doors_Windows'
def door(x,y,w,h,base,entrance=False,hinge=0):
    face=1 if entrance else -1
    for s in [-1,1]:
        box('Door casing jamb',x+s*(w/2+.027),y,base+h/2,.135,.26,h+.10,dark,.014)
    box('Door casing head',x,y,base+h+.032,w+.19,.26,.14,edge,.017)
    if not entrance:
        box('Service door leaf',x,y+.04,base+h/2,w-.067,.11,h-.04,dark,.016)
        for z,panel_h in [(base+.52,.74),(base+1.59,1.19)]:
            box('Service door raised panel',x,y-.026,z,w-.27,.033,panel_h,wood,.018)
        box('Service door brass latch',x+.39,y-.066,base+1.02,.135,.065,.038,brass,.008)
        return
    for s in [-1,1]:
        pivot=x+s*w/2
        width=w/2-.042
        angle=s*math.radians(85)
        def part(label,u,z,ww,hh,mat,depth=.10,offset=0):
            return box(label,pivot+math.cos(angle)*u-math.sin(angle)*offset,
                y+math.sin(angle)*u+math.cos(angle)*offset,z,ww,depth,hh,mat,.009,angle)
        direction=-s
        # Both leaves open outwards from their real hinge locations.
        for delta in [.086,width-.086]:
            part('Entry leaf stile',direction*delta,1.34,.17,2.62,wood)
        part('Entry leaf lower panel',direction*width/2,.45,width-.30,.82,dark)
        part('Entry leaf vertical glazing',direction*width/2,1.69,width-.31,1.54,glass,.024)
        for z in [.92,2.55]:
            part('Entry leaf cross rail',direction*width/2,z,width-.27,.18,wood)
        part('Entry leaf pull handle',direction*(width-.12),1.23,.038,.49,brass,.084,-.099)
door(0,0,2.4,2.78,0,True)
for x in [-4.44,4.44]:
    door(x,18.94,1.12,2.39,.60)
for x in [-3.86,3.86]:
    box('Entrance side glazing',x,0,1.815,2.94,.025,1.93,glass)
    for d in [-1.48,-.74,0,.74,1.48]:
        box('Entrance glazing mullion',x+d,0,1.815,.067,.18,2.0,black,.007)
    for z in [.82,2.32,2.81]:
        box('Entrance glazing transom',x,0,z,3.04,.18,.066,black,.008)

zone='ARCH_Ceiling'
box('Removable ceiling and roof',0,9.5,5.59,12.46,19.49,.18,cream)
for y in range(19):
    for x in range(-6,6):
        box('Acoustic lay-in ceiling panel',x+.5,y+.5,5.492,.985,.985,.035,ceiling)
for y in [2.5,5.5,8.5,11.5,14.5,17.5]:
    for x in [-3.5,-.5,2.5]:
        box('Recessed luminaire trim',x,y,5.459,.73,1.18,.034,metal,.014)
        box('Recessed luminaire diffuser',x,y,5.439,.66,1.10,.016,panel_light,.010)
    for x in [-5.23,5.23]:
        cyl('Recessed downlight bezel',x,y,5.46,.12,.05,metal,20)
        cyl('Recessed downlight lens',x,y,5.427,.095,.024,lamp,20)
for x in [-5.8,5.8]:
    box('Ceiling perimeter light trough',x,9.5,5.34,.16,18.8,.11,cream,.023)
    box('Concealed cove diffuser',x,9.5,5.405,.056,18.8,.018,lamp)

zone='ARCH_Dais'
for i,(y,h) in enumerate([(14.93,.15),(15.27,.30),(15.61,.45),(15.95,.60)],1):
    box(f'Marble dais tier {i}',0,(y+19)/2,h/2,11.78,19-y,h,stone,.018)
    box(f'Contrasting stair nosing {i}',0,y+.029,h+.001,11.71,.051,.004,border,.002)
    block(f'Dais tier {i}',-5.89,5.89,y,19,h,walk=True)

def millwork(label,x,y,z,w,d,m=wood):
    box(label+' case',x,y,z/2,w,d,z,m,.021)
    box(label+' plinth',x,y,.067,w+.084,d+.073,.133,dark,.022)
    box(label+' top',x,y,z+.027,w+.113,d+.103,.067,edge,.019)
    box(label+' cornice',x,y,z-.031,w+.056,d+.064,.047,dark,.011)
    count=max(1,round(w/.83))
    for j in range(count):
        cx=x+((j+.5)/count-.5)*w
        panel= w/count-.105
        for height in [.19,z-.14]:
            box(label+' panel rail',cx,y-d/2-.018,height,panel,.047,.042,edge,.009)
        for s in [-1,1]:
            box(label+' panel stile',cx+s*(panel/2-.018),y-d/2-.018,(.19+z-.14)/2,.041,.048,z-.30,edge,.008)
        box(label+' beveled field',cx,y-d/2-.012,(.19+z-.14)/2,panel-.12,.027,z-.43,dark,.019)

def table(name,x,y,w,d,closed=False):
    if closed:
        millwork(name,x,y+.10,.78,w,d-.20)
    else:
        for a in [-1,1]:
            for b in [-1,1]:
                box(name+' tapered-square leg',x+a*(w/2-.13),y+b*(d/2-.13),.374,.105,.105,.748,dark,.014)
        box(name+' modesty panel',x,y+.17,.48,w-.16,.086,.36,wood,.019)
    box(name+' writing surface',x,y,.806,w+.12,d+.11,.073,wood,.021)
    box(name+' front apron',x,y-d/2,.735,w+.06,.073,.072,edge,.011)
    block(name,x-w/2-.06,x+w/2+.06,y-d/2-.055,y+d/2+.055,.85)

def chair(label,x,y,w=.54,base=0,tall=False,reverse=False,arms=True):
    sign=-1 if reverse else 1
    box(label+' seat frame',x,y,base+.42,w-.035,.48,.045,metal,.013)
    box(label+' seat cushion',x,y,base+.473,w,.49,.088,leather,.038)
    h=.95 if tall else .40
    back=box(label+' upholstered back',x,y+sign*.233,base+.52+h/2,w,.104,h,leather,.045)
    back.rotation_euler.x=-sign*.13
    box(label+' back welt',x,y+sign*.171,base+.63,w-.073,.02,.019,welt,.007)
    for a in [-1,1]:
        for b in [-1,1]:
            rod(label+' leg',(x+a*(w/2-.018),y+b*.216,base+.015),
                (x+a*(w/2-.054),y+b*.174,base+.444),.026,metal,8)
        rod(label+' back support',(x+a*(w/2-.068),y+sign*.182,base+.402),
            (x+a*(w/2-.068),y+sign*.243,base+.72),.020,metal,8)
        if arms:
            box(label+' armrest',x+a*(w/2+.008),y,base+.656,.061,.33,.051,leather,.016)
            rod(label+' arm support',(x+a*(w/2-.008),y-.079,base+.44),
                (x+a*(w/2+.008),y-.079,base+.646),.019,metal,8)
    block(label,x-w/2-.027,x+w/2+.027,y-.25,y+.30,base+(.52+h),base)

def raised(fn,amount):
    collection=groups[zone]
    original=set(collection.objects)
    fn()
    for o in collection.objects:
        if o not in original:
            o.location.z+=amount

def documents(x,y,z):
    for i in range(4):
        box('Bound case file' if i==3 else 'Loose court paper',x+i*.012,y-i*.009,z+i*.013,.28,.36,.012,blue if i==3 else paper,.002,rotation=(i-2)*.035)
    rod('Ballpoint pen',(x-.23,y-.13,z+.012),(x-.199,y+.011,z+.012),.005,black)

def monitor(x,y,z,reverse=False):
    s=-1 if reverse else 1
    box('Display foot',x,y,z+.013,.24,.19,.025,black,.015)
    box('Display stand',x,y,z+.116,.064,.059,.21,black,.012)
    box('Display housing',x,y,z+.266,.44,.048,.28,black,.013)
    box('Matte powered-down display',x,y+s*.026,z+.265,.407,.006,.246,plaque,.004)

def mic(x,y,z):
    cyl('Microphone desk base',x,y,z+.016,.059,.032,black)
    rod('Microphone gooseneck',(x,y,z+.026),(x,y,z+.215),.008,black)
    rod('Microphone gooseneck tip',(x,y,z+.215),(x,y+.075,z+.268),.008,black)
    orb('Microphone capsule',x,y+.082,z+.274,.021,black)

zone='FURN_Judge'
raised(lambda: millwork('Ornate judge bench',0,16.98,1.13,6.45,1.08),.60)
for x in [-3.17,-1.65,1.65,3.17]:
    box('Judge bench pilaster',x,16.387,1.18,.132,.12,.99,wood,.017)
    for q in [-.032,0,.032]:
        box('Pilaster fluting',x+q,16.321,1.18,.012,.019,.71,dark,.004)
    for z in [.74,1.65]:
        box('Pilaster capital',x,16.375,z,.209,.166,.085,edge,.012)
block('Judge bench',-3.29,3.29,16.37,17.57,1.8,.60)
chair('High-backed judge chair',0,18.01,.77,.60,True)
chair('Spare dais chair',2.38,18.03,.59,.60)
monitor(.89,17.10,1.77,True)
for x in [-1.17,1.82]: mic(x,16.95,1.77)
for i in range(9):
    x=-2.83+i*.103
    height=.24+(i%3)*.038
    box('Law report volume',x,16.98,1.764+height/2,.089,.235,height,[blue,red,dark,plaque][i%4],.008)
    for z in [1.804,1.85,1.74+height]:
        box('Gold rule on law report',x,16.858,z,.067,.008,.011,letters)

zone='FURN_Clerk_Registrar'
for x,name in [(-1.83,'Court clerk'),(1.83,'Court registrar')]:
    table(name+' desk',x,12.98,2.10,.81,True)
    chair(name+' chair',x,13.74,.59)
    documents(x-.61,12.91,.848)
    monitor(x+.15,13.01,.85,True)
    mic(x+.71,12.76,.85)

zone='FURN_Dock_Witness'
for x,name,side in [(-4.62,'Open timber dock',-1),(4.62,'Witness box',1)]:
    y=11.96
    for j,yy in enumerate([y-.85,y+.85]):
        box(name+' raised panel',x,yy,.37,1.69,.105,.74,wood,.014)
        box(name+' cap rail',x,yy,1.026,1.78,.15,.11,edge,.024)
        for i in range(7):
            box(name+' timber baluster',x+(i-3)*.23,yy,.87,.077,.067,.29,dark,.009)
        for a in [-1,1]:
            box(name+' raised field',x+a*.408,yy-.062,.37,.72,.031,.52,dark,.017)
        block(name+' end panel',x-.87,x+.87,yy-.075,yy+.075,1.08)
    xx=x+side*.82
    box(name+' outer wall',xx,y,.42,.104,1.7,.84,wood,.015)
    box(name+' outer handrail',xx,y,1.026,.145,1.78,.11,edge,.023)
    block(name+' outer wall',xx-.075,xx+.075,y-.85,y+.85,1.08)
    for a in [-1,1]:
        for b in [-1,1]:
            box(name+' newel',x+a*.82,y+b*.85,.54,.145,.145,1.08,dark,.018)
    if side<0:
        box('Dock internal seat',x-.36,y,.47,.54,1.53,.10,wood,.027)
        block('Dock internal seat',x-.63,x-.09,y-.765,y+.765,.52)
    else:
        chair('Witness chair',x+.20,y+.30,.55)
        box('Witness writing ledge',x,y-.67,.86,1.45,.36,.071,wood,.016)
        mic(x-.49,y-.65,.90)

zone='FURN_Counsel'
for x,label in [(-2.72,'Left counsel'),(2.72,'Right counsel')]:
    for row,y in enumerate([7.37,9.04],1):
        table(f'{label} table {row}',x,y,3.21,.71)
        for off in [-1.03,0,1.03]:
            chair(label+' chair',x+off,y-.65,.53,reverse=True)
        for off in [-.76,.73]:
            documents(x+off,y,.85)
        mic(x+.12,y+.07,.85)

zone='FURN_Gallery'
for s in [-1,1]:
    x=s*2.76
    for j,y in enumerate([2.11,3.07,4.03,4.99],1):
        for i in range(4):
            chair(f'Gallery row {j} seat {i+1}',x+(i-1.5)*.76,y,.58,reverse=True,arms=False)
        box('Ganged seating crossrail',x,y,.36,2.93,.055,.07,metal,.009)
    for y in [1.28,5.87]:
        box('Gallery partition',x,y,.36,3.95,.108,.71,wood,.013)
        box('Gallery partition top rail',x,y,.752,4.08,.18,.092,edge,.024)
        box('Gallery partition base trim',x,y,.072,4.03,.15,.14,dark,.012)
        for i in range(5):
            box('Gallery partition raised field',x+(i-2)*.77,y-.066,.382,.66,.028,.50,dark,.016)
        for a in [-1,1]:
            box('Gallery partition newel',x+a*1.96,y,.427,.158,.173,.854,dark,.019)
        block('Gallery partition',x-2.04,x+2.04,y-.09,y+.09,.86)
    box('Outer gallery return',s*4.73,3.57,.37,.118,4.58,.74,wood,.014)
    box('Outer gallery handrail',s*4.73,3.57,.75,.17,4.61,.09,edge,.016)
    block('Gallery outer return',s*4.73-.09,s*4.73+.09,1.28,5.87,.81)

zone='PROP_Court'
# Court lettering and artist-modelled relief.
box('Court nameplate brass border',0,18.727,4.76,5.94,.078,.95,brass,.022)
box('Court nameplate green enamel',0,18.666,4.76,5.85,.062,.86,plaque,.016)
text('Court nameplate lettering','HIGH COURT OF THE\nFEDERAL CAPITAL TERRITORY\nABUJA',0,18.626,4.759,.23)
for x in [-2.56,2.56]:
    rod('Scales pillar',(x,18.604,4.58),(x,18.604,4.96),.014,letters)
    rod('Scales beam',(x-.19,18.604,4.880000000000001),(x+.19,18.604,4.880000000000001),.011,letters)
    for s in [-1,1]:
        xx=x+s*.15
        for a in [-1,1]:
            rod('Scales chain',(xx,18.604,4.880000000000001),(xx+a*.077,18.604,4.680000000000001),.006,letters)
        box('Scales pan',xx,18.60,4.678,.164,.029,.025,letters,.009)

def relief(name,outline,y,depth,m):
    n=len(outline)
    verts=[(x,y+offset,z) for offset in [0,depth] for x,z in outline]
    faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces.extend(((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)))
    obj=mesh(name,verts,faces,m)
    return obj

relief('Coat of arms black shield',[(-.51,3.75),(-.41,3.22),(-.27,3.03),(0,2.92),(.27,3.03),(.41,3.22),(.51,3.75),(0,3.82)],18.69,.12,black)
for x in [-1,1]:
    for a,b in [((0,3.36),(x*.37,3.72)),((0,3.37),(0,3.00))]:
        rod('Silver river on shield',(a[0],18.667,a[1]),(b[0],18.667,b[1]),.058,white,10)
    horse=[(.49,3.60),(.53,3.87),(.63,4.03),(.73,4.02),(.73,3.96),(.86,3.99),(.91,3.92),(.79,3.84),(.75,3.66),(.89,3.51),(.93,3.35),(1.07,3.5),(1.13,3.47),(1.01,3.22),(.93,3.2),(.91,3.02),(1,2.98),(.96,2.92),(.83,2.95),(.79,3.19),(.71,3.14),(.68,2.96),(.56,2.95),(.54,3.02),(.62,3.08),(.65,3.34),(.61,3.53),(.57,3.48),(.49,3.40),(.43,3.43)]
    # Mirror the hand-drawn horse profiles so both heads face the shield.
    relief('Ivory horse supporter',[(x*(1.57-a),b) for a,b in horse],18.67,.11,white)
    relief('Red eagle wing',[(x*a,b) for a,b in [(0,3.94),(.07,4.15),(.20,4.25),(.33,4.23),(.34,4.12),(.29,4.15),(.27,4.04),(.23,4.12),(.18,4.01),(.12,3.99)]],18.70,.11,red)
orb('Red eagle head',0,18.74,4.20,.079,red)
box('Coat of arms grassy base',0,18.74,2.931,2.12,.16,.105,green,.037)
box('Coat of arms gold scroll',0,18.649,2.862,1.99,.096,.155,letters,.029)
text('National motto','UNITY AND FAITH, PEACE AND PROGRESS',0,18.591,2.864,.062,black)

for x,s in [(-2.98,1),(2.98,-1)]:
    y=18.24
    cyl('Flagpole base',x,y,.653,.21,.105,dark,20)
    cyl('Brass flagpole',x,y,2.046,.023,2.78,brass,14)
    orb('Flagpole finial',x,y,3.455,.059,brass)
    verts=[]
    for row in range(13):
        for col in range(25):
            u,v=col/24,row/12
            verts.append((x+s*(.02+u*(.23+.55*v)),y+.09*math.sin(13*u+3*v)*u,
                          3.36-1.84*v-.30*u+.08*math.sin(7*u)*v))
    faces=[]
    for row in range(12):
        for col in range(24):
            q=row*25+col
            faces.append((q,q+1,q+26,q+25))
    flag=mesh('Draped Nigerian flag',verts,faces,green)
    flag.data.materials.append(white)
    for p in flag.data.polygons:
        p.material_index=int(8 <= p.index%24 < 16)
        p.use_smooth=True
    flag.modifiers.new('Fabric thickness','SOLIDIFY').thickness=.002

for x in [-5.38,5.38]:
    box('Standing air conditioner',x,18.55,1.46,.48,.37,1.72,cream,.043)
    box('AC return grille',x,18.348,1.12,.34,.022,.47,metal,.008)
    box('AC outlet recess',x,18.34,2.01,.36,.026,.32,black,.008)
    for k in range(7):
        box('AC outlet louver',x,18.321,1.89+k*.038,.335,.026,.014,metal)
    box('AC status display',x,18.334,1.76,.145,.02,.039,black,.006)
    box('Wall speaker',x,18.72,3.53,.26,.28,.43,black,.031)
    box('Speaker grille',x,18.57,3.53,.218,.03,.38,leather,.014)
    block('Floor AC',x-.25,x+.25,18.34,18.75,2.32,.60)

for s in [-1,1]:
    for y in [3.74,7.14,10.54,13.94,17.34]:
        x=s*5.91
        box('Sconce backplate',x,y,2.89,.11,.18,.36,brass,.023)
        cyl('Sconce glass tube',s*5.79,y,2.89,.065,.32,lamp,16)
        for z in [2.71,3.07]:
            cyl('Sconce brass ferrule',s*5.79,y,z,.074,.052,brass,16)
    x=s*1.77
    cyl('Entry planter',x,-.52,.24,.235,.48,cream,24,.32)
    cyl('Planter soil',x,-.52,.483,.29,.02,border,24)
    for i in range(15):
        angle=i*2.399
        reach=random.uniform(.18,.42)
        height=random.uniform(.4,.82)
        a=Vector((x,-.52,.47))
        b=a+Vector((reach*math.cos(angle),reach*math.sin(angle),height))
        rod('Planter stem',a,b,.010,green,6)
        for f in [.52,.75,1]:
            p=a.lerp(b,f)
            v=Vector((math.cos(angle+.25),math.sin(angle+.25),-.10))
            side=Vector((-v.y,v.x,.17))
            mesh('Planter leaf',[p,p+v*.17+side*.067,p+v*.29,p+v*.17-side*.067,
                                 p+v*.17+Vector((0,0,.041))],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],leaf)
box('Exterior brass sign frame',0,-.287,3.12,2.40,.077,.43,brass,.018)
box('Exterior sign enamel',0,-.333,3.12,2.34,.024,.37,plaque,.014)
text('Exterior court sign','HIGH COURT  •  ABUJA',0,-.353,3.12,.153,back=False)
# Rotate the exterior inscription about its own vertical axis to face the approach.
bpy.data.objects['Exterior court sign'].rotation_euler.z=0

zone='COLLISION'
for c in colliders:
    x,y,z=c['min']
    a,b,d=c['max']
    o=box(c['name']+' collider',(x+a)/2,(y+b)/2,(z+d)/2,a-x,b-y,d-z,black)
    o.display_type='WIRE'
    o.hide_render=True
groups[zone].hide_viewport=True
groups[zone].hide_render=True
(WEB/'courtroom-collision.json').write_text(json.dumps(colliders,separators=(',',':')),encoding='utf-8')

zone='LIGHTS'
def aim(obj,point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()

def area(name,loc,target,power,size,color,shape='DISK',size_y=2):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.shape=shape
    data.size=size
    if shape=='RECTANGLE':
        data.size_y=size_y
    data.color=color
    o=bpy.data.objects.new(name,data)
    groups[zone].objects.link(o)
    o.location=loc
    aim(o,target)
    return o

scene.world=bpy.data.worlds.new('Soft daylight ambience')
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.46,.58,.72,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.27
for y in [2.5,5.5,8.5,11.5,14.5,17.5]:
    area('Ceiling softbox',(0,y,5.36),(0,y,0),465,4.4,(1,.87,.73),'RECTANGLE',1.6)
for s in [-1,1]:
    for y in [2.14,5.54,8.94,12.34,15.74]:
        area('Window daylight',(s*5.80,y,3.8),(-s*2,y,1.3),115,1.62,(.71,.83,1),'RECTANGLE',2.3)
    for y in [3.74,7.14,10.54,13.94,17.34]:
        area('Sconce wall wash',(s*5.54,y,3.17),(s*5.97,y,3.67),26,.36,(1,.61,.31))
for x in [-4.5,-2.8,-.9,.9,2.8,4.5]:
    area('Judge wall grazing light',(x,18.16,5.24),(x,19,3.55),37,.55,(1,.65,.35))

zone='CAMERAS'
def camera(name,loc,target,lens,ortho=None):
    d=bpy.data.cameras.new(name)
    d.lens=lens
    if ortho:
        d.type='ORTHO'
        d.ortho_scale=ortho
    o=bpy.data.objects.new(name,d)
    groups[zone].objects.link(o)
    o.location=loc
    aim(o,target)
    return o

overview=camera('01 • Centreline cutaway',(0,-8.1,9.2),(0,10.0,1.0),34)
overview.data.shift_y=-.082
plan=camera('02 • Orthographic floor plan',(0,9.5,28),(0,9.5,0),35,21.3)
plan.rotation_euler=(0,0,0)
entrance=camera('03 • Eye level at entrance',(0,.25,1.68),(0,15,2.04),20)
scene.camera=entrance
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.view_settings.view_transform='AgX'
scene.render.image_settings.file_format='PNG'
for screen in bpy.data.screens:
    for ar in screen.areas:
        if ar.type=='VIEW_3D':
            ar.spaces.active.region_3d.view_perspective='CAMERA'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'courtroom.blend'))

def export():
    # Preserve the editable file. Evaluate bevels and bake spatially coherent batches in memory.
    from collections import defaultdict
    import bmesh
    deps=bpy.context.evaluated_depsgraph_get()
    batches=defaultdict(list)
    for group in list(groups.values())[:10]:
        for o in group.objects:
            if o.type in ('MESH','FONT'):
                batches[group.name].append(o)
    bpy.ops.object.select_all(action='DESELECT')
    outputs=[]
    for name,objects in batches.items():
        bm=bmesh.new()
        materials=[]
        uv_layer=bm.loops.layers.uv.verify()
        for obj in objects:
            data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
            xform=obj.matrix_world
            uv=data.uv_layers.active
            verts=[bm.verts.new(xform @ v.co) for v in data.vertices]
            for poly in data.polygons:
                face=bm.faces.new([verts[i] for i in poly.vertices])
                material=data.materials[poly.material_index]
                if material not in materials:
                    materials.append(material)
                face.material_index=materials.index(material)
                face.smooth=poly.use_smooth
                if uv:
                    for lp,i in zip(face.loops,poly.loop_indices):
                        lp[uv_layer].uv=uv.data[i].uv
            bpy.data.meshes.remove(data)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bmesh.ops.triangulate(bm,faces=list(bm.faces))
        data=bpy.data.meshes.new(name)
        bm.to_mesh(data)
        bm.free()
        for m in materials: data.materials.append(m)
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.select_set(True)
        outputs.append(obj)
    bpy.ops.export_scene.gltf(filepath=str(WEB/'courtroom.glb'),export_format='GLB',
                             use_selection=True,export_yup=True,export_cameras=False,
                             export_lights=False,export_image_format='JPEG',export_jpeg_quality=91)
    for o in outputs: bpy.data.objects.remove(o,do_unlink=True)
    glb=WEB/'courtroom.glb'
    glb.with_suffix('.glb.gz').write_bytes(gzip.compress(glb.read_bytes(),compresslevel=9,mtime=0))

export()
if '--render' in __import__('sys').argv:
    for name,cam,w,h in [('overview',overview,900,1050),('plan',plan,780,1050),('entrance',entrance,1200,790)]:
        scene.camera=cam
        groups['ARCH_Ceiling'].hide_render=name!='entrance'
        hidden=[]
        if name!='entrance':
            for o in groups['ARCH_Shell'].objects:
                if abs(o.location.y)<.30 and o.location.z>1 or abs(o.location.x)>5.8 and o.location.z>1.19 and name=='plan':
                    o.hide_render=True
                    hidden.append(o)
            for o in groups['ARCH_Doors_Windows'].objects:
                if abs(o.location.y)<.30 or abs(o.location.x)>5.8 and name=='plan':
                    o.hide_render=True
                    hidden.append(o)
            for o in groups['PROP_Court'].objects:
                if o.name.startswith('Exterior '):
                    o.hide_render=True
                    hidden.append(o)
            for o in groups['ARCH_Doors_Windows'].objects:
                if o.name.startswith('Entry leaf') and o not in hidden:
                    o.hide_render=True
                    hidden.append(o)
        scene.render.resolution_x=w
        scene.render.resolution_y=h
        scene.render.resolution_percentage=100
        scene.render.filepath=str(OUT/f'courtroom-{name}.png')
        bpy.ops.render.render(write_still=True)
        for o in hidden: o.hide_render=False


