/**
 * Runtime hooks for the Wolfia Data Centre GLB, loaded with Three.js GLTFLoader.
 * Call createTrainingRackControls(gltf), then call update(camera) in the render loop.
 */
export async function createTrainingRackControls(gltf, { detailDistance = 11 } = {}) {
  const { parser } = gltf;
  const nodes = parser.json.nodes;
  const racks = new Map();
  const level = value => Math.min(1, Math.max(0, Number(value)));
  const position = gltf.scene.position.clone();

  for (const [index, node] of nodes.entries()) {
    const meta = node.extras;
    if (meta?.["Runtime LOD Mesh"] === undefined) continue;

    const root = await parser.getDependency("node", index);
    const detail = [...root.children];
    const proxy = (await parser.getDependency("mesh", meta["Runtime LOD Mesh"])).clone(true);
    proxy.name = meta["Runtime ID"] + " | Distance Proxy";
    proxy.traverse(object => {
      if (!object.isInstancedMesh) return;
      object.count = 1;
      object.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      object.instanceMatrix.needsUpdate = true;
      object.computeBoundingBox();
      object.computeBoundingSphere();
    });
    root.add(proxy);
    proxy.visible = false;

    const parts = new Map();
    const indexParts = async child => {
      const raw = nodes[child];
      const object = await parser.getDependency("node", child);
      parts.set(raw.extras?.["Runtime Source Name"] ?? raw.name, object);
      for (const nested of raw.children ?? []) await indexParts(nested);
    };
    await indexParts(index);
    const active = new Set();
    const restPositions = new WeakMap();
    const emission = new Map();

    function part(name) {
      const object = parts.get(name);
      if (!object) throw new Error("Unknown rack part " + name);
      return object;
    }
    function setActive(name, amount) {
      if (amount > 0) active.add(name);
      else active.delete(name);
    }
    function moveZ(object, travel, amount) {
      if (!restPositions.has(object)) restPositions.set(object, object.position.z);
      object.position.z = restPositions.get(object) + travel * amount;
    }

    let visibility;
    racks.set(meta["Runtime ID"], {
      root,
      parts,
      setDoor(name, value) {
        const object = part(name);
        const amount = level(value);
        object.rotation.y = object.userData["Runtime Open Radians"] * amount;
        setActive(name, amount);
      },
      setSlide(name, value) {
        const object = part(name);
        const amount = level(value);
        moveZ(object, object.userData["Runtime Extend Metres"], amount);
        parts.get(name + " | Cable Flex")?.traverse(child => {
          const slot = child.morphTargetDictionary?.Extend;
          if (slot !== undefined) child.morphTargetInfluences[slot] = amount;
        });
        setActive(name, amount);
      },
      setButton(name, value) {
        const button = part(name);
        const target = part(button.userData["Runtime Target"]);
        moveZ(target, target.userData["Runtime Press Metres"], level(value));
      },
      setEmission(name, value) {
        const controller = part(name);
        let controlled = emission.get(name);
        if (!controlled) {
          const names = new Set(controller.userData["Runtime Emission Materials"].split("; "));
          const isolated = new Map();
          for (const child of detail) child.traverse(object => {
            if (!object.isMesh) return;
            const clone = material => {
              if (!names.has(material.name) && !names.has(material.userData.sourceName)) return material;
              if (!isolated.has(material)) isolated.set(material, material.clone());
              return isolated.get(material);
            };
            object.material = Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
          });
          controlled = Array.from(isolated.values(), material => [material, material.emissiveIntensity]);
          emission.set(name, controlled);
        }
        for (const [material, nominal] of controlled) material.emissiveIntensity = nominal * level(value);
      },
      update(cameraPosition,immersive) {
        root.getWorldPosition(position);
        // Use floor distance so crouching or headset bob cannot change the rack silhouette.
        const transition = immersive ? 1.15 : .55;
        const detailRange = detailDistance + (active.size ? 1.5 : 0) +
          (visibility==="detail"?transition:visibility==="proxy"?-transition:0);
        const distance = (position.x-cameraPosition.x)**2 + (position.z-cameraPosition.z)**2;
        const next = distance <= detailRange**2 ? "detail" : "proxy";
        if(next===visibility)return;
        visibility=next;
        for(const object of detail)object.visible=next==="detail";
        proxy.visible=next==="proxy";
      }
    });
  }

  const cameraPosition = gltf.scene.position.clone();
  return {
    racks,
    update(camera,immersive=false) {
      const eye=camera.isVector3?camera:camera.getWorldPosition(cameraPosition);
      for (const rack of racks.values()) rack.update(eye,immersive);
    }
  };
}


/** Sets the emissive surfaces for a facility circuit. Set your scene lights separately. */
export async function createFacilityLightingControls(gltf) {
  const { parser } = gltf;
  const circuits = new Map();
  for (const [index, material] of parser.json.materials.entries()) {
    const name = material.extras?.["Runtime Circuit"];
    if (!name) continue;
    const instance = await parser.getDependency("material", index);
    if (!circuits.has(name)) circuits.set(name, []);
    const matches = new Set([instance]);
    gltf.scene.traverse(object => {
      const assigned = Array.isArray(object.material) ? object.material : [object.material];
      for (const surface of assigned) {
        if (surface?.name === instance.name) matches.add(surface);
      }
    });
    for (const match of matches) circuits.get(name).push([match, match.emissiveIntensity]);
  }
  return {
    names: [...circuits.keys()],
    setCircuit(name, value) {
      const materials = circuits.get(name);
      if (!materials) throw new Error("Unknown lighting circuit " + name);
      const amount = Math.min(1, Math.max(0, Number(value)));
      for (const [material, nominal] of materials) material.emissiveIntensity = nominal * amount;
    }
  };
}
