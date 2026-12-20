using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR;
using UnityEngine.XR.Hands;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.XR;

public class QuestRig : MonoBehaviour
{
    public Transform head;
    public QuestHand left, right;
    public Material beam;
    public QuestTutor tutor;
    public QuestConsole console;
    public QuestFacility facility;
    public bool DesktopPreview {get;private set;}
    public const int Walls=1<<8, Controls=1<<9;
    readonly List<XRHandSubsystem> hands=new();
    readonly List<XRInputSubsystem> inputs=new();
    XRHandSubsystem tracking;
    Vector3 home;
    Quaternion heading;
    float elevation;
    bool turning, aiming, valid;
    Vector3 landing;
    LineRenderer line;
    GameObject ring;

    void Awake()
    {
        home=transform.position;
        heading=transform.rotation;
#if UNITY_EDITOR
        DesktopPreview=!Application.isBatchMode;
#endif
        if(DesktopPreview){
            head.localPosition=Vector3.up*1.63f;
            head.GetComponent<Camera>().fieldOfView=67;
        }
        else{
            var driver=head.gameObject.AddComponent<TrackedPoseDriver>();
            driver.positionInput=new InputActionProperty(new InputAction("Head position",InputActionType.Value,"<XRHMD>/centerEyePosition"));
            driver.rotationInput=new InputActionProperty(new InputAction("Head orientation",InputActionType.Value,"<XRHMD>/centerEyeRotation"));
            driver.trackingStateInput=new InputActionProperty(new InputAction("Head state",InputActionType.Value,"<XRHMD>/trackingState"));
        }
        left.Setup(this,true);
        right.Setup(this,false);
        facility=gameObject.AddComponent<QuestFacility>();
        facility.Init(this);
        console=gameObject.AddComponent<QuestConsole>();
        console.Init(this);
        line=gameObject.AddComponent<LineRenderer>();
        line.sharedMaterial=beam;
        line.widthMultiplier=.012f;
        line.enabled=false;
        ring=new GameObject("Landing");
        ring.transform.SetParent(transform,false);
        var circle=ring.AddComponent<LineRenderer>();
        circle.useWorldSpace=false;
        circle.sharedMaterial=beam;
        circle.loop=true;
        circle.widthMultiplier=.025f;
        circle.positionCount=36;
        for(int i=0;i<36;i++)circle.SetPosition(i,Quaternion.Euler(0,10*i,0)*Vector3.forward*.24f);
        ring.SetActive(false);
    }

    void Start()
    {
        if(DesktopPreview)return;
        SubsystemManager.GetSubsystems(inputs);
        foreach(var input in inputs)input.TrySetTrackingOriginMode(TrackingOriginModeFlags.Floor);
    }

    public static bool Clear(Vector3 feet)
    {
        feet.y=0;
        return Mathf.Abs(feet.x)<20.7f && Mathf.Abs(feet.z)<9.65f &&
            !Physics.CheckCapsule(feet+Vector3.up*.23f,feet+Vector3.up*1.62f,.20f,Walls|Controls);
    }

    void Strafe(Vector3 displacement)
    {
        if(Clear(head.position+displacement))transform.position+=displacement;
    }

