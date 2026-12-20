using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;

public sealed class QuestTutor : MonoBehaviour
{
    public Transform model;
    public AnimationClip idle, walk;
    PlayableGraph graph;
    AnimationMixerPlayable motion;
    AnimationClipPlayable idleClip, walkClip;
    Transform arm, elbow;
    Queue<Vector3> route;
    Action arrived;
    Action failed;
    float blockedFor;
    Vector3? point;
    AudioSource voice;
    Transform listener;
    (SkinnedMeshRenderer mesh,int index,float fullWeight)[] jaws, blinks;
    readonly float[] samples=new float[128];
    float walkWeight, pointWeight, jaw;

    void Start()
    {
        var animator=model.GetComponentInChildren<Animator>();
        if(!animator)animator=model.gameObject.AddComponent<Animator>();
        animator.applyRootMotion=false;
        animator.runtimeAnimatorController=null;
        var bones=model.GetComponentsInChildren<Transform>();
        arm=bones.First(t=>t.name=="upperarm_r");
        elbow=bones.First(t=>t.name=="lowerarm_r");
        jaws=FindShapes("jawOpen");
        blinks=FindShapes("blinkL","blinkR");
        graph=PlayableGraph.Create("Mr Jide locomotion");
        var output=AnimationPlayableOutput.Create(graph,"Model",animator);
        motion=AnimationMixerPlayable.Create(graph,2);
        idleClip=AnimationClipPlayable.Create(graph,idle);
        walkClip=AnimationClipPlayable.Create(graph,walk);
        graph.Connect(idleClip,0,motion,0);
        graph.Connect(walkClip,0,motion,1);
        output.SetSourcePlayable(motion);
        graph.Play();
    }

    (SkinnedMeshRenderer,int,float)[] FindShapes(params string[] names)
    {
        var shapes=new List<(SkinnedMeshRenderer,int,float)>();
        foreach(var mesh in model.GetComponentsInChildren<SkinnedMeshRenderer>()){
            for(int i=0;i<mesh.sharedMesh.blendShapeCount;i++){
                var name=mesh.sharedMesh.GetBlendShapeName(i);
                if(!names.Any(n=>name.EndsWith(n,StringComparison.Ordinal)))continue;
                int frames=mesh.sharedMesh.GetBlendShapeFrameCount(i);
                if(frames>0)shapes.Add((mesh,i,mesh.sharedMesh.GetBlendShapeFrameWeight(i,frames-1)));
            }
        }
        return shapes.ToArray();
    }

    public void SetAudience(Transform learner,AudioSource speech)
    {
        listener=learner;
        voice=speech;
    }

    public void Interrupt()
    {
        route=null;
        arrived=null;
        failed=null;
        blockedFor=0;
        point=null;
    }

    public void FinishPointing()
    {
        if(route==null)point=null;
    }

    public bool Lead(Vector3 stand,Vector3 target,Action onArrival,Action onFailure=null)
    {
        Interrupt();
        route=FindRoute(transform.position,stand);
        if(route==null)return false;
        arrived=onArrival;
        failed=onFailure;
        point=target;
        return true;
    }

    static bool ClearSegment(Vector3 start,Vector3 end)
    {
        int steps=Mathf.Max(1,Mathf.CeilToInt(Vector3.Distance(start,end)/.16f));
        for(int i=1;i<=steps;i++)
            if(!QuestRig.Clear(Vector3.Lerp(start,end,(float)i/steps)))return false;
        return true;
    }

