// Felshöhle als Abkürzung: unregelmäßige Felswände innen, außen ein Felsmassiv, das zur
// Flugbahn hin schmal ist und nach oben, hinten und unten mächtig wird (geht in Boden/Berg über).
// Die Innenwand liegt immer AUSSERHALB des Kollisionsradius (Radius … Radius·(1+roughness)),
// so dass man nie in sichtbaren Fels crasht, ohne ihn zu berühren.
import * as THREE from 'three';
import { STYLE } from './config.js';
import { makeNoise3D, mulberry32, fbm } from './util.js';

export function caveCutRadius(radius) { return radius * (1 + STYLE.caveRoughness) + 0.4; }
export function caveMaxOuter(radius) { return radius + STYLE.caveThickness * 3.6; }

// Dicke des Felsmantels je Richtung (Einheitsvektor quer zur Höhle):
// zur Hauptbahn hin 1×, oben 2,6×, abgewandte Seite 3,2×, nach unten 3,5×
export function caveShape(def, path) {
  const near = path.right.clone().multiplyScalar(-(Math.sign(def.x) || 1));
  const up = path.up;
  return (ux, uy, uz) => {
    const nd = ux * near.x + uy * near.y + uz * near.z;
    const ud = ux * up.x + uy * up.y + uz * up.z;
    return 1 + 2.2 * Math.max(0, -nd) + 1.6 * Math.max(0, ud) + 2.5 * Math.max(0, -ud);
  };
}

// Außenradius für Kollision/Kamera an einer Querrichtung
export function makeOuterAt(def, path) {
  const shape = caveShape(def, path);
  return (ux, uy, uz) => def.radius + STYLE.caveThickness * shape(ux, uy, uz);
}

