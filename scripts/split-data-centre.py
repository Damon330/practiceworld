"""Build the indoor and on-demand exterior GLBs from the Blender export."""
import copy
import json
from pathlib import Path
import struct

ASSETS = Path(__file__).resolve().parents[1] / "dist" / "assets"
EXTERIOR = {"Site | Web Static", "Utility Yard | Web Static"}


def read_source():
    with (ASSETS / "wolfia-data-centre.glb").open("rb") as source:
        source.seek(12)
        size, kind = struct.unpack("<I4s", source.read(8))
        assert kind == b"JSON"
        document = json.loads(source.read(size))
        size, kind = struct.unpack("<I4s", source.read(8))
        assert kind == b"BIN\0"
        return document, source.read(size)


def remove_access_pedestals(source, binary, roots):
    """Clear the two original reader stands from the vestibule and its collision mesh."""
    nodes = source["nodes"]
    access = next(node for node in nodes if node["name"] == "Access | Web Static")
    mesh = source["meshes"][access["mesh"]]
    accessors = source["accessors"]
    views = source["bufferViews"]
    payload = bytearray(binary)
    pedestals = [(-14.215, -13.985, 6.02, 6.26), (-14.215, -13.985, 7.00, 7.24)]

    def within_pedestal(x, y, z, bounds):
        left, right, near, far = bounds
        return (left - .001 <= x <= right + .001 and
                -.001 <= y <= 1.061 and near - .001 <= z <= far + .001)

    def unpack_accessor(index, format_string):
        accessor = accessors[index]
        view = views[accessor["bufferView"]]
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", struct.calcsize(format_string))
        return [struct.unpack_from(format_string, payload, offset + i * stride)
                for i in range(accessor["count"])]

    removed_faces = 0
    for primitive in mesh["primitives"]:
        positions = unpack_accessor(primitive["attributes"]["POSITION"], "<3f")
        original = accessors[primitive["indices"]]
        fmt = {5123: "<H", 5125: "<I"}[original["componentType"]]
        indices = [index for index, in unpack_accessor(primitive["indices"], fmt)]
        kept = []
        for triangle in zip(*(iter(indices),) * 3):
            if any(all(within_pedestal(*positions[index], bounds) for index in triangle)
                   for bounds in pedestals):
                removed_faces += 1
            else:
                kept.extend(triangle)
        if not kept:
            primitive["removed"] = True
        elif len(kept) != len(indices):
            payload.extend(b"\0" * (-len(payload) % 4))
            packed = struct.pack(f"<{len(kept)}{fmt[-1]}", *kept)
            index_view = {"buffer": 0, "byteOffset": len(payload),
                          "byteLength": len(packed), "target": 34963}
            accessor = {"bufferView": len(views), "componentType": original["componentType"],
                        "count": len(kept), "type": "SCALAR"}
            views.append(index_view)
            primitive["indices"] = len(accessors)
            accessors.append(accessor)
            payload.extend(packed)
    assert removed_faces == 24, "Fixture geometry changed in the source export"
    mesh["primitives"] = [primitive for primitive in mesh["primitives"] if not primitive.get("removed")]

    collision = next(node["extras"] for node in nodes
                     if "Collision Bounds Y Up" in node.get("extras", {}))
    original = collision["Collision Bounds Y Up"]
    kept = []
    for box in zip(*(iter(original),) * 6):
        if any(within_pedestal(*box[:3], bounds) and within_pedestal(*box[3:], bounds)
               for bounds in pedestals):
            continue
        kept.extend(box)
    assert len(original) - len(kept) == 12, "Fixture collision changed in the source export"
    collision["Collision Bounds Y Up"] = kept
    source["buffers"][0]["byteLength"] = len(payload)
    return payload, [index for index in roots
                     if not nodes[index]["name"].startswith("Access | Reader Status Lamp")]


def write_zone(source, binary, name, roots):
    tables = ("nodes", "meshes", "accessors", "bufferViews", "materials",
              "textures", "images", "samplers")
    output = {"asset": source["asset"], "scene": 0,
              "extensionsUsed": source["extensionsUsed"]}
    indices = {table: {} for table in tables}
    payload = bytearray()
    for table in tables:
        output[table] = []

    def reference(owner, key, table):
        if key in owner:
            owner[key] = transfer(table, owner[key])

    def transfer(table, index):
        if index in indices[table]:
            return indices[table][index]
        destination = len(output[table])
        indices[table][index] = destination
        item = copy.deepcopy(source[table][index])
        output[table].append(item)
        if table == "nodes":
            reference(item, "mesh", "meshes")
            if "children" in item:
                item["children"] = [transfer("nodes", child) for child in item["children"]]
            reference(item.get("extras", {}), "Runtime LOD Mesh", "meshes")
            instances = item.get("extensions", {}).get("EXT_mesh_gpu_instancing", {})
            for key in instances.get("attributes", {}):
                reference(instances["attributes"], key, "accessors")
        elif table == "meshes":
            for primitive in item["primitives"]:
                reference(primitive, "indices", "accessors")
                reference(primitive, "material", "materials")
                for attributes in [primitive["attributes"], *primitive.get("targets", [])]:
                    for key in attributes:
                        reference(attributes, key, "accessors")
        elif table in ("accessors", "images"):
            reference(item, "bufferView", "bufferViews")
        elif table == "materials":
            for properties in (item, item.get("pbrMetallicRoughness", {})):
                for key, value in properties.items():
                    if key.endswith("Texture"):
                        reference(value, "index", "textures")
        elif table == "textures":
            reference(item, "source", "images")
            reference(item, "sampler", "samplers")
        elif table == "bufferViews":
            offset = item.get("byteOffset", 0)
            payload.extend(b"\0" * (-len(payload) % 4))
            item["byteOffset"] = len(payload)
            payload.extend(binary[offset:offset + item["byteLength"]])
        return destination

    output["scenes"] = [{"nodes": [transfer("nodes", node) for node in roots]}]
    output["buffers"] = [{"byteLength": len(payload)}]
    for table in tables:
        if not output[table]:
            del output[table]
    document = json.dumps(output, separators=(",", ":"), ensure_ascii=False).encode()
    document += b" " * (-len(document) % 4)
    payload.extend(b"\0" * (-len(payload) % 4))
    with (ASSETS / name).open("wb") as target:
        target.write(struct.pack("<4sII", b"glTF", 2, 28 + len(document) + len(payload)))
        target.write(struct.pack("<I4s", len(document), b"JSON"))
        target.write(document)
        target.write(struct.pack("<I4s", len(payload), b"BIN\0"))
        target.write(payload)


def main():
    source, binary = read_source()
    roots = source["scenes"][source["scene"]]["nodes"]
    outside = [index for index in roots if source["nodes"][index]["name"] in EXTERIOR]
    assert len(outside) == len(EXTERIOR), "Exterior meshes were renamed in the source export"
    write_zone(source, binary, "wolfia-data-centre-exterior.glb", outside)
    inside = [index for index in roots if index not in outside]
    revised_binary, inside = remove_access_pedestals(source, binary, inside)
    write_zone(source, revised_binary, "wolfia-data-centre-interior.glb", inside)


if __name__ == "__main__":
    main()
