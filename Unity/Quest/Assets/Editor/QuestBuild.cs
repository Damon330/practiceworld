using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEditor.XR.Management;
using UnityEditor.XR.Management.Metadata;
using UnityEditor.XR.OpenXR.Features;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.Management;
using UnityEngine.XR.OpenXR;
using UnityEngine.XR.OpenXR.Features.Interactions;
using UnityEngine.XR.OpenXR.Features.MetaQuestSupport;
using UnityEngine.XR.Hands.OpenXR;

public static class QuestBuild
{
    const BuildTargetGroup Android=BuildTargetGroup.Android;
    const string Scene="Assets/QuestDataCentre.unity";

    static void Configure()
    {
        PlayerSettings.companyName="PracticeWorld";
        PlayerSettings.productName="PracticeWorld Data Centre";
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,"site.practiceworld.datacentre");
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel29;
        PlayerSettings.Android.targetSdkVersion=AndroidSdkVersions.AndroidApiLevelAuto;
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android,false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.Android,new[]{GraphicsDeviceType.Vulkan});
        PlayerSettings.colorSpace=ColorSpace.Linear;
        PlayerSettings.Android.blitType=AndroidBlitType.Never;
        PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
        if(!EditorBuildSettings.TryGetConfigObject(XRGeneralSettings.settingsKey,out XRGeneralSettingsPerBuildTarget all)){
            all=ScriptableObject.CreateInstance<XRGeneralSettingsPerBuildTarget>();
            AssetDatabase.CreateAsset(all,"Assets/QuestXR.asset");
            EditorBuildSettings.AddConfigObject(XRGeneralSettings.settingsKey,all,true);
        }
        if(!all.HasManagerSettingsForBuildTarget(Android))all.CreateDefaultManagerSettingsForBuildTarget(Android);
        var general=all.SettingsForBuildTarget(Android);
        general.InitManagerOnStart=true;
        var manager=general.Manager;
        if(!manager.activeLoaders.OfType<OpenXRLoader>().Any() &&
            !XRPackageMetadataStore.AssignLoader(manager,typeof(OpenXRLoader).FullName,Android))
            throw new InvalidOperationException("OpenXR loader missing");
        FeatureHelpers.RefreshFeatures(Android);
        var settings=OpenXRSettings.GetSettingsForBuildTargetGroup(Android);
        if(!settings)throw new InvalidOperationException("Android OpenXR settings missing");
        foreach(var type in new[]{typeof(MetaQuestFeature),typeof(OculusTouchControllerProfile),typeof(HandTracking)}){
            var feature=settings.GetFeature(type);
            if(!feature)throw new InvalidOperationException("Missing "+type.FullName);
            feature.enabled=true;
            EditorUtility.SetDirty(feature);
            Debug.Log("Enabled "+type.Name);
        }
        settings.renderMode=OpenXRSettings.RenderMode.SinglePassInstanced;
        foreach(var obj in new UnityEngine.Object[]{all,general,manager,settings})EditorUtility.SetDirty(obj);
        AssetDatabase.SaveAssets();
    }

    static QuestHand Hand(QuestRig rig,string side)
    {
        var hand=new GameObject(side+" hand").AddComponent<QuestHand>();
        hand.transform.SetParent(rig.transform,false);
        var asset=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/"+side+".glb");
        hand.model=UnityEngine.Object.Instantiate(asset,hand.transform,false).transform;
        var bones=hand.model.GetComponentsInChildren<Transform>(true);
        if(!bones.Any(t=>t.name=="index-finger-tip")||!hand.model.GetComponentInChildren<SkinnedMeshRenderer>())
            throw new InvalidOperationException("Hand skeleton missing "+side);
        return hand;
    }

    public static void Prepare()
    {
        if(!Application.isBatchMode || !File.Exists(".practice-build"))throw new InvalidOperationException("Use the staged build project.");
        Configure();
        QuestLighting.ConfigurePipeline();
        var source=Directory.GetFiles("Assets","DataCentrePreview*.unity").OrderByDescending(File.GetLastWriteTimeUtc).First();
        var scene=EditorSceneManager.OpenScene(source);
        var preview=UnityEngine.Object.FindAnyObjectByType<RackPreview>();
        var camera=preview.viewer;
        UnityEngine.Object.DestroyImmediate(preview.gameObject);
        var collision=GameObject.Find("Web navigation bounds");
        collision.layer=8;
        int count=0;
        foreach(var root in scene.GetRootGameObjects())
            foreach(var c in root.GetComponentsInChildren<PracticeControl>(true)){
                foreach(var collider in c.GetComponentsInChildren<Collider>(true))collider.gameObject.layer=9;
                count++;
            }
        if(count!=325)throw new InvalidOperationException("Incomplete controls");
        var rig=new GameObject("Quest floor origin").AddComponent<QuestRig>();
        rig.transform.SetPositionAndRotation(new Vector3(10.72f,0,6.58f),Quaternion.Euler(0,-90,0));
        if(!QuestRig.Clear(rig.transform.position))throw new InvalidOperationException("Spawn blocked");
        rig.head=camera.transform;
        rig.head.SetParent(rig.transform,false);
        rig.head.SetLocalPositionAndRotation(Vector3.zero,Quaternion.identity);
        camera.farClipPlane=55;
        QuestLighting.ConfigureScene(camera);
        camera.gameObject.AddComponent<AudioListener>();
        rig.left=Hand(rig,"left");
        rig.right=Hand(rig,"right");
        rig.tutor=CreateTutor();
        var kit=UnityEngine.Object.Instantiate(AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Generated/wolfia-service-kit.glb"));
        kit.AddComponent<QuestPickup>();
        var floor=new GameObject("Kit floor").AddComponent<BoxCollider>();
        floor.size=new Vector3(80,.1f,80);
        floor.center=Vector3.down*.05f;
        const string matPath="Assets/QuestPointer.mat";
        rig.beam=AssetDatabase.LoadAssetAtPath<Material>(matPath);
        if(!rig.beam){
            rig.beam=new Material(Shader.Find("Sprites/Default"));
            AssetDatabase.CreateAsset(rig.beam,matPath);
        }
        if(!EditorSceneManager.SaveScene(scene,Scene))throw new InvalidOperationException("Quest scene save failed");
        EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(Scene,true)};
        AssetDatabase.SaveAssets();
        Debug.Log("Quest scene ready: "+count+" controls");
    }

    static QuestTutor CreateTutor()
    {
        const string path="Assets/Generated/quinn-jide.glb";
        var model=AssetDatabase.LoadAssetAtPath<GameObject>(path);
        if(!model)throw new InvalidOperationException("Missing Mr Jide model");
        var tutor=new GameObject("Mr Jide").AddComponent<QuestTutor>();
        tutor.transform.SetPositionAndRotation(new Vector3(9.45f,0,6.13f),Quaternion.Euler(0,70,0));
        tutor.model=UnityEngine.Object.Instantiate(model,tutor.transform,false).transform;
        var bounds=new Bounds(tutor.transform.position,Vector3.zero);
        foreach(var renderer in tutor.model.GetComponentsInChildren<SkinnedMeshRenderer>())
            bounds.Encapsulate(renderer.bounds);
        if(bounds.size.y<.2f)throw new InvalidOperationException("Mr Jide mesh is incomplete");
        float scale=1.8f/bounds.size.y;
        tutor.model.localScale*=scale;
        tutor.model.position+=Vector3.up*((tutor.transform.position.y-bounds.min.y)*scale);
        var clips=AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().ToDictionary(clip=>clip.name);
        tutor.idle=clips["Idle"];
        tutor.walk=clips["Walk_Fwd"];
        return tutor;
    }

    public static void Build()
    {
        Prepare();
        EditorUserBuildSettings.buildAppBundle=false;
        Directory.CreateDirectory("Builds");
        var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{Scene},locationPathName="Builds/PracticeWorld.apk",target=BuildTarget.Android,
            options=BuildOptions.None
        });
        if(report.summary.result!=BuildResult.Succeeded)throw new InvalidOperationException("APK build failed");
    }
}
