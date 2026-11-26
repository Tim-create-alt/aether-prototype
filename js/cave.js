// Felshöhlen als Abkürzung – mit kurvigem Verlauf (links/rechts/hoch/runter).
// Aussehen: unregelmäßige Felswände, leuchtende Neon-Ringbögen, Lichtschienen am Boden,
// ein leuchtender Bogen am Eingang. Außen ein Felsmassiv, das zur Hauptbahn hin schmal ist.
// Die Innenwand liegt immer AUSSERHALB des Kollisionsradius (Radius … Radius·(1+roughness)).
import * as THREE from 'three';
import { STYLE } from './config.js';
import { makeNoise3D, mulberry32, fbm } from './util.js';
import { TrackPath, makeFrame, frameQuaternion } from './path.js';
import { neonRibbons } from './decor.js';
import { rockGeometry } from './rocks.js';

// Felszapfen in der Höhle: wachsen an Winkel `angle` (Grad, 90 = Decke, 270 = Boden) aus der Wand,
// `depth` Meter weit in die Röhre. Kollisionskugel: Mitte bei Radius r − depth/2, Radius depth/2.
export function caveRockCenter(def, rock) {
  const a = rock.angle * Math.PI / 180, d = def.radius - rock.depth / 2;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: rock.depth / 2 };
}

export function caveCutRadius(radius) { return radius * (1 + STYLE.caveRoughness) + 0.6; }
export function caveMaxOuter(radius) { return radius + STYLE.caveThickness * 3.6; }
const SAMPLE_STEP = 2;

// ---------- Verlauf ----------
// Start und Ende liegen parallel zur Hauptbahn; dazwischen Biegungen (t = Anteil der Strecke,
// x/y = Versatz quer dazu). Die ersten/letzten `entry` Meter verlaufen gerade.
export function createTunnel(def, main) {
  const fa = makeFrame(), fb = makeFrame();
  main.frameAt(def.from, fa);
  main.frameAt(def.to, fb);
  const A = fa.pos.clone().addScaledVector(fa.right, def.x).addScaledVector(fa.up, def.y || 0);
  const B = fb.pos.clone().addScaledVector(fb.right, def.x).addScaledVector(fb.up, def.y || 0);
  const T = fa.tangent.clone();
  const chord = B.clone().sub(A).dot(T);
  const entry = def.entry || 18;
  const pts = [A, A.clone().addScaledVector(T, entry * 0.5), A.clone().addScaledVector(T, entry)];
  for (const b of def.bends || []) {
    pts.push(A.clone().addScaledVector(T, b.t * chord).addScaledVector(fa.right, b.x || 0).addScaledVector(fa.up, b.y || 0));
  }
  pts.push(B.clone().addScaledVector(T, -entry), B.clone().addScaledVector(T, -entry * 0.5), B);
  const path = new TrackPath(pts.map(v => [v.x, v.y, v.z]), 1);
  const length = path.length;

  // Stützpunkte für schnelle Abstandsberechnung
  const samples = [];
  const bbox = new THREE.Box3();
  for (let s = 0; s <= length; s += SAMPLE_STEP) {
    const f = path.frameAt(Math.min(s, length), makeFrame());
    samples.push({ s, pos: f.pos, tangent: f.tangent, right: f.right, up: f.up });
    bbox.expandByPoint(f.pos);
  }
  const outerMax = caveMaxOuter(def.radius);
  bbox.expandByScalar(outerMax + 4);
  const nearSign = -(Math.sign(def.x) || 1);   // Richtung der Hauptbahn (rechts/links)

  // Felsdicke je Richtung: zur Hauptbahn hin 1×, oben 2,6×, abgewandt 3,2×, unten 3,5×
  function shapeAt(smp, ux, uy, uz) {
    const nd = (ux * smp.right.x + uy * smp.right.y + uz * smp.right.z) * nearSign;
    const ud = ux * smp.up.x + uy * smp.up.y + uz * smp.up.z;
    return 1 + 2.2 * Math.max(0, -nd) + 1.6 * Math.max(0, ud) + 2.5 * Math.max(0, -ud);
  }

  const out = { along: 0, rx: 0, ry: 0, rz: 0, radial: 0, sample: null };
  // nächster Punkt auf der Höhlenachse (null, wenn weit weg)
  function closest(p) {
    if (!bbox.containsPoint(p)) return null;
    let best = Infinity, bs = null;
    for (const smp of samples) {
      const dx = p.x - smp.pos.x, dy = p.y - smp.pos.y, dz = p.z - smp.pos.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) { best = d2; bs = smp; }
    }
    const dx = p.x - bs.pos.x, dy = p.y - bs.pos.y, dz = p.z - bs.pos.z;
    const t = dx * bs.tangent.x + dy * bs.tangent.y + dz * bs.tangent.z;
    out.along = bs.s + t;
    out.rx = dx - bs.tangent.x * t; out.ry = dy - bs.tangent.y * t; out.rz = dz - bs.tangent.z * t;
    out.radial = Math.hypot(out.rx, out.ry, out.rz);
    out.sample = bs;
    return out;
  }
  function outerAt(c) {
    if (c.radial < 1e-4) return def.radius + STYLE.caveThickness;
    return def.radius + STYLE.caveThickness * shapeAt(c.sample, c.rx / c.radial, c.ry / c.radial, c.rz / c.radial);
  }

  return { def, path, length, samples, bbox, outer: outerMax, closest, outerAt, shapeAt, entry };
}

