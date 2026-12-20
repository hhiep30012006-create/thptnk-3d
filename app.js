import {schoolSports} from './assets/field-day.js';
import * as THREE from 'three';
import { createCampusActivities, createCampusProp } from './campus-activities.js';
import { connectClassroomGalleries, isCurrentSchoolClass, relocateClassroomStairs, setDeskPose, updateSchoolClassSigns } from './campus-classrooms.js';
import { setParkingPose } from './campus-parking.js';
import { LightingController, BASE_SHADOWS, CLEAR_DAY_SHADOWS, CLEAR_SUMMER_MORNING, daytimeOvercast, visualPresets, formatLocalClock } from './campus-lighting.js';
import { createPresencePanel, PRESENCE_HEARTBEAT_MS, PRESENCE_IDLE_MS } from './campus-presence.js';
import { createCampusSound } from './campus-audio.js';
import { createFlowerBouquet } from './campus-flowers.js';
import { addTeachersDayBanner, teachersDayBackdropName } from './campus-banner.js';
import { createCampusTraffic } from './campus-traffic.js';
import { createRides } from './assets/rides.js';
import { createCampusMap } from './campus-map.js';
import { createFestival } from './assets/festival.js';
import { CameraController, CameraMode, CAMERA_VIEWS, createCameraProbe } from './campus-camera.js';
import { createMorningSunbeams, createMorningStructureShadows } from './campus-morning-light.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';

const $ = selector => document.querySelector(selector);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xddf0ff);
scene.fog = new THREE.FogExp2(0xddf0ff, .00245);
let campusFogDensity = scene.fog.density;
const OVERVIEW_SHADOW_SPAN = { mobile: 5, desktop: 8 };

const mobile = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(any-pointer: coarse)').matches);
document.body.classList.toggle('mobile-campus', mobile);
const maxPixelRatio = mobile ? 1.25 : 1.5;
let renderScale = 1;
let frameSampleTime = 0;
let frameSampleCount = 0;
const moveStick = new THREE.Vector2();
let nextShadowUpdate = 0;
const projectedLabel = new THREE.Vector3();
const projectedChatBubble = new THREE.Vector3();
let nextNameTagCheck = 0;
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 900);
const renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: 'high-performance' });
updateRenderResolution();
renderer.setSize(innerWidth, innerHeight);
const baseShadowFilter = mobile ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
renderer.shadowMap.type = baseShadowFilter;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.setAttribute('aria-label', 'Góc nhìn tham quan khuôn viên');
renderer.domElement.tabIndex = 0;
renderer.domElement.style.outline = 'none';
let stage = $('#stage');
if (!stage) {
  stage = document.createElement('div');
  stage.id = 'stage';
  document.body.prepend(stage);
}
stage.appendChild(renderer.domElement);

function updateRenderResolution() {
  const pixelBudget = 1920 * 1080;
  const viewArea = Math.max(1, innerWidth * innerHeight);
  const ratio = Math.min(devicePixelRatio || 1, maxPixelRatio, Math.sqrt(pixelBudget / viewArea));
  renderer.setPixelRatio(ratio * renderScale);
}

function adjustRenderScale(delta) {
  if (!started || document.hidden) return;
  frameSampleTime += Math.min(delta, .5);
  frameSampleCount++;
  if (frameSampleTime < 1.5) return;
  const average = frameSampleTime / frameSampleCount;
  frameSampleTime = frameSampleCount = 0;
  const previous = renderScale;
  if (average > 1 / 32) renderScale = Math.max(.55, renderScale - .15);
  else if (average < 1 / 54) renderScale = Math.min(1, renderScale + .05);
  if (previous !== renderScale) updateRenderResolution();
}

const hemisphereLight = new THREE.HemisphereLight(0xf0f8ff, 0xefe6d8, 1.3);
const ambientLight = new THREE.AmbientLight(0xffffff, .55);
const sun = new THREE.DirectionalLight(0xfff9ed, 2.2);
const duskFill = new THREE.DirectionalLight(0xffa458, 0);
sun.castShadow = true;
const baseShadowSize = mobile ? BASE_SHADOWS.mobileSize : BASE_SHADOWS.desktopSize;
const limitedHardware = (navigator.deviceMemory > 0 && navigator.deviceMemory < 4)
  || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
const clearShadowSize = Math.min(renderer.capabilities.maxTextureSize,
  mobile ? (limitedHardware ? CLEAR_DAY_SHADOWS.weakSize : CLEAR_DAY_SHADOWS.mobileSize)
    : (limitedHardware ? BASE_SHADOWS.desktopSize : CLEAR_DAY_SHADOWS.desktopSize));
const clearShadowSpan = mobile ? CLEAR_DAY_SHADOWS.mobileHalfSpan : CLEAR_DAY_SHADOWS.desktopHalfSpan;
sun.shadow.mapSize.setScalar(baseShadowSize);
Object.assign(sun.shadow.camera, { left: -BASE_SHADOWS.x, right: BASE_SHADOWS.x, top: BASE_SHADOWS.y, bottom: -BASE_SHADOWS.y, near: .5, far: 128 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = BASE_SHADOWS.normalBias;
sun.shadow.bias = BASE_SHADOWS.bias;
sun.shadow.radius = BASE_SHADOWS.radius;
scene.add(hemisphereLight, ambientLight, sun, sun.target, duskFill);
const treeShadowLimit = mobile ? 8 : 15;
const treeShadowAnchors = [];
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const crownShadows = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), depthOnly, treeShadowLimit);
const trunkShadows = new THREE.InstancedMesh(new THREE.CylinderGeometry(.6, 1, 1, 5), depthOnly, treeShadowLimit);
const characterShadowLimit = mobile ? 5 : 9;
const characterShadows = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.27, 1.28, 1, 6), depthOnly, characterShadowLimit);
characterShadows.name = 'MorningCharacterShadows';
for (const mesh of [crownShadows, trunkShadows, characterShadows]) {
  mesh.count = 0;
  mesh.visible = false;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
}
const shadowTransform = new THREE.Object3D();
const clearDayCasters = [];
const shadowSide = new THREE.Vector3();
const shadowUp = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);

// Atmospheric sky dome, a visible sun, and soft procedural cloud clusters.
const skyDome = new Sky();
skyDome.scale.setScalar(850);
skyDome.renderOrder = -10;
skyDome.material.depthWrite = false;
skyDome.material.transparent = true;
Object.assign(skyDome.material.uniforms, {
  dayOpacity: { value: 1 },
  morningMix: { value: 0 },
  morningHorizon: { value: new THREE.Color(0xf7fbff).multiplyScalar(1.15) },
  morningZenith: { value: new THREE.Color(0xa9d6fa) }
});
skyDome.material.fragmentShader = `
  uniform float dayOpacity;
  uniform float morningMix;
  uniform vec3 morningHorizon;
  uniform vec3 morningZenith;
` + skyDome.material.fragmentShader.replace('vec4( retColor, 1.0 )', `
  vec4( mix(retColor, mix(
    mix(morningHorizon, morningZenith, smoothstep(-.025, .63, direction.y)),
    vec3(1.66, 1.57, 1.38), .30 * pow(max(cosTheta, 0.0), 69.0)
  ), morningMix), dayOpacity )
`);
scene.add(skyDome);
skyDome.material.uniforms.turbidity.value = 4.8;
skyDome.material.uniforms.rayleigh.value = 2.1;
skyDome.material.uniforms.mieCoefficient.value = 0.006;
skyDome.material.uniforms.mieDirectionalG.value = 0.9;

function makeSunGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,3,64,64,64);
  gradient.addColorStop(0, 'rgba(255,255,250,1)');
  gradient.addColorStop(0.12, 'rgba(255,253,244,.91)');
  gradient.addColorStop(0.36, 'rgba(255,249,228,.28)');
  gradient.addColorStop(1, 'rgba(255,248,226,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeMoonGlowTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(64,64,8,64,64,64);
  gradient.addColorStop(0,'rgba(235,242,255,.72)');
  gradient.addColorStop(0.35,'rgba(195,211,245,.24)');
  gradient.addColorStop(1,'rgba(170,192,235,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

const sunDirection = new THREE.Vector3(0,1,0);
let morningBeams, morningStructureShadows;
const sunDisk = new THREE.Sprite(new THREE.SpriteMaterial({
  color: 0xfff0c4, map: makeSunGlowTexture(), transparent: true,
  depthWrite: false, fog: false, toneMapped: false
}));
sunDisk.name = 'MorningSunGlare';
const morningGlare = new THREE.Color(0xfffdf5);
const sunsetGlare = new THREE.Color(0xffc483);
sunDisk.scale.set(58,58,1);
sunDisk.renderOrder = 5;
scene.add(sunDisk);
const sunCore = new THREE.Mesh(
  new THREE.SphereGeometry(1, 20, 14),
  new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, depthWrite: false, fog: false, toneMapped: false })
);
sunCore.scale.setScalar(5.5);
sunCore.renderOrder = 6;
scene.add(sunCore);
const moonDisk = new THREE.Sprite(new THREE.SpriteMaterial({
  color:0xe7edff,map:makeMoonGlowTexture(),transparent:true,opacity:0,
  depthWrite:false,fog:false,toneMapped:false
}));
moonDisk.scale.set(24,24,1);
moonDisk.renderOrder=5;
scene.add(moonDisk);
const moonCore = new THREE.Mesh(
  new THREE.SphereGeometry(1,20,14),
  new THREE.MeshBasicMaterial({color:0xe7edff,transparent:true,opacity:0,depthWrite:false,fog:false,toneMapped:false})
);
moonCore.scale.setScalar(2.5);
moonCore.renderOrder=6;
scene.add(moonCore);
const lampAnchors = [];
const campusLampLights = Array.from({ length: mobile ? 3 : 6 }, () => {
  const light = new THREE.PointLight(0xffd59a, 0, 22, 2);
  light.visible = false;
  scene.add(light);
  return light;
});
let nextNightLightUpdate = 0;
let exteriorLightBudget = () => campusLampLights.length;
const glowingLampMaterials=[];

const cloudClusters = [];
const clearCloudWisps = [];
const cloudGeometry = new THREE.SphereGeometry(1, 12, 8);
let cloudSeed = 7519;
function cloudRandom() {
  cloudSeed = (cloudSeed * 16807) % 2147483647;
  return (cloudSeed - 1) / 2147483646;
}
const cloudTransform = new THREE.Object3D();
const cloudLimit = mobile ? 12 : 36;
for (let i = 0; i < cloudLimit; i++) {
  const group = new THREE.Group();
  const materials = [];
  const centerX = -160 + cloudRandom() * 320;
  const centerZ = -150 + cloudRandom() * 235;
  const height = 42 + cloudRandom() * 32;
  group.position.set(centerX, height, centerZ);
  group.userData.basePosition = group.position.clone();
  group.userData.phase = cloudRandom() * Math.PI * 2;
  const puffCount = 5 + Math.floor(cloudRandom() * 4);
  const material = new THREE.MeshBasicMaterial({
    color: 0xf5f7f8, transparent: true, opacity: 0.7,
    depthWrite: false, fog: false, toneMapped: false
  });
  const puffs = new THREE.InstancedMesh(cloudGeometry, material, puffCount);
  for (let j = 0; j < puffCount; j++) {
    const spread = j === 0 ? 0 : (cloudRandom() - 0.5) * 18;
    cloudTransform.position.set(spread, (j === 0 ? 0 : cloudRandom() * 3), (cloudRandom() - 0.5) * 8);
    cloudTransform.scale.set(8 + cloudRandom() * 7, 2.8 + cloudRandom() * 2.2, 5 + cloudRandom() * 5);
    cloudTransform.updateMatrix();
    puffs.setMatrixAt(j, cloudTransform.matrix);
  }
  puffs.computeBoundingSphere();
  group.add(puffs);
  materials.push(material);
  group.visible = false;
  group.renderOrder = -2;
  scene.add(group);
  cloudClusters.push({ group, materials, index: i });
}

// One procedural alpha texture for the few thin summer clouds; shadowless and softly feathered.
function buildSummerCloudWisps() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const context = canvas.getContext('2d');
  for (const [x, y, width, height, alpha] of [
    [62, 33, 60, 12, .46], [111, 28, 77, 17, .63], [164, 33, 76, 12, .62],
    [202, 39, 52, 8, .34], [82, 42, 68, 6, .36]
  ]) {
    context.save();
    context.translate(x, y); context.scale(width, height);
    const edge = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    edge.addColorStop(0, `rgba(255,255,255,${alpha})`);
    edge.addColorStop(.45, `rgba(255,255,255,${alpha * .64})`);
    edge.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = edge; context.fillRect(-1, -1, 2, 2);
    context.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const placements = [
    [-81, 39, -112, 43, 11], [39, 36, -126, 50, 10], [102, 42, -62, 34, 9],
    [-103, 46, 38, 37, 8], [30, 37, 77, 47, 11], [115, 42, 83, 37, 9]
  ];
  const wispCount = Math.round(CLEAR_SUMMER_MORNING.clouds * 50);
  for (const [index, [x, y, z, width, height]] of placements.slice(0, wispCount).entries()) {
    if (mobile && index % 2) continue;
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(width, height, 1);
    sprite.renderOrder = -2;
    sprite.visible = false;
    scene.add(sprite);
    clearCloudWisps.push({ sprite, x, z, phase: index * 1.65 });
  }
  return material;
}
const summerCloudMaterial = buildSummerCloudWisps();

// Campus weather is descriptive; the player's device clock selects lighting.
const SCHOOL_WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=20.6978014&longitude=106.4686006&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,weather_code,cloud_cover,wind_speed_10m&timezone=Asia%2FHo_Chi_Minh';
const environmentStatus = $('#environmentStatus');
const mobileEnvironmentClock = $('#mobileEnvironmentClock');
const environment = { cloudCover: 0, weatherCode: 0, temperature: null, rain: 0, windSpeed: 0, updatedAt: null, unavailable: false };

function weatherLabel(code) {
  if ([0].includes(code)) return 'Trời quang';
  if ([1].includes(code)) return 'Ít mây';
  if ([2].includes(code)) return 'Mây rải rác';
  if ([3].includes(code)) return 'Nhiều mây';
  if ([45, 48].includes(code)) return 'Sương mù';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Mưa phùn';
  if ([61, 63, 65, 66, 67].includes(code)) return 'Trời mưa';
  if ([80, 81, 82].includes(code)) return 'Mưa rào';
  if ([95, 96, 99].includes(code)) return 'Mưa dông';
  return 'Thời tiết hiện tại';
}

const dayColors = ['sky', 'horizon', 'zenith', 'sun', 'ambient', 'ground', 'fog'];
const dayValues = ['power', 'duskPower', 'fill', 'ambientFill', 'exposure', 'morning', 'night', 'sunset', 'fogDensity', 'lamps', 'clouds', 'clearSky'];
const scenesOfDay = visualPresets().map(preset => ({ ...preset,
  direction: new THREE.Vector3(...preset.direction).normalize(),
  ...Object.fromEntries(dayColors.map(field => [field, new THREE.Color(preset[field])]))
}));
const currentDay = { direction: new THREE.Vector3(), ...Object.fromEntries(dayColors.map(field => [field, new THREE.Color()])) };
const moonDirection = scenesOfDay[2].direction;
const cloudTint = new THREE.Color();
const warmCloud = new THREE.Color(0xffbe94);
const dayCloud = new THREE.Color(0xfff8eb);
const nightCloud = new THREE.Color(0x50617c);
const overcastTint = new THREE.Color(0xb9c4ce);

function makeStars() {
  const count = mobile ? 230 : 410;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let seed = 3047;
  function random() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (let i = 0; i < count; i++) {
    const azimuth = random() * Math.PI * 2;
    const y = .08 + random() * .91;
    const radius = Math.sqrt(1 - y * y);
    const shade = .48 + random() * .50;
    positions.set([Math.cos(azimuth) * radius * 575, y * 575, Math.sin(azimuth) * radius * 575], i * 3);
    colors.set([shade * .89, shade * .93, shade], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: mobile ? 1.3 : 1.65, sizeAttenuation: false, vertexColors: true,
    transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false
  }));
  stars.renderOrder = -9;
  stars.visible = false;
  scene.add(stars);
  return stars;
}
const nightStars = makeStars();

function sampleDay(from, to, t) {
  currentDay.direction.lerpVectors(from.direction, to.direction, t).normalize();
  for (const field of dayColors) currentDay[field].lerpColors(from[field], to[field], t);
  for (const field of dayValues) currentDay[field] = THREE.MathUtils.lerp(from[field], to[field], t);
}

function fitSunShadowCamera(clearSky, overview = 0) {
  const extra = overview * (mobile ? OVERVIEW_SHADOW_SPAN.mobile : OVERVIEW_SHADOW_SPAN.desktop);
  const shadowCamera = sun.shadow.camera;
  const x = THREE.MathUtils.lerp(BASE_SHADOWS.x, clearShadowSpan, clearSky) + extra;
  const y = THREE.MathUtils.lerp(BASE_SHADOWS.y, clearShadowSpan, clearSky) + extra;
  if (Math.abs(shadowCamera.right - x) > .02 || Math.abs(shadowCamera.top - y) > .02) {
    Object.assign(shadowCamera, { left: -x, right: x, top: y, bottom: -y });
    shadowCamera.updateProjectionMatrix();
  }
}

function applySunShadowSettings(clearSky) {
  const soft = clearSky > .015;
  const nextFilter = soft ? THREE.PCFSoftShadowMap : baseShadowFilter;
  const mapSize = soft ? clearShadowSize : baseShadowSize;
  const shadow = sun.shadow;
  const filterChanged = renderer.shadowMap.type !== nextFilter;
  if (shadow.mapSize.x !== mapSize || filterChanged) {
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.setScalar(mapSize);
    renderer.shadowMap.type = nextFilter;
    renderer.shadowMap.needsUpdate = true;
  }
  // The PCF/PCFSoft choice is a shader define in r170. Refresh receivers only when it changes.
  if (filterChanged) {
    const receivers = new Set();
    scene.traverse(mesh => {
      if (!mesh.isMesh || !mesh.receiveShadow) return;
      if (Array.isArray(mesh.material)) for (const material of mesh.material) receivers.add(material);
      else receivers.add(mesh.material);
    });
    for (const material of receivers) material.needsUpdate = true;
  }
  const lerp = THREE.MathUtils.lerp;
  shadow.normalBias = lerp(BASE_SHADOWS.normalBias, CLEAR_DAY_SHADOWS.normalBias, clearSky);
  shadow.bias = lerp(BASE_SHADOWS.bias, CLEAR_DAY_SHADOWS.bias, clearSky);
  // PCFSoft samples a small texel footprint on Three r170; radius remains useful for the legacy PCF path.
  shadow.radius = lerp(BASE_SHADOWS.radius, CLEAR_DAY_SHADOWS.radius, clearSky);
}

function applyDayLighting() {
  const { direction, sky, morning, night, sunset, clearSky } = currentDay;
  const overcast = daytimeOvercast(environment.cloudCover, morning);
  const clouds = THREE.MathUtils.lerp(currentDay.clouds, .8, overcast);
  const skyAlpha = 1 - night;
  skyDome.material.uniforms.dayOpacity.value = skyAlpha;
  skyDome.material.uniforms.morningMix.value = 1;
  skyDome.material.uniforms.morningHorizon.value.copy(currentDay.horizon).lerp(overcastTint, overcast * .72);
  skyDome.material.uniforms.morningZenith.value.copy(currentDay.zenith).lerp(overcastTint, overcast * .84);
  skyDome.material.uniforms.sunPosition.value.copy(direction).multiplyScalar(500);
  skyDome.material.uniforms.turbidity.value = 4.8 + sunset * 4;
  skyDome.visible = skyAlpha > .005;
  sunDirection.copy(direction);
  sun.position.copy(sun.target.position).addScaledVector(direction, 69);
  sun.color.copy(currentDay.sun);
  sun.intensity = currentDay.power * (1 - overcast * .56);
  duskFill.position.copy(direction).multiplyScalar(120);
  duskFill.color.copy(currentDay.sun);
  duskFill.intensity = currentDay.duskPower * (1 - clouds * .32);
  duskFill.visible = duskFill.intensity > 0;
  sunDisk.position.copy(direction).multiplyScalar(500);
  sunCore.position.copy(sunDisk.position);
  sunDisk.visible = sunCore.visible = skyAlpha > .005;
  sunDisk.material.color.lerpColors(morningGlare, sunsetGlare, sunset);
  sunCore.material.color.copy(sunDisk.material.color);
  sunDisk.material.opacity = skyAlpha * (1 - clouds * .38) * (1 - morning * .26);
  sunCore.material.opacity = skyAlpha * (1 - clouds * .32);
  sunDisk.scale.set(58 + morning * 15, 58 + morning * 15, 1);
  if (morningBeams) {
    morningBeams.visible = morning > .005;
    morningBeams.material.opacity = morning * .12;
  }
  if (morningStructureShadows) morningStructureShadows.visible = morning > .005 && clearSky <= .015;
  moonDisk.position.copy(moonDirection).multiplyScalar(500);
  moonCore.position.copy(moonDisk.position);
  moonDisk.visible = moonCore.visible = night > .005;
  moonDisk.material.opacity = night * .93;
  moonCore.material.opacity = night;
  nightStars.visible = night > .005;
  nightStars.material.opacity = night * (1 - clouds * .62);
  hemisphereLight.color.copy(currentDay.ambient);
  hemisphereLight.groundColor.copy(currentDay.ground);
  hemisphereLight.intensity = currentDay.fill;
  ambientLight.intensity = currentDay.ambientFill;
  renderer.toneMappingExposure = currentDay.exposure;
  scene.background.copy(sky);
  scene.fog.color.copy(currentDay.fog).lerp(overcastTint, overcast);
  campusFogDensity = currentDay.fogDensity + overcast * .0019;
  const coverage = Math.max(0, (clouds - .04) / .96);
  const visibleCount = Math.round(coverage * cloudClusters.length);
  cloudTint.copy(dayCloud).lerp(warmCloud, sunset).lerp(nightCloud, night);
  for (const cloud of cloudClusters) {
    cloud.group.visible = clearSky < .995 && cloud.index < visibleCount;
    for (const material of cloud.materials) {
      material.color.copy(cloudTint);
      material.opacity = (.24 + coverage * .44) * (1 - night * .65) * (1 - clearSky);
    }
  }
  summerCloudMaterial.opacity = clearSky * .86;
  for (const { sprite } of clearCloudWisps) sprite.visible = clearSky > .005;
  applySunShadowSettings(clearSky);
  for (const material of glowingLampMaterials) material.emissiveIntensity = currentDay.lamps * .9;
  updateNightLights();
}

function syncEnvironmentStatus(now = new Date()) {
  const weather = environment.temperature === null
    ? ''
    : weatherLabel(environment.weatherCode) + ' · ' + Math.round(environment.temperature) + '°C';
  const clockText = formatLocalClock(now);
  const label = scenesOfDay[lighting.phase].label;
  const hudText = '🕒 ' + clockText + (weather ? ' · ' + weather : ' · ' + label);
  if (environmentStatus.textContent !== hudText) environmentStatus.textContent = hudText;
  if (mobileEnvironmentClock.textContent !== clockText) mobileEnvironmentClock.textContent = clockText;
  environmentStatus.title = 'Giờ thiết bị · ' + label + (weather ? ' · Thời tiết Hải Phòng' : '');
}

function updateEnvironmentLighting() {
  applyDayLighting();
  syncEnvironmentStatus();
}

const lighting = new LightingController((from, to, weight) => {
  sampleDay(scenesOfDay[from], scenesOfDay[to], weight);
  applyDayLighting();
});

const previewView = new URLSearchParams(location.search).get('xem');
const daylightPreview = ['san', 'giaovien', 'hangrao', 'daylop', 'raotay', 'nhaxe', 'hanhlang', 'hiep06', 'duongchay', 'bongchuyen', 'nhiemvu','quocphong','keoco','cauca','ql37','congphu','xemay','xedap'].includes(previewView);
function syncLightingClock() {
  const now = new Date();
  const monotonic = performance.now();
  // Only architectural previews fix the sun, leaving the device clock live.
  const previewSun = daylightPreview ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10) : now;
  lighting.tick(previewSun, monotonic);
  lighting.frame(monotonic);
  syncEnvironmentStatus(now);
}

function updateNightLights() {
  const intensity = currentDay.lamps;
  const shouldReplace = performance.now() >= nextNightLightUpdate;
  if (shouldReplace) {
    nextNightLightUpdate = performance.now() + 250;
    lampAnchors.sort((a, b) => a.position.distanceToSquared(camera.position) - b.position.distanceToSquared(camera.position));
  }
  const budget = exteriorLightBudget();
  for (let i = 0; i < campusLampLights.length; i++) {
    const light = campusLampLights[i];
    const anchor = lampAnchors[i];
    if (!anchor || i >= budget || intensity < .002) { light.visible = false; light.intensity = 0; continue; }
    if (light.userData.anchor !== anchor) {
      light.userData.anchor = anchor;
      light.color.set(anchor.color);
      light.position.copy(anchor.position);
      light.distance = anchor.range;
    }
    light.visible = true;
    light.intensity = anchor.intensity * intensity;
  }
}

