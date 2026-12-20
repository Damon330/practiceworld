"""Build the Wolfia inspection bag in Blender and export the browser model."""
from pathlib import Path
from math import cos, pi, sin
import os
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness=.55, metal=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    return mat


shell = material("Charcoal woven canvas", (.032, .039, .046), .85)
panel = material("Warm graphite pocket fabric", (.106, .080, .062), .88)
binding = material("Black nylon binding", (.012, .016, .022), .78)
webbing = material("Grey webbing", (.115, .137, .153), .88)
thread = material("Light grey stitching", (.245, .266, .269), .93)
rubber = material("Moulded rubber", (.017, .021, .026), .63)
alloy = material("Satin alloy", (.36, .42, .46), .34, .70)
dark_metal = material("Black oxide hardware", (.079, .096, .114), .39, .72)
amber = material("Signal amber", (.96, .33, .025), .36)
blue = material("Tester blue", (.035, .24, .57), .40)
teal = material("Tool grip teal", (.018, .40, .34), .40)
ivory = material("Off-white print", (.81, .82, .72), .56)
display = material("Blue tester display", (.070, .25, .34), .22)


def add_fabric_normal(materials):
    tile = bpy.data.images.new("Woven canvas normal", 64, 64, alpha=False)
    tile.colorspace_settings.name = "Non-Color"
    pixels = []
    for y in range(64):
        for x in range(64):
            warp = cos(x * pi / 4) * sin(y * pi / 8)
            weft = cos(y * pi / 4) * sin(x * pi / 8)
            pixels.extend((.5 + warp * .15, .5 + weft * .15, .975, 1))
    tile.pixels.foreach_set(pixels)
    tile.pack()
    for mat in materials:
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        uv = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (5, 5, 1)
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = tile
        normal = nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = .42
        links.new(uv.outputs["UV"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], texture.inputs["Vector"])
        links.new(texture.outputs["Color"], normal.inputs["Color"])
        links.new(normal.outputs["Normal"], nodes.get("Principled BSDF").inputs["Normal"])


add_fabric_normal((shell, panel, webbing))

asset = bpy.data.collections.new("Service kit")
bpy.context.scene.collection.children.link(asset)
parts = []


def register(obj, name, mat):
    obj.name = name
    obj.data.materials.append(mat)
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    asset.objects.link(obj)
    parts.append(obj)
    return obj


def box(name, at, size, mat, bevel=.003, tilt=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.x = tilt
    if bevel:
        modifier = obj.modifiers.new("Rounded edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 3
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return register(obj, name, mat)


def rod(name, start, end, radius, mat, sides=12):
    start, end = Vector(start), Vector(end)
    delta = end - start
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius,
                                      depth=delta.length, location=(start + end) / 2)
    obj = bpy.context.object
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    return register(obj, name, mat)


def piping(name, coordinates, thickness, mat, closed=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = thickness
    curve.bevel_resolution = 2
    curve.resolution_u = 7
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(coordinates) - 1)
    for point, xyz in zip(spline.bezier_points, coordinates):
        point.co = xyz
        point.handle_left_type = point.handle_right_type = "AUTO"
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve)
    asset.objects.link(obj)
    return register(obj, name, mat)


def label(name, value, at, size, mat):
    font = bpy.data.curves.new(name, "FONT")
    font.body, font.size, font.align_x = value, size, "CENTER"
    obj = bpy.data.objects.new(name, font)
    obj.location = at
    obj.rotation_euler.x = pi / 2
    asset.objects.link(obj)
    return register(obj, name, mat)


