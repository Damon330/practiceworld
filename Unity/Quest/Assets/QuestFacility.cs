using System;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class QuestFacility : MonoBehaviour
{
    public const string Lights="GPU Hall";
    public const string Barrier="Access barrier";
    public static readonly Vector3 MatSurface=new(9.08f,.034f,7.52f);
    QuestRig rig;
    Transform gate;
    Vector3 gateRest;
    Light[] hallLights;
    Light key;
    Material switchPilot, entryPilot, exitPilot, fixtureMaterial;
    Renderer[] fixtureRenderers;
    MaterialPropertyBlock emission;
    bool open, lit=true;
    float slide;

    public void Init(QuestRig owner)
    {
        rig=owner;
        emission=new MaterialPropertyBlock();
        var root=new GameObject("Entrance equipment").transform;
        root.SetParent(transform.parent,false);
        gate=GameObject.Find("PW_69")?.transform;
        if(gate){
            gateRest=gate.localPosition;
            var collider=gate.gameObject.AddComponent<BoxCollider>();
            collider.center=new Vector3(12.10f,1.214f,6.64f);
            collider.size=new Vector3(.104f,2.408f,1.897f);
            AddControl(gate.gameObject,()=>SetAccess(!open));
        }

        var switchPosition=new Vector3(12.07f,1.22f,7.73f);
        var plate=Box(root,"Data room light switch",switchPosition,new Vector3(.047f,.18f,.125f),new Color(.16f,.19f,.21f));
        AddControl(plate,()=>SetLights(!lit));
        Box(root,"Switch rocker",switchPosition+new Vector3(-.029f,-.022f,0),new Vector3(.018f,.095f,.06f),new Color(.32f,.37f,.40f));
        switchPilot=Box(root,"Hall light pilot",switchPosition+new Vector3(-.030f,.048f,0),new Vector3(.016f,.017f,.041f),Color.white).GetComponent<Renderer>().material;
        Label(root,"HALL LIGHTS",switchPosition+new Vector3(-.041f,.127f,0),Quaternion.Euler(0,90,0));

        entryPilot=Reader(root,new Vector3(12.18f,1.34f,5.57f),1);
        exitPilot=Reader(root,new Vector3(12.06f,1.34f,5.57f),-1);
        var mat=Box(root,"Inspection kit service mat",new Vector3(MatSurface.x,.018f,MatSurface.z),new Vector3(.84f,.03f,.59f),new Color(.86f,.62f,.08f));
        AddControl(mat,()=>QuestPickup.Stage(rig.head.position,MatSurface)).AllowCarrying=true;
        Box(root,"Mat antistatic surface",new Vector3(MatSurface.x,.033f,MatSurface.z),new Vector3(.78f,.003f,.53f),new Color(.11f,.14f,.15f));
        Label(root,"SERVICE MAT",new Vector3(MatSurface.x,.036f,MatSurface.z),Quaternion.Euler(90,-90,0));
        Box(root,"Inspection kit stand",new Vector3(9.68f,.44f,6.93f),new Vector3(.42f,.88f,.4f),new Color(.19f,.23f,.25f));

        hallLights=FindObjectsByType<Light>(FindObjectsSortMode.None).Where(light=>light.name=="Aisle overhead fill").ToArray();
        foreach(var light in hallLights){
            light.color=new Color(1f,.96f,.91f);
            light.intensity=2.1f;
            light.range=6.2f;
        }
        key=GameObject.Find("Preview light")?.GetComponent<Light>();
        if(key){key.intensity=.79f;key.color=new Color(.96f,.97f,1f);}
        var entrance=new GameObject("Entrance task lighting").AddComponent<Light>();
        entrance.transform.SetParent(root,false);
        entrance.transform.position=new Vector3(10.7f,2.95f,6.5f);
        entrance.type=LightType.Point;
        entrance.color=new Color(.98f,.94f,.85f);
        entrance.intensity=2.4f;
        entrance.range=4.1f;
        hallLights=hallLights.Append(entrance).ToArray();
        RenderSettings.ambientLight=new Color(.46f,.46f,.45f);

        fixtureRenderers=FindObjectsByType<Renderer>(FindObjectsSortMode.None).Where(renderer=>
            renderer.sharedMaterials.Any(IsHallFixture)).ToArray();
        fixtureMaterial=fixtureRenderers.SelectMany(renderer=>renderer.sharedMaterials).FirstOrDefault(IsHallFixture);
        SetLights(true);
        UpdateIndicators();
    }

    static bool IsHallFixture(Material material)=>material&&material.name.Contains("Circuit GPU Hall",StringComparison.Ordinal);

    Material Reader(Transform root,Vector3 position,int face)
    {
        var reader=Box(root,"Controlled access badge reader",position,new Vector3(.045f,.178f,.101f),new Color(.14f,.19f,.22f));
        AddControl(reader,()=>SetAccess(!open));
        Box(root,"Reader scan pad",position+new Vector3(face*.025f,-.024f,0),new Vector3(.01f,.081f,.065f),new Color(.09f,.11f,.12f));
        Label(root,"ACCESS READER",position+new Vector3(face*.037f,.124f,0),Quaternion.Euler(0,face*-90,0));
        return Box(root,"Access status LED",position+new Vector3(face*.026f,.051f,0),new Vector3(.011f,.014f,.051f),Color.white).GetComponent<Renderer>().material;
    }

    static GameObject Box(Transform root,string name,Vector3 position,Vector3 size,Color color)
    {
        var part=GameObject.CreatePrimitive(PrimitiveType.Cube);
        part.name=name;
        part.transform.SetParent(root,false);
        part.transform.SetPositionAndRotation(position,Quaternion.identity);
        part.transform.localScale=size;
        var box=part.GetComponent<BoxCollider>();
        box.enabled=false;
        var material=part.GetComponent<Renderer>().material;
        material.color=color;
        return part;
    }

    static void Label(Transform root,string caption,Vector3 point,Quaternion rotation)
    {
        var label=new GameObject(caption).AddComponent<TextMesh>();
        label.transform.SetParent(root,false);
        label.transform.SetPositionAndRotation(point,rotation);
        label.text=caption;
        label.anchor=TextAnchor.MiddleCenter;
        label.fontSize=48;
        label.characterSize=.0027f;
        label.color=new Color(.92f,.97f,1f);
    }

    static QuestUsePoint AddControl(GameObject target,Func<bool> run)
    {
        target.layer=9;
        target.GetComponent<Collider>().enabled=true;
        var control=target.AddComponent<QuestUsePoint>();
        control.Run=run;
        return control;
    }

    public bool SetLights(bool state)
    {
        lit=state;
        foreach(var light in hallLights)light.enabled=lit;
        if(key)key.intensity=lit?.79f:.21f;
        RenderSettings.ambientLight=lit?new Color(.46f,.46f,.45f):new Color(.22f,.23f,.24f);
        foreach(var renderer in fixtureRenderers){
            var materials=renderer.sharedMaterials;
            for(int i=0;i<materials.Length;i++){
                if(!IsHallFixture(materials[i]))continue;
                renderer.GetPropertyBlock(emission,i);
                var value=lit&&fixtureMaterial&&fixtureMaterial.HasProperty("emissiveFactor")
                    ?fixtureMaterial.GetColor("emissiveFactor"):Color.black;
                emission.SetColor("emissiveFactor",value);
                renderer.SetPropertyBlock(emission,i);
            }
        }
        SetPilot(switchPilot,lit?new Color(.25f,.8f,.64f):new Color(.45f,.12f,.045f));
        return true;
    }

    public bool SetAccess(bool state)
    {
        if(!gate||!state&&(InPassage(rig.head.position)||rig.tutor&&InPassage(rig.tutor.transform.position)))return false;
        open=state;
        UpdateIndicators();
        return true;
    }

    static bool InPassage(Vector3 point)=>Mathf.Abs(point.x-12.10f)<.37f&&Mathf.Abs(point.z-6.64f)<1.1f;

    void UpdateIndicators()
    {
        var color=open?new Color(.22f,.8f,.57f):new Color(.86f,.4f,.09f);
        SetPilot(entryPilot,color);
        SetPilot(exitPilot,color);
    }

    static void SetPilot(Material material,Color color)
    {
        material.color=color;
        material.EnableKeyword("_EMISSION");
        material.SetColor("_EmissionColor",color*.9f);
    }

    void Update()
    {
        if(!gate)return;
        var target=open?1f:0f;
        if(slide==target)return;
        if(!open&&(InPassage(rig.head.position)||rig.tutor&&InPassage(rig.tutor.transform.position))){SetAccess(true);return;}
        slide=Mathf.MoveTowards(slide,target,Time.deltaTime*1.6f);
        gate.localPosition=gateRest+Vector3.back*(1.7f*Mathf.SmoothStep(0,1,slide));
    }
}

public sealed class QuestUsePoint : MonoBehaviour
{
    public Func<bool> Run;
    public bool AllowCarrying;
    public bool Use()=>Run?.Invoke()==true;
}
