// Raumschiff aus Grundformen (Spitze zeigt nach −Z) und der halbtransparente Ghost.
// Später können hier weitere Schiffe mit eigenem Aussehen und Fluggefühl ergänzt werden.
import * as THREE from 'three';
import { STYLE } from './config.js';

function buildModel(materials) {
  const { body, dark, accent, cockpit } = materials;
  const g = new THREE.Group();

  const hull = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 10), body);
  hull.rotation.x = -Math.PI / 2;
  g.add(hull);

  const cp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), cockpit);
  cp.scale.set(1, 0.8, 2);
  cp.position.set(0, 0.2, -0.1);
  g.add(cp);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.07, 0.9), body);
  wings.position.set(0, -0.08, 0.4);
  g.add(wings);

  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.95), accent);
    tip.position.set(side * 1.4, -0.08, 0.4);
    g.add(tip);
  }

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.6), dark);
  fin.position.set(0, 0.32, 0.85);
  g.add(fin);

  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.3, 12), dark);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = 1.2;
  g.add(nozzle);
  return g;
}

export function createShip(scene) {
  const root = new THREE.Group();   // Position + Ausrichtung entlang der Bahn
  const body = new THREE.Group();   // Schräglage und Neigung (nur Optik)
  root.add(body);
  body.add(buildModel({
    body: new THREE.MeshStandardMaterial({ color: STYLE.shipBody, metalness: 0.3, roughness: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: STYLE.shipDark, metalness: 0.4, roughness: 0.5 }),
    accent: new THREE.MeshBasicMaterial({ color: STYLE.accent }),
    cockpit: new THREE.MeshStandardMaterial({ color: STYLE.cockpit, emissive: STYLE.accent, emissiveIntensity: 0.25 })
  }));
  const engineGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 12, 8),
    new THREE.MeshBasicMaterial({ color: STYLE.accent, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
  );
  engineGlow.position.z = 1.38;
  engineGlow.scale.set(1, 1, 1.6);
  body.add(engineGlow);
  // Schutzschild nach dem Neustart: leuchtende Hülle um das Schiff (normalerweise unsichtbar)
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({
    color: 0x9feaff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  shield.scale.set(1.9, 0.9, 2.1);
  shield.visible = false;
  body.add(shield);
  scene.add(root);
  return { root, body, engineGlow, shield };
}

export function createGhost(scene) {
  const mat = new THREE.MeshBasicMaterial({
    color: STYLE.ghost, transparent: true, opacity: STYLE.ghostOpacity, depthWrite: false
  });
  const root = buildModel({ body: mat, dark: mat, accent: mat, cockpit: mat });
  root.visible = false;
  root.renderOrder = 2;
  scene.add(root);
  return root;
}
