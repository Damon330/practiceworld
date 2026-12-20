using System;
using System.Collections;
using System.Text;
using Unity.WebRTC;
using UnityEngine;
using UnityEngine.Networking;

public sealed class QuestLive : MonoBehaviour
{
    [Serializable] class Offer {public string sdp,protocol="live-1.2";}
    [Serializable] class Event {
        public string type,transcript,delta,delegation_id;
        public long start_ms,end_ms,offset_ms;
        public Delegation delegation;
        public Nested @event;
        public CompletedResponse response;
    }
    [Serializable] class Delegation {public string id,target;}
    [Serializable] class Nested {public string type;public FunctionCall item;}
    [Serializable] class Commentary {public string type="session.commentary.append",content;}
    [Serializable] class CompletedResponse {public string status; public FunctionCall[] output;}
    [Serializable] class FunctionCall {public string type,name,arguments,call_id;}
    [Serializable] class Arguments {public string action,target,component,rack;}
    [Serializable] class Output {public string type="function_call_output",call_id,output;}
    [Serializable] class Result {public string type="conversation.item.create";public Output item;}
    [Serializable] class Instruction {public string instructions;}
    [Serializable] class Response {public string type="response.create";public Instruction response;}

    bool live12,operatedLive;
    long inputEnd=-2000,delegatedAt=-1,outputEnd=-2000;
    string delegationId,caption="";
    readonly System.Collections.Generic.HashSet<string> answered=new System.Collections.Generic.HashSet<string>();
    readonly float[] samples=new float[256];
    float lastSound=-1;
    void Update(){
        if(!live12||!Active||!output||!output.isPlaying)return;
        output.GetOutputData(samples,0);
        foreach(float value in samples)if(Mathf.Abs(value)>.01f){lastSound=Time.unscaledTime;return;}
        if(lastSound>=0&&Time.unscaledTime-lastSound>.6f){lastSound=-1;stopPointing();}
    }

    const string Origin="https://www.practiceworld.site";
    RTCPeerConnection peer;
    RTCDataChannel channel;
    AudioStreamTrack inputTrack;
    AudioSource input, output;
    AudioClip microphone;
    Action<string> show;
    Func<string,string,string,string> handle;
    Action interruptGuide;
    Action stopPointing;
    public bool Active=>peer!=null;
    public string RequestedComponent{get;private set;}

    public void Init(AudioSource speaker,Action<string> display,Func<string,string,string,string> tool,Action interrupt,Action finishPoint)
    {
        output=speaker;
        show=display;
        handle=tool;
        interruptGuide=interrupt;
        stopPointing=finishPoint;
    }

    public void Begin()
    {
        if(Active)return;
        if(Microphone.devices.Length==0){show("No microphone available.");return;}
        try{
            answered.Clear();live12=operatedLive=false;delegationId=null;caption="";
            inputEnd=outputEnd=-2000;delegatedAt=-1;lastSound=-1;
            peer=new RTCPeerConnection();
            StartCoroutine(WebRTC.Update());
            StartCoroutine(Connect());
        }catch(Exception error){
            Debug.LogWarning("Native Live startup: "+error.GetType().Name);
            Failed();
        }
    }

    IEnumerator Connect()
    {
        show("Connecting to Mr Jide...");
        input=gameObject.AddComponent<AudioSource>();
        inputTrack=new AudioStreamTrack(input){Loopback=false};
        peer.AddTrack(inputTrack);
        peer.OnTrack=e=>{
            if(e.Track is AudioStreamTrack audio){
                output.SetTrack(audio);
                output.loop=true;
                output.Play();
            }
        };
        peer.OnConnectionStateChange=state=>{
            if(state==RTCPeerConnectionState.Failed||state==RTCPeerConnectionState.Disconnected)
                Failed();
        };
        channel=peer.CreateDataChannel("oai-events");
        channel.OnMessage=Receive;
        channel.OnOpen=()=>{if(!live12)StartMicrophone();};
        var offer=peer.CreateOffer();
        yield return offer;
        if(offer.IsError){Failed();yield break;}
        var description=offer.Desc;
        var local=peer.SetLocalDescription(ref description);
        yield return local;
        if(local.IsError){Failed();yield break;}
        float until=Time.realtimeSinceStartup+2;
        while(peer.GatheringState!=RTCIceGatheringState.Complete&&Time.realtimeSinceStartup<until)yield return null;

        var body=JsonUtility.ToJson(new Offer{sdp=peer.LocalDescription.sdp});
        using var request=new UnityWebRequest(Origin+"/api/realtime","POST",new DownloadHandlerBuffer(),
            new UploadHandlerRaw(Encoding.UTF8.GetBytes(body)));
        request.SetRequestHeader("Content-Type","application/json");
        request.SetRequestHeader("Origin",Origin);
        request.timeout=20;
        yield return request.SendWebRequest();
        if(request.result!=UnityWebRequest.Result.Success){Failed();yield break;}
        live12=request.GetResponseHeader("X-Voice-Protocol")=="live-1.2";
        var answer=new RTCSessionDescription{type=RTCSdpType.Answer,sdp=request.downloadHandler.text};
        var remote=peer.SetRemoteDescription(ref answer);
        yield return remote;
        if(remote.IsError){Failed();yield break;}
        until=Time.realtimeSinceStartup+12;
        while((channel.ReadyState!=RTCDataChannelState.Open||(live12&&!microphone))&&Time.realtimeSinceStartup<until)yield return null;
        if(channel.ReadyState!=RTCDataChannelState.Open||(live12&&!microphone))Failed();
    }

