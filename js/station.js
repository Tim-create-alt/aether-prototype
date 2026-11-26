// Raumstations-Röhre (Galaxie): man fliegt auf der Hauptbahn hindurch.
// Rahmenringe, Hülle mit Fensteröffnungen ins All, Neon-Bögen, Lichtschienen, Leuchtpaneele.
// Kollision: Wand bei Radius (Bahnkoordinaten), siehe game.js.
import * as THREE from 'three';
import { makeFrame, frameQuaternion } from './path.js';
import { mulberry32 } from './util.js';
import { neonRibbons } from './decor.js';

export function buildStation(def, main, style, seed) {
  const g = new THREE.Group();
  const rand = mulberry32(seed);
  const R = def.radius;
  const len = def.to - def.from;
  const f = makeFrame();
  const q = new THREE.Quaternion();
  const dummy = new THREE.Object3D();
  const neon = new THREE.Color(style.neon || 0x43c6f5);
  const accent = new THREE.Color(style.neonAccent || 0xffa040);
  const white = new THREE.Color(0xffffff);
  const metal = new THREE.MeshStandardMaterial({ color: 0x5a6270, metalness: 0.6, roughness: 0.45, flatShading: true });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.5, roughness: 0.6, side: THREE.DoubleSide,
    emissive: 0x0a1018, emissiveIntensity: 1 });

  const placeAt = (s, obj) => {
    main.frameAt(def.from + s, f);
    obj.position.copy(f.pos);
    obj.quaternion.copy(frameQuaternion(f, q));
    return obj;
  };

  // Rahmenringe (sechseckig) alle 10 m
  const spacing = 10;
  const frames = Math.floor(len / spacing) + 1;
  const ringMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(R + 1.2, 0.7, 4, 6), metal, frames);
  for (let i = 0; i < frames; i++) {
    placeAt(i * spacing, dummy);
    dummy.rotateZ(Math.PI / 6);
    dummy.updateMatrix();
    ringMesh.setMatrixAt(i, dummy.matrix);
  }
  g.add(ringMesh);

  // Hülle zwischen den Ringen mit wandernder Fensteröffnung (Blick ins All)
  const segs = frames - 1;
  const opening = Math.PI * 0.45;
  const hullGeo = new THREE.CylinderGeometry(R + 1.6, R + 1.6, spacing, 18, 1, true, 0, Math.PI * 2 - opening);
  hullGeo.rotateX(Math.PI / 2);                // Zylinderachse → Flugrichtung (z)
  const hull = new THREE.InstancedMesh(hullGeo, hullMat, segs);
  for (let i = 0; i < segs; i++) {
    placeAt((i + 0.5) * spacing, dummy);
    dummy.rotateZ(i * 0.9 + 0.6);
    dummy.updateMatrix();
    hull.setMatrixAt(i, dummy.matrix);
  }
  g.add(hull);

  // Neon-Bögen direkt innen an jedem Ring
  const arcGeo = new THREE.TorusGeometry(R * 1.04, 0.1, 6, 40, Math.PI * 1.25);
  const arcHalo = new THREE.TorusGeometry(R * 1.04, 0.4, 6, 40, Math.PI * 1.25);
  const arcs = new THREE.InstancedMesh(arcGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), frames);
  const halos = new THREE.InstancedMesh(arcHalo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true,
    opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }), frames);
  for (let i = 0; i < frames; i++) {
    placeAt(i * spacing + 0.8, dummy);
    dummy.rotateZ(-0.3 + (i % 4) * 0.4);
    dummy.updateMatrix();
    arcs.setMatrixAt(i, dummy.matrix);
    halos.setMatrixAt(i, dummy.matrix);
    const c = i % 4 === 1 ? accent : neon;
    arcs.setColorAt(i, c.clone().lerp(white, 0.4));
    halos.setColorAt(i, c);
  }
  g.add(arcs, halos);

  // Leuchtpaneele an der Innenwand
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.5, 0.08),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), 70);
  const radial = new THREE.Vector3();
  const panelColors = [new THREE.Color(0xdfe8ff), new THREE.Color(0xffc27a), accent, neon];
  for (let i = 0; i < 70; i++) {
    const s = 2 + rand() * (len - 4);
    main.frameAt(def.from + s, f);
    const a = rand() * Math.PI * 2;
    radial.copy(f.right).multiplyScalar(Math.cos(a)).addScaledVector(f.up, Math.sin(a));
    dummy.position.copy(f.pos).addScaledVector(radial, R + 1.45);
    dummy.lookAt(f.pos);
    dummy.updateMatrix();
    panels.setMatrixAt(i, dummy.matrix);
    panels.setColorAt(i, panelColors[Math.floor(rand() * panelColors.length)]);
  }
  g.add(panels);

  // Lichtschienen am Boden
  for (const ang of [-Math.PI * 0.7, -Math.PI * 0.3]) {
    const pts = [], sides = [];
    for (let s = 0; s <= len; s += 2) {
      main.frameAt(def.from + s, f);
      radial.copy(f.right).multiplyScalar(Math.cos(ang)).addScaledVector(f.up, Math.sin(ang));
      pts.push(f.pos.clone().addScaledVector(radial, R * 1.03));
      sides.push(new THREE.Vector3().crossVectors(f.tangent, radial).normalize());
    }
    g.add(neonRibbons([{ points: pts, sides }], neon, { core: 0.25, halo: 1.4, haloOpacity: 0.3 }));
  }

  // Leuchtender Eingangs- und Ausgangsring
  for (const s of [0, len]) {
    for (const [tube, op] of [[0.3, 1], [1.2, 0.28]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.4, tube, 8, 56),
        new THREE.MeshBasicMaterial({ color: op === 1 ? neon.clone().lerp(white, 0.5) : neon, transparent: op < 1,
          opacity: op, depthWrite: op === 1, blending: op < 1 ? THREE.AdditiveBlending : THREE.NormalBlending }));
      g.add(placeAt(s, ring));
    }
  }

  g.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  return g;
}
