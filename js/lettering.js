// Extruded metallic-gold lettering, its reflection, its shadow and the particle targets.
import * as THREE from 'three';
import GLYPHS from './glyphs.js';

const DEPTH = 0.26;

function textShapes(text, tracking) {
  const shapes = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') { x += 0.5 + tracking; continue; }
    const glyph = GLYPHS[ch];
    const path = new THREE.ShapePath();
    for (const [type, ...v] of glyph.c) {
      if (type === 'M') path.moveTo(v[0] + x, v[1]);
      else if (type === 'L') path.lineTo(v[0] + x, v[1]);
      else if (type === 'Q') path.quadraticCurveTo(v[0] + x, v[1], v[2] + x, v[3]);
      else if (type === 'C') path.bezierCurveTo(v[0] + x, v[1], v[2] + x, v[3], v[4] + x, v[5]);
    }
    shapes.push(...path.toShapes());
    x += glyph.w + tracking;
  }
  return { shapes, width: x - tracking };
}

function goldMaterial(uniforms, { side = false, mirror = false } = {}) {
  const material = new THREE.MeshStandardMaterial({
    color: side ? 0xb97818 : 0xffc65a,
    metalness: 1,
    roughness: side ? 0.36 : 0.27,
    envMapIntensity: side ? 0.9 : 1.15,
    transparent: mirror,
    depthWrite: !mirror,
    side: mirror ? THREE.DoubleSide : THREE.FrontSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        // bend the flat faces very slightly so reflections travel across them
        objectNormal = normalize(objectNormal + vec3(sin(position.x * 2.3) * 0.16, (position.y - 0.5) * 0.55, 0.0) * step(0.9, abs(objectNormal.z)));`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uReveal, uTime, uHalf;
        varying vec3 vLocal;
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float wipe = (vLocal.x + uHalf) / (2.0 * uHalf);
        float edge = uReveal * 1.3 - 0.12 - wipe - gHash(floor(vLocal.xy * 38.0)) * 0.12;
        if (edge < 0.0) discard;
        totalEmissiveRadiance += vec3(2.6, 1.5, 0.45) * smoothstep(0.1, 0.0, edge) * step(uReveal, 0.999);
        float sweep = mod(uTime * 0.17, 2.4) - 0.6;
        totalEmissiveRadiance += vec3(0.9, 0.68, 0.34) * exp(-pow((wipe + vLocal.y * 0.07 - sweep) * 16.0, 2.0));
        totalEmissiveRadiance += diffuseColor.rgb * mix(0.015, 0.11, clamp(vLocal.y, 0.0, 1.0));
        float spark = step(0.9965, gHash(floor(vLocal.xy * 70.0)));
        totalEmissiveRadiance += vec3(2.0, 1.6, 0.9) * spark * pow(max(0.0, sin(uTime * 2.0 + gHash(floor(vLocal.xy * 70.0) + 3.0) * 60.0)), 24.0);`)
      .replace('#include <dithering_fragment>', mirror
        ? `#include <dithering_fragment>
           gl_FragColor.a *= 0.22 * pow(1.0 - clamp(vLocal.y / 0.75, 0.0, 1.0), 2.0);`
        : '#include <dithering_fragment>');
  };
  material.customProgramCacheKey = () => `gold-${side}-${mirror}`;
  return material;
}

// A blurred silhouette drawn with the Canvas API; it separates the gold from the fireworks.
function shadowPlane(shapes, width) {
  const scale = Math.min(180, 1600 / (width + 1));
  const pad = 0.5;
  const c = document.createElement('canvas');
  c.width = Math.ceil((width + pad * 2) * scale);
  c.height = Math.ceil((1 + pad * 2) * scale);
  const g = c.getContext('2d');
  const off = 10000;
  g.shadowColor = '#000';
  g.shadowBlur = scale * 0.22;
  g.shadowOffsetX = off;
  g.translate((width / 2 + pad) * scale - off, (1 + pad) * scale);
  g.scale(scale, -scale);
  const trace = (pts) => pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.beginPath();
  for (const s of shapes) {
    const { shape, holes } = s.extractPoints(6);
    trace(shape); g.closePath();
    holes.forEach((h) => { trace(h); g.closePath(); });
  }
  g.fill('evenodd');
  g.fill('evenodd');
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width + pad * 2, 1 + pad * 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0x000000, transparent: true, depthWrite: false, opacity: 0 }),
  );
  // canvas y grows downward while the transform above flipped the glyphs upright
  mesh.position.set(0, 0.5, -0.45);
  mesh.renderOrder = -1;
  return mesh;
}