    void StartMicrophone()
    {
        microphone=Microphone.Start(null,true,1,48000);
        if(!microphone){Failed();return;}
        StartCoroutine(PlayMicrophone());
    }

    IEnumerator PlayMicrophone()
    {
        float until=Time.realtimeSinceStartup+4;
        while(Microphone.GetPosition(null)==0&&Time.realtimeSinceStartup<until)yield return null;
        if(Microphone.GetPosition(null)<=0){Failed();yield break;}
        input.clip=microphone;
        input.loop=true;
        input.Play();
        show((live12?"GPT-Live 1.2":"Realtime mini")+" connected. Ask a question. Click the left stick or press X to disconnect.");
    }

    void Receive(byte[] bytes)
    {
        Event evt;
        try{evt=JsonUtility.FromJson<Event>(Encoding.UTF8.GetString(bytes));}
        catch(ArgumentException){return;}
        if(evt==null||!Active)return;
        if(live12){
            switch(evt.type){
                case "session.started":if(!microphone)StartMicrophone();break;
                case "session.input_transcript.delta":
                    if(evt.start_ms-inputEnd>900||evt.start_ms>=delegatedAt&&delegationId!=null){
                        if(evt.end_ms>delegatedAt){delegationId=null;operatedLive=false;}
                        interruptGuide();
                    }
                    inputEnd=Math.Max(inputEnd,evt.end_ms);break;
                case "session.output_transcript.delta":
                    if(evt.start_ms-outputEnd>900)caption="";
                    caption+=evt.delta;
                    if(caption.Length>600)caption=caption.Substring(caption.Length-600);
                    outputEnd=evt.end_ms;show(caption);break;
                case "session.delegation.created":
                    if(evt.delegation?.target=="responses"){
                        delegationId=evt.delegation.id;delegatedAt=evt.offset_ms;
                    }
                    break;
                case "response.event":
                    if(evt.@event?.type=="response.output_item.done"&&evt.@event.item!=null)
                        CompleteTools(new[]{evt.@event.item},delegationId==null||evt.delegation_id!=delegationId);
                    break;
                case "session.ended":StopSession();show("Live ended.");break;
                case "error":Failed();break;
            }
            return;
        }
        if(evt.type=="input_audio_buffer.speech_started")interruptGuide();
        if(evt.type=="output_audio_buffer.stopped")stopPointing();
        if(evt.type=="response.output_audio_transcript.done"&&!string.IsNullOrWhiteSpace(evt.transcript))show(evt.transcript);
        if(evt.type=="response.done"&&evt.response?.status=="completed")CompleteTools(evt.response.output);
    }

    void CompleteTools(FunctionCall[] calls,bool stale=false)
    {
        if(calls==null)return;
        bool reply=false;
        bool operated=live12&&operatedLive;
        foreach(var call in calls){
            if(call.type!="function_call"||string.IsNullOrEmpty(call.call_id)||!answered.Add(call.call_id))continue;
            if(!stale&&call.name=="end_live"){
                StopSession();
                interruptGuide();
                show("Live voice disconnected.");
                return;
            }
            Arguments args=null;
            try{args=JsonUtility.FromJson<Arguments>(call.arguments??"{}");}
            catch(ArgumentException){}
            RequestedComponent=args?.component;
            bool operation=call.name=="operate_scene";
            string message=stale?"Request superseded.":operation&&operated?"Ask for confirmation before a second simulator operation.":
                handle(call.name,args?.action,args?.target??args?.rack);
            operated|=operation&&!stale;
            if(live12)operatedLive=operated;
            channel.Send(JsonUtility.ToJson(new Result{type=live12?"response.item.create":"conversation.item.create",item=new Output{call_id=call.call_id,output=message}}));
            reply=true;
        }
        if(reply)channel.Send("{\"type\":\"response.create\"}");
    }

    public void SayOnArrival(string lesson)
    {
        if(channel?.ReadyState!=RTCDataChannelState.Open)return;
        if(live12){
            var json=JsonUtility.ToJson(new Commentary{content=lesson+" Offer to continue."});
            channel.Send("{\"delegation_id\":null,"+json.Substring(1));
            return;
        }
        channel.Send(JsonUtility.ToJson(new Response{response=new Instruction{
            instructions="You reached the training station. Explain this lesson and offer to continue. "+lesson
        }}));
    }

    void Failed()
    {
        StopSession();
        interruptGuide();
        show("Live voice could not connect. Hold B for push-to-talk or type a question.");
    }

    public void StopSession()
    {
        StopAllCoroutines();
        if(peer==null)return;
        if(microphone){
            Microphone.End(null);
            Destroy(microphone);
            microphone=null;
        }
        if(input){input.Stop();Destroy(input);input=null;}
        if(output){output.Stop();output.loop=false;}
        var connection=peer;
        peer=null;
        connection.OnConnectionStateChange=null;
        if(channel!=null){
            channel.OnOpen=null;
            channel.OnMessage=null;
            channel.Dispose();
            channel=null;
        }
        connection.Dispose();
    }

    void OnDestroy()=>StopSession();
}
