// GPU fireworks. The CPU only writes a spark once, at birth; the vertex shader
// integrates drag and gravity, and draws each spark as a head plus a curved tail.
import * as THREE from 'three';

const SEGMENTS = 7;
const GRAVITY = 14;

const PALETTES = [
  [0xffb52e, 0xffe6a8], // gold
  [0xff2f6d, 0xffa6c4], // rose
  [0x27d7ff, 0xb5f3ff], // ice
  [0x8b5cff, 0xd7c2ff], // violet
  [0x2dff9b, 0xc9ffe2], // emerald
  [0xff5a1f, 0xffd08a], // ember
  [0x3b6bff, 0xffffff], // sapphire
];
const TYPES = ['peony', 'peony', 'ring', 'willow', 'chrysanthemum', 'crackle', 'palm', 'heart'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

const VERTEX = /* glsl */`
  attribute vec3 aStart, aVelocity, aColor;
  attribute vec4 aData;  // birth, life, drag, gravity
  attribute vec2 aExtra; // trail length in seconds, sparkle
  attribute float aStep; // 0 = head, 1 = end of tail
  uniform float uTime, uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float age = uTime - aData.x;
    float t = max(age - aStep * aExtra.x, 0.0);
    float k = aData.z;
    float decay = (1.0 - exp(-k * t)) / k;
    vec3 p = aStart + aVelocity * decay;
    p.y -= aData.w * (t - decay) / k;
    float n = age / aData.y;
    float alive = step(0.0, age) * step(n, 1.0);
    float fade = pow(1.0 - clamp(n, 0.0, 1.0), 1.4);
    float flicker = 1.0;
    if (aExtra.y > 0.5 && n > 0.45) flicker = step(0.55, fract(sin(floor(uTime * 22.0) * 12.9 + aVelocity.x * 7.3) * 4375.5)) * 2.2;
    vAlpha = alive * fade * flicker * pow(1.0 - aStep, 1.1);
    vAlpha *= 0.07 + 0.93 * smoothstep(0.0, 0.14, n); // sparks overlap at birth
    vColor = mix(vec3(1.4), aColor * 3.4, smoothstep(0.0, 0.1, n));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = max(1.5, 1.7 * uScale / -mv.z) * (0.5 + 0.5 * fade) * alive;
    gl_Position = projectionMatrix * mv;
  }`;

export function createFireworks(shared, { capacity, onBurst, onLaunch }) {
  const layout = { aStart: 3, aVelocity: 3, aColor: 3, aData: 4, aExtra: 2 };
  const uniforms = { uTime: shared.uTime, uScale: shared.uScale };
  const material = (head) => new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha < 0.003) discard;
        float a = vAlpha;
        ${head ? 'a *= smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0);' : 'a *= 0.95;'}
        gl_FragColor = vec4(vColor, a);
      }`,
  });

  // heads are points; tails are line segments sharing one spark per instance
  function layer(steps, isLine) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(steps.length * 3), 3));
    geometry.setAttribute('aStep', new THREE.BufferAttribute(new Float32Array(steps), 1));
    geometry.instanceCount = capacity;
    const object = isLine ? new THREE.LineSegments(geometry, material(false)) : new THREE.Points(geometry, material(true));
    object.frustumCulled = false;
    return object;
  }
  const tailSteps = [];
  for (let i = 0; i < SEGMENTS; i++) tailSteps.push(i / SEGMENTS, (i + 1) / SEGMENTS);
  const heads = layer([0], false);
  const tails = layer(tailSteps, true);

  const attrs = {};
  for (const [name, size] of Object.entries(layout)) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    attr.setUsage(THREE.DynamicDrawUsage);
    attrs[name] = attr;
    heads.geometry.setAttribute(name, attr);
    tails.geometry.setAttribute(name, attr);
  }
  for (let i = 0; i < capacity; i++) attrs.aData.array.set([-100, 1, 1, 0], i * 4);

  let cursor = 0;
  let dirtyFrom = 0;
  let dirtyCount = 0;

  function spark(p, v, color, life, drag, gravity, trail, sparkle = 0, delay = 0) {
    const i = cursor;
    attrs.aStart.array.set([p.x, p.y, p.z], i * 3);
    attrs.aVelocity.array.set([v.x, v.y, v.z], i * 3);
    attrs.aColor.array.set([color.r, color.g, color.b], i * 3);
    attrs.aData.array.set([shared.uTime.value + delay, life, drag, gravity], i * 4);
    attrs.aExtra.array.set([trail, sparkle], i * 2);
    cursor = (cursor + 1) % capacity;
    dirtyCount++;
  }

  function flush() {
    if (!dirtyCount) return;
    for (const attr of Object.values(attrs)) {
      attr.clearUpdateRanges();
      // a wrapped or oversized batch re-uploads the whole buffer
      if (dirtyCount < capacity && dirtyFrom + dirtyCount <= capacity) {
        attr.addUpdateRange(dirtyFrom * attr.itemSize, dirtyCount * attr.itemSize);
      }
      attr.needsUpdate = true;
    }
    dirtyFrom = cursor;
    dirtyCount = 0;
  }

  const v = new THREE.Vector3();
  const color = new THREE.Color();

  function explode(position, { type = pick(TYPES), palette = pick(PALETTES), size = 1, density = 1 } = {}) {
    const [main, accent] = (type === 'willow' ? PALETTES[0] : palette).map((c) => new THREE.Color(c));
    const speed = 58 * size;
    const n = Math.round(300 * density);
    const onSphere = () => v.randomDirection();

    if (type === 'ring' || type === 'heart') {
      const tilt = new THREE.Euler(between(-0.5, 0.5), between(-0.6, 0.6), between(-0.3, 0.3));
      const m = Math.round(n * 0.6);
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2;
        if (type === 'ring') v.set(Math.cos(a), Math.sin(a), 0);
        else v.set(16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a), 0).divideScalar(16);
        v.applyEuler(tilt).multiplyScalar(speed * between(0.97, 1.03));
        spark(position, v, main, between(1.6, 2.1), 1.9, GRAVITY * 0.4, 0.26);
        if (i % 2 === 0) spark(position, v.multiplyScalar(0.55), accent, between(1.2, 1.7), 1.9, GRAVITY * 0.4, 0.1, 1);
      }
    } else if (type === 'willow') {
      for (let i = 0; i < n * 0.8; i++) {
        onSphere().multiplyScalar(speed * 0.72 * Math.cbrt(Math.random()));
        spark(position, v, Math.random() < 0.8 ? main : accent, between(2.6, 3.8), 1.5, GRAVITY * 0.9, 0.55, Math.random() < 0.25 ? 1 : 0);
      }
    } else if (type === 'palm') {
      for (let arm = 0; arm < 11; arm++) {
        const dir = onSphere().clone();
        dir.y = Math.abs(dir.y) * 0.8 + 0.15;
        dir.normalize();
        for (let i = 0; i < 16 * density; i++) {
          v.copy(dir).multiplyScalar(speed * (0.45 + i * 0.045));
          spark(position, v, i > 11 ? accent : main, between(1.8, 2.5), 1.4, GRAVITY, 0.3);
        }
      }
    } else {
      const long = type === 'chrysanthemum';
      for (let i = 0; i < n; i++) {
        onSphere().multiplyScalar(speed * between(0.86, 1.04));
        spark(position, v, main, between(1.5, 2.4), 1.8, GRAVITY * 0.55, long ? 0.5 : 0.24);
      }
      for (let i = 0; i < n * 0.35; i++) {
        onSphere().multiplyScalar(speed * between(0.3, 0.52));
        spark(position, v, accent, between(1.2, 2), 1.8, GRAVITY * 0.5, 0.1, type === 'crackle' ? 1 : 0);
      }
      if (type === 'crackle') {
        for (let i = 0; i < n * 0.5; i++) {
          onSphere().multiplyScalar(speed * between(0.5, 1));
          const p = position.clone().addScaledVector(v, 0.42);
          onSphere().multiplyScalar(between(5, 15));
          spark(p, v, color.set(0xfff1c4), between(0.35, 0.8), 2.5, GRAVITY * 0.3, 0.08, 1, between(0.6, 1.25));
        }
      }
    }
    onBurst(position, main, type, size);
  }

  const pending = [];
  function launch(target, options = {}, duration = between(1, 1.5)) {
    const from = new THREE.Vector3(target.x + between(-14, 14), -62, target.z);
    const drag = 0.02;
    const velocity = target.clone().sub(from).divideScalar(duration);
    velocity.y += 0.5 * GRAVITY * duration;
    velocity.multiplyScalar(1 + drag * duration * 0.5);
    spark(from, velocity, color.set(0xffcf7a), duration * 1.35, drag, GRAVITY, 0.22);
    for (let i = 0; i < 24; i++) {
      v.set(between(-2, 2), between(-4, 1), between(-2, 2));
      const s = (i / 24) * duration * 0.9;
      const p = from.clone().addScaledVector(velocity, s);
      p.y -= 0.5 * GRAVITY * s * s;
      spark(p, v, color.set(0xff9a35), between(0.3, 0.8), 1.5, GRAVITY, 0.04, 1, s);
    }
    pending.push({ at: shared.uTime.value + duration, target: target.clone(), options });
    onLaunch(target);
  }

  function update() {
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].at <= shared.uTime.value) {
        const [shell] = pending.splice(i, 1);
        explode(shell.target, shell.options);
      }
    }
    flush();
  }

  return { objects: [tails, heads], launch, explode, update };
}
