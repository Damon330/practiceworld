"""Model the operations console and patch bay in Blender and export the web asset."""
from pathlib import Path
import math
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, rgb, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*rgb, 1)
    node.inputs["Metallic"].default_value = metal
    node.inputs["Roughness"].default_value = .45
    if glow:
        node.inputs["Emission Color"].default_value = (*rgb, 1)
        node.inputs["Emission Strength"].default_value = glow
    return mat

steel = material("Powder-coated frame", (.045,.062,.078), .65)
face = material("Brushed faceplates", (.16,.21,.25), .65)
black = material("Sockets and bezels", (.012,.017,.023))
desk = material("Laminate", (.21,.25,.26))
blue = material("Copper patch leads", (.035,.27,.83))
yellow = material("Fibre jumper jacket", (.91,.71,.035))
green = material("Link indicators", (.025,.69,.23), glow=2)
white = material("Equipment label strips", (.68,.75,.77))
screen = material("Display surface", (.018,.065,.10), glow=.8)

def group(name):
    obj=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    return obj

def box(parent,name,xyz,size,mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    obj=bpy.context.object
    obj.name=name
    for vert in obj.data.vertices:
        for i in range(3):
            vert.co[i]*=size[i]
    obj.parent=parent
    obj.data.materials.append(mat)
    return obj

def cable(parent,name,coords,radius,mat):
    data=bpy.data.curves.new(name,'CURVE')
    data.dimensions='3D';data.bevel_depth=radius;data.bevel_resolution=2
    spline=data.splines.new('BEZIER');spline.bezier_points.add(len(coords)-1)
    for point,xyz in zip(spline.bezier_points,coords):
        point.co=Vector(xyz)
        point.handle_left_type=point.handle_right_type='AUTO'
    ob=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(ob);ob.parent=parent;ob.data.materials.append(mat)

operations=group("Operations Console")
box(operations,"Worktop",(0,0,.77),(1.47,.65,.065),desk)
for x in (-.63,.63):
    box(operations,"Desk leg",(x,.10,.39),(.075,.48,.78),steel)
box(operations,"Cable tray",(0,.25,.63),(1.23,.14,.12),steel)
for i,x in enumerate((-.34,.34),1):
    box(operations,"Monitor base",(x,.06,.817),(.25,.18,.028),steel)
    box(operations,"Monitor stand",(x,.095,.95),(.045,.065,.27),face)
    box(operations,"Monitor bezel",(x,.045,1.19),(.60,.055,.35),black)
    box(operations,f"Screen {i}",(x,.014,1.19),(.565,.004,.314),screen)
box(operations,"Keyboard",(0,-.20,.818),(.43,.145,.023),steel)
for row in range(4):
    for col in range(14):
        box(operations,"Key",(-.194+col*.03,-.246+row*.03,.832),(.024,.024,.006),black)
box(operations,"Mouse",(.36,-.19,.835),(.055,.10,.033),black)

patch=group("Network Patch Bay")
for x in (-.309,.309):
    for y in (-.22,.23):
        box(patch,"Rack upright",(x,y,1.06),(.048,.06,2.1),steel)
for z in (.055,2.08):
    box(patch,"Rack crossmember",(0,0,z),(.66,.54,.074),steel)
for z in (.34,.57,.80,1.03,1.26,1.49,1.72,1.94):
    box(patch,"Rack rail slot strip",(0,-.23,z),(.59,.021,.015),face)
for name,z in (("LC fibre enclosure",1.80),("PP-2 copper panel",1.56),("Horizontal cable manager",1.43),("Ethernet switch",1.22),("Service shelf",.86)):
    box(patch,name,(0,-.03,z),(.58,.34,.043 if name!="Horizontal cable manager" else .07),face if "manager" not in name else black)
for col in range(24):
    x=-.253+col*.022
    box(patch,"RJ45 coupling",(x,-.206,1.56),(.016,.012,.017),black)
    box(patch,"Copper switch port",(x,-.207,1.22),(.016,.012,.016),black)
    box(patch,"Port number strip",(x,-.212,1.579),(.015,.005,.006),white)
    if col%3==0:
        box(patch,"Link LED",(x,-.213,1.236),(.004,.004,.004),green)
for col in range(12):
    x=-.24+col*.044
    box(patch,"LC duplex adaptor",(x,-.207,1.80),(.032,.02,.017),blue)
for n,col in enumerate((2,4,6,8,11,15,18,21)):
    x=-.253+col*.022
    cable(patch,"Copper patch cord",[(x,-.217,1.56),(x,-.29,1.528),(x+(.014*n),-.32,1.37),(x,-.29,1.27),(x,-.217,1.22)],.005,blue)
for n in range(4):
    x=-.22+n*.047
    cable(patch,"LC patch jumper",[(x,-.22,1.80),(x,-.29,1.77),(-.25,-.31,1.69),(-.34,-.28,1.60),(-.34,-.02,1.51)],.003,yellow)
for x in (-.342,.342):
    box(patch,"Vertical cable manager",(x,-.14,1.05),(.045,.13,1.88),black)

# Batch by material within each asset, keeping the monitor faces individually addressable.
for parent in (operations,patch):
    batches={}
    for obj in list(parent.children):
        if obj.name.startswith("Screen "):
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        if obj.type=='CURVE':
            bpy.ops.object.convert(target='MESH')
            obj=bpy.context.object
        batches.setdefault(obj.data.materials[0].name,[]).append(obj)
    for name,objects in batches.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:
            bpy.ops.object.join()
        bpy.context.object.name=parent.name+" | "+name

bpy.ops.wm.save_as_mainfile(filepath=str(root/"assets-source"/"Wolfia Operations and Patching.blend"))
bpy.ops.export_scene.gltf(filepath=str(root/"dist/assets/wolfia-operations.glb"),export_format='GLB')
