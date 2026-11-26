// Felsformen ohne Texturen: verformte Ikosaeder, flach schattiert
import * as THREE from 'three';
import { makeNoise3D } from './util.js';

// Ein unregelmäßiger Felsbrocken mit Radius ≈ 1 (Verformung 1 ± roughness)
export function rockGeometry(seed = 1, detail = 1, roughness = 0.3) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const noise = makeNoise3D(seed);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Verformung hängt nur von der Position ab → gleiche Eckpunkte bleiben verbunden
    const n1 = noise(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3);
    const n2 = noise(v.x * 3.1, v.y * 3.1 + seed, v.z * 3.1);
    const k = 1 + ((n1 - 0.5) * 1.4 + (n2 - 0.5) * 0.6) * roughness * 2;
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Mehrere Varianten, damit nicht alle Felsen gleich aussehen
export function rockVariants(baseSeed, count, detail, roughness) {
  return Array.from({ length: count }, (_, i) => rockGeometry(baseSeed + i * 13, detail, roughness));
}

// Viele Felsen in wenigen Draw-Calls: verteilt Instanzen auf die Varianten
export function scatterRocks(group, variants, material, placements, colorBase, colorJitter, rand) {
  const buckets = variants.map(() => []);
  placements.forEach((p, i) => buckets[i % variants.length].push(p));
  const dummy = new THREE.Object3D();
  const base = new THREE.Color(colorBase);
  const col = new THREE.Color();
  buckets.forEach((list, vi) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(variants[vi], material, list.length);
    list.forEach((p, i) => {
      dummy.position.copy(p.position);
      dummy.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
      dummy.scale.copy(p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const j = 1 + (rand() - 0.5) * 2 * colorJitter;
      col.copy(base).multiplyScalar(j);
      if (p.tint) col.lerp(p.tint, 0.35);
      mesh.setColorAt(i, col);
    });
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  });
}
