using System;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEngine;

public static class QuestRackCommands
{
    static readonly Regex RackId=new(@"\b(?:tr[\s-]*|(?:training )?rack (?:number )?)(0?[1-9]|1[0-3])\b",RegexOptions.IgnoreCase);
    static readonly Regex ServerId=new(@"^(?:(?:server|dell) ?){1,2}(?:number )?(0?[12]|one|two)$");
    public static string CanonicalLabel(string label)
    {
        string text=Regex.Replace((label??"").ToLowerInvariant(),@"[^\p{L}\p{N} ]"," ");
        text=Regex.Replace(text,@"\s+"," ").Trim();
        text=Regex.Replace(text,@"^(?:the|a|an)\s+|\s+power button control$","");
        text=Regex.Replace(text,@"\bservers\b","server");
        if(text=="backup server")return "server backup";
        var server=ServerId.Match(text);
        if(server.Success)return "server dell "+(Regex.IsMatch(server.Groups[1].Value,"^(?:0?1|one)$")?"01":"02");
        return text;
    }

    public static string Rack(string text)
    {
        var match=RackId.Match(text??"");
        return match.Success?$"TR-{int.Parse(match.Groups[1].Value):00}":
            Regex.IsMatch(text??"",@"\b(?:nearest|closest)(?: rack)?\b",RegexOptions.IgnoreCase)?"NEAREST":null;
    }

    public static bool TryParse(string message,out string action,out string rack,out string component)
    {
        action=rack=component=null;
        var text=(message??"").Trim().ToLowerInvariant().TrimEnd('!','?','.');
        if(text.StartsWith("\"")||text.StartsWith("'")||
            Regex.IsMatch(text,@"\b(?:never|don't|do not|without|instead of|and then)\b"))return false;
        text=Regex.Replace(text,@"^(?:mr\.? jide[, ]+)?(?:please )?(?:(?:can|could|would) you )?","");
        rack=Rack(text);
        if(rack==null||RackId.Matches(text).Count>1)return false;
        string objectText;
        var guide=Regex.Match(text,@"^(?:show me|take me to|guide me to|where is|explain) (.+)$");
        var door=Regex.Match(text,@"^(open|close) (?:the )?(?:(front|rear|back) )?(?:rack )?door\b");
        var power=Regex.Match(text,@"^(?:(?:turn|switch|power) (on|off) (.+)|(?:turn|switch|power) (.+) (on|off))$");
        var slide=Regex.Match(text,@"^(slide|pull|extend|push|reseat) (.+)$");
        if(door.Success){
            action="rack_door_"+door.Groups[1].Value;
            component=door.Groups[2].Value is "rear" or "back"?"Rear Door":"Front Door";
            return true;
        }
        if(guide.Success){action="guide_rack";objectText=guide.Groups[1].Value;}
        else if(power.Success){
            bool first=power.Groups[1].Success;
            action="rack_power_"+power.Groups[first?1:4].Value;
            objectText=power.Groups[first?2:3].Value;
        }else if(slide.Success){
            objectText=slide.Groups[2].Value;
            bool reseat=slide.Groups[1].Value is "push" or "reseat"||
                Regex.IsMatch(objectText,@"^(?:back|in) | (?:back|in)(?: (?:into|on) |$)");
            action=reseat?"rack_slide_in":"rack_slide_out";
            objectText=Regex.Replace(objectText,@"^(?:out|in|back) | (?:out|in|back)(?= (?:of|from|into|on) |$)","");
        }else return false;
        objectText=RackId.Replace(objectText,"");
        objectText=Regex.Replace(objectText,@"\b(?:the )?(?:nearest|closest) rack\b","");
        objectText=Regex.Replace(objectText,@"^\s*(?:the )?|\s+(?:in|on|at|of|from|into)\s*(?:the)?\s*$","");
        component=objectText.Trim();
        return component.Length>0||action=="guide_rack";
    }

    public static PracticeControl FindPart(PracticeControl[] controls,string component,string kind)
    {
        var available=controls.Where(control=>kind==null?control.kind!="button":control.kind==kind);
        var label=CanonicalLabel(component);
        if(label.Length==0)return kind=="door"||kind==null?
            available.FirstOrDefault(control=>control.label=="Front Door"):null;
        var exact=available.Where(control=>CanonicalLabel(control.label)==label).ToArray();
        if(exact.Length!=0)return exact.Length==1?exact[0]:null;
        var matches=available.Where(control=>(" "+CanonicalLabel(control.label)+" ").Contains(" "+label+" ")).ToArray();
        return matches.Length==1?matches[0]:null;
    }

    public static Vector3 Focus(PracticeControl control)
    {
        var collider=control.GetComponentInChildren<Collider>();
        return collider?collider.bounds.center:control.transform.position;
    }
}
