using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

// Invoke in batch mode without -quit. Play Mode reloads this assembly.
[Unity.Scripting.LifecycleManagement.NoAutoStaticsCleanup]
public static class PracticeSmoke
{
    const string Key = "PracticeWorld.Smoke";
    static PracticeControl[] fronts, slides, buttons;
    static int step;
    static double start;

    public static void Run()
    {
        if (!Application.isBatchMode) throw new InvalidOperationException("Batch mode only");
        var latest = Directory.GetFiles("Assets","DataCentrePreview*.unity")
            .OrderByDescending(File.GetLastWriteTimeUtc).First();
        EditorSceneManager.OpenScene(latest);
        Debug.Log("Android build support: "+BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android,BuildTarget.Android));
        SessionState.SetBool(Key,true);
        Resume();
        EditorApplication.EnterPlaymode();
    }

    [InitializeOnLoadMethod]
    static void Resume()
    {
        if (!Application.isBatchMode || !SessionState.GetBool(Key,false)) return;
        start = EditorApplication.timeSinceStartup;
        EditorApplication.update -= Test;
        EditorApplication.update += Test;
    }

    static void Check(bool ok,string message)
    {
        if (!ok) throw new InvalidOperationException(message);
    }

    static void Test()
    {
        try
        {
            Check(EditorApplication.timeSinceStartup-start<80,"Play Mode timeout at step "+step);
            if (!Application.isPlaying || Time.frameCount<3) return;
            if (step==0)
            {
                var view = UnityEngine.Object.FindAnyObjectByType<RackPreview>();
                var parts = view.racks.SelectMany(r=>r.GetComponentsInChildren<PracticeControl>()).ToArray();
                Check(parts.Length==325 && view.racks.Length==13,"Unexpected control count");
                Check(parts.All(c=>c.front && c.GetComponentInChildren<Collider>()),"Missing binding or collider");
                fronts=view.racks.Select(r=>r.GetComponentsInChildren<PracticeControl>().Single(c=>c.label=="Front Door")).ToArray();
                slides=parts.Where(c=>c.kind=="slide").ToArray();
                buttons=parts.Where(c=>c.kind=="button").ToArray();
                Check(slides.Length==117 && buttons.Length==182,"Unexpected interaction types");
                Check(slides.All(c=>!c.TryUse()),"Closed door interlock");
                Check(parts.Where(c=>c.kind=="door").All(c=>c.TryUse()),"Opening doors");
            }
            else if (step==1)
            {
                if (fronts.Any(c=>c.Amount<1)) return;
                Check(slides.All(c=>c.TryUse()),"Extending chassis");
                Check(fronts.All(c=>!c.TryUse()),"Chassis interlock");
                Check(buttons.All(c=>c.TryUse() && c.Active),"Pressing buttons");
            }
            else if (step==2)
            {
                if (slides.Any(c=>c.Amount<1)) return;
                Check(slides.All(c=>c.TryUse()),"Reseating chassis");
                Check(buttons.All(c=>c.TryUse() && !c.Active),"Resetting buttons");
            }
            else if (step==3)
            {
                if (slides.Any(c=>c.Amount>0)) return;
                Check(fronts.All(c=>c.TryUse()),"Closing doors");
            }
            else
            {
                if (fronts.Any(c=>c.Amount>0)) return;
                var cam=Camera.main;
                var target=RenderTexture.GetTemporary(800,500,24);
                cam.targetTexture=target;
                cam.Render();
                RenderTexture.active=target;
                var shot=new Texture2D(800,500,TextureFormat.RGB24,false);
                shot.ReadPixels(new Rect(0,0,800,500),0,0);
                shot.Apply();
                File.WriteAllBytes("Preview.png",shot.EncodeToPNG());
                cam.targetTexture=null;
                RenderTexture.active=null;
                RenderTexture.ReleaseTemporary(target);
                Debug.Log("PRACTICE PASS: 13 racks, 26 doors, 117 slides, 182 buttons");
                Finish(0);
            }
            step++;
        }
        catch(Exception e){Debug.LogException(e);Finish(1);}
    }

    static void Finish(int code)
    {
        SessionState.EraseBool(Key);
        EditorApplication.update-=Test;
        EditorApplication.Exit(code);
    }
}
