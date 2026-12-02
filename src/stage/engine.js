import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { clonePose, removeKey, sampleCameraKeys, sampleKeys, stretchKeys, upsertKey } from '../anim.js';
import { gradeFrame } from './grade.js';
import { leanForReveal, limbOffset } from './limb.js';
import { loadPlanetMaps, ringDiscFromStrip, roughnessFromSpecular } from './maps.js';
import { buildKeys } from './paths.js';
import { addRingShadow, fresnelMaterial, nightMaterial } from './shaders.js';
import { displayRadius } from './sizes.js';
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

function belt(inner, outer, color = '#d9d0c4', count = 520) {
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
    color,
    size: 0.03,
    sizeAttenuation: true,
  }));
}

function milkyWay() {
  const count = 2200;
  const positions = new Float32Array(count * 3);
  const tilt = 1.05;
  const cosTilt = Math.cos(tilt);
  const sinTilt = Math.sin(tilt);
  for (let i = 0; i < count; i += 1) {
    const radius = 32 + Math.random() * 14;
    const theta = Math.random() * Math.PI * 2;
    const spread = (Math.random() - 0.5) ** 2 * 10 * (Math.random() < 0.5 ? -1 : 1);
    const x = Math.cos(theta) * radius;
    const y = spread;
    const z = Math.sin(theta) * radius;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y * cosTilt - z * sinTilt;
    positions[i * 3 + 2] = y * sinTilt + z * cosTilt;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    color: '#c5d0e6',
    size: 0.028,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
  }));
}

function makeLabel(name, radius) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f6f1e6';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = 'rgba(0, 0, 0, 0.7)';
  context.shadowBlur = 16;
  if (name === 'Planet Nine') {
    context.font = '600 52px Palatino, "Palatino Linotype", Georgia, serif';
    context.fillText('Planet Nine', 256, 44);
    context.font = '400 28px Palatino, "Palatino Linotype", Georgia, serif';
    context.fillText("artist's view", 256, 96);
  } else {
    context.font = '600 64px Palatino, "Palatino Linotype", Georgia, serif';
    context.fillText(name, 256, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  }));
  sprite.scale.set(0.7, 0.175, 1);
  sprite.position.y = radius * 1.45 + 0.08;
  sprite.visible = false;
  sprite.userData.forgeLabel = true;
  return sprite;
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

function copyKeys(keys) {
  return JSON.parse(JSON.stringify(keys || []));
}