async function refreshCurrentWeather() {
  if (!navigator.onLine) return;
  try {
    const response = await fetch(SCHOOL_WEATHER_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Weather HTTP ${response.status}`);
    const data = await response.json();
    if (!data.current) throw new Error('Weather response is missing current conditions');
    environment.cloudCover = Number(data.current.cloud_cover ?? 0);
    environment.weatherCode = Number(data.current.weather_code ?? 0);
    environment.temperature = Number(data.current.temperature_2m);
    environment.rain = Number(data.current.rain ?? 0) + Number(data.current.showers ?? 0);
    environment.windSpeed = Math.max(0, Number(data.current.wind_speed_10m) || 0);
    environment.updatedAt = new Date();
    environment.unavailable = false;
    updateEnvironmentLighting();
  } catch (error) {
    console.warn('Không lấy được thời tiết hiện tại:', error);
    environment.unavailable = true;
    updateEnvironmentLighting();

  }
}

syncLightingClock();
refreshCurrentWeather();
setInterval(syncLightingClock, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncLightingClock(); });
window.addEventListener('pageshow', syncLightingClock);
setInterval(refreshCurrentWeather, 10 * 60 * 1000);
window.addEventListener('online', refreshCurrentWeather);

// Ground cover hides empty space between the modeled features in the GLB.
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(420, 280),
  new THREE.MeshStandardMaterial({ color: 0x777c69, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.48, -28);
ground.receiveShadow = true;
scene.add(ground);
const groundHalfWidth = ground.geometry.parameters.width / 2;
const groundHalfDepth = ground.geometry.parameters.height / 2;
const walkableGrid = new Map();
const CAMPUS_MODEL_URL = './assets/Nguyenkhuyen1989-BongChuyen.glb';

// The detailed November campus export keeps the same layout but was exported
// with descriptive Blender names.  Gameplay was written against the compact
// export's names, so give its interaction anchors stable aliases at load time.
// This deliberately changes only Object3D names, never geometry/material data.
function applyDetailedCampusCompatibility(campus) {
  const alias = (legacyName, detailedName) => {
    if (campus.getObjectByName(legacyName)) return;
    // GLTFLoader sanitizes Blender names before adding them to the scene.
    const object = campus.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(detailedName));
    if (!object) return;
    object.userData.detailedCampusName = object.name;
    object.name = legacyName;
  };
  alias('MatNuocHo', 'Mặt nước • translucent shallow fountain');
  alias('Incense_Urn', 'Lư hương 01 • burner');
  alias('Statue02_Incense_Urn', 'Lư hương 02 • burner');
  alias('Statue_Head', 'Tượng Nguyễn Khuyến 01 • head');
  alias('Statue02_Statue_Head', 'Tượng Nguyễn Khuyến 02 • head');
  alias('Khu_C1_2Tang_CanhCuaDi_0_4', 'C1 • Assembly court classrooms • P101 • Door');
  alias('MatBangTinGiua006', 'Noticeboard_Gate');
}
const groundRaycaster = new THREE.Raycaster();
const walkSurfaceNormalMatrix = new THREE.Matrix3();
const walkSurfaceNormal = new THREE.Vector3();
const groundOnly = [ground];
const MAX_STEP_UP = 1.15;
const MAX_STEP_DOWN = 2.4;
const WALK_STEP_HEIGHT = .42;
const groundProbeCache = { x: NaN, z: NaN, feetY: NaN, maxRise: NaN, surfaceY: null };

// Campus walkable outline (Blender XY maps to GLTF XZ), extended around the
// sports field and volleyball court present in the GLB.
const boundary = [
  // Include the full depth of the aligned eastern classrooms and the rear yard.
  [51,-117],[65,-113.9],[65,-68],[68,-68],[70,-53],
  [84,-40],[105,-27],[106,-8],[115,3],[124,22],[125,38],[114,47],[97,50],
  [88,47],[74,36],[61,29],[49,26],[22,25],[-11,26],[-25,32],[-66,32],
  [-68,42],[-80,49],[-99,48],[-110,41],[-113,30],[-113,20],[-108,11],
  [-98,7],[-89,7],[-84,10],[-84,14],[-92,10],[-102,1],[-108,-4],[-109,-10],
  [-119,-10],[-134,-9],[-145,-12],[-146,-24],[-145,-49],[-146,-72],[-137,-80],
  [-79,-80],[-68,-73],[-67,-41],[-74,-26],[-74,-20],[-66,-15],[-57,-13],
  [-53,-17],[-53,-94],[-48,-108],
  [-58,-108],[-59,-145],[-50,-152],[-34,-161],[-23,-166],[35,-166],[44,-162],[47.35,-154],[47.35,-118]
];

const walker = { x: 7.5, y: 0.35, z: -14, velocityY: 0, onGround: true, yaw: 0, speed: 5.2, running: false };
// Optional street-side starting point for viewing the entrance before walking in.
if (previewView === 'xedap') {
  Object.assign(walker, { x: 6.3, z: 5.55, yaw: 0 });
} else if (previewView === 'congphu') {
  Object.assign(walker, { x: 64.16, z: -1.3, yaw: 0 });
} else if (previewView === 'xemay') {
  Object.assign(walker, { x: 2.2, z: -11.85, yaw: 0 });
} else if (previewView === 'cauca') {
  Object.assign(walker, { x: 20, z: -15, yaw: -Math.PI / 2 });
} else if (previewView === 'ql37') {
  Object.assign(walker, { x: 7.5, z: 5.2, yaw: Math.PI });
} else if (previewView === 'quocphong') {
  Object.assign(walker,{x:-20,z:-54.3,yaw:Math.PI/2});
} else if (previewView === 'keoco') {
  Object.assign(walker,{x:4.7,z:-40.65,yaw:0});
} else if (previewView === 'bongchuyen') {
  Object.assign(walker, { x: -46.59, y: .41, z: -115, yaw: 0 });
} else if (previewView === 'nhiemvu') {
  Object.assign(walker, { x: 24.65, z: -6.55, yaw: 1.45 });
} else if (previewView === 'duongchay') {
  Object.assign(walker, { x: -12, z: -108.825, yaw: -Math.PI / 2 });
} else if (previewView === 'hiep06') {
  Object.assign(walker, { x: 15.3, z: 1.5 });
} else if (previewView === 'giaovien') {
  Object.assign(walker, { x: -18.6, z: -32.5, yaw: Math.PI });
} else if (previewView === 'raotay') {
  Object.assign(walker, { x: -51.8, z: -54, yaw: 2.58 });
} else if (previewView === 'nhaxe') {
  Object.assign(walker, { x: -20, z: 1.8 });
} else if (previewView === 'hanhlang') {
  Object.assign(walker, { x: -9, y: 4.387, z: -23.54, yaw: Math.PI / 2 });
} else if (previewView === 'hangrao') {
  Object.assign(walker, { x: 30, z: 1.5, yaw: -.38 });
} else if (previewView === 'daylop') {
  Object.assign(walker, { x: 34, z: -39, yaw: -1.05 });
} else if (previewView === 'san') {
  Object.assign(walker, { x: 6.745, z: -41 });
} else if (previewView === 'cong') {
  Object.assign(walker, { x: 6.2, z: 5.35 });
}
const keys = new Set();
let initialRoom = new URLSearchParams(location.search).get('lop');
let avatar = null;
let campusLoaded = false;
let started = false;
let roomServerClockOffsetMs = 0;
let nextAmbience = 0;
const PLAYER_RADIUS = 0.28;
const PLAYER_HEIGHT = 1.78;
const CAMPUS_COLLISION_TOP = 12;
const COLLISION_CELL_SIZE = 6;
const obstacleGrid = new Map();
const wallGrid = new Map();
const cameraSurfaceGrid = new Map();
const campusRoofs = [];
const playerCollisionBox = new THREE.Box3();
const classroomFurniture = [];
const staticBatches = [];
const cameraFrustum = new THREE.Frustum();
const viewProjection = new THREE.Matrix4();
let fountainEffectGroup = null;
let fountainDropletMesh = null;
let fountainDroplets = [];
let fountainRipples = [];
let fountainMistMesh = null;
let fountainMistParticles = [];
let fountainSource = null;
const fountainBounds = new THREE.Sphere();
let introducedByGuard = false;
let toastTimer = 0;
let profile = null;
let playerWasNearPrincipal = false;
let playerGreetingStart = null;
const ROOM_API_ORIGIN = location.origin;
let roomPollController = null;
let roomConnectionGeneration = 0;
let roomId = '';
let roomJoined = false;
let roomSendClock = 0;
let lastPresenceInput = performance.now();
let sentPresenceStatus;
let lastRoomPosition = null;
let roomSpawnOffsetApplied = false;
const remotePlayers = new Map();
let unreadChatCount = 0;
let localChatBubble = null;
let localChatUntil = 0;
const sound = createCampusSound(() => walker);
const activities = createCampusActivities({
  scene, camera, renderer, walker, keys,
  post: roomPost,
  getPlayer: () => avatar,
  getProfile: () => profile,
  setFace,
  getRoom: () => ({ id: roomJoined ? roomId : '', players: remotePlayers }),
  floor: findWalkSurface,
  collides: collidesAt,
  playerBox: setPlayerCollisionBox,
  positionCamera: () => cameraController.placeThirdPerson(2.7),
  outdoorOpen: point => pointInBoundary(point.x, point.z) && !collidesAt(point.x, point.z, point.y),
  notice: showToast,
  pickupClearance,
  resetInput: resetPlayerInput, animatePlayerGait,
  faceHorse(position) {
    if (!avatar) return;
    walker.yaw = Math.atan2(walker.x - position.x, walker.z - position.z);
    avatar.rotation.y = walker.yaw + Math.PI;
  },
  mobile, sound,
  openTravel: () => campusMap.open()
});
const campusMap = createCampusMap({
  active: () => started,
  userClass: () => profile?.className,
  player: () => avatar.position,
  yaw: () => cameraController.yaw,
  indoors: () => activities.insideClassroom,
  players: () => remotePlayers,
  canOpen: () => {
    if (rides.busy) { showToast('Xuống xe trước khi dịch chuyển nhé.'); return false; }
    return !activities.blocksMovement;
  },
  stopInput() {
    activities.horseDialogue.dismiss();
    resetPlayerInput();
  },
  floor: findWalkSurface,
  outdoorOpen: point => pointInBoundary(point.x, point.z) && !collidesAt(point.x, point.z, point.y),
  teleport(point, angle) {
    activities.teleportToMap(point, angle);
    avatar.position.set(walker.x, walker.y, walker.z);
    avatar.rotation.y = angle + Math.PI;
    cameraController.firstFrame();
  },
  notice: showToast
});
const presence = createPresencePanel({
  dialog: $('#presenceDialog'), buttons: [$('#presenceToggle'), $('#mobilePresenceToggle')],
  badges: document.querySelectorAll('[data-presence-count]'), resetInput: resetPlayerInput,
  canOpen: () => started && !campusMap.blocking && !activities.blocksMovement && !document.querySelector('dialog[open]')
});
const cameraButtons = [$('#cameraToggle'), $('#mobileCameraToggle')];
const hudChat = $('#chatPanel');
const cameraController = new CameraController({
  camera, canvas: renderer.domElement, walker, getAvatar: () => avatar,
  getRoomOrigin: () => activities.cameraRoomOrigin,
  canLook: () => started && !campusMap.blocking && !presence.open && hudChat.hidden && !activities.blocksMovement,
  onTap: (x, y) => { if (!rides.busy) activities.click(x, y); },
  roofHeight(x, z) {
    let height = -Infinity;
    for (const { min, max } of campusRoofs) {
      if (x >= min.x && x <= max.x && z >= min.z && z <= max.z) height = Math.max(height, max.y);
    }
    return height;
  },
  trace: createCameraProbe({
    cellSize: COLLISION_CELL_SIZE, cellKey: collisionCellKey, wallGrid, surfaceGrid: cameraSurfaceGrid, obstacleGrid,
    traceDoors: activities.classrooms.traceCameraDoors
  }),
  onModeChanged(mode, busy) {
    const label = CAMERA_VIEWS[mode].label;
    for (const button of cameraButtons) {
      button.dataset.cameraMode = mode;
      button.title = `${label} · Đổi góc nhìn (V)`;
      button.setAttribute('aria-label', `${label}. Đổi góc nhìn`);
      button.querySelector('.camera-label').textContent = label;
      button.disabled = busy;
    }
  }
});
if (daylightPreview) {
  cameraController.lift = previewView === 'nhiemvu' ? 4.6
    : ['duongchay','bongchuyen','quocphong','keoco'].includes(previewView) ? 3.55 : 1.95;
}
for (const button of cameraButtons) button.addEventListener('click', () => cameraController.cycleMode());
let sports;
const festival = createFestival({
  props:()=>sports,network:{id:()=>roomJoined?roomId:'',post:roomPost,remotePlayers},
  scene, camera, controller:cameraController, sound, profile:()=>profile, player:()=>avatar,
  team:()=>footballPlayers, ball:()=>footballBall, reset:resetPlayerInput, notice:showToast,
  animate:animatePlayerGait, settle:settlePlayerGait, ambient:ambientLight, hideChat:closeChatPanel,
  collides:collidesAt, floor:findWalkSurface,
  canStart() {
    if (!started || campusMap.blocking || presence.open || document.querySelector('dialog[open]')) return false;
    if (rides.busy) { showToast('Xuống xe trước khi tham gia Hội thao nhé.'); return false; }
    if (activities.blocksMovement || activities.insideClassroom || !walker.onGround) {
      showToast('Ra sân và đứng trên mặt đất để vào Hội thao nhé.');
      return false;
    }
    activities.horseDialogue.dismiss();
    closeMobileMenu();
    return true;
  }
});
let roadImpact = null;
const rides = createRides({
  scene, walker, post: roomPost, identity: () => roomJoined ? roomId : '',
  notice: showToast, sound, resetInput: resetPlayerInput, mobile, settle: settlePlayerGait, walk: animatePlayerGait,
  floor: findWalkSurface, collides: collidesAt,
  canUse: () => started && !roadImpact && !activities.blocksMovement && !activities.insideClassroom
    && !campusMap.blocking && !presence.open && !festival.active && hudChat.hidden
});
const traffic = createCampusTraffic({
  scene, walker, sound, radius: PLAYER_RADIUS,
  qualifies: () => !rides.passenger && !rides.pending && !campusMap.blocking && !presence.open && !festival.active
    && !activities.blocksMovement && !activities.insideClassroom,
  nudge: (x, z) => {
    resetPlayerInput();
    roadImpact = { x, z, elapsed: 0 };
    showToast('Bạn bị xe tông trên QL37! Hãy đợi đường trống rồi qua nhé.');
  }
});
exteriorLightBudget = () => activities.insideClassroom ? 0 : Math.max(0, campusLampLights.length - activities.activeIncenseLights);

function pointInBoundary(x, z) {
  let inside = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [xi, zi] = boundary[i];
    const [xj, zj] = boundary[j];
    const crosses = ((zi > z) !== (zj > z)) &&
      (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

function collisionCellKey(x, z) {
  return `${x},${z}`;
}

function addObstacleToGrid(box) {
  const minX = Math.floor((box.min.x - PLAYER_RADIUS) / COLLISION_CELL_SIZE);
  const maxX = Math.floor((box.max.x + PLAYER_RADIUS) / COLLISION_CELL_SIZE);
  const minZ = Math.floor((box.min.z - PLAYER_RADIUS) / COLLISION_CELL_SIZE);
  const maxZ = Math.floor((box.max.z + PLAYER_RADIUS) / COLLISION_CELL_SIZE);
  // Skip huge ground/building shells; their AABBs would falsely block whole areas.
  if ((maxX - minX + 1) * (maxZ - minZ + 1) > 180) return;
  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const key = collisionCellKey(cx, cz);
      if (!obstacleGrid.has(key)) obstacleGrid.set(key, []);
      obstacleGrid.get(key).push(box);
    }
  }
}

const lowPlacementObstacles = [];
function isPerimeterFence(object) {
  for (let parent = object; parent; parent = parent.parent) {
    if (/^(?:Batch_Fence_(?:02_Cong_Truong|WORLD)|Fence_FrontWest_|TruRao_|TuongChanRao_|TruCong(?:Trai|Phai)|TuongBienTen)/i.test(parent.name)) return true;
  }
  return false;
}

function indexCollisionTriangles(object, walkingWalls, maxCollisionY, cameraSurface) {
  const { index, attributes: { position } } = object.geometry;
  if (!position) return;
  const vertices = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld)
  );
  const edge = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const length = index?.count ?? position.count;
  for (let i = 0; i + 2 < length; i += 3) {
    const a = vertices[index ? index.getX(i) : i];
    const b = vertices[index ? index.getX(i + 1) : i + 1];
    const c = vertices[index ? index.getX(i + 2) : i + 2];
    if (Math.max(a.y, b.y, c.y) < .05) continue;
    normal.subVectors(b, a).cross(edge.subVectors(c, a));
    const normalLengthSquared = normal.lengthSq();
    // Walkable slopes, floors and flat undersides are handled by the ground probe.
    if (normalLengthSquared === 0) continue;
    // Floor probes handle the shallow risers. The railings still block the sides.
    const stairRiser = object.userData.relocatedStairTreads
      && Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) <= .26;
    const wall = !stairRiser && walkingWalls && Math.min(a.y, b.y, c.y) <= maxCollisionY
      && normal.y ** 2 < .62 ** 2 * normalLengthSquared;
    if (!wall && !cameraSurface) continue;
    const grid = wall ? wallGrid : cameraSurfaceGrid;
    const box = new THREE.Box3().setFromPoints([a, b, c]);
    const entry = { box, triangle: new THREE.Triangle(a, b, c) };
    const left = Math.floor((box.min.x - PLAYER_RADIUS) / COLLISION_CELL_SIZE);
    const right = Math.floor((box.max.x + PLAYER_RADIUS) / COLLISION_CELL_SIZE);
    const top = Math.floor((box.min.z - PLAYER_RADIUS) / COLLISION_CELL_SIZE);
    const bottom = Math.floor((box.max.z + PLAYER_RADIUS) / COLLISION_CELL_SIZE);
    for (let x = left; x <= right; x++) {
      for (let z = top; z <= bottom; z++) {
        const key = collisionCellKey(x, z);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(entry);
      }
    }
  }
}

function indexWalkableMesh(mesh, box) {
  const minX = Math.floor(box.min.x / COLLISION_CELL_SIZE);
  const maxX = Math.floor(box.max.x / COLLISION_CELL_SIZE);
  const minZ = Math.floor(box.min.z / COLLISION_CELL_SIZE);
  const maxZ = Math.floor(box.max.z / COLLISION_CELL_SIZE);
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      const key = collisionCellKey(x, z);
      if (!walkableGrid.has(key)) walkableGrid.set(key, [ground]);
      walkableGrid.get(key).push(mesh);
    }
  }
}

function blocksWalking(box, size) {
  // Low curbs and raised strips are step-over surfaces rather than walls.
  return size.y >= .92 && box.max.y >= .05 && box.min.y <= CAMPUS_COLLISION_TOP;
}

function isCampusFloorMesh(object) {
  // GLTFLoader replaces spaces with underscores in Object3D names.
  const floorName = /^(?:Stairs|CauThang)|Gallery[\s_]+terracotta/i;
  const isGalleryOrStair = floorName.test(object.name) || floorName.test(object.parent?.name ?? '');
  const material = object.material?.name ?? '';
  if (isGalleryOrStair) return !/railing/i.test(material);
  return /classroom terrazzo|^SanGach$/i.test(material);
}

function buildCampusColliders(campus) {
  const instanceTransform = new THREE.Matrix4();
  const size = new THREE.Vector3();
  campus.updateMatrixWorld(true);
  campus.traverseVisible(obj => {
    if (!obj.isMesh || obj.userData.collision || obj.userData.classroomMovingDoor) return;
    // Decorative mouldings follow the structural columns. Keep real balustrades solid.
    if (obj.userData.facadeTrim || obj.parent?.userData.facadeTrim) return;
    // Leaf cards have transparent pixels which their collision triangles cannot represent.
    if (/cutout[\s_]+(?:canopy|leaves)/i.test(obj.name)) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const localBox = obj.geometry.boundingBox;
    if (localBox.isEmpty()) return;
    if (obj.isInstancedMesh) {
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instanceTransform);
        const box = localBox.clone().applyMatrix4(instanceTransform.premultiply(obj.matrixWorld));
        if (blocksWalking(box, box.getSize(size))) addObstacleToGrid(box);
      }
      return;
    }
    const box = localBox.clone().applyMatrix4(obj.matrixWorld);
    if (/Bon(?:Gach|Vuong|Cay|Hoa)|VienCay|^ChauHo|^Bench_/i.test(obj.name)) lowPlacementObstacles.push(box);
    // This repeated low fence is the pitch border. Its section AABBs seal the
    // narrow side path, so keep this one fence non-blocking while retaining
    // collisions for the rest of the campus.
    const isPitchFence = (obj.name.startsWith('Lop_rao_ben_') || obj.name.startsWith('Lop_rao_phia_'))
      && box.min.x >= -30 && box.max.x <= 41
      && box.min.z >= -159 && box.max.z <= -113;
    if (isPitchFence) return;
    box.getSize(size);
    const perimeter = isPerimeterFence(obj);
    const horizontalSpan = Math.max(size.x, size.z);
    // A single mesh can hold several floors and be taller than its footprint.
    if (!perimeter && (isCampusFloorMesh(obj) || (horizontalSpan > .35 && size.y <= Math.max(.65, horizontalSpan * .3)))) {
      indexWalkableMesh(obj, box);
    }
    const tree = /trunk[\s_]+and[\s_]+branches/i.test(obj.name);
    const roof = /roof|canopy|ceiling|MaiNha/i.test(obj.name) && box.min.y > 1.5;
    if (roof) campusRoofs.push(box);
    const walkingWalls = perimeter || blocksWalking(box, size);
    const cameraSurface = tree || roof || isCampusFloorMesh(obj);
    if (!walkingWalls && !cameraSurface) return;
    const top = tree ? Math.min(CAMPUS_COLLISION_TOP, box.min.y + 2.5) : CAMPUS_COLLISION_TOP;
    indexCollisionTriangles(obj, walkingWalls, top, cameraSurface);
  });
}

function setPlayerCollisionBox(box, x, feetY, z) {
  box.min.set(x - PLAYER_RADIUS, feetY + .08, z - PLAYER_RADIUS);
  box.max.set(x + PLAYER_RADIUS, feetY + PLAYER_HEIGHT, z + PLAYER_RADIUS);
}

function collidesAt(x, z, feetY = walker.y) {
  if (rides.blocked(x, z, feetY)) return true;
  const cellX = Math.floor(x / COLLISION_CELL_SIZE);
  const cellZ = Math.floor(z / COLLISION_CELL_SIZE);
  const key = collisionCellKey(cellX, cellZ);
  setPlayerCollisionBox(playerCollisionBox, x, feetY, z);
  if (activities.classrooms.collidesDoor(playerCollisionBox)) return true;
  const boxes = obstacleGrid.get(key);
  if (boxes?.some(box => playerCollisionBox.intersectsBox(box))) return true;
  const walls = wallGrid.get(key);
  return walls?.some(({ box, triangle }) =>
    playerCollisionBox.intersectsBox(box) && playerCollisionBox.intersectsTriangle(triangle)
  ) ?? false;
}

function pickupClearance(point) {
  const searchRadius = 1.35;
  let nearest = searchRadius;
  const consider = box => {
    if (box.max.y <= point.y + .06 || box.min.y >= point.y + 1.4) return;
    const dx = Math.max(0, box.min.x - point.x, point.x - box.max.x);
    const dz = Math.max(0, box.min.z - point.z, point.z - box.max.z);
    nearest = Math.min(nearest, Math.hypot(dx, dz));
  };
  for (const box of lowPlacementObstacles) consider(box);
  const minX = Math.floor((point.x - searchRadius) / COLLISION_CELL_SIZE);
  const maxX = Math.floor((point.x + searchRadius) / COLLISION_CELL_SIZE);
  const minZ = Math.floor((point.z - searchRadius) / COLLISION_CELL_SIZE);
  const maxZ = Math.floor((point.z + searchRadius) / COLLISION_CELL_SIZE);
  const clearanceBox = new THREE.Box3(
    new THREE.Vector3(point.x - searchRadius, point.y + .06, point.z - searchRadius),
    new THREE.Vector3(point.x + searchRadius, point.y + 1.4, point.z + searchRadius)
  );
  const waist = new THREE.Vector3(point.x, point.y + .65, point.z);
  const closest = new THREE.Vector3();
  for (let x = minX; x <= maxX; x++) {
    for (let z = minZ; z <= maxZ; z++) {
      const key = collisionCellKey(x, z);
      const boxes = obstacleGrid.get(key);
      if (boxes) for (const box of boxes) consider(box);
      const walls = wallGrid.get(key);
      if (walls) for (const { box, triangle } of walls) {
        if (!clearanceBox.intersectsBox(box) || !clearanceBox.intersectsTriangle(triangle)) continue;
        triangle.closestPointToPoint(waist, closest);
        nearest = Math.min(nearest, Math.hypot(point.x - closest.x, point.z - closest.z));
      }
    }
  }
  return nearest;
}

function tryMoveTo(x, z) {
  if (activities.insideClassroom) {
    if (!activities.canMove(x, z)) return false;
  } else {
    // Let the actual campus geometry control access. The old polygon is still
    // useful for finding spawn points, but no longer blocks ordinary walking.
    if (Math.abs(x - ground.position.x) > groundHalfWidth || Math.abs(z - ground.position.z) > groundHalfDepth) return false;
    const feetY = walker.y;
    const surface = walker.onGround ? findWalkSurface(x, z, feetY, WALK_STEP_HEIGHT) : null;
    const nextFeet = surface !== null && surface > feetY ? surface : feetY;
    if (collidesAt(x, z, nextFeet)) {
      if (!walker.onGround) return false;
      // The capsule touches the riser before its centre reaches the tread.
      // Probe in the direction of motion to allow that first bit of approach.
      const dx = x - walker.x, dz = z - walker.z;
      const span = Math.max(Math.abs(dx), Math.abs(dz));
      if (!span) return false;
      const ahead = PLAYER_RADIUS / span;
      const edge = findWalkSurface(x + dx * ahead, z + dz * ahead, feetY, WALK_STEP_HEIGHT);
      if (edge === null || edge <= nextFeet || collidesAt(x, z, edge)) return false;
    }
    walker.y = nextFeet;
  }
  walker.x = x;
  walker.z = z;
  return true;
}

function moveWithCollision(dx, dz) {
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(distance / 0.12));
  const stepX = dx / steps;
  const stepZ = dz / steps;
  for (let i = 0; i < steps; i++) {
    const nx = walker.x + stepX;
    const nz = walker.z + stepZ;
    if (tryMoveTo(nx, nz)) continue;
    // Try each axis separately so the student can slide along a wall.
    if (stepX) tryMoveTo(nx, walker.z);
    if (stepZ) tryMoveTo(walker.x, nz);
  }
}

function jumpPlayer() {
  if (rides.busy) return;
  if (!started || !avatar || !walker.onGround || campusMap.blocking || activities.blocksMovement || (playerGreetingStart!==null&&clock.elapsedTime-playerGreetingStart<1.8)) return;
  walker.velocityY = 6.1;
  walker.onGround = false;
  if (roomJoined && roomId) {
    roomPost('/api/action', {
      id: roomId,
      action: 'jump',
      position: { x: walker.x, y: walker.y, z: walker.z, yaw: walker.yaw }
    }).catch(() => {});
  }
}

const packedCharacterMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
function packSolidParts(part, material = packedCharacterMaterial) {
  const meshes = part.children.filter(child => child.isMesh && child.material.color && !child.material.map);
  if (meshes.length < 2) return;
  const geometries = meshes.map(mesh => {
    mesh.updateMatrix();
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') geometry.deleteAttribute(name);
    }
    geometry.applyMatrix4(mesh.matrix);
    if (!geometry.hasAttribute('color')) {
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) mesh.material.color.toArray(colors, i);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    return geometry;
  });
  const packed = mergeGeometries(geometries);
  for (const geometry of geometries) geometry.dispose();
  if (!packed) return;
  for (const mesh of meshes) mesh.removeFromParent();
  const mesh = new THREE.Mesh(packed, material);
  part.add(mesh);
  return mesh;
}

function instanceCampusProps(campus) {
  const groups = new Map();
  const size = new THREE.Vector3();
  campus.traverse(object => {
    if (!object.isMesh || !object.visible || Array.isArray(object.material) || object.material.map) return;
    const isBench = /^Bench_(?:Courtyard_)?\d+$/.test(object.name);
    const isFence = /^Lop_rao_(?:ben|phia)_/.test(object.name);
    if (!isBench && !isFence) return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    geometry.boundingBox.getSize(size);
    const kind = isBench ? 'bench' : object.name.includes('_Chan') ? 'fence-foot' : 'fence-panel';
    const key = [kind, geometry.index?.count, ...size.toArray().map(value => value.toFixed(2))].join('|');
    if (!groups.has(key)) groups.set(key, { kind, objects: [] });
    groups.get(key).objects.push(object);
  });
  const inverse = campus.matrixWorld.clone().invert();
  const transform = new THREE.Matrix4();
  const offset = new THREE.Matrix4();
  const center = new THREE.Vector3();
  for (const { kind, objects } of groups.values()) {
    if (objects.length < 2) continue;
    const prototype = objects[0];
    prototype.geometry.boundingBox.getCenter(center);
    const geometry = prototype.geometry.clone().translate(-center.x, -center.y, -center.z);
    const material = prototype.material.clone();
    material.color.set(0xffffff);
    const instances = new THREE.InstancedMesh(geometry, material, objects.length);
    instances.name = 'CampusInstances:' + kind;
    instances.receiveShadow = true;
    instances.castShadow = kind === 'bench';
    instances.userData.clearDayCaster = kind === 'bench';
    for (const [i, object] of objects.entries()) {
      object.geometry.boundingBox.getCenter(center);
      transform.multiplyMatrices(inverse, object.matrixWorld).multiply(offset.makeTranslation(center.x, center.y, center.z));
      instances.setMatrixAt(i, transform);
      instances.setColorAt(i, object.material.color);
      // Bench targets keep the original meshes for ground and click raycasts.
      if (kind === 'bench') object.visible = false;
      else object.removeFromParent();
    }
    instances.computeBoundingSphere();
    campus.add(instances);
  }
}

function batchCampusMeshes(campus) {
  campus.updateMatrixWorld(true);
  const groups = new Map();
  const collisionMeshes = new THREE.Group();
  const inverseWorld = campus.matrixWorld.clone().invert();
  const palettes = new Map();
  const position = new THREE.Vector3();
  const doorMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: THREE.DoubleSide });
  campus.traverse(object => {
    // Keep the actual hinge and collision volume, draw its coloured parts together.
    if (object.userData.classroomMovingDoor && !object.parent?.userData.classroomMovingDoor) {
      const panel = packSolidParts(object, doorMaterial);
      if (panel) {
        panel.userData.classroomMovingDoor = true;
        panel.receiveShadow = true;
      }
      return;
    }
    if (!object.isMesh || !object.visible || object.userData.collision || object.userData.classroomMovingDoor
      || object.userData.classroomSurface || object.isSkinnedMesh || object.isInstancedMesh
      || /^Batch_Fence_/.test(object.name)
      || Array.isArray(object.material) || object.material.transparent || /^BongDen(?:Phai|Trai)_/.test(object.name)) return;
    for (let parent = object; parent !== campus; parent = parent.parent) {
      if (/^Bench_|^MatBangTinGiua|Incense_Urn/.test(parent.name)) return;
    }
    const geometry = object.geometry;
    const material = object.material;
    const canPackColor = material.isMeshStandardMaterial && !material.map && !material.alphaMap
      && !material.normalMap && !material.roughnessMap && !material.metalnessMap && !material.aoMap
      && !material.emissiveMap && !material.vertexColors && material.emissive.getHex() === 0
      && geometry.hasAttribute('normal');
    const palette = canPackColor ? material.side + '|' + Math.round(material.metalness * 4) : '';
    const prefix = canPackColor ? 'color|' + palette : material.uuid;
    const attributes = canPackColor ? 'position,normal' : Object.keys(geometry.attributes).sort().join(',');
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    geometry.boundingBox.getCenter(position).applyMatrix4(object.matrixWorld);
    // Current GLB exports chairs and desks as individual groups, not instances.
    // Keep their draw batches independent of the building shell and interaction targets.
    const furniture = /•_(?:Chair|Desk)_\d/.test(object.parent?.name ?? '');
    const span = furniture ? 16 : canPackColor ? 32 : 64;
    const sector = (furniture ? 'f' : '') + Math.floor(position.x / span) + ',' + Math.floor(position.z / span);
    const key = prefix + '|' + attributes + '|' + sector + '|' + Boolean(object.userData.clearDayCaster);
    if (!groups.has(key)) groups.set(key, { objects: [], palette, furniture });
    groups.get(key).objects.push(object);
  });
  for (const { objects, palette, furniture } of groups.values()) {
    if (objects.length < 2) continue;
    const copies = objects.map(object => {
      const transform = new THREE.Matrix4().multiplyMatrices(inverseWorld, object.matrixWorld);
      const copy = object.geometry.clone().applyMatrix4(transform);
      if (!copy.index) {
        const indices = new Uint32Array(copy.attributes.position.count);
        for (let i = 0; i < indices.length; i++) indices[i] = i;
        copy.setIndex(new THREE.BufferAttribute(indices, 1));
      }
      if (transform.determinant() < 0) {
        const indices = copy.index.array;
        for (let i = 0; i < indices.length; i += 3) {
          const swapped = indices[i + 1];
          indices[i + 1] = indices[i + 2];
          indices[i + 2] = swapped;
        }
      }
      if (palette) {
        for (const name of Object.keys(copy.attributes)) if (name !== 'position' && name !== 'normal') copy.deleteAttribute(name);
        const colors = new Float32Array(copy.attributes.position.count * 3);
        for (let i = 0; i < colors.length; i += 3) object.material.color.toArray(colors, i);
        copy.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      return copy;
    });
    const combined = mergeGeometries(copies);
    for (const geometry of copies) geometry.dispose();
    if (!combined) continue;
    combined.computeBoundingSphere();
    if (palette && !palettes.has(palette)) {
      const { side, metalness } = objects[0].material;
      palettes.set(palette, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side, metalness }));
    }
    const batch = new THREE.Mesh(combined, palettes.get(palette) || objects[0].material);
    batch.name = 'CampusStaticBatch';
    batch.receiveShadow = true;
    batch.userData.clearDayCaster = objects[0].userData.clearDayCaster;
    campus.add(batch);
    combined.computeBoundingBox();
    const bounds = combined.boundingBox.clone().applyMatrix4(campus.matrixWorld);
    if (furniture) classroomFurniture.push({ part: batch, bounds });
    else staticBatches.push({ batch, bounds });
    for (const object of objects) collisionMeshes.attach(object);
  }
}

const renderSectorSize = 24;

function renderSectorAt(point) {
  return collisionCellKey(Math.floor(point.x / renderSectorSize), Math.floor(point.z / renderSectorSize));
}

function splitFenceMesh(mesh) {
  const { geometry } = mesh;
  const { index, attributes: { position } } = geometry;
  if (!index || index.count < 9000 || Array.isArray(mesh.material)) return;
  const sectors = new Map();
  const vertices = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i)
  );
  const center = new THREE.Vector3();
  for (let i = 0; i + 2 < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    center.copy(vertices[a]).add(vertices[b]).add(vertices[c]).multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
    const key = renderSectorAt(center);
    if (!sectors.has(key)) sectors.set(key, { indices: [], bounds: new THREE.Box3() });
    const { indices, bounds } = sectors.get(key);
    indices.push(a, b, c);
    bounds.expandByPoint(vertices[a]).expandByPoint(vertices[b]).expandByPoint(vertices[c]);
  }
  if (sectors.size < 2) return;
  for (const { indices, bounds } of sectors.values()) {
    const part = mesh.clone(false);
    part.name = mesh.name + '_sector';
    part.geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) part.geometry.setAttribute(name, attribute);
    part.geometry.setIndex(indices);
    part.geometry.boundingBox = bounds;
    part.geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    mesh.parent.add(part);
  }
  mesh.visible = false;
}

function splitCampusInstances(mesh, classroomDetail) {
  const sectors = new Map();
  const center = new THREE.Vector3();
  for (let i = 0; i < mesh.count; i++) {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(i, matrix);
    center.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
    const key = renderSectorAt(center);
    if (!sectors.has(key)) sectors.set(key, []);
    sectors.get(key).push({ matrix, index: i });
  }
  if (!classroomDetail && sectors.size < 2) return;
  const color = new THREE.Color();
  for (const items of sectors.values()) {
    const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, items.length);
    part.name = mesh.name + '_sector';
    part.position.copy(mesh.position);
    part.quaternion.copy(mesh.quaternion);
    part.scale.copy(mesh.scale);
    part.castShadow = mesh.castShadow;
    part.receiveShadow = mesh.receiveShadow;
    part.renderOrder = mesh.renderOrder;
    part.layers.mask = mesh.layers.mask;
    for (const [i, { matrix, index }] of items.entries()) {
      part.setMatrixAt(i, matrix);
      if (mesh.instanceColor) {
        mesh.getColorAt(index, color);
        part.setColorAt(i, color);
      }
    }
    part.computeBoundingSphere();
    if (classroomDetail) {
      const bounds = part.boundingSphere.clone().applyMatrix4(mesh.matrixWorld);
      classroomFurniture.push({ part, bounds });
    }
    mesh.parent.add(part);
  }
  mesh.visible = false;
}

function optimiseCampusVisibility(campus) {
  const largeFences = [];
  const instances = [];
  campus.updateMatrixWorld(true);
  campus.traverse(mesh => {
    if (!mesh.isMesh || !mesh.visible) return;
    if (mesh.isInstancedMesh) {
      const classroomDetail = /Student[_ ]+(?:chair|desk)|Teacher[_ ]+desk|Blackboard/i.test(mesh.name);
      if (classroomDetail || mesh.count >= 12) instances.push({ mesh, classroomDetail });
    } else if (/^Batch_Fence_/.test(mesh.name)) {
      largeFences.push(mesh);
    }
  });
  for (const mesh of largeFences) splitFenceMesh(mesh);
  for (const { mesh, classroomDetail } of instances) splitCampusInstances(mesh, classroomDetail);
}

function updateCampusVisibility() {
  // A batch's sphere can span the whole courtyard for long, thin walls.
  // Retain off-camera shadow casters so their shadows remain visible.
  for (const { batch, bounds } of staticBatches) {
    batch.visible = batch.castShadow || cameraFrustum.intersectsBox(bounds);
  }
  for (const { part, bounds } of classroomFurniture) {
    part.visible = bounds.distanceToPoint(camera.position) < 38
      && (!bounds.isBox3 || cameraFrustum.intersectsBox(bounds));
  }
}

function createCampusLampLights(campus) {
  campus.updateMatrixWorld(true);
  const fixtureGeometry = new THREE.SphereGeometry(.095, 6, 4);
  const fixture = new THREE.MeshStandardMaterial({ color: 0xffdfa9, emissive: 0xffb95e, emissiveIntensity: 0 });
  const lampCovers = [];
  const windowMaterials = new Map();
  const addLamp = (position, color, range, intensity, marker) => {
    lampAnchors.push({ position, color, range, intensity });
    if (marker) lampCovers.push(position);
  };
  campus.traverse(object => {
    if (!object.isMesh) return;
    if (/Window[\s_]+glazing/i.test(object.name + ' ' + (object.parent?.name ?? ''))) {
      const glowWindow = material => {
        if (!material?.emissive) return material;
        if (!windowMaterials.has(material)) {
          const glow = material.clone();
          glow.emissive.set(0xffd096);
          glow.emissiveIntensity = 0;
          glowingLampMaterials.push(glow);
          windowMaterials.set(material, glow);
        }
        return windowMaterials.get(material);
      };
      object.material = Array.isArray(object.material) ? object.material.map(glowWindow) : glowWindow(object.material);
    }
    if (!/^BongDen(?:Phai|Trai)_\d+$/.test(object.name)) return;
    const box = new THREE.Box3().setFromObject(object);
    const point = box.getCenter(new THREE.Vector3());
    addLamp(point, 0xffd59a, 25, 45, false);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const glowing = materials.map(material => {
      const copy = material.clone();
      if (copy.emissive) {
        copy.emissive.set(0xffc56d);
        glowingLampMaterials.push(copy);
      }
      return copy;
    });
    object.material = Array.isArray(object.material) ? glowing : glowing[0];
  });
  const anchorBox = name => {
    const object = campus.getObjectByName(name);
    return object ? new THREE.Box3().setFromObject(object) : null;
  };
  for (const floor of ['Khu_C1_2Tang_SanT1', 'Khu_C1_2Tang_SanT2']) {
    const box = anchorBox(floor);
    if (!box) continue;
    for (const offset of [.2, .5, .8]) {
      addLamp(new THREE.Vector3(THREE.MathUtils.lerp(box.min.x, box.max.x, offset), box.max.y + 3.2, box.max.z - .5),
        0xffd0a0, 15, 24, true);
    }
  }
  const stageBox = anchorBox('BucSanKhau');
  if (stageBox) {
    const point = stageBox.getCenter(new THREE.Vector3());
    for (const offset of [-4, 4]) addLamp(new THREE.Vector3(point.x + offset, stageBox.max.y + 4, point.z + 1), 0xffba7a, 20, 42, true);
  } else {
    const backdrop = anchorBox(teachersDayBackdropName);
    if (backdrop) {
      for (const fraction of [.25, .75]) {
        const z = THREE.MathUtils.lerp(backdrop.min.z, backdrop.max.z, fraction);
        addLamp(new THREE.Vector3(backdrop.max.x + 2, backdrop.max.y - .6, z), 0xffba7a, 20, 42, false);
      }
    }
  }
  const gallery = campus.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('C1 • Assembly court classrooms • Gallery terracotta'));
  if (gallery?.isMesh) {
    gallery.geometry.computeBoundingBox();
    const { min, max } = gallery.geometry.boundingBox;
    for (const level of [0, max.y]) {
      for (const fraction of [.2, .5, .8]) {
        const point = new THREE.Vector3(THREE.MathUtils.lerp(min.x, max.x, fraction), level + 2.6, (min.z + max.z) / 2);
        addLamp(gallery.localToWorld(point), 0xffd0a0, 15, 24, false);
      }
    }
  }
  for (const name of ['Statue_Head', 'Statue02_Statue_Head']) {
    const box = anchorBox(name);
    if (!box) continue;
    const point = box.getCenter(new THREE.Vector3());
    addLamp(new THREE.Vector3(point.x + 1.6, box.min.y - 1.7, point.z + 1.4), 0xffbd85, 13, 33, true);
  }
  if (lampCovers.length) {
    const covers = new THREE.InstancedMesh(fixtureGeometry, fixture, lampCovers.length);
    lampCovers.forEach((point, index) => {
      shadowTransform.position.copy(point);
      shadowTransform.scale.setScalar(1);
      shadowTransform.updateMatrix();
      covers.setMatrixAt(index, shadowTransform.matrix);
    });
    scene.add(covers);
    glowingLampMaterials.push(fixture);
  }
  nextNightLightUpdate = 0;
  updateEnvironmentLighting();
}

function collectTreeShadowAnchors(campus) {
  campus.traverse(object => {
    if ((!/^(?:Cay.*_Than$|(?:Tree|Palm|Broadleaf|FeatheryTree|SeaAlmond|Bougainvillea|BoundaryTree|SlimTree)_)/i.test(object.name))
        || /(?:Nhanh|BonGach|DatBon)/i.test(object.name)) return;
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const height = box.max.y - box.min.y;
    if (height < 1.8 || height > 18) return;
    const treeHeight = Math.max(height, 4.8);
    const broadCourtyardTree = /^CayCoThuTrai_[12]_Than$/.test(object.name);
    treeShadowAnchors.push({ x: center.x, y: box.min.y, z: center.z, height: treeHeight, broadCourtyardTree });
  });
}

function markClearDayCasters(campus) {
  if (!scenesOfDay[0].clearSky) return;
  const structure = /masonry|exterior.details|clay.roof|gate.security|02_Cong_Truong|canopy_entry|(?:^|[_\s])(?:utilitypole|polelamp|lamp_path|cotxegv|cột)|(?:bench|ghế.đá)|trunk.and.branches|cutout.(?:canopy|leaves)|^TruCong/i;
  const surface = /^(?:NK Foliage|Trees)\b|weathered ivory plaster|warm limewash|roof tiles|fence brick|(?:lamp|post|pole).{0,12}(?:metal|paint|steel)/i;
  campus.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.userData.collision || Array.isArray(mesh.material) || mesh.material.transparent) return;
    for (let part = mesh; part !== campus; part = part.parent) {
      if (structure.test(part.name) || surface.test(mesh.material.name)) {
        mesh.userData.clearDayCaster = true;
        return;
      }
    }
  });
}

function collectClearDayCasters(campus) {
  campus.updateMatrixWorld(true);
  campus.traverseVisible(mesh => {
    if (!mesh.isMesh || !mesh.userData.clearDayCaster) return;
    const bounds = new THREE.Box3().setFromObject(mesh);
    if (!bounds.isEmpty()) clearDayCasters.push({ mesh, bounds, baseCast: mesh.castShadow });
  });
}

function updateCampusShadows(time) {
  if (!started || time < nextShadowUpdate) return;
  const clearAmount = currentDay.clearSky;
  fitSunShadowCamera(clearAmount, cameraController.overviewWeight);
  const naturalShadows = clearAmount > .015;
  const outside = !activities.insideClassroom;
  nextShadowUpdate = time + (naturalShadows ? (mobile ? CLEAR_DAY_SHADOWS.mobileInterval : CLEAR_DAY_SHADOWS.desktopInterval) : .18);
  const target = sun.target.position.set(walker.x, walker.y, walker.z);
  if (naturalShadows) {
    const lookAhead = CLEAR_DAY_SHADOWS.lookAhead * clearAmount * (1 - cameraController.overviewWeight * .65);
    target.x -= Math.sin(walker.yaw) * lookAhead;
    target.z -= Math.cos(walker.yaw) * lookAhead;
    shadowSide.crossVectors(worldUp, sunDirection).normalize();
    shadowUp.crossVectors(sunDirection, shadowSide).normalize();
    const texelX = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
    const texelY = (sun.shadow.camera.top - sun.shadow.camera.bottom) / sun.shadow.mapSize.y;
    const x = target.dot(shadowSide), y = target.dot(shadowUp);
    target.addScaledVector(shadowSide, Math.round(x / texelX) * texelX - x);
    target.addScaledVector(shadowUp, Math.round(y / texelY) * texelY - y);
  }
  sun.position.copy(target).addScaledVector(sunDirection, 69);
  sun.target.updateMatrixWorld();
  for (const { mesh, bounds, baseCast } of clearDayCasters) {
    mesh.castShadow = baseCast || (naturalShadows && outside && bounds.distanceToPoint(target) <= (mobile ? 45 : CLEAR_DAY_SHADOWS.casterDistance));
  }
  if (morningBeams) morningBeams.visible = outside && currentDay.morning > .005;
  if (morningStructureShadows) morningStructureShadows.visible = outside && !naturalShadows && currentDay.morning > .005;
  const distance = tree => (tree.x - walker.x) ** 2 + (tree.z - walker.z) ** 2;
  let count = 0;
  if (outside && !naturalShadows) {
    treeShadowAnchors.sort((a, b) => distance(a) - distance(b));
    for (const tree of treeShadowAnchors) {
      if (count >= treeShadowLimit || distance(tree) > 45 ** 2) break;
      const { x, y, z, height, broadCourtyardTree } = tree;
      const wideCrown = currentDay.morning * Number(broadCourtyardTree);
      const crownRadius = height * (.37 + .39 * wideCrown);
      shadowTransform.position.set(x, y + height * (.31 + .17 * wideCrown), z);
      shadowTransform.scale.set(.24 + .17 * wideCrown, height * (.62 + .36 * wideCrown), .24 + .17 * wideCrown);
      shadowTransform.updateMatrix();
      trunkShadows.setMatrixAt(count, shadowTransform.matrix);
      shadowTransform.position.set(x, y + height * (.77 + .44 * wideCrown), z);
      shadowTransform.scale.set(crownRadius, height * (.32 + .12 * wideCrown), crownRadius);
      shadowTransform.updateMatrix();
      crownShadows.setMatrixAt(count, shadowTransform.matrix);
      count++;
    }
  }
  for (const mesh of [crownShadows, trunkShadows]) {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }
  let characterCount = 0;
  for (const npc of campusNpcs) {
    const { root } = npc;
    const near = outside && root.visible && root.position.distanceToSquared(walker) <= 25 ** 2;
    const real = naturalShadows && !mobile && near && characterCount < characterShadowLimit;
    if (Boolean(npc.clearDayCast) !== real) {
      npc.clearDayCast = real;
      root.traverse(mesh => {
        if (!mesh.isMesh || mesh.name === 'characterFace') return;
        mesh.castShadow = real;
        mesh.receiveShadow = real;
      });
    }
    if (near && currentDay.morning > .005 && characterCount < characterShadowLimit) {
      if (real) { characterCount++; continue; }
      shadowTransform.position.copy(root.position);
      shadowTransform.position.y += .89;
      shadowTransform.scale.set(.9, 1, .75);
      shadowTransform.updateMatrix();
      characterShadows.setMatrixAt(characterCount++, shadowTransform.matrix);
    }
  }
  const proxyCount = naturalShadows && !mobile ? 0 : characterCount;
  characterShadows.count = proxyCount;
  characterShadows.visible = proxyCount > 0;
  characterShadows.instanceMatrix.needsUpdate = true;
  renderer.shadowMap.needsUpdate = true;
}

function createFountainEffect(campus) {
  const pool = campus.getObjectByName('MatNuocHo');
  if (!pool) return;
  const poolBounds = new THREE.Box3().setFromObject(pool);
  const poolSize = poolBounds.getSize(new THREE.Vector3());
  const center = poolBounds.getCenter(new THREE.Vector3());
  const waterY = poolBounds.max.y + 0.055;
  const nozzle = campus.getObjectByName('OngPhunNuoc');
  const nozzleBounds = nozzle ? new THREE.Box3().setFromObject(nozzle) : null;
  const nozzleCenter = nozzleBounds ? nozzleBounds.getCenter(new THREE.Vector3()) : center.clone();
  // Keep the low jets below the inscription on the courtyard memorial.
  const source = new THREE.Vector3(
    nozzleCenter.x,
    waterY + .26,
    nozzleCenter.z
  );
  fountainSource = source.clone();
  fountainBounds.set(source, Math.max(poolSize.x, poolSize.z) * .3 + 3);

  fountainEffectGroup = new THREE.Group();
  fountainEffectGroup.name = 'HieuUngNuocDaiPhun';
  fountainDroplets = [];
  fountainRipples = [];
  fountainMistParticles = [];
  const outerWater = new THREE.MeshBasicMaterial({
    color: 0x9fcace, transparent: true, opacity: 0.32, depthWrite: false,
    side: THREE.DoubleSide
  });
  const innerWater = new THREE.MeshBasicMaterial({
    color: 0xd3ede9, transparent: true, opacity: 0.55, depthWrite: false,
    side: THREE.DoubleSide
  });
  const dropletMaterial = new THREE.MeshBasicMaterial({
    color: 0xaee8ff, transparent: true, opacity: 0.85, depthWrite: false
  });
  const dropletGeometry = new THREE.SphereGeometry(0.065, 8, 6);
  const jetCount = 8;
  const jets = [], cores = [];

  for (let i = 0; i < jetCount; i++) {
    const angle = (Math.PI * 2 * i) / jetCount + Math.PI / 8;
    const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const start = source.clone();
    const landing = new THREE.Vector3(
      center.x + direction.x * poolSize.x * 0.28,
      waterY + 0.025,
      center.z + direction.z * poolSize.z * 0.28
    );
    const apex = source.y + .18 + (i % 3) * .07;
    const mid = new THREE.Vector3(
      THREE.MathUtils.lerp(start.x, landing.x, 0.52),
      apex,
      THREE.MathUtils.lerp(start.z, landing.z, 0.52)
    );
    const curve = new THREE.CatmullRomCurve3([start, mid, landing]);
    jets.push(new THREE.TubeGeometry(curve, 20, 0.024, 6, false));
    cores.push(new THREE.TubeGeometry(curve, 20, 0.009, 5, false));

    for (let j = 0; j < 4; j++) {
      fountainDroplets.push({ curve, phase: (j / 4 + i * 0.071) % 1, size: 0.7 + ((i + j) % 3) * 0.18 });
    }

    for (let j = 0; j < 2; j++) {
      const rippleMaterial = new THREE.MeshBasicMaterial({
        color: 0x80d8ff, transparent: true, opacity: 0.48,
        depthWrite: false, side: THREE.DoubleSide
      });
      const ripple = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 5, 28), rippleMaterial);
      ripple.rotation.x = Math.PI / 2;
      ripple.position.set(landing.x, waterY + 0.055 + j * 0.012, landing.z);
      ripple.userData.phase = (i / jetCount + j * 0.5) % 1;
      fountainEffectGroup.add(ripple);
      fountainRipples.push(ripple);
    }
  }

  for (const [tubes, material] of [[jets, outerWater], [cores, innerWater]]) {
    fountainEffectGroup.add(new THREE.Mesh(mergeGeometries(tubes), material));
    for (const geometry of tubes) geometry.dispose();
  }
  fountainDropletMesh = new THREE.InstancedMesh(dropletGeometry, dropletMaterial, fountainDroplets.length);
  fountainDropletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fountainDropletMesh.frustumCulled = false;
  fountainEffectGroup.add(fountainDropletMesh);

  // Fine spray follows small outward arcs from the same nozzle, like a light drizzle.
  const mistCount = 120;
  const mistGeometry = new THREE.SphereGeometry(0.03, 6, 5);
  const mistMaterial = new THREE.MeshBasicMaterial({
    color: 0xaee8ff, transparent: true, opacity: 0.85, depthWrite: false
  });
  fountainMistMesh = new THREE.InstancedMesh(mistGeometry, mistMaterial, mistCount);
  fountainMistMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fountainMistMesh.name = 'HatNuocMuaPhun';
  fountainMistMesh.frustumCulled = false;
  fountainMistMesh.userData.dummy = new THREE.Object3D();
  const mistDummy = fountainMistMesh.userData.dummy;
  for (let i = 0; i < mistCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spread = 0.12 + Math.random() * 0.3;
    fountainMistParticles.push({
      target: new THREE.Vector3(
        center.x + Math.cos(angle) * poolSize.x * spread,
        waterY + 0.025,
        center.z + Math.sin(angle) * poolSize.z * spread
      ),
      phase: Math.random(),
      height: 0.18 + Math.random() * 0.72,
      size: 0.55 + Math.random() * 0.75
    });
    mistDummy.position.copy(source);
    mistDummy.scale.setScalar(0.001);
    mistDummy.updateMatrix();
    fountainMistMesh.setMatrixAt(i, mistDummy.matrix);
  }
  fountainEffectGroup.add(fountainMistMesh);

  scene.add(fountainEffectGroup);
  animateFountain(0);
}

function animateFountain(time) {
  const transform = fountainMistMesh.userData.dummy;
  let count = 0;
  for (const { curve, phase, size } of fountainDroplets) {
    const t = (time * 0.42 + phase) % 1;
    if (t <= .06 || t >= .97) continue;
    curve.getPointAt(t, transform.position);
    transform.scale.setScalar(size);
    transform.updateMatrix();
    fountainDropletMesh.setMatrixAt(count++, transform.matrix);
  }
  fountainDropletMesh.count = count;
  fountainDropletMesh.instanceMatrix.needsUpdate = true;
  for (const ripple of fountainRipples) {
    const t = (time * 0.34 + ripple.userData.phase) % 1;
    const scale = 0.22 + t * 0.75;
    ripple.scale.set(scale, scale, scale);
    ripple.material.opacity = (1 - t) * 0.38;
  }
  if (fountainMistMesh) {
    const dummy = fountainMistMesh.userData.dummy;
    for (let i = 0; i < fountainMistParticles.length; i++) {
      const particle = fountainMistParticles[i];
      const t = (time * 0.52 + particle.phase) % 1;
      dummy.position.set(
        THREE.MathUtils.lerp(fountainSource.x, particle.target.x, t) + Math.sin(time * 2.1 + i) * 0.045,
        THREE.MathUtils.lerp(fountainSource.y, particle.target.y, t) + Math.sin(Math.PI * t) * particle.height,
        THREE.MathUtils.lerp(fountainSource.z, particle.target.z, t) + Math.cos(time * 1.8 + i) * 0.045
      );
      const edgeFade = Math.min(1, t * 10, (1 - t) * 10);
      dummy.scale.setScalar(particle.size * edgeFade);
      dummy.updateMatrix();
      fountainMistMesh.setMatrixAt(i, dummy.matrix);
    }
    fountainMistMesh.instanceMatrix.needsUpdate = true;
  }
}

function findWalkSurface(x, z, feetY, maxRise = MAX_STEP_UP) {
  if (maxRise === groundProbeCache.maxRise && Math.abs(x - groundProbeCache.x) < 0.025 && Math.abs(z - groundProbeCache.z) < 0.025
      && Math.abs(feetY - groundProbeCache.feetY) < 0.025) return groundProbeCache.surfaceY;
  groundProbeCache.maxRise = maxRise;
  const originY = feetY + maxRise + 0.08;
  groundRaycaster.ray.origin.set(x, originY, z);
  groundRaycaster.ray.direction.set(0, -1, 0);
  groundRaycaster.near = 0;
  groundRaycaster.far = maxRise + MAX_STEP_DOWN + 0.08;
  const key = collisionCellKey(Math.floor(x / COLLISION_CELL_SIZE), Math.floor(z / COLLISION_CELL_SIZE));
  const hits = groundRaycaster.intersectObjects(walkableGrid.get(key) ?? groundOnly, false);
  for (const hit of hits) {
    if (hit.point.y > feetY + maxRise || hit.point.y < feetY - MAX_STEP_DOWN) continue;
    if (!hit.face) continue;
    walkSurfaceNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
    const normalY = walkSurfaceNormal.copy(hit.face.normal).applyMatrix3(walkSurfaceNormalMatrix).normalize().y;
    if (normalY > 0.62) {
      groundProbeCache.x = x;
      groundProbeCache.z = z;
      groundProbeCache.feetY = feetY;
      groundProbeCache.surfaceY = hit.point.y;
      return hit.point.y;
    }
  }
  groundProbeCache.x = x;
  groundProbeCache.z = z;
  groundProbeCache.feetY = feetY;
  groundProbeCache.surfaceY = null;
  return null;
}

function makeMat(color, roughness = 0.8) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

// Three octagonal rings soften the silhouette with 44 triangles.
function tailoredGeometry(width, height, depth, bevel, waist = 1) {
  const x = width / 2, y = height / 2, z = depth / 2;
  const radius = Math.min(bevel, x * .45, z * .45, y * .45);
  const positions = [], indices = [];
  for (const [level, inset, taper] of [
    [-y, 0, waist],
    [y - radius, 0, 1], [y, radius * .68, .98]
  ]) {
    const a = x * taper - inset, b = z - inset;
    const r = radius * (inset ? .55 : 1);
    for (const [px, pz] of [
      [-a + r, b], [a - r, b], [a, b - r], [a, -b + r],
      [a - r, -b], [-a + r, -b], [-a, -b + r], [-a, b - r]
    ]) positions.push(px, level, pz);
  }
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < 8; i++) {
      const a = ring * 8 + i, b = ring * 8 + (i + 1) % 8;
      indices.push(a, b, b + 8, a, b + 8, a + 8);
    }
  }
  for (let i = 1; i < 7; i++) indices.push(0, i + 1, i, 16, 16 + i, 17 + i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function rigBone(name) {
  const bone = new THREE.Bone();
  bone.name = 'mixamorig' + name;
  return bone;
}

function avatarTag(profile = {}) {
  return [profile.name || 'Học sinh', profile.className,
    profile.year ? 'K' + profile.year + '–' + (Number(profile.year) + 3) : ''].filter(Boolean).join(' · ');
}

let speakingCharacter;

const studentFaces = new Map();

function shapedStudentHead(girl, profile) {
  const width = girl ? .145 : .153;
  const rings = [
    [-.18,.045,.046,.025], [-.151,.088,.083,.088],
    [-.105,.123,.118,.118], [-.045,width,.137,.128],
    [.027,width,.139,.133], [.102,.137,.129,.13],
    [.154,.105,.090,.109], [.182,.042,.037,.052]
  ];
  const silhouette = profile ? [rings[0],rings[2],rings[4],rings[5],rings[7]] : rings;
  return radialStudentGeometry(profile ? 12 : 14, silhouette.length, (angle, ring) => {
    const [y, x, front, back] = silhouette[ring];
    const cosine = Math.cos(angle);
    return [Math.sin(angle) * x * (profile?.width ?? 1), y * (profile?.length ?? 1),
      cosine >= 0 ? Math.pow(cosine, .62) * front - .008 : cosine * back - .009];
  });
}

function radialStudentGeometry(segments, rings, point, close = true) {
  const positions = [], indices = [];
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < segments; i++) positions.push(...point(i * Math.PI * 2 / segments, ring));
  }
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let i = 0; i < segments; i++) {
      const a = ring * segments + i, b = ring * segments + (i + 1) % segments;
      indices.push(a,b,b + segments,a,b + segments,a + segments);
    }
  }
  const last = (rings - 1) * segments;
  for (let i = 1; i < segments - 1; i++) {
    indices.push(last,last + i,last + i + 1);
    if (close) indices.push(0,i + 1,i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function shapedStudentHair(girl, profile) {
  const levels = [[1,0],[1.01,.33],[.86,.69],[.57,.91],[.16,1]];
  if (profile) levels.splice(1,1);
  const segments = profile ? 14 : 22;
  const shell = radialStudentGeometry(segments, levels.length, (angle, ring) => {
    const [radius, rise] = levels[ring];
    const front = Math.cos(angle), side = Math.sin(angle);
    const temple = Math.pow(Math.abs(side), 6);
    const sweep = .019 * Math.sin(angle * 3 - .65) * Math.max(0,front);
    let hairline = front > 0
      ? (girl ? .067 : .084) + .042 * front + side * front * (girl ? .074 : .06) + sweep - temple * (girl ? .097 : .063)
      : -.012 + .024 * front - temple * (girl ? .033 : .018);
    if (profile) {
      hairline += profile.hairline ?? 0;
      if (front < 0 && profile.hair === 'loose') hairline -= .098 * -front;
    }
    const wave = girl ? .007 * Math.cos(angle * 4) : .019 * Math.cos(angle * 5 + rise * 2.4);
    const quiff = girl ? 0 : Math.max(0,front) * (1 - side) * .022;
    return [
      side * (.17 + wave * .24) * radius * (profile?.width ?? 1) + (profile?.sweep ?? -.018) * rise,
      hairline * (1 - rise) + ((profile?.crown ?? .204) + quiff + wave * .62) * rise,
      front * (.163 + wave * .37) * radius * (front > 0 ? 1 : .98) - .015
    ];
  }, false);
  const values = [];
  const dark = new THREE.Color(profile?.hairColor ?? 0x291e1a);
  const highlighted = new THREE.Color(profile?.shine ?? (girl ? 0x47372e : 0x524135));
  const color = new THREE.Color();
  for (let i = 0; i < shell.attributes.position.count; i++) {
    const angle = (i % segments) * Math.PI * 2 / segments;
    const ring = Math.floor(i / segments);
    const streak = .5 + .5 * Math.cos(angle * (girl ? 3 : 5) + ring * .66);
    color.copy(dark).lerp(highlighted, streak * (.26 + ring * .095));
    values.push(color.r,color.g,color.b);
  }
  shell.setAttribute('color',new THREE.Float32BufferAttribute(values,3));
  return shell;
}

function createStudentFaces(girl, headGeometry, profile) {
  const tile = 128;
  const canvas = document.createElement('canvas');
  canvas.width = tile * 4;
  canvas.height = tile;
  const context = canvas.getContext('2d');
  const surface = new THREE.Mesh(headGeometry);
  const ray = new THREE.Raycaster();
  const frames = [];
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, alphaTest: .30, toneMapped: false });

  for (let frame = 0; frame < 4; frame++) {
    context.save();
    context.translate(frame * tile,0);
    context.lineCap = 'round';
    for (const x of [34,94]) {
      const sign = Math.sign(x - 64);
      context.lineWidth = profile?.older ? 4.2 : girl ? 3.8 : 5.4;
      context.strokeStyle = profile?.greyBrows ? '#6d574c' : '#392b24';
      context.beginPath();
      context.moveTo(x - 12,29 + (frame === 3 ? -3 * sign : 0));
      context.quadraticCurveTo(x, girl ? 18 : 21, x + 12,28);
      context.stroke();
      if (frame === 1 || frame === 2 || (frame === 0 && profile?.greyBrows)) {
        context.lineWidth = 3.2;
        context.beginPath();
        context.moveTo(x - 10,54);
        context.quadraticCurveTo(x,43,x + 10,54);
        context.stroke();
      } else {
        const eyeX = girl ? 12.5 : 11.9, eyeY = girl ? 11 : 9.3;
        context.beginPath();
        context.ellipse(x,49,eyeX,eyeY,0,0,Math.PI * 2);
        context.fillStyle = '#fff6e9';
        context.fill();
        context.lineWidth = 2.15;
        context.beginPath();
        context.ellipse(x,49,eyeX,eyeY,0,Math.PI,Math.PI * 2);
        context.stroke();
        context.beginPath();
        context.ellipse(x,49.4,girl ? 7.8 : 7.1,eyeY - .5,0,0,Math.PI * 2);
        context.fillStyle = '#513425';
        context.fill();
        context.beginPath();
        context.arc(x - 1.8,46,2.25,0,Math.PI * 2);
        context.fillStyle = '#fff9ef';
        context.fill();
      }
    }
    context.lineWidth = 2.4;
    context.strokeStyle = '#a86f51';
    context.beginPath();
    context.moveTo(60,71);
    context.quadraticCurveTo(64,75,69,71);
    context.stroke();
    context.fillStyle = context.strokeStyle = girl ? '#a95d52' : '#865042';
    context.lineWidth = 3.0;
    context.beginPath();
    if (frame >= 2) {
      context.ellipse(64,89,frame === 3 ? 6 : 11,frame === 3 ? 6 : 4.4,0,0,Math.PI * 2);
      context.fill();
    } else {
      context.moveTo(51,86);
      context.quadraticCurveTo(64,frame === 1 ? 101 : 95,77,86);
      context.stroke();
    }
    if (profile?.older) {
      context.strokeStyle = '#ad795e';
      context.lineWidth = 1.5;
      for (const x of [34,94]) {
        context.beginPath();
        context.moveTo(x - 7,64);
        context.quadraticCurveTo(x,67,x + 7,64);
        context.stroke();
      }
    }
    if (profile?.glasses) {
      context.strokeStyle = '#332c2a';
      context.lineWidth = 2.55;
      for (const x of [34,94]) {
        context.beginPath();
        if (profile.glasses === 'round') context.ellipse(x,49,17,16,0,0,Math.PI * 2);
        else context.roundRect(x - 18,34,36,30,6);
        context.stroke();
      }
      context.beginPath();
      context.moveTo(52,48);
      context.quadraticCurveTo(64,42,76,48);
      context.stroke();
    }
    context.restore();

    const detail = profile?.glasses ? 7 : profile ? 5 : 6;
    const geometry = new THREE.PlaneGeometry(profile ? .232 : .222,.226,detail,detail);
    const vertices = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i) - .035;
      ray.ray.origin.set(x,y,1);
      ray.ray.direction.set(0,0,-1);
      const hit = ray.intersectObject(surface,false)[0];
      vertices.setXYZ(i,x,y,(hit?.point.z ?? .087) + (profile ? .009 : .004));
      uv.setX(i,(frame + .01 + uv.getX(i) * .98) / 4);
    }
    geometry.computeVertexNormals();
    frames.push(geometry);
  }
  texture.needsUpdate = true;
  surface.material.dispose();
  return { frames, material };
}

function addPlayerHead(owner, skin, girl, y, profile) {
  const pivot = rigBone('Head');
  pivot.position.y = y - .17;
  owner.add(pivot);
  const head = new THREE.Group();
  head.position.y = .17;
  pivot.add(head);
  const hair = makeMat(profile?.hairColor ?? 0x2d241f);
  const faceShape = shapedStudentHead(girl, profile);
  const key = profile ?? girl;
  if (!studentFaces.has(key)) studentFaces.set(key,createStudentFaces(girl,faceShape,profile));
  head.add(new THREE.Mesh(faceShape,skin),new THREE.Mesh(shapedStudentHair(girl,profile),hair));

  const oval = (material, x,y,z, width,height,depth) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1,profile ? 6 : 7,profile ? 3 : 4),material);
    mesh.position.set(x,y,z);
    mesh.scale.set(width,height,depth);
    head.add(mesh);
    return mesh;
  };
  for (const side of [-1,1]) oval(skin,side * .142 * (profile?.width ?? 1),-.045,-.005,.028,.046,.031);
  oval(skin,0,-.041,.124,.021,.024,.028);
  if (girl && !profile) {
    for (const side of [-1,1]) {
      const strand = radialStudentGeometry(5,3,(angle, ring) => {
        const [y,x,z,width,depth] = side === 1
          ? [[-.096,.124,.107,.002,.003],[.002,.143,.093,.023,.025],[.092,.137,.076,.024,.025]][ring]
          : [[-.071,.132,.106,.002,.003],[.014,.146,.089,.018,.023],[.096,.138,.071,.024,.024]][ring];
        return [side * x + Math.sin(angle) * width, y, z + Math.cos(angle) * depth];
      });
      head.add(new THREE.Mesh(strand,hair));
    }
    oval(makeMat(0x795445),0,-.066,-.157,.058,.027,.035);
    const tail = oval(hair,0,-.190,-.195,.073,.128,.053);
    tail.rotation.x = .32;
  }
  if (profile?.hair === 'bun') oval(hair,0,-.035,-.159,.087,.065,.062);
  if (profile?.hair === 'loose' || profile?.hair === 'half') {
    oval(hair,0,-.137,-.135,.147,profile.hair === 'half' ? .185 : .134,.062);
    for (const side of [-1,1]) oval(hair,side * .122,-.079,-.048,.043,.119,.081).rotation.z = side * .20;
    if (profile.hair === 'half') oval(hair,0,.025,-.171,.066,.052,.04);
  }
  if (profile?.hair === 'pony') {
    oval(makeMat(0x725047),0,-.066,-.150,.052,.025,.032);
    oval(hair,0,-.178,-.181,.061,.116,.049).rotation.x = .23;
  }
  if (profile?.cap) {
    const cap = makeMat(profile.cap);
    oval(cap,0,.158,-.006,.177,.077,.157);
    const brim = new THREE.Mesh(tailoredGeometry(.266,.024,.129,.006),cap);
    brim.position.set(0,.131,.124);
    brim.rotation.x = -.11;
    head.add(brim);
    if(profile.training){
      const badge=new THREE.Mesh(new THREE.BoxGeometry(.062,.044,.012),makeMat(0xc0392c));
      badge.position.set(0,.167,.154);head.add(badge);
      oval(makeMat(0xffd856),0,.167,.163,.014,.014,.005);
    }
    if (profile.cap === 0x263450) {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(.037,.034,.012),makeMat(0xd2b16d));
      badge.position.set(0,.167,.154);
      head.add(badge);
    }
  }
  const { frames, material } = studentFaces.get(key);
  const face = new THREE.Mesh(frames[0],material);
  face.name = 'characterFace';
  head.add(face);
  owner.userData.face = { face, frames, pivot, frame: 0 };
  packSolidParts(head);
}

const campusPortraits = {
  principal: { width: 1.07, length: 1.03, glasses: 'square', older: true, hairline: .022,
    sweep: .023, hairColor: 0x40332d, shine: 0x62574e },
  teacher: { width: 1.01, length: 1.06, crown: .211, sweep: -.017 },
  guard: { width: 1.10, length: .98, crown: .172, cap: 0x263450 },
  'low-bun': { girl: true, hair: 'bun', glasses: 'square', width: .99, sweep: -.020 },
  loose: { girl: true, hair: 'loose', width: .94, crown: .225, sweep: .017 },
  'half-up': { girl: true, hair: 'half', width: .98, length: 1.02, sweep: -.006 },
  canteen: { girl: true, hair: 'bun', older: true, width: 1.12, length: .94 },
  xoi: { girl: true, hair: 'bun', older: true, greyBrows: true, width: 1.08, length: .96,
    cap: 0xddc2a6, crown: .173, hairColor: 0x6d6058, shine: 0x95877c },
  banhmi: { girl: true, hair: 'bun', width: 1.05, cap: 0xb79a78, crown: .173 },
  monitor: { girl: true, hair: 'pony', glasses: 'round', width: .94, sweep: -.024 },
  football: { width: .98, crown: .231, sweep: .029, hairline: -.004, shine: 0x614b3a },
  studentBoy: { width: .97, crown: .206, sweep: .012 },
  studentGirl: { girl: true, hair: 'pony', width: .96, sweep: -.016 }
};

function setFace(owner, frame, nod = 0) {
  const parts = owner?.userData.face;
  if (!parts) return;
  if (owner.userData.flowerSmile && frame !== 3) frame = 1;
  if (parts.frame !== frame) {
    parts.frame = frame;
    parts.face.geometry = parts.frames[frame];
  }
  parts.pivot.rotation.x = nod;
}

function updateTalkingFace(owner, time) {
  if (speakingCharacter !== owner) setFace(speakingCharacter, 0);
  speakingCharacter = owner;
  const now = performance.now();
  if (owner) {
    const warning = owner.userData.warningUntil > now;
    setFace(owner, warning ? 3 : Math.sin(time * 12) > 0 ? 2 : 1, warning ? -.04 : Math.sin(time * 4.5) * .065);
  }
  const guard = campusNpcs[0]?.root;
  if (guard && guard !== owner && guard.userData.warningUntil) {
    const warning = guard.userData.warningUntil > now;
    setFace(guard, warning ? 3 : 0);
    if (!warning) delete guard.userData.warningUntil;
  }
}

function warnUniform() {
  sound.effect('warning');
  const guard = campusNpcs.find(npc => npc.kind === 'guard');
  if (guard) guard.root.userData.warningUntil = performance.now() + 2400;
}

function clothingGeometry(sections) {
  return radialStudentGeometry(8, sections.length, (_angle, index) => {
    const [height, width, depth] = sections[index];
    const corner = Math.round(_angle * 8 / (2 * Math.PI)) % 8;
    const outline = [[-.66,1],[.66,1],[1,.58],[1,-.58],[.66,-1],[-.66,-1],[-1,-.58],[-1,.58]];
    const [x,z] = outline[corner];
    return [x * width / 2,height,z * depth / 2];
  });
}

function fabricPanel(parent, material, sections, zSign = 1) {
  const vertices = [];
  for (const [y,width,depth,fold] of sections) {
    for (const x of [-1,0,1]) vertices.push(x * width / 2,y,(depth + (1 - Math.abs(x)) * fold) * zSign);
  }
  const indices = [];
  for (let row = 0; row < sections.length - 1; row++) {
    for (let column = 0; column < 2; column++) {
      const a = row * 3 + column;
      const triangles = [a,a+1,a+4,a,a+4,a+3];
      if (zSign < 0) triangles.reverse();
      indices.push(...triangles);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const panel = new THREE.Mesh(geometry,material);
  parent.add(panel);
  return panel;
}

function fabricTone(material, factor) {
  return makeMat(material.color.clone().multiplyScalar(factor));
}

function addStudentShirtDetails(box, shirt, width, girl = false) {
  const stitching = fabricTone(shirt,.79);
  const button = fabricTone(shirt,1.07);
  box(.017,.432,.009,stitching,0,1.115,.136);
  for (const side of [-1,1]) {
    const collar = box(.081,.101,.020,button,side * .054,1.357,.126);
    collar.rotation.z = side * .55;
    collar.rotation.x = -.24;
  }
  box(.059,.027,.008,makeMat(0x355782),-width * .28,1.245,.142);
  if (girl) box(.045,.015,.009,button,-width * .28,1.245,.147);
  for (const y of [1.24,1.14,1.04,.94]) box(.012,.012,.010,button,0,y,.145);
}

function addStudentBag(box, type, side) {
  const leather = makeMat(0x6d4a35);
  const flap = makeMat(0x885f46);
  const metal = makeMat(0xa78a62);
  if (type === 'backpack') {
    box(.30,.39,.16,leather,0,1.06,-.207);
    box(.22,.15,.043,flap,0,.99,-.292);
    for (const offset of [-.15,.15]) box(.037,.41,.029,leather,offset,1.173,.147);
    return;
  }
  for (const face of [-1, 1]) {
    const strap = box(.035,.686,.023,leather,0,1.147,face * .143);
    strap.rotation.z = side * .60;
  }
  const bag = box(.20,.215,.119,leather,side * .248,.830,.013);
  bag.rotation.z = side * .13;
  const lid = box(.19,.093,.038,flap,side * .241,.880,.074);
  lid.rotation.z = side * .13;
  box(.034,.036,.014,metal,side * .253,.845,.098);
  const clasp = box(.047,.039,.013,metal,-side * .067,1.276,.163);
  clasp.rotation.z = side * .60;
}

function makeAvatar(kind, outfit = {}) {
  const root = rigBone('Hips');
  const girl = kind === 'girl';
  const skirt = girl && outfit.pants === 'skirt';
  const aoDai = girl && outfit.pants === 'aodai';
  const shirt = makeMat(outfit.shirt === 'blue' ? 0x70b9df : 0xf8f7ee);
  const pants = makeMat(aoDai ? 0xeee9de : outfit.pants === 'blue' ? 0x243b5a : 0x242839);
  const skin = makeMat(0xe8bd98);
  const shoes = makeMat(0x282522);
  const white = makeMat(0xf7f0e7);
  const addBox = (w,h,d,mat,x,y,z,parent=root, taper=1) => {
    const mesh = new THREE.Mesh(Math.min(w,h,d) >= .055 ? tailoredGeometry(w,h,d,.024,taper) : new THREE.BoxGeometry(w,h,d), mat);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  };

  const addCloth = (parent, material, sections) => parent.add(new THREE.Mesh(clothingGeometry(sections),material));
  const legs = [], knees = [], ankles = [], elbows = [];
  const hipHeight = girl ? .839 : .859;
  const separation = girl ? .100 : .109;
  const kneeHeight = -.385;
  const shoeBase = -hipHeight - kneeHeight;
  for (const side of [-1,1]) {
    const leg = rigBone(side < 0 ? 'LeftUpLeg' : 'RightUpLeg');
    leg.position.set(side * separation,hipHeight,0);
    root.add(leg);
    const legMaterial = skirt ? skin : pants;
    addCloth(leg,legMaterial,[
      [-.415,girl ? .137 : .153,.156],[-.19,girl ? .161 : .179,.176],[.038,girl ? .189 : .199,.193]
    ]);
    const knee = rigBone(side < 0 ? 'LeftLeg' : 'RightLeg');
    knee.position.y = kneeHeight;
    leg.add(knee);
    knees.push(knee);
    addCloth(knee,legMaterial,[
      [shoeBase + .079,girl ? .126 : .143,.141],[-.24,girl ? .147 : .162,.157],[.026,girl ? .144 : .162,.160]
    ]);
    const ankle = rigBone(side < 0 ? 'LeftFoot' : 'RightFoot');
    ankle.position.y = shoeBase + .065;
    knee.add(ankle);
    ankles.push(ankle);
    addBox(girl ? .157 : .179,.030,.245,white,0,-.050,.047,ankle);
    addBox(girl ? .147 : .167,.065,.220,skin,0,-.004,.045,ankle);
    addBox(girl ? .158 : .18,.045,.094,shoes,0,.026,.103,ankle);
    if (outfit.footwear !== 'slides') {
      addBox(girl ? .152 : .174,.048,.026,shoes,0,.005,-.055,ankle);
      for (const edge of [-1,1]) {
        addBox(.028,.040,.099,shoes,edge * (girl ? .067 : .075),0,-.010,ankle);
      }
    }
    legs.push(leg);
  }

  const isTucked = outfit.tucked !== 'no';
  const shoulderWidth = girl ? .371 : .448;
  const waist = girl ? .292 : .359;
  const hipWidth = girl ? .376 : .382;
  addCloth(root,pants,[[hipHeight-.075,hipWidth*.96,.220],[hipHeight+.028,hipWidth,.243],[.935,waist*.97,.226]]);
  const shirtHem = isTucked || aoDai ? .88 : .768;
  addCloth(root,shirt,[
    [shirtHem,aoDai ? hipWidth : waist + .026,.235],[.949,waist,.230],
    [1.181,girl ? .359 : .419,.268],[1.337,shoulderWidth,.245],[1.426,.189,.185]
  ]);
  if (skirt) {
    addCloth(root,pants,[[.46,.433,.285],[.742,.39,.255],[.921,.30,.216]]);
  } else if (aoDai) {
    const material = fabricTone(shirt,.96);
    material.side = THREE.DoubleSide;
    for (const side of [-1,1]) {
      fabricPanel(root,material,[[.222,.408,.151,.013],[.48,.388,.147,.014],[.867,.369,.101,.019]],side);
    }
  }
  if (aoDai) addBox(.146,.054,.134,shirt,0,1.433,.009);
  else addStudentShirtDetails(addBox, shirt, shoulderWidth, girl);
  if (isTucked && !aoDai) {
    addCloth(root,shoes,[[.878,waist+.014,.248],[.908,waist+.011,.242]]);
    addBox(.047,.033,.012,makeMat(0x8b8271),0,.894,.126);
  }
  addBox(.118,.132,.128,skin,0,1.460,0);
  addPlayerHead(root,skin,girl,1.648);
  const arms = [];
  for (const side of [-1,1]) {
    const arm = rigBone(side < 0 ? 'LeftArm' : 'RightArm');
    arm.position.set(side * (shoulderWidth / 2 + .028),1.337,0);
    root.add(arm);
    const elbow = rigBone(side < 0 ? 'LeftForeArm' : 'RightForeArm');
    elbow.position.y = -.232;
    arm.add(elbow);
    elbows.push(elbow);
    const sleeveWidth = girl ? .122 : .151;
    addCloth(arm,shirt,[
      [aoDai ? -.251 : -.208,sleeveWidth*.85,.131],[-.069,sleeveWidth,.146],[.042,sleeveWidth*.82,.137]
    ]);
    if (!aoDai) {
      addCloth(arm,skin,[[-.265,girl ? .086 : .098,.095],[-.184,girl ? .097 : .115,.108]]);
    }
    addCloth(elbow,aoDai ? shirt : skin,[
      [-.234,girl ? .066 : .077,.080],[-.109,girl ? .083 : .096,.095],[.028,girl ? .091 : .103,.103]
    ]);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(1,6,4),skin);
    hand.scale.set(girl ? .040 : .047,.070,.038);
    hand.position.set(0,-.260,.007);
    elbow.add(hand);
    arm.rotation.z = side * (girl ? .145 : .115);
    arms.push(arm);
  }

  addStudentBag(addBox, outfit.bag, girl ? -1 : 1);
  const bodyPivot = rigBone('Spine');
  const legSet = new Set(legs);
  for (const child of [...root.children]) {
    if (legSet.has(child)) continue;
    root.remove(child);
    child.position.y -= 1.02;
    bodyPivot.add(child);
  }
  bodyPivot.position.y = 1.02;
  root.add(bodyPivot);
  root.position.set(walker.x,walker.y,walker.z);
  root.userData.legs = legs;
  root.userData.knees = knees;
  root.userData.ankles = ankles;
  root.userData.elbows = elbows;
  root.userData.gait = { phase: 0, amount: 0, run: 0, girl, hipHeight, lowerLeg: -shoeBase - .065 };
  for (const part of [bodyPivot, ...legs, ...knees, ...ankles, ...arms, ...elbows]) packSolidParts(part);
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.name === 'characterFace') return;
    mesh.castShadow = mesh.receiveShadow = true;
  });
  root.userData.arms = arms;
  root.userData.bodyPivot = bodyPivot;
  return root;
}

const campusNpcs = [];
const footballPlayers = [];
let footballBall = null;
function makeNpc(name, kind, x, z, style = {}) {
  const footballer = kind === 'football';
  const studentLook = kind === 'studentGirl' || kind === 'studentBoy';
  const isPrincipal = kind === 'principal' && name !== 'Thầy giáo';
  const isCanteen = name === 'Cô căng-tin';
  const vendor = kind === 'xoi' || kind === 'banhmi';
  const flowerTeacher = kind === 'flowerTeacher';
  const female = flowerTeacher || vendor || kind === 'studentGirl';
  const root = new THREE.Group();
  const mat = (color, roughness=0.42) => new THREE.MeshStandardMaterial({ color, roughness });
  const skin = mat(0xe9b98e);
  const dark = mat(0x253045);
  const pants = mat(style.training ? (style.instructor?0x354632:0x4e6037) : flowerTeacher ? 0xf6efdc : vendor ? 0x564035 : 0x292e43);
  const topColors = { guard: 0x6a98c3, football: 0xfffae9, principal: 0xa6bfd8, xoi: 0x84545b, banhmi: 0x889470 };
  const shirt = mat(style.dress ?? (isCanteen ? 0xe3c3a4 : topColors[kind] ?? 0xf8f7ee));
  const jacket = mat(0x2b354f);
  const apron = mat(isCanteen ? 0x4e655c : kind === 'xoi' ? 0xd6b99e : 0x9d5542);
  const gold = mat(0xceac64), white = mat(0xfffaf0), shoeMat = mat(0x302e30);
  const add = (geometry, material, px, py, pz, parent=root) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(px,py,pz); parent.add(mesh); return mesh;
  };
  const cloth = (material, sections, parent = root) => add(clothingGeometry(sections),material,0,0,0,parent);
  const box = (w,h,d,material,px,py,pz,parent=root) => add(new THREE.BoxGeometry(w,h,d),material,px,py,pz,parent);
  const softBox=(w,h,d,radius,material,px,py,pz,parent=root)=>
    add(Math.min(w,h,d) < .065 ? new THREE.BoxGeometry(w,h,d) : tailoredGeometry(w,h,d,radius,.91),material,px,py,pz,parent);
  const oval=(sx,sy,sz,material,px,py,pz,parent=root)=>{
    const mesh=add(new THREE.SphereGeometry(1,7,4),material,px,py,pz,parent);
    mesh.scale.set(sx,sy,sz); return mesh;
  };
  const shoulders = flowerTeacher ? .371 : vendor ? .431 : female ? .374 : kind === 'guard' ? .482 : .433;
  const waist = flowerTeacher || kind === 'studentGirl' ? .291 : vendor ? .379 : kind === 'guard' ? .415 : .352;
  const hem = isPrincipal ? .761 : footballer ? .806 : .852;
  cloth(isPrincipal ? jacket : shirt,[
    [hem,waist+.038,.254],[.971,waist,.236],[1.174,shoulders*.95,.276],
    [1.322,shoulders,.251],[1.413,.204,.184]
  ]);
  if (flowerTeacher) {
    const panels = fabricTone(shirt,.95);
    panels.side = THREE.DoubleSide;
    for (const side of [-1,1]) {
      fabricPanel(root,panels,[[.157,.412,.151,.012],[.42,.387,.154,.012],[.688,.368,.136,.015],[.942,.295,.114,.014]],side);
    }
    box(.142,.055,.123,shirt,0,1.406,.02);
    box(.015,.171,.009,fabricTone(shirt,1.20),.076,1.236,.141).rotation.z=-.24;
  }
  const hipWidth = vendor ? .410 : female ? .354 : .367;
  cloth(pants,[[.703,hipWidth*.96,.233],[.792,hipWidth,.254],[.880,waist*.96,.221]]);
  const legs=[];
  for (const side of [-1,1]) {
    const leg = rigBone(side < 0 ? 'LeftUpLeg' : 'RightUpLeg');
    leg.position.set(side * (vendor ? .108 : .098),.777,0);
    root.add(leg);
    if (footballer) {
      cloth(pants,[[-.287,.152,.166],[-.188,.177,.191],[.061,.183,.204]],leg);
      cloth(skin,[[-.568,.108,.129],[-.428,.124,.147],[-.268,.131,.149]],leg);
      cloth(white,[[-.716,.118,.137],[-.530,.121,.143],[-.475,.128,.147]],leg);
      box(.015,.247,.025,white,side * .081,-.126,.077,leg);
    } else {
      cloth(pants,[
        [-.700,female ? .140 : .154,.143],[-.413,female ? .147 : .167,.155],
        [-.138,vendor ? .181 : .170,.173],[.038,vendor ? .191 : .184,.190]
      ],leg);
    }
    const shoeWidth = female ? .162 : .178;
    softBox(shoeWidth,.074,.232,.019,shoeMat,0,-.718,.049,leg);
    box(shoeWidth+.004,.023,.234,studentLook || footballer ? white : shoeMat,0,-.765,.048,leg);
    if (footballer) {
      for (const tab of [-1,1]) box(.033,.015,.032,shoeMat,tab*.049,-.773,.112,leg);
    }
    legs.push(leg);
  }
  if (isPrincipal) {
    box(.171,.433,.024,shirt,0,1.164,.142);
    box(.233,.030,.016,dark,0,.878,.135);
    box(.037,.031,.019,gold,0,.876,.150);
    for (const side of [-1,1]) {
      box(.064,.253,.031,mat(0x404a62),side * .085,1.253,.158).rotation.z = side * .43;
      box(.094,.020,.020,jacket,side * .131,.968,.145);
    }
    box(.038,.038,.012,gold,.115,1.013,.155);
  } else if (kind === 'guard') {
    for (const side of [-1,1]) {
      box(.099,.089,.024,shirt,side * .111,1.139,.149);
      box(.102,.025,.025,dark,side * .111,1.172,.163);
      box(.109,.024,.075,dark,side * .157,1.381,0);
    }
    box(.426,.050,.025,dark,0,.846,.134);
    box(.072,.053,.025,gold,0,.846,.155);
    box(.068,.103,.043,dark,.179,.878,.153);
  } else if (vendor) {
    apron.side = THREE.DoubleSide;
    fabricPanel(root,apron,[[.590,.438,.155,.027],[.768,.420,.144,.031],[.966,.372,.120,.019]]);
    box(.390,.031,.027,apron,0,.967,.128);
    const pocket = fabricTone(apron,.91);
    for (const side of isCanteen ? [0] : [-1,1]) {
      box(side === 0 ? .186 : .100,.119,.024,pocket,side * .108,.751,.164);
    }
    box(.065,.033,.044,apron,.20,.967,-.038).rotation.z = -.27;
  } else if (footballer) {
    for (const side of [-1,1]) {
      box(.091,.023,.069,dark,side * .034,1.353,.106).rotation.z = side * .47;
    }
  } else if (style.training) {
    const trim=mat(style.instructor?0x334831:0x445834);
    for(const side of [-1,1]){
      box(.124,.096,.022,shirt,side*.098,1.143,.141);
      box(.127,.025,.026,trim,side*.098,1.185,.149);
      box(.077,.12,.03,trim,side*.043,1.339,.112).rotation.z=side*.46;
      box(.106,.024,.071,style.instructor?gold:trim,side*.154,1.373,0);
    }
    for(let i=0;i<4;i++)box(.013,.013,.012,gold,0,1.23-i*.086,.144);
    box(waist+.053,.064,.265,mat(0x303828),0,.874,0);
    box(.068,.05,.014,gold,0,.875,.139);
    if(style.instructor)box(.26,.324,.03,mat(0x723f28),-.26,.924,.178);
  } else if (!flowerTeacher) {
    addStudentShirtDetails(box,shirt,shoulders,female);
    if (studentLook && name !== 'Bạn lớp trưởng') {
      addStudentBag(box, 'crossbody', kind === 'studentGirl' ? -1 : 1);
    }
  }
  softBox(.126,.14,.122,.024,skin,0,1.426,0);
  let portrait = campusPortraits[kind];
  if (flowerTeacher) portrait = campusPortraits[style.hair] ?? campusPortraits.loose;
  if (isCanteen) portrait = campusPortraits.canteen;
  if (kind === 'principal' && !isPrincipal) portrait = campusPortraits.teacher;
  if (name === 'Bạn lớp trưởng') portrait = campusPortraits.monitor;
  if(style.training)portrait={...(style.instructor?campusPortraits.teacher:portrait),
    crown:.166,cap:style.instructor?0x3f5432:0x576e3a,training:true};
  addPlayerHead(root, skin, Boolean(portrait.girl), 1.638, portrait);
  const arms=[];
  for (const side of [-1,1]) {
    const arm = rigBone(side < 0 ? 'LeftArm' : 'RightArm');
    arm.position.set(side * (shoulders / 2 + .035),1.326,0);
    root.add(arm);
    const teacher = kind === 'principal' && !isPrincipal;
    const longSleeve = flowerTeacher || isPrincipal || style.training;
    const sleeveWidth = female ? .126 : kind === 'guard' ? .161 : .145;
    const sleeveEnd = longSleeve ? -.40 : teacher ? -.256 : -.190;
    cloth(isPrincipal ? jacket : shirt,[
      [sleeveEnd,sleeveWidth*.79,.116],[-.064,sleeveWidth,.157],[.041,sleeveWidth*.78,.136]
    ],arm);
    if(style.training&&side===-1){
      box(.012,.061,.085,mat(0xbb3426),-.066,-.105,0,arm);
      box(.015,.023,.023,gold,-.069,-.105,0,arm);
    }
    if (teacher) box(.132,.032,.135,fabricTone(shirt,.83),0,-.243,0,arm);
    if (!longSleeve) {
      cloth(skin,[[-.422,.077,.083],[-.326,.094,.096],[sleeveEnd+.021,sleeveWidth*.68,.112]],arm);
    }
    oval(female ? .041 : .048,.066,.039,skin,0,-.461,.017,arm);
    if (footballer) {
      box(.032,.123,.020,dark,side * .044,-.045,.071,arm);
      box(.124,.025,.119,dark,0,-.182,0,arm);
    }
    arm.rotation.z = (female ? .135 : .093) * side;
    arms.push(arm);
  }
  let lessonBook;
  if (flowerTeacher) {
    arms[0].rotation.x = -.48;
    lessonBook = new THREE.Group();
    arms[0].add(lessonBook);
    box(.245,.305,.054,mat(style.book),-.035,-.375,.171,lessonBook);
    box(.211,.264,.056,white,-.035,-.375,.169,lessonBook);
    box(.251,.311,.017,mat(style.book),-.035,-.375,.212,lessonBook);
    packSolidParts(lessonBook);
  }
  if (name === 'Thầy giáo') {
    box(.208,.232,.050,mat(0x644437),-.018,-.406,.093,arms[1]);
    root.scale.y = 1.025;
  }
  if (isCanteen) root.scale.set(1.03,.965,1.06);
  if (!isCanteen && kind === 'xoi') root.scale.set(1.04,.925,1.07);
  if (kind === 'banhmi') root.scale.set(1,.968,1.04);
  if (kind === 'guard') root.scale.set(1.02,1.015,1.03);
  if (name === 'Bạn lớp trưởng') {
    box(.183,.222,.041,mat(0x314364),-.021,-.407,.092,arms[1]);
    box(.006,.207,.044,white,-.102,-.407,.092,arms[1]);
  }
  if (vendor) {
    const offer = arms[1];
    if (isCanteen) {
      box(.26,.026,.16,mat(0x69635a),-.067,-.49,.091,offer);
      oval(.064,.033,.053,white,-.091,-.468,.089,offer);
      oval(.044,.009,.036,mat(0xc3a166),-.091,-.439,.089,offer);
    } else if (kind === 'xoi') {
      softBox(.133,.119,.103,.016,mat(0x525d36),-.025,-.48,.084,offer);
      box(.141,.016,.013,mat(0xc9aa73),-.025,-.477,.14,offer);
    } else {
      oval(.049,.125,.046,mat(0xd39348),-.021,-.502,.096,offer).rotation.z = -.24;
      for (const y of [-.55,-.50,-.45]) box(.054,.011,.010,mat(0xf2cc83),-.02,y,.139,offer).rotation.z = -.42;
    }
  }
  const bodyPivot=rigBone('Spine');
  const legSet=new Set(legs);
  for(const child of [...root.children]){
    if(legSet.has(child)) continue;
    root.remove(child);
    child.position.y-=1.04;
    bodyPivot.add(child);
  }
  bodyPivot.position.y=1.04;
  root.add(bodyPivot);
  for (const part of [bodyPivot, ...legs, ...arms]) packSolidParts(part);
  const referenceY = style.floor ?? 0;
  root.position.set(x, findWalkSurface(x, z, referenceY) ?? referenceY, z);
  scene.add(root);
  const npc = {
    name,kind,root,arms,legs,bodyPivot,lessonBook,homeX:x,homeZ:z,
    isStudent:kind==='studentBoy'||kind==='studentGirl',
    greetingStart:null,wasNearPrincipal:false,
    dialogue:kind==='guard'?'Em sơ vin chưa? Đi dép quai hậu chưa?':kind==='xoi'?'Em trai, em gái ăn gì nào?':kind==='banhmi'?'Bánh mì nóng không con ơi?':kind==='principal'?'Chào các em!':kind==='studentBoy'||kind==='studentGirl'?'Chào bạn!':'Chuyền đi!'
  };
  npc.training=style.training;
  npc.instructor=style.instructor;
  if(style.training){root.name=name;npc.isStudent=false;}
  npc.nameTag=document.createElement('div');
  npc.nameTag.className=`npc-name-tag${kind==='principal'?' principal-name-tag':''}`;
  npc.nameTag.textContent=name;
  $('#npcLabels').append(npc.nameTag);
  if (npc.isStudent) {
    npc.mixer = new THREE.AnimationMixer(root);
    const wave = new THREE.AnimationClip('wave', .85, [
      new THREE.NumberKeyframeTrack('mixamorigRightArm.rotation[x]', [0,.2,.55,.85], [0,-1.85,-1.85,0]),
      new THREE.NumberKeyframeTrack('mixamorigRightArm.rotation[z]', [0,.22,.38,.55,.7,.85], [-.08,.4,.15,.45,.19,-.08])
    ]);
    npc.wave = npc.mixer.clipAction(wave);
    npc.wave.setLoop(THREE.LoopOnce, 1);
    npc.lastWave = -Infinity;
  }
  campusNpcs.push(npc);
  return npc;
}

let gateHorse;
const gateHorseName = 'Bùi Quốc Hiệp 06';

function createGateHorse(campus) {
  // The round relief is centred on the white pier left of the school sign.
  // The combined gate bounds include the full sign and end at the fence.
  const pier = campus.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('02_Cong_Truong • Trụ và dầm'));
  const legacy = pier ? null : campus.getObjectByName('TruCongPhai');
  const support = pier ?? legacy;
  const x = legacy ? new THREE.Box3().setFromObject(legacy).getCenter(new THREE.Vector3()).x : 12.8;
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.5, 0), new THREE.Vector3(0, 0, -1), 0, 8);
  const wall = (support && ray.intersectObject(support, true)[0]?.point.z) ?? -3.48;
  const root = new THREE.Group();
  root.name = gateHorseName;
  root.position.set(x, findWalkSurface(x, wall + .46, .35) ?? .35, wall + .016);

  const coat = makeMat(0x55301f);
  const cheek = makeMat(0x623a29);
  const mane = makeMat(0x241b18);
  const muzzle = makeMat(0x947764);
  const hoof = makeMat(0x332826);
  const pupil = makeMat(0x17110e);
  const eyeWhite = makeMat(0xf0dcc3);
  const innerEar = makeMat(0x996650);
  const part = (parent, width, height, depth, material, px, py, pz) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    piece.position.set(px, py, pz);
    parent.add(piece);
    return piece;
  };
  const up = new THREE.Vector3(0, 1, 0);
  const segment = (parent, material, width, depth, from, to) => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const middle = a.clone().lerp(b, .5);
    const piece = part(parent, width, a.distanceTo(b), depth, material, middle.x, middle.y, middle.z);
    piece.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
    return piece;
  };

  // +Z faces the sidewalk. Both the back and the lifted hoof meet the pillar plane.
  part(root, .61, .90, .50, coat, 0, 1.20, .255);
  part(root, .62, .38, .49, coat, 0, .79, .25);
  part(root, .49, .41, .42, cheek, 0, 1.55, .34);
  segment(root, coat, .33, .34, [0, 1.45, .3], [0, 1.96, .54]);
  segment(root, mane, .24, .15, [0, 1.51, .12], [0, 2.02, .40]);

  // One hind leg stands on the ground. The other angles back against the wall.
  segment(root, coat, .21, .22, [-.205, .79, .30], [-.25, .43, .39]);
  segment(root, coat, .15, .16, [-.25, .44, .39], [-.25, .11, .43]);
  part(root, .19, .13, .22, hoof, -.25, .065, .46);
  segment(root, coat, .21, .22, [.23, .81, .27], [.29, .52, .48]);
  segment(root, coat, .15, .15, [.29, .53, .48], [.31, .52, .11]);
  part(root, .19, .15, .19, hoof, .31, .52, .095);

  for (const side of [-1, 1]) {
    const foreX = side * .273;
    const shift = side > 0 ? .065 : 0;
    segment(root, coat, .15, .17, [foreX, 1.55, .43], [foreX, 1.30, .57]);
    segment(root, cheek, .125, .14, [foreX, 1.31, .57], [foreX, 1.03 + shift, .56]);
    part(root, .147, .108, .16, hoof, foreX, .99 + shift, .574);
  }

  const tail = new THREE.Group();
  tail.position.set(-.2, .86, .109);
  root.add(tail);
  segment(tail, mane, .126, .15, [0, 0, 0], [-.12, -.31, .027]);
  segment(tail, mane, .15, .15, [-.12, -.27, .025], [-.17, -.51, .10]);

  const head = new THREE.Group();
  head.position.set(0, 1.92, .51);
  root.add(head);
  part(head, .384, .38, .35, coat, 0, .083, .108);
  part(head, .31, .25, .34, cheek, 0, .019, .252);
  part(head, .333, .211, .206, muzzle, 0, -.047, .392);
  part(head, .278, .024, .022, coat, 0, -.117, .498);
  part(head, .25, .102, .22, mane, 0, .239, .076);
  part(head, .2, .085, .135, mane, -.053, .207, .233).rotation.z = -.19;
  const eyes = new THREE.Group();
  eyes.position.y = .121;
  head.add(eyes);
  const eyeGeometry = new THREE.SphereGeometry(1, 8, 5);
  const oval = (parent, material, px, py, pz, sx, sy, sz) => {
    const piece = new THREE.Mesh(eyeGeometry, material);
    piece.position.set(px, py, pz);
    piece.scale.set(sx, sy, sz);
    parent.add(piece);
  };
  for (const side of [-1, 1]) {
    part(head, .095, .201, .106, coat, side * .121, .319, .064).rotation.z = -side * .18;
    part(head, .049, .124, .023, innerEar, side * .132, .337, .127).rotation.z = -side * .18;
    oval(head, pupil, side * .087, -.032, .493, .027, .019, .011);
    oval(eyes, eyeWhite, side * .181, 0, .232, .035, .034, .038);
    oval(eyes, pupil, side * .195, .001, .252, .023, .025, .026);
  }

  for (const group of [root, head, tail, eyes]) packSolidParts(group);
  scene.add(root);
  addObstacleToGrid(new THREE.Box3(
    new THREE.Vector3(x - .32, root.position.y, wall),
    new THREE.Vector3(x + .34, root.position.y + 1.73, wall + .62)
  ));
  const tag = document.createElement('div');
  tag.className = 'npc-name-tag';
  tag.textContent = gateHorseName;
  tag.hidden = true;
  $('#npcLabels').append(tag);
  gateHorse = { root, head, tail, eyes, tag, anchor: new THREE.Vector3() };
  activities.registerGateHorse(root);
  campusMap.placeNpc(gateHorseName, root.position);
}

function projectNpcTag(tag, anchor, distanceCheck, distanceSquared, suppressed = false) {
  if (distanceCheck) tag.classList.toggle('is-distant', distanceSquared > 15 ** 2);
  const onScreen = Math.abs(anchor.x) < 1 && Math.abs(anchor.y) < 1 && Math.abs(anchor.z) < 1;
  const hidden = !started || !onScreen || suppressed;
  if (tag.hidden !== hidden) tag.hidden = hidden;
  if (hidden) return;
  tag.style.left = ((anchor.x * .5 + .5) * innerWidth) + 'px';
  tag.style.top = ((.5 - anchor.y * .5) * innerHeight) + 'px';
}

function updateGateHorse(dt, time, distanceCheck) {
  if (!gateHorse) return;
  const { root, head, tail, eyes, tag, anchor } = gateHorse;
  const conversation = activities.horseDialogue;
  const dx = walker.x - root.position.x;
  const dz = walker.z - root.position.z;
  const age = performance.now() - conversation.gestureAt;
  const talking = conversation.talking;
  const near = dx * dx + dz * dz < 22 ** 2;
  if (near) {
    const turn = talking ? THREE.MathUtils.clamp(Math.atan2(dx, dz), -.86, .86) : -.27;
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, turn, 1 - Math.exp(-dt * 6));
    const bold = conversation.mood === 'bold';
    head.rotation.x = .09 + (talking ? Math.sin(age / (bold ? 135 : 180)) * Math.exp(-age / 930) * (bold ? .27 : .17) : 0);
    head.rotation.z = bold ? Math.sin(age / 110) * Math.exp(-age / 650) * .11 : 0;
    tail.rotation.z = Math.sin(time * 1.7) * .13;
    eyes.scale.y = conversation.mood === 'smile' ? .15 : time % 5.6 > 5.46 ? .08 : 1;
  }
  anchor.set(0, 2.62, .62).add(root.position).project(camera);
  projectNpcTag(tag, anchor, distanceCheck, distanceCheck ? root.position.distanceToSquared(walker) : 0, talking);
  conversation.project(anchor);
}

function createCampusNpcs() {
  if (campusNpcs.length) return;
  const guard = makeNpc('Bác bảo vệ','guard',6.3,-7.2);
  guard.patrol = { min:2.5,max:10.2 };
  guard.dialogue = 'Chào con! Ghé tượng đài rồi dạo ra hồ cá nhé.';
  activities.registerNpc(guard, 'guard');
  activities.registerSecretGuard(guard);
  const teacher = makeNpc('Thầy giáo','principal',22.6,-53.3);
  teacher.dialogue = 'Em có muốn nghe chuyện về cụ Nguyễn Khuyến không?';
  activities.registerNpc(teacher, 'teacher');
  const flowerTeachers = [
    ['Cô Hường', -11, -71.4, { dress: 0xf78342, hair: 'low-bun', glasses: true, floor: 1.1, book: 0x629391 }],
    ['Cô Quyên', 6, -65.2, { dress: 0xf3bc4c, hair: 'loose', floor: 1.33, book: 0x815845 }],
    ['Cô Nhung', 38.5, -22.5, { dress: 0xe987a8, hair: 'half-up', floor: 1.0, book: 0x665582 }]
  ];
  for (const [name, x, z, style] of flowerTeachers) {
    const npc = makeNpc(name, 'flowerTeacher', x, z, style);
    npc.dialogue = 'Chào em! Chúc em có một buổi dạo trường thật vui.';
    activities.registerFlowerTeacher(npc);
  }

  const canteen = makeNpc('Cô căng-tin','xoi',19,-19.5);
  const stall = new THREE.Mesh(new THREE.BoxGeometry(1.9, .82, .55), makeMat(0x7b5035));
  stall.position.copy(canteen.root.position).add(new THREE.Vector3(0,.41,-.66));
  scene.add(stall);
  canteen.dialogue = 'Ghé cô chọn món cầm tay rồi ra hồ ngồi nghỉ con nhé.';
  activities.registerNpc(canteen, 'canteen');
  const monitor = makeNpc('Bạn lớp trưởng','studentGirl',19.7,-25.9);
  monitor.dialogue = 'Mời bạn ghi vài dòng lên bảng vàng kỷ niệm!';
  activities.registerNpc(monitor, 'monitor');
  const xoiSeller=makeNpc('Cô bán xôi','xoi',-23.5,17);
  xoiSeller.root.rotation.y=Math.PI;
  xoiSeller.arms[1].rotation.x=-0.35;
  activities.registerSecretVendor(xoiSeller, 'xoi');
  const breadSeller=makeNpc('Cô bán bánh mì','banhmi',26.5,17);
  breadSeller.root.rotation.y=Math.PI;
  breadSeller.arms[1].rotation.x=-0.45;
  activities.registerSecretVendor(breadSeller, 'bread');

  const principal=makeNpc('Thầy hiệu trưởng (anh Long)','principal',0,-42);
  principal.patrol={type:'principal',centerX:0,centerZ:-42,radiusX:9,radiusZ:7,phase:0,floorY:principal.root.position.y};
  const schoolStudents=[
    ['Minh Anh · Học sinh nữ','studentGirl',-10,-30],
    ['Quang Huy · Học sinh nam','studentBoy',10,-30],
    ['Thu Hà · Học sinh nữ','studentGirl',-10,-54],
    ['Đức Anh · Học sinh nam','studentBoy',10,-54]
  ];
  for(let i=0;i<schoolStudents.length;i++){
    const [name,kind,x,z]=schoolStudents[i];
    const student=makeNpc(name,kind,x,z);
    student.patrol={type:'student',centerX:x,centerZ:z,radiusX:0.75,radiusZ:0.55,phase:i*1.7,floorY:student.root.position.y};
  }

  // Six students stay inside the GLB football-pitch outline and pass a ball.
  const fieldLineup=[[-15,-139],[-9,-127],[-2,-144],[6,-129],[14,-142],[22,-133]];
  for(let i=0;i<fieldLineup.length;i++){
    const [x,z]=fieldLineup[i];
    const player=makeNpc(`Học sinh đá bóng ${i+1}`,'football',x,z);
    player.football={index:i,baseX:x,baseZ:z,phase:i*1.17,floorY:player.root.position.y};
    footballPlayers.push(player);
  }
  createFootballBall();
}

function createFootballBall(){
  if(footballBall) return;
  footballBall=new THREE.Group();
  const shell=new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.17,2),
    new THREE.MeshStandardMaterial({color:0xf8f7ef,roughness:0.74})
  );
  footballBall.add(shell);
  const patchMaterial=new THREE.MeshStandardMaterial({color:0x252729,roughness:0.8});
  const patchGeometry=new THREE.CircleGeometry(0.042,5);
  const normals=[
    [0,0,1],[0.78,0,0.63],[-0.78,0,0.63],[0,0.78,0.63],[0,-0.78,0.63],
    [0.52,0.68,-0.52],[-0.52,-0.68,-0.52]
  ];
  for(const values of normals){
    const normal=new THREE.Vector3(...values).normalize();
    const patch=new THREE.Mesh(patchGeometry,patchMaterial);
    patch.position.copy(normal).multiplyScalar(0.165);
    patch.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
    footballBall.add(patch);
  }
  scene.add(footballBall);
  const first=footballPlayers[0];
  if(first){
    const floor=first.football.floorY;
    footballBall.position.set(first.homeX,floor+0.17,first.homeZ);
  }
}

function updateFootballGame(time){
  if(!footballPlayers.length||!footballBall) return;
  const passDuration=2.45;
  const passNumber=Math.floor(time/passDuration);
  const passProgress=(time%passDuration)/passDuration;
  const passer=footballPlayers[passNumber%footballPlayers.length];
  const receiver=footballPlayers[(passNumber+1)%footballPlayers.length];
  const shoutLines=['Chuyền đi!','Sút đi!','Đá sang đây!','Tạt sang cánh!','Sút đi, vào rồi!'];

  for(const player of footballPlayers){
    const {index,baseX,baseZ,phase}=player.football;
    const runPhase=time*2.5+phase;
    player.root.position.x=baseX+Math.sin(runPhase*0.48)*1.05;
    player.root.position.z=baseZ+Math.cos(runPhase*0.42)*0.72;
    player.root.position.y=player.football.floorY+Math.abs(Math.sin(runPhase*2.4))*0.045;
    const next=footballPlayers[(index+1)%footballPlayers.length];
    player.root.rotation.y=Math.atan2(next.root.position.x-player.root.position.x,next.root.position.z-player.root.position.z);
    const stride=Math.sin(runPhase*2.4)*0.48;
    player.legs[0].rotation.x=stride;
    player.legs[1].rotation.x=-stride;
    player.arms[0].rotation.x=-stride*0.68;
    player.arms[1].rotation.x=stride*0.68;
    player.dialogue=shoutLines[(Math.floor(time/1.55)+index)%shoutLines.length];
  }

  // The current passer swings a leg as the ball leaves; it arcs to the receiver.
  const kick=Math.max(0,Math.sin(Math.PI*Math.min(1,passProgress/0.20)));
  passer.legs[1].rotation.x=-0.35-kick*0.95;
  passer.arms[0].rotation.x=0.25+kick*0.45;
  const start=passer.root.position, end=receiver.root.position;
  const ballX=THREE.MathUtils.lerp(start.x,end.x,passProgress);
  const ballZ=THREE.MathUtils.lerp(start.z,end.z,passProgress);
  const floor=THREE.MathUtils.lerp(passer.football.floorY,receiver.football.floorY,passProgress);
  footballBall.position.set(
    ballX,
    floor+0.17+Math.sin(Math.PI*passProgress)*0.62,
    ballZ
  );
  footballBall.rotation.x+=0.12;
  footballBall.rotation.z+=0.08;
}

function updateCampusNpcs(time, dt, distanceCheck) {
  if (!campusNpcs.length) return;
  updateFootballGame(time);
  let nearest = null, nearestDistance = Infinity;
  let greetingStudent=null, greetingStudentDistance=Infinity;
  const principal=campusNpcs.find(npc=>npc.patrol?.type==='principal');
  for (const npc of campusNpcs) {
    if(npc.training){
      const d2=npc.root.position.distanceToSquared(camera.position);
      npc.root.visible=d2<(mobile?28:49)**2;
      if(!npc.instructor){npc.nameTag.hidden=true;continue;}
      npc.arms[0].rotation.x=-.32;
      npc.nameTag.hidden=true;
      if(d2>225)continue;
    } else if (npc.football) {
      // The team runs and calls out while staying on the pitch.
    } else if (npc.kind==='principal' && npc.patrol) {
      const p=npc.patrol, angle=time*0.19+p.phase;
      npc.root.position.x=p.centerX+Math.cos(angle)*p.radiusX;
      npc.root.position.z=p.centerZ+Math.sin(angle)*p.radiusZ;
      npc.root.position.y=p.floorY;
      const dx=-Math.sin(angle)*p.radiusX, dz=Math.cos(angle)*p.radiusZ;
      npc.root.rotation.y=Math.atan2(dx,dz);
      const stride=Math.sin(time*2.5)*0.25;
      npc.legs[0].rotation.x=stride; npc.legs[1].rotation.x=-stride;
      npc.arms[0].rotation.x=-stride*0.55; npc.arms[1].rotation.x=stride*0.55;
    } else if (npc.kind==='guard') {
      if (activities.guardBusy) {
        npc.nameTag.hidden = true;
        continue;
      }
      const mid=(npc.patrol.min+npc.patrol.max)/2, half=(npc.patrol.max-npc.patrol.min)/2;
      npc.root.position.x=mid+Math.sin(time*0.65)*half;
      npc.root.rotation.y=Math.cos(time*0.65)>=0 ? Math.PI/2 : -Math.PI/2;
      npc.arms[0].rotation.x=Math.sin(time*4)*0.18;
      npc.arms[1].rotation.x=-0.25-Math.abs(Math.sin(time*2))*0.18;
    } else if (npc.isStudent && npc.patrol) {
      const p=npc.patrol, angle=time*0.3+p.phase;
      npc.root.position.x=p.centerX+Math.cos(angle)*p.radiusX;
      npc.root.position.z=p.centerZ+Math.sin(angle)*p.radiusZ;
      npc.root.position.y=p.floorY;
      const dx=-Math.sin(angle)*p.radiusX, dz=Math.cos(angle)*p.radiusZ;
      npc.root.rotation.y=Math.atan2(dx,dz);
      const stride=Math.sin(time*2.2+p.phase)*0.2;
      npc.legs[0].rotation.x=stride; npc.legs[1].rotation.x=-stride;
      npc.arms[0].rotation.x=-stride*0.45; npc.arms[1].rotation.x=stride*0.45;
    }else if (npc.kind !== 'flowerTeacher') {
      const offer=npc.kind==='xoi'?0.35:0.45;
      npc.arms[1].rotation.x=-offer-Math.sin(time*1.8)*0.08;
    }

    const distanceSquared = npc.root.position.distanceToSquared(walker);
    const canAnimate = started && distanceSquared <= 15 ** 2;
    if (npc.mixer && canAnimate) {
      if (distanceSquared < 3.6 ** 2 && time - npc.lastWave > 7) {
        npc.lastWave = time;
        npc.wave.reset().play();
      }
      npc.mixer.update(dt);
    } else if (npc.wave?.isRunning()) npc.wave.stop();
    if(principal && npc.isStudent){
      const distanceToPrincipal=Math.hypot(npc.root.position.x-principal.root.position.x,npc.root.position.z-principal.root.position.z);
      if(distanceToPrincipal<5.5 && !npc.wasNearPrincipal){
        npc.wasNearPrincipal=true;
        npc.greetingStart=time;
      }else if(distanceToPrincipal>7.5){
        npc.wasNearPrincipal=false;
      }
      if(npc.greetingStart!==null){
        const progress=(time-npc.greetingStart)/1.8;
        if(progress>=1){npc.greetingStart=null;npc.bodyPivot.rotation.x=0;}
        else{
          npc.bodyPivot.rotation.x=Math.sin(Math.PI*Math.max(0,progress))*(Math.PI/4);
          npc.legs[0].rotation.x=0; npc.legs[1].rotation.x=0;
          npc.arms[0].rotation.x=0; npc.arms[1].rotation.x=0;
          npc.root.rotation.y=Math.atan2(principal.root.position.x-npc.root.position.x,principal.root.position.z-npc.root.position.z);
          if(distanceToPrincipal<greetingStudentDistance){greetingStudent=npc;greetingStudentDistance=distanceToPrincipal;}
        }
      }
    }
    const distance = Math.sqrt(distanceSquared);
    if (mobile) npc.root.visible = distance < 23;
    const speechRange=npc.instructor?4.4:npc.football?23:9;
    if (distance<speechRange && distance<nearestDistance) { nearest=npc; nearestDistance=distance; }

    const projected=projectedLabel.copy(npc.root.position).setY(npc.root.position.y + 2.22).project(camera);
    if(!npc.instructor)projectNpcTag(npc.nameTag, projected, distanceCheck, distanceSquared);
  }

  let playerGreetingActive=false;
  if(principal&&started&&avatar){
    const distanceToPrincipal=Math.hypot(walker.x-principal.root.position.x,walker.z-principal.root.position.z);
    if(distanceToPrincipal<5.5&&!playerWasNearPrincipal){
      playerWasNearPrincipal=true;
      playerGreetingStart=time;
    }else if(distanceToPrincipal>7.5){
      playerWasNearPrincipal=false;
    }
    if(playerGreetingStart!==null){
      const progress=(time-playerGreetingStart)/1.8;
      if(progress>=1){playerGreetingStart=null;avatar.userData.bodyPivot.rotation.x=0;}
      else{
        playerGreetingActive=true;
        avatar.userData.bodyPivot.rotation.x=Math.sin(Math.PI*Math.max(0,progress))*(Math.PI/4);
        avatar.rotation.y=Math.atan2(principal.root.position.x-walker.x,principal.root.position.z-walker.z);
      }
    }
  }

  const bubble=$('#npcSpeech');
  const dialogSpeaker = activities.dialogSpeaker;
  const roadWarning = started && !dialogSpeaker && !activities.blocksMovement ? traffic.speech(camera) : null;
  if (roadWarning && Math.abs(roadWarning.z) < 1) {
    bubble.setAttribute('data-traffic', '');
    bubble.hidden = false;
    const warning = traffic.message;
    if (bubble.textContent !== warning) bubble.textContent = warning;
    bubble.style.left = THREE.MathUtils.clamp((roadWarning.x * .5 + .5) * innerWidth,
      Math.min(145, innerWidth * .5), Math.max(innerWidth - 145, innerWidth * .5)) + 'px';
    bubble.style.top = THREE.MathUtils.clamp((.5 - roadWarning.y * .5) * innerHeight - 11, 96, innerHeight - 18) + 'px';
    updateTalkingFace(null, time);
    return;
  }
  if (bubble.hasAttribute('data-traffic')) bubble.removeAttribute('data-traffic');
  if (activities.horseDialogue.talking) {
    bubble.hidden = true;
    updateTalkingFace(null, time);
    return;
  }
  if (!started || !nearest) {
    bubble.hidden = true;
    updateTalkingFace(dialogSpeaker, time);
    return;
  }
  let speechPosition=nearest.root.position.clone().add(new THREE.Vector3(0,2.15,0));
  let speechText=nearest.dialogue;
  let speechOwner=nearest.root;
  if(playerGreetingActive&&avatar){
    speechOwner=avatar;
    speechPosition=avatar.position.clone().add(new THREE.Vector3(0,2.15,0));
    speechText='Em chào thầy ạ!';
  }else if(greetingStudent){
    speechOwner=greetingStudent.root;
    speechPosition=greetingStudent.root.position.clone().add(new THREE.Vector3(0,2.15,0));
    speechText='Em chào thầy ạ!';
  }
  const anchor = speechPosition.project(camera);
  const inView = Math.abs(anchor.x) < 1 && anchor.y > -1 && anchor.y < .95 && Math.abs(anchor.z) < 1;
  const showBubble = inView && !dialogSpeaker && !mobile && !activities.chilling;
  bubble.hidden = !showBubble;
  updateTalkingFace(dialogSpeaker || (showBubble ? speechOwner : null), time);
  if (showBubble) {
    if (bubble.textContent !== speechText) bubble.textContent = speechText;
    bubble.style.left = ((anchor.x * .5 + .5) * innerWidth) + 'px';
    bubble.style.top = ((.5 - anchor.y * .5) * innerHeight - 11) + 'px';
  }
}

function showToast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function setRoomStatus(message) {
  const status=$('#roomStatus');
  if(status) status.textContent=message;
}

function updateRoomCount() {
  const count=$('#onlineCount');
  if(count) count.textContent=String((roomJoined?1:0)+remotePlayers.size);
}

function roomPost(path,payload,signal) {
  return fetch(`${ROOM_API_ORIGIN}${path}`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal
  }).then(async response=>{
    const result=await response.json().catch(()=>({}));
    if(!response.ok) throw Object.assign(new Error(result.error||`Lỗi máy chủ (${response.status})`), { status: response.status });
    return result;
  });
}

function appendRoomMessage(message, scrollToLatest = true) {
  const list=$('#chatMessages');
  if(!list) return;
  const item=document.createElement('article');
  const system=message.type==='system';
  item.className=`chat-message${system?' is-system':''}${message.id&&message.id===roomId?' is-own':''}`;
  if(system){
    item.textContent=message.text||'';
  }else{
    const meta=document.createElement('div');
    meta.className='chat-meta';
    const name=document.createElement('strong');
    name.textContent=message.name||'Học sinh';
    const className=document.createElement('span');
    className.textContent=message.className||'';
    const time=document.createElement('time');
    time.textContent=message.time||'';
    meta.append(name,className,time);
    const text=document.createElement('p');
    text.className='chat-text';
    text.textContent=message.text||'';
    item.append(meta,text);
  }
  list.append(item);
  while(list.children.length>70) list.firstElementChild.remove();
  if(scrollToLatest) list.scrollTop=list.scrollHeight;
}

function appendRoomMessages(messages) {
  if(!Array.isArray(messages)||!messages.length) return;
  for(const message of messages) appendRoomMessage(message,false);
  const list=$('#chatMessages');
  if(list) list.scrollTop=list.scrollHeight;
}

function updateChatUnread() {
  const label=unreadChatCount>9?'9+':String(unreadChatCount);
  for(const badge of [$('#chatUnread'),$('#mobileMenuChatUnread'),$('#mobileChatUnread')]) {
    if(!badge) continue;
    badge.hidden=unreadChatCount===0;
    badge.textContent=label;
  }
}

function clearChatUnread() {
  if(!unreadChatCount) return;
  unreadChatCount=0;
  updateChatUnread();
}

function createPlayerChatBubble(own=false) {
  const bubble=document.createElement('div');
  bubble.className=`player-chat-bubble${own?' is-own':''}`;
  bubble.hidden=true;
  $('#npcLabels').append(bubble);
  return bubble;
}

function showLocalChatBubble(text) {
  if(!avatar||!text) return;
  localChatBubble ??= createPlayerChatBubble(true);
  localChatBubble.textContent=text;
  localChatBubble.hidden=false;
  localChatBubble.style.opacity='1';
  localChatUntil=performance.now()+5000;
}

function showRemoteChatBubble(remote,text) {
  if(!remote||!text) return;
  remote.chatBubble ??= createPlayerChatBubble();
  remote.chatBubble.textContent=text;
  remote.chatBubble.hidden=false;
  remote.chatBubble.style.opacity='1';
  remote.chatUntil=performance.now()+5000;
}

function updatePlayerChatBubble(bubble,root,until,now) {
  if(!bubble) return;
  if(!started||!root||!root.visible||now>=until) {
    bubble.hidden=true;
    return;
  }
  const anchor=projectedChatBubble.copy(root.position).setY(root.position.y+2.68).project(camera);
  const onScreen=anchor.z>-1&&anchor.z<1&&anchor.x>-1.15&&anchor.x<1.15&&anchor.y>-1.1&&anchor.y<1.1;
  bubble.hidden=!onScreen;
  if(!onScreen) return;
  bubble.style.opacity=String(Math.min(1,Math.max(0,(until-now)/220)));
  bubble.style.left=`${(anchor.x*.5+.5)*innerWidth}px`;
  bubble.style.top=`${(-anchor.y*.5+.5)*innerHeight}px`;
}

function receiveRoomChat(message) {
  appendRoomMessage(message);
  if(!message?.id||message.type==='system') return;
  if(message.id===roomId) {
    showLocalChatBubble(message.text||'');
    return;
  }
  showRemoteChatBubble(remotePlayers.get(message.id),message.text||'');
  if($('#chatPanel').hidden) {
    unreadChatCount++;
    updateChatUnread();
  }
  sound.effect('chat');
}

function setRemoteProp(root, kind) {
  if (root.userData.campusProp?.name === kind) return;
  root.userData.campusProp?.removeFromParent();
  root.userData.campusProp = null;
  if (!['tea', 'soda', 'snack', 'bouquet'].includes(kind)) return;
  const prop = kind === 'bouquet' ? createFlowerBouquet() : createCampusProp(kind);
  root.userData.arms[1].add(prop);
  root.userData.campusProp = prop;
}

function setRemotePosition(remote, position) {
  remote.ride = position.ride || null;
  const seat = activities.parkingAnchor(position.parkingSeat);
  remote.parkingSeat = seat;
  if (seat) {
    remote.target.copy(seat.root);
    remote.targetYaw = seat.yaw;
    remote.parkingSlot = seat.slot;
    remote.jumpStartedAt = 0;
  } else {
    const nextX = Number(position.x) || 0, nextZ = Number(position.z) || 0;
    const now = performance.now();
    const seconds = (now - (remote.gaitPacketAt ?? now)) / 1000;
    const distance = Math.hypot(nextX - remote.target.x,nextZ - remote.target.z);
    remote.gaitSpeed = seconds >= .05 && seconds < .65 && distance < 5 ? distance / seconds : 0;
    remote.gaitPacketAt = now;
    remote.target.set(nextX, Number(position.y) || 0, nextZ);
    remote.targetYaw = Number(position.yaw) || 0;
  }
  remote.deskPose = seat ? 0 : Number(position.deskPose) || 0;
  setRemoteProp(remote.root, position.prop);
}

function addRemotePlayer(data) {
  if(!data?.id||data.id===roomId) return null;
  presence.setPlayer(data.id, data.profile, data.presence);
  const existing=remotePlayers.get(data.id);
  const incomingPosition=data.position||{};
  if(existing){
    existing.profile=data.profile||existing.profile;
    setRemotePosition(existing, incomingPosition);
    existing.lastSeen=performance.now();
    existing.nameTag.textContent=avatarTag(existing.profile);
    return existing;
  }
  const remoteProfile=data.profile||{};
  const target=new THREE.Vector3();
  const root=makeAvatar(remoteProfile.gender==='girl'?'girl':'boy',remoteProfile.outfit||{});
  root.userData.gait.phase = Math.random();
  scene.add(root);
  const nameTag=document.createElement('div');
  nameTag.className='npc-name-tag remote-player-tag';
  nameTag.textContent=avatarTag(remoteProfile);
  $('#npcLabels').append(nameTag);
  const remote={id:data.id,profile:remoteProfile,root,nameTag,target,lastSeen:performance.now(),jumpStartedAt:0,chatBubble:null,chatUntil:0};
  setRemotePosition(remote, incomingPosition);
  root.position.copy(target);
  root.rotation.y=remote.targetYaw+Math.PI;
  remote.renderY=remote.jumpBaseY=target.y;
  remote.renderDeskPose=remote.deskPose;
  remote.renderParkingPose=Number(Boolean(remote.parkingSeat));
  if (remote.parkingSeat) setParkingPose(root, 1, remote.parkingSlot);
  remotePlayers.set(data.id,remote);
  updateRoomCount();
  return remote;
}

function removeRemotePlayer(id) {
  presence.remove(id);
  const remote=remotePlayers.get(id);
  if(!remote) return;
  scene.remove(remote.root);
  remote.nameTag.remove();
  remote.chatBubble?.remove();
  remotePlayers.delete(id);
  updateRoomCount();
}

function handleRoomEvent(type,data) {
  if(type==='rides'){
    rides.sync(data);
  }else if(type==='player-presence'){
    presence.setStatus(data.id, data.status);
  }else if(type==='classroom-board-state'){
    activities.classrooms.syncBoard(data);
  }else if(type==='player-joined'){
    if(addRemotePlayer(data)){
      appendRoomMessage({type:'system',text:`${data.profile?.name||'Một học sinh'} đã vào sân trường.`});
      setRoomStatus(`Đang tham quan · ${remotePlayers.size+1} người`);
    }
  }else if(type==='player-move'){
    const remote=remotePlayers.get(data.id);
    if(remote){
      setRemotePosition(remote, data.position);
      remote.lastSeen=performance.now();
    }
  }else if(type==='player-action'){
    const remote=remotePlayers.get(data.id);
    if(remote&&data.action==='jump'){
      const position=data.position||{};
      remote.target.set(Number(position.x)||0,Number(position.y)||0,Number(position.z)||0);
      remote.targetYaw=Number(position.yaw)||0;
      remote.jumpBaseY=remote.target.y;
      const elapsedMs=Number.isFinite(data.serverTime)
        ? Math.max(0,Date.now()+roomServerClockOffsetMs-data.serverTime)
        : 0;
      remote.jumpStartedAt=performance.now()-elapsedMs;
      remote.lastSeen=performance.now();
    }
  }else if(type==='player-left'){
    const remote=remotePlayers.get(data.id);
    if(remote) appendRoomMessage({type:'system',text:`${remote.profile.name||'Một học sinh'} đã rời sân trường.`});
    removeRemotePlayer(data.id);
    setRoomStatus(roomJoined?`Đang tham quan · ${remotePlayers.size+1} người`:'Đang nối máy chủ…');
  }else if(type==='chat'){
    receiveRoomChat(data);
  }else if(type==='chat-batch'){
    for(const message of Array.isArray(data)?data:[]) receiveRoomChat(message);
  }
}

async function pollRoomEvents(generation) {
  while(generation===roomConnectionGeneration&&roomJoined&&roomId){
    const controller=new AbortController();
    roomPollController=controller;
    try{
      const result=await roomPost('/api/poll',{id:roomId},controller.signal);
      if(generation!==roomConnectionGeneration) return;
      for(const item of result.events||[]) handleRoomEvent(item.event,item.data);
    }catch(error){
      if(controller.signal.aborted||generation!==roomConnectionGeneration) return;
      if(error.status===404){ void connectRoom(); return; }
      setRoomStatus('Mạng chập chờn · đang kết nối lại…');
      await new Promise(resolve=>setTimeout(resolve,400));
    }finally{
      if(roomPollController===controller) roomPollController=null;
    }
  }
}

async function connectRoom() {
  rides.reset();
  activities.resetParkingConnection();
  roomConnectionGeneration++;
  const generation=roomConnectionGeneration;
  roomPollController?.abort();
  roomPollController=null;
  roomJoined=false;
  roomId='';
  sentPresenceStatus=undefined;
  presence.reset();
  setRoomStatus('Đang nối máy chủ…');
  try{
    const response=await fetch(`${ROOM_API_ORIGIN}/api/connect?room=nguyen-khuyen`,{cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error||`Lỗi máy chủ (${response.status})`);
    if(generation!==roomConnectionGeneration){roomPost('/api/leave',{id:data.id}).catch(()=>{});return;}
    roomId=data.id;
    activities.classrooms.restoreBoards(data.classroomBoards || []);
    if(Number.isFinite(data.serverTime)) roomServerClockOffsetMs=data.serverTime-Date.now();
    for(const remote of remotePlayers.values()){
      scene.remove(remote.root);
      remote.nameTag.remove();
      remote.chatBubble?.remove();
    }
    remotePlayers.clear();
    for(const player of data.players||[]) addRemotePlayer(player);
    appendRoomMessages(data.messages||[]);
    const joiningId = roomId;
    const status = localPresenceStatus();
    await roomPost('/api/join',{
      id:roomId,
      status,
      profile:{name:profile.name,className:profile.className,year:profile.year,role:profile.role,gender:profile.gender,outfit:profile.outfit},
      position:{x:walker.x,y:walker.y,z:walker.z,yaw:walker.yaw,prop:avatar?.userData.flowerBouquet?.name || avatar?.userData.campusProp?.name || ''}
    });
    if(generation!==roomConnectionGeneration){roomPost('/api/leave',{id:joiningId}).catch(()=>{});return;}
    roomJoined=true;
    rides.sync(data.rides);
    sentPresenceStatus=status;
    presence.ready(roomId, profile, status);
    roomSendClock=0;
    lastRoomPosition={x:walker.x,y:walker.y,z:walker.z,yaw:walker.yaw};
    updateRoomCount();
    setRoomStatus(`Đang tham quan · ${remotePlayers.size+1} người`);
    appendRoomMessage({type:'system',text:'Bạn đã vào phòng tham quan trường Nguyễn Khuyến.'});
    pollRoomEvents(generation);
  }catch(error){
    if(generation!==roomConnectionGeneration) return;
    presence.reset('offline');
    setRoomStatus('Chưa nối được máy chủ · chạy node server.js');
    console.warn('Không vào được phòng nhiều người:',error);
  }
}

function updateRoomNetwork(dt) {
  if(!started||!roomJoined||!roomId||rides.passenger||rides.pending) return;
  roomSendClock+=dt;
  const current={x:walker.x,y:walker.y,z:walker.z,yaw:walker.yaw,deskPose:activities.classrooms.pose,prop:avatar?.userData.flowerBouquet?.name || avatar?.userData.campusProp?.name || ''};
  const changed=!lastRoomPosition
    ||Math.hypot(current.x-lastRoomPosition.x,current.y-lastRoomPosition.y,current.z-lastRoomPosition.z)>0.06
    ||Math.abs(current.yaw-lastRoomPosition.yaw)>0.035
    ||current.deskPose!==(lastRoomPosition.deskPose??0)
    ||current.prop!==lastRoomPosition.prop;
  if(changed&&roomSendClock>0.12){
    roomSendClock=0;
    lastRoomPosition=current;
    roomPost('/api/move',{id:roomId,position:current}).catch(()=>{});
  }
}

function localPresenceStatus() {
  if (document.hidden) return 'away';
  return performance.now() - lastPresenceInput >= PRESENCE_IDLE_MS ? 'idle' : 'active';
}

function syncRoomPresence(force = false) {
  if (!started || !roomJoined || !roomId) return;
  const status = localPresenceStatus();
  if (!force && sentPresenceStatus === status) return;
  const id = roomId;
  sentPresenceStatus = status;
  presence.setStatus(id, status);
  roomPost('/api/heartbeat', { id, status }).catch(() => {
    if (roomId === id && sentPresenceStatus === status) sentPresenceStatus = undefined;
  });
}

function notePresenceInput() {
  if (!started) return;
  lastPresenceInput = performance.now();
  if (sentPresenceStatus !== 'active' && !document.hidden) syncRoomPresence();
}

for (const event of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'input']) {
  document.addEventListener(event, notePresenceInput, { capture: true, passive: true });
}
setInterval(() => syncRoomPresence(), 1000);
setInterval(() => syncRoomPresence(true), PRESENCE_HEARTBEAT_MS);
document.addEventListener('visibilitychange', () => syncRoomPresence(true));
window.addEventListener('pagehide', () => disconnectRoom(true));
window.addEventListener('pageshow', event => { if (event.persisted && started && !roomJoined) void connectRoom(); });

function updateRemotePlayers(dt) {
  const alpha=1-Math.exp(-dt*16);
  const bubbleNow=performance.now();
  for(const remote of remotePlayers.values()){
    if (rides.isPassenger(remote.id)) continue;
    if (remote.ridePosition) remote.root.position.copy(remote.ridePosition);
    remote.root.position.x=THREE.MathUtils.lerp(remote.root.position.x, remote.target.x, alpha);
    remote.root.position.z=THREE.MathUtils.lerp(remote.root.position.z, remote.target.z, alpha);
    remote.renderY+=(remote.target.y-remote.renderY)*alpha;
    let jumpOffset=0;
    if(remote.jumpStartedAt){
      const elapsed=(performance.now()-remote.jumpStartedAt)/1000;
      if(elapsed<0.72){
        const predictedHeight=Math.max(0,6.1*elapsed-8.75*elapsed*elapsed);
        const receivedHeight=Math.max(0,remote.target.y-remote.jumpBaseY);
        jumpOffset=Math.max(0,predictedHeight-receivedHeight);
      }else remote.jumpStartedAt=0;
    }
    remote.root.position.y=remote.renderY+jumpOffset;
    const targetAngle=remote.targetYaw+Math.PI;
    const angleDelta=Math.atan2(Math.sin(targetAngle-remote.root.rotation.y),Math.cos(targetAngle-remote.root.rotation.y));
    remote.root.rotation.y+=angleDelta*alpha;
    const remaining = Math.hypot(remote.root.position.x-remote.target.x,remote.root.position.z-remote.target.z);
    remote.renderDeskPose+=(remote.deskPose-remote.renderDeskPose)*alpha;
    remote.renderParkingPose+=(Number(Boolean(remote.parkingSeat))-remote.renderParkingPose)*alpha;
    if (remote.renderParkingPose >= .02) {
      settlePlayerGait(remote.root);
      setParkingPose(remote.root, remote.renderParkingPose, remote.parkingSlot);
    } else if (remote.renderDeskPose >= .02) {
      settlePlayerGait(remote.root);
      setDeskPose(remote.root, remote.renderDeskPose);
    } else {
      const currentPacket = bubbleNow - (remote.gaitPacketAt ?? 0) < 370;
      const speed = currentPacket ? Math.min(remote.gaitSpeed || 0,remaining * 22) : 0;
      const offset = animatePlayerGait(remote.root,dt,speed,remote.gaitSpeed > 6.4,!remote.jumpStartedAt);
      remote.root.position.y += offset;
    }
    if (remote.ride) {
      remote.ridePosition ??= new THREE.Vector3();
      remote.ridePosition.copy(remote.root.position);
      remote.root.position.y = remote.renderY;
      rides.pose(remote.ride, remote.root, Math.min(remaining * 14, remote.gaitSpeed || 0), dt, remote.id);
    } else remote.ridePosition = null;
  }
  if (rides.passenger) rides.posePassenger(roomId, avatar, dt, true);
  for (const remote of remotePlayers.values()) {
    const seat = rides.posePassenger(remote.id, remote.root, dt);
    if (!seat) continue;
    remote.ridePosition = null;
    remote.target.copy(seat);
    remote.renderY = seat.y;
    remote.targetYaw = seat.yaw;
  }
}

function updatePlayerLabels() {
  const bubbleNow=performance.now();
  for (const remote of remotePlayers.values()) {
    const anchor=projectedLabel.copy(remote.root.position).setY(remote.root.position.y + 2.12).project(camera);
    const onScreen=anchor.z>-1&&anchor.z<1&&anchor.x>-1.15&&anchor.x<1.15&&anchor.y>-1.1&&anchor.y<1.1;
    const tagOpacity = 1 - cameraController.overviewWeight * THREE.MathUtils.smoothstep(remote.root.position.distanceToSquared(camera.position), 45 ** 2, 72 ** 2);
    remote.nameTag.hidden=!started||!onScreen||tagOpacity < .025;
    if(onScreen){
      remote.nameTag.style.left=`${(anchor.x*0.5+0.5)*innerWidth}px`;
      remote.nameTag.style.top=`${(-anchor.y*0.5+0.5)*innerHeight}px`;
      remote.nameTag.style.opacity=tagOpacity;
    }
    updatePlayerChatBubble(remote.chatBubble,remote.root,remote.chatUntil,bubbleNow);
  }
  if (localChatBubble && cameraController.firstPersonHidden) localChatBubble.hidden = true;
  else updatePlayerChatBubble(localChatBubble,avatar,localChatUntil,bubbleNow);
}

function disconnectRoom(beacon = false) {
  rides.reset();
  const leavingId=roomId;
  activities.resetParkingConnection();
  roomConnectionGeneration++;
  roomPollController?.abort();
  roomPollController=null;
  roomId='';
  roomJoined=false;
  sentPresenceStatus=undefined;
  presence.close();
  presence.reset('offline');
  lastRoomPosition=null;
  for(const id of [...remotePlayers.keys()]) removeRemotePlayer(id);
  updateRoomCount();
  setRoomStatus('Đã rời phòng');
  if (leavingId) {
    if (!beacon) roomPost('/api/leave', { id: leavingId }).catch(() => {});
    else {
      const body = new Blob([JSON.stringify({ id: leavingId })], { type: 'application/json' });
      if (!navigator.sendBeacon?.('/api/leave', body)) fetch('/api/leave', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  }
}

function openChatPanel() {
  const panel=$('#chatPanel');
  panel.hidden=false;
  cameraController.cancelLook();
  $('#chatToggle').setAttribute('aria-expanded','true');
  $('#mobileChatQuick').setAttribute('aria-expanded','true');
  clearChatUnread();
  $('#chatInput').focus();
}

function closeChatPanel() {
  $('#chatPanel').hidden=true;
  $('#chatToggle').setAttribute('aria-expanded','false');
  $('#mobileChatQuick').setAttribute('aria-expanded','false');
}

function toggleChatPanel() {
  if($('#chatPanel').hidden) openChatPanel();
  else closeChatPanel();
}

$('#chatToggle').addEventListener('click',toggleChatPanel);
$('#mobileChatQuick').addEventListener('click',openChatPanel);
$('#chatClose').addEventListener('click',()=>{
  closeChatPanel();
});
$('#chatForm').addEventListener('submit',event=>{
  event.preventDefault();
  const input=$('#chatInput');
  const text=input.value.trim();
  if(!text) return;
  if(!roomJoined||!roomId){
    appendRoomMessage({type:'system',text:'Chưa kết nối phòng. Hãy chạy node server.js trong thư mục dự án.'});
    return;
  }
  input.value='';
  roomPost('/api/chat',{id:roomId,text}).catch(()=>appendRoomMessage({type:'system',text:'Gửi tin nhắn chưa thành công, thử lại nhé.'}));
});

function readUniformChoice() {
  return {
    shirt: $('#shirt').value,
    tucked: $('#tucked').value,
    pants: $('#pants').value,
    bag: $('#bag').value,
    footwear: $('#footwear').value
  };
}

function uniformViolations(outfit) {
  const violations = [];
  if (outfit.shirt !== 'white') violations.push('áo sơ mi phải màu trắng');
  if (outfit.tucked !== 'yes') violations.push('áo phải được sơ vin');
  if (outfit.pants !== 'black' && !($('#gender').value === 'girl' && ['skirt', 'aodai'].includes(outfit.pants))) violations.push('chọn quần đen hoặc đồng phục nữ được duyệt');
  if (outfit.bag !== 'crossbody') violations.push('phải đeo cặp chéo');
  if (outfit.footwear !== 'strap') violations.push('phải đi dép quai hậu');
  return violations;
}

let characterPreview;
let previewFromBack = false;

function renderCharacterPreview(gender, outfit) {
  const canvas = $('#characterPreview');
  if (canvas.hidden) return;
  if (!characterPreview) {
    let viewRenderer;
    try {
      viewRenderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      canvas.hidden = true;
      $('#rotateCharacter').hidden = true;
      $('#characterPreviewFallback').hidden = false;
      return;
    }
    viewRenderer.setSize(canvas.width, canvas.height, false);
    const modelScene = new THREE.Scene();
    modelScene.add(new THREE.HemisphereLight(0xfff6e8, 0xb7c4b5, 2.15));
    const keyLight = new THREE.DirectionalLight(0xfff7eb, 2);
    keyLight.position.set(2, 4, 4);
    modelScene.add(keyLight);
    const viewCamera = new THREE.OrthographicCamera(-.94, .94, 1.045, -1.045, .1, 12);
    viewCamera.position.set(0, 1.15, 5);
    viewCamera.lookAt(0, .98, 0);
    characterPreview = { viewRenderer, modelScene, viewCamera, model: null, key: '' };
  }
  const { viewRenderer, modelScene, viewCamera } = characterPreview;
  const key = JSON.stringify([gender, outfit]);
  if (key !== characterPreview.key) {
    const previous = characterPreview.model;
    if (previous) {
      previous.removeFromParent();
      previous.traverse(part => {
        if (!part.isMesh || part.name === 'characterFace') return;
        part.geometry.dispose();
        if (part.material !== packedCharacterMaterial) part.material.dispose();
      });
    }
    characterPreview.model = makeAvatar(gender, outfit);
    characterPreview.model.position.set(0, 0, 0);
    characterPreview.key = key;
    modelScene.add(characterPreview.model);
  }
  characterPreview.model.rotation.y = previewFromBack ? Math.PI + .18 : .18;
  viewRenderer.render(modelScene, viewCamera);
}

function updateUniformPreview() {
  const gender = $('#gender').value;
  const outfit = readUniformChoice();
  const violations = uniformViolations(outfit);
  $('#uniformPreview').classList.toggle('is-invalid', Boolean(violations.length));
  $('#uniformPreviewTitle').textContent = violations.length ? 'Chưa đúng đồng phục' : 'Đồng phục tiêu chuẩn';
  const bottoms = { aodai: 'Áo dài trắng', skirt: 'Sơ mi trắng · chân váy đen' };
  $('#uniformPreviewCaption').textContent = violations.length
    ? 'Cần sửa đồng phục trong phần tùy chỉnh.'
    : (bottoms[outfit.pants] ?? 'Sơ mi trắng · sơ vin · quần đen') + ' · cặp chéo · dép quai hậu';
  for (const option of document.querySelectorAll('#pants [data-girl]')) option.hidden = gender !== 'girl';
  renderCharacterPreview(gender, outfit);
}

$('#rotateCharacter').addEventListener('click', event => {
  previewFromBack = !previewFromBack;
  event.currentTarget.setAttribute('aria-pressed', String(previewFromBack));
  event.currentTarget.textContent = previewFromBack ? 'Xem mặt trước' : 'Xem mặt sau';
  renderCharacterPreview($('#gender').value, readUniformChoice());
});

function makeLocalAvatar(profile) {
  const root = makeAvatar(profile.gender, profile.outfit);
  // A camera fade must never change NPCs or other students sharing the vertex palette.
  const localPalette = packedCharacterMaterial.clone();
  root.traverse(mesh => {
    if (mesh.material === packedCharacterMaterial) mesh.material = localPalette;
  });
  return root;
}

function setProfile(p) {
  profile = p;
  localStorage.setItem('nguyen-khuyen-student', JSON.stringify(p));
  $('#studentName').textContent = p.name;
  $('#studentClass').textContent = `${p.role === 'alumni' ? 'Cựu học sinh' : 'Học sinh'} · Lớp ${p.className} · Niên khóa ${p.year}–${+p.year+3}`;
  if (avatar) {
    scene.remove(avatar);
    avatar = makeLocalAvatar(p);
    scene.add(avatar);
  }
}

function loadSavedProfile() {
  try {
    const p = JSON.parse(localStorage.getItem('nguyen-khuyen-student'));
    if (!p) return;
    $('#name').value = p.name || '';
    $('#className').value = p.className || '';
    $('#year').value = p.year || '';
    $('#gender').value = p.gender || 'boy';
    $('#visitorRole').value = p.role === 'alumni' ? 'alumni' : 'student';
    const outfit = p.outfit || {};
    $('#shirt').value = outfit.shirt || 'white';
    $('#tucked').value = outfit.tucked || 'yes';
    $('#pants').value = outfit.pants || 'black';
    $('#bag').value = outfit.bag || 'crossbody';
    $('#footwear').value = outfit.footwear || 'strap';
  } catch { /* ignore invalid local profile */ }
}

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
dracoLoader.setWorkerLimit(mobile ? 1 : 2);
const campusLoader = new GLTFLoader().setDRACOLoader(dracoLoader);
campusLoader.load(
  CAMPUS_MODEL_URL,
  gltf => {
    const campus = gltf.scene;
    campus.name = 'KhuonVien_THPT_Nguyen_Khuyen';
    // The export includes reusable Blender prototypes at the world origin.
    // Keep the placed instances and remove only the prototype objects.
    for (const child of [...campus.children]) {
      if (child.name.startsWith('SRC_')) child.removeFromParent();
    }
    campus.traverse(obj => {
      if (!obj.isMesh) return;
      obj.frustumCulled = true;
      obj.castShadow = false;
      obj.receiveShadow = !obj.material?.transparent;
      if (obj.name.startsWith('COLLISION_')) obj.userData.collision = true;
    });
    applyDetailedCampusCompatibility(campus);
    scene.add(campus);
    // One optional visual feature must never prevent the player, NPCs, quests
    // and HUD from starting when a Blender export changes a mesh name again.
    const featureErrors = window.__campusFeatureErrors = [];
    const startFeature = (name, work) => {
      try { return work(); }
      catch (error) { featureErrors.push({ name, error: String(error?.message ?? error) }); console.error(`[Campus] ${name}`, error); return null; }
    };
    const bakedStairs = campus.userData.classroomStairsBaked
      || [...campus.children].some(object => object.name.endsWith("_galleryAttachment"));
    if (!bakedStairs) startFeature('classroom stairs', () => relocateClassroomStairs(campus));
    if (!campus.userData.galleryLinksBaked) startFeature('gallery links', () => connectClassroomGalleries(campus));
    if (!campus.userData.schoolClassSignsBaked) startFeature('classroom signs', () => updateSchoolClassSigns(campus));
    startFeature('classroom anchors', () => activities.classrooms.prepare(campus));
    startFeature('bikes and gate', () => rides.prepare(campus));
    startFeature('colliders', () => buildCampusColliders(campus));
    startFeature('room directory', () => campusMap.prepareRooms(campus));
    startFeature('night lighting', () => createCampusLampLights(campus));
    startFeature('tree shadows', () => collectTreeShadowAnchors(campus));
    morningBeams = startFeature('morning beams', () => createMorningSunbeams(scenesOfDay[0].direction, mobile));
    morningStructureShadows = startFeature('morning shadows', () => createMorningStructureShadows(campus));
    if (morningBeams) scene.add(morningBeams);
    if (morningStructureShadows) scene.add(morningStructureShadows);
    startFeature('day lighting', applyDayLighting);
    const parking = startFeature('activities and quests', () => activities.init(campus));
    startFeature('motorbikes', () => rides.init(parking));
    startFeature('20/11 banner', () => addTeachersDayBanner(campus, scene, mobile));
    startFeature('traffic', () => traffic.init(campus));
    startFeature('Bùi Quốc Hiệp 06', () => createGateHorse(campus));
    startFeature('daylight caster tags', () => markClearDayCasters(campus));
    startFeature('campus props', () => instanceCampusProps(campus));
    // Capture the named fountain anchors before static batching detaches their meshes.
    startFeature('fountain', () => createFountainEffect(campus));
    fallingLeaves = startFeature('falling leaves', () => createFallingLeaves(campus));
    startFeature('static batching', () => batchCampusMeshes(campus));
    startFeature('visibility optimisation', () => optimiseCampusVisibility(campus));
    startFeature('daylight casters', () => collectClearDayCasters(campus));
    dracoLoader.dispose();
    startFeature('NPCs', createCampusNpcs);
    sports=startFeature('school sports',()=>schoolSports({scene,pack:packSolidParts,obstacle:addObstacleToGrid,
      npc:makeNpc,register:(tables,rope)=>activities.registerSports(tables,rope,festival.enter)}));
    startFeature('festival', () => activities.registerFestival(festival.init(), festival.open));
    const startSurface = findWalkSurface(walker.x, walker.z, walker.y);
    if (startSurface !== null) walker.y = startSurface;
    campusLoaded = true;
    $('#loading').hidden = true;
    $('#startBtn').disabled = uniformViolations(readUniformChoice()).length > 0;
  },
  event => {
    // FileLoader reports decoded bytes, while Content-Length may be compressed.
    $('#loadPct').textContent = ` ${(event.loaded / 1e6).toFixed(1)} MB`;
  },
  error => {
    console.error(error);
    $('#loading').textContent = 'Không tải được GLB. Hãy giữ thư mục assets cạnh index.html.';
    $('#formError').textContent = `Kiểm tra file ${CAMPUS_MODEL_URL.slice(2)}.`;
    $('#formError').hidden = false;
  }
);

loadSavedProfile();
updateUniformPreview();
$('#startBtn').disabled = true;

if (previewView === 'nhiemvu') {
  $('#secretMode').value = 'yes';
  $('#secretHint').hidden = false;
}
$('#secretMode').addEventListener('change', () => {
  $('#secretHint').hidden = $('#secretMode').value !== 'yes';
});
$('#profileForm').addEventListener('pointerdown', () => sound.unlock(), { once: true });
$('#profileForm').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('#name').value.trim().replace(/\s+/g,' ').toLocaleLowerCase('vi').replace(/(^|[ -])(\p{L})/gu, (_, gap, letter) => gap + letter.toLocaleUpperCase('vi'));
  const className = $('#className').value.trim().toUpperCase();
  const year = $('#year').value.trim();
  const error = $('#formError');
  error.hidden = true;
  if (name.length < 2) {
    error.textContent = 'Nhập họ và tên của bạn.';
    error.hidden = false;
    return;
  }
  const isAlumni = $('#visitorRole').value === 'alumni';
  if (isAlumni ? !/^\d{1,2}[A-D]\d{1,2}$/.test(className) : !isCurrentSchoolClass(className)) {
    error.textContent = isAlumni ? 'Nhập tên lớp theo dạng 12A1.'
      : 'Chọn lớp trong các dãy 10C1–10C10, 11B1–11B11 hoặc 12A1–12A9.';
    error.hidden = false;
    return;
  }
  if (!/^\d{4}$/.test(year) || +year < 1961 || +year > 2100) {
    error.textContent = 'Nhập năm bắt đầu niên khóa gồm 4 chữ số.';
    error.hidden = false;
    return;
  }
  const outfit = readUniformChoice();
  const violations = uniformViolations(outfit);
  if (violations.length) {
    error.textContent = `Vi phạm 1 trong 10 quy tắc ứng xử của học sinh Nguyễn Khuyến: ${violations.join(', ')}. Chỉnh về đúng đồng phục tiêu chuẩn để được vào trường.`;
    error.hidden = false;
    warnUniform();
    return;
  }
  if (!campusLoaded) {
    error.textContent = 'Mô hình trường đang tải, đợi một chút rồi thử lại.';
    error.hidden = false;
    return;
  }
  if(!roomSpawnOffsetApplied && !['nhiemvu','bongchuyen','quocphong','keoco','cauca','ql37','congphu','xemay','xedap'].includes(previewView)){
    const angle=Math.random()*Math.PI*2;
    const radius=0.35+Math.random()*0.9;
    const x = walker.x + Math.cos(angle) * radius;
    const z = walker.z + Math.sin(angle) * radius;
    const spawnSurface = findWalkSurface(x, z, walker.y);
    if (spawnSurface !== null && pointInBoundary(x, z) && !collidesAt(x, z, spawnSurface)) {
      Object.assign(walker, { x, y: spawnSurface, z });
    }
    roomSpawnOffsetApplied=true;
  }
  setProfile({ role:$('#visitorRole').value, name, className, year, gender:$('#gender').value, outfit, secret: $('#secretMode').value === 'yes' });
  playerWasNearPrincipal=false;
  playerGreetingStart=null;
  if (!avatar) {
    avatar = makeLocalAvatar(profile);
    scene.add(avatar);
  }
  started = true;
  lastPresenceInput = performance.now();
  activities.flowersProfileChanged(profile);
  activities.secretProfileChanged(profile);
  sound.start();
  $('#intro').hidden = true;
  $('#hud').hidden = false;
  $('#help').hidden = false;
  $('#mobileMoveZone').hidden = !mobile;
  $('#campusJump').hidden = !mobile;
  $('#mobileChatQuick').hidden = !mobile;
  $('#mobileMenu').hidden = !mobile;
  document.body.classList.add('campus-started');
  avatar.position.set(walker.x, walker.y, walker.z);
  cameraController.firstFrame();
  campusMap.start();
  if (initialRoom) {
    campusMap.goToRoom(initialRoom);
    initialRoom = null;
  }
  $('#chatToggle').hidden=false;
  showToast(`Chào mừng ${name} đến với trường Nguyễn Khuyến!`);
  connectRoom();
  renderer.domElement.focus();
});

for (const id of ['shirt','tucked','pants','bag','footwear','gender']) {
  $(`#${id}`).addEventListener('change', () => {
    if (id === 'gender' && $('#gender').value === 'boy' && ['skirt', 'aodai'].includes($('#pants').value)) $('#pants').value = 'black';
    updateUniformPreview();
    const violations = uniformViolations(readUniformChoice());
    const error = $('#formError');
    error.hidden = !violations.length;
    error.textContent = violations.length ? 'Chỉnh đồng phục trước khi vào trường: ' + violations.join(', ') + '.' : '';
    $('#startBtn').disabled = !campusLoaded || violations.length > 0;
    if (violations.length) warnUniform();
  });
}

