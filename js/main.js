// Scene assembly, layout, the opening sequence and interaction.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createSky, createPoints, createCore } from './environment.js';
import { Line, FRONT_Z } from './lettering.js';
import { createSwarm, TIMES } from './swarm.js';
import { createFireworks } from './fireworks.js';
import { createSound } from './sound.js';

const gsap = window.gsap;
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const greeting = $('greeting');
const soundButton = $('sound');

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reduced = motionQuery.matches;
const small = Math.min(window.innerWidth, window.innerHeight) < 600;
const sound = createSound();

soundButton.addEventListener('click', async () => {
  const on = await sound.toggle();
  soundButton.setAttribute('aria-pressed', String(on));
  soundButton.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
});
document.addEventListener('visibilitychange', () => sound.suspend(document.hidden));

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (error) {
  document.documentElement.classList.add('no-webgl');
  soundButton.remove();
  throw error;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 1, 900);
const DISTANCE = 50 / Math.tan(THREE.MathUtils.degToRad(20)); // 100 world units tall at z = 0
camera.position.z = DISTANCE;

/* ---------- studio environment: what the gold reflects ---------- */
function buildEnvironment() {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x120b04);
  const panel = (color, strength, w, h, x, y, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  panel(0xfff1d0, 1.15, 16, 3, 0, 9, 6);
  panel(0xffd79a, 1.1, 22, 2.5, 0, 1.5, 11);
  panel(0xffb050, 1.8, 3, 16, -10, 0, 3);
  panel(0x8fa8ff, 2, 3, 16, 10, 1, 2);
  panel(0xfff6e4, 1.6, 2, 2, 6, 6, 9);
  panel(0xc4620f, 0.7, 26, 5, 0, -8, 6);
  panel(0xffe0a0, 0.8, 20, 10, 0, 4, -12);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(studio, 0.02).texture;
  pmrem.dispose();
  return texture;
}
scene.environment = buildEnvironment();

const key = new THREE.DirectionalLight(0xfff0d2, 0.5);
key.position.set(-30, 50, 60);
const rim = new THREE.DirectionalLight(0x6f8dff, 1.2);
rim.position.set(50, -10, 20);
scene.add(key, rim);
const burstLights = [0, 1, 2].map(() => {
  const light = new THREE.PointLight(0xffffff, 0, 0, 0);
  scene.add(light);
  return light;
});

/* ---------- scene content ---------- */
const shared = {
  uTime: { value: 0 },
  uScale: { value: 1 },
  uPointer: { value: new THREE.Vector2(9999, 9999) },
};
const sky = createSky(shared);
const stars = createPoints(shared, { count: small ? 2200 : 4500, dust: false });
const dust = createPoints(shared, { count: small ? 350 : 900, dust: true });
const core = createCore();
const swarm = createSwarm(shared, { count: small ? 5000 : 11000, trail: small ? 3 : 5 });

const lineOf = (text, options) => new Line(text, { ...options, time: shared.uTime });
const titleWide = [lineOf('HAPPY NEW YEAR', { tracking: 0.14 })];
const titleTall = [lineOf('HAPPY', { tracking: 0.18 }), lineOf('NEW YEAR', { tracking: 0.14 })];
const year = lineOf('2027', { tracking: 0.05, reflect: true });
const allLines = [...titleWide, ...titleTall, year];

let flashLevel = 0;
const flashColor = new THREE.Color();
let lightCursor = 0;
const panOf = (p) => THREE.MathUtils.clamp(p.x / 70, -1, 1);

const fireworks = createFireworks(shared, {
  capacity: small ? 6000 : 14000,
  onLaunch: (p) => sound.launch(panOf(p)),
  onBurst: (p, color, type, size) => {
    sound.boom(panOf(p), Math.min(1, size), type === 'crackle');
    if (reduced) return;
    const light = burstLights[lightCursor++ % burstLights.length];
    light.position.set(p.x * 1.5, p.y, -6); // behind the front faces: a coloured rim, no hotspots
    light.color.copy(color);
    gsap.fromTo(light, { intensity: 1.4 }, { intensity: 0, duration: 1.8, ease: 'power2.out', overwrite: true });
    flashColor.copy(color);
    flashLevel = 1;
  },
});