export class Line {
  constructor(text, { tracking = 0.06, reflect = false, time }) {
    const { shapes, width } = textShapes(text, tracking);
    this.width = width;
    this.uniforms = { uReveal: { value: 0 }, uTime: time, uHalf: { value: width / 2 } };

    const geometry = new THREE.ExtrudeGeometry(shapes, {
      depth: DEPTH, curveSegments: 10, bevelEnabled: true,
      bevelThickness: 0.05, bevelSize: 0.022, bevelOffset: -0.008, bevelSegments: 4,
    });
    geometry.translate(-width / 2, 0, -DEPTH / 2);

    this.group = new THREE.Group();
    this.group.add(new THREE.Mesh(geometry, [goldMaterial(this.uniforms), goldMaterial(this.uniforms, { side: true })]));

    const centred = shapes.map((s) => {
      const { shape, holes } = s.extractPoints(8);
      const move = (p) => new THREE.Vector2(p.x - width / 2, p.y);
      const out = new THREE.Shape(shape.map(move));
      out.holes = holes.map((h) => new THREE.Path(h.map(move)));
      return out;
    });
    this.shadow = shadowPlane(centred, width);
    this.group.add(this.shadow);

    if (reflect) {
      const mirror = new THREE.Mesh(geometry, [
        goldMaterial(this.uniforms, { mirror: true }), goldMaterial(this.uniforms, { side: true, mirror: true }),
      ]);
      mirror.scale.y = -1;
      mirror.position.y = -0.05;
      this.group.add(mirror);
    }
    this.samples = sampleShapes(centred);
  }

  set reveal(v) {
    this.uniforms.uReveal.value = v;
    this.shadow.material.opacity = v * 0.85;
  }
}

// Returns a function that picks n points on the letters: mostly outlines, some fill.
function sampleShapes(shapes) {
  const edges = [];
  const triangles = [];
  let edgeTotal = 0;
  let areaTotal = 0;
  for (const s of shapes) {
    const { shape, holes } = s.extractPoints(8);
    for (const loop of [shape, ...holes]) {
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length];
        edgeTotal += a.distanceTo(b);
        edges.push({ a, b, end: edgeTotal });
      });
    }
    const flat = new THREE.ShapeGeometry(s, 8);
    const p = flat.attributes.position;
    const index = flat.index.array;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector2(p.getX(index[i + k]), p.getY(index[i + k])));
      areaTotal += Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
      triangles.push({ a, b, c, end: areaTotal });
    }
    flat.dispose();
  }
  const find = (list, value) => {
    let lo = 0, hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].end < value) lo = mid + 1; else hi = mid;
    }
    return list[lo];
  };
  return (n) => Array.from({ length: n }, () => {
    if (Math.random() < 0.6) {
      const e = find(edges, Math.random() * edgeTotal);
      return new THREE.Vector2().lerpVectors(e.a, e.b, Math.random());
    }
    const t = find(triangles, Math.random() * areaTotal);
    const r = Math.sqrt(Math.random()), s = Math.random();
    return new THREE.Vector2(
      t.a.x * (1 - r) + t.b.x * r * (1 - s) + t.c.x * r * s,
      t.a.y * (1 - r) + t.b.y * r * (1 - s) + t.c.y * r * s,
    );
  });
}

export const FRONT_Z = DEPTH / 2 + 0.07;