$('#mapBtn').addEventListener('click', () => campusMap.toggle());
$('#editBtn').addEventListener('click', () => {
  roadImpact = null;
  if (festival.active) festival.leave();
  resetPlayerInput();
  started = false;
  campusMap.stop();
  activities.horseDialogue.reset();
  activities.leaveSeat();
  activities.classrooms.reset();
  playerWasNearPrincipal=false;
  playerGreetingStart=null;
  disconnectRoom();
  sound.stop();
  $('#intro').hidden = false;
  $('#help').hidden = true;
  $('#mobileMoveZone').hidden = true;
  $('#campusJump').hidden = true;
  $('#mobileChatQuick').hidden = true;
  $('#mobileMenu').hidden = true;
  localChatBubble?.remove();
  localChatBubble=null;
  localChatUntil=0;
  unreadChatCount=0;
  updateChatUnread();
  document.body.classList.remove('campus-started');
  moveStick.set(0, 0);
  $('#hud').hidden = true;
});

window.addEventListener('keydown', event => {
  if (festival.active) return;
  if (event.code === 'Escape') cameraController.cancelLook();
  if (presence.open) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]:not([contenteditable="false"])')) return;
  if (event.code === 'KeyH' && started && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault();
    festival.open();
    return;
  }
  if (event.code === 'KeyM' && started && !event.repeat) {
    event.preventDefault();
    campusMap.toggle();
    return;
  }
  if (campusMap.blocking) return;
  if (started && rides.handleKey(event)) { event.preventDefault(); return; }
  if (started && !rides.busy && activities.handleKey(event)) return;
  if (event.code === 'KeyV' && started && !event.repeat) {
    if (!hudChat.hidden || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    cameraController.cycleMode();
    return;
  }
  if (event.code === 'Space') {
    if (!started) return;
    event.preventDefault();
    if (!event.repeat) jumpPlayer();
    return;
  }
  if (['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight'].includes(event.code)) {
    keys.add(event.code);
    event.preventDefault();
  }
});
const jumpButton = $('#campusJump');
jumpButton.addEventListener('touchstart', event => {
  event.preventDefault();
  jumpPlayer();
}, { passive: false });
jumpButton.addEventListener('click', jumpPlayer);
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); moveStick.set(0, 0); });

