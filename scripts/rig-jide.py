"""Blender 4.5, run in a separate background process:
blender -b --factory-startup -P scripts/rig-jide.py
To package edited shape keys without rebuilding the .blend:
blender -b "assets-source/Mr Jide - Facial Rig.blend" -P scripts/rig-jide.py -- --package
"""
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "dist/assets"
SOURCE = ASSETS / "quinn-worker.glb"
BLEND = ROOT / "assets-source/Mr Jide - Facial Rig.blend"
OUT = ASSETS / "quinn-face.glb"
BODY, HAIR, LASH, ORAL = "Ch17_Body", "Ch17_Hair", "Ch17_Eyelashes", "Jide_DentalArch"


def ease(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


def positions(vertices):
    # Quinn's Blender object space is cm. Sculpt in mm, up Y, forward Z.
    data = np.empty(len(vertices)*3, dtype=np.float32)
    vertices.foreach_get("co", data)
    return data.reshape(-1, 3)[:, [0, 2, 1]] * [10, 10, -10]


def local(xyz):
    return np.ascontiguousarray(xyz[:, [0, 2, 1]] * [.1, -.1, .1], dtype=np.float32)


def islands(mesh):
    # Keep each lash card together. Eye spheres have independent UV seams.
    roots = list(range(len(mesh.vertices)))

    def find(i):
        while roots[i] != i:
            roots[i] = roots[roots[i]]
            i = roots[i]
        return i

    known = {}
    for i, v in enumerate(mesh.vertices):
        point = tuple(round(a, 4) for a in v.co)
        roots[i] = known.setdefault(point, i)
    for edge in mesh.edges:
        a, b = edge.vertices
        roots[find(a)] = find(b)
    groups = {}
    for i in range(len(roots)):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def sculpt(obj):
    base = obj.shape_key_add(name="Basis", from_mix=False)
    xyz = positions(base.data)

    def shape(name, dx=0, dy=0, dz=0):
        key = obj.shape_key_add(name=name, from_mix=False)
        delta = np.broadcast_arrays(dx, dy, dz, x)[0:3]
        result = xyz + np.stack(delta, axis=1)
        key.data.foreach_set("co", local(result).ravel())
        # Drive the secondary geometry from the primary controls in Blender.
        if obj.name != BODY and name in bpy.data.objects[BODY].data.shape_keys.key_blocks:
            driver = key.driver_add("value").driver
            driver.type = "AVERAGE"
            var = driver.variables.new()
            var.targets[0].id_type = "KEY"
            var.targets[0].id = bpy.data.objects[BODY].data.shape_keys
            var.targets[0].data_path = f'key_blocks["{name}"].value'

    x, y, z = xyz.T
    side = np.sign(x)
    ax = abs(x)
    if obj.name == LASH:
        upper = np.zeros(len(x), dtype=bool)
        for card in islands(obj.data):
            upper[card] = np.mean(y[card]) > 1681.5
        lid = ease(14, 29, ax)*ease(54, 38, ax)
        drop = np.where(upper, -8.0, 2.2)*lid
        for suffix, mask in (("L", x > 0), ("R", x < 0)):
            shape("blink"+suffix, dy=drop*mask, dz=lid*mask*np.where(upper, -1.4, .25))
        shape("eyeSquint", dy=lid*np.where(upper, -1.2, 2.4))
        return

    # Separate the two lip loops even where the mouth bag folds in on itself.
    # The seam is duplicated at the UV cut. Both copies must move together.
    mx = x-.55
    width = abs(mx)
    seam = 1613.5 - .0069*np.minimum(width, 26)**2
    lower = ease(4, -5, y-seam)
    if obj.name == BODY:
        uv = np.zeros((len(x), 2))
        for loop, texel in zip(obj.data.loops, obj.data.uv_layers.active.data):
            uv[loop.vertex_index] = (texel.uv.x, 1-texel.uv.y)
        near = (width < 22.5) & (abs(y-seam) < 5.5) & (z > 120)
        outer = near & (uv[:, 0] < .95)
        halves = {tuple(xyz[i]): float(uv[i, 1] > .1956) for i in np.flatnonzero(outer)}
        for i in np.flatnonzero(near):
            lower[i] = halves.get(tuple(xyz[i]), lower[i])

    front = ease(68, 121, z)
    center = ease(23, 1, width)**.56
    lip = front*ease(40, 17, width)*ease(23, 8, abs(y-seam))
    chin = ease(1541, 1567, y)*ease(1645, 1600, y)*ease(81, 21, width)*ease(17, 114, z)
    # A hinge under the ear eases into more localized lip separation.
    split = ease(26, 4, abs(y-seam))*ease(105, 126, z)*ease(31, 18, width)
    jaw = chin*(1-split) + split*(.10 + lower*(.15+.75*center) - (1-lower)*.10*center)
    shape("jawOpen", dy=-17.5*jaw, dz=-jaw*np.clip((1642-y)*.096, 1.5, 9))
    shape("mouthFunnel", dx=-mx*.39*lip, dy=(1-2*lower)*1.65*center*lip,
          dz=(6.7+1.4*center)*lip)
    shape("mouthStretch", dx=mx*.245*lip, dy=lip*(1.1+2.9*(1-center)),
          dz=-lip*(1.9+1.2*(1-center)))
    shape("upperLift", dy=lip*(1-lower)*(1.9+2.1*center), dz=-.85*lip*(1-lower))
    shape("lipBite", dy=lip*center*(3.8-2.5*lower),
          dz=lip*center*(.8-7.4*lower))
    shape("lipPress", dy=lip*center*np.clip((seam-y)*.39, -3.1, 3.1),
          dz=lip*center*1.75)
    cheek = ease(38, 3, np.hypot(width-28, (y-1618)*.82))*ease(62, 120, z)
    shape("cheekSmile", dx=3.4*side*cheek, dy=8.4*cheek, dz=-2.8*cheek)
    if obj.name == HAIR:
        return

    eyes = np.zeros(len(x), dtype=bool)
    for piece in islands(obj.data):
        if len(piece) == 481 and np.min(y[piece]) > 1660:
            eyes[piece] = True
    assert sum(eyes) == 962
    # Small conjugate eye rotations. Positive values turn toward the actor's left/up.
    shape("gazeX", dx=(z-101)*.16*eyes, dz=-(x-side*33.2)*.16*eyes)
    shape("gazeY", dy=(z-101)*.12*eyes, dz=-(y-1683.4)*.12*eyes)
    for axis in ("gazeX", "gazeY"):
        obj.data.shape_keys.key_blocks[axis].slider_min = -1
    face = ease(98, 113, z)*(~eyes)
    brow = ease(4, 17, ax)*ease(68, 43, ax)*ease(1688, 1700, y)*ease(1730, 1708, y)*face
    shape("browKnit", dx=-3.6*side*brow*ease(54, 17, ax), dy=-4*brow*ease(51, 13, ax),
          dz=1.2*brow)
    # Close over the convex cornea with a lower resting crease at the outer canthus.
    mid = np.interp(ax, [16, 22, 32, 40, 50], [1681.4, 1681.9, 1682.4, 1681.7, 1680.6])
    cap = ease(14, 28, ax)*ease(53, 38, ax)
    close = 1681.4 - 2.7*cap
    upper = y > mid
    lid = face*ease(12, 21, ax)*ease(56, 45, ax)
    lid *= np.where(upper, ease(1700, 1687, y), ease(1664, 1677, y))
    fold = np.where(upper, np.maximum(close-y-.42*cap, -8.8*cap), np.minimum(close-y+.4*cap, 2.8*cap))
    for suffix, mask in (("L", x > 0), ("R", x < 0)):
        shape("blink"+suffix, dy=mask*fold*lid, dz=.92*cap*lid*mask)
        shape("browRaise"+suffix, dy=6.8*brow*mask, dz=.65*brow*mask)
    shape("eyeSquint", dy=cap*lid*np.where(upper, -1.3, 2.5), dz=.5*cap*lid)


def dental_arch(body):
    # One skinned draw call. Rounded incisors, recessed canines and a tinted tongue.
    verts, colors, triangles, jaw, tip = [], [], [], [], []

    def point(p, rgb, lower, lift=0):
        verts.append(p)
        colors.append([*rgb, 1])
        jaw.append(lower)
        tip.append(lift)

    def connect(start, rows, cols, reverse=True):
        for row in range(rows-1):
            for col in range(cols):
                a = start+row*cols+col
                b = start+row*cols+(col+1)%cols
                for tri in [(a, b, a+cols), (b, b+cols, a+cols)]:
                    triangles.append(tri[::-1] if reverse else tri)

    angles = np.arange(12)*np.pi/6
    for bottom in (False, True):
        for side in (-1, 1):
            offset = .055
            for i, size in enumerate([8.2, 6.6, 6.9] if not bottom else [5.6, 5.9, 6.3]):
                start = len(verts)
                for h, scale in [(0, .03), (.22, .83), (.7, .98), (2, 1), (7.5, .94), (9, .05)]:
                    for angle in angles:
                        cx, cz = np.cos(angle), np.sin(angle)
                        x = side*(offset + size/2 + scale*(size/2)*np.sign(cx)*abs(cx)**.54)
                        z = 125.3-.021*x*x-2.4*bottom + 2.2*scale*np.sign(cz)*abs(cz)**.66
                        y = (1611.1-h if bottom else 1611.9+h) + [.0, .52, -.1][i]
                        shade = (1-.48*bottom)*(1-.18*i)*(.7+.3*max(0, cz))*(1-.38*ease(2, 8, h))
                        point((x, y, z), np.array([.54, .47, .37])*shade, int(bottom))
                connect(start, 6, 12, (side > 0) != bottom)
                offset += size+.05
    start = len(verts)
    for phi in np.linspace(-1.57, 1.57, 11):
        for a in np.arange(24)*np.pi/12:
            x, y, z = 17*np.cos(phi)*np.cos(a), 1604+6*np.sin(phi), 109+13*np.cos(phi)*np.sin(a)
            point((x, y, z), (.17, .031, .032), .82, ease(103, 121, z)*ease(1598, 1608, y))
    connect(start, 11, 24)
    mesh = bpy.data.meshes.new(ORAL)
    mesh.from_pydata(local(np.array(verts)).tolist(), [], triangles)
    obj = bpy.data.objects.new(ORAL, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = body.parent
    obj.modifiers.new("Quinn", "ARMATURE").object = obj.parent
    obj.vertex_groups.new(name="head").add(list(range(len(verts))), 1, "REPLACE")
    col = mesh.color_attributes.new(name="Dental", type="FLOAT_COLOR", domain="POINT")
    col.data.foreach_set("color", np.array(colors, dtype=np.float32).ravel())
    mat = bpy.data.materials.new("Enamel and tongue")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new("ShaderNodeVertexColor")
    tex.layer_name = "Dental"
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    mesh.materials.append(mat)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj.shape_key_add(name="Basis")
    for name, weights, delta in [("jawOpen", jaw, [0, -14, -3.4]), ("tongueLift", tip, [0, 8.5, 3.9])]:
        key = obj.shape_key_add(name=name, from_mix=False)
        key.data.foreach_set("co", local(np.array(verts)+np.outer(weights, delta)).ravel())
    driver = mesh.shape_keys.key_blocks["jawOpen"].driver_add("value").driver
    driver.type = "AVERAGE"
    target = driver.variables.new().targets[0]
    target.id_type = "KEY"
    target.id = body.data.shape_keys
    target.data_path = 'key_blocks["jawOpen"].value'

def normals(xyz, triangles):
    a, b, c = xyz[triangles].transpose(1, 0, 2)
    area = np.cross(b-a, c-a)
    result = np.zeros_like(xyz)
    for corners in triangles.T:
        np.add.at(result, corners, area)
    return result / np.maximum(1e-12, np.linalg.norm(result, axis=1, keepdims=True))


def package():
    # Append Blender shape keys as sparse targets. Do not resample the action tracks,
    # re-encode the textures, weld UV borders or change the original skin weights.
    raw = SOURCE.read_bytes()
    size, = struct.unpack_from("<I", raw, 12)
    doc = json.loads(raw[20:20+size])
    data = bytearray(raw[28+size:])

    def view(values):
        data.extend(bytes(-len(data) % 4))
        info = dict(buffer=0, byteOffset=len(data), byteLength=values.nbytes)
        data.extend(values.tobytes())
        doc["bufferViews"].append(info)
        return len(doc["bufferViews"])-1

    def accessor(values, bounds=False, sparse=False, integer=False):
        values = np.asarray(values, dtype="<u2" if integer else "<f4")
        kind = "SCALAR" if values.ndim == 1 else f"VEC{values.shape[1]}"
        info = dict(count=len(values), type=kind, componentType=5123 if integer else 5126)
        if sparse:
            values[np.abs(values) < 1e-7] = 0
            ix = np.flatnonzero(values.any(axis=1)).astype("<u2")
            if len(ix):
                info["sparse"] = dict(count=len(ix), indices=dict(bufferView=view(ix), componentType=5123),
                                      values=dict(bufferView=view(values[ix])))
        else:
            info["bufferView"] = view(values)
        if bounds:
            info.update(min=values.min(axis=0).tolist(), max=values.max(axis=0).tolist())
        doc["accessors"].append(info)
        return len(doc["accessors"])-1

    nodes = {node["name"]: node for node in doc["nodes"]}
    for name in [BODY, HAIR, LASH, ORAL]:
        obj = bpy.data.objects[name]
        keys = obj.data.shape_keys.key_blocks
        xyz = positions(keys[0].data)/1000
        triangles = np.array([p.vertices[:] for p in obj.data.polygons])
        normal = normals(xyz, triangles)
        if name == ORAL:
            n = len(xyz)
            joints = np.zeros((n, 4), dtype=np.uint16)
            joints[:, 0] = doc["skins"][0]["joints"].index(doc["nodes"].index(nodes["head"]))
            colors = np.array([c.color[:] for c in obj.data.color_attributes["Dental"].data])
            attributes = dict(POSITION=accessor(xyz, True), NORMAL=accessor(normal), COLOR_0=accessor(colors),
                              JOINTS_0=accessor(joints, integer=True), WEIGHTS_0=accessor(np.tile([1, 0, 0, 0], (n, 1))))
            prim = dict(attributes=attributes, material=len(doc["materials"]), indices=accessor(triangles.flatten(), integer=True))
            doc["materials"].append(dict(name="Jide oral", doubleSided=True,
                                         pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.63)))
            mesh = dict(name=name, primitives=[prim])
            nodes["Quinn"]["children"].append(len(doc["nodes"]))
            doc["nodes"].append(dict(name=name, mesh=len(doc["meshes"]), skin=0))
            doc["meshes"].append(mesh)
        else:
            mesh = doc["meshes"][nodes[name]["mesh"]]
            prim = mesh["primitives"][0]
            pos = doc["accessors"][prim["attributes"]["POSITION"]]
            offset = doc["bufferViews"][pos["bufferView"]].get("byteOffset", 0)+pos.get("byteOffset", 0)
            original = np.frombuffer(raw, dtype="<f4", offset=28+size+offset, count=pos["count"]*3)
            drift = np.max(abs(xyz-original.reshape(-1, 3)))
            assert drift < 1e-5, f"Unexpected vertex order on {name}: {drift} m drift"
        mesh["extras"] = dict(targetNames=[k.name for k in keys[1:]])
        mesh["weights"] = [0]*(len(keys)-1)
        prim["targets"] = []
        for key in keys[1:]:
            shaped = positions(key.data)/1000
            delta = shaped-xyz
            delta[np.abs(delta) < 3e-7] = 0
            assert np.isfinite(delta).all() and np.max(abs(delta)) < .026, key.name
            target = dict(POSITION=accessor(delta, True, sparse=True))
            if name == BODY:
                diff = normals(xyz+delta, triangles)-normal
                diff[np.abs(diff) < .0001] = 0
                target["NORMAL"] = accessor(diff, sparse=True)
            prim["targets"].append(target)
        print(name, mesh["extras"]["targetNames"])
    data.extend(bytes(-len(data) % 4))
    doc["buffers"][0]["byteLength"] = len(data)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" "*(-len(header) % 4)
    payload = struct.pack("<4sIII4s", b"glTF", 2, 28+len(data)+len(header), len(header), b"JSON")
    OUT.write_bytes(payload+header+struct.pack("<I4s", len(data), b"BIN\0")+data)
    print("Exported", OUT, OUT.stat().st_size)


if "--package" not in sys.argv:
    if not bpy.app.background:
        raise RuntimeError("Build this copy in an isolated background Blender process")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE), merge_vertices=False)
    body = bpy.data.objects[BODY]
    for name in (BODY, HAIR, LASH):
        sculpt(bpy.data.objects[name])
    dental_arch(body)
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    body.parent.show_in_front = False
    bpy.context.view_layer.objects.active = body
    body.active_shape_key_index = 1
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_rotation = Quaternion((1, 0, 0), np.pi/2)
            space.region_3d.view_distance = .42
            space.region_3d.view_location = (0, -.11, 1.655)
            space.overlay.show_overlays = False
            space.shading.color_type = "TEXTURE"
        if area.type == "PROPERTIES":
            area.spaces.active.context = "DATA"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
package()

