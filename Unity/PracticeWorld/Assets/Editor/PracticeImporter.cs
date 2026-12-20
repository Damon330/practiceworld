using System;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class PracticeImporter
{
    const string Folder="Assets/Generated/";
    [Serializable] public class Rack { public string id,node; }
    [Serializable] public class Control { public string rack,node,label,kind; public float distance; public string[] lights; }
    [Serializable] public class Box { public float x,y,z,w,h,d; }
    [Serializable] public class Manifest { public int version; public Rack[] racks; public Control[] controls; public Box[] bounds; }
    static GameObject Model(string name)
    {
        var asset=AssetDatabase.LoadAssetAtPath<GameObject>(Folder+name+".glb");
        if (!asset) throw new InvalidOperationException("Missing "+name+" prefab. Run tools/unity-export.mjs and wait for glTFast import.");
        return asset;
    }

    [MenuItem("PracticeWorld/Build data centre preview")]
    public static void Build()
    {
        AssetDatabase.Refresh();
        var json=AssetDatabase.LoadAssetAtPath<TextAsset>(Folder+"World.json");
        if (!json) throw new InvalidOperationException("Export the world before building.");
        var data=JsonUtility.FromJson<Manifest>(json.text);
        if (data.version!=1 || data.racks.Length==0) throw new InvalidOperationException("Unsupported manifest.");
        var prefab=Model("Interior");
        var old=SceneManager.GetActiveScene();
        if (!Application.isBatchMode && string.IsNullOrEmpty(old.path))
            throw new InvalidOperationException("Save the untitled scene or open a saved scene before importing.");
        var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,
            Application.isBatchMode ? NewSceneMode.Single : NewSceneMode.Additive);
        SceneManager.SetActiveScene(scene);
        try
        {
            var world=(GameObject)PrefabUtility.InstantiatePrefab(prefab,scene);
            PrefabUtility.UnpackPrefabInstance(world,PrefabUnpackMode.Completely,InteractionMode.AutomatedAction);
            var nodes=world.GetComponentsInChildren<Transform>(true)
                .Where(t=>t.name.StartsWith("PW_",StringComparison.Ordinal))
                .ToDictionary(t=>t.name);
            var roots=data.racks.ToDictionary(r=>r.id,r=>nodes[r.node]);
            foreach (var r in data.racks)
            {
                var root=roots[r.id];
                root.name=r.id;
                foreach (var spec in data.controls.Where(c=>c.rack==r.id))
                {
                    var node=nodes[spec.node];
                    if (!node.IsChildOf(root)) throw new InvalidOperationException(spec.label+" has the wrong parent");
                    var c=node.gameObject.AddComponent<PracticeControl>();
                    c.rack=r.id; c.rackRoot=root; c.kind=spec.kind; c.travel=spec.distance;
                    c.label=spec.label; c.lights=spec.lights;
                    node.name=spec.label;
                    foreach (var filter in node.GetComponentsInChildren<MeshFilter>(true))
                    {
                        if (!filter.sharedMesh || filter.GetComponent<Collider>()) continue;
                        var box=filter.gameObject.AddComponent<BoxCollider>();
                        box.center=filter.sharedMesh.bounds.center;
                        box.size=filter.sharedMesh.bounds.size;
                    }
                }
                var parts=root.GetComponentsInChildren<PracticeControl>(true);
                var front=parts.Single(c=>c.label=="Front Door");
                foreach (var c in parts) c.front=front;
            }
            var collision=new GameObject("Web navigation bounds");
            foreach (var b in data.bounds)
            {
                var box=collision.AddComponent<BoxCollider>();
                box.center=new Vector3(b.x,b.y,b.z);
                box.size=new Vector3(b.w,b.h,b.d);
            }
            var light=new GameObject("Preview light").AddComponent<Light>();
            light.type=LightType.Directional;
            light.transform.rotation=Quaternion.Euler(44,-35,0);
            RenderSettings.ambientMode=UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight=Color.gray;
            var preview=new GameObject("Rack inspection").AddComponent<RackPreview>();
            preview.racks=data.racks.Select(r=>roots[r.id]).ToArray();
            preview.viewer=new GameObject("Main Camera").AddComponent<Camera>();
            preview.viewer.tag="MainCamera";
            preview.viewer.nearClipPlane=.03f;
            preview.viewer.fieldOfView=85;
            var first=preview.racks[0];
            preview.viewer.transform.position=first.position+Vector3.up+first.forward*1.46f;
            preview.viewer.transform.LookAt(first.position+Vector3.up);
            string path=AssetDatabase.GenerateUniqueAssetPath("Assets/DataCentrePreview.unity");
            if (!EditorSceneManager.SaveScene(scene,path)) throw new InvalidOperationException("Scene save failed");
            Debug.Log($"Created {path} with {data.racks.Length} racks and {data.controls.Length} controls. Open it alone and press Play.");
        }
        finally
        {
            if (!Application.isBatchMode)
            {
                SceneManager.SetActiveScene(old);
                EditorSceneManager.CloseScene(scene,true);
            }
        }
    }
}
