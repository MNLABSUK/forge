import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { circleKeys, clonePose, removeKey, sampleCameraKeys, sampleKeys, upsertKey } from '../anim.js';
import {
  bandTexture,
  cloudTexture,
  craterTexture,
  earthTexture,
  glowTexture,
  iceTexture,
  ringTexture,
  sunTexture,
} from './textures.js';

const ORBIT_SECONDS = 8;

const ASPECTS = {
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [720, 720],
};

let nextId = 1;

function uid() {
  nextId += 1;
  return `obj-${nextId}`;
}

function makeMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.12,
  });
}

function makeMesh(type) {
  if (type === 'sphere') return new THREE.Mesh(new THREE.SphereGeometry(0.55, 64, 40), makeMaterial('#1c6d84'));
  if (type === 'box') return new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), makeMaterial('#d08a45'));
  if (type === 'ring') return new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.14, 28, 64), makeMaterial('#d8c7a1'));
  return new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.8, 40), makeMaterial('#8d9a78'));
}

function starField() {
  const count = 1800;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const radius = 28 + Math.random() * 18;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = radius * Math.cos(phi);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: '#f4f1ea',
    size: 0.045,
    sizeAttenuation: true,
  }));
}

function belt(inner, outer) {
  const count = 520;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = inner + Math.random() * (outer - inner);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 0.14;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: '#d9d0c4',
    size: 0.03,
    sizeAttenuation: true,
  }));
}

function orbitRing(distance, color) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(distance - 0.012, distance + 0.012, 160),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  // RingGeometry faces +z. A -90° x turn lays the circle on the local XZ plane.
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

function poseFromMesh(mesh) {
  return {
    position: [mesh.position.x, mesh.position.y, mesh.position.z],
    rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
    scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
  };
}

function applyPose(mesh, pose) {
  mesh.position.set(pose.position[0], pose.position[1], pose.position[2]);
  mesh.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
  mesh.scale.set(pose.scale[0], pose.scale[1], pose.scale[2]);
}