function resetPlayerInput() {
  keys.clear();
  moveStick.set(0, 0);
  cameraController.cancelLook();
}

if (mobile && window.nipplejs) {
  const joystick = window.nipplejs.create({
    zone: $('#mobileMoveZone'), mode: 'dynamic', color: '#fff1cd', size: 88, threshold: 0.08
  });
  joystick.on('move', (_event, input) => {
    if (!activities.horseDialogue.modalOpen) moveStick.set(input.vector.x, input.vector.y);
  });
  joystick.on('end', () => moveStick.set(0, 0));
}
const menuToggle = $('#mobileMenuToggle');
const menuItems = $('#mobileMenuItems');
$('#musicMenu').addEventListener('click', () => activities.openAudio());
function closeMobileMenu() {
  menuItems.hidden = true;
  menuToggle.setAttribute('aria-expanded', 'false');
}
menuToggle.addEventListener('click', () => {
  const opening = menuItems.hidden;
  menuItems.hidden = !opening;
  menuToggle.setAttribute('aria-expanded', String(opening));
});
menuItems.addEventListener('click', event => {
  const button = event.target.closest('button[data-menu]');
  if (!button) return;
  closeMobileMenu();
  if (button === cameraButtons[1]) return;
  keys.clear();
  moveStick.set(0, 0);
  if (button.dataset.menu === 'travel') activities.openTravel();
  if (button.dataset.menu === 'progress') activities.openProgress();
  if (button.dataset.menu === 'chat') $('#chatToggle').click();
  if (button.dataset.menu === 'music') {
    activities.openAudio();
  }
});

