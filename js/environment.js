// Sky, volumetric-style light rays, stars, floating gold dust and the energy core.
import * as THREE from 'three';

export function glowTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSky(shared) {
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTime: shared.uTime,
      uAspect: { value: 1 },
      uRays: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.58) },
      uFlash: { value: new THREE.Color(0, 0, 0) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAspect, uRays;
      uniform vec2 uCenter;
      uniform vec3 uFlash;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0);
        float d = length(p);
        float a = atan(p.y, p.x);
        vec3 col = vec3(0.0007, 0.001, 0.004);
        float cloud = fbm(vUv * vec2(uAspect, 1.0) * 2.6 + vec2(uTime * 0.008, 0.0));
        col += vec3(0.004, 0.006, 0.022) * smoothstep(0.35, 0.85, cloud);
        // two layers of angular noise drifting in opposite directions read as light shafts
        vec2 ring = vec2(cos(a), sin(a));
        float shafts = noise(ring * 7.0 + uTime * 0.07) * noise(ring * 17.0 - uTime * 0.11);
        col += vec3(0.20, 0.11, 0.028) * shafts * exp(-d * 2.6) * uRays;
        col += vec3(0.030, 0.017, 0.005) * exp(-d * d * 7.0) * uRays;
        // horizon haze lit by the fireworks
        float haze = exp(-max(vUv.y, 0.0) * 6.0) * (0.6 + 0.8 * cloud);
        col += vec3(0.020, 0.012, 0.018) * haze * uRays;
        col += uFlash * (0.25 + cloud) * (0.35 + haze);
        col *= 1.0 - 0.55 * smoothstep(0.45, 1.15, length((vUv - 0.5) * vec2(1.2, 1.0)));
        col += (hash(vUv * 913.0) - 0.5) * 0.0012;
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// Stars and gold dust share one shader; dust drifts upward and reacts to the pointer.
export function createPoints(shared, { count, dust }) {
  const pos = new Float32Array(count * 3);
  const rand = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    if (dust) {
      pos.set([(Math.random() - 0.5) * 240, (Math.random() - 0.5) * 120, -50 + Math.random() * 90], i * 3);
    } else {
      const z = -80 - Math.random() * 420;
      const spread = (137 - z) * 1.5;
      pos.set([(Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread, z], i * 3);
    }
    rand.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: shared.uTime,
      uScale: shared.uScale,
      uPointer: shared.uPointer,
      uReveal: { value: 0 },
      uDust: { value: dust ? 1 : 0 },
    },
    vertexShader: /* glsl */`
      attribute vec4 aRand;
      uniform float uTime, uScale, uReveal, uDust;
      uniform vec2 uPointer;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec3 p = position;
        if (uDust > 0.5) {
          p.y = mod(p.y + 60.0 + uTime * (0.8 + aRand.x * 2.2), 120.0) - 60.0;
          p.x += sin(uTime * 0.35 + aRand.y * 6.28) * 2.5;
          vec2 d = p.xy - uPointer;
          float f = exp(-dot(d, d) / 140.0);
          p.xy += normalize(d + 0.001) * f * 9.0 + vec2(-d.y, d.x) * f * 0.25;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float twinkle = 0.65 + 0.35 * sin(uTime * (0.6 + aRand.z * 2.4) + aRand.w * 40.0);
        vAlpha = twinkle * smoothstep(aRand.x * 0.85, aRand.x * 0.85 + 0.15, uReveal);
        vColor = uDust > 0.5
          ? mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.82, 0.45), aRand.y) * (0.35 + aRand.z * 0.7)
          : mix(vec3(0.55, 0.68, 1.0), vec3(1.0, 0.86, 0.66), aRand.y) * (0.25 + pow(aRand.z, 5.0) * 2.4);
        float size = uDust > 0.5 ? 0.18 + pow(aRand.w, 3.0) * 0.55 : 0.55 + pow(aRand.w, 6.0) * 2.4;
        gl_PointSize = max(1.0, size * uScale / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vColor, a * a * vAlpha);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

export function createCore() {
  const group = new THREE.Group();
  const sprite = (texture) => new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0,
  }));
  const halo = sprite(glowTexture([[0, 'rgba(255,214,130,1)'], [0.12, 'rgba(255,170,50,.55)'], [0.4, 'rgba(190,95,10,.12)'], [1, 'rgba(0,0,0,0)']]));
  const heart = sprite(glowTexture([[0, '#ffffff'], [0.18, '#fff0c0'], [0.4, 'rgba(255,180,60,.25)'], [1, 'rgba(0,0,0,0)']]));
  const streak = sprite(glowTexture([[0, 'rgba(255,236,190,1)'], [0.25, 'rgba(255,180,70,.35)'], [1, 'rgba(0,0,0,0)']]));
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.965, 1, 160),
    new THREE.MeshBasicMaterial({ color: 0xffc76a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }),
  );
  group.add(halo, heart, streak, ring);
  return { group, halo, heart, streak, ring };
}