export function createStage(canvas, hooks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07080d');

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camera.position.set(0.4, 6.4, 10.5);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.maxDistance = 36;
  controls.minDistance = 0.5;
  controls.update();

  const rim = new THREE.AmbientLight('#9eb0c8', 0.55);
  const key = new THREE.PointLight('#fff4df', 3.2, 0, 0);
  scene.add(rim, key);
  scene.add(starField());

  const objects = [];
  const helper = new THREE.BoxHelper(new THREE.Object3D(), '#e0a15a');
  helper.visible = false;
  scene.add(helper);

  let cameraKeys = [];
  let selectedId = null;
  let raf = 0;
  let exportRenderer = null;
  let holdCamera = false;

  function emit() {
    hooks.onChange(snapshot());
  }

  function find(id) {
    return objects.find((item) => item.id === id) || null;
  }

  function snapshot() {
    return {
      selectedId,
      keyLight: key.intensity,
      rimLight: rim.intensity,
      cameraKeys: cameraKeys.map((item) => item.t),
      objects: objects.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        color: `#${item.visual.material.color.getHexString()}`,
        roughness: item.visual.material.roughness ?? 0.5,
        keys: item.keys.map((keyframe) => keyframe.t),
        pose: poseFromMesh(item.mesh),
      })),
    };
  }

  function select(id) {
    selectedId = id;
    const item = find(id);
    if (!item) {
      helper.visible = false;
    } else {
      helper.setFromObject(item.visual);
      helper.visible = true;
    }
    emit();
  }

  function addObject(type, name, pose, options = {}) {
    const mesh = options.mesh || makeMesh(type);
    const visual = options.visual || mesh;
    if (pose) applyPose(mesh, pose);
    else if (!options.mesh) {
      const lift = type === 'sphere' || type === 'ring' ? 1.4 : 1.1;
      mesh.position.set(-2.2, lift, 1.2 + objects.length * 0.15);
    }
    const item = {
      id: uid(),
      name: name || type[0].toUpperCase() + type.slice(1),
      type,
      mesh,
      visual,
      root: options.root || mesh,
      spinner: options.spinner || null,
      spinRate: options.spinRate || 0,
      keys: [],
      base: poseFromMesh(mesh),
    };
    visual.userData.id = item.id;
    (options.parent || scene).add(options.root || mesh);
    objects.push(item);
    if (!options.silent) select(item.id);
    return item;
  }

  function removeSelected() {
    const item = find(selectedId);
    if (!item) return;
    const drop = new Set([item]);
    item.root.traverse((node) => {
      objects.forEach((entry) => {
        if (entry.mesh === node || entry.visual === node || entry.root === node) drop.add(entry);
      });
    });
    item.root.removeFromParent();
    drop.forEach((entry) => {
      entry.visual.geometry?.dispose();
      entry.visual.material?.dispose();
      const index = objects.indexOf(entry);
      if (index >= 0) objects.splice(index, 1);
    });
    select(objects[objects.length - 1]?.id || null);
  }

  function selected() {
    return find(selectedId);
  }

  function writePose(pose, autoKey, time) {
    const item = selected();
    if (!item) return;
    applyPose(item.mesh, pose);
    if (autoKey) item.keys = upsertKey(item.keys, time, pose);
    else item.base = clonePose(pose);
    helper.setFromObject(item.visual);
    emit();
  }

  function patchPose(partial, autoKey, time) {
    const item = selected();
    if (!item) return;
    const pose = poseFromMesh(item.mesh);
    writePose({ ...pose, ...partial }, autoKey, time);
  }

  function setColor(hex) {
    const item = selected();
    if (!item) return;
    item.visual.material.color.set(hex);
    emit();
  }

  function setRoughness(value) {
    const item = selected();
    if (!item) return;
    if ('roughness' in item.visual.material) item.visual.material.roughness = value;
    emit();
  }

  function keyObject(time) {
    const item = selected();
    if (!item) return;
    item.keys = upsertKey(item.keys, time, poseFromMesh(item.mesh));
    emit();
  }

  function clearObjectKey(time) {
    const item = selected();
    if (!item) return;
    item.keys = removeKey(item.keys, time);
    emit();
  }

  function cameraPose() {
    return {
      radius: controls.getDistance(),
      phi: controls.getPolarAngle(),
      theta: controls.getAzimuthalAngle(),
      target: [controls.target.x, controls.target.y, controls.target.z],
    };
  }

  function applyCamera(pose) {
    const target = new THREE.Vector3(pose.target[0], pose.target[1], pose.target[2]);
    const offset = new THREE.Vector3().setFromSpherical(new THREE.Spherical(pose.radius, pose.phi, pose.theta));
    camera.position.copy(target).add(offset);
    controls.target.copy(target);
    controls.update();
  }

  function keyCamera(time) {
    const pose = cameraPose();
    cameraKeys = cameraKeys.filter((item) => Math.abs(item.t - time) > 1e-3);
    cameraKeys.push({ t: time, pose });
    cameraKeys.sort((a, b) => a.t - b.t);
    emit();
  }

  function applyTime(time) {
    for (const item of objects) {
      const pose = sampleKeys(item.keys, time) || item.base;
      applyPose(item.mesh, pose);
      if (item.spinner && item.spinRate) item.spinner.rotation.y = time * item.spinRate;
    }
    const cameraSample = sampleCameraKeys(cameraKeys, time);
    if (cameraSample) applyCamera(cameraSample);
    if (helper.visible) {
      const item = selected();
      if (item) helper.setFromObject(item.visual);
    }
  }

  function resize() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function onPointerDown(event) {
    if (event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(objects.map((item) => item.visual), false);
    select(hits[0]?.object.userData.id || null);
  }

  function tick() {
    if (!holdCamera) controls.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  function renderStill(width, height) {
    if (!exportRenderer) {
      const offscreen = document.createElement('canvas');
      exportRenderer = new THREE.WebGLRenderer({
        canvas: offscreen,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      exportRenderer.outputColorSpace = THREE.SRGBColorSpace;
      exportRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      exportRenderer.toneMappingExposure = renderer.toneMappingExposure;
    }
    const previousAspect = camera.aspect;
    exportRenderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    exportRenderer.render(scene, camera);
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    return exportRenderer.domElement;
  }

  async function exportClip({ frames, fps, width, height, duration, onProgress }) {
    holdCamera = true;
    try {
      const jobResponse = await fetch('/api/jobs', { method: 'POST' });
      if (!jobResponse.ok) throw new Error('Could not start an export job');
      const job = await jobResponse.json();
      for (let index = 0; index < frames; index += 1) {
        const time = Math.min(duration, index / fps);
        applyTime(time);
        const still = renderStill(width, height);
        const blob = await new Promise((resolve) => still.toBlob(resolve, 'image/jpeg', 0.92));
        const frameResponse = await fetch(`/api/jobs/${job.id}/frames/${index}`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: blob,
        });
        if (!frameResponse.ok) throw new Error('A frame failed to save');
        if (onProgress) onProgress(index + 1, frames);
      }
      const movie = await fetch(`/api/jobs/${job.id}/mp4?fps=${fps}`, { method: 'POST' });
      if (!movie.ok) {
        const detail = await movie.json().catch(() => ({ error: 'ffmpeg failed' }));
        throw new Error(detail.error || 'ffmpeg failed');
      }
      return await movie.blob();
    } finally {
      holdCamera = false;
    }
  }

  function addBody(spec) {
    const plane = new THREE.Group();
    plane.rotation.x = spec.inclination || 0;
    if (spec.distance > 0) plane.add(orbitRing(spec.distance, spec.ringColor || '#cbb892'));

    const pivot = new THREE.Group();
    plane.add(pivot);

    const globe = new THREE.Mesh(
      new THREE.SphereGeometry(spec.radius, spec.segments || 48, 32),
      spec.material,
    );
    if (spec.axis) globe.rotation.z = spec.axis;
    pivot.add(globe);

    if (spec.clouds) {
      globe.add(new THREE.Mesh(
        new THREE.SphereGeometry(spec.radius * 1.035, 40, 28),
        new THREE.MeshStandardMaterial({
          map: spec.clouds,
          transparent: true,
          depthWrite: false,
          roughness: 1,
          metalness: 0,
        }),
      ));
    }
    if (spec.atmosphere) {
      pivot.add(new THREE.Mesh(
        new THREE.SphereGeometry(spec.radius * 1.14, 32, 24),
        new THREE.MeshBasicMaterial({
          color: spec.atmosphere,
          transparent: true,
          opacity: 0.2,
          side: THREE.BackSide,
        }),
      ));
    }
    if (spec.disk) {
      const disk = new THREE.Mesh(
        new THREE.RingGeometry(spec.radius * 1.45, spec.radius * 2.35, 96),
        new THREE.MeshBasicMaterial({
          map: ringTexture(),
          color: '#f3e6c8',
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      disk.rotation.x = -Math.PI / 2.35;
      pivot.add(disk);
    }
    if (spec.glow) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      sprite.scale.set(spec.radius * 4.2, spec.radius * 4.2, 1);
      pivot.add(sprite);
    }

    const item = addObject('sphere', spec.name, null, {
      mesh: pivot,
      visual: globe,
      root: plane,
      parent: spec.parent || scene,
      silent: true,
      spinner: globe,
      spinRate: spec.spinRate || 0,
    });
    if (spec.distance > 0) {
      item.keys = circleKeys(ORBIT_SECONDS, spec.distance, 0, 16, {
        turns: spec.turns,
        phase: spec.phase || 0,
      });
      applyPose(item.mesh, item.keys[0].pose);
      item.base = clonePose(item.keys[0].pose);
    }
    return { item, pivot };
  }

  const lit = (texture, roughness) => new THREE.MeshStandardMaterial({
    map: texture,
    color: '#ffffff',
    roughness,
    metalness: 0.03,
  });

  addBody({
    name: 'Sun',
    radius: 0.62,
    distance: 0,
    segments: 64,
    spinRate: 0.35,
    glow: true,
    material: new THREE.MeshBasicMaterial({ map: sunTexture() }),
  });

  addBody({
    name: 'Mercury',
    radius: 0.07,
    distance: 1.25,
    turns: 4,
    phase: 0.4,
    inclination: 0.12,
    spinRate: 0.4,
    ringColor: '#b9a48a',
    material: lit(craterTexture('#9a9186', '#6a635b'), 0.92),
  });
  addBody({
    name: 'Venus',
    radius: 0.11,
    distance: 1.7,
    turns: 3,
    phase: 1.3,
    inclination: 0.06,
    spinRate: 0.15,
    ringColor: '#e6d7b0',
    material: lit(bandTexture([
      [0, '#f3e6c4'],
      [0.2, '#e7d2a4'],
      [0.45, '#f7f0dc'],
      [0.7, '#d9c08a'],
      [0.85, '#f4ead2'],
    ]), 0.55),
  });
  const earth = addBody({
    name: 'Earth',
    radius: 0.13,
    distance: 2.2,
    turns: 2,
    phase: 0.35,
    inclination: 0.02,
    spinRate: 0.9,
    atmosphere: '#79b6ff',
    clouds: cloudTexture(),
    ringColor: '#9ec4ea',
    segments: 64,
    material: lit(earthTexture(), 0.72),
  });
  const moon = addBody({
    name: 'Moon',
    radius: 0.045,
    distance: 0.36,
    turns: 6,
    phase: 1.1,
    inclination: 0.22,
    spinRate: 0.2,
    parent: earth.pivot,
    ringColor: '#d5d0c6',
    material: lit(craterTexture('#c8c0b4', '#8d877c'), 0.95),
  });
  addBody({
    name: 'Mars',
    radius: 0.09,
    distance: 2.75,
    turns: 1.55,
    phase: 2.2,
    inclination: 0.08,
    spinRate: 0.8,
    ringColor: '#e0a07a',
    material: lit(craterTexture('#c4653a', '#7c3424'), 0.88),
  });
  scene.add(belt(3.15, 3.55));
  addBody({
    name: 'Jupiter',
    radius: 0.3,
    distance: 4.05,
    turns: 0.75,
    phase: 0.8,
    inclination: 0.04,
    spinRate: 1.6,
    ringColor: '#e6c39a',
    segments: 56,
    material: lit(bandTexture([
      [0, '#d7b48a'],
      [0.15, '#f3e6cf'],
      [0.28, '#c48455'],
      [0.4, '#f7f1e4'],
      [0.52, '#e0b07a'],
      [0.66, '#f4ecdf'],
      [0.78, '#b86d45'],
      [0.9, '#efd8b4'],
    ], { x: 340, y: 150, rx: 42, ry: 20, color: '#c44732' }), 0.48),
  });
  addBody({
    name: 'Saturn',
    radius: 0.24,
    distance: 5.05,
    turns: 0.48,
    phase: 2.6,
    inclination: 0.1,
    spinRate: 1.4,
    disk: true,
    ringColor: '#ead7b0',
    segments: 56,
    material: lit(bandTexture([
      [0, '#f0e2c2'],
      [0.3, '#e7d3a4'],
      [0.55, '#f7f1e2'],
      [0.75, '#d9c49a'],
      [0.9, '#f3e7cf'],
    ]), 0.5),
  });
  addBody({
    name: 'Uranus',
    radius: 0.15,
    distance: 5.95,
    turns: 0.32,
    phase: 0.2,
    inclination: 0.12,
    axis: Math.PI / 2,
    spinRate: 1.1,
    ringColor: '#bfe8e4',
    material: lit(iceTexture('#9fe3dc'), 0.45),
  });
  addBody({
    name: 'Neptune',
    radius: 0.15,
    distance: 6.75,
    turns: 0.24,
    phase: 1.7,
    inclination: 0.09,
    spinRate: 1.15,
    ringColor: '#8eb4e8',
    material: lit(iceTexture('#2457c4'), 0.42),
  });
  addBody({
    name: 'Pluto',
    radius: 0.04,
    distance: 7.45,
    turns: 0.16,
    phase: 3.4,
    inclination: 0.32,
    spinRate: 0.3,
    ringColor: '#d2c3ae',
    material: lit(craterTexture('#d2c3ae', '#8d7b68'), 0.9),
  });
  addBody({
    name: 'Planet Nine',
    radius: 0.18,
    distance: 8.45,
    turns: 0.1,
    phase: 4.2,
    inclination: 0.28,
    spinRate: 0.55,
    ringColor: '#7eb8c4',
    material: lit(iceTexture('#143e48'), 0.4),
  });

  select(earth.item.id);
  canvas.addEventListener('pointerdown', onPointerDown);
  resize();
  tick();

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(canvas);

  return {
    aspects: ASPECTS,
    addObject: (type) => addObject(type),
    removeSelected,
    select,
    patchPose,
    setColor,
    setRoughness,
    keyObject,
    clearObjectKey,
    keyCamera,
    applyTime,
    setKeyLight: (value) => {
      key.intensity = value;
      emit();
    },
    setRimLight: (value) => {
      rim.intensity = value;
      emit();
    },
    exportClip,
    bodyPosition(name, time) {
      applyTime(time);
      const item = objects.find((entry) => entry.name === name);
      const point = new THREE.Vector3();
      item.visual.getWorldPosition(point);
      return { x: point.x, y: point.y, z: point.z };
    },
    moonPosition(time) {
      return this.bodyPosition('Moon', time);
    },
    dispose() {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      controls.dispose();
      renderer.dispose();
      exportRenderer?.dispose();
    },
  };
}

export { ASPECTS };
