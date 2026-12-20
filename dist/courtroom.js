import {closeEntrance} from "./court-entrance.js";
import * as THREE from "./assets/three.module.min.js";
import { GLTFLoader } from "./assets/GLTFLoader.js";

const status = document.querySelector("#status");
const keyMap = { ArrowUp: "w", ArrowLeft: "a", ArrowDown: "s", ArrowRight: "d" };
const movement = new Set();
const eyeHeight = 1.67;
const radius = 0.22;
const maxStep = 0.17;
const entrance = { x: 0, y: 1.04 };
const pose = { ...entrance, z: 0, yaw: 0, pitch: 0.02 };
let colliders = [];

function reset() {
  Object.assign(pose, entrance, { z: 0, yaw: 0, pitch: 0.02 });
  movement.clear();
}

function tryMove(x, y) {
  if (Math.abs(x) > 5.79 || y > 18.77 || y < .26) return;
  let floor = 0;
  for (const box of colliders) {
    if (box.walkable && x >= box.min[0] && x <= box.max[0] && y >= box.min[1] && y <= box.max[1]) {
      floor = Math.max(floor, box.max[2]);
    }
  }
  if (floor - pose.z > maxStep) return;
  for (const box of colliders) {
    if (box.walkable || box.max[2] <= floor + .04 || box.min[2] >= floor + eyeHeight + .12) continue;
    const nearX = Math.max(box.min[0], Math.min(box.max[0], x));
    const nearY = Math.max(box.min[1], Math.min(box.max[1], y));
    if ((nearX - x) ** 2 + (nearY - y) ** 2 < radius ** 2) return;
  }
  Object.assign(pose, { x, y, z: floor });
}

async function loadCourtroom() {
  const loader = new GLTFLoader();
  if (typeof DecompressionStream === "function") {
    try {
      const response = await fetch("./assets/courtroom.glb.gz?v=counsel-tables");
      if (response.ok) {
        let blob = await response.blob();
        const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        if (magic[0] === 0x1f && magic[1] === 0x8b) {
          blob = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
        }
        return await loader.parseAsync(await blob.arrayBuffer(), "./assets/");
      }
    } catch (error) {
      console.warn("Compressed courtroom unavailable, loading standard GLB", error);
    }
  }
  return loader.loadAsync("./assets/courtroom.glb?v=counsel-tables");
}

async function load() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "Walkable 3D model of a Nigerian High Court");
  canvas.tabIndex = 0;
  document.body.prepend(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#abb2af");
  const camera = new THREE.PerspectiveCamera(65, 1, .07, 45);
  camera.rotation.order = "YXZ";
  scene.add(new THREE.HemisphereLight(0xfff3df, 0xbc9678, 1.68));
  for (const [x, y, z, watts] of [[0, 5, -4, 26], [0, 5, -10, 27], [0, 5, -15, 24], [0, 4.7, -18.1, 11]]) {
    const light = new THREE.PointLight(0xffe2b9, watts, 11);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const [{ scene: model }, response] = await Promise.all([
    loadCourtroom(),
    fetch("./assets/courtroom-collision.json?v=counsel-tables"),
  ]);
  if (!response.ok) throw new Error("Collision data could not load");
  colliders = await response.json();
  closeEntrance(model);scene.add(model);

  let dirty = true;
  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    dirty = true;
  };
  resize();
  addEventListener("resize", resize);
  addEventListener("keydown", event => {
    const key = keyMap[event.key] ?? event.key.toLowerCase();
    if (event.altKey || event.ctrlKey || event.metaKey || !"wasd".includes(key) || key.length !== 1) return;
    event.preventDefault();
    movement.add(key);
  });
  addEventListener("keyup", event => movement.delete(keyMap[event.key] ?? event.key.toLowerCase()));
  addEventListener("blur", () => movement.clear());
  document.querySelector("#reset").onclick = () => { reset(); dirty = true; };
  for (const button of document.querySelectorAll("[data-move]")) {
    const key = button.dataset.move;
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId);
      movement.add(key);
    };
    button.onlostpointercapture = () => movement.delete(key);
  }
  canvas.onpointerdown = event => {
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    dirty = true;
    pose.yaw -= event.movementX * .004;
    pose.pitch = THREE.MathUtils.clamp(pose.pitch - event.movementY * .004, -1.35, 1.35);
  };

  let last = performance.now();
  let visibleHeight = eyeHeight;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  status.hidden = true;
  document.querySelector(isTouch ? "#direction" : "#keyboard").hidden = false;

  renderer.setAnimationLoop(now => {
    const dt = Math.min((now - last) / 1000, .25);
    last = now;
    const forward = Number(movement.has("w")) - Number(movement.has("s"));
    const right = Number(movement.has("d")) - Number(movement.has("a"));
    if (forward || right) {
      const increments = Math.max(1, Math.ceil(dt / .04));
      const step = dt * 2.65 / (increments * Math.hypot(forward, right));
      const sin = Math.sin(pose.yaw);
      const cos = Math.cos(pose.yaw);
      const oldX = pose.x;
      const oldY = pose.y;
      for (let i = 0; i < increments; i++) {
        tryMove(pose.x + (right * cos - forward * sin) * step, pose.y);
        tryMove(pose.x, pose.y + (forward * cos + right * sin) * step);
      }
      dirty ||= pose.x !== oldX || pose.y !== oldY;
    }
    const heightGap = pose.z + eyeHeight - visibleHeight;
    if (Math.abs(heightGap) > .001) dirty = true;
    if (!dirty) return;
    dirty = false;
    visibleHeight += heightGap * (1 - Math.exp(-20 * dt));
    camera.position.set(pose.x, visibleHeight, -pose.y);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
    renderer.render(scene, camera);
    Object.assign(canvas.dataset, {
      position: [pose.x, pose.y, pose.z].map(n => n.toFixed(2)).join(","),
      triangles: renderer.info.render.triangles,
      drawCalls: renderer.info.render.calls,
    });
  });
}

load().catch(error => {
  status.textContent = "The courtroom could not load. Serve this page over HTTP with WebGL enabled.";
  console.error(error);
});
