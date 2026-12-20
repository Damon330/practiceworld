using UnityEngine;

public class RackPreview : MonoBehaviour
{
    public Transform[] racks;
    public Camera viewer;
    int selected;
    bool rear;
    string status = "Open the front door to extend a chassis.";
    Vector2 scroll;
    PracticeControl[] controls;

    void Start() { Focus(); }
    void Focus()
    {
        Transform rack = racks[selected];
        controls = rack.GetComponentsInChildren<PracticeControl>(true);
        var center = rack.position + Vector3.up * 1.05f;
        viewer.transform.position = center + rack.forward * (rear ? -1.46f : 1.46f);
        viewer.transform.LookAt(center);
        scroll = Vector2.zero;
    }
    void OnGUI()
    {
        GUILayout.BeginArea(new Rect(8,8,Mathf.Min(315,Screen.width-16),Screen.height-16),GUI.skin.box);
        GUILayout.Label("PracticeWorld   /   " + controls[0].rack);
        GUILayout.BeginHorizontal();
        if (GUILayout.Button("Previous")) { selected=(selected+racks.Length-1)%racks.Length; Focus(); }
        if (GUILayout.Button("Next")) { selected=(selected+1)%racks.Length; Focus(); }
        if (GUILayout.Button(rear?"View front":"View rear")) { rear=!rear; Focus(); }
        GUILayout.EndHorizontal();
        GUILayout.Label(status);
        scroll = GUILayout.BeginScrollView(scroll);
        foreach (var c in controls)
        {
            string state = c.kind=="button" ? (c.Active?"OFF":"ON") : c.Active?"Open":"Closed";
            if (GUILayout.Button(c.label.Replace(" | Button Control","")+"   "+state))
                status = c.TryUse() ? c.label : "Open the front door first or reseat all chassis.";
        }
        GUILayout.EndScrollView();
        GUILayout.EndArea();
    }
}