scene.add(sky, stars, core.group, dust, swarm.points, ...fireworks.objects, ...allLines.map((l) => l.group));

/* ---------- post-processing ---------- */
const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: small ? 2 : 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.3, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------- responsive layout ---------- */
let width = 1, height = 1, worldW = 100;
let quality = 1;
let layout = [];

function place(line, x, y, scale) {
  line.group.position.set(x, y, 0);
  line.group.scale.setScalar(scale);
  return { line, x, y, scale, frontZ: FRONT_Z };
}

function resize() {
  width = canvas.clientWidth || window.innerWidth;
  height = canvas.clientHeight || window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, small ? 1.6 : 1.75) * quality;
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  composer.setPixelRatio(ratio);
  composer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  worldW = 100 * camera.aspect;
  shared.uScale.value = height * ratio * camera.projectionMatrix.elements[5] * 0.5;
  sky.material.uniforms.uAspect.value = camera.aspect;

  // the lettering gets whatever room is left above the greeting
  const toWorld = (px) => 50 - (px / height) * 100;
  const top = toWorld(Math.max(height * 0.07, 40));
  const bottom = toWorld(greeting.offsetTop - height * 0.025);
  const room = top - bottom;

  const tall = camera.aspect < 0.9;
  const title = tall ? titleTall : titleWide;
  titleWide.forEach((l) => { l.group.visible = !tall; });
  titleTall.forEach((l) => { l.group.visible = tall; });

  const yearScale = Math.min(worldW * (tall ? 0.9 : 0.74) / year.width, room * (tall ? 0.42 : 0.6));
  const yearW = year.width * yearScale;
  const titleSpan = Math.min(worldW * (tall ? 0.82 : 0.9), Math.max(yearW * 1.08, worldW * 0.5));
  const titleScale = Math.min(titleSpan / Math.max(...title.map((l) => l.width)), yearScale * (tall ? 0.52 : 0.34));
  const gap = titleScale * 0.5;
  const titleHeight = title.length * titleScale + (title.length - 1) * gap;
  const between = titleScale * 0.85;
  const reflection = yearScale * 0.18;
  const block = titleHeight + between + yearScale + reflection;
  let y = top - Math.max(0, room - block) * 0.5;

  layout = title.map((line) => {
    y -= titleScale;
    const entry = place(line, 0, y, titleScale);
    y -= gap;
    return entry;
  });
  y += gap - between - yearScale;
  layout.push(place(year, 0, y, yearScale));

  const centreY = y + yearScale * 0.6;
  core.group.position.set(0, centreY, 2);
  swarm.material.uniforms.uCore.value.set(0, centreY, 0);
  swarm.material.uniforms.uSpread.value = THREE.MathUtils.clamp(camera.aspect, 0.55, 1.4);
  sky.material.uniforms.uCenter.value.set(0.5, 0.5 + centreY / 100);
  swarm.setTargets(layout);
}

/* ---------- the opening sequence ---------- */
const message = $('message');
const words = message.textContent.trim().split(/\s+/);
message.setAttribute('aria-label', message.textContent);
message.replaceChildren(...words.flatMap((word, i) => {
  const span = document.createElement('span');
  span.className = 'word';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = word;
  return i ? [' ', span] : [span];
}));