// The planted foot travels back while the other foot lifts and swings forward.
const strideProfiles = {
  boy: { walk: .29, run: .49, walkRate: 1.44, runRate: 1.91, swing: .39, sway: .043, armRest: .115, lean: .225 },
  girl: { walk: .254, run: .435, walkRate: 1.58, runRate: 2.04, swing: .33, sway: .052, armRest: .145, lean: .187 }
};

function settlePlayerGait(root) {
  const { gait, ankles, elbows, arms, bodyPivot } = root.userData;
  gait.amount = 0;
  gait.run = 0;
  bodyPivot.rotation.y = bodyPivot.rotation.z = 0;
  bodyPivot.position.x = 0;
  for (let i = 0; i < 2; i++) {
    ankles[i].rotation.x = elbows[i].rotation.x = 0;
    arms[i].rotation.z = (i ? 1 : -1) * strideProfiles[gait.girl ? 'girl' : 'boy'].armRest;
  }
}

function animatePlayerGait(root, dt, speed, running, grounded) {
  const data = root.userData;
  const { gait, bodyPivot } = data;
  const profile = strideProfiles[gait.girl ? 'girl' : 'boy'];
  const blend = 1 - Math.exp(-dt * 13);
  const strength = grounded ? THREE.MathUtils.smoothstep(speed,.05,2.3) : 0;
  gait.amount += (strength - gait.amount) * blend;
  gait.run += ((running && speed > .15 ? 1 : 0) - gait.run) * blend;

  const amount = gait.amount, run = gait.run;
  const cadence = THREE.MathUtils.lerp(profile.walkRate,profile.runRate,run);
  if (grounded) gait.phase = (gait.phase + dt * cadence * Math.min(1,speed / 3.2)) % 1;
  const phaseAngle = gait.phase * Math.PI * 2;
  const rhythm = Math.sin(phaseAngle);
  const stance = THREE.MathUtils.lerp(.62,.46,run);
  const stride = THREE.MathUtils.lerp(profile.walk,profile.run,run) * amount;
  const lift = THREE.MathUtils.lerp(.100,.246,run) * amount;
  const contact = Math.abs(Math.cos(phaseAngle));
  const drop = THREE.MathUtils.lerp(.016 + .047 * contact,.035 + .136 * contact ** 2,run);
  const vertical = -drop * amount;
  const hipToAnkle = gait.hipHeight - .065 + vertical;
  const upper = .385, lower = gait.lowerLeg;
  const occupiedHand = data.campusProp || data.flowerBouquet;
  bodyPivot.rotation.x = grounded ? THREE.MathUtils.lerp(.048,profile.lean,run) * amount : .08;
  bodyPivot.rotation.y = grounded ? rhythm * (.065 + run * .055) * amount : 0;
  bodyPivot.rotation.z = grounded ? -rhythm * profile.sway * amount : 0;
  bodyPivot.position.x = grounded ? rhythm * profile.sway * .28 * amount : 0;
  for (let index = 0; index < 2; index++) {
    const cycle = (gait.phase + index * .5) % 1;
    const inStance = cycle < stance;
    const travel = inStance ? cycle / stance : (cycle - stance) / (1 - stance);
    const forward = inStance ? stride * (1 - 2 * travel) : stride * (-1 + 2 * travel * travel * (3 - 2 * travel));
    const toe = (inStance ? Math.max(0,(travel - .83) / .17) : 1 - travel) * .14 * amount;
    const footHeight = Math.sin(toe) * .166 + (inStance ? 0 : lift * Math.sin(Math.PI * travel));
    const down = hipToAnkle - footHeight;
    const reach = Math.min(upper + lower, Math.hypot(forward,down));
    const knee = Math.acos(THREE.MathUtils.clamp((reach * reach - upper * upper - lower * lower) / (2 * upper * lower),-1,1));
    const hip = -Math.atan2(forward,down) - Math.atan2(lower * Math.sin(knee),upper + lower * Math.cos(knee));
    const sign = index ? 1 : -1;
    data.legs[index].rotation.x = grounded ? hip : (index ? .22 : -.31);
    data.knees[index].rotation.x = grounded ? knee : (index ? .44 : .69);
    data.ankles[index].rotation.x = grounded ? -hip - knee + toe : -.17;
    const armswing = -sign * Math.cos(phaseAngle - .20) * (profile.swing + .18 * run) * amount;
    data.arms[index].rotation.x = grounded ? armswing - .16 * run * amount : -.27;
    data.arms[index].rotation.z = sign * (profile.armRest - .066 * run * amount);
    data.elbows[index].rotation.x = occupiedHand && index === 1 ? 0
      : grounded ? -.11 - (.14 + .69 * run) * amount : -.44;
  }
  return grounded ? vertical : 0;
}

