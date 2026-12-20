using System;
using System.Collections;
using System.Collections.Generic;
using System.Text;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Networking;

public class QuestConsole : MonoBehaviour
{
    [Serializable] class Lesson {public string id,title,lesson,target,pattern; public float x,z,pointX,pointY,pointZ;}
    [Serializable] class Book {public Lesson[] topics;}
    [Serializable] class Turn {public string role,content;}
    [Serializable] class Payload {
        public string mode,message,text,mime,audio,reply,error;
        public string scene="Quest training preview. Answer in words only. No live equipment status or actuator commands. Never claim you performed an action.";
        public List<Turn> history;
    }
    const string Site="https://www.practiceworld.site/api/";
    QuestRig rig;
    GameObject panel;
    TextMesh label;
    AudioSource speaker;
    QuestLive live;
    AudioClip recording;
    TouchScreenKeyboard keyboard;
    Lesson[] lessons;
    readonly List<Turn> history=new();
    int index=-1;
    float started;
    public bool Open=>rig&&rig.DesktopPreview?desktopOpen:panel&&panel.activeSelf;
    bool desktopOpen;
    const string Introduction="Choose a field visit or ask a question. Voice and typed questions go to OpenAI.";

    public void Init(QuestRig r){
        rig=r;
        speaker=gameObject.AddComponent<AudioSource>();
        live=gameObject.AddComponent<QuestLive>();
        live.Init(speaker,Show,LiveTool,()=>{if(rig.tutor)rig.tutor.Interrupt();},
            ()=>{if(rig.tutor)rig.tutor.FinishPointing();});
        if(rig.tutor)rig.tutor.SetAudience(rig.head,speaker);
        var resource=Resources.Load<TextAsset>("SiteVisit");
        lessons=resource?JsonUtility.FromJson<Book>(resource.text).topics:Array.Empty<Lesson>();
        panel=new GameObject("Field guide");
        panel.transform.SetParent(rig.head,false);
        panel.transform.localPosition=new Vector3(0,-.08f,1);
        var plate=GameObject.CreatePrimitive(PrimitiveType.Cube);
        Destroy(plate.GetComponent<Collider>());
        plate.transform.SetParent(panel.transform,false);
        plate.transform.localScale=new Vector3(.64f,.39f,.006f);
        plate.GetComponent<Renderer>().material.color=new Color(.015f,.06f,.095f);
        label=new GameObject("Tutor").AddComponent<TextMesh>();
        label.transform.SetParent(panel.transform,false);
        label.transform.localPosition=new Vector3(-.295f,.172f,-.008f);
        label.fontSize=48;
        label.characterSize=.004f;
        panel.SetActive(false);
    }
    void Show(string text){
        if(rig.DesktopPreview){
#if UNITY_EDITOR
            desktopReply=text;
#endif
            desktopOpen=true;
            return;
        }
        panel.SetActive(true);
        var b=new StringBuilder("MR JIDE    X Close    B Hold to speak    Y Home\nLeft trigger: type     Right trigger: next visit\nClick left stick: toggle Live\n\n");
        int n=0;
        foreach(var word in text.Split(' ')){
            if(n+word.Length>59){b.AppendLine();n=0;}
            b.Append(word).Append(' ');n+=word.Length+1;
        }
        label.text=b.ToString();
        label.transform.localScale=Vector3.one;
        Vector3 size=label.GetComponent<Renderer>().localBounds.size;
        label.transform.localScale=Vector3.one*Mathf.Min(1,.59f/size.x,.34f/size.y);
    }
    void Cancel(){
        if(rig.tutor)rig.tutor.Interrupt();
        StopAllCoroutines();
        live.StopSession();
        speaker.Stop();
        if(speaker.clip){Destroy(speaker.clip);speaker.clip=null;}
        if(recording){Microphone.End(null);Destroy(recording);recording=null;}
        if(keyboard!=null){keyboard.active=false;keyboard=null;}
        panel.SetActive(false);
        desktopOpen=false;
    }
    void OnApplicationPause(bool paused){if(paused&&panel)Cancel();}
    void Visit(int i){
        index=i;
        var t=lessons[i];
        void Explain(){
            Show($"{i+1}/{lessons.Length}  {t.title}  |  {t.lesson}");
            StartCoroutine(Speak(t.lesson,true));
        }
        var stand=new Vector3(t.x,0,t.z);
        var target=new Vector3(t.pointX,t.pointY,t.pointZ);
        if(t.target=="rack"){
            var rack=GameObject.Find("TR-02");
            if(rack){
                stand=rack.transform.position+rack.transform.forward*1.2f;
                stand.y=0;
                target=rack.transform.position+Vector3.up*1.25f;
            }
        }
        if(rig.tutor&&(t.target!="rack"||target.y>0)&&rig.tutor.Lead(stand,target,Explain)){
            Show("Follow Mr Jide to "+t.title+".");
            return;
        }
        var delta=new Vector3(t.x,0,t.z)-rig.head.position;
        delta.y=0;
        var direction=Vector3.SignedAngle(Vector3.ProjectOnPlane(rig.head.forward,Vector3.up),delta,Vector3.up);
        string where=t.target=="rack"?"Find TR-02.":$"{t.target} area: {delta.magnitude:F1} m direct, {Mathf.Abs(direction):F0} degrees {(direction<0?"left":"right")}. Follow the aisles.";
        Show($"{i+1}/{lessons.Length}  {t.title}  |  {where}  {t.lesson}");
        StartCoroutine(Speak(t.lesson));
    }
    public void InputTick(){
        if(rig.left.ResetPressed){Cancel();index=-1;history.Clear();return;}
        if(rig.left.PrimaryPressed){
            if(Open)Cancel();
            else Show(Introduction+" Click the left stick to start Live. Hold B for a recorded question. Press X to close and disconnect.");
            return;
        }
        if(!Open)return;
        if(rig.left.StickPressed){
            ToggleLive();
            return;
        }
        if(live.Active)return;
        if(keyboard!=null){
            if(keyboard.status==TouchScreenKeyboard.Status.Visible)return;
            var message=keyboard.status==TouchScreenKeyboard.Status.Done?keyboard.text:"";
            keyboard=null;
            if(!string.IsNullOrWhiteSpace(message))Ask(message);
            return;
        }
        if(recording){
            if(!rig.right.available){Cancel();return;}
            if(rig.right.SecondaryReleased||Time.unscaledTime-started>=18)Finish();
            return;
        }
        if(rig.right.TriggerPressed)NextVisit();
        else if(rig.left.TriggerPressed){
            Cancel();Show("Enter a data centre question.");
            keyboard=TouchScreenKeyboard.Open("",TouchScreenKeyboardType.Default,true,false,false,false,"Ask Mr Jide",400);
            if(keyboard==null)Show("Keyboard unavailable. Hold B to speak.");
        }
        else if(rig.right.ResetPressed)BeginRecording();
    }
    void ToggleLive(){
        bool wasLive=live.Active;
        Cancel();
        if(wasLive)Show("Live voice disconnected.");
        else if(AllowMicrophone())live.Begin();
    }
    void NextVisit(){
        if(lessons.Length==0)return;
        Cancel();
        Visit((index+1)%lessons.Length);
    }
    void BeginRecording(){
        Cancel();
        if(!AllowMicrophone())return;
        recording=Microphone.Start(null,false,20,16000);
        started=Time.unscaledTime;
        Show(recording?"Listening... release B to send.":"Microphone unavailable.");
    }

#if UNITY_EDITOR
    bool editing, focusMessage;
    string desktopReply="",desktopMessage="";
    public bool DesktopTyping=>editing;

