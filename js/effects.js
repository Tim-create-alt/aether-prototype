// Crash-Splitter: vorab angelegte, instanzierte Mini-Geometrie (ein Draw-Call, keine Texturen)
import * as THREE from 'three';
import { CONFIG, STYLE } from './config.js';

export function createCrashFx(scene) {
  const count = CONFIG.crashParticles;
  const geo = new THREE.OctahedronGeometry(STYLE.crashParticleSize, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: STYLE.crashColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const dummy = new THREE.Object3D();
  let life = 0;

  function write(t) {   // t: verbleibender Anteil der Lebenszeit (1 … 0)
    for (let i = 0; i < count; i++) {
      dummy.position.set(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      dummy.rotation.set(i, i * 2, (1 - t) * i);
      dummy.scale.setScalar(sizes[i] * t);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mat.opacity = t;
  }

  return {
    spawn(origin) {
      for (let i = 0; i < count; i++) {
        const u = Math.random() * 2 - 1, phi = Math.random() * 2 * Math.PI, s = Math.sqrt(1 - u * u);
        const speed = CONFIG.crashParticleSpeed * (0.3 + Math.random() * 0.7);
        velocities[i * 3] = s * Math.cos(phi) * speed;
        velocities[i * 3 + 1] = s * Math.sin(phi) * speed;
        velocities[i * 3 + 2] = u * speed;
        positions[i * 3] = origin.x;
        positions[i * 3 + 1] = origin.y;
        positions[i * 3 + 2] = origin.z;
        sizes[i] = 0.4 + Math.random() * 0.6;
      }
      life = CONFIG.crashParticleLife;
      mesh.visible = true;
      write(1);
    },
    update(dt) {
      if (life <= 0) return;
      life = Math.max(0, life - dt);
      for (let i = 0; i < positions.length; i++) positions[i] += velocities[i] * dt;
      write(life / CONFIG.crashParticleLife);
      if (life === 0) mesh.visible = false;
    },
    clear() { life = 0; mesh.visible = false; }
  };
}
