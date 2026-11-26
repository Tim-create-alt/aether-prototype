// Third-Person-Verfolgerkamera, die der kurvigen Bahn folgt
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { DEG, clamp, smoothFactor } from './util.js';
import { makeFrame } from './path.js';

export function createCameraRig(camera) {
  const frame = makeFrame();
  const look = new THREE.Vector3();
  const lateral = { x: 0, y: 0 };   // weich nachgezogener Versatz in Bahnkoordinaten
  let shakeTimer = 0;

  function place(ctx) {
    const { path, s, x, y } = ctx;
    // Kameraposition: hinter dem Schiff auf der Bahn, Versatz weich nachgezogen
    path.frameAt(s - CONFIG.cameraOffset.z, frame);
    camera.position.copy(frame.pos)
      .addScaledVector(frame.right, lateral.x + CONFIG.cameraOffset.x)
      .addScaledVector(frame.up, lateral.y + CONFIG.cameraOffset.y);
    // Blickziel: vor dem Schiff
    path.frameAt(s + CONFIG.cameraLookAhead, frame);
    look.copy(frame.pos).addScaledVector(frame.right, x).addScaledVector(frame.up, y);
    path.frameAt(s, frame);
    camera.up.copy(frame.up);
    camera.lookAt(look);
  }

  return {
    snap(ctx) {
      lateral.x = ctx.x; lateral.y = ctx.y;
      shakeTimer = 0;
      place(ctx);
    },
    // Beim Wechsel zwischen Hauptbahn und Tunnel ändert sich das Bezugssystem
    shift(dx, dy) { lateral.x += dx; lateral.y += dy; },
    shake() { shakeTimer = CONFIG.shakeDuration; },
    update(dt, ctx) {
      const k = smoothFactor(CONFIG.cameraSmoothing, dt);
      lateral.x += (ctx.x - lateral.x) * k;
      lateral.y += (ctx.y - lateral.y) * k;
      place(ctx);
      camera.rotateZ(ctx.bank * CONFIG.cameraRoll);

      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt);
        const amount = (shakeTimer / CONFIG.shakeDuration) * CONFIG.shakeAngle * DEG;
        camera.rotateX((Math.random() * 2 - 1) * amount);
        camera.rotateY((Math.random() * 2 - 1) * amount);
      }

      const boostRange = CONFIG.boostMultiplier - 1;
      const boostAmount = boostRange > 0 ? clamp((ctx.speedMult - 1) / boostRange, 0, 1) : 0;
      const fov = CONFIG.baseFov + boostAmount * CONFIG.boostFovAdd;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
  };
}
