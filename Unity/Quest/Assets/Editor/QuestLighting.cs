using System;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

static class QuestLighting
{
    const string PipelinePath="Assets/QuestURP.asset";
    const string ProfilePath="Assets/QuestLook.asset";

    public static void ConfigurePipeline()
    {
        var pipeline=AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(PipelinePath);
        if(!pipeline){
            var renderer=ScriptableObject.CreateInstance<UniversalRendererData>();
            renderer.postProcessData=AssetDatabase.LoadAssetAtPath<PostProcessData>(
                "Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            if(!renderer.postProcessData)throw new InvalidOperationException("Missing URP post-process resources");
            AssetDatabase.CreateAsset(renderer,"Assets/QuestRenderer.asset");
            pipeline=UniversalRenderPipelineAsset.Create(renderer);
            AssetDatabase.CreateAsset(pipeline,PipelinePath);
        }
        pipeline.msaaSampleCount=4;
        pipeline.supportsHDR=true;
        pipeline.shadowDistance=20;
        pipeline.mainLightShadowmapResolution=2048;
        EditorUtility.SetDirty(pipeline);
        if(GraphicsSettings.defaultRenderPipeline==pipeline&&QualitySettings.renderPipeline==pipeline)return;
        QualitySettings.renderPipeline=pipeline;
        GraphicsSettings.defaultRenderPipeline=pipeline;
        AssetDatabase.SaveAssets();
        foreach(string path in AssetDatabase.GetAllAssetPaths())
            if(path.StartsWith("Assets/",StringComparison.Ordinal)&&path.EndsWith(".glb",StringComparison.OrdinalIgnoreCase))
                AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceUpdate|ImportAssetOptions.ForceSynchronousImport);
    }

    public static void ConfigureScene(Camera camera)
    {
        camera.allowHDR=true;
        camera.GetUniversalAdditionalCameraData().renderPostProcessing=true;
        var profile=AssetDatabase.LoadAssetAtPath<VolumeProfile>(ProfilePath);
        if(!profile){
            profile=ScriptableObject.CreateInstance<VolumeProfile>();
            AssetDatabase.CreateAsset(profile,ProfilePath);
            var tone=profile.Add<Tonemapping>(true);
            tone.mode.Override(TonemappingMode.Neutral);
            var bloom=profile.Add<Bloom>(true);
            bloom.threshold.Override(1.3f);
            bloom.intensity.Override(.13f);
            bloom.highQualityFiltering.Override(false);
            foreach(var component in profile.components)AssetDatabase.AddObjectToAsset(component,profile);
            EditorUtility.SetDirty(profile);
        }
        var volume=new GameObject("Data centre camera finish").AddComponent<Volume>();
        volume.isGlobal=true;
        volume.sharedProfile=profile;

        var key=GameObject.Find("Preview light")?.GetComponent<Light>();
        if(key){
            key.intensity=.68f;
            key.color=new Color(.87f,.92f,1f);
            key.shadows=LightShadows.Soft;
        }
        RenderSettings.ambientMode=AmbientMode.Flat;
        RenderSettings.ambientLight=new Color(.43f,.46f,.50f);
        for(int row=0;row<2;row++){
            for(int column=0;column<4;column++){
                var fixture=new GameObject("Aisle overhead fill").AddComponent<Light>();
                fixture.type=LightType.Point;
                fixture.range=6.5f;
                fixture.intensity=1.15f;
                fixture.color=new Color(.88f,.94f,1f);
                fixture.transform.position=new Vector3(7-column*4.6f,3.1f,row==0?-2.7f:3.1f);
            }
        }
    }
}
