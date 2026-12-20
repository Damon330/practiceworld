using System;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.XR.Hands;

public class QuestHand : MonoBehaviour
{
    public Transform model;
    public bool available {get;private set;}
    public Ray ray {get;private set;}
    public Vector2 Stick=>controller?stick.ReadValue<Vector2>():Vector2.zero;
    public bool ResetPressed=>controller&&reset.WasPressedThisFrame();
    public bool PrimaryPressed=>controller&&teleport.WasPressedThisFrame();
    public bool SecondaryReleased=>controller&&reset.WasReleasedThisFrame();
    public bool TriggerPressed=>controller&&trigger.WasPressedThisFrame();
    public bool StickPressed=>controller&&stickClick.WasPressedThisFrame();
    public bool Teleport=>available&&(controller?teleport.IsPressed():middlePinch);
    QuestRig rig;
    bool left, controller, down, gripDown, middlePinch;
    QuestUsePoint lastUtility;
    InputActionMap map;
    InputAction tracked,position,rotation,trigger,grip,stick,stickClick,teleport,reset;
    readonly Collider[] contacts=new Collider[32];
    PracticeControl last;
    float next;
    Transform[] bones;
    Vector3[] rest;
    Quaternion[] bind;
    readonly Pose[] poses=new Pose[25];
    LineRenderer laser;
    float squeeze,press;

    public void Setup(QuestRig owner,bool isLeft)
    {
        rig=owner;left=isLeft;
        var prefix=left?"<XRController>{LeftHand}/":"<XRController>{RightHand}/";
        map=new InputActionMap(left?"Left":"Right");
        InputAction Read(string path)=>map.AddAction(path,InputActionType.Value,prefix+path);
        tracked=Read("isTracked");position=Read("pointerPosition");rotation=Read("pointerRotation");
        trigger=Read("trigger");grip=Read("grip");stick=Read("thumbstick");
        stickClick=Read("thumbstickClicked");
        teleport=Read("primaryButton");reset=Read("secondaryButton");
        map.Enable();
        laser=gameObject.AddComponent<LineRenderer>();
        laser.sharedMaterial=owner.beam;
        laser.widthMultiplier=.004f;laser.positionCount=2;
        var all=model.GetComponentsInChildren<Transform>(true);
        var names=new System.Collections.Generic.List<string>{"wrist"};
        foreach(var digit in new[]{"thumb","index-finger","middle-finger","ring-finger","pinky-finger"})
            foreach(var part in new[]{"metacarpal","phalanx-proximal","phalanx-intermediate","phalanx-distal","tip"})
                if(digit!="thumb"||part!="phalanx-intermediate")names.Add(digit+"-"+part);
        bones=names.Select(n=>all.Single(b=>b.name==n)).ToArray();
        rest=bones.Select(b=>model.InverseTransformPoint(b.position)).ToArray();
        bind=bones.Select(b=>Quaternion.Inverse(model.rotation)*b.rotation).ToArray();
        foreach(var r in model.GetComponentsInChildren<SkinnedMeshRenderer>())r.updateWhenOffscreen=true;
        model.gameObject.SetActive(false);
    }

    void OnDestroy()=>map?.Dispose();

#if UNITY_EDITOR
    public void DesktopTick(Ray pointer,bool press,bool gripHeld,bool gripPressed)
    {
        ray=pointer;
        bool carrying=QuestPickup.Handle(this,gripHeld,gripPressed);
        if(!press||!Physics.Raycast(ray,out var hit,2.25f,QuestRig.Walls|QuestRig.Controls))return;
        var utility=hit.collider.GetComponentInParent<QuestUsePoint>();
        if(utility&&(!carrying||utility.AllowCarrying))utility.Use();
        else if(!carrying)hit.collider.GetComponentInParent<PracticeControl>()?.TryUse();
    }
#endif

    bool ReadHand(XRHand hand)
    {
        if(!hand.isTracked)return false;
        for(int i=0;i<25;i++){
            var id=i==0?XRHandJointID.Wrist:(XRHandJointID)((int)XRHandJointID.ThumbMetacarpal+i-1);
            if(!hand.GetJoint(id).TryGetPose(out poses[i]))return false;
        }
        var basis=Quaternion.Euler(0,180,0);
        for(int i=0;i<25;i++)
            bones[i].SetPositionAndRotation(rig.transform.TransformPoint(poses[i].position),rig.transform.rotation*poses[i].rotation*basis);
        return true;
    }