export function buildCave(tunnel, palette, seed) {
  const { path, def } = tunnel;
  const r = def.radius;
  const L = path.length;
  const segs = 28;
  const step = 2.5;
  const rings = Math.max(2, Math.ceil(L / step) + 1);
  const noise = makeNoise3D(seed);
  const rand = mulberry32(seed * 31 + 7);
  const shape = caveShape(def, path);

  // Farben passend zur Landschaft: Mischung aus Felswand- und Hangfarbe der Welt
  const rockBase = new THREE.Color(palette.terrainRock || 0x3a2a2a).lerp(new THREE.Color(palette.terrainMid || 0x5a3a3a), 0.45);
  const inner = rockBase.clone().multiplyScalar(1.15);
  const outer = rockBase.clone();
  const pos = [], col = [], index = [];
  const p = new THREE.Vector3(), radial = new THREE.Vector3();
  const c = new THREE.Color();
  const dirOf = (j, out) => {
    const a = (j / segs) * Math.PI * 2;
    return out.copy(path.right).multiplyScalar(Math.cos(a)).addScaledVector(path.up, Math.sin(a));
  };

  const innerR = [], outerR = [], innerShade = [];
  for (let i = 0; i < rings; i++) {
    const t = (i / (rings - 1)) * L;
    innerR.push([]); outerR.push([]); innerShade.push([]);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const cx = Math.cos(a) * 2, sy = Math.sin(a) * 2;
      const n = fbm((x, y) => noise(x, y, t * 0.05), t * 0.12 + cx, sy, 3);
      const n2 = noise(t * 0.06 + cx * 0.6, sy * 0.6 + 5, 1.3);
      dirOf(j, radial);
      innerR[i].push(r * (1 + STYLE.caveRoughness * n));
      innerShade[i].push(0.55 + n * 0.9);    // Vorsprünge heller, Nischen dunkler
      outerR[i].push(r + STYLE.caveThickness * shape(radial.x, radial.y, radial.z) * (0.8 + 0.45 * n2));
    }
  }

  function addRing(radii, i, color, shades) {
    const t = (i / (rings - 1)) * L;
    const base = pos.length / 3;
    for (let j = 0; j < segs; j++) {
      dirOf(j, radial);
      p.copy(path.a).addScaledVector(path.dir, t).addScaledVector(radial, radii[i][j]);
      pos.push(p.x, p.y, p.z);
      c.copy(color).multiplyScalar((shades ? shades[i][j] : 1) * (0.85 + rand() * 0.3));
      col.push(c.r, c.g, c.b);
    }
    return base;
  }

  for (const [radii, color, shades] of [[innerR, inner, innerShade], [outerR, outer, null]]) {
    const first = pos.length / 3;
    for (let i = 0; i < rings; i++) addRing(radii, i, color, shades);
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = first + i * segs + j, b = first + i * segs + (j + 1) % segs;
        const d = a + segs, e = b + segs;
        index.push(a, d, b, b, d, e);
      }
    }
  }
  // Felsrand an den Öffnungen
  for (const i of [0, rings - 1]) {
    const bi = addRing(innerR, i, outer, null);
    const bo = addRing(outerR, i, outer, null);
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      index.push(bi + j, bo + j, bi + j2, bi + j2, bo + j, bo + j2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide,
    emissive: rockBase.clone(),
    emissiveIntensity: STYLE.caveGlow })));

  // Leuchtende Kristalle: innen in den Wänden, außen in kleinen Gruppen am Rand der Öffnungen
  const crystalGeo = new THREE.OctahedronGeometry(0.4, 0);
  const inside = Math.max(2, Math.floor(L / STYLE.caveCrystalSpacing) * 2);
  const perMouth = 9;
  const crystals = new THREE.InstancedMesh(crystalGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), inside + perMouth * 2);
  const dummy = new THREE.Object3D();
  const tint = [new THREE.Color(STYLE.caveCrystal), new THREE.Color(0xc07bff), new THREE.Color(0x7bffc4)];
  const yAxis = new THREE.Vector3(0, 1, 0);
  const point = new THREE.Vector3();
  let k = 0;
  const place = (pos, pointDir, scale) => {
    dummy.position.copy(pos);
    dummy.quaternion.setFromUnitVectors(yAxis, pointDir.normalize());
    dummy.scale.set(scale * 0.8, scale * 2.2, scale * 0.8);
    dummy.updateMatrix();
    crystals.setMatrixAt(k, dummy.matrix);
    crystals.setColorAt(k, tint[Math.floor(rand() * tint.length)]);
    k++;
  };
  for (let i = 0; i < inside; i++) {
    const t = (Math.floor(i / 2) + 0.5) * STYLE.caveCrystalSpacing;
    const j = Math.floor(rand() * segs);
    const ring = Math.min(rings - 1, Math.round(t / L * (rings - 1)));
    dirOf(j, radial);
    point.copy(path.a).addScaledVector(path.dir, t).addScaledVector(radial, innerR[ring][j] - 0.15);
    place(point, radial.clone().negate(), 0.6 + rand() * 0.5);
  }
  // an den Öffnungen: ragen aus der Felswand heraus (entgegen der Höhlenrichtung), vor allem unten/seitlich
  for (const [t, outward] of [[0, path.dir.clone().negate()], [L, path.dir.clone()]]) {
    for (let i = 0; i < perMouth; i++) {
      const a = Math.PI * (1.1 + rand() * 1.4) + (i % 3) * 0.5;   // eher untere Hälfte
      radial.copy(path.right).multiplyScalar(Math.cos(a)).addScaledVector(path.up, Math.sin(a));
      point.copy(path.a).addScaledVector(path.dir, t).addScaledVector(radial, r * (1.3 + rand() * 0.5));
      const dir = outward.clone().multiplyScalar(0.8).addScaledVector(radial, 0.6);
      place(point, dir, 0.9 + rand() * 0.9);
    }
  }
  crystals.count = k;
  crystals.instanceMatrix.needsUpdate = true;
  group.add(crystals);

  group.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  return group;
}