    public void DesktopInput(UnityEngine.InputSystem.Keyboard keys){
        if(keys.escapeKey.wasPressedThisFrame||keys.rKey.wasPressedThisFrame&&!editing){
            editing=false;
            Cancel();
            if(keys.rKey.wasPressedThisFrame){index=-1;history.Clear();}
            return;
        }
        if(editing)return;
        if(keys.f1Key.wasPressedThisFrame||keys.tabKey.wasPressedThisFrame){
            if(Open)Cancel();
            else Show(Introduction);
            return;
        }
        if(!Open)return;
        if(keys.lKey.wasPressedThisFrame){ToggleLive();return;}
        if(live.Active)return;
        if(recording){
            if(keys.bKey.wasReleasedThisFrame||Time.unscaledTime-started>=18)Finish();
            return;
        }
        if(keys.nKey.wasPressedThisFrame)NextVisit();
        if(keys.tKey.wasPressedThisFrame){editing=true;focusMessage=true;}
        if(keys.bKey.wasPressedThisFrame)BeginRecording();
    }
    void OnGUI(){
        if(!rig||!rig.DesktopPreview)return;
        if(!Open){
            GUI.Label(new Rect(18,14,Mathf.Max(100,Screen.width-166),38),"WASD Move   Right mouse Look   Left click Use   G Grab   Space Teleport");
            if(GUI.Button(new Rect(Screen.width-126,12,114,30),"Mr Jide  F1"))Show(Introduction);
            GUI.Label(new Rect(Screen.width*.5f-4,Screen.height*.5f-10,18,20),"+");
            return;
        }
        float width=Mathf.Min(360,Screen.width-24);
        GUILayout.BeginArea(new Rect(Screen.width-width-12,12,width,Mathf.Max(100,Screen.height-24)),GUI.skin.box);
        GUILayout.Label("Mr Jide",EditorTitle);
        GUILayout.BeginHorizontal();
        if(GUILayout.Button("Next visit")&&!live.Active){editing=false;NextVisit();}
        if(GUILayout.Button("Type")&&!live.Active){editing=true;focusMessage=true;}
        if(GUILayout.Button(live.Active?"End Live":"Start Live")){editing=false;ToggleLive();}
        if(GUILayout.Button("Close")){editing=false;Cancel();}
        GUILayout.EndHorizontal();
        GUILayout.Label(desktopReply,EditorText);
        GUILayout.Label("N  Next visit     T  Type     L  Live     Hold B  Speak");
        if(editing){
            GUI.SetNextControlName("Jide desktop message");
            desktopMessage=GUILayout.TextArea(desktopMessage,400,GUILayout.MinHeight(54));
            if(focusMessage&&Event.current.type==EventType.Repaint){
                GUI.FocusControl("Jide desktop message");
                focusMessage=false;
            }
            if(GUILayout.Button("Send question")&&!string.IsNullOrWhiteSpace(desktopMessage)){
                var question=desktopMessage;
                desktopMessage="";
                editing=false;
                Cancel();
                Ask(question);
            }
        }
        GUILayout.EndArea();
    }
    static GUIStyle EditorTitle=>new(GUI.skin.label){fontSize=19,fontStyle=FontStyle.Bold};
    static GUIStyle EditorText=>new(GUI.skin.label){wordWrap=true};
#endif
    bool AllowMicrophone(){
#if UNITY_ANDROID && !UNITY_EDITOR
        if(!UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Microphone)){
            UnityEngine.Android.Permission.RequestUserPermission(UnityEngine.Android.Permission.Microphone);
            Show("Allow microphone access, then retry.");
            return false;
        }
#endif
        return true;
    }
    string LiveTool(string name,string action,string target){
        if(name=="inspect_scene"){
            var nearest=ResolveRack(target);
            string doors=string.Join(", ",nearest.Where(c=>c.kind=="door").Select(c=>c.label+(c.Active?" open":" closed")));
            string servers=string.Join(", ",nearest.Where(c=>c.kind=="button"&&c.label.StartsWith("Server",StringComparison.OrdinalIgnoreCase))
                .Select(c=>QuestRackCommands.CanonicalLabel(c.label)+(c.Active?" off":" on")));
            return "Native Quest preview. Available guided topics: "+string.Join(", ",Array.ConvertAll(lessons,t=>t.id+" ("+t.title+")"))+
                ". Rack: "+(nearest.FirstOrDefault()?.rack??"unspecified")+". Doors: "+doors+". Servers: "+servers+
                ". Native interactions include rack doors, drawers, equipment buttons, teleport and kit pickup. No assessments or live facility telemetry.";
        }
        if(action=="field_answer"||action=="field_visit"){
            int i=Array.FindIndex(lessons,t=>t.id==target);
            if(i>=0){
                var lesson=lessons[i];
                if(action=="field_visit"&&rig.tutor&&lesson.target!="rack"&&rig.tutor.Lead(
                    new Vector3(lesson.x,0,lesson.z),new Vector3(lesson.pointX,lesson.pointY,lesson.pointZ),
                    ()=>live.SayOnArrival(lesson.lesson)))
                    return "Mr Jide is walking to "+lesson.title+". Ask the learner to follow. Wait for the arrival message before teaching.";
                return "Explain here without promising a movement. "+lesson.lesson;
            }
        }
        if(action=="guide_rack"||action?.StartsWith("rack_",StringComparison.Ordinal)==true)
            return RackVisit(action,target,live.RequestedComponent,live.SayOnArrival);
        if((action=="lighting_on"||action=="lighting_off")&&
            (string.IsNullOrWhiteSpace(target)||string.Equals(target,QuestFacility.Lights,StringComparison.OrdinalIgnoreCase)))
            return rig.facility.SetLights(action=="lighting_on")?"Hall lights are "+(action=="lighting_on"?"on.":"off."):"The hall switch is unavailable.";
        if((action=="door_open"||action=="door_close")&&string.Equals(target,QuestFacility.Barrier,StringComparison.OrdinalIgnoreCase))
            return rig.facility.SetAccess(action=="door_open")?"The controlled access barrier is moving.":"The passage is occupied or unavailable.";
        if(action=="kit_stage")
            return QuestPickup.Stage(rig.head.position,QuestFacility.MatSurface)?"The inspection kit is on the service mat.":"Bring the kit to the entrance before staging it.";
        return "This action is unavailable in native voice. Give the learner the controller interaction or offer a lesson.";
    }
    string RackVisit(string action,string target,string component,Action<string> report)
    {
        var controls=ResolveRack(target);
        string kind=action switch{
            "rack_door_open" or "rack_door_close"=>"door",
            "rack_slide_in" or "rack_slide_out"=>"slide",
            "rack_power_on" or "rack_power_off"=>"button",
            _=>null
        };
        var control=QuestRackCommands.FindPart(controls,component,kind);
        if(!control)return "Give me the rack ID and an exact component label, such as Dell server 2 or Backup server.";
        bool desired=action is "rack_door_open" or "rack_slide_out" or "rack_power_off";
        string description=control.rack+" "+(kind=="button"?QuestRackCommands.CanonicalLabel(control.label):control.label);
        if(kind!=null&&control.Active==desired)return description+" is already in the requested state.";
        var side=control.rackRoot.forward*(control.label.Contains("Rear",StringComparison.OrdinalIgnoreCase)?-1:1);
        var focus=QuestRackCommands.Focus(control);
        var stand=control.rackRoot.position+side*1.12f;
        stand.y=0;
        string Operate(){
            if(kind==null)return "This is "+description+". Check the equipment label, power indicator and mounting rails before handling the unit.";
            if(control.Active==desired)return description+" is already in the requested state.";
            if(!control.TryUse())return description+" is blocked. Check that the rack front door is fully open and any extended equipment is reseated before closing the door.";
            return description+(kind=="button"?(desired?" is powered off.":" is powered on."):" is moving to the requested position.");
        }
        if(!rig.tutor||!rig.tutor.Lead(stand,focus,()=>report(Operate()),
            ()=>report("The aisle to "+description+" is blocked. Clear the route and ask again.")))
            return "I couldn't reach "+description+". Check the rack aisle or move closer.";
        return "Follow me to "+description+".";
    }
    PracticeControl[] ResolveRack(string name){
        var controls=FindObjectsByType<PracticeControl>(FindObjectsSortMode.None);
        if(string.IsNullOrWhiteSpace(name)||string.Equals(name,"NEAREST",StringComparison.OrdinalIgnoreCase))
            name=controls.OrderBy(c=>(c.rackRoot.position-rig.head.position).sqrMagnitude).FirstOrDefault()?.rack;
        return controls.Where(c=>string.Equals(c.rack,name,StringComparison.OrdinalIgnoreCase)).ToArray();
    }
    void Finish(){
        int n=Microphone.GetPosition(null);
        Microphone.End(null);
        var clip=recording;recording=null;Destroy(clip);
        if(n<4000||clip.channels!=1){Show("Please retry with a longer question.");return;}
        var data=new float[n];clip.GetData(data,0);
        using var stream=new MemoryStream();
        using var w=new BinaryWriter(stream);
        w.Write(Encoding.ASCII.GetBytes("RIFF"));w.Write(36+n*2);
        w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));w.Write(16);w.Write((short)1);w.Write((short)1);
        w.Write(clip.frequency);w.Write(clip.frequency*2);w.Write((short)2);w.Write((short)16);
        w.Write(Encoding.ASCII.GetBytes("data"));w.Write(n*2);
        foreach(float sample in data)w.Write((short)(Mathf.Clamp(sample,-1,1)*32767));
        Show("Transcribing...");
        StartCoroutine(Post("voice",new Payload{mode="transcribe",mime="audio/wav",audio=Convert.ToBase64String(stream.ToArray())}));
    }
    void Ask(string message){
        if(string.IsNullOrWhiteSpace(message)){Show("No speech detected. Please retry.");return;}
        if(QuestRackCommands.TryParse(message,out var action,out var rack,out var component)){
            Show(RackVisit(action,rack,component,text=>{Show(text);StartCoroutine(Speak(text,true));}));
            return;
        }
        if(System.Text.RegularExpressions.Regex.IsMatch(message,@"(?i)^\s*(show me|take me|visit|where is)"))
            for(int i=0;i<lessons.Length;i++)
                if(System.Text.RegularExpressions.Regex.IsMatch(message.ToLowerInvariant(),lessons[i].pattern)){Visit(i);return;}
        Show("Thinking...");
        var request=new Payload{message=message,history=history};
        if(index>=0)request.scene+=" Current lesson: "+lessons[index].lesson;
        StartCoroutine(Post("tutor",request));
    }
    UnityWebRequest Request(string path,Payload data,DownloadHandler handler){
        var req=new UnityWebRequest(Site+path,"POST",handler,new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonUtility.ToJson(data))));
        req.SetRequestHeader("Content-Type","application/json");
        req.timeout=30;
        return req;
    }
    IEnumerator Post(string path,Payload data){
        using var req=Request(path,data,new DownloadHandlerBuffer());
        yield return req.SendWebRequest();
        if(req.result!=UnityWebRequest.Result.Success){Show("Connection failed. Retry or select a field visit.");yield break;}
        var result=JsonUtility.FromJson<Payload>(req.downloadHandler.text);
        if(path=="voice"){Ask(result.text);yield break;}
        if(string.IsNullOrWhiteSpace(result.reply)){Show("Please try again.");yield break;}
        history.Add(new Turn{role="user",content=data.message});
        history.Add(new Turn{role="assistant",content=result.reply});
        if(history.Count>6)history.RemoveRange(0,2);
        Show(result.reply);
        yield return Speak(result.reply);
    }
    IEnumerator Speak(string text,bool endDemonstration=false){
        using var req=Request("voice",new Payload{mode="speech",text=text},new DownloadHandlerAudioClip(Site+"voice",AudioType.MPEG));
        yield return req.SendWebRequest();
        if(req.result!=UnityWebRequest.Result.Success){
            if(endDemonstration&&rig.tutor)rig.tutor.Interrupt();
            yield break;
        }
        speaker.clip=DownloadHandlerAudioClip.GetContent(req);
        speaker.Play();
        if(endDemonstration){
            yield return new WaitWhile(()=>speaker.isPlaying);
            if(rig.tutor)rig.tutor.Interrupt();
        }
    }
}

