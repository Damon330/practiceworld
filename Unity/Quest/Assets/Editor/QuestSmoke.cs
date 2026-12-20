using System;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.XR.OpenXR.Features.Interactions;

// Simulate Touch input using Unity's real OpenXR device layout, without a headset.
[Unity.Scripting.LifecycleManagement.NoAutoStaticsCleanup]
public static class QuestSmoke
{
    const string Key="PW.QuestTest";
    static double start;
    static int frame;
    static QuestRig rig;
    static Vector3 spawn;
    static Vector3 beforeTeleport;
    static PracticeControl door;
    static OculusTouchControllerProfile.OculusTouchController left,right;
    static bool failed;

    public static void Run()
    {
        if(!Application.isBatchMode)throw new InvalidOperationException();
        EditorSceneManager.OpenScene("Assets/QuestDataCentre.unity");
        SessionState.SetBool(Key,true);
        Resume();
        EditorApplication.EnterPlaymode();
    }

    [InitializeOnLoadMethod]
    static void Resume()
    {
        if(!Application.isBatchMode||!SessionState.GetBool(Key,false))return;
        start=EditorApplication.timeSinceStartup;
        EditorApplication.update-=Check;
        EditorApplication.update+=Check;
        Application.logMessageReceived-=Message;
        Application.logMessageReceived+=Message;
    }
    static void Message(string msg,string trace,LogType type)
    {
        if(type==LogType.Exception && trace.Contains("Quest"))failed=true;
    }
    static void Assert(bool ok,string why)
    {
        if(!ok)throw new InvalidOperationException(why);
    }
    static OculusTouchControllerProfile.OculusTouchController Device(bool isLeft)
    {
        var controller=InputSystem.AddDevice<OculusTouchControllerProfile.OculusTouchController>();
        InputSystem.SetDeviceUsage(controller,isLeft?CommonUsages.LeftHand:CommonUsages.RightHand);
        using(StateEvent.From(controller,out var evt)){
            controller.pointerPosition.WriteValueIntoEvent(new Vector3(isLeft?-.22f:.22f,1.3f,.35f),evt);
            controller.pointerRotation.WriteValueIntoEvent(Quaternion.Euler(48,0,0),evt);
            controller.isTracked.WriteValueIntoEvent(1f,evt);
            InputSystem.QueueEvent(evt);
        }
        return controller;
    }
    static void Button(UnityEngine.InputSystem.Controls.ButtonControl control,float value)
    {
        // Editor updates can see the separate editor device buffer. Modify the game
        // buffer only, keeping the tracked pose intact when a face button changes.
        void Apply(){
            if(InputState.currentUpdateType!=InputUpdateType.Dynamic)return;
            InputSystem.onAfterUpdate-=Apply;
            using(StateEvent.From(control.device,out var evt)){
                control.WriteValueIntoEvent(value,evt);
                InputSystem.QueueEvent(evt);
            }
        }
        InputSystem.onAfterUpdate+=Apply;
    }
    static void Check()
    {
        try{
            Assert(EditorApplication.timeSinceStartup-start<100,"Timeout");
            if(!Application.isPlaying||Time.frameCount<3)return;
            Assert(!failed,"Quest runtime exception");
            if(frame==0){
                rig=UnityEngine.Object.FindAnyObjectByType<QuestRig>();
                Assert(rig.tutor&&rig.tutor.idle&&rig.tutor.walk,"Mr Jide and his animation clips must be present");
                Assert(rig.head.GetComponent<UnityEngine.Rendering.Universal.UniversalAdditionalCameraData>().renderPostProcessing,
                    "Quest camera post-processing disabled");
                Assert(UnityEngine.Object.FindAnyObjectByType<UnityEngine.Rendering.Volume>(),"Data centre volume missing");
                spawn=rig.transform.position;
                Assert(QuestRig.Clear(spawn)&&!QuestRig.Clear(new Vector3(0,0,7.03f)),"World bounds");
                Assert(rig.left.model.gameObject.activeSelf==false,"Untracked hand visible");
                InputSystem.RegisterLayout<OculusTouchControllerProfile.OculusTouchController>();
                left=Device(true);right=Device(false);
                InputSystem.QueueDeltaStateEvent(left.thumbstick,new Vector2(0,.9f));
            }
            if(frame==10){
                Assert(rig.left.available&&rig.right.available,"Touch hands unavailable");
                Assert(Vector3.Distance(spawn,rig.transform.position)>.001f,"No locomotion");
                InputSystem.QueueDeltaStateEvent(left.thumbstick,Vector2.zero);
                InputSystem.QueueDeltaStateEvent(right.thumbstick,Vector2.right);
                InputSystem.QueueDeltaStateEvent(right.grip,1f);
            }
            if(frame==20){
                Assert(Mathf.Abs(Mathf.DeltaAngle(rig.transform.eulerAngles.y,-60))<1,"Snap turn");
                InputSystem.QueueDeltaStateEvent(right.thumbstick,Vector2.zero);
            }
            if(frame==24)Button(right.primaryButton,1f);
            if(frame==30){
                beforeTeleport=rig.transform.position;
                Assert(rig.GetComponent<LineRenderer>().enabled,"No teleport preview");
                Button(right.primaryButton,0f);
            }
            if(frame==40){
                Assert(!rig.GetComponent<LineRenderer>().enabled,"Teleport preview stuck");
                Assert(Vector3.Distance(beforeTeleport,rig.transform.position)>.5f,"Did not teleport");
                Button(left.secondaryButton,1f);
            }
            if(frame==50){
                Button(left.secondaryButton,0);
                Assert(Vector3.Distance(rig.transform.position,spawn)<.01f,"Reset");
                InputSystem.QueueDeltaStateEvent(right.thumbstick,Vector2.up);
            }
            if(frame==60){
                Assert(rig.transform.position.y>0,"Height adjustment");
                InputSystem.QueueDeltaStateEvent(right.thumbstick,Vector2.zero);
                door=GameObject.Find("TR-01").GetComponentsInChildren<PracticeControl>().Single(c=>c.label=="Front Door");
                var box=door.GetComponentsInChildren<Collider>().OrderByDescending(c=>c.bounds.size.sqrMagnitude).First();
                var outward=door.rackRoot.forward;
                var pos=rig.transform.InverseTransformPoint(box.bounds.center+outward*.5f);
                var rot=Quaternion.Inverse(rig.transform.rotation)*Quaternion.LookRotation(-outward);
                Debug.Log($"QA planned aim {box.bounds} from {box.bounds.center+outward*.5f} toward {-outward}");
                InputSystem.QueueDeltaStateEvent(right.pointerPosition,pos);
                InputSystem.QueueDeltaStateEvent(right.pointerRotation,rot);
            }
            if(frame==66)InputSystem.QueueDeltaStateEvent(right.trigger,1f);
            if(frame==76){
                var ray=rig.right.ray;
                Debug.Log($"QA ray {ray} tracked={rig.right.available}, hits: "+string.Join(", ",Physics.RaycastAll(ray,2.25f,QuestRig.Controls).OrderBy(h=>h.distance).Take(6).Select(h=>h.collider.GetComponentInParent<PracticeControl>().label+" "+h.distance)));
                Assert(door.Active,"Trigger failed to open TR-01");
                Button(left.primaryButton,1);
            }
            if(frame==86){
                Debug.Log($"Menu check: X={left.primaryButton.isPressed} tracked={rig.left.available} open={rig.console.Open}");
                Assert(rig.console.Open,"X did not open menu");
                Button(left.primaryButton,0);
            }
            if(frame==96)Button(left.primaryButton,1);
            if(frame==106){
                Assert(!rig.console.Open,"X did not close menu");
                var kit=UnityEngine.Object.FindAnyObjectByType<QuestPickup>();
                Assert(kit,"No kit in the scene");
                var center=kit.GetComponent<BoxCollider>().bounds.center;
                Assert(Vector3.Distance(center,new Vector3(9.68f,1.03f,6.93f))<.02f,"Kit misplaced");
                InputSystem.QueueDeltaStateEvent(right.trigger,0f);
                InputSystem.QueueDeltaStateEvent(right.grip,0f);
                InputSystem.QueueDeltaStateEvent(right.pointerPosition,rig.transform.InverseTransformPoint(center+Vector3.right*.65f));
                InputSystem.QueueDeltaStateEvent(right.pointerRotation,Quaternion.Inverse(rig.transform.rotation)*Quaternion.LookRotation(Vector3.left));
            }
            if(frame==116)InputSystem.QueueDeltaStateEvent(right.grip,1f);
            if(frame==126){
                var kit=UnityEngine.Object.FindAnyObjectByType<QuestPickup>();
                Assert(Vector3.Distance(kit.GetComponent<BoxCollider>().bounds.center,rig.right.ray.GetPoint(.32f))<.03f,"Kit grip");
                InputSystem.QueueDeltaStateEvent(right.grip,0f);
            }
            if(frame==136){
                var kit=UnityEngine.Object.FindAnyObjectByType<QuestPickup>();
                Assert(!kit.GetComponent<Rigidbody>().isKinematic,"Kit release");
                QuestPickup.ResetKit();
                Assert(kit.GetComponent<Rigidbody>().isKinematic,"Kit reset");
                Debug.Log("QUEST TEST PASS: collision, Touch tracking, walking, snap, teleport landing, reset, elevation, TR-01 trigger, menu, kit pickup, release and reset");
                Finish(0);
            }
            frame++;
        }catch(Exception e){Debug.LogException(e);Finish(1);}
    }
    static void Finish(int code)
    {
        SessionState.EraseBool(Key);
        EditorApplication.update-=Check;
        EditorApplication.Exit(code);
    }
}