    void ControllerPose()
    {
        var q=rig.transform.rotation*rotation.ReadValue<Quaternion>();
        var origin=rig.transform.TransformPoint(position.ReadValue<Vector3>());
        ray=new Ray(origin,q*Vector3.forward);
        int sign=left?1:-1;
        // glTFast mirrors X, while OpenXR poses mirror Z.
        var align=q*Quaternion.LookRotation(Vector3.left*sign,Vector3.back);
        var anchor=ray.GetPoint(.105f)-align*rest[9];
        float k=1-Mathf.Exp(-22*Time.deltaTime);
        squeeze=Mathf.Lerp(squeeze,grip.ReadValue<float>(),k);
        press=Mathf.Lerp(press,trigger.ReadValue<float>(),k);
        for(int i=0;i<25;i++)bones[i].SetPositionAndRotation(anchor+align*rest[i],align*bind[i]);
        for(int digit=0;digit<5;digit++){
            int first=digit==0?2:6+5*(digit-1);
            float amount=digit==1?press:squeeze;
            var curl=Quaternion.identity;
            var axis=digit==0?new Vector3(-.75f,.65f*sign,0).normalized:Vector3.back*sign;
            for(int j=0;j<(digit==0?2:3);j++){
                int i=first+j;
                float angle=digit==0?30:(j==0?70:j==1?83:47);
                curl*=Quaternion.AngleAxis(amount*angle,axis);
                bones[i].rotation=align*curl*bind[i];
                bones[i+1].SetPositionAndRotation(bones[i].position+align*(curl*(rest[i+1]-rest[i])),align*curl*bind[i+1]);
            }
        }
    }

    public void Tick(XRHandSubsystem tracking)
    {
        var orientation=rotation.ReadValue<Quaternion>();
        controller=tracked.IsPressed() && Quaternion.Dot(orientation,orientation)>.5f;
        available=controller || tracking!=null && ReadHand(left?tracking.leftHand:tracking.rightHand);
        model.gameObject.SetActive(available);
        laser.enabled=false;
        if(!available){QuestPickup.Release(this,false);down=gripDown=false;last=null;lastUtility=null;middlePinch=false;return;}
        if(controller)ControllerPose();
        var tip=bones[9].position;
        if(!controller)ray=new Ray(tip,(tip-bones[6].position).normalized);
        middlePinch=!controller&&Vector3.Distance(bones[4].position,bones[14].position)<(middlePinch?.038f:.024f);
        bool gripping=controller&&grip.IsPressed();
        bool held=controller?trigger.IsPressed():
            Vector3.Distance(tip,bones[4].position)<(down?.043f:.027f);
        int count=Physics.OverlapSphereNonAlloc(tip,.021f,contacts,QuestRig.Controls);
        PracticeControl near=null;
        QuestUsePoint utilityNear=null;
        float best=float.MaxValue;
        for(int i=0;i<count;i++){
            var c=contacts[i].GetComponentInParent<PracticeControl>();
            if(!utilityNear)utilityNear=contacts[i].GetComponentInParent<QuestUsePoint>();
            if(!c)continue;
            var score=(contacts[i].ClosestPoint(tip)-tip).sqrMagnitude+(c.kind=="button"?0:.001f);
            if(score<best){best=score;near=c;}
        }
        var target=near;
        var utility=utilityNear;
        if(!target&&!utility&&Physics.Raycast(ray,out var hit,2.25f,QuestRig.Controls)){
            target=hit.collider.GetComponentInParent<PracticeControl>();
            utility=hit.collider.GetComponentInParent<QuestUsePoint>();
            laser.enabled=!rig.right.Teleport;
            laser.SetPosition(0,ray.origin);laser.SetPosition(1,hit.point);
        }
        bool poke=near&&near.kind=="button"&&near!=last;
        bool carrying=QuestPickup.Handle(this,controller?gripping:held,controller?!gripDown:!down);
        if(!rig.console.Open&&!rig.right.Teleport&&Time.time>next){
            if(utility&&(!carrying||utility.AllowCarrying)&&(utilityNear&&utilityNear!=lastUtility||held&&!down)){
                if(utility.Use())next=Time.time+.28f;
            }else if(!carrying&&target&&(poke||held&&!down||gripping&&!gripDown)){
                if(target.TryUse())next=Time.time+.28f;
            }
        }
        last=near;lastUtility=utilityNear;down=held;gripDown=gripping;
    }
}