# Base and canvas shell. The origin sits on the stand or floor.
box("Moulded tray", (0, .009, .027), (.442, .286, .054), rubber, .013)
box("Tray lip", (0, .009, .056), (.441, .284, .017), binding, .006)
box("Padded centre divider", (0, .028, .170), (.392, .107, .247), shell, .030)
box("Rear tool compartment", (0, .099, .173), (.402, .096, .234), shell, .025)
box("Rear fabric insert", (0, .142, .167), (.315, .034, .168), panel, .014)
for side in (-1, 1):
    x = side * .198
    box("Reinforced gusset", (x, -.008, .159), (.037, .237, .207), shell, .014)
    box("Gusset fabric insert", (x + side * .018, .006, .151), (.010, .154, .158), panel, .004)
    box("Gusset reinforced strap", (x + side * .025, -.025, .148), (.006, .044, .153), webbing, .002)
    for z in (.095, .207):
        rod("Strap rivet", (x + side * .027, -.025, z),
            (x + side * .031, -.025, z), .006, alloy)

# Open face, pocket inserts and visible webbing.
box("Front pocket backing", (0, -.054, .171), (.360, .035, .195), panel, .013)
front_outline = [(-.189, -.105, .084), (-.191, -.101, .201),
                 (-.164, -.071, .275), (0, -.070, .286),
                 (.164, -.071, .275), (.191, -.101, .201), (.189, -.105, .084)]
piping("Front heavy zipper binding", front_outline, .006, binding)
piping("Front zipper coil", [(x, y-.004, z) for x, y, z in front_outline], .002, alloy)
box("Pocket reinforcement strip", (0, -.081, .214), (.328, .010, .020), webbing, .003)

# Tools sit behind the pocket mouths so the grips remain easy to read.
box("Cable tester rubber sleeve", (-.120, -.099, .168), (.061, .039, .152), rubber, .008, -.12)
box("Cable tester blue shell", (-.120, -.120, .177), (.048, .015, .128), blue, .005, -.12)
box("Tester screen bezel", (-.120, -.135, .211), (.037, .006, .034), binding, .003)
box("Tester LCD", (-.120, -.139, .211), (.030, .003, .026), display, .001)
for x in (-.132, -.120, -.108):
    box("Tester key", (x, -.137, .178), (.008, .004, .008), ivory, .002)
for x, offset, mat in [(-.058, .003, amber), (-.021, .030, teal)]:
    rod("Driver shank", (x, -.105, .119+offset), (x, -.105, .184+offset), .004, alloy)
    box("Rounded driver grip", (x, -.105, .216+offset), (.025, .027, .070), mat, .009)
    for z in (.201, .214, .227):
        box("Driver grip rib", (x, -.120, z+offset), (.018, .003, .003), rubber, .001)
for side in (-1, 1):
    x = .043 + side * .014
    piping("Shaped plier handle", [(x+side*.016, -.114, .139),
                                 (x, -.114, .172), (.043, -.112, .198)], .007, teal)
    box("Plier jaw", (.043+side*.008, -.111, .210), (.012, .012, .032), alloy, .003)
rod("Plier pivot", (.043, -.120, .195), (.043, -.101, .195), .009, dark_metal)
rod("Inspection torch body", (.116, -.108, .117), (.116, -.108, .231), .017, dark_metal)
rod("Torch ribbed head", (.116, -.108, .218), (.116, -.108, .244), .022, rubber, 16)
rod("Torch head lens", (.116, -.108, .243), (.116, -.108, .247), .015, alloy, 16)
rod("Torch accent collar", (.116, -.108, .213), (.116, -.108, .219), .018, amber)

for x, width, height in [(-.121, .077, .096), (-.047, .061, .081),
                         (.026, .077, .094), (.108, .076, .086)]:
    box("Open-mouth tool pocket", (x, -.128, .080+height/2), (width, .034, height), panel, .007)
    box("Pocket mouth binding", (x, -.145, .079+height), (width, .011, .013), webbing, .003)
    for side in (-1, 1):
        seam = x + side*(width/2-.006)
        for z in (.097, .107, .117, .127, .137, .147):
            box("Pocket stitching", (seam, -.146, z), (.0021, .002, .004), thread, .0005)

