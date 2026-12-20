# PracticeWorld Quest development build

This is the source for the native data centre prototype. It uses Unity 6000.7.0f1, Unity OpenXR with Meta Quest support and the Oculus Touch interaction profile, XR Hands, and the Input System. The existing generic hand models are reused under their MIT licence. The rig uses custom controls for the existing rack interlocks. No Vercel credentials are packaged.

## Build on this PC

If you received the prepared project ZIP, extract it, open the extracted folder in Unity Hub with Unity 6000.7.0f1, and open `Assets/QuestDataCentre.unity`. The project records the Android scene and OpenXR configuration. The repository scripts below regenerate the scene and build the APK.

Use PowerShell 7 from the repository root. The desktop preview may remain open. Close the separate staged Quest project before rebuilding it.

1. Run `node tools/unity-export.mjs` and build the desktop preview with `Unity/PracticeWorld/Start.ps1 -BuildPreview` if it has not been built yet. Close the desktop editor only for that batch operation.
2. Run `./Unity/Quest/Build.ps1 -SceneOnly` to generate the Android project at `D:\PracticeWorldQuest`. The script uses the most recently saved DataCentrePreview scene. It creates a separate QuestDataCentre scene and configures Android ARM64, IL2CPP, Vulkan and multiview. The staging directory is disposable. Keep edits in the source tree.
3. Run `./Unity/Quest/Build.ps1` to build and verify the locally signed APK. Use `./Unity/Quest/Verify.ps1` to repeat signature, manifest and native library checks. These scripts accept -Editor and -Project overrides. Use a short staging path for Android.
4. To run the controller smoke test separately on a generated scene, use `./Unity/Quest/Test.ps1`. It uses simulated Touch input. A headset is required for optical hand, tracking, performance and comfort validation.

## Headset checks

For a desktop Play mode test, open `Assets/QuestDataCentre.unity`, press Play, and click inside the Game view. Use WASD to move, hold the right mouse button and drag to look, and aim the centre crosshair before left-clicking a rack control. Hold G to grab the inspection kit. Hold Space and release over a valid landing to teleport. Q lowers the view, E raises it, and R resets the position and kit.

Click **Mr Jide** or press F1 to open the guide. Choose **Next visit**, **Type**, or **Start Live**. Hold B and release to send a recorded question. Use Escape to close the guide. Online voice requires a working microphone and network connection.

At the entrance, aim at **HALL LIGHTS** to toggle the hall circuit or **ACCESS READER** to slide the glazed barrier. Bring the kit next to the yellow-bordered **SERVICE MAT** and select the mat to stage it. For a rack demonstration, try “Show me Dell server 2 in TR-02.” Name the rack and server to extend, reseat, or change power. Open the front door before asking to extend a server.

| Control | Expected behaviour |
| --- | --- |
| Left thumbstick | Move relative to the direction of view, with collision checks |
| Right thumbstick left or right | Snap turn by 30 degrees, then centre the stick to rearm |
| Right thumbstick up or down | Adjust the virtual floor offset for high and low controls |
| Hold right A, aim and release | A cyan arc and circle mean a valid landing. Red cancels the move |
| Left Y | Return to the entrance and clear the height offset |
| Point and squeeze trigger or grip | Activate a rack control in reach |
| Tracked index fingertip | Touch a power button |
| Thumb and index pinch | Select the targeted door or equipment |
| Right thumb and middle finger pinch | Aim teleport and release to move |
| X | Open or dismiss the field guide and cancel active speech |
| Right trigger with guide open | Cycle through 13 field lessons and follow Mr Jide where a route is available |
| Left trigger with guide open | Request the system keyboard for a typed question |
| Hold B with guide open | Record a question for up to 18 seconds. Release to send it online |
| Click left thumbstick with guide open | Connect or disconnect Live voice. Allow microphone access on first use and retry |
| Grip or pinch aimed at the kit | Carry it and release to throw. Y returns the kit to its entrance position |

Test both sides of TR-01. Open the front door, extend the firewall, check that the door cannot close, then reseat it and close the door. Verify adjacent racks stay unchanged. Check the rear controls from the other aisle. Test controller-to-hand transitions, interruption on tracking loss and teleport cancellation at a wall.

The native preview uses OpenXR 1.19.0, XR Hands 1.10.0 and XR Interaction Toolkit 3.7.0. The kit uses physics. Rack controls toggle travel between end stops. Field lessons come from the web catalogue. The tutor navigates around collision bounds and points at the station on arrival. A lesson can still be read and spoken if no route is available. Live uses the same production WebRTC endpoint as the web app. The native tool handler supports site lessons, reading rack door state, opening and closing rack doors and extending and reseating equipment through its existing interlocks. The web app has additional tutor poses, facility automation, assessments and saved course progress.