    void Update()
    {
#if UNITY_EDITOR
        if(DesktopPreview){UpdateDesktop();return;}
#endif
        if(tracking==null||!tracking.running){
            SubsystemManager.GetSubsystems(hands);
            tracking=hands.Find(s=>s.running);
        }
        left.Tick(tracking);
        right.Tick(tracking);
        console.InputTick();
        var stick=right.Stick;
        var walking=left.Stick;
        if(left.ResetPressed){
            QuestPickup.ResetKit();
            transform.SetPositionAndRotation(home,heading);
            transform.position-=Vector3.ProjectOnPlane(head.position-home,Vector3.up);
            elevation=0;
        }
        if(!right.available){aiming=false;valid=false;}
        bool aim=right.Teleport;
        if(aim)Aim(right.ray);
        else if(aiming && valid && Clear(landing)){
            var delta=landing-head.position;
            delta.y=-elevation;
            transform.position+=delta;
            elevation=0;
        }
        aiming=aim;
        line.enabled=aim;
        ring.SetActive(aim&&valid);
        if(aim)return;
        if(Mathf.Abs(stick.x)<.35f)turning=false;
        if(!turning&&Mathf.Abs(stick.x)>.72f){
            transform.RotateAround(head.position,Vector3.up,Mathf.Sign(stick.x)*30);
            turning=true;
        }
        float dt=Mathf.Min(.05f,Time.deltaTime);
        var desired=Mathf.Clamp(elevation+(Mathf.Abs(stick.y)>.35f?stick.y:0)*dt,
            Mathf.Min(0,.24f-head.localPosition.y),1.45f);
        transform.position+=Vector3.up*(desired-elevation);
        elevation=desired;
        var move=Quaternion.Euler(0,head.eulerAngles.y,0)*new Vector3(walking.x,0,walking.y)*1.65f*dt;
        if(move.sqrMagnitude>0){
            Strafe(Vector3.right*move.x);
            Strafe(Vector3.forward*move.z);
        }
    }

#if UNITY_EDITOR
    float pitch;

    void UpdateDesktop()
    {
        var keys=Keyboard.current;
        var mouse=Mouse.current;
        if(keys==null||mouse==null)return;
        if(console.DesktopTyping){console.DesktopInput(keys);return;}
        if(mouse.rightButton.isPressed){
            var delta=mouse.delta.ReadValue()*.13f;
            transform.Rotate(0,delta.x,0);
            pitch=Mathf.Clamp(pitch-delta.y,-80,80);
            head.localRotation=Quaternion.Euler(pitch,0,0);
        }
        if(keys.rKey.wasPressedThisFrame){
            QuestPickup.ResetKit();
            transform.SetPositionAndRotation(home,heading);
            head.localRotation=Quaternion.identity;
            elevation=pitch=0;
        }
        float dt=Mathf.Min(Time.deltaTime,.05f);
        var walking=new Vector3(
            (keys.dKey.isPressed?1:0)-(keys.aKey.isPressed?1:0),0,
            (keys.wKey.isPressed?1:0)-(keys.sKey.isPressed?1:0));
        var move=transform.TransformDirection(Vector3.ClampMagnitude(walking,1))*1.85f*dt;
        Strafe(Vector3.right*move.x);
        Strafe(Vector3.forward*move.z);
        float offset=(keys.eKey.isPressed?1:0)-(keys.qKey.isPressed?1:0);
        float height=Mathf.Clamp(elevation+offset*dt,-1.3f,1.45f);
        transform.position+=Vector3.up*(height-elevation);
        elevation=height;

        var ray=new Ray(head.position,head.forward);
        bool aim=keys.spaceKey.isPressed;
        if(aim)Aim(ray);
        else if(aiming&&valid&&Clear(landing)){
            transform.position=new Vector3(landing.x,0,landing.z);
            elevation=0;
        }
        aiming=aim;
        line.enabled=aim;
        ring.SetActive(aim&&valid);
        if(!console.Open&&!aim)right.DesktopTick(ray,mouse.leftButton.wasPressedThisFrame,keys.gKey.isPressed,keys.gKey.wasPressedThisFrame);
        else if(!keys.gKey.isPressed)QuestPickup.Release(right,true);
        console.DesktopInput(keys);
    }
#endif

    void Aim(Ray ray)
    {
        valid=false;
        line.positionCount=41;
        line.SetPosition(0,ray.origin);
        Vector3 prev=ray.origin;
        for(int i=1;i<=40;i++){
            float t=i*.045f;
            var next=ray.origin+ray.direction*(6*t)-Vector3.up*(4.905f*t*t);
            bool floor=next.y<=.015f;
            if(floor)next=Vector3.Lerp(prev,next,Mathf.InverseLerp(prev.y,next.y,.015f));
            bool blocked=Physics.Linecast(prev,next,out var hit,Walls|Controls);
            line.SetPosition(i,blocked?hit.point:next);
            if(blocked||floor){
                line.positionCount=i+1;
                valid=!blocked&&Clear(next);
                landing=next;
                ring.transform.position=next;
                break;
            }
            prev=next;
        }
        line.startColor=line.endColor=valid?Color.cyan:Color.red;
    }
}