function movePlayer(dt, time) {
  if (!started || !avatar) return;
  if (rides.pending || rides.passenger) return;
  if (festival.active || presence.open || campusMap.blocking || activities.blocksMovement) {
    roadImpact = null;
    if (!activities.guardBusy && avatar.userData.gait.amount > .001) {
      settlePlayerGait(avatar);
      avatar.userData.bodyPivot.rotation.x = 0;
    }
    return;
  }
  const previousFeetY = walker.y;
  if (!walker.onGround) {
    walker.y += walker.velocityY * dt;
    walker.velocityY -= 17.5 * dt;
  }
  let forwardInput = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  let sideInput = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  forwardInput += moveStick.y;
  sideInput += moveStick.x;
  const greeting = playerGreetingStart!==null && time-playerGreetingStart<1.8;
  const moving = !roadImpact && !greeting && Math.hypot(forwardInput,sideInput) > 0;
  const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  let groundDistance = 0;
  if (roadImpact) {
    // Spread the recoil over a short interval, respecting walls and kerbs.
    const before = roadImpact.elapsed;
    roadImpact.elapsed = Math.min(1, before + dt / .55);
    const step = (1 - before) ** 2 - (1 - roadImpact.elapsed) ** 2;
    moveWithCollision(roadImpact.x * step, roadImpact.z * step);
    if (roadImpact.elapsed >= 1) roadImpact = null;
  } else if (rides.key) {
    const fromX = walker.x, fromZ = walker.z;
    rides.drive(dt, forwardInput, sideInput, moveWithCollision);
    groundDistance = Math.hypot(walker.x - fromX, walker.z - fromZ);
  } else if (moving) {
    const mag = Math.max(1, Math.hypot(forwardInput,sideInput));
    forwardInput /= mag;
    sideInput /= mag;
    const speed = running ? 8.2 : walker.speed;
    const fx = -Math.sin(walker.yaw), fz = -Math.cos(walker.yaw);
    const rx = Math.cos(walker.yaw), rz = -Math.sin(walker.yaw);
    const dx = (fx*forwardInput + rx*sideInput)*speed*dt;
    const dz = (fz*forwardInput + rz*sideInput)*speed*dt;
    const wasOutsideGate = walker.z >= -3.2;
    const fromX = walker.x;
    const fromZ = walker.z;
    moveWithCollision(dx, dz);
    groundDistance = Math.hypot(walker.x - fromX, walker.z - fromZ);
    if (!introducedByGuard && wasOutsideGate && walker.z < -3.2 && walker.x > 3 && walker.x < 12 && walker.y < 2) {
      introducedByGuard = true;
      activities.talk('guard');
    }
  }

  const landingRise = Math.max(.06, previousFeetY - walker.y + .06);
  const walkSurface = activities.insideClassroom ? activities.floorY()
    : findWalkSurface(walker.x, walker.z, walker.y, walker.onGround ? .002 : landingRise);
  if (walkSurface !== null) {
    if (walker.onGround) {
      if (walker.y - walkSurface <= WALK_STEP_HEIGHT) walker.y = walkSurface;
      else walker.onGround = false;
    } else if (walker.velocityY <= 0 && walker.y <= walkSurface + 0.06) {
      walker.y = walkSurface;
      walker.velocityY = 0;
      walker.onGround = true;
    }
  } else if (walker.onGround) {
    walker.velocityY = 0;
    walker.onGround = false;
  }

  const step = Math.floor(avatar.userData.gait.phase * 2);
  const offset = animatePlayerGait(avatar,dt,groundDistance / Math.max(dt,.001),running,walker.onGround);
  const gait = avatar.userData.gait;
  if (!rides.key && walker.onGround && groundDistance > .006 && gait.amount > .4 && Math.floor(gait.phase * 2) !== step) sound.effect('step');
  avatar.position.set(walker.x,walker.y + offset,walker.z);
  avatar.rotation.y = walker.yaw + Math.PI;
  if (rides.key) {
    avatar.position.y = walker.y;
    rides.pose(rides.key, avatar, groundDistance / Math.max(dt,.001), dt, roomId);
  }

}