# The fold-down flap leans forward and clears the tray while open.
angle = -.34
box("Open padded access flap", (0, -.206, .094), (.372, .211, .026), shell, .015, angle)
box("Flap lining inset", (0, -.202, .108), (.323, .163, .010), panel, .010, angle)
piping("Flap edge binding", [(-.175, -.113, .077), (-.180, -.239, .121),
                            (-.150, -.304, .144), (0, -.309, .146),
                            (.150, -.304, .144), (.180, -.239, .121), (.175, -.113, .077)],
       .004, binding)
for x in (-.151, .151):
    box("Zip pull", (x, -.143, .087), (.013, .007, .025), dark_metal, .002, -.27)
    rod("Flap snap", (x, -.268, .128), (x, -.268, .134), .007, alloy)

# Handle, anchors, rubber grip, and original Wolfia identity.
for side in (-1, 1):
    x = side * .123
    box("Handle mounting cleat", (x, .005, .277), (.054, .041, .045), dark_metal, .009)
    for z in (.266, .287):
        rod("Handle fastener", (x, -.018, z), (x, -.022, z), .005, alloy)
piping("Formed carrying handle", [(-.126, .005, .279), (-.108, .005, .331),
                                (-.069, .005, .363), (0, .005, .371),
                                (.069, .005, .363), (.108, .005, .331), (.126, .005, .279)],
       .0105, alloy)
piping("Rubber handle overmould", [(-.074, .004, .360), (-.052, .004, .369),
                                 (0, .004, .372), (.052, .004, .369), (.074, .004, .360)],
       .015, rubber)
for step in range(-3, 4):
    x=step*.016
    z=.372-.006*(abs(step)/3)**2
    rod("Handle grip rib", (x-.0015, .004, z), (x+.0015, .004, z), .0155, binding, 12)
box("Woven identity patch", (.062, -.089, .258), (.111, .006, .030), binding, .004)
box("Identity accent", (.019, -.093, .258), (.006, .002, .018), amber, .001)
label("Wolfia wordmark", "WOLFIA", (.066, -.093, .254), .014, ivory)

# Keep the Blender source editable. Batch the web export by material.
source = ROOT / "assets-source" / "Wolfia Service Kit.blend"
bpy.context.preferences.filepaths.save_version = 0
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_location = (0, -.035, .17)
            space.region_3d.view_rotation = Vector((-.66, .925, -.39)).to_track_quat("-Z", "Y")
            space.region_3d.view_distance = .80
            space.region_3d.view_perspective = "ORTHO"
            space.shading.color_type = "MATERIAL"
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(source))
groups = {}
for obj in parts:
    material_name = obj.data.materials[0].name
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    converted = bpy.context.object
    groups.setdefault(material_name, []).append(converted)
    converted.select_set(False)
for name, group in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in group:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    if len(group) > 1:
        bpy.ops.object.join()
    bpy.context.object.name = name
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(ROOT / "dist" / "assets" / "wolfia-service-kit.glb"),
                          export_format="GLB", use_selection=True, export_apply=True)

if "--preview" in sys.argv:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 22
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1000, 800
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.20,.23,.27,1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .40
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(material("Backdrop", (.07, .094, .109), .92))
    for name, pos, energy, size in [
        ("Key", (.52, -.55, .85), 27, .60), ("Fill", (-.70, -.31, .42), 16, .65),
        ("Rim", (.03, .54, .70), 31, .52)
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy, data.shape, data.size = energy, "DISK", size
        light = bpy.data.objects.new(name, data)
        scene.collection.objects.link(light)
        light.location = pos
        light.rotation_euler = (Vector((0, 0, .16))-light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.camera_add(location=(.66, -.96, .56))
    camera = bpy.context.object
    camera.rotation_euler = (Vector((0, -.035, .17))-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = .70
    scene.camera = camera
    scene.render.filepath = str(Path(os.environ["TEMP"]) / "wolfia-service-kit-preview.png")
    bpy.ops.render.render(write_still=True)