export function createStage(canvas, hooks) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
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
  controls.enableDamping = !reducedMotion;
  controls.autoRotate = false;
  controls.maxDistance = 48;
  controls.minDistance = 0.5;
  controls.update();
  const homeCamera = {
    radius: controls.getDistance(),
    phi: controls.getPolarAngle(),
    theta: controls.getAzimuthalAngle(),
    target: [controls.target.x, controls.target.y, controls.target.z],
  };

  const sunLight = new THREE.PointLight('#fff6e4', 34, 0, 2);
  sunLight.position.set(0, 0, 0);
  const key = new THREE.DirectionalLight('#fff4df', 0);
  key.position.set(6, 3.2, 4);
  const rim = new THREE.AmbientLight('#9eb0c8', 0.16);
  scene.add(sunLight, key, rim);
  const stars = starField();
  const galaxy = milkyWay();
  scene.add(stars, galaxy);

  function makeComposer(gl) {
    const composer = new EffectComposer(gl);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.38, 0.84));
    return composer;
  }

  const composer = makeComposer(renderer);

  const objects = [];
  const helper = new THREE.BoxHelper(new THREE.Object3D(), '#e0a15a');
  helper.visible = false;
  scene.add(helper);

  let cameraKeys = [];
  let clipDuration = ORBIT_SECONDS;
  let selectedId = null;
  let raf = 0;
  let exportRenderer = null;
  let exportComposer = null;
  let holdCamera = false;
  const scaleScratch = new THREE.Vector3();
  let namesOn = false;
  let orbitMode = 'cinematic';
  let sizeMode = 'compressed';
  let detail = '2k';

  function emit() {
    hooks.onChange(snapshot());
  }

  function find(id) {
    return objects.find((item) => item.id === id) || null;
  }

  function visibleObjects() {
    return objects.filter((item) => !item.hidden);
  }

  function snapshot() {
    return {
      selectedId,
      keyLight: key.intensity,
      rimLight: rim.intensity,
      orbitMode,
      sizeMode,
      detail,
      namesOn,
      clipDuration,
      cameraKeys: cameraKeys.map((item) => item.t),
      objects: visibleObjects().map((item) => ({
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

  function hideItem(item) {
    item.hidden = true;
    item.root.visible = false;
  }

  function showItem(item) {
    item.hidden = false;
    item.root.visible = true;
  }

  function dropUserItem(item) {
    item.root.removeFromParent();
    if (item.label) {
      item.label.material.map?.dispose();
      item.label.material.dispose();
    }
    item.visual.geometry?.dispose();
    item.visual.material?.dispose();
    const index = objects.indexOf(item);
    if (index >= 0) objects.splice(index, 1);
  }

  function removeSelected() {
    const item = find(selectedId);
    if (!item || item.hidden) return;
    if (item.builtin) {
      hideItem(item);
      objects.forEach((entry) => {
        if (entry !== item && item.root.contains(entry.root)) hideItem(entry);
      });
      select(visibleObjects().at(-1)?.id || null);
      return;
    }
    const drop = new Set([item]);
    item.root.traverse((node) => {
      objects.forEach((entry) => {
        if (entry.mesh === node || entry.visual === node || entry.root === node) drop.add(entry);
      });
    });
    drop.forEach((entry) => dropUserItem(entry));
    select(visibleObjects().at(-1)?.id || null);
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

  function worldTarget(item) {
    const point = new THREE.Vector3();
    item.visual.getWorldPosition(point);
    return [point.x, point.y, point.z];
  }

  function wideShot() {
    cameraKeys = [];
    applyCamera(homeCamera);
    emit();
  }

  // Camera keys store OrbitControls spherical values. The target is the body's
  // world position. No second camera frame is built here.
  function trackShot(name, duration = ORBIT_SECONDS) {
    const item = objects.find((entry) => entry.name === name);
    if (!item) return false;
    showItem(item);
    const span = Math.max(1, Number(duration) || ORBIT_SECONDS);
    const bodyRadius = item.drawRadius || item.visual.geometry?.parameters?.radius || 0.2;
    const endRadius = Math.max(0.7, bodyRadius * 5.5);
    cameraKeys = [];
    const samples = 9;
    const keys = [];
    for (let i = 0; i < samples; i += 1) {
      const u = i / (samples - 1);
      applyTime(u * span);
      keys.push({
        t: u * span,
        pose: {
          radius: 12 + (endRadius - 12) * u,
          phi: 1.05 + (0.8 - 1.05) * u,
          theta: 0.35 + 0.55 * u,
          target: worldTarget(item),
        },
      });
    }
    cameraKeys = keys;
    applyTime(0);
    select(item.id);
    helper.visible = false;
    return true;
  }

  function setNames(visible) {
    namesOn = Boolean(visible);
    for (const entry of objects) {
      if (entry.label) entry.label.visible = namesOn;
    }
    emit();
  }

  function setClipDuration(next) {
    const span = Math.max(1, Number(next) || ORBIT_SECONDS);
    if (Math.abs(span - clipDuration) < 1e-6) return;
    for (const item of objects) item.keys = stretchKeys(item.keys, clipDuration, span);
    cameraKeys = stretchKeys(cameraKeys, clipDuration, span);
    clipDuration = span;
    emit();
  }

  // Sun starts hidden behind Planet Nine and rises onto the limb.
  // Each key is an OrbitControls spherical pose. The offset is not a second camera frame.
  function limbShot(duration = ORBIT_SECONDS) {
    const item = objects.find((entry) => entry.name === 'Planet Nine');
    const sun = objects.find((entry) => entry.name === 'Sun');
    if (!item || !sun) return false;
    showItem(item);
    showItem(sun);
    const span = Math.max(1, Number(duration) || clipDuration);
    const bodyRadius = item.drawRadius || item.visual.geometry?.parameters?.radius || 0.18;
    cameraKeys = [];
    const samples = 9;
    const keys = [];
    for (let i = 0; i < samples; i += 1) {
      const u = i / (samples - 1);
      applyTime(u * span);
      const planet = worldTarget(item);
      const sunPos = worldTarget(sun);
      const distance = 1.5 + (1.12 - 1.5) * u;
      const sunRadius = sun.drawRadius || 0.62;
      const lean = leanForReveal(planet, sunPos, distance, bodyRadius, sunRadius, u);
      const offset = limbOffset(planet, sunPos, distance, lean);
      const spherical = new THREE.Spherical().setFromVector3(new THREE.Vector3(offset[0], offset[1], offset[2]));
      keys.push({
        t: u * span,
        pose: {
          radius: spherical.radius,
          phi: spherical.phi,
          theta: spherical.theta,
          target: planet,
        },
      });
    }
    cameraKeys = keys;
    applyTime(0);
    select(item.id);
    helper.visible = false;
    namesOn = false;
    for (const entry of objects) {
      if (entry.label) entry.label.visible = false;
    }
    return true;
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
    composer.setSize(width, height);
  }

  function syncEllipse(item) {
    if (!item.ellipse) return;
    const real = orbitMode === 'real' && item.name !== 'Planet Nine';
    if (item.circle) item.circle.visible = !real;
    item.ellipse.visible = real;
    if (!real) return;
    const points = item.keys.map((key) => new THREE.Vector3(
      key.pose.position[0],
      key.pose.position[1],
      key.pose.position[2],
    ));
    item.ellipse.geometry.dispose();
    item.ellipse.geometry = new THREE.BufferGeometry().setFromPoints(points);
  }

  function applyBodySize(item) {
    if (!item.artistic) return;
    const radius = displayRadius(item.name, item.artistic.radius, sizeMode);
    item.drawRadius = radius;
    const factor = radius / item.artistic.radius;
    item.visual.scale.setScalar(factor);
    if (item.atmosphere) item.atmosphere.scale.setScalar(factor);
    if (item.disk) item.disk.scale.setScalar(factor);
    if (item.glow) item.glow.scale.set(radius * 2.8, radius * 2.8, 1);
  }

  function applyOrbitMode(mode) {
    orbitMode = mode === 'real' ? 'real' : 'cinematic';
    for (const item of objects) {
      if (!item.builtin || !item.artistic || item.artistic.distance <= 0) continue;
      const built = buildKeys(item.name, item.artistic, clipDuration, orbitMode);
      item.keys = built.keys;
      item.base = clonePose(built.keys[0].pose);
      item.root.rotation.x = built.incline;
      syncEllipse(item);
      applyPose(item.mesh, item.keys[0].pose);
    }
  }

  function applySizeMode(mode) {
    sizeMode = mode === 'true' ? 'true' : 'compressed';
    objects.forEach((item) => applyBodySize(item));
  }

  function paintMaps(maps) {
    const use = (name, texture, extra = {}) => {
      const item = objects.find((entry) => entry.name === name);
      if (!item || !texture) return;
      const material = item.visual.material;
      if ('map' in material) material.map = texture;
      if (material.color) material.color.set('#ffffff');
      Object.assign(material, extra);
      material.needsUpdate = true;
    };
    use('Sun', maps.sun);
    use('Mercury', maps.mercury, { roughness: 0.92 });
    use('Venus', maps.venus, { roughness: 0.55 });
    use('Earth', maps.earthDay, { roughness: 1, metalness: 0.02 });
    use('Moon', maps.moon, { roughness: 0.96 });
    use('Mars', maps.mars, { roughness: 0.9 });
    use('Jupiter', maps.jupiter, { roughness: 0.55 });
    use('Saturn', maps.saturn, { roughness: 0.58 });
    use('Uranus', maps.uranus, { roughness: 0.5 });
    use('Neptune', maps.neptune, { roughness: 0.5 });
    use('Pluto', maps.pluto, { roughness: 0.9 });
    const earth = objects.find((entry) => entry.name === 'Earth');
    if (earth && maps.earthNormal) {
      earth.visual.material.normalMap = maps.earthNormal;
      earth.visual.material.normalScale = new THREE.Vector2(0.7, 0.7);
    }
    if (earth && maps.earthSpecular) {
      const roughness = roughnessFromSpecular(maps.earthSpecular);
      if (roughness) earth.visual.material.roughnessMap = roughness;
    }
    if (earth && maps.earthNight && !earth.night) {
      const night = new THREE.Mesh(
        new THREE.SphereGeometry(earth.artistic.radius * 1.004, 64, 40),
        nightMaterial(maps.earthNight),
      );
      earth.visual.add(night);
      earth.night = night;
    } else if (earth?.night && maps.earthNight) {
      earth.night.material.uniforms.map.value = maps.earthNight;
    }
    if (earth?.clouds && maps.earthClouds) {
      earth.clouds.material.map = maps.earthClouds;
      earth.clouds.material.needsUpdate = true;
    }
    const saturn = objects.find((entry) => entry.name === 'Saturn');
    if (saturn?.disk && maps.saturnRing) {
      const ring = ringDiscFromStrip(maps.saturnRing);
      if (ring) {
        saturn.disk.material.map = ring;
        saturn.disk.material.alphaMap = null;
        saturn.disk.material.color.set('#ffffff');
        saturn.disk.material.transparent = true;
        saturn.disk.material.needsUpdate = true;
      }
    }
    if (maps.sky) {
      maps.sky.mapping = THREE.EquirectangularReflectionMapping;
      maps.sky.colorSpace = THREE.SRGBColorSpace;
      scene.background = maps.sky;
      stars.visible = false;
      galaxy.visible = false;
    }
  }

  async function setDetail(level) {
    const next = level === '8k' ? '8k' : '2k';
    detail = next;
    const maps = await loadPlanetMaps(next);
    paintMaps(maps);
    emit();
  }

  function recordObject(item) {
    return {
      id: item.id,
      name: item.name,
      type: item.type,
      builtin: Boolean(item.builtin),
      hidden: Boolean(item.hidden),
      color: `#${item.visual.material.color.getHexString()}`,
      roughness: item.visual.material.roughness ?? 0.5,
      metalness: item.visual.material.metalness ?? 0,
      keys: copyKeys(item.keys),
      base: clonePose(item.base),
    };
  }

  function writeSaved(item, saved) {
    if (saved.color && item.visual.material.color) item.visual.material.color.set(saved.color);
    if ('roughness' in item.visual.material && Number.isFinite(saved.roughness)) {
      item.visual.material.roughness = saved.roughness;
    }
    if ('metalness' in item.visual.material && Number.isFinite(saved.metalness)) {
      item.visual.material.metalness = saved.metalness;
    }
    item.keys = copyKeys(saved.keys);
    item.base = saved.base ? clonePose(saved.base) : poseFromMesh(item.mesh);
    if (item.builtin) {
      if (saved.hidden) hideItem(item);
      else showItem(item);
      if (item.artistic) {
        const built = item.artistic.distance > 0
          ? buildKeys(item.name, item.artistic, clipDuration, orbitMode)
          : null;
        item.root.rotation.x = built ? built.incline : 0;
        syncEllipse(item);
      }
    }
    const pose = item.keys[0]?.pose || item.base;
    if (pose) applyPose(item.mesh, pose);
  }

  function serialize() {
    return {
      version: 1,
      clipDuration,
      namesOn,
      orbitMode,
      sizeMode,
      detail,
      keyLight: key.intensity,
      rimLight: rim.intensity,
      cameraKeys: copyKeys(cameraKeys),
      objects: objects.map(recordObject),
    };
  }

  function restore(data) {
    if (!data || data.version !== 1) return false;
    clipDuration = Math.max(1, Number(data.clipDuration) || ORBIT_SECONDS);
    orbitMode = data.orbitMode === 'real' ? 'real' : 'cinematic';
    sizeMode = data.sizeMode === 'true' ? 'true' : 'compressed';
    namesOn = Boolean(data.namesOn);
    key.intensity = Number.isFinite(data.keyLight) ? data.keyLight : key.intensity;
    rim.intensity = Number.isFinite(data.rimLight) ? data.rimLight : rim.intensity;
    cameraKeys = copyKeys(data.cameraKeys);
    const incoming = Array.isArray(data.objects) ? data.objects : [];
    const userSaved = incoming.filter((entry) => !entry.builtin);
    objects.filter((item) => !item.builtin).slice().forEach((item) => dropUserItem(item));
    incoming.filter((entry) => entry.builtin).forEach((saved) => {
      const item = objects.find((entry) => entry.builtin && entry.name === saved.name);
      if (item) writeSaved(item, saved);
    });
    userSaved.forEach((saved) => {
      const item = addObject(saved.type || 'sphere', saved.name, saved.base, { silent: true });
      if (saved.id) {
        item.id = saved.id;
        const number = Number(String(saved.id).replace(/\D/g, ''));
        if (number >= nextId) nextId = number + 1;
      }
      writeSaved(item, saved);
    });
    applySizeMode(sizeMode);
    setNames(namesOn);
    applyTime(0);
    if (data.detail && data.detail !== detail) setDetail(data.detail);
    return true;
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

  const bodyPoint = new THREE.Vector3();

  // Orbit rings are thin at the wide distance and become pale bands once the
  // camera is close enough to see a planet fill the frame.
  function fadeOrbits() {
    const dist = controls.getDistance();
    const fade = THREE.MathUtils.smoothstep(dist, 2, 5.5);
    for (const item of objects) {
      if (item.circle) item.circle.material.opacity = 0.55 * fade;
      if (item.ellipse) item.ellipse.material.opacity = 0.7 * fade;
    }
  }

  // One screen size for every name. The Sun used to scale with its radius.
  function placeLabels() {
    const targetDist = Math.max(0.4, controls.getDistance());
    const base = targetDist * 0.075;
    for (const item of objects) {
      if (!item.label) continue;
      item.visual.getWorldPosition(bodyPoint);
      const depth = Math.max(0.4, camera.position.distanceTo(bodyPoint));
      const width = Math.max(0.08, base * (depth / targetDist));
      const w = item.name === 'Planet Nine' ? width * 1.28 : width;
      item.label.scale.set(w, w * 0.25, 1);
      const radius = item.drawRadius || item.artistic?.radius || 0.2;
      item.label.position.y = radius * 1.45 + w * 0.16;
    }
  }

  function updateRingShadows() {
    for (const item of objects) {
      if (!item.shadow || !item.disk) continue;
      item.disk.updateWorldMatrix(true, false);
      item.disk.getWorldPosition(item.shadow.uCenter.value);
      item.disk.getWorldDirection(item.shadow.uNormal.value);
      const factor = item.disk.getWorldScale(scaleScratch).x;
      item.shadow.uInner.value = item.artistic.radius * 1.45 * factor;
      item.shadow.uOuter.value = item.artistic.radius * 2.35 * factor;
    }
  }

  function tick() {
    if (!holdCamera) controls.update();
    fadeOrbits();
    placeLabels();
    updateRingShadows();
    composer.render();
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
      exportRenderer.setPixelRatio(1);
      exportComposer = makeComposer(exportRenderer);
    }
    const previousAspect = camera.aspect;
    exportRenderer.setSize(width, height, false);
    exportComposer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fadeOrbits();
    placeLabels();
    updateRingShadows();
    exportComposer.render();
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    return exportRenderer.domElement;
  }

  function captureFrame(width, height) {
    const still = renderStill(width, height);
    return new Promise((resolve, reject) => {
      still.toBlob((blob) => {
        if (!blob) reject(new Error('Could not grab the frame'));
        else resolve(blob);
      }, 'image/png');
    });
  }

  async function exportClip({ frames, fps, width, height, duration, onProgress }) {
    holdCamera = true;
    const graded = document.createElement('canvas');
    const { encodeMp4 } = await import('./encode.js');
    try {
      return await encodeMp4(graded, {
        frames,
        fps,
        width,
        height,
        onProgress,
        drawFrame: (index) => {
          applyTime(Math.min(duration, index / fps));
          gradeFrame(renderStill(width, height), graded);
        },
      });
    } finally {
      holdCamera = false;
    }
  }

  function addBody(spec) {
    const plane = new THREE.Group();
    plane.rotation.x = spec.inclination || 0;
    let circle = null;
    if (spec.distance > 0) {
      circle = orbitRing(spec.distance, spec.ringColor || '#cbb892');
      plane.add(circle);
    }
    const ellipse = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: spec.ringColor || '#cbb892', transparent: true, opacity: 0.7 }),
    );
    ellipse.visible = false;
    ellipse.frustumCulled = false;
    if (spec.distance > 0) plane.add(ellipse);

    const pivot = new THREE.Group();
    plane.add(pivot);

    const globe = new THREE.Mesh(
      new THREE.SphereGeometry(spec.radius, spec.segments || 48, 32),
      spec.material,
    );
    if (spec.axis) globe.rotation.z = spec.axis;
    pivot.add(globe);

    let clouds = null;
    if (spec.clouds) {
      clouds = new THREE.Mesh(
        new THREE.SphereGeometry(spec.radius * 1.035, 40, 28),
        new THREE.MeshStandardMaterial({
          map: spec.clouds,
          transparent: true,
          depthWrite: false,
          roughness: 1,
          metalness: 0,
        }),
      );
      globe.add(clouds);
    }
    let atmosphere = null;
    if (spec.atmosphere) {
      const shell = spec.fresnel ? spec.radius * 1.045 : spec.radius * 1.14;
      atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(shell, 48, 32),
        spec.fresnel
          ? fresnelMaterial(spec.atmosphere)
          : new THREE.MeshBasicMaterial({
            color: spec.atmosphere,
            transparent: true,
            opacity: 0.2,
            side: THREE.BackSide,
          }),
      );
      pivot.add(atmosphere);
    }
    let disk = null;
    if (spec.disk) {
      disk = new THREE.Mesh(
        new THREE.RingGeometry(spec.radius * 1.45, spec.radius * 2.35, 96),
        new THREE.MeshStandardMaterial({
          map: ringTexture(),
          color: '#f3e6c8',
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          roughness: 0.8,
          metalness: 0,
        }),
      );
      disk.rotation.x = -Math.PI / 2.35;
      pivot.add(disk);
    }
    let glow = null;
    if (spec.glow) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      sprite.scale.set(spec.radius * 2.8, spec.radius * 2.8, 1);
      pivot.add(sprite);
      glow = sprite;
    }

    const label = makeLabel(spec.name, spec.radius);
    pivot.add(label);

    const item = addObject('sphere', spec.name, null, {
      mesh: pivot,
      visual: globe,
      root: plane,
      parent: spec.parent || scene,
      silent: true,
      spinner: globe,
      spinRate: spec.spinRate || 0,
    });
    item.label = label;
    item.builtin = true;
    item.artistic = {
      radius: spec.radius,
      distance: spec.distance,
      turns: spec.turns,
      phase: spec.phase || 0,
      inclination: spec.inclination || 0,
    };
    item.drawRadius = spec.radius;
    item.clouds = clouds;
    item.atmosphere = atmosphere;
    item.disk = disk;
    item.glow = glow;
    item.circle = circle;
    item.ellipse = spec.distance > 0 ? ellipse : null;
    item.shadow = spec.ringShadow ? addRingShadow(spec.material) : null;
    if (spec.distance > 0) {
      const built = buildKeys(spec.name, item.artistic, ORBIT_SECONDS, 'cinematic');
      item.keys = built.keys;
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
    atmosphere: '#8ec8ff',
    fresnel: true,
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
    ringShadow: true,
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
  scene.add(belt(7.65, 8.2, '#9eb4c0', 420));
  addBody({
    name: 'Planet Nine',
    radius: 0.18,
    distance: 8.45,
    turns: 0.1,
    phase: 4.2,
    inclination: 0.28,
    spinRate: 0.55,
    atmosphere: '#9fd4e0',
    fresnel: true,
    ringColor: '#7eb8c4',
    material: lit(iceTexture('#143e48'), 0.4),
  });

  select(earth.item.id);
  loadPlanetMaps('2k').then((maps) => {
    paintMaps(maps);
    emit();
  });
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
    trackShot,
    wideShot,
    limbShot,
    setNames,
    setClipDuration,
    captureFrame,
    cameraState: cameraPose,
    setKeyLight: (value) => {
      key.intensity = value;
      emit();
    },
    setRimLight: (value) => {
      rim.intensity = value;
      emit();
    },
    setOrbitMode: (mode) => {
      applyOrbitMode(mode);
      applyTime(0);
      emit();
    },
    setSizeMode: (mode) => {
      applySizeMode(mode);
      emit();
    },
    setDetail,
    serialize,
    restore,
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
      composer.dispose();
      renderer.dispose();
      exportComposer?.dispose();
      exportRenderer?.dispose();
    },
  };
}

export { ASPECTS };
