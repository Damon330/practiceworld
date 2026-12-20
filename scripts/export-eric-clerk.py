"""Run in Blender with Eric's source blend open."""
from pathlib import Path
import bpy
import math
from mathutils import Quaternion

root=Path.cwd()
source=Path.home()/"Downloads"/"New folder (5)"
scene=bpy.context.scene
rig=next(obj for obj in scene.objects if obj.type=="ARMATURE")
rig.name="Eric"
original_ids=set(scene.objects)
for image in bpy.data.images:
    if max(image.size)>2048:
        ratio=2048/max(image.size)
        image.scale(*(round(n*ratio) for n in image.size))
        image.pack()

aliases={"hip":"pelvis","neck":"neck_02","spine_02":"spine_03","spine_03":"spine_05"}
for side in ("l","r"):
    aliases.update({f"{a}_{side}":f"{b}_{side}" for a,b in
                    (("shoulder","clavicle"),("upperleg","thigh"),("lowerleg","calf"))})

def heading(armature):
    bones=armature.data.bones
    direction=bones["ball_l"].head_local-bones["foot_l"].head_local
    return math.atan2(direction.y,direction.x)

target_heading=heading(rig)
clips=[]
directions=("Fwd","Fwd_Right","Right","Bwd_Right","Bwd","Bwd_Left","Left","Fwd_Left")
for label,filename in [("Idle","MM_Idle.FBX")]+[(f"Walk_{d}",f"MF_Unarmed_Walk_{d}.FBX") for d in directions]:
    bpy.ops.import_scene.fbx(filepath=str(source/filename))
    imported=[obj for obj in scene.objects if obj not in original_ids]
    driver=next(obj for obj in imported if obj.type=="ARMATURE")
    action=driver.animation_data.action
    start,end=map(round,action.frame_range)
    align=Quaternion((0,0,1),target_heading-heading(driver))
    mapping={b.name:aliases.get(b.name,b.name) for b in rig.pose.bones}
    mapping={key:value for key,value in mapping.items() if value in driver.pose.bones}
    assert len(mapping)>45 and end>start
    rest={bone.name:bone.matrix_local.to_quaternion() for bone in rig.data.bones}
    driver_rest={bone.name:bone.matrix_local.to_quaternion().inverted() for bone in driver.data.bones}
    rig.animation_data_create()
    clip=bpy.data.actions.new(label)
    rig.animation_data.action=clip
    previous={}
    for frame in range(start,end+1):
        scene.frame_set(frame)
        rotations={}
        for bone in rig.pose.bones:
            name=bone.name
            parent=bone.parent
            basis=rotations[parent.name] @ rest[parent.name].inverted() @ rest[name] if parent else rest[name]
            if name in mapping:
                other=mapping[name]
                delta=align @ driver.pose.bones[other].matrix.to_quaternion() @ driver_rest[other] @ align.inverted()
                desired=delta @ rest[name]
                rotation=basis.inverted() @ desired
                rotation.normalize()
                if name in previous:rotation.make_compatible(previous[name])
                previous[name]=rotation.copy()
                bone.rotation_mode="QUATERNION"
                bone.rotation_quaternion=rotation
                bone.keyframe_insert("rotation_quaternion",frame=frame-start+1,group=name)
                rotations[name]=desired
            else:
                rotations[name]=basis
    clips.append(clip)
    rig.animation_data.action=None
    for obj in imported:bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.actions.remove(action)
    print("RETARGETED",label,len(mapping),end-start+1,flush=True)

for clip in clips:
    track=rig.animation_data.nla_tracks.new()
    track.name=clip.name
    track.strips.new(clip.name,1,clip)
rig.rotation_euler.z+=-math.pi/2-target_heading
scene.render.fps=30
scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(root/"dist/assets/eric-clerk.glb"),export_format="GLB",
    export_jpeg_quality=86,export_animations=True,export_animation_mode="NLA_TRACKS",export_yup=True)