const clock = new THREE.Clock();
const reduceLeafMotion = matchMedia('(prefers-reduced-motion: reduce)');
let fallingLeaves;

function createFallingLeaves(campus) {
  const sources = [];
  const bounds = new THREE.Box3();
  const center = new THREE.Vector3();
  campus.traverse(object => {
    if (!/cutout[ _]+canopy/i.test(object.name) || /areca|palm|cau_/i.test(object.name)) return;
    bounds.setFromObject(object);
    if (bounds.isEmpty()) return;
    bounds.getCenter(center);
    if (sources.some(tree => Math.hypot(tree.x - center.x, tree.z - center.z) < 1.5)) return;
    sources.push({
      x: center.x, z: center.z, height: THREE.MathUtils.clamp(bounds.min.y + 1.5, 3.5, 8.8),
      radius: THREE.MathUtils.clamp((bounds.max.x - bounds.min.x) * .29, 1.2, 4.3)
    });
  });
  if (!sources.length) return null;

  // A shallow fold through the middle catches the eye when a leaf rolls.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, -.11, 0, -.062, -.041, 0, -.073, .028, 0, -.044, .081, 0,
    0, .13, 0, .048, .075, 0, .066, .018, 0, .052, -.052, 0, 0, .013, .025
  ], 3));
  const indices = [];
  for (let edge = 0; edge < 8; edge++) indices.push(8, (edge + 1) % 8, edge);
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const capacity = mobile ? 42 : 86;
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Falling leaves';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  const palette = [0xc79645, 0xb16b35, 0xb6a450, 0x83954e, 0xac5836];
  const particles = Array.from({ length: capacity }, (_, index) => {
    mesh.setColorAt(index, new THREE.Color(palette[index % palette.length]));
    return { y: 0 };
  });
  scene.add(mesh);
  return { sources, mesh, material, particles, nearest: [], nextSearch: 0, transform: new THREE.Object3D(), active: false };
}

