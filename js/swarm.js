// The golden particles: orbit, explode, travel and assemble the words.
// Every position is a pure function of the intro clock, so trails are just the same
// path sampled a few milliseconds in the past.
import * as THREE from 'three';

export const TIMES = { appear: 1.8, burst: 4.4, title: 5.2, year: 6.5 };

export function createSwarm(shared, { count, trail }) {
  const total = count * trail;
  const target = new Float32Array(total * 3);
  const rand = new Float32Array(total * 4);
  const meta = new Float32Array(total * 2); // group (0 title, 1 year), trail index
  const yearShare = 0.6;

  for (let i = 0; i < count; i++) {
    const r = [Math.random(), Math.random(), Math.random(), Math.random()];
    const group = i < count * yearShare ? 1 : 0;
    for (let k = 0; k < trail; k++) {
      const j = i * trail + k;
      rand.set(r, j * 4);
      meta.set([group, k], j * 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const targetAttr = new THREE.BufferAttribute(target, 3);
  geometry.setAttribute('position', targetAttr);
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uClock: { value: 0 },
      uTime: shared.uTime,
      uScale: shared.uScale,
      uPointer: shared.uPointer,
      uCore: { value: new THREE.Vector3() },
      uSpread: { value: 1 },
    },
    vertexShader: /* glsl */`
      attribute vec4 aRand;
      attribute vec2 aMeta;
      uniform float uClock, uTime, uScale, uSpread;
      uniform vec2 uPointer;
      uniform vec3 uCore;
      varying float vAlpha;
      varying vec3 vColor;

      vec3 orbit(float t) {
        float age = max(t - ${TIMES.appear.toFixed(2)}, 0.0);
        float gather = smoothstep(0.0, 1.5, age - aRand.x * 0.6);
        float collapse = smoothstep(${(TIMES.burst - 0.7).toFixed(2)}, ${TIMES.burst.toFixed(2)}, t);
        float radius = mix(45.0 + aRand.y * 45.0, 5.0 + pow(aRand.y, 2.0) * 17.0, gather) * mix(1.0, 0.12, collapse) * uSpread;
        float angle = aRand.z * 6.2832 + age * (0.9 + (1.0 - aRand.y) * 1.6) + age * age * 0.55;
        float tilt = (aRand.w - 0.5) * 2.2;
        vec3 p = vec3(cos(angle), sin(angle) * sin(tilt) * 0.9, sin(angle) * cos(tilt)) * radius;
        float roll = (aRand.x - 0.5) * 1.3;
        p.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p.xy;
        return uCore + p;
      }

      vec3 burst(float t) {
        float age = max(t - ${TIMES.burst.toFixed(2)}, 0.0);
        float z = aRand.w * 2.0 - 1.0;
        float a = aRand.x * 6.2832;
        vec3 dir = vec3(sqrt(1.0 - z * z) * cos(a), sqrt(1.0 - z * z) * sin(a), z * 0.6);
        float reach = (28.0 + pow(aRand.y, 0.6) * 75.0) * (1.0 - exp(-age * 2.4));
        vec3 p = orbit(min(t, ${TIMES.burst.toFixed(2)})) + dir * reach * vec3(uSpread, 1.0, 1.0);
        p.xy += vec2(-dir.y, dir.x) * age * age * 3.0;
        return p;
      }

      vec3 path(float t, out float formed) {
        vec3 p = t < ${TIMES.burst.toFixed(2)} ? orbit(t) : burst(t);
        float start = aMeta.x > 0.5 ? ${TIMES.year.toFixed(2)} : ${TIMES.title.toFixed(2)};
        float m = clamp((t - start - aRand.z * 0.8) / 1.35, 0.0, 1.0);
        formed = m;
        float e = m < 0.5 ? 4.0 * m * m * m : 1.0 - pow(-2.0 * m + 2.0, 3.0) / 2.0;
        vec3 dest = position + vec3(0.0, 0.0, (aRand.w - 0.5) * 0.5);
        vec3 q = mix(p, dest, e);
        vec2 side = vec2(-(dest.y - p.y), dest.x - p.x);
        q.xy += side * sin(e * 3.14159) * (aRand.y - 0.35) * 0.45;
        return q;
      }

      void main() {
        float formed;
        float t = uClock - aMeta.y * 0.033;
        vec3 p = path(t, formed);

        // once built, a few particles stay behind as a living shimmer on the gold
        float settled = smoothstep(0.92, 1.0, formed);
        p.xy += vec2(sin(uTime * 1.7 + aRand.x * 50.0), cos(uTime * 1.3 + aRand.y * 50.0)) * 0.28 * settled;
        float loose = step(0.93, aRand.w) * settled;
        float life = fract(uTime * (0.09 + aRand.y * 0.12) + aRand.x);
        p.y += life * 6.0 * loose;
        p.x += sin(life * 9.0 + aRand.z * 20.0) * 1.2 * loose;

        vec2 d = p.xy - uPointer;
        float f = exp(-dot(d, d) / 55.0);
        p.xy += (normalize(d + 0.001) * 5.5 + vec2(-d.y, d.x) * 0.3) * f;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float appear = smoothstep(0.0, 0.5, uClock - ${TIMES.appear.toFixed(2)} - aRand.x * 1.4);
        float tail = 1.0 - aMeta.y / ${trail.toFixed(1)};
        float resting = step(0.8, aRand.z) * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (1.5 + aRand.y * 3.0) + aRand.x * 60.0), 6.0));
        resting = max(resting, loose * sin(life * 3.14159));
        resting = max(resting, f * 0.9);
        float alpha = mix(1.0, resting, smoothstep(0.75, 1.0, formed));
        if (aMeta.y > 0.5) alpha *= (1.0 - settled) * 0.55;
        vAlpha = alpha * appear * tail;
        vColor = mix(vec3(1.0, 0.48, 0.07), vec3(1.0, 0.86, 0.52), aRand.y * aRand.y) * 1.15;
        gl_PointSize = max(1.0, (0.28 + pow(aRand.x, 4.0) * 0.65) * (0.5 + 0.5 * tail) * uScale / -mv.z * (1.0 - settled * (1.0 - min(uSpread, 1.0)) * 0.7));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha < 0.004) discard;
        float a = smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0);
        gl_FragColor = vec4(vColor, a * vAlpha);
      }`,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const yearCount = Math.ceil(count * yearShare);
  let cache = null;

  // lines: [{ line, x, y, scale }] in world space; the last entry is the year.
  function setTargets(lines) {
    const key = lines.map((l) => l.line.width).join();
    if (!cache || cache.key !== key) {
      const title = lines.slice(0, -1);
      const titleWidth = title.reduce((s, l) => s + l.line.width, 0);
      cache = {
        key,
        year: lines.at(-1).line.samples(yearCount),
        title: title.flatMap((l, i) => l.line.samples(Math.ceil((count - yearCount) * l.line.width / titleWidth) + 2)
          .map((p) => ({ p, i }))),
      };
      cache.title.sort(() => Math.random() - 0.5);
    }
    for (let i = 0; i < count; i++) {
      const isYear = i < yearCount;
      const entry = isYear ? null : cache.title[(i - yearCount) % cache.title.length];
      const l = isYear ? lines.at(-1) : lines[entry.i];
      const p = isYear ? cache.year[i] : entry.p;
      const x = l.x + p.x * l.scale;
      const y = l.y + p.y * l.scale;
      const z = l.frontZ * l.scale;
      for (let k = 0; k < trail; k++) target.set([x, y, z], (i * trail + k) * 3);
    }
    targetAttr.needsUpdate = true;
  }

  return { points, material, setTargets };
}