    static Queue<Vector3> FindRoute(Vector3 start,Vector3 goal)
    {
        if(ClearSegment(start,goal))return new Queue<Vector3>(new[]{goal});
        const float spacing=.4f;
        Vector3 World(Vector2Int cell)=>new(cell.x*spacing,0,cell.y*spacing);
        Vector2Int Snap(Vector3 p)=>new(Mathf.RoundToInt(p.x/spacing),Mathf.RoundToInt(p.z/spacing));
        var origin=Snap(start);
        if(!ClearSegment(start,World(origin)))return null;
        var to=Snap(goal);
        var offsets=new[]{Vector2Int.right,Vector2Int.left,Vector2Int.up,Vector2Int.down};
        var queue=new Queue<Vector2Int>();
        var parents=new Dictionary<Vector2Int,Vector2Int>{{origin,origin}};
        queue.Enqueue(origin);
        while(queue.Count>0){
            var cell=queue.Dequeue();
            if((to-cell).sqrMagnitude<=5&&ClearSegment(World(cell),goal)){
                var found=new List<Vector3>{goal};
                for(var at=cell;at!=origin;at=parents[at])found.Add(World(at));
                found.Add(World(origin));
                found.Reverse();
                return new Queue<Vector3>(found);
            }
            foreach(var offset in offsets){
                var next=cell+offset;
                if(parents.ContainsKey(next)||!ClearSegment(World(cell),World(next)))continue;
                parents.Add(next,cell);
                queue.Enqueue(next);
            }
        }
        return null;
    }

    void Update()
    {
        bool moving=route!=null&&route.Count>0;
        if(moving){
            Vector3 destination=route.Peek();
            var step=Vector3.MoveTowards(transform.position,destination,Time.deltaTime*1.08f);
            bool blocked=!QuestRig.Clear(step)||
                listener&&Vector3.ProjectOnPlane(step-listener.position,Vector3.up).sqrMagnitude<.55f*.55f;
            blockedFor=blocked?blockedFor+Time.deltaTime:0;
            if(blockedFor>4f&&failed!=null){
                var report=failed;
                Interrupt();
                report();
                return;
            }
            if(!blocked)transform.position=step;
            Face(destination);
            if(Vector3.Distance(transform.position,destination)<.015f)route.Dequeue();
            moving=!blocked;
        }else if(arrived!=null){
            var announce=arrived;
            arrived=null;
            failed=null;
            route=null;
            announce();
        }else if(point.HasValue)Face(point.Value);
        else if(listener)Face(listener.position);

        walkWeight=Mathf.MoveTowards(walkWeight,moving?1:0,5*Time.deltaTime);
        motion.SetInputWeight(0,1-walkWeight);
        motion.SetInputWeight(1,walkWeight);
        if(idleClip.GetTime()>=idle.length)idleClip.SetTime(idleClip.GetTime()%idle.length);
        if(walkClip.GetTime()>=walk.length)walkClip.SetTime(walkClip.GetTime()%walk.length);
    }

    void Face(Vector3 target)
    {
        var direction=Vector3.ProjectOnPlane(target-transform.position,Vector3.up);
        if(direction.sqrMagnitude>.04f)
            transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(direction),240*Time.deltaTime);
    }

    void LateUpdate()
    {
        float volume=0;
        if(voice&&voice.isPlaying){
            voice.GetOutputData(samples,0);
            foreach(float sample in samples)volume+=sample*sample;
        }
        jaw=Mathf.Lerp(jaw,Mathf.Clamp01(Mathf.Sqrt(volume/samples.Length)*5),1-Mathf.Exp(-18*Time.deltaTime));
        // glTFast typically imports normalized blend shape frames at weight 1.
        foreach(var (mesh,index,fullWeight) in jaws)mesh.SetBlendShapeWeight(index,jaw*.48f*fullWeight);
        float phase=Mathf.Repeat(Time.time,4.73f);
        float blink=Mathf.Clamp01(1-Mathf.Abs(phase-.12f)/.1f);
        foreach(var (mesh,index,fullWeight) in blinks)mesh.SetBlendShapeWeight(index,blink*fullWeight);

        bool pointing=point.HasValue&&route==null;
        pointWeight=Mathf.MoveTowards(pointWeight,pointing?1:0,5*Time.deltaTime);
        if(pointing){
            var from=elbow.position-arm.position;
            var to=point.Value-arm.position;
            if(to.sqrMagnitude>.01f)
                arm.rotation=Quaternion.Slerp(arm.rotation,Quaternion.FromToRotation(from,to)*arm.rotation,pointWeight);
        }else if(jaw>.015f&&walkWeight<.3f){
            arm.rotation=Quaternion.AngleAxis((8+8*Mathf.Sin(Time.time*4))*jaw,transform.right)*arm.rotation;
        }
    }

    void OnDestroy(){if(graph.IsValid())graph.Destroy();}
}
