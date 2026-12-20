using UnityEngine;

public class QuestPickup : MonoBehaviour
{
    static QuestPickup kit;
    QuestHand owner;
    Rigidbody body;
    BoxCollider box;
    Vector3 velocity, previous;
    static readonly Vector3 Home=new(9.68f,1.03f,6.93f);
    void Awake(){
        kit=this;
        var renderers=GetComponentsInChildren<Renderer>();
        var bounds=renderers[0].bounds;
        foreach(var r in renderers)bounds.Encapsulate(r.bounds);
        transform.localScale*=.42f/bounds.size.magnitude;
        bounds=renderers[0].bounds;
        foreach(var r in renderers)bounds.Encapsulate(r.bounds);
        box=gameObject.AddComponent<BoxCollider>();
        box.center=transform.InverseTransformPoint(bounds.center);
        box.size=new Vector3(bounds.size.x/Mathf.Abs(transform.lossyScale.x),bounds.size.y/Mathf.Abs(transform.lossyScale.y),bounds.size.z/Mathf.Abs(transform.lossyScale.z));
        body=gameObject.AddComponent<Rigidbody>();
        body.interpolation=RigidbodyInterpolation.Interpolate;
        ResetKit();
    }
    public static void ResetKit(){
        if(!kit)return;
        kit.owner=null;
        kit.body.isKinematic=true;
        kit.transform.position+=Home-kit.transform.TransformPoint(kit.box.center);
    }
    public static void Release(QuestHand hand,bool toss){
        if(!kit||kit.owner!=hand)return;
        kit.owner=null;
        kit.body.isKinematic=false;
        kit.body.collisionDetectionMode=CollisionDetectionMode.ContinuousDynamic;
        kit.body.linearVelocity=toss?kit.velocity:Vector3.zero;
    }
    public static bool Handle(QuestHand hand,bool hold,bool start){
        if(!kit)return false;
        if(!hold){Release(hand,true);return false;}
        var ray=hand.ray;
        if(!kit.owner&&start&&Physics.Raycast(ray,out var hit,2)&&hit.collider==kit.box){
            kit.owner=hand;
            kit.body.collisionDetectionMode=CollisionDetectionMode.Discrete;
            kit.body.isKinematic=true;
            kit.velocity=Vector3.zero;
            kit.previous=ray.origin;
        }
        if(kit.owner!=hand)return false;
        var delta=ray.origin-kit.previous;
        kit.velocity=delta.magnitude>.25f?Vector3.zero:Vector3.Lerp(kit.velocity,Vector3.ClampMagnitude(delta/Mathf.Max(.001f,Time.deltaTime),6),.45f);
        kit.previous=ray.origin;
        kit.transform.position+=ray.GetPoint(.32f)-kit.transform.TransformPoint(kit.box.center);
        return true;
    }
    public static bool Stage(Vector3 user,Vector3 surface){
        if(!kit)return false;
        var center=kit.transform.TransformPoint(kit.box.center);
        if(!kit.owner&&Vector3.Distance(center,user)>1.9f)return false;
        kit.owner=null;
        kit.body.collisionDetectionMode=CollisionDetectionMode.Discrete;
        kit.body.isKinematic=true;
        kit.transform.position+=surface+Vector3.up*kit.box.bounds.extents.y-center;
        return true;
    }
    void Update(){if(transform.position.y < -2)ResetKit();}
}
