// Ghost: zeichnet den eigenen Flug auf und spielt die beste Runde als halbtransparentes Schiff ab
import * as THREE from 'three';
import { CONFIG, STORAGE_KEYS } from './config.js';
import { loadJSON, saveJSON } from './util.js';

const STRIDE = 7;   // x, y, z, qx, qy, qz, qw

export function createGhostSystem(ghostMesh) {
  let recording = [];
  let nextSample = 0;
  let replay = null;   // { interval, data: number[] }
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const worldQuat = new THREE.Quaternion();
  const worldPos = new THREE.Vector3();

  return {
    load(trackId) {
      replay = loadJSON(STORAGE_KEYS.ghostPrefix + trackId, null);
      ghostMesh.visible = false;
    },
    hasGhost() { return !!replay; },
    startRecording() { recording = []; nextSample = 0; },

    // pro Frame aufrufen, solange der Lauf läuft (t = Laufzeit ohne Strafzeit)
    record(t, shipBody) {
      if (t < nextSample) return;
      nextSample += CONFIG.ghostInterval;
      shipBody.getWorldPosition(worldPos);
      shipBody.getWorldQuaternion(worldQuat);
      recording.push(
        +worldPos.x.toFixed(2), +worldPos.y.toFixed(2), +worldPos.z.toFixed(2),
        +worldQuat.x.toFixed(4), +worldQuat.y.toFixed(4), +worldQuat.z.toFixed(4), +worldQuat.w.toFixed(4));
    },

    // nach einer neuen Bestzeit speichern
    save(trackId) {
      const g = { interval: CONFIG.ghostInterval, data: recording };
      if (saveJSON(STORAGE_KEYS.ghostPrefix + trackId, g)) replay = g;
    },

    update(t, active) {
      if (!replay || !active) { ghostMesh.visible = false; return; }
      const f = t / replay.interval;
      const i = Math.floor(f);
      const count = replay.data.length / STRIDE;
      if (i >= count - 1) { ghostMesh.visible = false; return; }
      const k = f - i, d = replay.data, a = i * STRIDE, b = a + STRIDE;
      pa.set(d[a], d[a + 1], d[a + 2]); pb.set(d[b], d[b + 1], d[b + 2]);
      qa.set(d[a + 3], d[a + 4], d[a + 5], d[a + 6]); qb.set(d[b + 3], d[b + 4], d[b + 5], d[b + 6]);
      ghostMesh.position.lerpVectors(pa, pb, k);
      ghostMesh.quaternion.slerpQuaternions(qa, qb, k);
      ghostMesh.visible = true;
    }
  };
}
