using System;
using UnityEngine;

public class PracticeControl : MonoBehaviour
{
    public string rack, kind, label;
    public float travel;
    public string[] lights;
    public Transform rackRoot;
    public PracticeControl front;
    public bool Active { get; private set; }
    public float Amount { get; private set; }
    private Vector3 rest;
    private Quaternion rotation;
    private float release;

    void Awake() { rest = transform.localPosition; rotation = transform.localRotation; }

    public bool TryUse()
    {
        if (kind == "slide" && (!front || front.Amount < .99f || !front.Active)) return false;
        if (kind == "door" && this == front)
            foreach (var c in rackRoot.GetComponentsInChildren<PracticeControl>())
                if (c.kind == "slide" && (c.Active || c.Amount > .001f)) return false;
        if (kind == "button" && Time.time < release) return false;
        Active = !Active;
        if (kind == "button")
        {
            release = Time.time + .15f;
            foreach (var r in rackRoot.GetComponentsInChildren<Renderer>(true))
            {
                var shared = r.sharedMaterials;
                for (int i=0; i<shared.Length; i++)
                {
                    var material = shared[i];
                    if (!material || Array.IndexOf(lights, material.name) < 0) continue;
                    var block = new MaterialPropertyBlock();
                    if (Active) {
                        block.SetColor("_EmissionColor",Color.black);
                        block.SetColor("emissiveFactor",Color.black);
                    }
                    r.SetPropertyBlock(block,i);
                }
            }
        }
        return true;
    }

    void Update()
    {
        bool pressed = kind == "button";
        float target = (pressed ? Time.time < release : Active) ? 1f : 0f;
        if (Amount == target) return;
        Amount = Mathf.MoveTowards(Amount,target,Time.deltaTime * (pressed ? 19 : 2));
        float distance = travel * Mathf.SmoothStep(0,1,Amount);
        if (kind == "door") transform.localRotation = rotation * Quaternion.AngleAxis(distance,Vector3.up);
        else transform.localPosition = rest + Vector3.forward * distance;
    }
}