// ---------- Aussehen ----------
export function buildCave(tunnel, palette, style, seed) {
  const { path, def, length: L } = tunnel;
  const r = def.radius;
  const segs = 28;
  const step = 2.5;
  const rings = Math.max(2, Math.ceil(L / step) + 1);
  const noise = makeNoise3D(seed);
  const rand = mulberry32(seed * 31 + 7);

  const rockBase = new THREE.Color(palette.terrainRock || 0x3a2a2a).lerp(new THREE.Color(palette.terrainMid || 0x5a3a3a), 0.4);
  const inner = rockBase.clone().multiplyScalar(0.95);
  const outer = rockBase.clone();
  const pos = [], col = [], index = [];
  const p = new THREE.Vector3(), radial = new THREE.Vector3();
  const c = new THREE.Color();
  const frames = [];
  for (let i = 0; i < rings; i++) frames.push(path.frameAt((i / (rings - 1)) * L, makeFrame()));
  const dirOf = (f, j, o) => {
    const a = (j / segs) * Math.PI * 2;
    return o.copy(f.right).multiplyScalar(Math.cos(a)).addScaledVector(f.up, Math.sin(a));
  };

  const innerR = [], outerR = [], innerShade = [];
  for (let i = 0; i < rings; i++) {
    const t = (i / (rings - 1)) * L;
    const smp = { right: frames[i].right, up: frames[i].up };
    innerR.push([]); outerR.push([]); innerShade.push([]);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const cx = Math.cos(a) * 2, sy = Math.sin(a) * 2;
      const n = fbm((x, y) => noise(x, y, t * 0.05), t * 0.12 + cx, sy, 3);
      const n2 = noise(t * 0.06 + cx * 0.6, sy * 0.6 + 5, 1.3);
      dirOf(frames[i], j, radial);
      innerR[i].push(r * (1 + STYLE.caveRoughness * n));
      innerShade[i].push(0.5 + n * 0.9);
      outerR[i].push(r + STYLE.caveThickness * tunnel.shapeAt(smp, radial.x, radial.y, radial.z) * (0.8 + 0.45 * n2));
    }
  }

  function addRing(radii, i, color, shades) {
    const f = frames[i];
    const base = pos.length / 3;
    for (let j = 0; j < segs; j++) {
      dirOf(f, j, radial);
      p.copy(f.pos).addScaledVector(radial, radii[i][j]);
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
        index.push(a, a + segs, b, b, a + segs, b + segs);
      }
    }
  }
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
    vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide,
    emissive: rockBase, emissiveIntensity: STYLE.caveGlow })));

  // Neon-Ringbögen in der Höhle (offene Bögen, unterschiedlich gedreht)
  const neon = new THREE.Color(style.neon || STYLE.caveCrystal);
  const accent = new THREE.Color(style.neonAccent || 0xffa040);
  const spacing = STYLE.caveArcSpacing;
  const count = Math.max(2, Math.floor((L - 8) / spacing));
  const arcAngle = Math.PI * 1.35;
  const coreGeo = new THREE.TorusGeometry(r * 1.03, 0.09, 6, 40, arcAngle);
  const haloGeo = new THREE.TorusGeometry(r * 1.03, 0.36, 6, 40, arcAngle);
  const arcs = new THREE.InstancedMesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
  const halos = new THREE.InstancedMesh(haloGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true,
    opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }), count);
  const dummy = new THREE.Object3D();
  const f = makeFrame();
  const q = new THREE.Quaternion();
  const white = new THREE.Color(0xffffff);
  for (let i = 0; i < count; i++) {
    path.frameAt(4 + (i + 0.5) * spacing, f);
    dummy.position.copy(f.pos);
    dummy.quaternion.copy(frameQuaternion(f, q));
    dummy.rotateZ(-0.4 + (i % 3) * 0.55 + rand() * 0.3);     // Öffnung wandert – wirkt lebendiger
    dummy.updateMatrix();
    arcs.setMatrixAt(i, dummy.matrix);
    halos.setMatrixAt(i, dummy.matrix);
    const cc = i % 5 === 2 ? accent : neon;
    arcs.setColorAt(i, cc.clone().lerp(white, 0.4));
    halos.setColorAt(i, cc);
  }
  group.add(arcs, halos);

  // Lichtschienen unten links und rechts (folgen der Kurve)
  for (const ang of [-Math.PI * 0.68, -Math.PI * 0.32]) {
    const pts = [], sides = [];
    for (let s = 1; s < L - 1; s += 2) {
      path.frameAt(s, f);
      radial.copy(f.right).multiplyScalar(Math.cos(ang)).addScaledVector(f.up, Math.sin(ang));
      pts.push(f.pos.clone().addScaledVector(radial, r * 1.02));
      sides.push(new THREE.Vector3().crossVectors(f.tangent, radial).normalize());
    }
    group.add(neonRibbons([{ points: pts, sides }], neon, { core: 0.22, halo: 1.3, haloOpacity: 0.28 }));
  }

  // Felszapfen (Hindernisse in der Höhle)
  const rockMat = new THREE.MeshStandardMaterial({ color: rockBase.clone().multiplyScalar(1.15), flatShading: true,
    roughness: 0.9, emissive: rockBase, emissiveIntensity: 0.15 });
  const yAxis = new THREE.Vector3(0, 1, 0);
  (def.rocks || []).forEach((rock, i) => {
    path.frameAt(rock.s, f);
    const a = rock.angle * Math.PI / 180;
    radial.copy(f.right).multiplyScalar(Math.cos(a)).addScaledVector(f.up, Math.sin(a));
    const wall = r * 1.2, tip = r - rock.depth;
    const m = new THREE.Mesh(rockGeometry(seed * 7 + i, 1, 0.2), rockMat);
    m.position.copy(f.pos).addScaledVector(radial, (wall + tip) / 2);
    m.quaternion.setFromUnitVectors(yAxis, radial);
    m.scale.set(1.5, (wall - tip) / 2, 1.9);
    group.add(m);
  });

  // Leuchtender Bogen am Eingang und Ausgang (unten offen)
  const archAngle = Math.PI * 1.4;
  for (const at of [0.3, L - 0.3]) {
    path.frameAt(at, f);
    for (const [tube, opacity] of [[0.2, 1], [0.8, 0.25]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(r * 1.32, tube, 8, 48, archAngle),
        new THREE.MeshBasicMaterial({ color: opacity === 1 ? neon.clone().lerp(white, 0.4) : neon,
          transparent: opacity < 1, opacity, depthWrite: opacity === 1, blending: opacity < 1 ? THREE.AdditiveBlending : THREE.NormalBlending }));
      arch.position.copy(f.pos);
      arch.quaternion.copy(frameQuaternion(f, q));
      arch.rotateZ(-Math.PI / 2 + (Math.PI * 2 - archAngle) / 2);   // Lücke unten
      group.add(arch);
    }
  }

  group.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  return group;
}