const state = { clock: 0, title: 0, year: 0, stars: 0, rays: 0 };
const END = 12;
const intro = gsap.timeline({ paused: true });
intro
  .to(state, { clock: END, duration: END, ease: 'none' }, 0)
  .to(state, { stars: 1, duration: 2.4, ease: 'power1.in' }, 0.4)
  .to([core.halo.material, core.heart.material], { opacity: 1, duration: 1.2, ease: 'power2.in' }, 1.4)
  .fromTo(core.heart.scale, { x: 0.1, y: 0.1 }, { x: 12, y: 12, duration: 2.5, ease: 'power2.in' }, 1.4)
  .fromTo(core.halo.scale, { x: 1, y: 1 }, { x: 55, y: 55, duration: 2.8, ease: 'power2.in' }, 1.4)
  .to(core.heart.scale, { x: 4, y: 4, duration: 0.3, ease: 'power3.in' }, TIMES.burst - 0.3)
  // detonation
  .fromTo($('flash'), { opacity: 0 }, { opacity: 0.85, duration: 0.07, immediateRender: false }, TIMES.burst)
  .to($('flash'), { opacity: 0, duration: 1.1, ease: 'power2.out' }, TIMES.burst + 0.07)
  .to([core.heart.material, core.halo.material], { opacity: 0, duration: 1.1, ease: 'power2.out' }, TIMES.burst)
  .to(core.halo.scale, { x: 240, y: 240, duration: 1.1, ease: 'expo.out' }, TIMES.burst)
  .fromTo(core.streak.material, { opacity: 0 }, { opacity: 1, duration: 0.08, immediateRender: false }, TIMES.burst)
  .fromTo(core.streak.scale, { x: 40, y: 9 }, { x: 420, y: 1.5, duration: 1.4, ease: 'expo.out' }, TIMES.burst)
  .to(core.streak.material, { opacity: 0, duration: 1.2 }, TIMES.burst + 0.2)
  .fromTo(core.ring.material, { opacity: 0 }, { opacity: 0.8, duration: 0.05, immediateRender: false }, TIMES.burst)
  .fromTo(core.ring.scale, { x: 1, y: 1 }, { x: 130, y: 130, duration: 1.6, ease: 'expo.out' }, TIMES.burst)
  .to(core.ring.material, { opacity: 0, duration: 1.4 }, TIMES.burst + 0.1)
  .to(state, { rays: 1, duration: 2.5, ease: 'power2.out' }, TIMES.burst)
  // the words become solid as their particles land
  .to(state, { title: 1, duration: 1.5, ease: 'power1.inOut' }, TIMES.title + 1.35)
  .to(state, { year: 1, duration: 1.6, ease: 'power1.inOut' }, TIMES.year + 1.4)
  .call(() => sound.chime(), null, TIMES.year + 1.5)
  .fromTo(message.querySelectorAll('.word'),
    { opacity: 0, y: 18, filter: 'blur(8px)' },
    { opacity: 1, y: 0, filter: 'blur(0px)', duration: 1, stagger: 0.07, ease: 'power3.out' }, 8.9)
  .fromTo($('signature'),
    { opacity: 0, y: 12, clipPath: 'inset(-20% 100% -20% 0)' },
    { opacity: 1, y: 0, clipPath: 'inset(-20% 0% -20% 0)', duration: 1.8, ease: 'power2.inOut' }, 10);

/* ---------- show: automatic fireworks ---------- */
let nextShell = 9.2;
let showClock = 0;
const random = THREE.MathUtils.randFloat;

function autoShow(dt) {
  showClock += dt;
  if (reduced || showClock < nextShell) return;
  const z = random(-110, -55);
  const depth = (DISTANCE - z) / DISTANCE;
  const side = Math.random() < 0.5 ? -1 : 1;
  const x = side * random(0.2, 0.47) * worldW * depth;
  const y = random(Math.abs(x) < 0.3 * worldW * depth ? 24 : 2, 42) * depth;
  fireworks.launch(new THREE.Vector3(x, y, z), { size: random(0.75, 1.15), density: small ? 0.6 : 1 });
  nextShell = showClock + random(0.35, 0.9) * (small ? 1.4 : 1);
}

function finale() {
  const colors = [-0.34, 0.34, -0.14, 0.14, 0];
  colors.forEach((x, i) => gsap.delayedCall(i * 0.16, () => {
    fireworks.launch(new THREE.Vector3(x * worldW * 1.5, random(18, 44), -70), { density: small ? 0.6 : 1 }, 0.85);
  }));
}
intro.call(finale, null, 8.4);