function animateFallingLeaves(dt, time) {
  if (!fallingLeaves) return;
  const effect = fallingLeaves;
  const enabled = started && !reduceLeafMotion.matches && !activities.insideClassroom;
  if (!enabled) {
    effect.mesh.visible = false;
    if (effect.active) {
      effect.active = false;
      effect.nextSearch = 0;
      for (const particle of effect.particles) particle.y = 0;
    }
    return;
  }
  effect.active = true;
  if (time >= effect.nextSearch) {
    effect.nextSearch = time + .5;
    const distance = tree => (tree.x - camera.position.x) ** 2 + (tree.z - camera.position.z) ** 2;
    effect.nearest = effect.sources.filter(tree => distance(tree) < 43 ** 2)
      .sort((first, second) => distance(first) - distance(second)).slice(0, mobile ? 4 : 7);
  }
  effect.mesh.visible = effect.nearest.length > 0;
  if (!effect.mesh.visible) return;

  const wind = .38 + Math.min(environment.windSpeed, 32) * .038;
  const gust = wind * (.88 + .28 * Math.sin(time * .66));
  const leafCount = Math.min(effect.particles.length, effect.nearest.length * (mobile ? 11 : 16));
  effect.material.color.setHex(currentDay.night ? 0xa9a7a3 : 0xffffff);
  effect.mesh.count = leafCount;
  for (let index = 0; index < leafCount; index++) {
    const leaf = effect.particles[index];
    if (leaf.y <= .42 || Math.hypot(leaf.x - camera.position.x, leaf.z - camera.position.z) > 52) {
      const tree = effect.nearest[index % effect.nearest.length];
      const angle = Math.random() * Math.PI * 2;
      const spread = Math.sqrt(Math.random()) * tree.radius;
      Object.assign(leaf, {
        x: tree.x + Math.cos(angle) * spread,
        y: .6 + (tree.height - .6) * (.25 + Math.random() * .75),
        z: tree.z + Math.sin(angle) * spread,
        phase: Math.random() * Math.PI * 2,
        speed: .54 + Math.random() * .64,
        spin: (.7 + Math.random() * 1.6) * (index % 2 ? 1 : -1),
        size: .62 + Math.random() * .47,
        age: 0
      });
    }
    leaf.age += dt;
    const flutter = time * 2.35 + leaf.phase;
    leaf.x += dt * (gust + Math.sin(flutter) * .40);
    leaf.y -= dt * leaf.speed * (1 + .23 * Math.cos(flutter));
    leaf.z += dt * (.22 * wind + .34 * Math.cos(flutter * .83));
    const transform = effect.transform;
    transform.position.set(leaf.x, leaf.y, leaf.z);
    transform.rotation.set(leaf.phase + leaf.age * leaf.spin, flutter * .65, Math.cos(flutter) * .86);
    transform.scale.setScalar(Math.max(.001, leaf.size * Math.min(1, leaf.age * 4, (leaf.y - .42) * 4)));
    transform.updateMatrix();
    effect.mesh.setMatrixAt(index, transform.matrix);
  }
  effect.mesh.instanceMatrix.needsUpdate = true;
}

function animateClouds(time) {
  for (const cloud of cloudClusters) {
    if (!cloud.group.visible) continue;
    const base = cloud.group.userData.basePosition;
    const phase = cloud.group.userData.phase;
    cloud.group.position.x = base.x + Math.sin(time * 0.012 + phase) * 2.5;
    cloud.group.position.z = base.z + Math.cos(time * 0.009 + phase) * 1.8;
  }
  for (const { sprite, x, z, phase } of clearCloudWisps) {
    if (!sprite.visible) continue;
    sprite.position.x = x + Math.sin(time * .011 + phase) * 4;
    sprite.position.z = z + Math.cos(time * .007 + phase) * 2;
  }
}

renderer.setAnimationLoop(() => {
  const elapsed = clock.getDelta();
  const dt = Math.min(elapsed, .1);
  adjustRenderScale(elapsed);
  sports?.update(camera,clock.elapsedTime);
  if (festival.playing) {
    // Challenge poses are local. The network keeps the player's campus coordinates.
    updateRoomNetwork(dt);
    festival.paint(dt);
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    cameraFrustum.setFromProjectionMatrix(viewProjection);
    updateCampusVisibility();
    renderer.render(scene,camera);
    return;
  }
  // Short physics steps keep movement and collision stable on slower frames.
  if (dt > .05) {
    movePlayer(dt / 2, clock.elapsedTime);
    movePlayer(dt / 2, clock.elapsedTime);
  } else {
    movePlayer(dt, clock.elapsedTime);
  }
  updateRemotePlayers(dt);
  if (started && clock.elapsedTime >= nextAmbience) {
    nextAmbience = clock.elapsedTime + .20;
    sound.applyAmbience();
  }
  animateClouds(clock.elapsedTime);
  if (started) {
    if (activities.cameraOverride) cameraController.suspend();
    else cameraController.update(dt);
  }
  activities.update(dt, clock.elapsedTime, started && !rides.busy);
  rides.update(dt, started);
  camera.updateMatrixWorld();
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  cameraFrustum.setFromProjectionMatrix(viewProjection);
  animateFallingLeaves(dt, clock.elapsedTime);
  lighting.frame(performance.now());
  scene.fog.density = campusFogDensity * (started ? cameraController.fogFactor : 1);
  traffic.update(dt, currentDay.night, started);
  if (lighting.fadeStart === null && currentDay.lamps > .002) updateNightLights();
  if (fountainEffectGroup) {
    fountainEffectGroup.visible = !activities.insideClassroom && camera.position.distanceToSquared(fountainSource) < 80 ** 2
      && cameraFrustum.intersectsSphere(fountainBounds);
    if (fountainEffectGroup.visible) animateFountain(clock.elapsedTime);
  }
  const checkNameTags = clock.elapsedTime >= nextNameTagCheck;
  if (checkNameTags) nextNameTagCheck = clock.elapsedTime + .2;
  updateGateHorse(dt, clock.elapsedTime, checkNameTags);
  updateCampusNpcs(clock.elapsedTime, dt, checkNameTags);
  updateRoomNetwork(dt);
  updatePlayerLabels();
  updateCampusShadows(clock.elapsedTime);
  updateCampusVisibility();
  renderer.render(scene,camera);
});

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  updateRenderResolution();
  renderer.setSize(innerWidth,innerHeight);
});