/* ---------- interaction ---------- */
const pointer = { x: 0, y: 0, active: false };
const look = { x: 0, y: 0 };
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function worldAt(clientX, clientY, z) {
  ndc.set((clientX / width) * 2 - 1, -(clientY / height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const { origin, direction } = raycaster.ray;
  return origin.clone().addScaledVector(direction, (z - origin.z) / direction.z);
}

window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
}, { passive: true });
const release = (e) => { if (e.pointerType !== 'mouse') pointer.active = false; };
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
document.documentElement.addEventListener('pointerleave', () => { pointer.active = false; });

canvas.addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
  fireworks.launch(worldAt(e.clientX, e.clientY, random(-35, -10)), { size: random(0.7, 0.95), density: small || reduced ? 0.55 : 1 }, reduced ? 0.35 : 0.6);
});
window.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && e.target === document.body) {
    e.preventDefault();
    fireworks.launch(new THREE.Vector3(random(-0.4, 0.4) * worldW, random(5, 35), -30), {}, 0.6);
  }
});

function applyReducedMotion() {
  reduced = motionQuery.matches;
  if (!reduced) return;
  intro.progress(1, true).pause();
  Object.assign(state, { clock: END, title: 1, year: 1, stars: 1, rays: 1 });
  gsap.set($('flash'), { opacity: 0 });
  [core.halo, core.heart, core.streak, core.ring].forEach((o) => { o.material.opacity = 0; });
}
motionQuery.addEventListener('change', applyReducedMotion);

/* ---------- loop ---------- */
const timer = new THREE.Timer();
timer.connect(document);
let slowFrames = 0;

function frame(timestamp) {
  timer.update(timestamp);
  const raw = timer.getDelta();
  const dt = Math.min(raw, 0.05);
  shared.uTime.value += reduced ? dt * 0.35 : dt;

  const ease = 1 - Math.exp(-dt * 4);
  const tx = pointer.active && !reduced ? (pointer.x / width) * 2 - 1 : 0;
  const ty = pointer.active && !reduced ? (pointer.y / height) * 2 - 1 : 0;
  look.x += (tx - look.x) * ease;
  look.y += (ty - look.y) * ease;

  const t = shared.uTime.value;
  const shakeAge = state.clock - TIMES.burst;
  const shake = !reduced && shakeAge > 0 && shakeAge < 1 ? (1 - shakeAge) ** 3 * 2.2 : 0;
  camera.position.set(
    look.x * 9 + (reduced ? 0 : Math.sin(t * 0.17) * 2) + Math.sin(t * 67) * shake,
    -look.y * 6 + (reduced ? 0 : Math.cos(t * 0.21) * 1.2) + Math.cos(t * 83) * shake,
    DISTANCE + (reduced ? 0 : Math.max(0, 1 - state.clock / 8) * 22),
  );
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  if (pointer.active) {
    const p = worldAt(pointer.x, pointer.y, 0);
    shared.uPointer.value.set(p.x, p.y);
  } else shared.uPointer.value.set(9999, 9999);

  swarm.material.uniforms.uClock.value = state.clock;
  swarm.points.visible = state.clock > TIMES.appear;
  titleWide[0].reveal = titleTall[0].reveal = titleTall[1].reveal = state.title;
  year.reveal = state.year;
  stars.material.uniforms.uReveal.value = state.stars;
  dust.material.uniforms.uReveal.value = state.rays;
  sky.material.uniforms.uRays.value = state.rays;
  flashLevel *= Math.exp(-dt * 2.4);
  sky.material.uniforms.uFlash.value.copy(flashColor).multiplyScalar(flashLevel * 0.022);

  autoShow(dt);
  fireworks.update();
  composer.render();

  // drop resolution once or twice if the device cannot keep up
  if (raw > 1 / 38 && raw < 0.2) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
  if (slowFrames > 90 && quality > 0.6) { quality -= 0.2; slowFrames = 0; resize(); }
}

async function start() {
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  resize();
  let queued = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(resize);
  }).observe(canvas);
  document.fonts.ready.then(resize);
  if (reduced) applyReducedMotion();
  else intro.play(0);
  renderer.setAnimationLoop(frame);
}
start();
